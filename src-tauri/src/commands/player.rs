//! The Player Window. What it shows (map, image, blank screen, camera) is view state, not
//! campaign data, so none of it is an undo step and it is kept in memory only: after a restart
//! the GM shows a map again. Everything the window receives is filtered here, in the core
//! (rule 8): it gets `player://changed` events sent to its own label and reads `player_view`.
use crate::commands::assets::tile_layout;
use crate::commands::campaign::{with_open, AppState, OpenCampaign};
use crate::commands::encounters::system_of;
use crate::commands::fog::{ensure_mask, mask_data};
use crate::commands::maps::live_map;
use crate::db::{assets, encounters, entities, map_items};
use crate::domain::map::{MapChange, Rect, Token};
use crate::domain::player::{
    filter_change, fog_deltas, pin_view, token_view, ImageOverlay, Known, PlayerChange, PlayerMap,
    PlayerView, Resolver,
};
use crate::error::AppError;
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::window::Monitor;
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, Runtime, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

/// Event the Player Window listens to.
pub const PLAYER_CHANGED: &str = "player://changed";
/// Label of the Player Window; capabilities and events are targeted by it.
pub const PLAYER_LABEL: &str = "player";
const MAX_TITLE: usize = 200;

/// What the GM currently shows the players.
#[derive(Default)]
pub struct PlayerState {
    map_id: Option<String>,
    known: Known,
    view: Option<Rect>,
    image: Option<ImageOverlay>,
    blank: bool,
}

/// What the GM's controls need to know about the Player Window.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PlayerStatus {
    pub open: bool,
    pub map_id: Option<String>,
    pub image_shown: bool,
    pub blank: bool,
}

fn image_path(open: &OpenCampaign, asset_id: &str) -> Result<Option<String>, AppError> {
    Ok(assets::get(&open.conn, asset_id)?
        .map(|a| open.root.join(a.file_name).to_string_lossy().into_owned()))
}

fn token_image(open: &OpenCampaign, token: &Token) -> Option<String> {
    let entity = entities::summary(&open.conn, token.entity_id.as_deref()?).ok()??;
    image_path(open, &entity.image_asset_id?).ok()?
}

/// The players' full picture; rebuilds which tokens and pins they know about.
fn build_view(open: &mut OpenCampaign) -> Result<PlayerView, AppError> {
    let player = &open.player;
    let (view, image, blank) = (player.view.clone(), player.image.clone(), player.blank);
    let empty = PlayerView {
        map: None,
        tokens: vec![],
        pins: vec![],
        fog: None,
        view,
        image,
        blank,
        active_token_id: None,
    };
    let Some(map_id) = player.map_id.clone() else {
        return Ok(empty);
    };
    let Ok(map) = live_map(&open.conn, &map_id) else {
        return Ok(empty);
    };
    let sha = assets::get(&open.conn, &map.image_asset_id)?
        .map(|a| a.sha256)
        .unwrap_or_default();
    let system = system_of(&open.conn)?.conditions;
    ensure_mask(open, &map_id)?;
    let mask = open.fog.mask(&map_id);
    let covered = |x, y| mask.is_some_and(|m| m.covered_at(x, y));
    let image_of = |t: &Token| token_image(open, t);
    let resolver = Resolver {
        system: &system,
        image_of: &image_of,
        covered: &covered,
    };
    let tokens: Vec<_> = map_items::tokens_of(&open.conn, &map_id)?
        .iter()
        .filter_map(|t| token_view(t, &resolver))
        .collect();
    let pins: Vec<_> = map_items::pins_of(&open.conn, &map_id)?
        .iter()
        .filter_map(|p| pin_view(p, &resolver))
        .collect();
    let known: Known = tokens
        .iter()
        .map(|t| t.id.clone())
        .chain(pins.iter().map(|p| p.id.clone()))
        .collect();
    let active = encounters::get(&open.conn, &map_id)?
        .and_then(|e| e.active_token_id)
        .filter(|id| known.contains(id));
    let tiles = tile_layout(&open.root, &sha, map.width, map.height);
    let fog = Some(mask_data(open, &map_id)?);
    open.player.known = known;
    Ok(PlayerView {
        map: Some(PlayerMap {
            id: map.id,
            width: map.width,
            height: map.height,
            grid: map.grid,
            tiles,
        }),
        tokens,
        pins,
        fog,
        active_token_id: active,
        ..empty
    })
}

/// What the Player Window draws now.
pub fn view(state: &AppState) -> Result<PlayerView, AppError> {
    with_open(state, build_view)
}

/// Shows a map to the players, fitted to the window.
pub fn show_map(state: &AppState, map_id: &str) -> Result<(), AppError> {
    with_open(state, |open| {
        live_map(&open.conn, map_id)?;
        open.player.map_id = Some(map_id.into());
        open.player.view = None;
        open.player.known.clear();
        Ok(())
    })
}

