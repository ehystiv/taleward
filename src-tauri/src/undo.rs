//! Command stack (ADR 0009): every write records the full rows it touched before and after,
//! so undo re-applies the "before" images and redo the "after" images.

use crate::commands::campaign::{with_open, AppState};
use crate::commands::fog::FogStore;
use crate::db::entities::{self, EntityRow};
use crate::db::links::{self, LinkRow};
use crate::db::{campaign, encounters, events, folders, guided_path, map_items, maps};
use crate::domain::campaign::Campaign;
use crate::domain::combat::EncounterState;
use crate::domain::event::Event;
use crate::domain::fog::FogMask;
use crate::domain::folder::Folder;
use crate::domain::map::{Area, Map, Pin, Token};
use crate::error::AppError;
use rusqlite::{Connection, Transaction};
use std::collections::HashSet;

/// Maximum number of undoable steps kept in memory.
const CAP: usize = 100;

/// Full image of one thing a write can touch; `None` means the row does not exist.
#[derive(Debug, Clone, PartialEq)]
pub enum RowImage {
    Entity(String, Option<EntityRow>),
    Folder(String, Option<Folder>),
    Event(String, Option<Event>),
    Map(String, Option<Map>),
    Token(String, Option<Token>),
    Pin(String, Option<Pin>),
    Area(String, Option<Area>),
    /// The round counter and active token of a map, keyed by map id.
    Encounter(String, Option<EncounterState>),
    /// The editable fields of the campaign row: name, calendar, game time, weather, currency, background.
    Campaign(Campaign),
    /// The has_spell / has_item links owned by an entity.
    Links(String, Vec<LinkRow>),
    /// The member_of / follows / sub_quest_of / faction_relation / located_in / note_of links leaving an entity.
    Structure(String, Vec<LinkRow>),
    /// The entity ids a guided-path step created, keyed by step; its fields are never rolled back.
    GuidedCreated(u8, Vec<String>),
    /// The PNG-encoded fog mask of a map; compressed because a 2048 px mask is 4 MiB raw.
    Fog(String, Vec<u8>),
}

impl RowImage {
    fn capture_again(&self, conn: &Connection) -> Result<Self, AppError> {
        Ok(match self {
            Self::Entity(id, _) => Self::Entity(id.clone(), entities::row(conn, id)?),
            Self::Folder(id, _) => Self::Folder(id.clone(), folders::get(conn, id)?),
            Self::Event(id, _) => Self::Event(id.clone(), events::get(conn, id)?),
            Self::Map(id, _) => Self::Map(id.clone(), maps::get(conn, id)?),
            Self::Token(id, _) => Self::Token(id.clone(), map_items::token(conn, id)?),
            Self::Pin(id, _) => Self::Pin(id.clone(), map_items::pin(conn, id)?),
            Self::Area(id, _) => Self::Area(id.clone(), map_items::area(conn, id)?),
            Self::Encounter(id, _) => Self::Encounter(id.clone(), encounters::get(conn, id)?),
            Self::Campaign(_) => {
                Self::Campaign(campaign::get(conn)?.ok_or(AppError::NotACampaign)?)
            }
            Self::Links(id, _) => Self::Links(id.clone(), links::of(conn, id)?),
            Self::Structure(id, _) => Self::Structure(id.clone(), links::structure_of(conn, id)?),
            Self::GuidedCreated(step, _) => {
                Self::GuidedCreated(*step, guided_path::get(conn, *step)?.created)
            }
            // Fog lives in memory; its change is built by `fog_change`, never recaptured.
            Self::Fog(..) => self.clone(),
        })
    }

    /// What this image is about: two images of the same target replace one another.
    fn target(&self) -> (u8, String) {
        match self {
            Self::Entity(id, _) => (0, id.clone()),
            Self::Folder(id, _) => (1, id.clone()),
            Self::Event(id, _) => (2, id.clone()),
            Self::Map(id, _) => (3, id.clone()),
            Self::Token(id, _) => (4, id.clone()),
            Self::Pin(id, _) => (5, id.clone()),
            Self::Area(id, _) => (6, id.clone()),
            Self::Encounter(id, _) => (7, id.clone()),
            Self::Campaign(_) => (8, String::new()),
            Self::Links(id, _) => (9, id.clone()),
            Self::Structure(id, _) => (10, id.clone()),
            Self::GuidedCreated(step, _) => (11, step.to_string()),
            Self::Fog(id, _) => (12, id.clone()),
        }
    }
}

/// What one write changed: the images before and after it.
#[derive(Debug, Clone, PartialEq)]
pub struct Change {
    before: Vec<RowImage>,
    after: Vec<RowImage>,
}

/// Collects the "before" images of everything a write is about to touch.
#[derive(Default)]
pub struct Recorder {
    before: Vec<RowImage>,
    /// Targets already in `before`, so tracking stays fast in large writes.
    tracked: HashSet<(u8, String)>,
}

