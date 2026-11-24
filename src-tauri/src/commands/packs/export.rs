//! Reads the open campaign into the pieces of a content pack.

use crate::commands::entities::live_row;
use crate::commands::maps::live_map;
use crate::db::entities::{self, EntityRow};
use crate::db::{assets, campaign, links, map_items, stat_templates};
use crate::domain::entity::{Doc, EntityData, EntityType};
use crate::domain::map::{from_text, Map, PinKind};
use crate::domain::pack::{
    rewrite_mentions, Mention, PackArea, PackEntities, PackEntity, PackLink, PackLinkKind, PackMap,
    PackPin, PackSelection, PackToken,
};
use crate::error::AppError;
use rusqlite::Connection;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};

/// Everything an export writes, before it is turned into files.
pub(super) struct Plan {
    pub system_name: Option<String>,
    pub entities: PackEntities,
    pub maps: Vec<PackMap>,
    /// Image file name inside `images/` and where its bytes are.
    pub images: BTreeMap<String, PathBuf>,
    pub added_places: u32,
    pub plain_mentions: u32,
}

/// Local ids of the entities and maps in the pack, and the mention and image bookkeeping.
struct Builder<'a> {
    conn: &'a Connection,
    root: &'a Path,
    entity_ids: HashMap<String, String>,
    map_ids: HashMap<String, String>,
    images: BTreeMap<String, PathBuf>,
    plain_mentions: u32,
}

impl Builder<'_> {
    /// Copies a body; a mention of an entity outside the pack becomes its current name.
    fn body(&mut self, body: Option<Doc>) -> Result<Option<Doc>, AppError> {
        let Some(body) = body else { return Ok(None) };
        let (conn, ids) = (self.conn, &self.entity_ids);
        let mut plain = 0;
        let copy = rewrite_mentions(&body, &mut |id| {
            if let Some(local) = ids.get(id) {
                return Ok(Mention::Id(local.clone()));
            }
            Ok(match entities::names_of(conn, &[id.into()])?.remove(id) {
                Some(name) => {
                    plain += 1;
                    Mention::Text(name)
                }
                None => Mention::Drop,
            })
        })?;
        self.plain_mentions += plain;
        Ok(Some(copy))
    }

    /// Registers the image of an asset and returns its file name in the pack.
    fn image(&mut self, asset_id: &str) -> Result<String, AppError> {
        let asset =
            assets::get(self.conn, asset_id)?.ok_or_else(|| AppError::NotFound(asset_id.into()))?;
        let name = asset.file_name.trim_start_matches("assets/").to_owned();
        self.images
            .entry(name.clone())
            .or_insert_with(|| self.root.join(&asset.file_name));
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

    fn links_of(&self, id: &str) -> Result<Vec<PackLink>, AppError> {
        let rows = links::of(self.conn, id)?
            .into_iter()
            .chain(links::structure_of(self.conn, id)?);
        Ok(rows
            .filter_map(|row| {
                let kind = from_text::<PackLinkKind>(&row.kind).ok()?;
                Some(PackLink {
                    from: self.entity_ids.get(&row.from_id)?.clone(),
                    to: self.entity_ids.get(&row.to_id)?.clone(),
                    kind,
                    role: row.role,
                    sort: row.sort,
                })
            })
            .collect())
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
                (None, Some(id)) => entities::names_of(self.conn, &[id.into()])?.remove(id),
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
}

/// Picks the live entities and maps of `selection`, adds the place of each map, and copies
/// them in section order with the links among them.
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
    for id in &chosen {
        live_row(conn, id)?;
    }
    let mut rows = vec![];
    for entity_type in EntityType::ALL {
        for entity in entities::list(conn, entity_type, None, true)? {
            if chosen.contains(&entity.id) {
                rows.extend(entities::row(conn, &entity.id)?);
            }
        }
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
        images: BTreeMap::new(),
        plain_mentions: 0,
    };
    let ids: Vec<String> = rows.iter().map(|r| r.id.clone()).collect();
    let mut entities = vec![];
    for row in rows {
        entities.push(builder.entity(row)?);
    }
    let mut pack_links = vec![];
    for id in &ids {
        pack_links.extend(builder.links_of(id)?);
    }
    let pack_maps = maps
        .into_iter()
        .map(|m| builder.map(m))
        .collect::<Result<Vec<_>, _>>()?;
    let system_name = match campaign::get(conn)?.and_then(|c| c.stat_template_id) {
        Some(id) => stat_templates::system(conn, &id)?.map(|s| s.name),
        None => None,
    };
    Ok(Plan {
        system_name,
        entities: PackEntities {
            entities,
            links: pack_links,
        },
        maps: pack_maps,
        images: builder.images,
        added_places: u32::try_from(added_places).unwrap_or(u32::MAX),
        plain_mentions: builder.plain_mentions,
    })
}