/// Pushes the GM's visible world rectangle to the players once.
pub fn send_view(state: &AppState, rect: Rect) -> Result<(), AppError> {
    rect.validate()?;
    with_open(state, |open| {
        open.player.view = Some(rect);
        Ok(())
    })
}

/// Goes back to fitting the whole map.
pub fn fit(state: &AppState) -> Result<(), AppError> {
    with_open(state, |open| {
        open.player.view = None;
        Ok(())
    })
}

/// Shows an image fullscreen. Only the image file and the title go to the players.
pub fn show_image(state: &AppState, asset_id: &str, title: &str) -> Result<ImageOverlay, AppError> {
    with_open(state, |open| {
        let path =
            image_path(open, asset_id)?.ok_or_else(|| AppError::NotFound(asset_id.into()))?;
        let overlay = ImageOverlay {
            path,
            title: title.trim().chars().take(MAX_TITLE).collect(),
        };
        open.player.image = Some(overlay.clone());
        Ok(overlay)
    })
}

/// Goes back from the shown image to the map.
pub fn hide_image(state: &AppState) -> Result<(), AppError> {
    with_open(state, |open| {
        open.player.image = None;
        Ok(())
    })
}

/// Blanks the players' screen (black) or brings the picture back.
pub fn set_blank(state: &AppState, blank: bool) -> Result<(), AppError> {
    with_open(state, |open| {
        open.player.blank = blank;
        Ok(())
    })
}

/// The first monitor other than the one the GM window is on.
fn other_monitor<T: PartialEq + Copy>(current: Option<T>, all: &[T]) -> Option<T> {
    all.iter().copied().find(|m| Some(*m) != current)
}

fn tauri_error(e: tauri::Error) -> AppError {
    AppError::Io(e.to_string())
}

fn player_window<R: Runtime>(app: &AppHandle<R>) -> Option<WebviewWindow<R>> {
    app.get_webview_window(PLAYER_LABEL)
}

/// Opens the Player Window: fullscreen on another monitor when there is one, else a normal window.
pub fn open_window<R: Runtime>(app: &AppHandle<R>) -> Result<(), AppError> {
    if let Some(window) = player_window(app) {
        return window.set_focus().map_err(tauri_error);
    }
    // Hidden until placed, so it never flashes on the GM's screen.
    let window = WebviewWindowBuilder::new(app, PLAYER_LABEL, WebviewUrl::App("player".into()))
        .title("Taleward")
        .inner_size(1280.0, 720.0)
        .visible(false)
        .build()
        .map_err(tauri_error)?;
    let key = |m: &Monitor| (m.position().x, m.position().y);
    let current = app
        .get_webview_window("main")
        .and_then(|w| w.current_monitor().ok().flatten())
        .map(|m| key(&m));
    let monitors: Vec<_> = window
        .available_monitors()
        .map_err(tauri_error)?
        .iter()
        .map(key)
        .collect();
    if let Some((x, y)) = other_monitor(current, &monitors) {
        window
            .set_position(PhysicalPosition::new(x, y))
            .map_err(tauri_error)?;
        window.set_fullscreen(true).map_err(tauri_error)?;
    }
    window.show().map_err(tauri_error)
}

/// Closes the Player Window if it is open.
pub fn close_window<R: Runtime>(app: &AppHandle<R>) -> Result<(), AppError> {
    match player_window(app) {
        Some(window) => window.close().map_err(tauri_error),
        None => Ok(()),
    }
}

/// Sends a change to the Player Window only. A failed emit must not fail the write that
/// already committed, so the error is dropped.
fn emit_player<R: Runtime>(app: &AppHandle<R>, change: &PlayerChange) {
    let _ = app.emit_to(PLAYER_LABEL, PLAYER_CHANGED, change);
}

/// What the players must hear about a GM change; empty when no map is shown.
pub fn changes_for(
    open: &mut OpenCampaign,
    change: &MapChange,
) -> Result<Vec<PlayerChange>, AppError> {
    let Some(shown) = open.player.map_id.clone() else {
        return Ok(vec![]);
    };
    // Conditions are only needed for tokens; fog strokes that reveal nothing stay cheap.
    let system = match change {
        MapChange::TokenUpserted(_) | MapChange::EncounterUpdated(_) | MapChange::FogChanged(_) => {
            system_of(&open.conn)?.conditions
        }
        _ => vec![],
    };
    ensure_mask(open, &shown)?;
    let mut known = std::mem::take(&mut open.player.known);
    let mask = open.fog.mask(&shown);
    let covered = |x, y| mask.is_some_and(|m| m.covered_at(x, y));
    let image_of = |t: &Token| token_image(open, t);
    let resolver = Resolver {
        system: &system,
        image_of: &image_of,
        covered: &covered,
    };
    let mut out = filter_change(change, &shown, &mut known, &resolver);
    if matches!(change, MapChange::FogChanged(f) if f.map_id == shown) {
        let tokens = map_items::tokens_of(&open.conn, &shown)?;
        let pins = map_items::pins_of(&open.conn, &shown)?;
        let fog = fog_deltas(&tokens, &pins, &mut known, &resolver);
        if !fog.is_empty() {
            // The active token may have just been uncovered or covered.
            let active = encounters::get(&open.conn, &shown)?
                .and_then(|e| e.active_token_id)
                .filter(|id| known.contains(id));
            out.extend(fog);
            out.push(PlayerChange::ActiveTokenChanged(active));
        }
    }
    open.player.known = known;
    Ok(out)
}

