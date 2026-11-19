use crate::db;
use crate::domain::campaign::Campaign;
use crate::domain::system::{built_in_systems, SystemSummary};
use crate::error::AppError;
use crate::undo::{Recorder, UndoStack};
use rusqlite::{Connection, Transaction};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, Runtime, State};

const DB_FILE: &str = "campaign.sqlite";

/// The campaign currently open: its folder and database connection.
pub struct OpenCampaign {
    pub root: PathBuf,
    pub conn: Connection,
    pub undo: UndoStack,
}

impl OpenCampaign {
    fn new(root: PathBuf, conn: Connection) -> Self {
        Self {
            root,
            conn,
            undo: UndoStack::default(),
        }
    }

    /// Runs a write in one transaction and pushes its recorded change onto the undo stack.
    pub fn write<T>(
        &mut self,
        f: impl FnOnce(&Transaction, &mut Recorder) -> Result<T, AppError>,
    ) -> Result<T, AppError> {
        let tx = self.conn.transaction()?;
        let mut recorder = Recorder::default();
        let value = f(&tx, &mut recorder)?;
        let change = recorder.finish(&tx)?;
        tx.commit()?;
        self.undo.push(change);
        Ok(value)
    }
}

/// Runs `f` on the open campaign, or fails when none is open.
pub fn with_open<T>(
    state: &AppState,
    f: impl FnOnce(&mut OpenCampaign) -> Result<T, AppError>,
) -> Result<T, AppError> {
    let mut guard = state.0.lock().map_err(poisoned)?;
    f(guard.as_mut().ok_or(AppError::NoCampaignOpen)?)
}

/// Tauri-managed state holding the open campaign, if any.
#[derive(Default)]
pub struct AppState(pub Mutex<Option<OpenCampaign>>);

/// Rejects names that are empty or invalid as a folder name on any supported OS.
fn validate_name(name: &str) -> Result<&str, AppError> {
    let name = name.trim();
    let bad_char = |c: char| c.is_control() || "<>:\"/\\|?*".contains(c);
    if name.is_empty() || name.chars().any(bad_char) || name.ends_with('.') {
        return Err(AppError::InvalidName);
    }
    Ok(name)
}

/// Returns the open campaign, or `None` when none is open.
pub fn current(state: &AppState) -> Result<Option<Campaign>, AppError> {
    match state.0.lock().map_err(poisoned)?.as_ref() {
        Some(open) => db::campaign::get(&open.conn),
        None => Ok(None),
    }
}

fn poisoned<T>(_: T) -> AppError {
    AppError::Io("application state is poisoned".into())
}

/// Lists the built-in game systems, Generic first.
pub fn systems() -> Vec<SystemSummary> {
    built_in_systems().iter().map(|s| s.summary()).collect()
}

/// Creates `<parent_dir>/<name>/` with its database and assets/backups folders, and opens it.
/// The chosen game system is copied into the campaign as its stat template.
pub fn create(
    state: &AppState,
    parent_dir: &str,
    name: &str,
    system_id: &str,
) -> Result<Campaign, AppError> {
    let name = validate_name(name)?;
    let system = built_in_systems()
        .into_iter()
        .find(|s| s.id == system_id)
        .ok_or(AppError::UnknownSystem)?;
    let root = Path::new(parent_dir).join(name);
    if root.exists() && fs::read_dir(&root)?.next().is_some() {
        return Err(AppError::FolderNotEmpty);
    }
    fs::create_dir_all(root.join("assets"))?;
    fs::create_dir_all(root.join("backups"))?;
    let mut conn = db::open(&root.join(DB_FILE))?;
    let tx = conn.transaction()?;
    let template_id = uuid::Uuid::now_v7().to_string();
    db::stat_templates::insert(&tx, &template_id, &system.name, &system.fields)?;
    db::campaign::insert(&tx, &uuid::Uuid::now_v7().to_string(), name, &template_id)?;
    tx.commit()?;
    let campaign = db::campaign::get(&conn)?.ok_or(AppError::NotACampaign)?;
    *state.0.lock().map_err(poisoned)? = Some(OpenCampaign::new(root, conn));
    Ok(campaign)
}

/// Opens an existing campaign folder, closing any previous one.
pub fn open(state: &AppState, dir: &str) -> Result<Campaign, AppError> {
    let root = PathBuf::from(dir);
    let db_path = root.join(DB_FILE);
    if !db_path.is_file() {
        return Err(AppError::NotACampaign);
    }
    let conn = db::open(&db_path)?;
    let campaign = db::campaign::get(&conn)?.ok_or(AppError::NotACampaign)?;
    *state.0.lock().map_err(poisoned)? = Some(OpenCampaign::new(root, conn));
    Ok(campaign)
}

/// Closes the open campaign, if any.
pub fn close(state: &AppState) -> Result<(), AppError> {
    *state.0.lock().map_err(poisoned)? = None;
    Ok(())
}

/// Lets the webview load the open campaign's images through the asset protocol.
fn allow_assets<R: Runtime>(app: &AppHandle<R>, state: &AppState) -> Result<(), AppError> {
    let dir = with_open(state, |open| Ok(open.root.join("assets")))?;
    app.asset_protocol_scope()
        .allow_directory(dir, true)
        .map_err(|e| AppError::Io(e.to_string()))
}

/// Creates a new campaign folder and opens it.
#[tauri::command]
#[specta::specta]
pub fn create_campaign<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    parent_dir: String,
    name: String,
    system_id: String,
) -> Result<Campaign, AppError> {
    let campaign = create(&state, &parent_dir, &name, &system_id)?;
    allow_assets(&app, &state)?;
    Ok(campaign)
}

/// Lists the game systems available when creating a campaign.
#[tauri::command]
#[specta::specta]
pub fn list_systems() -> Vec<SystemSummary> {
    systems()
}

/// Opens an existing campaign folder.
#[tauri::command]
#[specta::specta]
pub fn open_campaign<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    dir: String,
) -> Result<Campaign, AppError> {
    let campaign = open(&state, &dir)?;
    allow_assets(&app, &state)?;
    Ok(campaign)
}

/// Closes the open campaign.
#[tauri::command]
#[specta::specta]
pub fn close_campaign(state: State<'_, AppState>) -> Result<(), AppError> {
    close(&state)
}

/// Returns the open campaign, or `None` when none is open.
#[tauri::command]
#[specta::specta]
pub fn get_campaign(state: State<'_, AppState>) -> Result<Option<Campaign>, AppError> {
    current(&state)
}
