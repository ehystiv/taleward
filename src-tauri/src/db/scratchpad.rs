use crate::domain::entity::Doc;
use crate::error::AppError;
use rusqlite::{params, Connection, OptionalExtension};

/// The scratchpad text, if any was saved.
pub fn get(conn: &Connection) -> Result<Option<Doc>, AppError> {
    let body: Option<Option<String>> = conn
        .query_row("SELECT body FROM scratchpad WHERE id = 1", [], |r| r.get(0))
        .optional()?;
    Ok(body
        .flatten()
        .map(|json| serde_json::from_str(&json))
        .transpose()?)
}

/// Replaces the scratchpad text; `None` clears it.
pub fn set(conn: &Connection, body: Option<&Doc>) -> Result<(), AppError> {
    let json = body.map(serde_json::to_string).transpose()?;
    conn.execute(
        "INSERT INTO scratchpad (id, body) VALUES (1, ?1)
         ON CONFLICT(id) DO UPDATE SET body = excluded.body",
        params![json],
    )?;
    Ok(())
}
