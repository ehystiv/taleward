use crate::domain::combat::EncounterState;
use crate::error::AppError;
use rusqlite::{params, Connection, OptionalExtension};

/// The encounter counters of a map, if the map ever had an encounter.
pub fn get(conn: &Connection, map_id: &str) -> Result<Option<EncounterState>, AppError> {
    Ok(conn
        .query_row(
            "SELECT map_id, round, active_token_id FROM encounters WHERE map_id = ?1",
            [map_id],
            |r| {
                Ok(EncounterState {
                    map_id: r.get(0)?,
                    round: r.get(1)?,
                    active_token_id: r.get(2)?,
                })
            },
        )
        .optional()?)
}

/// Inserts the counters, or overwrites them when the map already has a row.
pub fn upsert(conn: &Connection, e: &EncounterState) -> Result<(), AppError> {
    conn.execute(
        "INSERT INTO encounters (map_id, round, active_token_id) VALUES (?1, ?2, ?3)
         ON CONFLICT(map_id) DO UPDATE SET round = excluded.round,
           active_token_id = excluded.active_token_id",
        params![e.map_id, e.round, e.active_token_id],
    )?;
    Ok(())
}

/// Deletes the counters of a map.
pub fn delete(conn: &Connection, map_id: &str) -> Result<(), AppError> {
    conn.execute("DELETE FROM encounters WHERE map_id = ?1", [map_id])?;
    Ok(())
}
