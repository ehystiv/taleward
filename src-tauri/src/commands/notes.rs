use crate::commands::campaign::{with_open, AppState};
use crate::commands::entities::{invalid, live_typed};
use crate::commands::quests::summaries;
use crate::db::links::{self, LinkRow};
use crate::domain::entity::{EntitySummary, EntityType};
use crate::error::AppError;
use std::collections::HashSet;
use tauri::State;

const NOTE_OF: &str = "note_of";

/// Replaces the places a note is linked to, keeping the given order.
pub fn set_places(state: &AppState, id: &str, place_ids: &[String]) -> Result<(), AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            live_typed(tx, id, EntityType::Note)?;
            let mut seen = HashSet::new();
            for place_id in place_ids {
                live_typed(tx, place_id, EntityType::Place)?;
                if !seen.insert(place_id) {
                    return Err(invalid("duplicate place"));
                }
            }
            rec.track_structure(tx, id)?;
            let mut rows = links::structure_of(tx, id)?;
            rows.retain(|l| l.kind != NOTE_OF);
            rows.extend(place_ids.iter().enumerate().map(|(i, place_id)| LinkRow {
                from_id: id.into(),
                to_id: place_id.clone(),
                kind: NOTE_OF.into(),
                role: None,
                sort: i as f64,
            }));
            links::replace_structure(tx, id, &rows)
        })
    })
}

/// The live places a note is linked to, in the order they were set.
pub fn places(state: &AppState, id: &str) -> Result<Vec<EntitySummary>, AppError> {
    with_open(state, |open| {
        live_typed(&open.conn, id, EntityType::Note)?;
        summaries(&open.conn, id, NOTE_OF, true)
    })
}

/// Links a note to places (replacing its earlier links).
#[tauri::command]
#[specta::specta]
pub fn set_note_places(
    state: State<'_, AppState>,
    id: String,
    place_ids: Vec<String>,
) -> Result<(), AppError> {
    set_places(&state, &id, &place_ids)
}

/// Lists the places a note is linked to.
#[tauri::command]
#[specta::specta]
pub fn note_places(state: State<'_, AppState>, id: String) -> Result<Vec<EntitySummary>, AppError> {
    places(&state, &id)
}
