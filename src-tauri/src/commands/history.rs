use crate::commands::campaign::AppState;
use crate::commands::maps::emit_change;
use crate::domain::map::MapChange;
use crate::error::AppError;
use crate::undo;
use tauri::{AppHandle, Runtime, State};

/// Undoes the latest write. Any write may have touched a map, so the windows are told to reload.
#[tauri::command]
#[specta::specta]
pub fn undo_change<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
) -> Result<bool, AppError> {
    let undone = undo::undo(&state)?;
    if undone {
        emit_change(&app, MapChange::Reloaded);
    }
    Ok(undone)
}

/// Redoes the latest undone write.
#[tauri::command]
#[specta::specta]
pub fn redo_change<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
) -> Result<bool, AppError> {
    let redone = undo::redo(&state)?;
    if redone {
        emit_change(&app, MapChange::Reloaded);
    }
    Ok(redone)
}
