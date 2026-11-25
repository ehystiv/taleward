use crate::db::links;
use crate::domain::entity::{
    Doc, Entity, EntityData, EntityLink, EntitySummary, EntityType, LinkKind,
};
use crate::error::AppError;
use rusqlite::{params, Connection, OptionalExtension, Row};
use std::collections::HashMap;

const COLUMNS: &str = "id, type, name, image_asset_id, body, body_text, data, folder_id, \
                       favorite, sort, deleted_at, created_at, updated_at";
/// Same columns without the (possibly large) body, so lists stay light: only the start of the
/// plain text is read, enough for the excerpt.
const SUMMARY_COLUMNS: &str =
    "id, type, name, image_asset_id, NULL, substr(body_text, 1, 1000), data, folder_id, \
                               favorite, sort, deleted_at, created_at, updated_at";

const EXCERPT_CHARS: usize = 140;

/// The first non-empty line of the text, trimmed and cut to `EXCERPT_CHARS` with an ellipsis.
fn excerpt(body_text: Option<&str>) -> String {
    let line = body_text
        .and_then(|t| t.lines().map(str::trim).find(|l| !l.is_empty()))
        .unwrap_or_default();
    match line.char_indices().nth(EXCERPT_CHARS) {
        Some((end, _)) => format!("{}…", &line[..end]),
        None => line.into(),
    }
}

/// A full `entities` row with `body` and `data` as stored JSON.
#[derive(Debug, Clone, PartialEq)]
pub struct EntityRow {
    pub id: String,
    pub entity_type: String,
    pub name: String,
    pub image_asset_id: Option<String>,
    pub body: Option<String>,
    pub body_text: Option<String>,
    pub data: String,
    pub folder_id: Option<String>,
    pub favorite: bool,
    pub sort: f64,
    pub deleted_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

fn map_row(r: &Row) -> rusqlite::Result<EntityRow> {
    Ok(EntityRow {
        id: r.get(0)?,
        entity_type: r.get(1)?,
        name: r.get(2)?,
        image_asset_id: r.get(3)?,
        body: r.get(4)?,
        body_text: r.get(5)?,
        data: r.get(6)?,
        folder_id: r.get(7)?,
        favorite: r.get(8)?,
        sort: r.get(9)?,
        deleted_at: r.get(10)?,
        created_at: r.get(11)?,
        updated_at: r.get(12)?,
    })
}

impl EntityRow {
    /// The typed entity type of this row.
    pub fn parsed_type(&self) -> Result<EntityType, AppError> {
        EntityType::parse(&self.entity_type)
            .ok_or_else(|| AppError::Database(format!("unknown entity type {}", self.entity_type)))
    }

    fn summary(&self) -> Result<EntitySummary, AppError> {
        let entity_type = self.parsed_type()?;
        Ok(EntitySummary {
            id: self.id.clone(),
            entity_type,
            name: self.name.clone(),
            image_asset_id: self.image_asset_id.clone(),
            folder_id: self.folder_id.clone(),
            favorite: self.favorite,
            sort: self.sort,
            data: EntityData::from_json(entity_type, &self.data)?,
            deleted_at: self.deleted_at.clone(),
            updated_at: self.updated_at.clone(),
            excerpt: excerpt(self.body_text.as_deref()),
        })
    }

