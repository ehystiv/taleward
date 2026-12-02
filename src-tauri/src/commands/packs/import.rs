//! Writes a checked pack into the open campaign, always under new ids.

use super::read::Pack;
use super::validate::bad;
use crate::commands::entities::{create_checked, update_in};
use crate::commands::folders;
use crate::db::links::{self, LinkRow};
use crate::db::{self, assets, campaign, map_items, maps};
use crate::domain::campaign::Campaign;
use crate::domain::entity::{
    Doc, EntityData, EntityInput, EntityLink, JournalData, JournalDate, LinkKind, PlaceKind,
};
use crate::domain::map::{to_text, Area, Map, MapKind, Pin, Token};
use crate::domain::pack::{
    rewrite_mentions, Mention, PackImportResult, PackLink, PackLinkKind, PackMap,
};
use crate::error::AppError;
use crate::undo::Recorder;
use rusqlite::Connection;
use std::collections::{HashMap, HashSet};

/// Pack-local id to the id it got in the campaign.
type Ids = HashMap<String, String>;

fn clean(text: &Option<String>) -> Option<String> {
    text.as_deref()
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .map(Into::into)
}

/// Gives the data what this campaign needs: new inner ids, a valid date, an empty party chest
/// and, for a place with a map, the map kind.
fn adapted(data: &EntityData, campaign: &Campaign, has_map: bool) -> EntityData {
    let mut data = data.clone();
    match &mut data {
        EntityData::Quest(quest) => quest
            .objectives
            .iter_mut()
            .for_each(|o| o.id = db::new_id()),
        EntityData::Npc(npc) => npc.extra_boxes.iter_mut().for_each(|b| b.id = db::new_id()),
        EntityData::Item(item) => item.in_party_chest = false,
        EntityData::Journal(JournalData {
            date: JournalDate::Game(time),
        }) if campaign.calendar.validate_time(time).is_err() => *time = campaign.game_time,
        EntityData::Place(place) if has_map => place.place_kind = PlaceKind::Map,
        _ => {}
    }
    data
}

/// The root folder of each section the pack fills, created on first use.
struct Folders<'a> {
    name: &'a str,
    by_scope: HashMap<&'static str, String>,
}

impl Folders<'_> {
    fn of(
        &mut self,
        conn: &Connection,
        rec: &mut Recorder,
        scope: &'static str,
    ) -> Result<String, AppError> {
        if let Some(id) = self.by_scope.get(scope) {
            return Ok(id.clone());
        }
        let id = folders::create_in(conn, rec, scope, self.name, None)?.id;
        self.by_scope.insert(scope, id.clone());
        Ok(id)
    }
}

fn lookup<'a>(ids: &'a Ids, local: &str) -> Result<&'a String, AppError> {
    ids.get(local)
        .ok_or_else(|| bad(format!("{local} is not in the pack")))
}

fn rewritten(body: &Option<Doc>, ids: &Ids) -> Result<Option<Doc>, AppError> {
    body.as_ref()
        .map(|b| rewrite_mentions(b, &mut |id| Ok(Mention::Id(lookup(ids, id)?.clone()))))
        .transpose()
}

/// Creates the entities, then fills their bodies and links, which may point forward.
fn add_entities(
    conn: &Connection,
    rec: &mut Recorder,
    pack: &Pack,
    images: &HashMap<String, String>,
    roots: &mut Folders,
) -> Result<Ids, AppError> {
    let campaign = campaign::get(conn)?.ok_or(AppError::NotACampaign)?;
    let map_places: HashSet<&str> = pack.maps.iter().map(|m| m.place.as_str()).collect();
    let mut owned: HashMap<&str, Vec<&PackLink>> = HashMap::new();
    for link in &pack.entities.links {
        if matches!(link.kind, PackLinkKind::HasSpell | PackLinkKind::HasItem) {
            owned.entry(link.from.as_str()).or_default().push(link);
        }
    }
    let (mut ids, mut inputs) = (Ids::new(), vec![]);
    for e in &pack.entities.entities {
        let entity_type = e.data.entity_type();
        let image = e.image.as_ref().map(|i| lookup(images, i)).transpose()?;
        let input = EntityInput {
            entity_type,
            name: e.name.clone(),
            image_asset_id: image.cloned(),
            folder_id: Some(roots.of(conn, rec, entity_type.as_str())?),
            favorite: false,
            body: None,
            data: adapted(&e.data, &campaign, map_places.contains(e.id.as_str())),
            links: vec![],
        };
        let own_rarity = match &input.data {
            EntityData::Item(item) => item.rarity.clone(),
            _ => None,
        };
        let created = create_checked(conn, rec, input.clone(), own_rarity.as_deref())?;
        ids.insert(e.id.clone(), created.id.clone());
        inputs.push((created.id, input));
    }
    for (e, (id, mut input)) in pack.entities.entities.iter().zip(inputs) {
        input.body = rewritten(&e.body, &ids)?;
        for link in owned.get(e.id.as_str()).into_iter().flatten() {
            let kind = match link.kind {
                PackLinkKind::HasSpell => LinkKind::HasSpell,
                _ => LinkKind::HasItem,
            };
            input.links.push(EntityLink {
                to_id: lookup(&ids, &link.to)?.clone(),
                kind,
                sort: link.sort,
            });
        }
        if input.body.is_some() || !input.links.is_empty() {
            update_in(conn, rec, &id, input)?;
        }
    }
    Ok(ids)
}

