use crate::commands::campaign::AppState;
use crate::commands::fog::take_restored;
use crate::commands::maps::emit_change;
use crate::commands::settings::{sync_name, SettingsFile};
use crate::domain::fog::{FogChange, FogOp};
use crate::domain::map::MapChange;
use crate::error::AppError;
use crate::undo;
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, Runtime, State};

/// Tells the windows what an undo or redo changed: a fog step only resets that map's fog.
fn announce<R: Runtime>(app: &AppHandle<R>, state: &AppState) -> Result<(), AppError> {
    let fog_maps = take_restored(state)?;
    if fog_maps.is_empty() {
        emit_change(app, MapChange::Reloaded);
    }
    for map_id in fog_maps {
        let change = FogChange {
            map_id,
            op: FogOp::Reset,
        };
        emit_change(app, MapChange::FogChanged(change));
    }
    Ok(())
}

/// What the undo and redo buttons can do right now.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HistoryStatus {
    pub can_undo: bool,
    pub can_redo: bool,
}

/// Whether there is something to undo or redo.
#[tauri::command]
#[specta::specta]
pub fn history_status(state: State<'_, AppState>) -> Result<HistoryStatus, AppError> {
    let (can_undo, can_redo) = undo::status(&state)?;
    Ok(HistoryStatus { can_undo, can_redo })
}

/// Undoes the latest write. Any write may have touched a map, so the windows are told to reload.
#[tauri::command]
#[specta::specta]
pub fn undo_change<R: Runtime>(
    app: AppHandle<R>,
    settings: State<'_, SettingsFile>,
    state: State<'_, AppState>,
) -> Result<bool, AppError> {
    let undone = undo::undo(&state)?;
    if undone {
        sync_name(&settings.0, &state);
        announce(&app, &state)?;
    }
    Ok(undone)
}

/// Redoes the latest undone write.
#[tauri::command]
#[specta::specta]
pub fn redo_change<R: Runtime>(
    app: AppHandle<R>,
    settings: State<'_, SettingsFile>,
    state: State<'_, AppState>,
) -> Result<bool, AppError> {
    let redone = undo::redo(&state)?;
    if redone {
        sync_name(&settings.0, &state);
        announce(&app, &state)?;
    }
    Ok(redone)
}
