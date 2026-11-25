//! Reads the open campaign into the pieces of a content pack.

use super::read::Pack;
use super::validate::validate;
use crate::commands::maps::live_map;
use crate::db::entities::{self, EntityRow};
use crate::db::{assets, campaign, links, map_items, stat_templates};
use crate::domain::entity::{Doc, EntityData};
use crate::domain::map::{from_text, Map, PinKind};
use crate::domain::pack::{
    rewrite_mentions, Manifest, Mention, PackArea, PackEntities, PackEntity, PackLink,
    PackLinkKind, PackMap, PackPin, PackSelection, PackToken, PACK_FORMAT, PACK_FORMAT_VERSION,
};
use crate::error::AppError;
use rusqlite::Connection;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};

/// Everything an export writes, before it is turned into files.
pub(super) struct Plan {
    /// The manifest holds placeholders until the export fills in the pack's own fields.
    pub pack: Pack,
    /// Where the bytes of each image file are.
    pub image_files: BTreeMap<String, PathBuf>,
    pub added_places: u32,
    pub plain_mentions: u32,
}

/// Local ids of the entities and maps in the pack, and the lookups shared by every body.
struct Builder<'a> {
    conn: &'a Connection,
    root: &'a Path,
    entity_ids: HashMap<String, String>,
    map_ids: HashMap<String, String>,
    /// Names of every entity, trashed ones included.
    names: HashMap<String, String>,
    /// Stored file name of every asset.
    files: HashMap<String, String>,
    image_files: BTreeMap<String, PathBuf>,
    plain_mentions: u32,
}

impl Builder<'_> {
    /// Copies a body; a mention of an entity outside the pack becomes its current name.
    fn body(&mut self, body: Option<Doc>) -> Result<Option<Doc>, AppError> {
        let Some(body) = body else { return Ok(None) };
        let mut plain = 0;
        let copy = rewrite_mentions(&body, &mut |id| {
            if let Some(local) = self.entity_ids.get(id) {
                return Ok(Mention::Id(local.clone()));
            }
            Ok(match self.names.get(id) {
                Some(name) => {
                    plain += 1;
                    Mention::Text(name.clone())
                }
                None => Mention::Drop,
            })
        })?;
        self.plain_mentions += plain;
        Ok(Some(copy))
    }

    /// Registers the image of an asset and returns its file name in the pack.
    fn image(&mut self, asset_id: &str) -> Result<String, AppError> {
        let file = self
            .files
            .get(asset_id)
            .ok_or_else(|| AppError::NotFound(asset_id.into()))?;
        let path = self.root.join(file);
        if !path.is_file() {
            return Err(AppError::NotFound(format!("the image file {file}")));
        }
        let name = file.trim_start_matches("assets/").to_owned();
        self.image_files.entry(name.clone()).or_insert(path);
        Ok(name)
    }

    fn entity(&mut self, row: EntityRow) -> Result<PackEntity, AppError> {
        let mut data = EntityData::from_json(row.parsed_type()?, &row.data)?;
        if let EntityData::Item(item) = &mut data {
            item.in_party_chest = false;
        }
        let body = row.body.as_deref().map(serde_json::from_str).transpose()?;
        Ok(PackEntity {
            id: self.entity_ids[&row.id].clone(),
            name: row.name,
            image: row
                .image_asset_id
                .as_deref()
                .map(|a| self.image(a))
                .transpose()?,
            body: self.body(body)?,
            data,
        })
    }

    fn map(&mut self, map: Map) -> Result<PackMap, AppError> {
        let tokens = map_items::tokens_of(self.conn, &map.id)?;
        let pins = map_items::pins_of(self.conn, &map.id)?;
        let areas = map_items::areas_of(self.conn, &map.id)?;
        let mut pack_tokens = vec![];
        for (n, t) in tokens.into_iter().enumerate() {
            let entity = t.entity_id.as_ref().and_then(|e| self.entity_ids.get(e));
            // A unit whose entity stays behind keeps a name to be recognised by.
            let left_out = t.entity_id.as_deref().filter(|_| entity.is_none());
            let label = match (t.label, left_out) {
                (None, Some(id)) => self.names.get(id).cloned(),
                (label, _) => label,
            };
            pack_tokens.push(PackToken {
                id: format!("t{}", n + 1),
                entity: entity.cloned(),
                label,
                x: t.x,
                y: t.y,
                size: t.size,
                alignment: t.alignment,
                hidden: t.hidden,
            });
        }
        let mut pack_pins = vec![];
        for (n, p) in pins.into_iter().enumerate() {
            let target_map = p
                .target_map_id
                .as_ref()
                .and_then(|m| self.map_ids.get(m))
                .cloned();
            // A door to a map that stays behind has nowhere to go.
            let kind = match (p.kind, &target_map) {
                (PinKind::Link, None) => PinKind::Pin,
                (kind, _) => kind,
            };
            pack_pins.push(PackPin {
                id: format!("p{}", n + 1),
                kind,
                x: p.x,
                y: p.y,
                color: p.color,
                label: p.label,
                entity: p
                    .target_entity_id
                    .as_ref()
                    .and_then(|e| self.entity_ids.get(e))
                    .cloned(),
                map: target_map,
                body: self.body(p.body)?,
                icon: p.icon,
                scale: p.scale,
                hidden: p.hidden,
            });
        }
        Ok(PackMap {
            id: self.map_ids[&map.id].clone(),
            place: self.entity_ids[&map.place_id].clone(),
            kind: map.kind,
            is_combat: map.is_combat,
            image: self.image(&map.image_asset_id)?,
            grid: map.grid,
            tokens: pack_tokens,
            pins: pack_pins,
            areas: areas
                .into_iter()
                .enumerate()
                .map(|(n, a)| PackArea {
                    id: format!("a{}", n + 1),
                    rect: a.rect,
                    body: a.body,
                })
                .collect(),
        })
    }

    /// The links with both ends in the pack, in entity order.
    fn links(&self, order: &[String]) -> Result<Vec<PackLink>, AppError> {
        let position: HashMap<&str, usize> = order
            .iter()
            .enumerate()
            .map(|(n, id)| (id.as_str(), n))
            .collect();
        let mut rows = links::portable(self.conn)?;
        rows.retain(|l| position.contains_key(l.from_id.as_str()));
        rows.sort_by_key(|l| position[l.from_id.as_str()]);
        let found = rows.into_iter().filter_map(|row| {
            Some(PackLink {
                from: self.entity_ids.get(&row.from_id)?.clone(),
                to: self.entity_ids.get(&row.to_id)?.clone(),
                kind: from_text::<PackLinkKind>(&row.kind).ok()?,
                role: row.role,
                sort: row.sort,
            })
        });
        Ok(without_surplus(found.collect()))
    }
}

