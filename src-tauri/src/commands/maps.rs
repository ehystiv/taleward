use crate::commands::assets::{ensure_tiles, tile_layout};
use crate::commands::campaign::{with_open, AppState};
use crate::commands::entities::{create_in as create_entity_in, fetch, invalid, live_typed};
use crate::commands::player::forward;
use crate::commands::trash::trash_in;
use crate::db::entities::{self, EntityRow};
use crate::db::{self, assets, folders, map_items, maps};
use crate::domain::entity::{EntityData, EntityInput, EntityType, PlaceData, PlaceKind};
use crate::domain::map::{
    Grid, Map, MapChange, MapDetail, MapInput, MapKind, MapPanel, MapRef, MapSummary, MapUpdate,
    Viewport,
};
use crate::domain::ordering;
use crate::error::AppError;
use crate::undo::Recorder;
use rusqlite::Connection;
use tauri::{AppHandle, Emitter, Runtime, State};

/// Name of the event that carries a `MapChange` to every window.
pub const MAP_CHANGED: &str = "map://changed";

/// Label of the GM window, the only one that receives unfiltered map changes.
const GM_LABEL: &str = "main";

/// Tells the GM window about a committed change and the Player Window what it may see of it.
/// A failed emit must not fail the write that already committed, so the error is dropped.
pub fn emit_change<R: Runtime>(app: &AppHandle<R>, change: MapChange) {
    forward(app, &change);
    let _ = app.emit_to(GM_LABEL, MAP_CHANGED, change);
}

fn not_found(id: &str) -> AppError {
    AppError::NotFound(id.into())
}

/// A map whose Place is not in the Trash.
pub(crate) fn live_map(conn: &Connection, id: &str) -> Result<Map, AppError> {
    maps::live(conn, id)?.ok_or_else(|| not_found(id))
}

fn check_folder(conn: &Connection, folder_id: &str) -> Result<(), AppError> {
    let folder = folders::get(conn, folder_id)?.ok_or_else(|| not_found(folder_id))?;
    if folder.scope != "map" {
        return Err(invalid("the folder is not a map folder"));
    }
    Ok(())
}

fn check_kind(conn: &Connection, id: &str, kind: MapKind, is_combat: bool) -> Result<(), AppError> {
    if kind == MapKind::World {
        if is_combat {
            return Err(invalid("the world map cannot be a combat map"));
        }
        if maps::other_world_exists(conn, id)? {
            return Err(invalid("the campaign already has a world map"));
        }
    }
    Ok(())
}

/// Computes the `sort` among the maps of a folder, renumbering siblings if needed.
fn place(
    conn: &Connection,
    rec: &mut Recorder,
    folder_id: Option<&str>,
    id: &str,
    before: Option<&str>,
) -> Result<f64, AppError> {
    let siblings = maps::siblings(conn, folder_id, id)?;
    let placement = ordering::place(&siblings, None, before)?;
    for (sibling_id, sort) in &placement.renumbered {
        rec.track_map(conn, sibling_id)?;
        maps::set_sort(conn, sibling_id, *sort)?;
    }
    Ok(placement.sort)
}

fn mark_place_as_map(
    conn: &Connection,
    rec: &mut Recorder,
    row: EntityRow,
) -> Result<(), AppError> {
    rec.track_entity(conn, &row.id)?;
    let data = EntityData::Place(PlaceData {
        place_kind: PlaceKind::Map,
    })
    .to_json()?;
    let row = EntityRow {
        data,
        updated_at: db::now(conn)?,
        ..row
    };
    entities::upsert(conn, &row)
}

fn place_for(conn: &Connection, rec: &mut Recorder, input: &MapInput) -> Result<String, AppError> {
    if let Some(place_id) = &input.place_id {
        let row = live_typed(conn, place_id, EntityType::Place)?;
        if maps::place_has_map(conn, place_id)? {
            return Err(invalid("the place already has a map"));
        }
        mark_place_as_map(conn, rec, row)?;
        return Ok(place_id.clone());
    }
    let name = input.name.clone().unwrap_or_default();
    let data = EntityData::Place(PlaceData {
        place_kind: PlaceKind::Map,
    });
    let place = create_entity_in(
        conn,
        rec,
        EntityInput {
            entity_type: EntityType::Place,
            name,
            image_asset_id: None,
            folder_id: None,
            favorite: false,
            body: None,
            data,
            links: vec![],
        },
    )?;
    Ok(place.id)
}

fn create_in(
    conn: &Connection,
    rec: &mut Recorder,
    input: MapInput,
    (width, height): (u32, u32),
) -> Result<Map, AppError> {
    let id = db::new_id();
    check_kind(conn, &id, input.kind, input.is_combat)?;
    if let Some(folder_id) = &input.folder_id {
        check_folder(conn, folder_id)?;
    }
    let place_id = place_for(conn, rec, &input)?;
    rec.track_map(conn, &id)?;
    let sort = place(conn, rec, input.folder_id.as_deref(), &id, None)?;
    let map = Map {
        id: id.clone(),
        place_id,
        name: String::new(),
        kind: input.kind,
        is_combat: input.is_combat,
        image_asset_id: input.image_asset_id,
        width,
        height,
        grid: Grid::default(),
        viewport: None,
        folder_id: input.folder_id,
        sort,
    };
    maps::upsert(conn, &map)?;
    live_map(conn, &id)
}

