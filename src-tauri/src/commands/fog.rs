//! Fog of war of the open campaign. Masks live in memory, one per touched map; the GM's strokes
//! are applied and announced immediately. Each finished operation (a rectangle, a fill, the end of
//! a stroke) is saved at once; a background thread saves masks still changing mid-stroke or after
//! undo once they were quiet for `DEBOUNCE`, and closing the campaign or quitting saves the rest.
//! Every operation is one undo step holding PNG snapshots of the mask before and after it.
use crate::commands::campaign::{with_open, AppState, OpenCampaign};
use crate::commands::maps::{emit_change, live_map};
use crate::db::{self, fog as fog_db, maps};
use crate::domain::fog::{
    FogChange, FogMask, FogMaskData, FogMode, FogOp, FogPoint, FogRect, FogStroke,
};
use crate::domain::map::{Map, MapChange};
use crate::error::AppError;
use crate::files;
use crate::undo::fog_change;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Runtime, State};

/// How long a mask must stay unchanged before it is saved.
pub const DEBOUNCE: Duration = Duration::from_secs(1);

struct Entry {
    mask: FogMask,
    /// When the mask last changed without being saved.
    dirty_since: Option<Instant>,
}

/// A brush stroke in progress.
struct Stroke {
    map_id: String,
    mode: FogMode,
    before: Vec<u8>,
    /// Joins the next batch of points to this one so fast drags leave no gaps.
    last: Option<FogPoint>,
}

/// In-memory fog of the open campaign.
#[derive(Default)]
pub struct FogStore {
    masks: HashMap<String, Entry>,
    strokes: HashMap<String, Stroke>,
    /// Maps whose mask undo or redo replaced; the windows must refetch them.
    restored: Vec<String>,
}

impl FogStore {
    /// Puts a mask back after undo or redo.
    pub fn restore(&mut self, map_id: &str, mask: FogMask) {
        self.masks.insert(
            map_id.into(),
            Entry {
                mask,
                dirty_since: Some(Instant::now()),
            },
        );
        self.restored.push(map_id.into());
    }
}

impl FogStore {
    /// The loaded mask of a map; see `ensure_mask`.
    pub fn mask(&self, map_id: &str) -> Option<&FogMask> {
        self.masks.get(map_id).map(|e| &e.mask)
    }
}

/// Loads the mask of a map so `FogStore::mask` can read it through a shared borrow.
pub fn ensure_mask(open: &mut OpenCampaign, map_id: &str) -> Result<(), AppError> {
    entry(open, map_id).map(|_| ())
}

/// Reads the saved mask of a map. A map without one is fully revealed, and so is a map whose
/// file is missing or no longer fits it: the GM can cover again, which beats an error.
fn load(conn: &rusqlite::Connection, root: &Path, map: &Map) -> Result<FogMask, AppError> {
    let saved = fog_db::saved_file(conn, &map.id)?
        .and_then(|file| fs::read(root.join(file)).ok())
        .and_then(|bytes| FogMask::from_png(&bytes, map.width, map.height).ok());
    Ok(saved.unwrap_or_else(|| FogMask::revealed(map.width, map.height)))
}

/// The in-memory mask of a live map, loaded on first use.
fn entry<'a>(open: &'a mut OpenCampaign, map_id: &str) -> Result<&'a mut Entry, AppError> {
    let map = live_map(&open.conn, map_id)?;
    if !open.fog.masks.contains_key(map_id) {
        let mask = load(&open.conn, &open.root, &map)?;
        open.fog.masks.insert(
            map_id.into(),
            Entry {
                mask,
                dirty_since: None,
            },
        );
    }
    Ok(open.fog.masks.get_mut(map_id).expect("inserted above"))
}

/// Writes the mask file (atomically) and records it as the map's hidden fog asset.
fn save(open: &OpenCampaign, map_id: &str, mask: &FogMask) -> Result<(), AppError> {
    let png = mask.to_png()?;
    let path = open.root.join(fog_db::file_name(map_id));
    fs::create_dir_all(path.with_file_name(""))?;
    let temp = path.with_extension("png.tmp");
    fs::write(&temp, &png)?;
    // On disk before the rename, so a crash cannot leave a truncated mask.
    files::sync(&temp)?;
    fs::rename(&temp, &path)?;
    // Salted with the map id: `assets.sha256` is unique and two maps can have equal masks.
    let mut hasher = Sha256::new();
    hasher.update(map_id.as_bytes());
    hasher.update(&png);
    let sha256: String = hasher
        .finalize()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    fog_db::save(&open.conn, map_id, &sha256, (mask.width, mask.height))
}