    fn entity(&self, rows: Vec<links::LinkRow>) -> Result<Entity, AppError> {
        let summary = self.summary()?;
        let body = self.body.as_deref().map(serde_json::from_str::<Doc>);
        Ok(Entity {
            id: summary.id,
            entity_type: summary.entity_type,
            name: summary.name,
            image_asset_id: summary.image_asset_id,
            body: body.transpose()?,
            body_text: self.body_text.clone(),
            data: summary.data,
            links: rows
                .into_iter()
                .filter_map(|l| {
                    Some(EntityLink {
                        kind: LinkKind::parse(&l.kind)?,
                        to_id: l.to_id,
                        sort: l.sort,
                    })
                })
                .collect(),
            folder_id: summary.folder_id,
            favorite: summary.favorite,
            sort: summary.sort,
            deleted_at: summary.deleted_at,
            created_at: self.created_at.clone(),
            updated_at: self.updated_at.clone(),
        })
    }
}

/// Returns the raw row of an entity (trashed or not).
pub fn row(conn: &Connection, id: &str) -> Result<Option<EntityRow>, AppError> {
    Ok(conn
        .query_row(
            &format!("SELECT {COLUMNS} FROM entities WHERE id = ?1"),
            [id],
            map_row,
        )
        .optional()?)
}

/// Summary of an entity (trashed or not).
pub fn summary(conn: &Connection, id: &str) -> Result<Option<EntitySummary>, AppError> {
    conn.query_row(
        &format!("SELECT {SUMMARY_COLUMNS} FROM entities WHERE id = ?1"),
        [id],
        map_row,
    )
    .optional()?
    .map(|r| r.summary())
    .transpose()
}

/// Returns a full entity with its links (trashed or not).
pub fn get(conn: &Connection, id: &str) -> Result<Option<Entity>, AppError> {
    row(conn, id)?
        .map(|r| r.entity(links::of(conn, id)?))
        .transpose()
}

/// Inserts an entity row, or overwrites it when the id exists (keeping its links).
pub fn upsert(conn: &Connection, r: &EntityRow) -> Result<(), AppError> {
    conn.execute(
        &format!(
            "INSERT INTO entities ({COLUMNS}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
             ON CONFLICT(id) DO UPDATE SET type = excluded.type, name = excluded.name,
               image_asset_id = excluded.image_asset_id, body = excluded.body,
               body_text = excluded.body_text, data = excluded.data, folder_id = excluded.folder_id,
               favorite = excluded.favorite, sort = excluded.sort, deleted_at = excluded.deleted_at,
               created_at = excluded.created_at, updated_at = excluded.updated_at"
        ),
        params![
            r.id,
            r.entity_type,
            r.name,
            r.image_asset_id,
            r.body,
            r.body_text,
            r.data,
            r.folder_id,
            r.favorite,
            r.sort,
            r.deleted_at,
            r.created_at,
            r.updated_at
        ],
    )?;
    Ok(())
}

/// Deletes an entity row; its links cascade.
pub fn delete(conn: &Connection, id: &str) -> Result<(), AppError> {
    conn.execute("DELETE FROM entities WHERE id = ?1", [id])?;
    Ok(())
}

fn summaries(rows: Vec<EntityRow>) -> Result<Vec<EntitySummary>, AppError> {
    rows.iter().map(EntityRow::summary).collect()
}

/// Every entity row, Trash included, oldest first.
pub fn all_rows(conn: &Connection) -> Result<Vec<EntityRow>, AppError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLUMNS} FROM entities ORDER BY created_at, id"
    ))?;
    let rows = stmt.query_map([], map_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Lists non-deleted entities of a type ordered by sort.
/// `folder_id: None` means the root (or every folder with `include_subfolders`);
/// `Some(f)` means folder `f` (plus its descendants with `include_subfolders`).
pub fn list(
    conn: &Connection,
    entity_type: EntityType,
    folder_id: Option<&str>,
    include_subfolders: bool,
) -> Result<Vec<EntitySummary>, AppError> {
    let mut stmt = conn.prepare(&format!(
        "WITH RECURSIVE tree(id) AS (
           SELECT id FROM folders WHERE id = ?2
           UNION ALL SELECT f.id FROM folders f JOIN tree t ON f.parent_id = t.id)
         SELECT {SUMMARY_COLUMNS} FROM entities
         WHERE type = ?1 AND deleted_at IS NULL AND (
           (?2 IS NULL AND (?3 OR folder_id IS NULL))
           OR (?2 IS NOT NULL AND folder_id IN (SELECT id FROM tree WHERE ?3 OR id = ?2)))
         ORDER BY sort, created_at, id"
    ))?;
    let rows = stmt.query_map(
        params![entity_type.as_str(), folder_id, include_subfolders],
        map_row,
    )?;
    summaries(rows.collect::<Result<_, _>>()?)
}

/// Lists trashed entities (optionally of one type), most recently deleted first.
pub fn list_trash(
    conn: &Connection,
    entity_type: Option<EntityType>,
) -> Result<Vec<EntitySummary>, AppError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {SUMMARY_COLUMNS} FROM entities
         WHERE deleted_at IS NOT NULL AND (?1 IS NULL OR type = ?1)
         ORDER BY deleted_at DESC, id"
    ))?;
    let rows = stmt.query_map([entity_type.map(EntityType::as_str)], map_row)?;
    summaries(rows.collect::<Result<_, _>>()?)
}

