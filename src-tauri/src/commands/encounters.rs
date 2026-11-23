//! Combat on a combat map: initiative, turns, HP and conditions. Every write is one undo step
//! and emits one `EncounterUpdated` delta.
use crate::commands::campaign::{with_open, AppState, OpenCampaign};
use crate::commands::entities::invalid;
use crate::commands::map_items::{free_label, live_token};
use crate::commands::maps::{emit_change, live_map};
use crate::db::{self, encounters, entities, map_items, maps, stat_templates};
use crate::domain::combat::{
    next_in_order, sort_by_initiative, tick_conditions, validate_conditions, Combatant, Encounter,
    EncounterDelta, EncounterState, InitiativeValue, TokenCondition, CUSTOM_PREFIX,
};
use crate::domain::entity::{EntityData, EntitySummary, EntityType, StatValue};
use crate::domain::map::{Map, MapChange, Token};
use crate::domain::system::{FieldRole, GameSystem};
use crate::error::AppError;
use crate::undo::Recorder;
use rusqlite::Connection;
use tauri::{AppHandle, Runtime, State};

/// A map that is live and is a combat map.
fn combat_map(conn: &Connection, id: &str) -> Result<Map, AppError> {
    let map = live_map(conn, id)?;
    if !map.is_combat {
        return Err(invalid("only combat maps have an encounter"));
    }
    Ok(map)
}

/// A live token on a combat map.
fn combat_token(conn: &Connection, id: &str) -> Result<Token, AppError> {
    let token = live_token(conn, id)?;
    combat_map(conn, &token.map_id)?;
    Ok(token)
}

/// The campaign's copy of its game system.
pub(crate) fn system_of(conn: &Connection) -> Result<GameSystem, AppError> {
    let campaign = db::campaign::get(conn)?.ok_or(AppError::NotACampaign)?;
    let template_id = campaign.stat_template_id.ok_or(AppError::UnknownSystem)?;
    stat_templates::system(conn, &template_id)?.ok_or(AppError::UnknownSystem)
}

/// The numeric stat of an NPC whose field has the given role.
fn role_stat(system: &GameSystem, entity: &EntitySummary, role: FieldRole) -> Option<f64> {
    let key = &system.fields.iter().find(|f| f.role == Some(role))?.key;
    match &entity.data {
        EntityData::Npc(npc) => match npc.stats.get(key)? {
            StatValue::Number(n) => Some(*n),
            _ => None,
        },
        _ => None,
    }
}

/// The HP the token's NPC has in its sheet, rounded and never negative.
fn sheet_hp(conn: &Connection, token: &Token) -> Result<Option<i32>, AppError> {
    let Some(entity_id) = &token.entity_id else {
        return Ok(None);
    };
    let Some(entity) = entities::summary(conn, entity_id)? else {
        return Ok(None);
    };
    let hp = role_stat(&system_of(conn)?, &entity, FieldRole::Hp);
    Ok(hp
        .filter(|n| n.is_finite())
        .map(|n| n.round().max(0.0) as i32))
}

fn state_of(conn: &Connection, map_id: &str) -> Result<EncounterState, AppError> {
    Ok(encounters::get(conn, map_id)?.unwrap_or_else(|| EncounterState::new(map_id)))
}

fn delta(conn: &Connection, map_id: &str, tokens: Vec<Token>) -> Result<EncounterDelta, AppError> {
    let state = state_of(conn, map_id)?;
    Ok(EncounterDelta {
        map_id: state.map_id,
        round: state.round,
        active_token_id: state.active_token_id,
        tokens,
    })
}

/// Records and saves a changed token.
fn put(conn: &Connection, rec: &mut Recorder, token: Token) -> Result<Token, AppError> {
    rec.track_token(conn, &token.id)?;
    map_items::upsert_token(conn, &token)?;
    Ok(token)
}

/// The tokens in initiative, in turn order.
fn in_order(conn: &Connection, map_id: &str) -> Result<Vec<Token>, AppError> {
    let mut tokens: Vec<Token> = map_items::tokens_of(conn, map_id)?
        .into_iter()
        .filter(|t| t.in_initiative)
        .collect();
    sort_by_initiative(&mut tokens);
    Ok(tokens)
}

