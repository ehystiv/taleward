use crate::commands::campaign::{with_open, AppState};
use crate::commands::entities::invalid;
use crate::db::{self, entities, events};
use crate::domain::entity::{EntityData, EntityType, JournalData, JournalDate};
use crate::domain::event::{Event, EventInput, TimelineItem};
use crate::error::AppError;
use rusqlite::Connection;
use tauri::State;

/// Validates an input and returns it with a trimmed title and a blank body dropped.
fn validated(conn: &Connection, input: EventInput) -> Result<EventInput, AppError> {
    let title = input.title.trim();
    if title.is_empty() {
        return Err(invalid("the title is empty"));
    }
    db::campaign::calendar(conn)?.validate_time(&input.game_date)?;
    Ok(EventInput {
        title: title.into(),
        body: input.body.filter(|b| !b.trim().is_empty()),
        ..input
    })
}

fn to_event(id: String, input: EventInput) -> Event {
    Event {
        id,
        game_date: input.game_date,
        title: input.title,
        body: input.body,
        kind: input.kind,
    }
}

fn timeline_in(conn: &Connection) -> Result<Vec<TimelineItem>, AppError> {
    let mut items: Vec<TimelineItem> = events::list(conn)?
        .into_iter()
        .map(|event| TimelineItem::Event {
            date: event.game_date,
            event,
        })
        .collect();
    for entry in entities::list(conn, EntityType::Journal, None, true)? {
        if let EntityData::Journal(JournalData {
            date: JournalDate::Game(date),
        }) = entry.data
        {
            items.push(TimelineItem::Entry {
                date,
                entry: Box::new(entry),
            });
        }
    }
    TimelineItem::sort(&mut items);
    Ok(items)
}

/// Lists every event, in no particular order.
pub fn list(state: &AppState) -> Result<Vec<Event>, AppError> {
    with_open(state, |open| events::list(&open.conn))
}

/// Creates an event.
pub fn create(state: &AppState, input: EventInput) -> Result<Event, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            let event = to_event(db::new_id(), validated(tx, input)?);
            rec.track_event(tx, &event.id)?;
            events::upsert(tx, &event)?;
            Ok(event)
        })
    })
}

/// Replaces the editable fields of an event.
pub fn update(state: &AppState, id: &str, input: EventInput) -> Result<Event, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            if events::get(tx, id)?.is_none() {
                return Err(AppError::NotFound(id.into()));
            }
            let event = to_event(id.into(), validated(tx, input)?);
            rec.track_event(tx, id)?;
            events::upsert(tx, &event)?;
            Ok(event)
        })
    })
}

/// Deletes an event for good (undo brings it back).
pub fn delete(state: &AppState, id: &str) -> Result<(), AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            if events::get(tx, id)?.is_none() {
                return Err(AppError::NotFound(id.into()));
            }
            rec.track_event(tx, id)?;
            events::delete(tx, id)
        })
    })
}

/// In-game journal entries and events in chronological order.
pub fn timeline(state: &AppState) -> Result<Vec<TimelineItem>, AppError> {
    with_open(state, |open| timeline_in(&open.conn))
}

/// Lists every event.
#[tauri::command]
#[specta::specta]
pub fn list_events(state: State<'_, AppState>) -> Result<Vec<Event>, AppError> {
    list(&state)
}

/// Creates an event.
#[tauri::command]
#[specta::specta]
pub fn create_event(state: State<'_, AppState>, input: EventInput) -> Result<Event, AppError> {
    create(&state, input)
}

/// Updates an event.
#[tauri::command]
#[specta::specta]
pub fn update_event(
    state: State<'_, AppState>,
    id: String,
    input: EventInput,
) -> Result<Event, AppError> {
    update(&state, &id, input)
}

/// Deletes an event.
#[tauri::command]
#[specta::specta]
pub fn delete_event(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    delete(&state, &id)
}

/// Returns the Journal timeline.
#[tauri::command]
#[specta::specta]
pub fn journal_timeline(state: State<'_, AppState>) -> Result<Vec<TimelineItem>, AppError> {
    timeline(&state)
}
