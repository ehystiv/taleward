use crate::domain::map::{from_text, to_text, Map, MapSummary};
use crate::error::AppError;
use rusqlite::types::Type;
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::de::DeserializeOwned;

const SELECT: &str = "SELECT m.id, m.place_id, e.name, m.kind, m.is_combat, m.image_asset_id,
    m.width, m.height, m.grid, m.viewport, m.folder_id, m.sort
    FROM maps m JOIN entities e ON e.id = m.place_id";
/// Maps whose Place is in the Trash are hidden everywhere.
const LIVE: &str = "e.deleted_at IS NULL";

fn conversion(index: usize, e: AppError) -> rusqlite::Error {
    rusqlite::Error::FromSqlConversionFailure(index, Type::Text, Box::new(e))
}

/// Reads a unit-variant enum stored as text.
pub(super) fn text_column<T: DeserializeOwned>(r: &Row, index: usize) -> rusqlite::Result<T> {
    from_text(&r.get::<_, String>(index)?).map_err(|e| conversion(index, e))
}

/// Reads a JSON column.
pub(super) fn json_column<T: DeserializeOwned>(r: &Row, index: usize) -> rusqlite::Result<T> {
    serde_json::from_str(&r.get::<_, String>(index)?)
        .map_err(|e| conversion(index, AppError::from(e)))
}

/// Reads a nullable JSON column.
pub(super) fn opt_json_column<T: DeserializeOwned>(
    r: &Row,
    index: usize,
) -> rusqlite::Result<Option<T>> {
    r.get::<_, Option<String>>(index)?
        .map(|text| serde_json::from_str(&text))
        .transpose()
        .map_err(|e| conversion(index, AppError::from(e)))
}

fn map_row(r: &Row) -> rusqlite::Result<Map> {
    Ok(Map {
        id: r.get(0)?,
        place_id: r.get(1)?,
        name: r.get(2)?,
        kind: text_column(r, 3)?,
        is_combat: r.get(4)?,
        image_asset_id: r.get(5)?,
        width: r.get(6)?,
        height: r.get(7)?,
        grid: json_column(r, 8)?,
        viewport: opt_json_column(r, 9)?,
        folder_id: r.get(10)?,
        sort: r.get(11)?,
    })
}

/// A map by id, even when its Place is in the Trash.
pub fn get(conn: &Connection, id: &str) -> Result<Option<Map>, AppError> {
    Ok(conn
        .query_row(&format!("{SELECT} WHERE m.id = ?1"), [id], map_row)
        .optional()?)
}

/// A map by id, unless its Place is in the Trash.
pub fn live(conn: &Connection, id: &str) -> Result<Option<Map>, AppError> {
    Ok(conn
        .query_row(
            &format!("{SELECT} WHERE m.id = ?1 AND {LIVE}"),
            [id],
            map_row,
        )
        .optional()?)
}

/// The id of the live map of a Place, if it has one.
pub fn live_of_place(conn: &Connection, place_id: &str) -> Result<Option<String>, AppError> {
    Ok(conn
        .query_row(
            "SELECT m.id FROM maps m JOIN entities e ON e.id = m.place_id
             WHERE m.place_id = ?1 AND e.deleted_at IS NULL",
            [place_id],
            |r| r.get(0),
        )
        .optional()?)
}

/// Inserts a map, or overwrites it when the id exists (the name belongs to its Place).
pub fn upsert(conn: &Connection, m: &Map) -> Result<(), AppError> {
    let viewport = m.viewport.as_ref().map(serde_json::to_string).transpose()?;
    conn.execute(
        "INSERT INTO maps (id, place_id, kind, is_combat, image_asset_id, width, height, grid,
                           viewport, folder_id, sort)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
         ON CONFLICT(id) DO UPDATE SET place_id = excluded.place_id, kind = excluded.kind,
           is_combat = excluded.is_combat, image_asset_id = excluded.image_asset_id,
           width = excluded.width, height = excluded.height, grid = excluded.grid,
           viewport = excluded.viewport, folder_id = excluded.folder_id, sort = excluded.sort",
        params![
            m.id,
            m.place_id,
            to_text(&m.kind)?,
            m.is_combat,
            m.image_asset_id,
            m.width,
            m.height,
            serde_json::to_string(&m.grid)?,
            viewport,
            m.folder_id,
            m.sort
        ],
    )?;
    Ok(())
}

