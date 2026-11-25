use crate::commands::campaign::{with_open, AppState};
use crate::commands::entities::invalid;
use crate::db::{self, entities, folders, maps};
use crate::domain::entity::EntityType;
use crate::domain::folder::Folder;
use crate::domain::ordering;
use crate::error::AppError;
use crate::undo::Recorder;
use rusqlite::Connection;
use tauri::State;

fn not_found(id: &str) -> AppError {
    AppError::NotFound(id.into())
}

fn check_scope(scope: &str) -> Result<(), AppError> {
    if scope == "map" || EntityType::parse(scope).is_some() {
        Ok(())
    } else {
        Err(invalid("unknown folder scope"))
    }
}

fn clean_name(name: &str) -> Result<String, AppError> {
    let name = name.trim();
    if name.is_empty() {
        return Err(invalid("the name is empty"));
    }
    Ok(name.into())
}

fn check_parent(conn: &Connection, scope: &str, parent_id: Option<&str>) -> Result<(), AppError> {
    if let Some(parent_id) = parent_id {
        let parent = folders::get(conn, parent_id)?.ok_or_else(|| not_found(parent_id))?;
        if parent.scope != scope {
            return Err(invalid("the parent belongs to another section"));
        }
    }
    Ok(())
}

/// Computes the `sort` for `id` among the folders of a parent, renumbering siblings if needed.
fn place(
    conn: &Connection,
    rec: &mut Recorder,
    folder: &Folder,
    neighbours: (Option<&str>, Option<&str>),
) -> Result<f64, AppError> {
    let parent_id = folder.parent_id.as_deref();
    let siblings = folders::siblings(conn, &folder.scope, parent_id, &folder.id)?;
    let placement = ordering::place(&siblings, neighbours.0, neighbours.1)?;
    for (sibling_id, sort) in &placement.renumbered {
        rec.track_folder(conn, sibling_id)?;
        let sibling = folders::get(conn, sibling_id)?.ok_or_else(|| not_found(sibling_id))?;
        folders::upsert(
            conn,
            &Folder {
                sort: *sort,
                ..sibling
            },
        )?;
    }
    Ok(placement.sort)
}

pub(crate) fn create_in(
    conn: &Connection,
    rec: &mut Recorder,
    scope: &str,
    name: &str,
    parent_id: Option<String>,
) -> Result<Folder, AppError> {
    check_scope(scope)?;
    let name = clean_name(name)?;
    check_parent(conn, scope, parent_id.as_deref())?;
    let mut folder = Folder {
        id: db::new_id(),
        scope: scope.into(),
        name,
        parent_id,
        sort: 0.0,
    };
    rec.track_folder(conn, &folder.id)?;
    folder.sort = place(conn, rec, &folder, (None, None))?;
    folders::upsert(conn, &folder)?;
    Ok(folder)
}

fn rename_in(
    conn: &Connection,
    rec: &mut Recorder,
    id: &str,
    name: &str,
) -> Result<Folder, AppError> {
    let folder = folders::get(conn, id)?.ok_or_else(|| not_found(id))?;
    let renamed = Folder {
        name: clean_name(name)?,
        ..folder
    };
    rec.track_folder(conn, id)?;
    folders::upsert(conn, &renamed)?;
    Ok(renamed)
}

fn move_in(
    conn: &Connection,
    rec: &mut Recorder,
    id: &str,
    parent_id: Option<String>,
    neighbours: (Option<&str>, Option<&str>),
) -> Result<Folder, AppError> {
    let folder = folders::get(conn, id)?.ok_or_else(|| not_found(id))?;
    check_parent(conn, &folder.scope, parent_id.as_deref())?;
    if let Some(parent_id) = &parent_id {
        if folders::is_self_or_descendant(conn, id, parent_id)? {
            return Err(invalid("a folder cannot move into itself"));
        }
    }
    rec.track_folder(conn, id)?;
    let mut moved = Folder {
        parent_id,
        ..folder
    };
    moved.sort = place(conn, rec, &moved, neighbours)?;
    folders::upsert(conn, &moved)?;
    Ok(moved)
}

fn delete_in(conn: &Connection, rec: &mut Recorder, id: &str) -> Result<(), AppError> {
    folders::get(conn, id)?.ok_or_else(|| not_found(id))?;
    if folders::has_children(conn, id)?
        || !entities::in_folder(conn, id, false)?.is_empty()
        || !maps::in_folder(conn, id, false)?.is_empty()
    {
        return Err(AppError::FolderInUse);
    }
    rec.track_folder(conn, id)?;
    // Trashed entities fall back to the root through ON DELETE SET NULL.
    for trashed in entities::in_folder(conn, id, true)? {
        rec.track_entity(conn, &trashed)?;
    }
    for trashed in maps::in_folder(conn, id, true)? {
        rec.track_map(conn, &trashed)?;
    }
    folders::delete(conn, id)
}

/// Lists the folders of a section (or `map`) as a flat list ordered by sort.
pub fn list(state: &AppState, scope: &str) -> Result<Vec<Folder>, AppError> {
    with_open(state, |open| folders::list(&open.conn, scope))
}

/// Creates a folder at the end of its parent.
pub fn create(
    state: &AppState,
    scope: &str,
    name: &str,
    parent_id: Option<String>,
) -> Result<Folder, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| create_in(tx, rec, scope, name, parent_id))
    })
}

/// Renames a folder.
pub fn rename(state: &AppState, id: &str, name: &str) -> Result<Folder, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| rename_in(tx, rec, id, name))
    })
}

/// Moves a folder under a parent (or the root) after `after_id` or before `before_id`;
/// with neither it goes to the end. Cycles are rejected.
pub fn move_to(
    state: &AppState,
    id: &str,
    parent_id: Option<String>,
    after_id: Option<&str>,
    before_id: Option<&str>,
) -> Result<Folder, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| move_in(tx, rec, id, parent_id, (after_id, before_id)))
    })
}

/// Deletes an empty folder; entities in the Trash that pointed to it go to the root.
pub fn delete(state: &AppState, id: &str) -> Result<(), AppError> {
    with_open(state, |open| open.write(|tx, rec| delete_in(tx, rec, id)))
}

/// Lists the folders of a section.
#[tauri::command]
#[specta::specta]
pub fn list_folders(state: State<'_, AppState>, scope: String) -> Result<Vec<Folder>, AppError> {
    list(&state, &scope)
}

/// Creates a folder.
#[tauri::command]
#[specta::specta]
pub fn create_folder(
    state: State<'_, AppState>,
    scope: String,
    name: String,
    parent_id: Option<String>,
) -> Result<Folder, AppError> {
    create(&state, &scope, &name, parent_id)
}

/// Renames a folder.
#[tauri::command]
#[specta::specta]
pub fn rename_folder(
    state: State<'_, AppState>,
    id: String,
    name: String,
) -> Result<Folder, AppError> {
    rename(&state, &id, &name)
}

/// Moves a folder.
#[tauri::command]
#[specta::specta]
pub fn move_folder(
    state: State<'_, AppState>,
    id: String,
    parent_id: Option<String>,
    after_id: Option<String>,
    before_id: Option<String>,
) -> Result<Folder, AppError> {
    move_to(
        &state,
        &id,
        parent_id,
        after_id.as_deref(),
        before_id.as_deref(),
    )
}

/// Deletes an empty folder.
#[tauri::command]
#[specta::specta]
pub fn delete_folder(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    delete(&state, &id)
}
