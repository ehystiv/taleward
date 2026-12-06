use crate::db;
use crate::error::AppError;
use rusqlite::{params, Connection, OptionalExtension};

/// Where the fog PNG of a map is stored, relative to the campaign folder.
pub fn file_name(map_id: &str) -> String {
    format!("assets/fog/{map_id}.png")
}

/// The saved fog PNG of a map, as a path relative to the campaign folder.
pub fn saved_file(conn: &Connection, map_id: &str) -> Result<Option<String>, AppError> {
    Ok(conn
        .query_row(
            "SELECT a.file_name FROM maps m JOIN assets a ON a.id = m.fog_asset_id WHERE m.id = ?1",
            [map_id],
            |r| r.get(0),
        )
        .optional()?)
}

/// Records a freshly written fog PNG: one hidden asset per map, updated in place.
/// `sha256` is salted with the map id by the caller, so equal masks of two maps do not collide.
pub fn save(
    conn: &Connection,
    map_id: &str,
    sha256: &str,
    (width, height): (u32, u32),
) -> Result<(), AppError> {
    let existing: Option<String> = conn.query_row(
        "SELECT fog_asset_id FROM maps WHERE id = ?1",
        [map_id],
        |r| r.get(0),
    )?;
    if let Some(asset_id) = existing {
        conn.execute(
            "UPDATE assets SET sha256 = ?2, width = ?3, height = ?4 WHERE id = ?1",
            params![asset_id, sha256, width, height],
        )?;
        return Ok(());
    }
    // One transaction: a crash between the two writes must not leave an orphan asset.
    let tx = conn.unchecked_transaction()?;
    let asset_id = db::new_id();
    tx.execute(
        "INSERT INTO assets (id, sha256, file_name, mime, width, height, in_collection, created_at)
         VALUES (?1, ?2, ?3, 'image/png', ?4, ?5, 0, ?6)",
        params![
            asset_id,
            sha256,
            file_name(map_id),
            width,
            height,
            db::now(&tx)?
        ],
    )?;
    tx.execute(
        "UPDATE maps SET fog_asset_id = ?2 WHERE id = ?1",
        params![map_id, asset_id],
    )?;
    Ok(tx.commit()?)
}