/// Forwards a GM map change to the Player Window, filtered.
pub fn forward<R: Runtime>(app: &AppHandle<R>, change: &MapChange) {
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    let changes = with_open(&state, |open| changes_for(open, change)).unwrap_or_default();
    for change in &changes {
        emit_player(app, change);
    }
}

fn announce<R: Runtime>(app: &AppHandle<R>, change: PlayerChange) {
    emit_player(app, &change);
}

/// Opens the Player Window.
#[tauri::command]
#[specta::specta]
pub fn player_window_open<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    with_open(&state, |_| Ok(()))?;
    open_window(&app)
}

/// Closes the Player Window.
#[tauri::command]
#[specta::specta]
pub fn player_window_close<R: Runtime>(app: AppHandle<R>) -> Result<(), AppError> {
    close_window(&app)
}

/// Shows a map to the players.
#[tauri::command]
#[specta::specta]
pub fn player_show_map<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    map_id: String,
) -> Result<(), AppError> {
    show_map(&state, &map_id)?;
    announce(&app, PlayerChange::MapShown);
    Ok(())
}

/// Pushes the GM's visible world rectangle to the players once.
#[tauri::command]
#[specta::specta]
pub fn player_send_view<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    rect: Rect,
) -> Result<(), AppError> {
    send_view(&state, rect.clone())?;
    announce(&app, PlayerChange::ViewSent(rect));
    Ok(())
}

/// Fits the whole map in the Player Window again.
#[tauri::command]
#[specta::specta]
pub fn player_fit<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    fit(&state)?;
    announce(&app, PlayerChange::Fit);
    Ok(())
}

/// Shows an image (NPC portrait, illustration, item) fullscreen to the players.
#[tauri::command]
#[specta::specta]
pub fn player_show_image<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    asset_id: String,
    title: String,
) -> Result<(), AppError> {
    let overlay = show_image(&state, &asset_id, &title)?;
    announce(&app, PlayerChange::ShowImage(overlay));
    Ok(())
}

/// Takes the shown image away.
#[tauri::command]
#[specta::specta]
pub fn player_hide_image<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    hide_image(&state)?;
    announce(&app, PlayerChange::HideImage);
    Ok(())
}

/// Blanks the players' screen, or brings the picture back.
#[tauri::command]
#[specta::specta]
pub fn player_blank<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    blank: bool,
) -> Result<(), AppError> {
    set_blank(&state, blank)?;
    announce(&app, PlayerChange::Blank(blank));
    Ok(())
}

/// Whether the Player Window is open and what it shows.
#[tauri::command]
#[specta::specta]
pub fn player_status<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
) -> Result<PlayerStatus, AppError> {
    let open = player_window(&app).is_some();
    with_open(&state, |c| {
        Ok(PlayerStatus {
            open,
            map_id: c.player.map_id.clone(),
            image_shown: c.player.image.is_some(),
            blank: c.player.blank,
        })
    })
}

/// What the Player Window draws: the filtered map, tokens, pins and fog. Only its capability
/// allows this command.
#[tauri::command]
#[specta::specta]
pub fn player_view(state: State<'_, AppState>) -> Result<PlayerView, AppError> {
    view(&state)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;

    #[rstest]
    #[case::two_monitors(Some((0, 0)), vec![(0, 0), (1920, 0)], Some((1920, 0)))]
    #[case::the_other_one_first(Some((1920, 0)), vec![(0, 0), (1920, 0)], Some((0, 0)))]
    #[case::only_one(Some((0, 0)), vec![(0, 0)], None)]
    #[case::unknown_current(None, vec![(0, 0)], Some((0, 0)))]
    #[case::none(None, vec![], None)]
    fn picks_a_monitor_other_than_the_gms(
        #[case] current: Option<(i32, i32)>,
        #[case] all: Vec<(i32, i32)>,
        #[case] expected: Option<(i32, i32)>,
    ) {
        assert_eq!(other_monitor(current, &all), expected);
    }
}
