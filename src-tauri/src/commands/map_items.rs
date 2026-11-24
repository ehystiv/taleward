use crate::commands::campaign::{with_open, AppState};
use crate::commands::entities::{invalid, live_row};
use crate::commands::maps::{emit_change, live_map};
use crate::db::{self, map_items};
use crate::domain::map::{
    Area, AreaInput, ItemRef, MapChange, Pin, PinInput, PinKind, Token, TokenInput,
};
use crate::error::AppError;
use crate::undo::Recorder;
use rusqlite::Connection;
use tauri::{AppHandle, Runtime, State};

fn not_found(id: &str) -> AppError {
    AppError::NotFound(id.into())
}

/// The token, and its map must be live.
pub(crate) fn live_token(conn: &Connection, id: &str) -> Result<Token, AppError> {
    let token = map_items::token(conn, id)?.ok_or_else(|| not_found(id))?;
    live_map(conn, &token.map_id)?;
    Ok(token)
}

fn live_pin(conn: &Connection, id: &str) -> Result<Pin, AppError> {
    let pin = map_items::pin(conn, id)?.ok_or_else(|| not_found(id))?;
    live_map(conn, &pin.map_id)?;
    Ok(pin)
}

fn live_area(conn: &Connection, id: &str) -> Result<Area, AppError> {
    let area = map_items::area(conn, id)?.ok_or_else(|| not_found(id))?;
    live_map(conn, &area.map_id)?;
    Ok(area)
}

fn clean(text: &Option<String>) -> Option<String> {
    text.as_deref()
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .map(Into::into)
}

/// The given label, or the entity name with the lowest free number suffix ("Goblin 2").
fn token_label(
    conn: &Connection,
    map_id: &str,
    id: &str,
    input: &TokenInput,
) -> Result<Option<String>, AppError> {
    if let Some(label) = clean(&input.label) {
        return Ok(Some(label));
    }
    let Some(entity_id) = &input.entity_id else {
        return Ok(None);
    };
    let name = live_row(conn, entity_id)?.name;
    let taken = map_items::token_labels(conn, map_id, id)?;
    Ok(Some(free_label(&name, &taken)))
}

/// `name`, or `name` with the lowest number suffix (from 2) that no other label uses.
pub(crate) fn free_label(name: &str, taken: &[String]) -> String {
    std::iter::once(name.to_string())
        .chain((2..).map(|n| format!("{name} {n}")))
        .find(|candidate| !taken.contains(candidate))
        .unwrap_or_default()
}

fn token_from(
    conn: &Connection,
    id: String,
    map_id: &str,
    input: TokenInput,
) -> Result<Token, AppError> {
    input.validate()?;
    if let Some(entity_id) = &input.entity_id {
        live_row(conn, entity_id)?;
    }
    Ok(Token {
        label: token_label(conn, map_id, &id, &input)?,
        id,
        map_id: map_id.into(),
        entity_id: input.entity_id,
        x: input.x,
        y: input.y,
        size: input.size,
        alignment: input.alignment,
        hidden: input.hidden,
        hp: None,
        hp_max: None,
        initiative: None,
        in_initiative: false,
        conditions: vec![],
    })
}

fn pin_from(conn: &Connection, id: String, map_id: &str, input: PinInput) -> Result<Pin, AppError> {
    input.validate()?;
    if let Some(entity_id) = &input.target_entity_id {
        live_row(conn, entity_id)?;
    }
    if let Some(target) = &input.target_map_id {
        live_map(conn, target)?;
        if input.kind == PinKind::Link && target == map_id {
            return Err(invalid("a map link cannot point to its own map"));
        }
    }
    Ok(Pin {
        id,
        map_id: map_id.into(),
        kind: input.kind,
        x: input.x,
        y: input.y,
        color: input.color,
        label: clean(&input.label),
        body: input.body,
        target_entity_id: input.target_entity_id,
        target_map_id: input.target_map_id,
        icon: input.icon,
        scale: input.scale,
        hidden: input.hidden,
    })
}

fn area_from(id: String, map_id: &str, input: AreaInput) -> Result<Area, AppError> {
    input.validate()?;
    Ok(Area {
        id,
        map_id: map_id.into(),
        rect: input.rect,
        body: clean(&input.body),
    })
}

