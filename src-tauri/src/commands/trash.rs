use crate::commands::campaign::{with_open, AppState, OpenCampaign};
use crate::commands::entities::{fetch, live_row};
use crate::db::entities::{self, EntityRow};
use crate::db::{self, folders};
use crate::domain::entity::{Entity, EntitySummary, EntityType};
use crate::error::AppError;
use crate::undo::Recorder;
use rusqlite::Connection;
use tauri::State;

fn trashed_row(open: &OpenCampaign, id: &str) -> Result<EntityRow, AppError> {
    let row = entities::row(&open.conn, id)?.ok_or_else(|| AppError::NotFound(id.into()))?;
    if row.deleted_at.is_none() {
        return Err(AppError::NotInTrash);
    }
    Ok(row)
}

/// Deletes trashed entities for good. Not undoable, so the history is dropped: it may refer to them.
fn destroy(open: &mut OpenCampaign, ids: &[String]) -> Result<(), AppError> {
    let tx = open.conn.transaction()?;
    for id in ids {
        entities::delete(&tx, id)?;
    }
    tx.commit()?;
    open.undo.clear();
    Ok(())
}

pub(crate) fn trash_in(
    conn: &Connection,
    rec: &mut Recorder,
    id: &str,
) -> Result<Entity, AppError> {
    let row = live_row(conn, id)?;
    rec.track_entity(conn, id)?;
    let now = db::now(conn)?;
    let row = EntityRow {
        deleted_at: Some(now.clone()),
        updated_at: now,
        ..row
    };
    entities::upsert(conn, &row)?;
    fetch(conn, id)
}

/// Moves an entity to the Trash.
pub fn trash(state: &AppState, id: &str) -> Result<Entity, AppError> {
    with_open(state, |open| open.write(|tx, rec| trash_in(tx, rec, id)))
}

/// Restores an entity from the Trash, to the root if its folder is gone.
pub fn restore(state: &AppState, id: &str) -> Result<Entity, AppError> {
    with_open(state, |open| {
        let row = trashed_row(open, id)?;
        open.write(|tx, rec| {
            rec.track_entity(tx, id)?;
            let folder_id = match &row.folder_id {
                Some(f) if folders::get(tx, f)?.is_some() => row.folder_id.clone(),
                _ => None,
            };
            let row = EntityRow {
                deleted_at: None,
                folder_id,
                updated_at: db::now(tx)?,
                ..row
            };
            entities::upsert(tx, &row)?;
            fetch(tx, id)
        })
    })
}

/// Lists the Trash, optionally for one section.
pub fn list(
    state: &AppState,
    entity_type: Option<EntityType>,
) -> Result<Vec<EntitySummary>, AppError> {
    with_open(state, |open| entities::list_trash(&open.conn, entity_type))
}

/// Permanently deletes one trashed entity.
pub fn purge(state: &AppState, id: &str) -> Result<(), AppError> {
    with_open(state, |open| {
        trashed_row(open, id)?;
        destroy(open, &[id.to_string()])
    })
}

/// Permanently deletes everything in the Trash; returns how many entities went.
pub fn empty(state: &AppState) -> Result<usize, AppError> {
    with_open(state, |open| {
        let ids = entities::trashed_ids(&open.conn)?;
        destroy(open, &ids)?;
        Ok(ids.len())
    })
}

/// Moves an entity to the Trash.
#[tauri::command]
#[specta::specta]
pub fn trash_entity(state: State<'_, AppState>, id: String) -> Result<Entity, AppError> {
    trash(&state, &id)
}

/// Restores an entity from the Trash.
#[tauri::command]
#[specta::specta]
pub fn restore_entity(state: State<'_, AppState>, id: String) -> Result<Entity, AppError> {
    restore(&state, &id)
}

/// Lists the Trash, optionally for one section.
#[tauri::command]
#[specta::specta]
pub fn list_trash(
    state: State<'_, AppState>,
    entity_type: Option<EntityType>,
) -> Result<Vec<EntitySummary>, AppError> {
    list(&state, entity_type)
}

/// Permanently deletes a trashed entity.
#[tauri::command]
#[specta::specta]
pub fn purge_entity(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    purge(&state, &id)
}

/// Permanently deletes everything in the Trash.
#[tauri::command]
#[specta::specta]
pub fn empty_trash(state: State<'_, AppState>) -> Result<u32, AppError> {
    empty(&state).map(|n| n as u32)
}
