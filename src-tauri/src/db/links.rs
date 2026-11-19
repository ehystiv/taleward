use crate::domain::entity::EntityLink;
use crate::error::AppError;
use rusqlite::{params, Connection};

/// Kinds written by the entity commands; other kinds (mentions...) are owned by later milestones.
const OWNED_KINDS: &str = "('has_spell', 'has_item')";

/// A full `links` row.
#[derive(Debug, Clone, PartialEq)]
pub struct LinkRow {
    pub from_id: String,
    pub to_id: String,
    pub kind: String,
    pub role: Option<String>,
    pub sort: f64,
}

/// Outgoing has_spell / has_item links of an entity, in list order.
pub fn of(conn: &Connection, from_id: &str) -> Result<Vec<LinkRow>, AppError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT from_id, to_id, kind, role, sort FROM links
         WHERE from_id = ?1 AND kind IN {OWNED_KINDS} ORDER BY kind, sort, to_id"
    ))?;
    let rows = stmt.query_map([from_id], |r| {
        Ok(LinkRow {
            from_id: r.get(0)?,
            to_id: r.get(1)?,
            kind: r.get(2)?,
            role: r.get(3)?,
            sort: r.get(4)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Replaces the has_spell / has_item links of `from_id` with `rows`.
pub fn replace(conn: &Connection, from_id: &str, rows: &[LinkRow]) -> Result<(), AppError> {
    conn.execute(
        &format!("DELETE FROM links WHERE from_id = ?1 AND kind IN {OWNED_KINDS}"),
        [from_id],
    )?;
    let mut stmt = conn.prepare(
        "INSERT INTO links (from_id, to_id, kind, role, sort) VALUES (?1, ?2, ?3, ?4, ?5)",
    )?;
    for row in rows {
        stmt.execute(params![from_id, row.to_id, row.kind, row.role, row.sort])?;
    }
    Ok(())
}

/// Converts domain links into rows owned by `from_id`.
pub fn rows_for(from_id: &str, links: &[EntityLink]) -> Vec<LinkRow> {
    links
        .iter()
        .map(|l| LinkRow {
            from_id: from_id.into(),
            to_id: l.to_id.clone(),
            kind: l.kind.as_str().into(),
            role: None,
            sort: l.sort,
        })
        .collect()
}
