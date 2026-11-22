use crate::db::entities;
use crate::domain::entity::{Backlink, EntityLink, EntityType};
use crate::error::AppError;
use rusqlite::{params, Connection};

/// Kinds written by the entity commands; other kinds are owned by later milestones.
const OWNED_KINDS: &str = "('has_spell', 'has_item', 'mention')";

/// A full `links` row.
#[derive(Debug, Clone, PartialEq)]
pub struct LinkRow {
    pub from_id: String,
    pub to_id: String,
    pub kind: String,
    pub role: Option<String>,
    pub sort: f64,
}

/// Outgoing has_spell / has_item / mention links of an entity, in list order.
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

/// Replaces the has_spell / has_item / mention links of `from_id` with `rows`.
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

/// Mention rows from `from_id` to the given ids, skipping itself and ids that do not exist.
pub fn mention_rows(
    conn: &Connection,
    from_id: &str,
    ids: &[String],
) -> Result<Vec<LinkRow>, AppError> {
    let mut rows = Vec::new();
    for id in ids.iter().filter(|id| id.as_str() != from_id) {
        if entities::type_of(conn, id)?.is_some() {
            rows.push(LinkRow {
                from_id: from_id.into(),
                to_id: id.clone(),
                kind: "mention".into(),
                role: None,
                sort: rows.len() as f64,
            });
        }
    }
    Ok(rows)
}

/// Incoming links of any kind from entities outside the Trash, by source type then name.
pub fn backlinks(conn: &Connection, to_id: &str) -> Result<Vec<Backlink>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT e.id, e.type, e.name, e.image_asset_id, l.kind
         FROM links l JOIN entities e ON e.id = l.from_id
         WHERE l.to_id = ?1 AND e.deleted_at IS NULL
         ORDER BY e.type, e.name, l.kind",
    )?;
    let rows = stmt.query_map([to_id], |r| {
        Ok((
            r.get::<_, String>(1)?,
            r.get(0)?,
            r.get(2)?,
            r.get(3)?,
            r.get(4)?,
        ))
    })?;
    rows.map(|row| {
        let (type_name, id, name, image_asset_id, kind) = row?;
        let entity_type = EntityType::parse(&type_name)
            .ok_or_else(|| AppError::Database(format!("unknown entity type {type_name}")))?;
        Ok(Backlink {
            id,
            entity_type,
            name,
            image_asset_id,
            kind,
        })
    })
    .collect()
}