fn update_in(
    conn: &Connection,
    rec: &mut Recorder,
    id: &str,
    input: MapUpdate,
) -> Result<Map, AppError> {
    let map = live_map(conn, id)?;
    check_kind(conn, id, input.kind, input.is_combat)?;
    let name = input.name.trim();
    if name.is_empty() {
        return Err(invalid("the name is empty"));
    }
    if let Some(folder_id) = &input.folder_id {
        check_folder(conn, folder_id)?;
    }
    rec.track_map(conn, id)?;
    if name != map.name {
        rec.track_entity(conn, &map.place_id)?;
        let row = entities::row(conn, &map.place_id)?.ok_or_else(|| not_found(&map.place_id))?;
        let row = EntityRow {
            name: name.into(),
            updated_at: db::now(conn)?,
            ..row
        };
        entities::upsert(conn, &row)?;
    }
    // A different folder puts the map at the end of it.
    let sort = if input.folder_id == map.folder_id {
        map.sort
    } else {
        place(conn, rec, input.folder_id.as_deref(), id, None)?
    };
    maps::upsert(
        conn,
        &Map {
            kind: input.kind,
            is_combat: input.is_combat,
            folder_id: input.folder_id,
            sort,
            ..map
        },
    )?;
    live_map(conn, id)
}

fn move_in(
    conn: &Connection,
    rec: &mut Recorder,
    id: &str,
    folder_id: Option<String>,
    before_id: Option<&str>,
) -> Result<Map, AppError> {
    let map = live_map(conn, id)?;
    if let Some(folder_id) = &folder_id {
        check_folder(conn, folder_id)?;
    }
    rec.track_map(conn, id)?;
    let sort = place(conn, rec, folder_id.as_deref(), id, before_id)?;
    maps::upsert(
        conn,
        &Map {
            folder_id,
            sort,
            ..map
        },
    )?;
    live_map(conn, id)
}

/// Lists the live maps by sort order.
pub fn list(state: &AppState) -> Result<Vec<MapSummary>, AppError> {
    with_open(state, |open| maps::list(&open.conn))
}

/// The Place of the world map when it is in the Trash.
pub fn world_in_trash(state: &AppState) -> Result<Option<String>, AppError> {
    with_open(state, |open| maps::world_place_in_trash(&open.conn))
}

/// Returns a map with its tiles, tokens, pins, areas and the entities they point to.
pub fn get(state: &AppState, id: &str) -> Result<MapDetail, AppError> {
    with_open(state, |open| {
        let map = live_map(&open.conn, id)?;
        let asset = assets::get(&open.conn, &map.image_asset_id)?
            .ok_or_else(|| not_found(&map.image_asset_id))?;
        let tokens = map_items::tokens_of(&open.conn, id)?;
        let pins = map_items::pins_of(&open.conn, id)?;
        let mut entity_ids: Vec<&String> = tokens
            .iter()
            .filter_map(|t| t.entity_id.as_ref())
            .chain(pins.iter().filter_map(|p| p.target_entity_id.as_ref()))
            .collect();
        entity_ids.sort();
        entity_ids.dedup();
        let entities = entity_ids
            .into_iter()
            .map(|e| entities::summary(&open.conn, e))
            .filter_map(Result::transpose)
            .collect::<Result<_, _>>()?;
        Ok(MapDetail {
            tiles: tile_layout(&open.root, &asset.sha256, map.width, map.height),
            areas: map_items::areas_of(&open.conn, id)?,
            map,
            tokens,
            pins,
            entities,
        })
    })
}

/// Creates a map (and its Place unless `place_id` is given) and cuts its image into tiles first.
/// Tiling runs without the campaign lock, so other commands are not held up by a large image.
pub fn create(state: &AppState, input: MapInput) -> Result<Map, AppError> {
    let (root, asset) = with_open(state, |open| {
        let asset = assets::get(&open.conn, &input.image_asset_id)?
            .ok_or_else(|| not_found(&input.image_asset_id))?;
        Ok((open.root.clone(), asset))
    })?;
    let (Some(width), Some(height)) = (asset.width, asset.height) else {
        return Err(invalid("the image has no dimensions"));
    };
    ensure_tiles(&root, &asset, width, height)?;
    with_open(state, |open| {
        if open.root != root {
            return Err(AppError::NoCampaignOpen);
        }
        open.write(|tx, rec| create_in(tx, rec, input, (width, height)))
    })
}

/// Edits a map; the name renames its Place.
pub fn update(state: &AppState, id: &str, input: MapUpdate) -> Result<Map, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| update_in(tx, rec, id, input))
    })
}

/// Replaces the grid of a map.
pub fn set_grid(state: &AppState, id: &str, grid: Grid) -> Result<Map, AppError> {
    grid.validate()?;
    with_open(state, |open| {
        open.write(|tx, rec| {
            let map = live_map(tx, id)?;
            rec.track_map(tx, id)?;
            maps::upsert(tx, &Map { grid, ..map })?;
            live_map(tx, id)
        })
    })
}

