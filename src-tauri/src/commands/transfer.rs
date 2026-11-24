use crate::commands::campaign::AppState;
use crate::commands::settings::SettingsFile;
use crate::domain::campaign::Campaign;
use crate::domain::export::MarkdownExport;
use crate::error::AppError;
use tauri::{AppHandle, Runtime, State};

fn unavailable<T>() -> Result<T, AppError> {
    Err(AppError::InvalidInput("not available yet".into()))
}

/// Writes the open campaign as a zip at `dest`.
pub fn export_zip(_state: &AppState, _dest: &str) -> Result<(), AppError> {
    unavailable()
}

/// Unpacks a campaign zip into a new folder under `parent_dir` and opens it.
pub fn import_zip(
    _state: &AppState,
    _zip_path: &str,
    _parent_dir: &str,
) -> Result<Campaign, AppError> {
    unavailable()
}

/// Writes the open campaign as Markdown files in a new folder under `parent_dir`.
pub fn markdown(_state: &AppState, _parent_dir: &str) -> Result<MarkdownExport, AppError> {
    unavailable()
}

/// Exports the open campaign as a zip file.
#[tauri::command(async)]
#[specta::specta]
pub fn export_campaign_zip(state: State<'_, AppState>, dest: String) -> Result<(), AppError> {
    export_zip(&state, &dest)
}

/// Imports a campaign zip as a new campaign and opens it.
#[tauri::command(async)]
#[specta::specta]
pub fn import_campaign_zip<R: Runtime>(
    _app: AppHandle<R>,
    _settings: State<'_, SettingsFile>,
    state: State<'_, AppState>,
    zip_path: String,
    parent_dir: String,
) -> Result<Campaign, AppError> {
    import_zip(&state, &zip_path, &parent_dir)
}

/// Exports the open campaign as Markdown files.
#[tauri::command(async)]
#[specta::specta]
pub fn export_markdown(
    state: State<'_, AppState>,
    parent_dir: String,
) -> Result<MarkdownExport, AppError> {
    markdown(&state, &parent_dir)
}