/// Edits one token of a combat map as one undo step.
fn edit_token(
    state: &AppState,
    id: &str,
    edit: impl FnOnce(&Connection, Token) -> Result<Token, AppError>,
) -> Result<EncounterDelta, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            let token = combat_token(tx, id)?;
            let map_id = token.map_id.clone();
            let token = put(tx, rec, edit(tx, token)?)?;
            delta(tx, &map_id, vec![token])
        })
    })
}

/// The initiative panel: combatants in turn order with the round and the active token.
pub fn get(state: &AppState, map_id: &str) -> Result<Encounter, AppError> {
    with_open(state, |open| {
        let conn = &open.conn;
        combat_map(conn, map_id)?;
        let system = system_of(conn)?;
        let current = state_of(conn, map_id)?;
        let combatants = in_order(conn, map_id)?
            .into_iter()
            .map(|t| {
                let entity = t
                    .entity_id
                    .as_deref()
                    .map(|id| entities::summary(conn, id))
                    .transpose()?
                    .flatten();
                let initiative_modifier = entity
                    .as_ref()
                    .and_then(|e| role_stat(&system, e, FieldRole::Initiative));
                Ok(Combatant {
                    defeated: t.is_defeated(),
                    token_id: t.id,
                    label: t.label,
                    entity,
                    alignment: t.alignment,
                    hp: t.hp,
                    hp_max: t.hp_max,
                    initiative: t.initiative,
                    conditions: t.conditions,
                    initiative_modifier,
                })
            })
            .collect::<Result<_, AppError>>()?;
        Ok(Encounter {
            round: current.round,
            active_token_id: current.active_token_id,
            combatants,
        })
    })
}

/// Puts tokens of the map into the initiative; tokens without HP take the NPC sheet's HP.
pub fn add(
    state: &AppState,
    map_id: &str,
    token_ids: &[String],
) -> Result<EncounterDelta, AppError> {
    with_open(state, |open| add_in(open, map_id, token_ids))
}

fn add_in(
    open: &mut OpenCampaign,
    map_id: &str,
    token_ids: &[String],
) -> Result<EncounterDelta, AppError> {
    combat_map(&open.conn, map_id)?;
    let mut todo = vec![];
    for id in token_ids {
        let token = live_token(&open.conn, id)?;
        if token.map_id != map_id {
            return Err(invalid("the token is on another map"));
        }
        if !token.in_initiative && !todo.iter().any(|t: &Token| t.id == token.id) {
            todo.push(token);
        }
    }
    if todo.is_empty() {
        return delta(&open.conn, map_id, vec![]);
    }
    open.write(|tx, rec| {
        let mut changed = vec![];
        for token in todo {
            let sheet = if token.hp.is_none() && token.hp_max.is_none() {
                sheet_hp(tx, &token)?
            } else {
                None
            };
            changed.push(put(
                tx,
                rec,
                Token {
                    hp: token.hp.or(sheet),
                    hp_max: token.hp_max.or(sheet),
                    in_initiative: true,
                    ..token
                },
            )?);
        }
        delta(tx, map_id, changed)
    })
}

/// Puts every NPC token (and every token without an entity) of the map into the initiative.
pub fn add_all(state: &AppState, map_id: &str) -> Result<EncounterDelta, AppError> {
    with_open(state, |open| {
        combat_map(&open.conn, map_id)?;
        let mut ids = vec![];
        for token in map_items::tokens_of(&open.conn, map_id)? {
            let entity = token
                .entity_id
                .as_deref()
                .map(|id| entities::summary(&open.conn, id))
                .transpose()?
                .flatten();
            if entity.is_none_or(|e| e.entity_type == EntityType::Npc) {
                ids.push(token.id);
            }
        }
        add_in(open, map_id, &ids)
    })
}

