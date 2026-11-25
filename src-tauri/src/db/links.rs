use crate::db::entities;
use crate::domain::entity::{Backlink, EntityLink, EntityType};
use crate::error::AppError;
use rusqlite::{params, Connection, OptionalExtension, Row};

/// Kinds written by the entity commands; other kinds are owned by later milestones.
const OWNED_KINDS: &str = "('has_spell', 'has_item', 'mention')";

/// Kinds the quest, faction and transfer commands write; entity form saves never touch them.
/// The owner is `from_id` (for relations, the smaller faction id: one row per pair).
const STRUCTURE_KINDS: &str =
    "('member_of', 'follows', 'sub_quest_of', 'faction_relation', 'located_in', 'note_of')";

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
    let rows = stmt.query_map([from_id], map_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Every link of every kind, in list order.
pub fn all(conn: &Connection) -> Result<Vec<LinkRow>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT from_id, to_id, kind, role, sort FROM links ORDER BY sort, from_id, to_id",
    )?;
    let rows = stmt.query_map([], map_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn map_row(r: &Row) -> rusqlite::Result<LinkRow> {
    Ok(LinkRow {
        from_id: r.get(0)?,
        to_id: r.get(1)?,
        kind: r.get(2)?,
        role: r.get(3)?,
        sort: r.get(4)?,
    })
}

/// Replaces the has_spell / has_item / mention links of `from_id` with `rows`.
pub fn replace(conn: &Connection, from_id: &str, rows: &[LinkRow]) -> Result<(), AppError> {
    conn.execute(
        &format!("DELETE FROM links WHERE from_id = ?1 AND kind IN {OWNED_KINDS}"),
        [from_id],
    )?;
    rows.iter().try_for_each(|row| {
        insert(
            conn,
            &LinkRow {
                from_id: from_id.into(),
                ..row.clone()
            },
        )
    })
}

/// Outgoing member_of / follows / sub_quest_of / faction_relation / located_in / note_of links of an entity.
pub fn structure_of(conn: &Connection, from_id: &str) -> Result<Vec<LinkRow>, AppError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT from_id, to_id, kind, role, sort FROM links
         WHERE from_id = ?1 AND kind IN {STRUCTURE_KINDS} ORDER BY kind, to_id"
    ))?;
    let rows = stmt.query_map([from_id], map_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Replaces the structure links of `from_id` (see `STRUCTURE_KINDS`).
pub fn replace_structure(
    conn: &Connection,
    from_id: &str,
    rows: &[LinkRow],
) -> Result<(), AppError> {
    conn.execute(
        &format!("DELETE FROM links WHERE from_id = ?1 AND kind IN {STRUCTURE_KINDS}"),
        [from_id],
    )?;
    rows.iter().try_for_each(|row| insert(conn, row))
}

fn insert(conn: &Connection, row: &LinkRow) -> Result<(), AppError> {
    conn.execute(
        "INSERT INTO links (from_id, to_id, kind, role, sort) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![row.from_id, row.to_id, row.kind, row.role, row.sort],
    )?;
    Ok(())
}

/// Adds a link, or updates its role and sort when it exists.
pub fn upsert(conn: &Connection, row: &LinkRow) -> Result<(), AppError> {
    conn.execute(
        "INSERT INTO links (from_id, to_id, kind, role, sort) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(from_id, to_id, kind) DO UPDATE SET role = excluded.role, sort = excluded.sort",
        params![row.from_id, row.to_id, row.kind, row.role, row.sort],
    )?;
    Ok(())
}

/// One link by its key, trashed ends included.
pub fn get(
    conn: &Connection,
    from_id: &str,
    to_id: &str,
    kind: &str,
) -> Result<Option<LinkRow>, AppError> {
    Ok(conn
        .query_row(
            "SELECT from_id, to_id, kind, role, sort FROM links
             WHERE from_id = ?1 AND to_id = ?2 AND kind = ?3",
            params![from_id, to_id, kind],
            map_row,
        )
        .optional()?)
}

/// The `sort` that puts a new link of `kind` after every existing one arriving at `to_id`.
pub fn next_sort(conn: &Connection, to_id: &str, kind: &str) -> Result<f64, AppError> {
    Ok(conn.query_row(
        "SELECT coalesce(max(sort) + 1, 0) FROM links WHERE to_id = ?1 AND kind = ?2",
        params![to_id, kind],
        |r| r.get(0),
    )?)
}

/// Removes one link.
pub fn remove(conn: &Connection, from_id: &str, to_id: &str, kind: &str) -> Result<(), AppError> {
    conn.execute(
        "DELETE FROM links WHERE from_id = ?1 AND to_id = ?2 AND kind = ?3",
        params![from_id, to_id, kind],
    )?;
    Ok(())
}

/// Links of `kind` leaving `id` (`outgoing`) or arriving at it, whose other end is not in the
/// Trash, by sort then other id.
pub fn linked(
    conn: &Connection,
    id: &str,
    kind: &str,
    outgoing: bool,
) -> Result<Vec<LinkRow>, AppError> {
    let (mine, other) = if outgoing {
        ("from_id", "to_id")
    } else {
        ("to_id", "from_id")
    };
    let mut stmt = conn.prepare(&format!(
        "SELECT l.from_id, l.to_id, l.kind, l.role, l.sort FROM links l
         JOIN entities e ON e.id = l.{other}
         WHERE l.{mine} = ?1 AND l.kind = ?2 AND e.deleted_at IS NULL
         ORDER BY l.sort, l.{other}"
    ))?;
    let rows = stmt.query_map(params![id, kind], map_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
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

/// Every link except mentions, which are rebuilt from the bodies; by owner, kind and order.
pub fn portable(conn: &Connection) -> Result<Vec<LinkRow>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT from_id, to_id, kind, role, sort FROM links WHERE kind != 'mention'
         ORDER BY from_id, kind, sort, to_id",
    )?;
    let rows = stmt.query_map([], map_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}
