use crate::commands::campaign::{with_open, AppState};
use crate::db;
use crate::domain::dashboard::Dashboard;
use crate::error::AppError;
use tauri::State;

/// Counters, active quests and the latest journal entry of the open campaign.
pub fn get(state: &AppState) -> Result<Dashboard, AppError> {
    with_open(state, |open| db::dashboard::get(&open.conn))
}

/// Returns what the Dashboard shows.
#[tauri::command]
#[specta::specta]
pub fn dashboard(state: State<'_, AppState>) -> Result<Dashboard, AppError> {
    get(&state)
}