/// Saves the masks that changed and were quiet for `quiet_for`; masks of vanished maps are dropped.
fn flush(open: &mut OpenCampaign, quiet_for: Duration) -> Result<(), AppError> {
    let due: Vec<String> = open
        .fog
        .masks
        .iter()
        .filter(|(_, e)| e.dirty_since.is_some_and(|t| t.elapsed() >= quiet_for))
        .map(|(id, _)| id.clone())
        .collect();
    let mut result = Ok(());
    for id in due {
        if maps::get(&open.conn, &id)?.is_none() {
            open.fog.masks.remove(&id);
            continue;
        }
        let saved = save(open, &id, &open.fog.masks[&id].mask);
        match saved {
            Ok(()) => {
                open.fog
                    .masks
                    .get_mut(&id)
                    .expect("listed above")
                    .dirty_since = None
            }
            Err(e) => result = result.and(Err(e)),
        }
    }
    result
}

/// Saves one mask right after an operation. A failed write leaves it unsaved: the background
/// save retries it and closing the campaign reports the error.
fn persist(open: &mut OpenCampaign, map_id: &str) {
    if open.fog.masks[map_id].dirty_since.is_none() {
        return;
    }
    let saved = save(open, map_id, &open.fog.masks[map_id].mask);
    if saved.is_ok() {
        if let Some(entry) = open.fog.masks.get_mut(map_id) {
            entry.dirty_since = None;
        }
    }
}

impl OpenCampaign {
    /// Saves every unsaved mask now (closing the campaign, quitting).
    pub fn flush_fog(&mut self) -> Result<(), AppError> {
        flush(self, Duration::ZERO)
    }
}

/// Saves the masks that have been quiet for `DEBOUNCE`; called by the background thread.
pub fn flush_due(state: &AppState) -> Result<(), AppError> {
    with_open(state, |open| flush(open, DEBOUNCE))
}

/// Saves every unsaved mask of the open campaign, if any.
pub fn flush_all(state: &AppState) -> Result<(), AppError> {
    match with_open(state, OpenCampaign::flush_fog) {
        Err(AppError::NoCampaignOpen) => Ok(()),
        other => other,
    }
}

/// The maps whose fog an undo or redo just replaced.
pub fn take_restored(state: &AppState) -> Result<Vec<String>, AppError> {
    with_open(state, |open| Ok(std::mem::take(&mut open.fog.restored)))
}

fn touch(entry: &mut Entry) {
    entry.dirty_since = Some(Instant::now());
}

/// Applies one whole operation (rectangle, cover all, reveal all) as one undo step.
fn apply_single(state: &AppState, map_id: &str, op: FogOp) -> Result<FogChange, AppError> {
    with_open(state, |open| {
        let entry = entry(open, map_id)?;
        let before = entry.mask.to_png()?;
        entry.mask.apply(&op);
        touch(entry);
        let after = entry.mask.to_png()?;
        if before != after {
            open.undo.push(fog_change(map_id, before, after));
        }
        persist(open, map_id);
        Ok(FogChange {
            map_id: map_id.into(),
            op,
        })
    })
}

/// Starts a brush stroke and returns its id; the undo snapshot is taken here.
pub fn begin_stroke(state: &AppState, map_id: &str, mode: FogMode) -> Result<String, AppError> {
    with_open(state, |open| {
        let before = entry(open, map_id)?.mask.to_png()?;
        let id = db::new_id();
        open.fog.strokes.insert(
            id.clone(),
            Stroke {
                map_id: map_id.into(),
                mode,
                before,
                last: None,
            },
        );
        Ok(id)
    })
}

