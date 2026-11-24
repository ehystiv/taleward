use crate::commands::campaign::{with_open, AppState};
use crate::commands::entities::live_typed;
use crate::commands::quests::summaries;
use crate::domain::entity::{EntityType, PlaceTree};
use crate::error::AppError;
use tauri::State;

/// The place a place is located in and the places it contains, skipping the Trash.
pub fn tree(state: &AppState, id: &str) -> Result<PlaceTree, AppError> {
    with_open(state, |open| {
        let conn = &open.conn;
        live_typed(conn, id, EntityType::Place)?;
        Ok(PlaceTree {
            parent: summaries(conn, id, "located_in", true)?.pop(),
            children: summaries(conn, id, "located_in", false)?,
        })
    })
}

/// Returns where a place is located and what it contains.
#[tauri::command]
#[specta::specta]
pub fn place_tree(state: State<'_, AppState>, id: String) -> Result<PlaceTree, AppError> {
    tree(&state, &id)
}
