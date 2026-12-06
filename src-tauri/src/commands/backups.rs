use crate::backups::{self, Current, Staged, Swap};
use crate::commands::campaign::{allow_assets, lock, with_open, AppState, OpenCampaign, DB_FILE};
use crate::commands::player::close_window;
use crate::commands::settings::{remember_open, SettingsFile};
use crate::db;
use crate::domain::backup::{Backup, BackupKind};
use crate::domain::campaign::Campaign;
use crate::error::AppError;
use rusqlite::{Connection, OpenFlags};
use std::fs;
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

/// Whether two paths are the same folder, whatever the spelling.
fn same_dir(a: &Path, b: &Path) -> bool {
    match (fs::canonicalize(a), fs::canonicalize(b)) {
        (Ok(a), Ok(b)) => a == b,
        _ => a == b,
    }
}

/// Moves the staged backup in, opens it and keeps the old files only when that fails.
fn swap_in(
    root: &Path,
    staged: &Staged,
    keep: Option<String>,
) -> Result<(Connection, Campaign), AppError> {
    let swap = Swap::start(root, staged, keep)?;
    let opened = db::open(&root.join(DB_FILE))
        .and_then(|conn| {
            let campaign = db::campaign::get(&conn)?.ok_or(AppError::NotACampaign)?;
            Ok((conn, campaign))
        })
        .and_then(|opened| swap.mark_committed().map(|()| opened));
    match opened {
        Ok(opened) => {
            swap.finish();
            Ok(opened)
        }
        Err(e) => {
            swap.rollback()?;
            Err(e)
        }
    }
}

/// Opens the database a failed restore put back. It must exist: opening would create an empty one.
fn reopen(root: &Path) -> Result<Connection, AppError> {
    if backups::restore_pending(root) {
        return Err(AppError::Io("an earlier restore is not finished".into()));
    }
    let path = root.join(DB_FILE);
    backups::check_campaign(&path)?;
    let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
    // Off by default in SQLite; the schema relies on cascades.
    conn.pragma_update(None, "foreign_keys", "ON")?;
    Ok(conn)
}

/// Restores a backup into the open campaign (`dir` None) or a campaign folder that is not open.
/// The chosen backup is checked first; the current state is saved before anything is replaced,
/// or kept in a `campaign.damaged-*` folder when it cannot be saved as a backup.
pub fn restore(state: &AppState, dir: Option<&str>, file: &str) -> Result<Campaign, AppError> {
    let root = match dir {
        Some(dir) => PathBuf::from(dir),
        None => lock(state)
            .as_ref()
            .ok_or(AppError::NoCampaignOpen)?
            .root
            .clone(),
    };
    if !backups::is_campaign_folder(&root) {
        return Err(AppError::NotACampaign);
    }
    backups::recover(&root)?;
    // Extraction can take long, so the state stays unlocked meanwhile.
    let staged = backups::stage(&root, file)?;
    let mut guard = lock(state);
    // The open campaign may have been closed or replaced while staging.
    if dir.is_none()
        && !guard
            .as_ref()
            .is_some_and(|open| same_dir(&open.root, &root))
    {
        return Err(AppError::NoCampaignOpen);
    }
    // The campaign being restored may be damaged and unable to save its fog; any other open one must save.
    if let Some(open) = guard.as_mut() {
        let ours = same_dir(&open.root, &root);
        if let Err(e) = open.flush_fog() {
            if !(ours && e == AppError::DamagedCampaign) {
                return Err(e);
            }
        }
    }
    let current = backups::save_current(&root, file)?;
    let keep = match current {
        Current::Saved => None,
        Current::Unreadable => Some(backups::keep_name(&root)?),
    };
    let was_live = guard
        .as_ref()
        .is_some_and(|open| same_dir(&open.root, &root));
    if let Some(open) = guard.as_mut().filter(|_| was_live) {
        // Closes the database file, which Windows cannot move while it is open.
        open.conn = Connection::open_in_memory()?;
    }
    match swap_in(&root, &staged, keep) {
        Ok((conn, campaign)) => {
            *guard = Some(OpenCampaign::new(root.clone(), conn));
            // The restore is done; a failed rotation only leaves an extra file.
            let _ = backups::rotate(&root, &[]);
            Ok(campaign)
        }
        Err(e) => {
            if was_live {
                // A campaign without its database must not stay open.
                match (reopen(&root), guard.as_mut()) {
                    (Ok(conn), Some(open)) => open.conn = conn,
                    _ => *guard = None,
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
    // Before the restore, as when closing a campaign: the old state's windows must not outlive it.
    close_window(&app)?;
    let campaign = restore(&state, dir.as_deref(), &file)?;
    allow_assets(&app, &state)?;
    remember_open(&settings.0, &state);
    Ok(campaign)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reopen_fails_while_a_restore_is_unfinished() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir(dir.path().join(".restore-old")).unwrap();

        assert!(reopen(dir.path()).is_err());
    }
}
