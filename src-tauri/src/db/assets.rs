use crate::error::AppError;
use rusqlite::Connection;

/// Whether an asset with this id exists.
pub fn exists(conn: &Connection, id: &str) -> Result<bool, AppError> {
    Ok(conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM assets WHERE id = ?1)",
        [id],
        |r| r.get(0),
    )?)
}