/// Takes a token out of the initiative and clears its initiative value; HP and conditions stay.
pub fn remove(state: &AppState, token_id: &str) -> Result<EncounterDelta, AppError> {
    with_open(state, |open| {
        let token = combat_token(&open.conn, token_id)?;
        if !token.in_initiative {
            return delta(&open.conn, &token.map_id, vec![]);
        }
        open.write(|tx, rec| {
            let map_id = token.map_id.clone();
            let current = state_of(tx, &map_id)?;
            if current.active_token_id.as_deref() == Some(token_id) {
                // The previous combatant becomes active, so the next turn goes to the right one.
                let order = in_order(tx, &map_id)?;
                let previous = order
                    .iter()
                    .position(|t| t.id == token_id)
                    .and_then(|i| i.checked_sub(1))
                    .map(|i| order[i].id.clone());
                rec.track_encounter(tx, &map_id)?;
                encounters::upsert(
                    tx,
                    &EncounterState {
                        active_token_id: previous,
                        ..current
                    },
                )?;
            }
            let token = put(
                tx,
                rec,
                Token {
                    in_initiative: false,
                    initiative: None,
                    ..token
                },
            )?;
            delta(tx, &map_id, vec![token])
        })
    })
}

/// Saves initiative values for combatants of the map as one undo step.
pub fn save_initiatives(
    state: &AppState,
    map_id: &str,
    values: &[InitiativeValue],
) -> Result<EncounterDelta, AppError> {
    with_open(state, |open| {
        combat_map(&open.conn, map_id)?;
        if values.is_empty() {
            return delta(&open.conn, map_id, vec![]);
        }
        open.write(|tx, rec| {
            let mut changed = vec![];
            for v in values {
                if v.value.is_some_and(|n| !n.is_finite()) {
                    return Err(invalid("the initiative is not a number"));
                }
                let token = live_token(tx, &v.token_id)?;
                if token.map_id != map_id || !token.in_initiative {
                    return Err(invalid("the token is not in this initiative"));
                }
                changed.push(put(
                    tx,
                    rec,
                    Token {
                        initiative: v.value,
                        ..token
                    },
                )?);
            }
            delta(tx, map_id, changed)
        })
    })
}

/// Passes the turn to the next combatant that is not defeated. A wrap starts a new round, and the
/// new active combatant's timed conditions count down. Nothing changes when all are defeated.
pub fn advance_turn(state: &AppState, map_id: &str) -> Result<EncounterDelta, AppError> {
    with_open(state, |open| {
        combat_map(&open.conn, map_id)?;
        let order = in_order(&open.conn, map_id)?;
        let current = state_of(&open.conn, map_id)?;
        let Some((next, wrapped)) = next_in_order(&order, current.active_token_id.as_deref())
        else {
            return delta(&open.conn, map_id, vec![]);
        };
        let next = next.clone();
        open.write(|tx, rec| {
            rec.track_encounter(tx, map_id)?;
            encounters::upsert(
                tx,
                &EncounterState {
                    map_id: map_id.into(),
                    round: current.round.saturating_add(u32::from(wrapped)),
                    active_token_id: Some(next.id.clone()),
                },
            )?;
            let ticked = tick_conditions(next.conditions.clone());
            let mut changed = vec![];
            if ticked != next.conditions {
                changed.push(put(
                    tx,
                    rec,
                    Token {
                        conditions: ticked,
                        ..next
                    },
                )?);
            }
            delta(tx, map_id, changed)
        })
    })
}

/// Damages (negative) or heals (positive) a token; HP stays between 0 and its maximum.
pub fn change_hp(
    state: &AppState,
    token_id: &str,
    amount: i32,
) -> Result<EncounterDelta, AppError> {
    edit_token(state, token_id, |_, t| {
        let max = t.hp_max.map_or(i64::MAX, i64::from);
        let current = i64::from(t.hp.or(t.hp_max).unwrap_or(0));
        let hp = (current + i64::from(amount)).clamp(0, max.max(0));
        Ok(Token {
            hp: i32::try_from(hp).ok(),
            ..t
        })
    })
}

