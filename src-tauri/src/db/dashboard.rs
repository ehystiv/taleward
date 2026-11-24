use crate::db::entities;
use crate::domain::dashboard::{Dashboard, EntityCount};
use crate::domain::entity::{EntitySummary, EntityType};
use crate::error::AppError;
use rusqlite::{Connection, OptionalExtension};
use std::collections::HashMap;

const MAX_QUESTS: u32 = 5;

/// Live entities per type, every type listed (zero when empty).
fn counts(conn: &Connection) -> Result<Vec<EntityCount>, AppError> {
    let mut stmt =
        conn.prepare("SELECT type, count(*) FROM entities WHERE deleted_at IS NULL GROUP BY type")?;
    let found: HashMap<String, u32> = stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    Ok(EntityType::ALL
        .into_iter()
        .map(|entity_type| EntityCount {
            entity_type,
            count: found.get(entity_type.as_str()).copied().unwrap_or(0),
        })
        .collect())
}

fn active_quests(conn: &Connection) -> Result<Vec<EntitySummary>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id FROM entities
         WHERE type = 'quest' AND deleted_at IS NULL AND json_extract(data, '$.status') = 'active'
         ORDER BY updated_at DESC, id DESC LIMIT ?1",
    )?;
    let ids: Vec<String> = stmt
        .query_map([MAX_QUESTS], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    ids.iter()
        .filter_map(|id| entities::summary(conn, id).transpose())
        .collect()
}

/// Id of the live journal entry that is newest by in-game date, else by real date.
fn latest_journal_id(conn: &Connection) -> Result<Option<String>, AppError> {
    let by_game_time = "SELECT id FROM entities
         WHERE type = 'journal' AND deleted_at IS NULL AND json_extract(data, '$.date.kind') = 'game'
         ORDER BY json_extract(data, '$.date.year') DESC, json_extract(data, '$.date.month') DESC,
                  json_extract(data, '$.date.day') DESC, json_extract(data, '$.date.hour') DESC,
                  json_extract(data, '$.date.minute') DESC, updated_at DESC, id DESC LIMIT 1";
    let by_real_date = "SELECT id FROM entities
         WHERE type = 'journal' AND deleted_at IS NULL
         ORDER BY json_extract(data, '$.date.date') DESC, updated_at DESC, id DESC LIMIT 1";
    for sql in [by_game_time, by_real_date] {
        if let Some(id) = conn.query_row(sql, [], |r| r.get(0)).optional()? {
            return Ok(Some(id));
        }
    }
    Ok(None)
}

/// Counters, active quests and the latest journal entry.
pub fn get(conn: &Connection) -> Result<Dashboard, AppError> {
    Ok(Dashboard {
        counts: counts(conn)?,
        active_quests: active_quests(conn)?,
        latest_journal: latest_journal_id(conn)?
            .map(|id| entities::get(conn, &id))
            .transpose()?
            .flatten(),
    })
}
