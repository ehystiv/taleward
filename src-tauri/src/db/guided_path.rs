use crate::domain::guided::{GuidedStep, StoredStep};
use crate::error::AppError;
use rusqlite::{params, Connection, OptionalExtension};

/// A step as stored, or the empty step when it was never saved.
pub fn get(conn: &Connection, step: u8) -> Result<StoredStep, AppError> {
    let json: Option<String> = conn
        .query_row(
            "SELECT data FROM guided_path WHERE step = ?1",
            [step],
            |r| r.get(0),
        )
        .optional()?;
    let Some(json) = json else {
        return StoredStep::empty(step);
    };
    let stored: StoredStep = serde_json::from_str(&json)?;
    if stored.data.number() != step {
        return Err(AppError::Database(format!("guided step {step} is corrupt")));
    }
    Ok(stored)
}

fn put(conn: &Connection, step: u8, stored: &StoredStep) -> Result<(), AppError> {
    conn.execute(
        "INSERT INTO guided_path (step, data) VALUES (?1, ?2)
         ON CONFLICT(step) DO UPDATE SET data = excluded.data",
        params![step, serde_json::to_string(stored)?],
    )?;
    Ok(())
}

/// Replaces the fields of a step, keeping the entities it created.
pub fn save_data(conn: &Connection, data: GuidedStep) -> Result<(), AppError> {
    let step = data.number();
    let created = get(conn, step)?.created;
    put(conn, step, &StoredStep { data, created })
}

/// Replaces the entities a step created, keeping its fields; also used by undo.
pub fn set_created(conn: &Connection, step: u8, created: &[String]) -> Result<(), AppError> {
    let data = get(conn, step)?.data;
    put(
        conn,
        step,
        &StoredStep {
            data,
            created: created.into(),
        },
    )
}
