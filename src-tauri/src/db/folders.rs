use crate::domain::folder::Folder;
use crate::error::AppError;
use rusqlite::{params, Connection, OptionalExtension, Row};

const COLUMNS: &str = "id, scope, name, parent_id, sort";

fn map_row(r: &Row) -> rusqlite::Result<Folder> {
    Ok(Folder {
        id: r.get(0)?,
        scope: r.get(1)?,
        name: r.get(2)?,
        parent_id: r.get(3)?,
        sort: r.get(4)?,
    })
}

/// Returns a folder by id.
pub fn get(conn: &Connection, id: &str) -> Result<Option<Folder>, AppError> {
    Ok(conn
        .query_row(
            &format!("SELECT {COLUMNS} FROM folders WHERE id = ?1"),
            [id],
            map_row,
        )
        .optional()?)
}

/// Inserts a folder, or overwrites it when the id exists (without touching its children).
pub fn upsert(conn: &Connection, f: &Folder) -> Result<(), AppError> {
    conn.execute(
        "INSERT INTO folders (id, scope, name, parent_id, sort) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(id) DO UPDATE SET scope = excluded.scope, name = excluded.name,
           parent_id = excluded.parent_id, sort = excluded.sort",
        params![f.id, f.scope, f.name, f.parent_id, f.sort],
    )?;
    Ok(())
}

/// Deletes a folder row.
pub fn delete(conn: &Connection, id: &str) -> Result<(), AppError> {
    conn.execute("DELETE FROM folders WHERE id = ?1", [id])?;
    Ok(())
}

/// Lists the folders of a scope, ordered by sort.
pub fn list(conn: &Connection, scope: &str) -> Result<Vec<Folder>, AppError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLUMNS} FROM folders WHERE scope = ?1 ORDER BY sort, id"
    ))?;
    let rows = stmt.query_map([scope], map_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Every folder of every scope, in list order.
pub fn all(conn: &Connection) -> Result<Vec<Folder>, AppError> {
    let mut stmt = conn.prepare(&format!("SELECT {COLUMNS} FROM folders ORDER BY sort, id"))?;
    let rows = stmt.query_map([], map_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Sibling folders as `(id, sort)` ordered by sort, excluding `exclude_id`.
pub fn siblings(
    conn: &Connection,
    scope: &str,
    parent_id: Option<&str>,
    exclude_id: &str,
) -> Result<Vec<(String, f64)>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, sort FROM folders WHERE scope = ?1 AND parent_id IS ?2 AND id != ?3
         ORDER BY sort, id",
    )?;
    let rows = stmt.query_map(params![scope, parent_id, exclude_id], |r| {
        Ok((r.get(0)?, r.get(1)?))
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Whether `candidate` is `id` or one of its descendants.
pub fn is_self_or_descendant(
    conn: &Connection,
    id: &str,
    candidate: &str,
) -> Result<bool, AppError> {
    Ok(conn.query_row(
        "WITH RECURSIVE tree(id) AS (
           SELECT ?1 UNION ALL SELECT f.id FROM folders f JOIN tree t ON f.parent_id = t.id)
         SELECT EXISTS (SELECT 1 FROM tree WHERE id = ?2)",
        [id, candidate],
        |r| r.get(0),
    )?)
}

/// Whether the folder has subfolders.
pub fn has_children(conn: &Connection, id: &str) -> Result<bool, AppError> {
    Ok(conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM folders WHERE parent_id = ?1)",
        [id],
        |r| r.get(0),
    )?)
}
