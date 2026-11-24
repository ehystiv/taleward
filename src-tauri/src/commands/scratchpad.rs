use crate::commands::campaign::{with_open, AppState};
use crate::db::scratchpad;
use crate::domain::entity::Doc;
use crate::error::AppError;
use tauri::State;

/// The scratchpad text, if any.
pub fn get(state: &AppState) -> Result<Option<Doc>, AppError> {
    with_open(state, |open| scratchpad::get(&open.conn))
}

/// Saves the scratchpad. Autosaved text is not an undo step: the editor has its own undo (§5.4).
pub fn set(state: &AppState, body: Option<Doc>) -> Result<(), AppError> {
    with_open(state, |open| {
        let tx = open.conn.transaction()?;
        scratchpad::set(&tx, body.as_ref())?;
        Ok(tx.commit()?)
    })
}

/// Returns the scratchpad text.
#[tauri::command]
#[specta::specta]
pub fn get_scratchpad(state: State<'_, AppState>) -> Result<Option<Doc>, AppError> {
    get(&state)
}

/// Saves the scratchpad text; `None` clears it.
#[tauri::command]
#[specta::specta]
pub fn set_scratchpad(state: State<'_, AppState>, body: Option<Doc>) -> Result<(), AppError> {
    set(&state, body)
}
