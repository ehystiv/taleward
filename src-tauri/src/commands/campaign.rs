use crate::backups;
use crate::commands::fog::FogStore;
use crate::commands::player::{close_window, PlayerState};
use crate::commands::settings::{remember_open, sync_name, SettingsFile};
use crate::commands::systems::{find, is_built_in, LibraryDir};
use crate::db::{self, assets};
use crate::domain::campaign::Campaign;
use crate::domain::settings::Locale;
use crate::error::AppError;
use crate::settings;
use crate::undo::{Recorder, UndoStack};
use rusqlite::{Connection, Transaction};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};
use tauri::{AppHandle, Manager, Runtime, State};

pub(crate) const DB_FILE: &str = "campaign.sqlite";
const MAX_CURRENCY_CHARS: usize = 12;
const MAX_NAME_CHARS: usize = 120;

/// The campaign currently open: its folder and database connection.
pub struct OpenCampaign {
    pub root: PathBuf,
    pub conn: Connection,
    pub undo: UndoStack,
    pub fog: FogStore,
    pub player: PlayerState,
    /// Why the automatic backup made on opening failed, if it did.
    pub backup_warning: Option<String>,
}

impl OpenCampaign {
    pub(crate) fn new(root: PathBuf, conn: Connection) -> Self {
        Self {
            root,
            conn,
            undo: UndoStack::default(),
            fog: FogStore::default(),
            player: PlayerState::default(),
            backup_warning: None,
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
    let mut guard = lock(state);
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

/// Edits the campaign row in one undo step and returns the updated campaign.
pub(crate) fn edit(
    state: &AppState,
    change: impl FnOnce(&mut Campaign) -> Result<(), AppError>,
) -> Result<Campaign, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            rec.track_campaign(tx)?;
            let mut campaign = db::campaign::get(tx)?.ok_or(AppError::NotACampaign)?;
            change(&mut campaign)?;
            campaign.updated_at = db::now(tx)?;
            db::campaign::save(tx, &campaign)?;
            db::campaign::get(tx)?.ok_or(AppError::NotACampaign)
        })
    })
}

/// Returns the open campaign, or `None` when none is open.
pub fn current(state: &AppState) -> Result<Option<Campaign>, AppError> {
    match lock(state).as_ref() {
        Some(open) => db::campaign::get(&open.conn),
        None => Ok(None),
    }
}

/// Sets the currency label, 1 to 12 characters once trimmed.
pub fn set_currency_to(state: &AppState, currency: &str) -> Result<Campaign, AppError> {
    let currency = currency.trim();
    if !(1..=MAX_CURRENCY_CHARS).contains(&currency.chars().count()) {
        return Err(AppError::InvalidInput(
            "the currency must have 1 to 12 characters".into(),
        ));
    }
    edit(state, |c| {
        c.currency = currency.into();
        Ok(())
    })
}

/// Renames the campaign as the app shows it, 1 to 120 characters once trimmed. The folder on
/// disk keeps its name.
pub fn rename_to(state: &AppState, name: &str) -> Result<Campaign, AppError> {
    let name = name.trim();
    if !(1..=MAX_NAME_CHARS).contains(&name.chars().count()) {
        return Err(AppError::InvalidInput(
            "the name must have 1 to 120 characters".into(),
        ));
    }
    edit(state, |c| {
        c.name = name.into();
        Ok(())
    })
}

/// Sets the background image of the campaign screens to a Collection asset, or clears it.
pub fn set_background_to(state: &AppState, asset_id: Option<String>) -> Result<Campaign, AppError> {
    if let Some(id) = &asset_id {
        if !with_open(state, |open| assets::exists(&open.conn, id))? {
            return Err(AppError::NotFound(id.clone()));
        }
    }
    edit(state, |c| {
        c.background_asset_id = asset_id;
        Ok(())
    })
}

/// Locks the state. A panic in one command must not brick the app, so a poisoned lock is reused.
pub(crate) fn lock(state: &AppState) -> MutexGuard<'_, Option<OpenCampaign>> {
    state.0.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Creates `<parent_dir>/<name>/` with its database and assets/backups folders, and opens it.