fn add_token_in(
    conn: &Connection,
    rec: &mut Recorder,
    map_id: &str,
    input: TokenInput,
) -> Result<Token, AppError> {
    live_map(conn, map_id)?;
    let token = token_from(conn, db::new_id(), map_id, input)?;
    rec.track_token(conn, &token.id)?;
    map_items::upsert_token(conn, &token)?;
    Ok(token)
}

fn edit_token_in(
    conn: &Connection,
    rec: &mut Recorder,
    id: &str,
    edit: impl FnOnce(&Connection, Token) -> Result<Token, AppError>,
) -> Result<Token, AppError> {
    let token = edit(conn, live_token(conn, id)?)?;
    rec.track_token(conn, id)?;
    map_items::upsert_token(conn, &token)?;
    Ok(token)
}

fn edit_pin_in(
    conn: &Connection,
    rec: &mut Recorder,
    id: &str,
    edit: impl FnOnce(&Connection, Pin) -> Result<Pin, AppError>,
) -> Result<Pin, AppError> {
    let pin = edit(conn, live_pin(conn, id)?)?;
    rec.track_pin(conn, id)?;
    map_items::upsert_pin(conn, &pin)?;
    Ok(pin)
}

/// Places a token on a map.
pub fn insert_token(state: &AppState, map_id: &str, input: TokenInput) -> Result<Token, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| add_token_in(tx, rec, map_id, input))
    })
}

/// Replaces the editable fields of a token.
pub fn replace_token(state: &AppState, id: &str, input: TokenInput) -> Result<Token, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            edit_token_in(tx, rec, id, |conn, t| {
                let edited = token_from(conn, t.id, &t.map_id, input)?;
                // The editor knows nothing of combat; keep its state.
                Ok(Token {
                    hp: t.hp,
                    hp_max: t.hp_max,
                    initiative: t.initiative,
                    in_initiative: t.in_initiative,
                    conditions: t.conditions,
                    ..edited
                })
            })
        })
    })
}

/// Moves a token.
pub fn shift_token(state: &AppState, id: &str, x: f64, y: f64) -> Result<Token, AppError> {
    if !(x.is_finite() && y.is_finite()) {
        return Err(invalid("the position is not a number"));
    }
    with_open(state, |open| {
        open.write(|tx, rec| edit_token_in(tx, rec, id, |_, t| Ok(Token { x, y, ..t })))
    })
}

/// Removes a token from its map.
pub fn delete_token(state: &AppState, id: &str) -> Result<ItemRef, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            let token = live_token(tx, id)?;
            rec.track_token(tx, id)?;
            // Deleting the active token clears the encounter's active turn; undo must put it back.
            rec.track_encounter(tx, &token.map_id)?;
            map_items::delete_token(tx, id)?;
            Ok(ItemRef {
                map_id: token.map_id,
                id: token.id,
            })
        })
    })
}

/// Adds a pin or map link to a map.
pub fn insert_pin(state: &AppState, map_id: &str, input: PinInput) -> Result<Pin, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            live_map(tx, map_id)?;
            let pin = pin_from(tx, db::new_id(), map_id, input)?;
            rec.track_pin(tx, &pin.id)?;
            map_items::upsert_pin(tx, &pin)?;
            Ok(pin)
        })
    })
}

/// Replaces the editable fields of a pin or link.
pub fn replace_pin(state: &AppState, id: &str, input: PinInput) -> Result<Pin, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            edit_pin_in(tx, rec, id, |conn, p| {
                pin_from(conn, p.id, &p.map_id, input)
            })
        })
    })
}

/// Moves a pin or link.
pub fn shift_pin(state: &AppState, id: &str, x: f64, y: f64) -> Result<Pin, AppError> {
    if !(x.is_finite() && y.is_finite()) {
        return Err(invalid("the position is not a number"));
    }
    with_open(state, |open| {
        open.write(|tx, rec| edit_pin_in(tx, rec, id, |_, p| Ok(Pin { x, y, ..p })))
    })
}

/// Removes a pin or link.
pub fn delete_pin(state: &AppState, id: &str) -> Result<ItemRef, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            let pin = live_pin(tx, id)?;
            rec.track_pin(tx, id)?;
            map_items::delete_pin(tx, id)?;
            Ok(ItemRef {
                map_id: pin.map_id,
                id: pin.id,
            })
        })
    })
}

