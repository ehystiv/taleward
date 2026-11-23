use crate::domain::event::{Event, EventKind};
use crate::error::AppError;
use rusqlite::{params, Connection, OptionalExtension};

type Raw = (String, String, String, Option<String>, String);

const COLUMNS: &str = "id, game_date, title, body, kind";

fn from_row(r: &rusqlite::Row) -> rusqlite::Result<Raw> {
    Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
}

fn parse((id, game_date, title, body, kind): Raw) -> Result<Event, AppError> {
    Ok(Event {
        id,
        game_date: serde_json::from_str(&game_date)?,
        title,
        body,
        kind: EventKind::parse(&kind)
            .ok_or_else(|| AppError::Database(format!("unknown event kind {kind}")))?,
    })
}

/// Returns an event by id.
pub fn get(conn: &Connection, id: &str) -> Result<Option<Event>, AppError> {
    conn.query_row(
        &format!("SELECT {COLUMNS} FROM events WHERE id = ?1"),
        [id],
        from_row,
    )
    .optional()?
    .map(parse)
    .transpose()
}

/// Lists every event, in no particular order.
pub fn list(conn: &Connection) -> Result<Vec<Event>, AppError> {
    let mut stmt = conn.prepare(&format!("SELECT {COLUMNS} FROM events ORDER BY id"))?;
    let rows = stmt.query_map([], from_row)?;
    rows.map(|r| parse(r?)).collect()
}

/// Inserts an event, or overwrites it when the id exists.
pub fn upsert(conn: &Connection, e: &Event) -> Result<(), AppError> {
    conn.execute(
        "INSERT INTO events (id, game_date, title, body, kind) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(id) DO UPDATE SET game_date = excluded.game_date, title = excluded.title,
           body = excluded.body, kind = excluded.kind",
        params![
            e.id,
            serde_json::to_string(&e.game_date)?,
            e.title,
            e.body,
            e.kind.as_str()
        ],
    )?;
    Ok(())
}

/// Deletes an event row.
pub fn delete(conn: &Connection, id: &str) -> Result<(), AppError> {
    conn.execute("DELETE FROM events WHERE id = ?1", [id])?;
    Ok(())
}