impl Recorder {
    fn track(&mut self, image: RowImage) {
        if self.tracked.insert(image.target()) {
            self.before.push(image);
        }
    }

    /// Call before writing the entity row (including when it is about to be created).
    pub fn track_entity(&mut self, conn: &Connection, id: &str) -> Result<(), AppError> {
        self.track(RowImage::Entity(id.into(), entities::row(conn, id)?));
        Ok(())
    }

    /// Call before writing the folder row.
    pub fn track_folder(&mut self, conn: &Connection, id: &str) -> Result<(), AppError> {
        self.track(RowImage::Folder(id.into(), folders::get(conn, id)?));
        Ok(())
    }

    /// Call before writing the event row (including when it is about to be created).
    pub fn track_event(&mut self, conn: &Connection, id: &str) -> Result<(), AppError> {
        self.track(RowImage::Event(id.into(), events::get(conn, id)?));
        Ok(())
    }

    /// Call before writing the map row (including when it is about to be created).
    pub fn track_map(&mut self, conn: &Connection, id: &str) -> Result<(), AppError> {
        self.track(RowImage::Map(id.into(), maps::get(conn, id)?));
        Ok(())
    }

    /// Call before writing the token row (including when it is about to be created).
    pub fn track_token(&mut self, conn: &Connection, id: &str) -> Result<(), AppError> {
        self.track(RowImage::Token(id.into(), map_items::token(conn, id)?));
        Ok(())
    }

    /// Call before writing the pin row (including when it is about to be created).
    pub fn track_pin(&mut self, conn: &Connection, id: &str) -> Result<(), AppError> {
        self.track(RowImage::Pin(id.into(), map_items::pin(conn, id)?));
        Ok(())
    }

    /// Call before writing the area row (including when it is about to be created).
    pub fn track_area(&mut self, conn: &Connection, id: &str) -> Result<(), AppError> {
        self.track(RowImage::Area(id.into(), map_items::area(conn, id)?));
        Ok(())
    }

    /// Call before writing or deleting the encounter counters of a map.
    pub fn track_encounter(&mut self, conn: &Connection, map_id: &str) -> Result<(), AppError> {
        self.track(RowImage::Encounter(
            map_id.into(),
            encounters::get(conn, map_id)?,
        ));
        Ok(())
    }

    /// Call before changing the name, calendar, game time, weather, currency or background.
    pub fn track_campaign(&mut self, conn: &Connection) -> Result<(), AppError> {
        let current = campaign::get(conn)?.ok_or(AppError::NotACampaign)?;
        self.track(RowImage::Campaign(current));
        Ok(())
    }

    /// Call before replacing the links of an entity.
    pub fn track_links(&mut self, conn: &Connection, owner_id: &str) -> Result<(), AppError> {
        self.track(RowImage::Links(owner_id.into(), links::of(conn, owner_id)?));
        Ok(())
    }

    /// Call before adding or removing chain, sub-quest, membership, relation or location links of an entity.
    pub fn track_structure(&mut self, conn: &Connection, owner_id: &str) -> Result<(), AppError> {
        self.track(RowImage::Structure(
            owner_id.into(),
            links::structure_of(conn, owner_id)?,
        ));
        Ok(())
    }

    /// Call before changing which entities a guided-path step created.
    pub fn track_guided_created(&mut self, conn: &Connection, step: u8) -> Result<(), AppError> {
        self.track(RowImage::GuidedCreated(
            step,
            guided_path::get(conn, step)?.created,
        ));
        Ok(())
    }

    /// Captures the "after" images once the write is done.
    pub fn finish(self, conn: &Connection) -> Result<Change, AppError> {
        let after = self
            .before
            .iter()
            .map(|i| i.capture_again(conn))
            .collect::<Result<_, _>>()?;
        Ok(Change {
            before: self.before,
            after,
        })
    }
}

/// The change of one fog operation: the mask PNG before and after it.
pub fn fog_change(map_id: &str, before: Vec<u8>, after: Vec<u8>) -> Change {
    Change {
        before: vec![RowImage::Fog(map_id.into(), before)],
        after: vec![RowImage::Fog(map_id.into(), after)],
    }
}