/// Saves where the camera is. It is view state saved very often, so it is not an undo step.
pub fn set_viewport(state: &AppState, id: &str, viewport: Viewport) -> Result<(), AppError> {
    viewport.validate()?;
    with_open(state, |open| {
        live_map(&open.conn, id)?;
        maps::set_viewport(&open.conn, id, &viewport)
    })
}

/// Moves a map into a folder (or the root), before `before_id` or at the end.
pub fn move_to(
    state: &AppState,
    id: &str,
    folder_id: Option<String>,
    before_id: Option<&str>,
) -> Result<Map, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| move_in(tx, rec, id, folder_id, before_id))
    })
}

/// Trashes the Place of a map, which hides the map until the Place is restored.
pub fn trash(state: &AppState, id: &str) -> Result<MapRef, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            let map = live_map(tx, id)?;
            trash_in(tx, rec, &map.place_id)?;
            Ok(MapRef { map_id: map.id })
        })
    })
}

/// The id of the live map of a Place, if it has one.
pub fn of_place(state: &AppState, place_id: &str) -> Result<Option<String>, AppError> {
    with_open(state, |open| maps::live_of_place(&open.conn, place_id))
}

/// The Place of a map and the live quests and notes linked to it (any kind of link).
pub fn panel(state: &AppState, id: &str) -> Result<MapPanel, AppError> {
    with_open(state, |open| {
        let conn = &open.conn;
        let map = live_map(conn, id)?;
        let place =
            entities::summary(conn, &map.place_id)?.ok_or_else(|| not_found(&map.place_id))?;
        Ok(MapPanel {
            body: fetch(conn, &map.place_id)?.body,
            quests: entities::linking_to(conn, &map.place_id, EntityType::Quest)?,
            notes: entities::linking_to(conn, &map.place_id, EntityType::Note)?,
            place,
        })
    })
}

/// Lists the live maps.
#[tauri::command]
#[specta::specta]
pub fn list_maps(state: State<'_, AppState>) -> Result<Vec<MapSummary>, AppError> {
    list(&state)
}

/// Returns the Place of the world map when that Place is in the Trash.
#[tauri::command]
#[specta::specta]
pub fn world_map_in_trash(state: State<'_, AppState>) -> Result<Option<String>, AppError> {
    world_in_trash(&state)
}

/// Returns a map with everything on it.
#[tauri::command]
#[specta::specta]
pub fn get_map(state: State<'_, AppState>, id: String) -> Result<MapDetail, AppError> {
    get(&state, &id)
}

/// Creates a map.
#[tauri::command(async)]
#[specta::specta]
pub fn create_map<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    input: MapInput,
) -> Result<Map, AppError> {
    let map = create(&state, input)?;
    emit_change(&app, MapChange::MapUpdated(map.clone()));
    Ok(map)
}

/// Edits a map and renames its Place.
#[tauri::command]
#[specta::specta]
pub fn update_map<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    id: String,
    input: MapUpdate,
) -> Result<Map, AppError> {
    let map = update(&state, &id, input)?;
    emit_change(&app, MapChange::MapUpdated(map.clone()));
    Ok(map)
}

/// Replaces the grid of a map.
#[tauri::command]
#[specta::specta]
pub fn set_map_grid<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    id: String,
    grid: Grid,
) -> Result<Map, AppError> {
    let map = set_grid(&state, &id, grid)?;
    emit_change(&app, MapChange::MapUpdated(map.clone()));
    Ok(map)
}

/// Saves the camera of a map (no undo step, no event).
#[tauri::command]
#[specta::specta]
pub fn set_map_viewport(
    state: State<'_, AppState>,
    id: String,
    viewport: Viewport,
) -> Result<(), AppError> {
    set_viewport(&state, &id, viewport)
}

/// Moves a map to a folder and position.
#[tauri::command]
#[specta::specta]
pub fn move_map<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    id: String,
    folder_id: Option<String>,
    before_id: Option<String>,
) -> Result<Map, AppError> {
    let map = move_to(&state, &id, folder_id, before_id.as_deref())?;
    emit_change(&app, MapChange::MapUpdated(map.clone()));
    Ok(map)
}

/// Trashes a map through its Place.
#[tauri::command]
#[specta::specta]
pub fn trash_map<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), AppError> {
    let removed = trash(&state, &id)?;
    emit_change(&app, MapChange::MapRemoved(removed));
    Ok(())
}

/// Returns the panel below the map.
#[tauri::command]
#[specta::specta]
pub fn map_panel(state: State<'_, AppState>, id: String) -> Result<MapPanel, AppError> {
    panel(&state, &id)
}

/// Returns the map of a Place, if it has one (for the world map's double-click).
#[tauri::command]
#[specta::specta]
pub fn map_of_place(
    state: State<'_, AppState>,
    place_id: String,
) -> Result<Option<String>, AppError> {
    of_place(&state, &place_id)
}