/// Live entities of a type that link to `to_id` with any kind of link, by name.
pub fn linking_to(
    conn: &Connection,
    to_id: &str,
    entity_type: EntityType,
) -> Result<Vec<EntitySummary>, AppError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {SUMMARY_COLUMNS} FROM entities
         WHERE type = ?2 AND deleted_at IS NULL
           AND id IN (SELECT from_id FROM links WHERE to_id = ?1)
         ORDER BY name, id"
    ))?;
    let rows = stmt.query_map(params![to_id, entity_type.as_str()], map_row)?;
    summaries(rows.collect::<Result<_, _>>()?)
}

/// Live NPCs that carry the item (a `has_item` link), by name.
pub fn holders(conn: &Connection, item_id: &str) -> Result<Vec<EntitySummary>, AppError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {SUMMARY_COLUMNS} FROM entities
         WHERE type = 'npc' AND deleted_at IS NULL
           AND id IN (SELECT from_id FROM links WHERE to_id = ?1 AND kind = 'has_item')
         ORDER BY name, id"
    ))?;
    let rows = stmt.query_map([item_id], map_row)?;
    summaries(rows.collect::<Result<_, _>>()?)
}

/// Non-deleted siblings as `(id, sort)` ordered by sort, excluding `exclude_id`.
pub fn siblings(
    conn: &Connection,
    entity_type: EntityType,
    folder_id: Option<&str>,
    exclude_id: &str,
) -> Result<Vec<(String, f64)>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, sort FROM entities
         WHERE type = ?1 AND folder_id IS ?2 AND deleted_at IS NULL AND id != ?3
         ORDER BY sort, created_at, id",
    )?;
    let rows = stmt.query_map(params![entity_type.as_str(), folder_id, exclude_id], |r| {
        Ok((r.get(0)?, r.get(1)?))
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Ids of the entities in a folder that are in the Trash (`trashed`) or not.
pub fn in_folder(
    conn: &Connection,
    folder_id: &str,
    trashed: bool,
) -> Result<Vec<String>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id FROM entities WHERE folder_id = ?1 AND (deleted_at IS NOT NULL) = ?2 ORDER BY id",
    )?;
    let rows = stmt.query_map(params![folder_id, trashed], |r| r.get(0))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Ids of every trashed entity.
pub fn trashed_ids(conn: &Connection) -> Result<Vec<String>, AppError> {
    let mut stmt = conn.prepare("SELECT id FROM entities WHERE deleted_at IS NOT NULL")?;
    let rows = stmt.query_map([], |r| r.get(0))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// The type of an entity, if it exists.
pub fn type_of(conn: &Connection, id: &str) -> Result<Option<EntityType>, AppError> {
    let name: Option<String> = conn
        .query_row("SELECT type FROM entities WHERE id = ?1", [id], |r| {
            r.get(0)
        })
        .optional()?;
    Ok(name.as_deref().and_then(EntityType::parse))
}

/// Sets only the `sort` of an entity (used when siblings are renumbered).
pub fn set_sort(conn: &Connection, id: &str, sort: f64) -> Result<(), AppError> {
    conn.execute(
        "UPDATE entities SET sort = ?2 WHERE id = ?1",
        params![id, sort],
    )?;
    Ok(())
}

/// Current names of the given entities, by id; unknown ids are absent.
pub fn names_of(conn: &Connection, ids: &[String]) -> Result<HashMap<String, String>, AppError> {
    let mut names = HashMap::new();
    for id in ids {
        if let Some(name) = conn
            .query_row("SELECT name FROM entities WHERE id = ?1", [id], |r| {
                r.get(0)
            })
            .optional()?
        {
            names.insert(id.clone(), name);
        }
    }
    Ok(names)
}

/// Every live entity with its body, by section order and then sort order.
pub fn all_live(conn: &Connection) -> Result<Vec<EntityRow>, AppError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLUMNS} FROM entities WHERE deleted_at IS NULL ORDER BY sort, created_at, id"
    ))?;
    let mut rows = stmt
        .query_map([], map_row)?
        .collect::<Result<Vec<_>, _>>()?;
    let rank = |r: &EntityRow| {
        EntityType::ALL
            .iter()
            .position(|t| t.as_str() == r.entity_type)
    };
    rows.sort_by_key(rank);
    Ok(rows)
}

/// The name of every entity, trashed ones included, by id.
pub fn all_names(conn: &Connection) -> Result<HashMap<String, String>, AppError> {
    let mut stmt = conn.prepare("SELECT id, name FROM entities")?;
    let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(rows.collect::<Result<_, _>>()?)
}
