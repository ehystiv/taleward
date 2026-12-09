use crate::commands::campaign::{with_open, AppState};
use crate::db::{self, entities};
use crate::domain::campaign::Campaign;
use crate::domain::entity::{EntityData, EntityType, StatValue};
use crate::domain::system::{
    built_in_systems, preview_stats as compute_preview, GameSystem, ImportResult, StatField,
    StatPreview, SwitchPreview, SystemList, SystemOrigin,
};
use crate::error::AppError;
use crate::library;
use rusqlite::Connection;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use tauri::State;

/// Whether `id` names a built-in system.
pub fn is_built_in(id: &str) -> bool {
    built_in(id).is_some()
}

fn built_in(id: &str) -> Option<GameSystem> {
    built_in_systems().into_iter().find(|s| s.id == id)
}

/// Rejects ids that belong to a built-in system.
fn ensure_not_built_in(id: &str) -> Result<(), AppError> {
    match built_in(id) {
        Some(_) => Err(AppError::ReadOnlySystem),
        None => Ok(()),
    }
}

/// Finds a system by id among the built-ins, then the library.
pub fn find(lib: &Path, id: &str) -> Result<GameSystem, AppError> {
    match built_in(id) {
        Some(system) => Ok(system),
        None => library::get(lib, id),
    }
}

/// Lists built-in systems first, then library systems by name, plus skipped library files.
pub fn list(lib: &Path) -> SystemList {
    let (library_systems, broken) = library::list(lib);
    let systems = built_in_systems()
        .iter()
        .map(|s| s.summary(SystemOrigin::BuiltIn))
        .chain(
            library_systems
                .iter()
                .map(|s| s.summary(SystemOrigin::Library)),
        )
        .collect();
    SystemList { systems, broken }
}

/// Imports a system file into the library; an existing library system with the same id is replaced.
pub fn import(lib: &Path, path: &Path) -> Result<ImportResult, AppError> {
    let system = library::read_file(path)?;
    ensure_not_built_in(&system.id)?;
    let replaced = library::contains(lib, &system.id)?;
    library::save(lib, &system)?;
    Ok(ImportResult {
        system: system.summary(SystemOrigin::Library),
        replaced,
    })
}

/// Writes a system (built-in or library) to `dest` as a system file.
pub fn export(lib: &Path, id: &str, dest: &Path) -> Result<(), AppError> {
    library::write_file(dest, &find(lib, id)?)
}

/// Validates and saves an edited system to the library.
pub fn save(lib: &Path, system: &GameSystem) -> Result<(), AppError> {
    ensure_not_built_in(&system.id)?;
    system.validate()?;
    library::save(lib, system)
}

/// Copies any system into the library under a new id and name, so it can be edited.
pub fn duplicate(
    lib: &Path,
    id: &str,
    new_id: &str,
    new_name: &str,
) -> Result<GameSystem, AppError> {
    let mut system = find(lib, id)?;
    ensure_not_built_in(new_id)?;
    if library::contains(lib, new_id)? {
        return Err(AppError::InvalidInput(
            "a system with this id already exists".into(),
        ));
    }
    system.id = new_id.into();
    system.name = new_name.into();
    save(lib, &system)?;
    Ok(system)
}

/// Removes a system from the library; built-ins cannot be removed.
pub fn remove(lib: &Path, id: &str) -> Result<(), AppError> {
    ensure_not_built_in(id)?;
    library::remove(lib, id)
}

/// The campaign's own copy of its game system.
pub fn campaign_system(state: &AppState) -> Result<GameSystem, AppError> {
    with_open(state, |open| system_in(&open.conn))
}

/// The campaign's own copy of its game system, read on an open connection.
pub(crate) fn system_in(conn: &Connection) -> Result<GameSystem, AppError> {
    let campaign = db::campaign::get(conn)?.ok_or(AppError::NotACampaign)?;
    let template_id = campaign.stat_template_id.ok_or(AppError::UnknownSystem)?;
    db::stat_templates::system(conn, &template_id)?.ok_or(AppError::UnknownSystem)
}

/// Compares the campaign's current fields with another system's, by key.
pub fn preview_switch(
    state: &AppState,
    lib: &Path,
    system_id: &str,
) -> Result<SwitchPreview, AppError> {
    let target = find(lib, system_id)?;
    Ok(campaign_system(state)?.preview_switch(&target))
}

