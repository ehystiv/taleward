use crate::commands::campaign::{with_open, AppState};
use crate::commands::entities::{create_in, fetch, invalid, live_typed};
use crate::commands::quests::summaries;
use crate::db::links::{self, LinkRow};
use crate::domain::entity::{Entity, EntityInput, EntityType, PlaceTree};
use crate::error::AppError;
use crate::undo::Recorder;
use rusqlite::Connection;
use std::collections::HashSet;
use tauri::State;

const LOCATED_IN: &str = "located_in";

/// The live places a place sits in (outermost first) and the places it contains. The chain
/// stops at the first place in the Trash, and at a cycle should the data ever hold one.
pub fn tree(state: &AppState, id: &str) -> Result<PlaceTree, AppError> {
    with_open(state, |open| {
        let conn = &open.conn;
        live_typed(conn, id, EntityType::Place)?;
        let mut ancestors = vec![];
        let mut seen = HashSet::from([id.to_string()]);
        let mut current = id.to_string();
        while let Some(parent) = summaries(conn, &current, LOCATED_IN, true)?.pop() {
            if !seen.insert(parent.id.clone()) {
                break;
            }
            current = parent.id.clone();
            ancestors.push(parent);
        }
        ancestors.reverse();
        Ok(PlaceTree {
            ancestors,
            children: summaries(conn, id, LOCATED_IN, false)?,
        })
    })
}

/// Whether `target` is `start` or sits above it, following `located_in` links (Trash included,
/// so restoring a place can never close a loop).
fn is_above(conn: &Connection, target: &str, start: &str) -> Result<bool, AppError> {
    let mut seen = HashSet::new();
    let mut current = start.to_string();
    loop {
        if current == target {
            return Ok(true);
        }
        let parents = links::structure_of(conn, &current)?;
        let Some(parent) = parents.iter().find(|l| l.kind == LOCATED_IN) else {
            return Ok(false);
        };
        if !seen.insert(current) {
            return Ok(false);
        }
        current = parent.to_id.clone();
    }
}

/// Points the `located_in` link of `id` at `parent_id`; the place goes last among its new siblings.
fn locate(
    conn: &Connection,
    rec: &mut Recorder,
    id: &str,
    parent_id: Option<&str>,
) -> Result<(), AppError> {
    live_typed(conn, id, EntityType::Place)?;
    if let Some(parent_id) = parent_id {
        live_typed(conn, parent_id, EntityType::Place)?;
        if is_above(conn, id, parent_id)? {
            return Err(invalid(
                "a place cannot be inside itself or inside what it contains",
            ));
        }
    }
    rec.track_structure(conn, id)?;
    let mut rows = links::structure_of(conn, id)?;
    rows.retain(|l| l.kind != LOCATED_IN);
    if let Some(parent_id) = parent_id {
        rows.push(LinkRow {
            from_id: id.into(),
            to_id: parent_id.into(),
            kind: LOCATED_IN.into(),
            role: None,
            sort: links::next_sort(conn, parent_id, LOCATED_IN)?,
        });
    }
    links::replace_structure(conn, id, &rows)
}

/// Moves a place inside another one, or out of its parent with `None`. Nothing happens, and no
/// undo step is recorded, when the place is already there.
pub fn set_parent(state: &AppState, id: &str, parent_id: Option<&str>) -> Result<(), AppError> {
    with_open(state, |open| {
        live_typed(&open.conn, id, EntityType::Place)?;
        if let Some(parent_id) = parent_id {
            live_typed(&open.conn, parent_id, EntityType::Place)?;
        }
        let mut current = links::structure_of(&open.conn, id)?;
        current.retain(|l| l.kind == LOCATED_IN);
        let unchanged = match parent_id {
            Some(parent_id) => current.len() == 1 && current[0].to_id == parent_id,
            None => current.is_empty(),
        };
        if unchanged {
            return Ok(());
        }
        open.write(|tx, rec| locate(tx, rec, id, parent_id))
    })
}

/// Creates a place inside another one as a single undo step.
pub fn create_inside(
    state: &AppState,
    parent_id: &str,
    input: EntityInput,
) -> Result<Entity, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            live_typed(tx, parent_id, EntityType::Place)?;
            if input.entity_type != EntityType::Place {
                return Err(invalid("only a place can be created inside a place"));
            }
            let place = create_in(tx, rec, input)?;
            locate(tx, rec, &place.id, Some(parent_id))?;
            fetch(tx, &place.id)
        })
    })
}

/// Returns the places a place sits in and what it contains.
#[tauri::command]
#[specta::specta]
pub fn place_tree(state: State<'_, AppState>, id: String) -> Result<PlaceTree, AppError> {
    tree(&state, &id)
}

/// Moves a place inside another place, or to the top level with no parent.
#[tauri::command]
#[specta::specta]
pub fn set_place_parent(
    state: State<'_, AppState>,
    id: String,
    parent_id: Option<String>,
) -> Result<(), AppError> {
    set_parent(&state, &id, parent_id.as_deref())
}

/// Creates a place inside another place.
#[tauri::command]
#[specta::specta]
pub fn create_place_inside(
    state: State<'_, AppState>,
    parent_id: String,
    input: EntityInput,
) -> Result<Entity, AppError> {
    create_inside(&state, &parent_id, input)
}
