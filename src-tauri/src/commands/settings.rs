use crate::backups;
use crate::commands::campaign::{with_open, AppState};
use crate::db;
use crate::domain::settings::{AppSettings, Locale, RecentCampaign, RecentEntry};
use crate::error::AppError;
use crate::settings;
use std::path::{Path, PathBuf};
use tauri::State;

// Settings belong to the app, not to a campaign: they are never undo steps.

/// Tauri-managed state holding the path of `settings.json`.
pub struct SettingsFile(pub PathBuf);

/// The open campaign's folder, name and the current time.
fn open_entry(state: &AppState) -> Result<RecentEntry, AppError> {
    with_open(state, |open| {
        let campaign = db::campaign::get(&open.conn)?.ok_or(AppError::NotACampaign)?;
        Ok(RecentEntry {
            path: open.root.to_string_lossy().into_owned(),
            name: campaign.name,
            opened_at: db::now(&open.conn)?,
        })
    })
}

/// Puts the open campaign at the top of the recent list. A settings failure is ignored: it must
/// never stop a campaign from opening.
pub fn remember_open(file: &Path, state: &AppState) {
    if let Ok(entry) = open_entry(state) {
        let mut settings = settings::load(file);
        settings.record(entry);
        let _ = settings::save(file, &settings);
    }
}

/// Copies the open campaign's name into its recent entry (after a rename, undo or redo).
pub fn sync_name(file: &Path, state: &AppState) {
    if let Ok(entry) = open_entry(state) {
        let mut settings = settings::load(file);
        if settings.rename(&entry.path, &entry.name) {
            let _ = settings::save(file, &settings);
        }
    }
}

/// The recent campaigns, newest first, flagged when their folder no longer holds a campaign.
pub fn recent(file: &Path) -> Vec<RecentCampaign> {
    settings::load(file)
        .recent
        .into_iter()
        .map(|e| RecentCampaign {
            exists: backups::is_campaign_folder(Path::new(&e.path)),
            path: e.path,
            name: e.name,
            opened_at: e.opened_at,
        })
        .collect()
}

/// Removes a campaign from the recent list; its files are never touched.
pub fn forget(file: &Path, path: &str) -> Result<(), AppError> {
    let mut settings = settings::load(file);
    settings.forget(path);
    settings::save(file, &settings)
}

/// The app settings the frontend reads.
pub fn current(file: &Path) -> AppSettings {
    AppSettings {
        locale: settings::load(file).locale,
    }
}

/// Remembers the language for the next start.
pub fn set_locale_to(file: &Path, locale: Locale) -> Result<(), AppError> {
    let mut settings = settings::load(file);
    settings.locale = Some(locale);
    settings::save(file, &settings)
}

/// Lists the recent campaigns, newest first.
#[tauri::command]
#[specta::specta]
pub fn recent_campaigns(file: State<'_, SettingsFile>) -> Vec<RecentCampaign> {
    recent(&file.0)
}

/// Removes a campaign from the recent list without touching its files.
#[tauri::command]
#[specta::specta]
pub fn remove_recent_campaign(file: State<'_, SettingsFile>, path: String) -> Result<(), AppError> {
    forget(&file.0, &path)
}

/// Returns the app settings.
#[tauri::command]
#[specta::specta]
pub fn app_settings(file: State<'_, SettingsFile>) -> AppSettings {
    current(&file.0)
}

/// Saves the language used from the next start.
#[tauri::command]
#[specta::specta]
pub fn set_locale(file: State<'_, SettingsFile>, locale: Locale) -> Result<(), AppError> {
    set_locale_to(&file.0, locale)
}