/// Sets the current and maximum HP of a token.
pub fn set_token_hp(
    state: &AppState,
    token_id: &str,
    hp: Option<i32>,
    hp_max: Option<i32>,
) -> Result<EncounterDelta, AppError> {
    if hp.is_some_and(|n| n < 0) || hp_max.is_some_and(|n| n < 1) {
        return Err(invalid(
            "HP cannot be negative and the maximum must be at least 1",
        ));
    }
    if matches!((hp, hp_max), (Some(a), Some(b)) if a > b) {
        return Err(invalid("HP cannot exceed the maximum"));
    }
    edit_token(state, token_id, |_, t| Ok(Token { hp, hp_max, ..t }))
}

/// Replaces the conditions of a token; keys are system conditions or `custom:<slug>` with a label.
pub fn set_conditions(
    state: &AppState,
    token_id: &str,
    conditions: Vec<TokenCondition>,
) -> Result<EncounterDelta, AppError> {
    edit_token(state, token_id, |conn, t| {
        validate_conditions(&conditions, &system_of(conn)?.conditions)?;
        let conditions = conditions
            .into_iter()
            .map(|c| TokenCondition {
                label: c
                    .label
                    .filter(|_| c.key.starts_with(CUSTOM_PREFIX))
                    .map(|l| l.trim().to_string()),
                ..c
            })
            .collect();
        Ok(Token { conditions, ..t })
    })
}

/// Adds a copy of a token one cell to the right, in the initiative with full HP and the next label.
pub fn duplicate(state: &AppState, token_id: &str) -> Result<EncounterDelta, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            let source = combat_token(tx, token_id)?;
            let map = live_map(tx, &source.map_id)?;
            let name = match (&source.label, &source.entity_id) {
                (Some(label), _) => Some(without_number(label).to_string()),
                (None, Some(entity_id)) => entities::summary(tx, entity_id)?.map(|e| e.name),
                (None, None) => None,
            };
            let taken = map_items::token_labels(tx, &map.id, "")?;
            let hp_max = match source.hp_max {
                Some(max) => Some(max),
                None => sheet_hp(tx, &source)?,
            };
            let copy = Token {
                id: db::new_id(),
                label: name.map(|n| free_label(&n, &taken)),
                x: (source.x + map.grid.size).min(f64::from(map.width)),
                y: source.y.min(f64::from(map.height)),
                hp: hp_max,
                hp_max,
                initiative: None,
                in_initiative: true,
                conditions: vec![],
                ..source
            };
            let copy = put(tx, rec, copy)?;
            delta(tx, &map.id, vec![copy])
        })
    })
}

/// "Goblin 3" -> "Goblin".
fn without_number(label: &str) -> &str {
    match label.rsplit_once(' ') {
        Some((name, n)) if n.parse::<u32>().is_ok() => name,
        _ => label,
    }
}

/// Ends the encounter: clears initiative, round and active turn; `reset` also clears the
/// combatants' HP and conditions.
pub fn end(state: &AppState, map_id: &str, reset: bool) -> Result<EncounterDelta, AppError> {
    with_open(state, |open| {
        combat_map(&open.conn, map_id)?;
        let combatants = in_order(&open.conn, map_id)?;
        if combatants.is_empty() && encounters::get(&open.conn, map_id)?.is_none() {
            return delta(&open.conn, map_id, vec![]);
        }
        open.write(|tx, rec| {
            rec.track_encounter(tx, map_id)?;
            encounters::delete(tx, map_id)?;
            let mut changed = vec![];
            for token in combatants {
                let cleared = Token {
                    in_initiative: false,
                    initiative: None,
                    ..token
                };
                let cleared = if reset {
                    Token {
                        hp: None,
                        hp_max: None,
                        conditions: vec![],
                        ..cleared
                    }
                } else {
                    cleared
                };
                changed.push(put(tx, rec, cleared)?);
            }
            delta(tx, map_id, changed)
        })
    })
}

/// The battle notes of a combat map.
pub fn battle_notes(state: &AppState, map_id: &str) -> Result<String, AppError> {
    with_open(state, |open| {
        combat_map(&open.conn, map_id)?;
        maps::battle_notes(&open.conn, map_id)
    })
}

/// Saves the battle notes. Like the viewport they are typed continuously, so this is not an undo
/// step and sends no event.
pub fn write_battle_notes(state: &AppState, map_id: &str, text: &str) -> Result<(), AppError> {
    with_open(state, |open| {
        combat_map(&open.conn, map_id)?;
        maps::set_battle_notes(&open.conn, map_id, text)
    })
}