/// Adds the quest, faction, place and note links.
fn add_structure(
    conn: &Connection,
    rec: &mut Recorder,
    pack: &Pack,
    ids: &Ids,
) -> Result<(), AppError> {
    for link in &pack.entities.links {
        if matches!(link.kind, PackLinkKind::HasSpell | PackLinkKind::HasItem) {
            continue;
        }
        let (mut from, mut to) = (lookup(ids, &link.from)?, lookup(ids, &link.to)?);
        if link.kind == PackLinkKind::FactionRelation && to < from {
            // The owner of a relation is the smaller id, wherever the pack pointed.
            (from, to) = (to, from);
        }
        let role = match link.kind {
            PackLinkKind::MemberOf => Some(link.role.clone().unwrap_or_default()),
            _ => link.role.clone(),
        };
        rec.track_structure(conn, from)?;
        links::upsert(
            conn,
            &LinkRow {
                from_id: from.clone(),
                to_id: to.clone(),
                kind: to_text(&link.kind)?,
                role,
                sort: link.sort,
            },
        )?;
    }
    Ok(())
}

fn add_map_content(
    conn: &Connection,
    rec: &mut Recorder,
    (map, id): (&PackMap, &str),
    ids: &Ids,
    map_ids: &Ids,
) -> Result<(), AppError> {
    for t in &map.tokens {
        let token = Token {
            id: db::new_id(),
            map_id: id.into(),
            entity_id: t
                .entity
                .as_ref()
                .map(|e| lookup(ids, e))
                .transpose()?
                .cloned(),
            label: clean(&t.label),
            x: t.x,
            y: t.y,
            size: t.size,
            alignment: t.alignment,
            hidden: t.hidden,
            hp: None,
            hp_max: None,
            initiative: None,
            in_initiative: false,
            conditions: vec![],
        };
        rec.track_token(conn, &token.id)?;
        map_items::upsert_token(conn, &token)?;
    }
    for p in &map.pins {
        let pin = Pin {
            id: db::new_id(),
            map_id: id.into(),
            kind: p.kind,
            x: p.x,
            y: p.y,
            color: p.color,
            label: clean(&p.label),
            body: rewritten(&p.body, ids)?,
            target_entity_id: p
                .entity
                .as_ref()
                .map(|e| lookup(ids, e))
                .transpose()?
                .cloned(),
            target_map_id: p
                .map
                .as_ref()
                .map(|m| lookup(map_ids, m))
                .transpose()?
                .cloned(),
            icon: p.icon.clone(),
            scale: p.scale,
            hidden: p.hidden,
        };
        rec.track_pin(conn, &pin.id)?;
        map_items::upsert_pin(conn, &pin)?;
    }
    for a in &map.areas {
        let area = Area {
            id: db::new_id(),
            map_id: id.into(),
            rect: a.rect.clone(),
            body: clean(&a.body),
        };
        rec.track_area(conn, &area.id)?;
        map_items::upsert_area(conn, &area)?;
    }
    Ok(())
}

/// Adds the maps first so pins can point to each other, then what is drawn on them.
fn add_maps(
    conn: &Connection,
    rec: &mut Recorder,
    pack: &Pack,
    (ids, images): (&Ids, &Ids),
    roots: &mut Folders,
) -> Result<(), AppError> {
    // A campaign has one world map; an extra one becomes an ordinary map.
    let mut world_taken = maps::other_world_exists(conn, "")?;
    let map_ids: Ids = pack
        .maps
        .iter()
        .map(|m| (m.id.clone(), db::new_id()))
        .collect();
    for (sort, m) in pack.maps.iter().enumerate() {
        let asset = assets::get(conn, lookup(images, &m.image)?)?
            .ok_or_else(|| bad("an image was not imported"))?;
        let (Some(width), Some(height)) = (asset.width, asset.height) else {
            return Err(bad("an image has no size"));
        };
        let kind = match m.kind {
            MapKind::World if !world_taken => {
                world_taken = true;
                MapKind::World
            }
            _ => MapKind::Interactive,
        };
        let map = Map {
            id: map_ids[&m.id].clone(),
            place_id: lookup(ids, &m.place)?.clone(),
            name: String::new(),
            kind,
            is_combat: m.is_combat,
            image_asset_id: asset.id,
            width,
            height,
            grid: m.grid.clone(),
            viewport: None,
            folder_id: Some(roots.of(conn, rec, "map")?),
            sort: sort as f64,
        };
        rec.track_map(conn, &map.id)?;
        maps::upsert(conn, &map)?;
    }
    for m in &pack.maps {
        add_map_content(conn, rec, (m, &map_ids[&m.id]), ids, &map_ids)?;
    }
    Ok(())
}

/// Adds the whole pack inside the caller's transaction; `images` maps image names to asset ids.
pub(super) fn apply(
    conn: &Connection,
    rec: &mut Recorder,
    pack: &Pack,
    images: &HashMap<String, String>,
) -> Result<PackImportResult, AppError> {
    let mut roots = Folders {
        name: pack.manifest.name.trim(),
        by_scope: HashMap::new(),
    };
    let ids = add_entities(conn, rec, pack, images, &mut roots)?;
    add_structure(conn, rec, pack, &ids)?;
    add_maps(conn, rec, pack, (&ids, images), &mut roots)?;
    Ok(PackImportResult {
        entities: u32::try_from(pack.entities.entities.len()).unwrap_or(u32::MAX),
        maps: u32::try_from(pack.maps.len()).unwrap_or(u32::MAX),
    })
}
