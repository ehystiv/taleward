//! Content packs: a selection of entities, maps and images shared as one zip.

mod export;
mod import;
mod read;
mod validate;

use crate::archive::{self, Entry};
use crate::commands::assets;
use crate::commands::campaign::{with_open, AppState};
use crate::commands::entities::invalid;
use crate::db::{self, campaign, maps, stat_templates};
use crate::domain::entity::EntityType;
use crate::domain::map::MapKind;
use crate::domain::pack::{
    Manifest, PackExportPreview, PackImportResult, PackMeta, PackPreview, PackSelection,
    PackTypeCount,
};
use crate::error::AppError;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::State;

const MAX_TEXT_CHARS: usize = 120;

fn count<T>(items: &[T]) -> u32 {
    u32::try_from(items.len()).unwrap_or(u32::MAX)
}

/// Trims the pack's descriptive fields; the name and the version are required.
fn clean(meta: &PackMeta) -> Result<PackMeta, AppError> {
    let trim = |text: &str| text.trim().to_owned();
    let meta = PackMeta {
        name: trim(&meta.name),
        version: trim(&meta.version),
        author: trim(&meta.author),
        license: trim(&meta.license),
    };
    if meta.name.is_empty() || meta.version.is_empty() {
        return Err(invalid("a pack needs a name and a version"));
    }
    let fields = [&meta.name, &meta.version, &meta.author, &meta.license];
    if fields.iter().any(|f| f.chars().count() > MAX_TEXT_CHARS) {
        return Err(invalid("a pack field is longer than 120 characters"));
    }
    Ok(meta)
}

fn to_json<T: serde::Serialize>(value: &T) -> Result<Vec<u8>, AppError> {
    Ok(serde_json::to_vec_pretty(value)?)
}

/// Counts what exporting `selection` would write.
pub fn export_preview(
    state: &AppState,
    selection: &PackSelection,
) -> Result<PackExportPreview, AppError> {
    let plan = with_open(state, |open| {
        export::plan(&open.conn, &open.root, selection)
    })?;
    Ok(PackExportPreview {
        entities: count(&plan.pack.entities.entities),
        maps: count(&plan.pack.maps),
        images: count(&plan.pack.images),
        added_places: plan.added_places,
        plain_mentions: plan.plain_mentions,
    })
}

/// Writes the selection as a content pack at `dest`. The campaign is locked only to read:
/// image files never change, so the zip is written without it.
pub fn export(
    state: &AppState,
    meta: &PackMeta,
    selection: &PackSelection,
    dest: &str,
) -> Result<(), AppError> {
    let meta = clean(meta)?;
    let plan = with_open(state, |open| {
        export::plan(&open.conn, &open.root, selection)
    })?;
    let manifest = Manifest {
        name: meta.name,
        version: meta.version,
        author: meta.author,
        license: meta.license,
        ..plan.pack.manifest
    };
    let mut entries = vec![
        Entry::Bytes("manifest.json".into(), to_json(&manifest)?),
        Entry::Bytes("entities.json".into(), to_json(&plan.pack.entities)?),
    ];
    for map in &plan.pack.maps {
        let name = format!("maps/{}.json", map.id);
        entries.push(Entry::Bytes(name, to_json(map)?));
    }
    for (name, path) in plan.image_files {
        entries.push(Entry::File(format!("images/{name}"), path));
    }
    archive::write(Path::new(dest), &entries)
}

/// Reads a pack and reports what importing it would add.
pub fn import_preview(state: &AppState, path: &str) -> Result<PackPreview, AppError> {
    let (_, pack) = read::load(Path::new(path))?;
    let manifest = &pack.manifest;
    let counts = EntityType::ALL
        .into_iter()
        .filter_map(|entity_type| {
            let found = pack
                .entities
                .entities
                .iter()
                .filter(|e| e.data.entity_type() == entity_type)
                .count();
            (found > 0).then(|| PackTypeCount {
                entity_type,
                count: u32::try_from(found).unwrap_or(u32::MAX),
            })
        })
        .collect();
    let has_world = pack.maps.iter().any(|m| m.kind == MapKind::World);
    let (campaign_system, campaign_has_world) = with_open(state, |open| {
        let template = campaign::get(&open.conn)?.and_then(|c| c.stat_template_id);
        let system = match template {
            Some(id) => stat_templates::system(&open.conn, &id)?.map(|s| s.name),
            None => None,
        };
        Ok((
            system.unwrap_or_default(),
            maps::other_world_exists(&open.conn, "")?,
        ))
    })?;
    Ok(PackPreview {
        meta: PackMeta {
            name: manifest.name.clone(),
            version: manifest.version.clone(),
            author: manifest.author.clone(),
            license: manifest.license.clone(),
        },
        system_name: manifest.system_name.clone(),
        campaign_system,
        counts,
        maps: count(&pack.maps),
        images: count(&pack.images),
        world_map_becomes_interactive: has_world && campaign_has_world,
    })
}

/// A scratch folder for the images of a pack, removed when dropped.
struct Staging(PathBuf);

impl Staging {
    fn new() -> Result<Self, AppError> {
        let dir = std::env::temp_dir().join(format!("taleward-pack-{}", db::new_id()));
        fs::create_dir_all(&dir)?;
        Ok(Self(dir))
    }
}

impl Drop for Staging {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// Adds the content of a pack to the open campaign in one undo step. The pack and every image
/// are fully checked before anything is written. The images then go into the Collection
/// (reusing equal ones, not undoable), and the rest in one write; a failure in between can
/// leave harmless unused images behind but nothing else.
pub fn import(state: &AppState, path: &str) -> Result<PackImportResult, AppError> {
    // Fixed at the start: checking the pack takes time, and another campaign may be opened.
    let who = assets::identity(state)?;
    let (mut archive, pack) = read::load(Path::new(path))?;
    let staging = Staging::new()?;
    let files = read::stage_images(&mut archive, &pack, &staging.0)?;
    let paths: Vec<String> = files
        .iter()
        .map(|(_, file)| file.to_string_lossy().into_owned())
        .collect();
    let imported = assets::import_into(state, &who, &paths)?;
    let images: HashMap<String, String> = files
        .into_iter()
        .zip(imported)
        .map(|((name, _), asset)| (name, asset.asset.id))
        .collect();
    // Tiles are cut before the write, as when a map is created, and without the lock.
    for map in &pack.maps {
        let asset = assets::locked(state, &who, |open| {
            db::assets::get(&open.conn, &images[&map.image])?
                .ok_or_else(|| AppError::NotFound(map.image.clone()))
        })?;
        let (Some(width), Some(height)) = (asset.width, asset.height) else {
            return Err(invalid("the image has no dimensions"));
        };
        assets::ensure_tiles(&who.0, &asset, width, height)?;
    }
    assets::locked(state, &who, |open| {
        open.write(|tx, rec| import::apply(tx, rec, &pack, &images))
    })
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