/// Writes a set of images in one transaction, replacing what is there. Fog masks live in memory:
/// they are decoded inside the transaction, so a bad snapshot aborts it, and swapped in after it.
fn apply(conn: &mut Connection, fog: &mut FogStore, images: &[RowImage]) -> Result<(), AppError> {
    let tx: Transaction = conn.transaction()?;
    // Images are written in any order, so parents may arrive after children.
    tx.pragma_update(None, "defer_foreign_keys", true)?;
    for image in images {
        match image {
            RowImage::Entity(id, None) => entities::delete(&tx, id)?,
            RowImage::Folder(id, None) => folders::delete(&tx, id)?,
            RowImage::Event(id, None) => events::delete(&tx, id)?,
            RowImage::Map(id, None) => maps::delete(&tx, id)?,
            RowImage::Token(id, None) => map_items::delete_token(&tx, id)?,
            RowImage::Pin(id, None) => map_items::delete_pin(&tx, id)?,
            RowImage::Area(id, None) => map_items::delete_area(&tx, id)?,
            RowImage::Encounter(id, None) => encounters::delete(&tx, id)?,
            _ => {}
        }
    }
    for image in images {
        match image {
            RowImage::Folder(_, Some(folder)) => folders::upsert(&tx, folder)?,
            RowImage::Event(_, Some(event)) => events::upsert(&tx, event)?,
            RowImage::Campaign(c) => campaign::save(&tx, c)?,
            _ => {}
        }
    }
    for image in images {
        if let RowImage::Entity(_, Some(row)) = image {
            entities::upsert(&tx, row)?;
        }
    }
    for image in images {
        if let RowImage::Map(_, Some(map)) = image {
            // The camera is saved outside the history: keep where it is now.
            let viewport = maps::get(&tx, &map.id)?.map_or(map.viewport.clone(), |m| m.viewport);
            maps::upsert(
                &tx,
                &Map {
                    viewport,
                    ..map.clone()
                },
            )?;
        }
    }
    for image in images {
        match image {
            RowImage::Token(_, Some(token)) => map_items::upsert_token(&tx, token)?,
            RowImage::Pin(_, Some(pin)) => map_items::upsert_pin(&tx, pin)?,
            RowImage::Area(_, Some(area)) => map_items::upsert_area(&tx, area)?,
            _ => {}
        }
    }
    // After the tokens, which the active token points to.
    for image in images {
        if let RowImage::Encounter(_, Some(state)) = image {
            encounters::upsert(&tx, state)?;
        }
    }
    for image in images {
        if let RowImage::Links(owner, rows) = image {
            links::replace(&tx, owner, rows)?;
        }
        if let RowImage::Structure(owner, rows) = image {
            links::replace_structure(&tx, owner, rows)?;
        }
    }
    for image in images {
        if let RowImage::GuidedCreated(step, created) = image {
            guided_path::set_created(&tx, *step, created)?;
        }
    }
    let mut masks = vec![];
    for image in images {
        if let RowImage::Fog(id, png) = image {
            if let Some(map) = maps::get(&tx, id)? {
                masks.push((id.clone(), FogMask::from_png(png, map.width, map.height)?));
            }
        }
    }
    tx.commit()?;
    for (id, mask) in masks {
        fog.restore(&id, mask);
    }
    Ok(())
}

/// Undo and redo history of the open campaign.
#[derive(Default)]
pub struct UndoStack {
    undo: Vec<Change>,
    redo: Vec<Change>,
}

impl UndoStack {
    /// Records a new change; a new write invalidates the redo history.
    pub fn push(&mut self, change: Change) {
        self.redo.clear();
        self.undo.push(change);
        if self.undo.len() > CAP {
            self.undo.remove(0);
        }
    }

    /// Forgets all history (after destructive writes that cannot be undone).
    pub fn clear(&mut self) {
        self.undo.clear();
        self.redo.clear();
    }

    /// Whether there is a step to undo and one to redo.
    pub fn status(&self) -> (bool, bool) {
        (!self.undo.is_empty(), !self.redo.is_empty())
    }

    /// Reverts the latest change; returns false when there is nothing to undo.
    pub fn undo(&mut self, conn: &mut Connection, fog: &mut FogStore) -> Result<bool, AppError> {
        let Some(change) = self.undo.pop() else {
            return Ok(false);
        };
        if let Err(e) = apply(conn, fog, &change.before) {
            self.undo.push(change);
            return Err(e);
        }
        self.redo.push(change);
        Ok(true)
    }

    /// Re-applies the latest undone change; returns false when there is nothing to redo.
    pub fn redo(&mut self, conn: &mut Connection, fog: &mut FogStore) -> Result<bool, AppError> {
        let Some(change) = self.redo.pop() else {
            return Ok(false);
        };
        if let Err(e) = apply(conn, fog, &change.after) {
            self.redo.push(change);
            return Err(e);
        }
        self.undo.push(change);
        Ok(true)
    }
}

/// Undoes the latest write of the open campaign.
pub fn undo(state: &AppState) -> Result<bool, AppError> {
    with_open(state, |open| open.undo.undo(&mut open.conn, &mut open.fog))
}

/// Redoes the latest undone write of the open campaign.
pub fn redo(state: &AppState) -> Result<bool, AppError> {
    with_open(state, |open| open.undo.redo(&mut open.conn, &mut open.fog))
}

/// Whether the open campaign has something to undo and something to redo.
pub fn status(state: &AppState) -> Result<(bool, bool), AppError> {
    with_open(state, |open| Ok(open.undo.status()))
}