/// Paints more points of a stroke and returns the exact change to announce.
pub fn add_to_stroke(
    state: &AppState,
    stroke_id: &str,
    points: Vec<FogPoint>,
    radius: f64,
) -> Result<FogChange, AppError> {
    with_open(state, |open| {
        let stroke = open
            .fog
            .strokes
            .get_mut(stroke_id)
            .ok_or_else(|| AppError::NotFound(stroke_id.into()))?;
        let mut op = FogStroke {
            points,
            radius,
            mode: stroke.mode,
        };
        op.validate()?;
        if let Some(last) = stroke.last {
            op.points.insert(0, last);
        }
        stroke.last = op.points.last().copied();
        let map_id = stroke.map_id.clone();
        let entry = entry(open, &map_id)?;
        let op = FogOp::Stroke(op);
        entry.mask.apply(&op);
        touch(entry);
        Ok(FogChange { map_id, op })
    })
}

/// Ends a stroke: it becomes one undo step (nothing is recorded if it changed nothing).
pub fn end_stroke(state: &AppState, stroke_id: &str) -> Result<(), AppError> {
    with_open(state, |open| {
        let stroke = open
            .fog
            .strokes
            .remove(stroke_id)
            .ok_or_else(|| AppError::NotFound(stroke_id.into()))?;
        let after = entry(open, &stroke.map_id)?.mask.to_png()?;
        if stroke.before != after {
            open.undo
                .push(fog_change(&stroke.map_id, stroke.before, after));
        }
        persist(open, &stroke.map_id);
        Ok(())
    })
}

/// Covers or reveals a rectangle.
pub fn paint_rect(state: &AppState, map_id: &str, rect: FogRect) -> Result<FogChange, AppError> {
    rect.validate()?;
    apply_single(state, map_id, FogOp::Rect(rect))
}

/// Covers or reveals the whole map.
pub fn paint_all(state: &AppState, map_id: &str, mode: FogMode) -> Result<FogChange, AppError> {
    apply_single(state, map_id, FogOp::Fill(mode))
}

/// The whole mask of a map, for a window that just loaded.
pub fn mask_of(state: &AppState, map_id: &str) -> Result<FogMaskData, AppError> {
    with_open(state, |open| mask_data(open, map_id))
}

/// The whole mask of a map inside an open campaign.
pub fn mask_data(open: &mut OpenCampaign, map_id: &str) -> Result<FogMaskData, AppError> {
    entry(open, map_id)?.mask.to_data()
}

fn announce<R: Runtime>(app: &AppHandle<R>, change: FogChange) {
    emit_change(app, MapChange::FogChanged(change));
}

/// Starts a fog brush stroke and returns its id.
#[tauri::command]
#[specta::specta]
pub fn fog_stroke_begin(
    state: State<'_, AppState>,
    map_id: String,
    mode: FogMode,
) -> Result<String, AppError> {
    begin_stroke(&state, &map_id, mode)
}

/// Paints more points of a stroke; the windows get the change immediately.
#[tauri::command]
#[specta::specta]
pub fn fog_stroke_add<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    stroke_id: String,
    points: Vec<FogPoint>,
    radius: f64,
) -> Result<(), AppError> {
    announce(&app, add_to_stroke(&state, &stroke_id, points, radius)?);
    Ok(())
}

/// Ends a stroke, recording one undo step.
#[tauri::command]
#[specta::specta]
pub fn fog_stroke_end(state: State<'_, AppState>, stroke_id: String) -> Result<(), AppError> {
    end_stroke(&state, &stroke_id)
}

/// Covers or reveals a rectangle.
#[tauri::command]
#[specta::specta]
pub fn fog_rect<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    map_id: String,
    rect: FogRect,
) -> Result<(), AppError> {
    announce(&app, paint_rect(&state, &map_id, rect)?);
    Ok(())
}

/// Covers the whole map.
#[tauri::command]
#[specta::specta]
pub fn fog_cover_all<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    map_id: String,
) -> Result<(), AppError> {
    announce(&app, paint_all(&state, &map_id, FogMode::Cover)?);
    Ok(())
}

/// Reveals the whole map.
#[tauri::command]
#[specta::specta]
pub fn fog_reveal_all<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    map_id: String,
) -> Result<(), AppError> {
    announce(&app, paint_all(&state, &map_id, FogMode::Reveal)?);
    Ok(())
}

/// Returns the whole fog mask of a map.
#[tauri::command]
#[specta::specta]
pub fn fog_mask(state: State<'_, AppState>, map_id: String) -> Result<FogMaskData, AppError> {
    mask_of(&state, &map_id)
}
