use crate::commands::campaign::AppState;
use crate::domain::pack::{
    PackExportPreview, PackImportResult, PackMeta, PackPreview, PackSelection,
};
use crate::error::AppError;
use tauri::State;

fn unavailable<T>() -> Result<T, AppError> {
    Err(AppError::InvalidInput("not available yet".into()))
}

/// Counts what exporting `selection` would write.
pub fn export_preview(
    _state: &AppState,
    _selection: &PackSelection,
) -> Result<PackExportPreview, AppError> {
    unavailable()
}

/// Writes the selection as a content pack at `dest`.
pub fn export(
    _state: &AppState,
    _meta: &PackMeta,
    _selection: &PackSelection,
    _dest: &str,
) -> Result<(), AppError> {
    unavailable()
}

/// Reads a pack and reports what importing it would add.
pub fn import_preview(_state: &AppState, _path: &str) -> Result<PackPreview, AppError> {
    unavailable()
}

/// Adds the content of a pack to the open campaign in one undo step.
pub fn import(_state: &AppState, _path: &str) -> Result<PackImportResult, AppError> {
    unavailable()
}

/// Previews a pack export.
#[tauri::command(async)]
#[specta::specta]
pub fn preview_pack_export(
    state: State<'_, AppState>,
    selection: PackSelection,
) -> Result<PackExportPreview, AppError> {
    export_preview(&state, &selection)
}

/// Exports a content pack.
#[tauri::command(async)]
#[specta::specta]
pub fn export_pack(
    state: State<'_, AppState>,
    meta: PackMeta,
    selection: PackSelection,
    dest: String,
) -> Result<(), AppError> {
    export(&state, &meta, &selection, &dest)
}

/// Previews a pack import.
#[tauri::command(async)]
#[specta::specta]
pub fn preview_pack_import(
    state: State<'_, AppState>,
    path: String,
) -> Result<PackPreview, AppError> {
    import_preview(&state, &path)
}

/// Imports a content pack into the open campaign.
#[tauri::command(async)]
#[specta::specta]
pub fn import_pack(state: State<'_, AppState>, path: String) -> Result<PackImportResult, AppError> {
    import(&state, &path)
}