/// The chosen game system is copied into the campaign as its stat template; a built-in system and
/// the default calendar come in `locale`.
pub fn create(
    state: &AppState,
    library: &Path,
    parent_dir: &str,
    name: &str,
    system_id: &str,
    locale: Locale,
) -> Result<Campaign, AppError> {
    let name = validate_name(name)?;
    let system = find(library, system_id)?;
    let system = if is_built_in(system_id) {
        system.localized(locale)
    } else {
        system
    };
    let root = Path::new(parent_dir).join(name);
    if root.exists() && fs::read_dir(&root)?.next().is_some() {
        return Err(AppError::FolderNotEmpty);
    }
    fs::create_dir_all(root.join("assets"))?;
    fs::create_dir_all(root.join("backups"))?;
    let mut conn = db::open(&root.join(DB_FILE))?;
    let tx = conn.transaction()?;
    let template_id = uuid::Uuid::now_v7().to_string();
    db::stat_templates::insert(&tx, &template_id, &system)?;
    db::campaign::insert(
        &tx,
        &uuid::Uuid::now_v7().to_string(),
        name,
        &template_id,
        locale,
    )?;
    tx.commit()?;
    let campaign = db::campaign::get(&conn)?.ok_or(AppError::NotACampaign)?;
    install(state, Some(OpenCampaign::new(root, conn)))?;
    Ok(campaign)
}

/// Opens an existing campaign folder, closing any previous one.
pub fn open(state: &AppState, dir: &str) -> Result<Campaign, AppError> {
    let root = PathBuf::from(dir);
    // Finishes or undoes a restore the app was killed in.
    backups::recover(&root)?;
    let db_path = root.join(DB_FILE);
    if !db_path.is_file() {
        return Err(AppError::NotACampaign);
    }
    // An empty or truncated file must not be migrated into a blank campaign.
    backups::check_campaign(&db_path)?;
    // Before migrations, so a faulty one can be recovered from. Opening goes on if it fails.
    let backup_warning = backups::auto(&root).err().map(|e| e.to_string());
    let conn = db::open(&db_path)?;
    let campaign = db::campaign::get(&conn)?.ok_or(AppError::NotACampaign)?;
    let mut open = OpenCampaign::new(root, conn);
    open.backup_warning = backup_warning;
    install(state, Some(open))?;
    Ok(campaign)
}

/// Makes `next` the open campaign, saving the fog of the one it replaces first.
fn install(state: &AppState, next: Option<OpenCampaign>) -> Result<(), AppError> {
    let mut guard = lock(state);
    // A failed save keeps the current campaign open: swapping would lose its unsaved fog.
    if let Some(current) = guard.as_mut() {
        current.flush_fog()?;
    }
    *guard = next;
    Ok(())
}

/// Closes the open campaign, if any, after saving its fog.
pub fn close(state: &AppState) -> Result<(), AppError> {
    install(state, None)
}

/// Lets the webview load the open campaign's images through the asset protocol.
pub(crate) fn allow_assets<R: Runtime>(
    app: &AppHandle<R>,
    state: &AppState,
) -> Result<(), AppError> {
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
    lib: State<'_, LibraryDir>,
    settings: State<'_, SettingsFile>,
    state: State<'_, AppState>,
    parent_dir: String,
    name: String,
    system_id: String,
) -> Result<Campaign, AppError> {
    let locale = settings::load(&settings.0).locale.unwrap_or(Locale::En);
    let campaign = create(&state, &lib.0, &parent_dir, &name, &system_id, locale)?;
    allow_assets(&app, &state)?;
    remember_open(&settings.0, &state);
    Ok(campaign)
}

/// Opens an existing campaign folder.
#[tauri::command(async)]
#[specta::specta]
pub fn open_campaign<R: Runtime>(
    app: AppHandle<R>,
    settings: State<'_, SettingsFile>,
    state: State<'_, AppState>,
    dir: String,
) -> Result<Campaign, AppError> {
    let campaign = open(&state, &dir)?;
    allow_assets(&app, &state)?;
    remember_open(&settings.0, &state);
    Ok(campaign)
}

/// Closes the open campaign.
#[tauri::command]
#[specta::specta]
pub fn close_campaign<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    close_window(&app)?;
    close(&state)
}

/// Returns the open campaign, or `None` when none is open.
#[tauri::command]
#[specta::specta]
pub fn get_campaign(state: State<'_, AppState>) -> Result<Option<Campaign>, AppError> {
    current(&state)
}

/// Sets the currency label shown next to item values.
#[tauri::command]
#[specta::specta]
pub fn set_currency(state: State<'_, AppState>, currency: String) -> Result<Campaign, AppError> {
    set_currency_to(&state, &currency)
}

/// Renames the open campaign (not its folder).
#[tauri::command]
#[specta::specta]
pub fn rename_campaign(
    settings: State<'_, SettingsFile>,
    state: State<'_, AppState>,
    name: String,
) -> Result<Campaign, AppError> {
    let campaign = rename_to(&state, &name)?;
    sync_name(&settings.0, &state);
    Ok(campaign)
}

/// Sets or clears the campaign background image.
#[tauri::command]
#[specta::specta]
pub fn set_background(
    state: State<'_, AppState>,
    asset_id: Option<String>,
) -> Result<Campaign, AppError> {
    set_background_to(&state, asset_id)
}
