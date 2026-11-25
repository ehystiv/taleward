use crate::error::AppError;
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::HashMap;

/// An `assets` row plus how many live entities (and the campaign background) use it.
pub struct AssetRow {
    pub id: String,
    pub sha256: String,
    pub file_name: String,
    /// Name of the imported file; `None` for assets imported before it was kept.
    pub original_name: Option<String>,
    pub mime: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub created_at: String,
    pub used_by: u32,
}

const SELECT: &str = "SELECT a.id, a.sha256, a.file_name, a.mime, a.width, a.height, a.created_at,
    a.original_name, (SELECT count(*) FROM entities e WHERE e.image_asset_id = a.id AND e.deleted_at IS NULL)
      + (SELECT count(*) FROM campaign c WHERE c.background_asset_id = a.id)
    FROM assets a";

fn map(r: &rusqlite::Row) -> rusqlite::Result<AssetRow> {
    Ok(AssetRow {
        id: r.get(0)?,
        sha256: r.get(1)?,
        file_name: r.get(2)?,
        mime: r.get(3)?,
        width: r.get(4)?,
        height: r.get(5)?,
        created_at: r.get(6)?,
        original_name: r.get(7)?,
        used_by: r.get(8)?,
    })
}

/// Whether an asset with this id exists.
pub fn exists(conn: &Connection, id: &str) -> Result<bool, AppError> {
    Ok(conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM assets WHERE id = ?1)",
        [id],
        |r| r.get(0),
    )?)
}

/// The asset with this id.
pub fn get(conn: &Connection, id: &str) -> Result<Option<AssetRow>, AppError> {
    let sql = format!("{SELECT} WHERE a.id = ?1");
    Ok(conn.query_row(&sql, [id], map).optional()?)
}

/// The asset with this content hash, if already imported.
pub fn find_by_sha(conn: &Connection, sha256: &str) -> Result<Option<AssetRow>, AppError> {
    let sql = format!("{SELECT} WHERE a.sha256 = ?1");
    Ok(conn.query_row(&sql, [sha256], map).optional()?)
}

/// Collection assets, newest first; `unused_only` keeps those no live entity uses.
pub fn list(conn: &Connection, unused_only: bool) -> Result<Vec<AssetRow>, AppError> {
    let sql = format!("{SELECT} WHERE a.in_collection = 1 ORDER BY a.created_at DESC, a.id DESC");
    let rows = conn
        .prepare(&sql)?
        .query_map([], map)?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows
        .into_iter()
        .filter(|a| !unused_only || a.used_by == 0)
        .collect())
}

/// Inserts a new Collection asset.
pub fn insert(conn: &Connection, row: &AssetRow) -> Result<(), AppError> {
    conn.execute(
        "INSERT INTO assets (id, sha256, file_name, mime, width, height, in_collection, created_at, original_name)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?8)",
        params![
            row.id,
            row.sha256,
            row.file_name,
            row.mime,
            row.width,
            row.height,
            row.created_at,
            row.original_name
        ],
    )?;
    Ok(())
}

/// The stored file name (`assets/<sha>.<ext>`) of every asset, by id.
pub fn file_names(conn: &Connection) -> Result<HashMap<String, String>, AppError> {
    let mut stmt = conn.prepare("SELECT id, file_name FROM assets")?;
    let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(rows.collect::<Result<_, _>>()?)
}