/// Drops the links the importer would refuse, which trashing and restoring can leave behind:
/// a second parent, a second next quest.
fn without_surplus(mut links: Vec<PackLink>) -> Vec<PackLink> {
    let mut parents = HashSet::new();
    let mut followed = HashSet::new();
    links.retain(|l| match l.kind {
        PackLinkKind::LocatedIn | PackLinkKind::SubQuestOf => {
            parents.insert((l.kind, l.from.clone()))
        }
        PackLinkKind::Follows => {
            let first = parents.insert((l.kind, l.from.clone()));
            first && followed.insert(l.to.clone())
        }
        _ => true,
    });
    links
}

/// Picks the live entities and maps of `selection`, adds the place of each map, and copies
/// them in section order with the links among them. The result is checked like an import.
pub(super) fn plan(
    conn: &Connection,
    root: &Path,
    selection: &PackSelection,
) -> Result<Plan, AppError> {
    let mut maps = selection
        .map_ids
        .iter()
        .collect::<HashSet<_>>()
        .into_iter()
        .map(|id| live_map(conn, id))
        .collect::<Result<Vec<_>, _>>()?;
    maps.sort_by(|a, b| a.sort.total_cmp(&b.sort).then_with(|| a.id.cmp(&b.id)));
    let mut chosen: HashSet<String> = selection.entity_ids.iter().cloned().collect();
    let added_places = maps
        .iter()
        .filter(|m| chosen.insert(m.place_id.clone()))
        .count();
    let mut rows = entities::all_live(conn)?;
    rows.retain(|r| chosen.remove(&r.id));
    // What is left was not found among the live entities.
    if let Some(missing) = chosen.into_iter().next() {
        return Err(AppError::NotFound(missing));
    }
    let numbered = |ids: Vec<&String>, prefix: &str| {
        ids.into_iter()
            .enumerate()
            .map(|(n, id)| (id.clone(), format!("{prefix}{}", n + 1)))
            .collect()
    };
    let mut builder = Builder {
        conn,
        root,
        entity_ids: numbered(rows.iter().map(|r| &r.id).collect(), "e"),
        map_ids: numbered(maps.iter().map(|m| &m.id).collect(), "m"),
        names: entities::all_names(conn)?,
        files: assets::file_names(conn)?,
        image_files: BTreeMap::new(),
        plain_mentions: 0,
    };
    let order: Vec<String> = rows.iter().map(|r| r.id.clone()).collect();
    let entities = rows
        .into_iter()
        .map(|row| builder.entity(row))
        .collect::<Result<Vec<_>, _>>()?;
    let links = builder.links(&order)?;
    let pack_maps = maps
        .into_iter()
        .map(|m| builder.map(m))
        .collect::<Result<Vec<_>, _>>()?;
    let system_name = match campaign::get(conn)?.and_then(|c| c.stat_template_id) {
        Some(id) => stat_templates::system(conn, &id)?.map(|s| s.name),
        None => None,
    };
    let pack = Pack {
        manifest: Manifest {
            format: PACK_FORMAT.into(),
            format_version: PACK_FORMAT_VERSION,
            name: "Pack".into(),
            version: "1".into(),
            author: String::new(),
            license: String::new(),
            system_name,
        },
        entities: PackEntities { entities, links },
        maps: pack_maps,
        images: builder.image_files.keys().cloned().collect(),
    };
    validate(&pack)?;
    Ok(Plan {
        pack,
        image_files: builder.image_files,
        added_places: u32::try_from(added_places).unwrap_or(u32::MAX),
        plain_mentions: builder.plain_mentions,
    })
}
