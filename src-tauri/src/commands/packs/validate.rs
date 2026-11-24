//! Rules a pack must meet before import: no dangling or duplicate ids, valid data and geometry.

use super::read::Pack;
use crate::domain::entity::{EntityType, RelationKind};
use crate::domain::map::{AreaInput, MapKind, PinInput, PinKind, TokenInput};
use crate::domain::pack::{PackLink, PackLinkKind, PackMap};
use crate::error::AppError;
use std::collections::{HashMap, HashSet};

const MAX_NAME_CHARS: usize = 120;

pub(super) fn bad(message: impl Into<String>) -> AppError {
    AppError::InvalidPack(message.into())
}

/// Rewords any error of a value that came from the pack.
fn invalid(e: AppError) -> AppError {
    bad(e.to_string())
}

/// Ids must be unique and non-empty.
fn unique<'a>(ids: impl Iterator<Item = &'a str>, what: &str) -> Result<(), AppError> {
    let mut seen = HashSet::new();
    for id in ids {
        if id.is_empty() || !seen.insert(id) {
            return Err(bad(format!("duplicate or empty {what} id")));
        }
    }
    Ok(())
}

/// Entities by id, with their types.
type Types<'a> = HashMap<&'a str, EntityType>;

fn exists(types: &Types, id: &str) -> Result<(), AppError> {
    types
        .contains_key(id)
        .then_some(())
        .ok_or_else(|| bad(format!("{id} is not in the pack")))
}

/// Checks the whole pack, so a failure can never leave half of it imported.
pub(super) fn validate(pack: &Pack) -> Result<(), AppError> {
    let name = pack.manifest.name.trim();
    if !(1..=MAX_NAME_CHARS).contains(&name.chars().count()) {
        return Err(bad("the pack needs a name of 1 to 120 characters"));
    }
    let entities = &pack.entities.entities;
    unique(entities.iter().map(|e| e.id.as_str()), "entity")?;
    let types: Types = entities
        .iter()
        .map(|e| (e.id.as_str(), e.data.entity_type()))
        .collect();
    let images: HashSet<&str> = pack.images.iter().map(String::as_str).collect();
    for entity in entities {
        if entity.name.trim().is_empty() {
            return Err(bad("an entity has no name"));
        }
        entity.data.validate().map_err(invalid)?;
        if entity.image.as_deref().is_some_and(|i| !images.contains(i)) {
            return Err(bad(format!("the image of {} is missing", entity.name)));
        }
        for id in entity.body.iter().flat_map(|b| b.mention_ids()) {
            exists(&types, &id)?;
        }
    }
    check_links(&pack.entities.links, &types)?;
    unique(pack.maps.iter().map(|m| m.id.as_str()), "map")?;
    let places: Vec<&str> = pack.maps.iter().map(|m| m.place.as_str()).collect();
    unique(places.iter().copied(), "map place")?;
    let map_ids: HashSet<&str> = pack.maps.iter().map(|m| m.id.as_str()).collect();
    for map in &pack.maps {
        if types.get(map.place.as_str()) != Some(&EntityType::Place) {
            return Err(bad("a map must belong to a place of the pack"));
        }
        if !images.contains(map.image.as_str()) {
            return Err(bad("the image of a map is missing"));
        }
        check_map(map, &types, &map_ids)?;
    }
    Ok(())
}

fn check_map(map: &PackMap, types: &Types, map_ids: &HashSet<&str>) -> Result<(), AppError> {
    if map.kind == MapKind::World && map.is_combat {
        return Err(bad("the world map cannot be a combat map"));
    }
    map.grid.validate().map_err(invalid)?;
    unique(map.tokens.iter().map(|t| t.id.as_str()), "token")?;
    unique(map.pins.iter().map(|p| p.id.as_str()), "pin")?;
    unique(map.areas.iter().map(|a| a.id.as_str()), "area")?;
    for t in &map.tokens {
        let input = TokenInput {
            entity_id: t.entity.clone(),
            label: t.label.clone(),
            x: t.x,
            y: t.y,
            size: t.size,
            alignment: t.alignment,
            hidden: t.hidden,
        };
        input.validate().map_err(invalid)?;
        t.entity.iter().try_for_each(|e| exists(types, e))?;
    }
    for p in &map.pins {
        let input = PinInput {
            kind: p.kind,
            x: p.x,
            y: p.y,
            color: p.color,
            label: p.label.clone(),
            body: p.body.clone(),
            target_entity_id: p.entity.clone(),
            target_map_id: p.map.clone(),
            icon: p.icon.clone(),
            scale: p.scale,
            hidden: p.hidden,
        };
        input.validate().map_err(invalid)?;
        p.entity.iter().try_for_each(|e| exists(types, e))?;
        for id in p.body.iter().flat_map(|b| b.mention_ids()) {
            exists(types, &id)?;
        }
        if let Some(target) = &p.map {
            let own_door = p.kind == PinKind::Link && *target == map.id;
            if own_door || !map_ids.contains(target.as_str()) {
                return Err(bad("a map link points to a map it cannot reach"));
            }
        }
    }
    for a in &map.areas {
        AreaInput {
            rect: a.rect.clone(),
            body: a.body.clone(),
        }
        .validate()
        .map_err(invalid)?;
    }
    Ok(())
}

fn check_links(links: &[PackLink], types: &Types) -> Result<(), AppError> {
    let mut seen = HashSet::new();
    let mut pairs = HashSet::new();
    for link in links {
        exists(types, &link.from)?;
        exists(types, &link.to)?;
        if link.from == link.to || !seen.insert((&link.from, &link.to, link.kind)) {
            return Err(bad("a link points to itself or is repeated"));
        }
        if (types[link.from.as_str()], types[link.to.as_str()]) != link.kind.ends() {
            return Err(bad("a link joins entities of the wrong types"));
        }
        if link.kind == PackLinkKind::FactionRelation {
            let known = link.role.as_deref().and_then(RelationKind::parse);
            let (a, b) = (&link.from, &link.to);
            // One row per pair, whichever way it points.
            if known.is_none() || !pairs.insert((a.min(b), a.max(b))) {
                return Err(bad("a faction relation is invalid or repeated"));
            }
        }
    }
    for kind in [
        PackLinkKind::LocatedIn,
        PackLinkKind::SubQuestOf,
        PackLinkKind::Follows,
    ] {
        check_chain(links, kind)?;
    }
    Ok(())
}

/// A place sits in one place, a quest has one parent and one next quest, and none loop.
fn check_chain(links: &[PackLink], kind: PackLinkKind) -> Result<(), AppError> {
    let of_kind = || links.iter().filter(move |l| l.kind == kind);
    let mut up = HashMap::new();
    let mut targets = HashSet::new();
    for l in of_kind() {
        let single_target = kind != PackLinkKind::Follows || targets.insert(&l.to);
        if up.insert(&l.from, &l.to).is_some() || !single_target {
            return Err(bad("a link chain branches where it cannot"));
        }
    }
    for start in up.keys() {
        let mut seen = HashSet::new();
        let mut current = *start;
        while let Some(next) = up.get(current) {
            if !seen.insert(next) {
                return Err(bad("a link chain loops"));
            }
            current = next;
        }
    }
    Ok(())
}
