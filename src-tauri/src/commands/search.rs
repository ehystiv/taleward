use crate::commands::campaign::{with_open, AppState};
use crate::db::search;
use crate::domain::entity::SearchHit;
use crate::error::AppError;
use tauri::State;

/// Searches names and texts of all entities outside the Trash.
pub fn search_entities_in(state: &AppState, query: &str) -> Result<Vec<SearchHit>, AppError> {
    with_open(state, |open| search::search(&open.conn, query))
}

/// Searches names and texts of all entities outside the Trash.
#[tauri::command]
#[specta::specta]
pub fn search_entities(
    state: State<'_, AppState>,
    query: String,
) -> Result<Vec<SearchHit>, AppError> {
    search_entities_in(&state, &query)
}
