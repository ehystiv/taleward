use crate::commands::campaign::AppState;
use crate::commands::fog::take_restored;
use crate::commands::maps::emit_change;
use crate::domain::fog::{FogChange, FogOp};
use crate::domain::map::MapChange;
use crate::error::AppError;
use crate::undo;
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

/// Undoes the latest write. Any write may have touched a map, so the windows are told to reload.
#[tauri::command]
#[specta::specta]
pub fn undo_change<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
) -> Result<bool, AppError> {
    let undone = undo::undo(&state)?;
    if undone {
        announce(&app, &state)?;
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
        announce(&app, &state)?;
    }
    Ok(redone)
}
