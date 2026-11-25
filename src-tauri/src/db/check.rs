//! Checks of a campaign database that did not come from this app's own writes (an import).

use super::{open_in_memory_at, MIGRATIONS};
use crate::error::AppError;
use rusqlite::config::DbConfig;
use rusqlite::{Connection, OpenFlags};
use rusqlite_migration::SchemaVersion;
use std::path::{Component, Path};

type Schema = Vec<(String, String, Option<String>)>;

fn invalid(message: &str) -> AppError {
    AppError::InvalidArchive(message.into())
}

/// Objects of the schema as (type, name, sql). The shadow tables of the full-text index are
/// created by SQLite itself and their SQL varies between versions, so only their name counts.
fn schema(conn: &Connection) -> Result<Schema, AppError> {
    let mut stmt = conn.prepare(
        "SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name",
    )?;
    let rows = stmt.query_map([], |r| {
        let name: String = r.get(1)?;
        let sql = if name.starts_with("entities_fts_") {
            None
        } else {
            r.get(2)?
        };
        Ok((r.get(0)?, name, sql))
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Opens an untrusted database file and checks it before any of it runs: it must be intact,
/// not newer than the app, and its tables, triggers and views exactly those the app's
/// migrations create (a hostile file could carry triggers that fire on the first write).
pub fn verify_file(path: &Path) -> Result<(), AppError> {
    let raw = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    raw.set_db_config(DbConfig::SQLITE_DBCONFIG_DEFENSIVE, true)?;
    raw.set_db_config(DbConfig::SQLITE_DBCONFIG_TRUSTED_SCHEMA, false)?;
    let version = match MIGRATIONS.current_version(&raw)? {
        SchemaVersion::NoneSet => 0,
        SchemaVersion::Inside(n) => n.get(),
        SchemaVersion::Outside(_) => {
            return Err(invalid(
                "the campaign was saved by a newer version of Taleward",
            ))
        }
    };
    let verdict: String = raw.query_row("PRAGMA integrity_check", [], |r| r.get(0))?;
    if verdict != "ok" {
        return Err(AppError::DamagedCampaign);
    }
    if schema(&raw)? != schema(&open_in_memory_at(version)?)? {
        return Err(invalid("the campaign database has an unexpected structure"));
    }
    Ok(())
}

/// Whether a stored file name stays inside the campaign folder.
pub fn is_inside(name: &str) -> bool {
    !name.is_empty()
        && !name.contains(['\\', ':'])
        && Path::new(name)
            .components()
            .all(|c| matches!(c, Component::Normal(_)))
}

fn is_uuid(id: &str) -> bool {
    uuid::Uuid::parse_str(id).is_ok_and(|u| u.hyphenated().to_string() == id)
}

fn is_sha256(hash: &str) -> bool {
    hash.len() == 64 && hash.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// Checks every database value the app joins to the campaign folder to make a path: map ids
/// (fog masks), content hashes (thumbnails, tiles) and stored file names.
pub fn check_path_columns(conn: &Connection) -> Result<(), AppError> {
    let column = |sql: &str, ok: fn(&str) -> bool| -> Result<(), AppError> {
        let values = conn
            .prepare(sql)?
            .query_map([], |r| r.get::<_, String>(0))?
            .collect::<Result<Vec<_>, _>>()?;
        if values.iter().all(|v| ok(v)) {
            Ok(())
        } else {
            Err(invalid(
                "the campaign holds a value that is not a safe name",
            ))
        }
    };
    column("SELECT id FROM maps", is_uuid)?;
    column("SELECT sha256 FROM assets", is_sha256)?;
    column("SELECT file_name FROM assets", is_inside)
}