/// Replaces the campaign's system copy with another system. NPC stats keep their stored values
/// for keys the new system lacks, and its formula fields are recomputed. Not on the undo stack:
/// it is a campaign setting, not an edit of campaign content.
pub fn switch(state: &AppState, lib: &Path, system_id: &str) -> Result<Campaign, AppError> {
    let target = find(lib, system_id)?;
    with_open(state, |open| {
        let tx = open.conn.transaction()?;
        let old_id = db::campaign::get(&tx)?
            .ok_or(AppError::NotACampaign)?
            .stat_template_id;
        let new_id = db::new_id();
        db::stat_templates::insert(&tx, &new_id, &target)?;
        db::campaign::set_stat_template(&tx, &new_id)?;
        if let Some(old_id) = old_id {
            db::stat_templates::delete(&tx, &old_id)?;
        }
        recompute_npc_stats(&tx, &target)?;
        tx.commit()?;
        db::campaign::get(&open.conn)?.ok_or(AppError::NotACampaign)
    })
}

/// Rewrites the computed stats of every live NPC; a plain update, like the switch itself.
fn recompute_npc_stats(conn: &Connection, system: &GameSystem) -> Result<(), AppError> {
    for mut row in entities::all_live(conn)? {
        if row.parsed_type()? != EntityType::Npc {
            continue;
        }
        let EntityData::Npc(npc) = EntityData::from_json(EntityType::Npc, &row.data)? else {
            continue;
        };
        let mut npc = npc;
        system.compute_stats(&mut npc.stats);
        row.data = EntityData::Npc(npc).to_json()?;
        entities::upsert(conn, &row)?;
    }
    Ok(())
}

/// Tauri-managed state holding the system library folder.
pub struct LibraryDir(pub PathBuf);

/// Lists the game systems available when creating a campaign, and broken library files.
#[tauri::command]
#[specta::specta]
pub fn list_systems(lib: State<'_, LibraryDir>) -> Result<SystemList, AppError> {
    Ok(list(&lib.0))
}

/// Returns a built-in or library system.
#[tauri::command]
#[specta::specta]
pub fn get_system(lib: State<'_, LibraryDir>, id: String) -> Result<GameSystem, AppError> {
    find(&lib.0, &id)
}

/// Imports a system file into the library.
#[tauri::command]
#[specta::specta]
pub fn import_system(lib: State<'_, LibraryDir>, path: String) -> Result<ImportResult, AppError> {
    import(&lib.0, Path::new(&path))
}

/// Exports a system to a file.
#[tauri::command]
#[specta::specta]
pub fn export_system(
    lib: State<'_, LibraryDir>,
    id: String,
    dest_path: String,
) -> Result<(), AppError> {
    export(&lib.0, &id, Path::new(&dest_path))
}

/// Saves an edited library system.
#[tauri::command]
#[specta::specta]
pub fn save_system(lib: State<'_, LibraryDir>, system: GameSystem) -> Result<(), AppError> {
    save(&lib.0, &system)
}

/// Copies a system into the library under a new id and name.
#[tauri::command]
#[specta::specta]
pub fn duplicate_system(
    lib: State<'_, LibraryDir>,
    id: String,
    new_id: String,
    new_name: String,
) -> Result<GameSystem, AppError> {
    duplicate(&lib.0, &id, &new_id, &new_name)
}

/// Removes a system from the library.
#[tauri::command]
#[specta::specta]
pub fn remove_system(lib: State<'_, LibraryDir>, id: String) -> Result<(), AppError> {
    remove(&lib.0, &id)
}

/// Returns the open campaign's copy of its game system.
#[tauri::command]
#[specta::specta]
pub fn get_campaign_system(state: State<'_, AppState>) -> Result<GameSystem, AppError> {
    campaign_system(&state)
}

/// Shows how switching the open campaign to another system would treat its fields.
#[tauri::command]
#[specta::specta]
pub fn preview_system_switch(
    lib: State<'_, LibraryDir>,
    state: State<'_, AppState>,
    system_id: String,
) -> Result<SwitchPreview, AppError> {
    preview_switch(&state, &lib.0, &system_id)
}

/// Switches the open campaign to another game system.
#[tauri::command]
#[specta::specta]
pub fn switch_campaign_system(
    lib: State<'_, LibraryDir>,
    state: State<'_, AppState>,
    system_id: String,
) -> Result<Campaign, AppError> {
    switch(&state, &lib.0, &system_id)
}

/// Computes the formula fields of a system being edited; needs no campaign.
#[tauri::command]
#[specta::specta]
pub fn preview_stats(
    fields: Vec<StatField>,
    values: BTreeMap<String, StatValue>,
) -> Result<StatPreview, AppError> {
    Ok(compute_preview(fields, values))
}