fn announce<R: Runtime>(app: &AppHandle<R>, delta: EncounterDelta) -> EncounterDelta {
    emit_change(app, MapChange::EncounterUpdated(delta.clone()));
    delta
}

/// Returns the initiative panel of a combat map.
#[tauri::command]
#[specta::specta]
pub fn get_encounter(state: State<'_, AppState>, map_id: String) -> Result<Encounter, AppError> {
    get(&state, &map_id)
}

/// Puts tokens into the initiative.
#[tauri::command]
#[specta::specta]
pub fn add_to_initiative<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    map_id: String,
    token_ids: Vec<String>,
) -> Result<EncounterDelta, AppError> {
    Ok(announce(&app, add(&state, &map_id, &token_ids)?))
}

/// Puts every NPC token of the map into the initiative.
#[tauri::command]
#[specta::specta]
pub fn add_all_to_initiative<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    map_id: String,
) -> Result<EncounterDelta, AppError> {
    Ok(announce(&app, add_all(&state, &map_id)?))
}

/// Takes a token out of the initiative.
#[tauri::command]
#[specta::specta]
pub fn remove_from_initiative<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    token_id: String,
) -> Result<EncounterDelta, AppError> {
    Ok(announce(&app, remove(&state, &token_id)?))
}

/// Saves several initiative values as one undo step.
#[tauri::command]
#[specta::specta]
pub fn set_initiatives<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    map_id: String,
    values: Vec<InitiativeValue>,
) -> Result<EncounterDelta, AppError> {
    Ok(announce(&app, save_initiatives(&state, &map_id, &values)?))
}

/// Passes the turn to the next combatant.
#[tauri::command]
#[specta::specta]
pub fn next_turn<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    map_id: String,
) -> Result<EncounterDelta, AppError> {
    Ok(announce(&app, advance_turn(&state, &map_id)?))
}

/// Damages (negative) or heals (positive) a token.
#[tauri::command]
#[specta::specta]
pub fn apply_hp_change<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    token_id: String,
    delta: i32,
) -> Result<EncounterDelta, AppError> {
    Ok(announce(&app, change_hp(&state, &token_id, delta)?))
}

/// Sets the current and maximum HP of a token.
#[tauri::command]
#[specta::specta]
pub fn set_hp<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    token_id: String,
    hp: Option<i32>,
    hp_max: Option<i32>,
) -> Result<EncounterDelta, AppError> {
    Ok(announce(&app, set_token_hp(&state, &token_id, hp, hp_max)?))
}

/// Replaces the conditions of a token.
#[tauri::command]
#[specta::specta]
pub fn set_token_conditions<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    token_id: String,
    conditions: Vec<TokenCondition>,
) -> Result<EncounterDelta, AppError> {
    Ok(announce(
        &app,
        set_conditions(&state, &token_id, conditions)?,
    ))
}

/// Copies a combatant next to it.
#[tauri::command]
#[specta::specta]
pub fn duplicate_combatant<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    token_id: String,
) -> Result<EncounterDelta, AppError> {
    Ok(announce(&app, duplicate(&state, &token_id)?))
}

/// Ends the encounter, optionally clearing HP and conditions too.
#[tauri::command]
#[specta::specta]
pub fn end_encounter<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    map_id: String,
    reset: bool,
) -> Result<EncounterDelta, AppError> {
    Ok(announce(&app, end(&state, &map_id, reset)?))
}

/// Returns the battle notes of a combat map.
#[tauri::command]
#[specta::specta]
pub fn get_battle_notes(state: State<'_, AppState>, map_id: String) -> Result<String, AppError> {
    battle_notes(&state, &map_id)
}

/// Saves the battle notes (no undo step, no event).
#[tauri::command]
#[specta::specta]
pub fn set_battle_notes(
    state: State<'_, AppState>,
    map_id: String,
    text: String,
) -> Result<(), AppError> {
    write_battle_notes(&state, &map_id, &text)
}