/// Adds a text area to a map.
pub fn insert_area(state: &AppState, map_id: &str, input: AreaInput) -> Result<Area, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            live_map(tx, map_id)?;
            let area = area_from(db::new_id(), map_id, input)?;
            rec.track_area(tx, &area.id)?;
            map_items::upsert_area(tx, &area)?;
            Ok(area)
        })
    })
}

/// Replaces the rectangle and text of an area.
pub fn replace_area(state: &AppState, id: &str, input: AreaInput) -> Result<Area, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            let area = area_from(id.into(), &live_area(tx, id)?.map_id, input)?;
            rec.track_area(tx, id)?;
            map_items::upsert_area(tx, &area)?;
            Ok(area)
        })
    })
}

/// Removes a text area.
pub fn delete_area(state: &AppState, id: &str) -> Result<ItemRef, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            let area = live_area(tx, id)?;
            rec.track_area(tx, id)?;
            map_items::delete_area(tx, id)?;
            Ok(ItemRef {
                map_id: area.map_id,
                id: area.id,
            })
        })
    })
}

/// Places a token on a map.
#[tauri::command]
#[specta::specta]
pub fn add_token<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    map_id: String,
    input: TokenInput,
) -> Result<Token, AppError> {
    let item = insert_token(&state, &map_id, input)?;
    emit_change(&app, MapChange::TokenUpserted(item.clone()));
    Ok(item)
}

/// Updates a token.
#[tauri::command]
#[specta::specta]
pub fn update_token<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    id: String,
    input: TokenInput,
) -> Result<Token, AppError> {
    let item = replace_token(&state, &id, input)?;
    emit_change(&app, MapChange::TokenUpserted(item.clone()));
    Ok(item)
}

/// Moves a token.
#[tauri::command]
#[specta::specta]
pub fn move_token<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    id: String,
    x: f64,
    y: f64,
) -> Result<Token, AppError> {
    let item = shift_token(&state, &id, x, y)?;
    emit_change(&app, MapChange::TokenUpserted(item.clone()));
    Ok(item)
}

/// Removes a token.
#[tauri::command]
#[specta::specta]
pub fn remove_token<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), AppError> {
    let removed = delete_token(&state, &id)?;
    emit_change(&app, MapChange::TokenRemoved(removed));
    Ok(())
}

/// Adds a pin or map link.
#[tauri::command]
#[specta::specta]
pub fn add_pin<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    map_id: String,
    input: PinInput,
) -> Result<Pin, AppError> {
    let item = insert_pin(&state, &map_id, input)?;
    emit_change(&app, MapChange::PinUpserted(item.clone()));
    Ok(item)
}

/// Updates a pin or map link.
#[tauri::command]
#[specta::specta]
pub fn update_pin<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    id: String,
    input: PinInput,
) -> Result<Pin, AppError> {
    let item = replace_pin(&state, &id, input)?;
    emit_change(&app, MapChange::PinUpserted(item.clone()));
    Ok(item)
}

/// Moves a pin or map link.
#[tauri::command]
#[specta::specta]
pub fn move_pin<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    id: String,
    x: f64,
    y: f64,
) -> Result<Pin, AppError> {
    let item = shift_pin(&state, &id, x, y)?;
    emit_change(&app, MapChange::PinUpserted(item.clone()));
    Ok(item)
}

/// Removes a pin or map link.
#[tauri::command]
#[specta::specta]
pub fn remove_pin<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), AppError> {
    let removed = delete_pin(&state, &id)?;
    emit_change(&app, MapChange::PinRemoved(removed));
    Ok(())
}

/// Adds a text area.
#[tauri::command]
#[specta::specta]
pub fn add_area<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    map_id: String,
    input: AreaInput,
) -> Result<Area, AppError> {
    let item = insert_area(&state, &map_id, input)?;
    emit_change(&app, MapChange::AreaUpserted(item.clone()));
    Ok(item)
}

/// Updates a text area.
#[tauri::command]
#[specta::specta]
pub fn update_area<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    id: String,
    input: AreaInput,
) -> Result<Area, AppError> {
    let item = replace_area(&state, &id, input)?;
    emit_change(&app, MapChange::AreaUpserted(item.clone()));
    Ok(item)
}

/// Removes a text area.
#[tauri::command]
#[specta::specta]
pub fn remove_area<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), AppError> {
    let removed = delete_area(&state, &id)?;
    emit_change(&app, MapChange::AreaRemoved(removed));
    Ok(())
}
