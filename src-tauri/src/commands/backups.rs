use crate::commands::campaign::AppState;
use crate::commands::settings::SettingsFile;
use crate::domain::backup::Backup;
use crate::domain::campaign::Campaign;
use crate::error::AppError;
use tauri::{AppHandle, Runtime, State};

fn unavailable<T>() -> Result<T, AppError> {
    Err(AppError::InvalidInput("not available yet".into()))
}

/// Lists the backups of the open campaign (`dir` None) or of a campaign folder that is not open.
pub fn list(_state: &AppState, _dir: Option<&str>) -> Result<Vec<Backup>, AppError> {
    unavailable()
}

/// Snapshots the open campaign into its `backups/` folder.
pub fn create(_state: &AppState) -> Result<Backup, AppError> {
    unavailable()
}

/// Restores a backup into the open campaign (`dir` None) or a campaign folder that is not open.
pub fn restore(_state: &AppState, _dir: Option<&str>, _file: &str) -> Result<Campaign, AppError> {
    unavailable()
}

/// Lists the backups of a campaign.
#[tauri::command(async)]
#[specta::specta]
pub fn list_backups(
    state: State<'_, AppState>,
    dir: Option<String>,
) -> Result<Vec<Backup>, AppError> {
    list(&state, dir.as_deref())
}

/// Takes a manual backup of the open campaign.
#[tauri::command(async)]
#[specta::specta]
pub fn create_backup(state: State<'_, AppState>) -> Result<Backup, AppError> {
    create(&state)
}

/// Restores a backup and opens the restored campaign.
#[tauri::command(async)]
#[specta::specta]
pub fn restore_backup<R: Runtime>(
    _app: AppHandle<R>,
    _settings: State<'_, SettingsFile>,
    state: State<'_, AppState>,
    dir: Option<String>,
    file: String,
) -> Result<Campaign, AppError> {
    restore(&state, dir.as_deref(), &file)
}