/// Deletes a map row; tokens, pins and areas cascade.
pub fn delete(conn: &Connection, id: &str) -> Result<(), AppError> {
    conn.execute("DELETE FROM maps WHERE id = ?1", [id])?;
    Ok(())
}

/// Saves only the viewport.
pub fn set_viewport(
    conn: &Connection,
    id: &str,
    viewport: &crate::domain::map::Viewport,
) -> Result<(), AppError> {
    conn.execute(
        "UPDATE maps SET viewport = ?2 WHERE id = ?1",
        params![id, serde_json::to_string(viewport)?],
    )?;
    Ok(())
}

/// Sets only the `sort` of a map (used when siblings are renumbered).
pub fn set_sort(conn: &Connection, id: &str, sort: f64) -> Result<(), AppError> {
    conn.execute("UPDATE maps SET sort = ?2 WHERE id = ?1", params![id, sort])?;
    Ok(())
}

/// Live maps by sort order.
pub fn list(conn: &Connection) -> Result<Vec<MapSummary>, AppError> {
    let mut stmt = conn.prepare(&format!("{SELECT} WHERE {LIVE} ORDER BY m.sort, m.id"))?;
    let maps = stmt
        .query_map([], map_row)?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(maps
        .into_iter()
        .map(|m| MapSummary {
            id: m.id,
            place_id: m.place_id,
            name: m.name,
            kind: m.kind,
            is_combat: m.is_combat,
            image_asset_id: m.image_asset_id,
            width: m.width,
            height: m.height,
            folder_id: m.folder_id,
            sort: m.sort,
        })
        .collect())
}

/// Live sibling maps as `(id, sort)` ordered by sort, excluding `exclude_id`.
pub fn siblings(
    conn: &Connection,
    folder_id: Option<&str>,
    exclude_id: &str,
) -> Result<Vec<(String, f64)>, AppError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT m.id, m.sort FROM maps m JOIN entities e ON e.id = m.place_id
         WHERE m.folder_id IS ?1 AND m.id != ?2 AND {LIVE} ORDER BY m.sort, m.id"
    ))?;
    let rows = stmt.query_map(params![folder_id, exclude_id], |r| {
        Ok((r.get(0)?, r.get(1)?))
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Ids of the maps in a folder whose Place is in the Trash (`trashed`) or not.
pub fn in_folder(
    conn: &Connection,
    folder_id: &str,
    trashed: bool,
) -> Result<Vec<String>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT m.id FROM maps m JOIN entities e ON e.id = m.place_id
         WHERE m.folder_id = ?1 AND (e.deleted_at IS NOT NULL) = ?2 ORDER BY m.id",
    )?;
    let rows = stmt.query_map(params![folder_id, trashed], |r| r.get(0))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Whether the Place already has a map.
pub fn place_has_map(conn: &Connection, place_id: &str) -> Result<bool, AppError> {
    Ok(conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM maps WHERE place_id = ?1)",
        [place_id],
        |r| r.get(0),
    )?)
}

/// The Place of the world map when that Place is in the Trash.
pub fn world_place_in_trash(conn: &Connection) -> Result<Option<String>, AppError> {
    Ok(conn
        .query_row(
            "SELECT m.place_id FROM maps m JOIN entities e ON e.id = m.place_id
             WHERE m.kind = 'world' AND e.deleted_at IS NOT NULL",
            [],
            |r| r.get(0),
        )
        .optional()?)
}

/// Whether a world map other than `except_id` exists (trashed ones count: the index is unique).
pub fn other_world_exists(conn: &Connection, except_id: &str) -> Result<bool, AppError> {
    Ok(conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM maps WHERE kind = 'world' AND id != ?1)",
        [except_id],
        |r| r.get(0),
    )?)
}

/// The battle notes of a map (empty when none were written).
pub fn battle_notes(conn: &Connection, id: &str) -> Result<String, AppError> {
    let notes: Option<String> =
        conn.query_row("SELECT battle_notes FROM maps WHERE id = ?1", [id], |r| {
            r.get(0)
        })?;
    Ok(notes.unwrap_or_default())
}

/// Saves the battle notes only.
pub fn set_battle_notes(conn: &Connection, id: &str, text: &str) -> Result<(), AppError> {
    conn.execute(
        "UPDATE maps SET battle_notes = ?2 WHERE id = ?1",
        params![id, text],
    )?;
    Ok(())
}
