use crate::backups::{self, Current, Swap};
use crate::commands::campaign::{
    allow_assets, poisoned, with_open, AppState, OpenCampaign, DB_FILE,
};
use crate::commands::player::close_window;
use crate::commands::settings::{remember_open, SettingsFile};
use crate::db;
use crate::domain::backup::{Backup, BackupKind};
use crate::domain::campaign::Campaign;
use crate::error::AppError;
use rusqlite::Connection;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Runtime, State};

/// Lists the backups of the open campaign (`dir` None) or of a campaign folder that is not open.
pub fn list(state: &AppState, dir: Option<&str>) -> Result<Vec<Backup>, AppError> {
    match dir {
        Some(dir) => backups::list(Path::new(dir)),
        None => with_open(state, |open| backups::list(&open.root)),
    }
}

/// Snapshots the open campaign into its `backups/` folder.
pub fn create(state: &AppState) -> Result<Backup, AppError> {
    with_open(state, |open| {
        open.flush_fog()?;
        backups::create(&open.root, &open.conn, BackupKind::Manual, None)
    })
}

/// Why the automatic backup of the open campaign failed, if it did.
pub fn warning(state: &AppState) -> Result<Option<String>, AppError> {
    match with_open(state, |open| Ok(open.backup_warning.clone())) {
        Err(AppError::NoCampaignOpen) => Ok(None),
        other => other,
    }
}

/// Moves the staged backup in, opens it and keeps the old files only when that fails.
fn swap_in(
    root: &Path,
    staged: &backups::Staged,
    current: Current,
) -> Result<(Connection, Campaign), AppError> {
    let damaged = match current {
        Current::Damaged => Some(backups::damaged_name()?),
        Current::Saved | Current::Missing => None,
    };
    let swap = Swap::start(root, staged)?;
    let opened = db::open(&root.join(DB_FILE)).and_then(|conn| {
        let campaign = db::campaign::get(&conn)?.ok_or(AppError::NotACampaign)?;
        Ok((conn, campaign))
    });
    match opened {
        Ok(opened) => {
            swap.commit(damaged.as_deref());
            Ok(opened)
        }
        Err(e) => {
            swap.rollback();
            Err(e)
        }
    }
}

/// Restores a backup into the open campaign (`dir` None) or a campaign folder that is not open.
/// The chosen backup is checked first; the current state is saved before anything is replaced.
pub fn restore(state: &AppState, dir: Option<&str>, file: &str) -> Result<Campaign, AppError> {
    let mut guard = state.0.lock().map_err(poisoned)?;
    let root = match dir {
        Some(dir) => PathBuf::from(dir),
        None => guard.as_ref().ok_or(AppError::NoCampaignOpen)?.root.clone(),
    };
    if !root.join(DB_FILE).is_file() && backups::list(&root)?.is_empty() {
        return Err(AppError::NotACampaign);
    }
    if let Some(open) = guard.as_mut() {
        open.flush_fog()?;
    }
    let staged = backups::stage(&root, file)?;
    let current = backups::save_current(&root, file)?;
    // The file must be closed before it can be moved on Windows.
    let mut live = guard.as_mut().filter(|open| open.root == root);
    if let Some(open) = live.as_mut() {
        open.conn = Connection::open_in_memory()?;
    }
    match swap_in(&root, &staged, current) {
        Ok((conn, campaign)) => {
            *guard = Some(OpenCampaign::new(root.clone(), conn));
            // The restore is done; a failed rotation only leaves an extra file.
            let _ = backups::rotate(&root, None);
            Ok(campaign)
        }
        Err(e) => {
            if let Some(open) = live {
                if let Ok(conn) = db::open(&root.join(DB_FILE)) {
                    open.conn = conn;
                }
            }
            Err(e)
        }
    }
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

/// Why the automatic backup made when the campaign was opened failed, if it did.
#[tauri::command]
#[specta::specta]
pub fn backup_warning(state: State<'_, AppState>) -> Result<Option<String>, AppError> {
    warning(&state)
}

/// Restores a backup and opens the restored campaign.
#[tauri::command(async)]
#[specta::specta]
pub fn restore_backup<R: Runtime>(
    app: AppHandle<R>,
    settings: State<'_, SettingsFile>,
    state: State<'_, AppState>,
    dir: Option<String>,
    file: String,
) -> Result<Campaign, AppError> {
    let campaign = restore(&state, dir.as_deref(), &file)?;
    close_window(&app)?;
    allow_assets(&app, &state)?;
    remember_open(&settings.0, &state);
    Ok(campaign)
}
