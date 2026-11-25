//! Backup files of a campaign: naming, listing, rotation, snapshots and the checks before a
//! restore. A backup is `backups/<UTC stamp>-<kind>.zip` holding the database and the fog masks;
//! images are left out because the app never deletes or changes them.

mod swap;

pub use swap::{recover, Swap};

use crate::archive::{self, Archive, Entry, CAMPAIGN_LIMITS};
use crate::commands::campaign::DB_FILE;
use crate::db;
use crate::domain::backup::{Backup, BackupKind};
use crate::error::AppError;
use rusqlite::{Connection, OpenFlags};
use rusqlite_migration::SchemaVersion;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::time::{Duration, UNIX_EPOCH};

pub const BACKUPS_DIR: &str = "backups";
/// Backups kept, all kinds together.
pub const KEEP: usize = 10;
/// How long a database that another connection holds is waited for.
const BUSY_WAIT: Duration = Duration::from_millis(500);
const FOG_DIR: &str = "assets/fog";
const STAGING_DIR: &str = ".restore-staging";
const KINDS: [(BackupKind, &str); 3] = [
    (BackupKind::Automatic, "automatic"),
    (BackupKind::Manual, "manual"),
    (BackupKind::BeforeRestore, "before-restore"),
];

/// The date and time in a stamp such as `20261124T142200Z`, when they are possible.
fn fields(stamp: &str) -> Option<[u32; 6]> {
    let bytes = stamp.as_bytes();
    if bytes.len() != 16 || bytes[8] != b'T' || bytes[15] != b'Z' {
        return None;
    }
    let num = |range: std::ops::Range<usize>| {
        let digits = stamp.get(range)?;
        if digits.bytes().all(|b| b.is_ascii_digit()) {
            digits.parse::<u32>().ok()
        } else {
            None
        }
    };
    let [y, mo, d, h, mi, s] = [
        num(0..4)?,
        num(4..6)?,
        num(6..8)?,
        num(9..11)?,
        num(11..13)?,
        num(13..15)?,
    ];
    let leap = y % 4 == 0 && (y % 100 != 0 || y % 400 == 0);
    let days = match mo {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => return None,
    };
    (d >= 1 && d <= days && h < 24 && mi < 60 && s < 60).then_some([y, mo, d, h, mi, s])
}

/// Seconds since the Unix epoch of a stamp.
fn stamp_secs(stamp: &str) -> Option<u64> {
    let [y, mo, d, h, mi, s] = fields(stamp)?.map(u64::from);
    // Days since 1970-01-01 (proleptic Gregorian calendar).
    let y = if mo <= 2 { y - 1 } else { y };
    let era = y / 400;
    let yoe = y - era * 400;
    let doy = (153 * (if mo > 2 { mo - 3 } else { mo + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = (era * 146_097 + doe).checked_sub(719_468)?;
    Some(days * 86_400 + h * 3600 + mi * 60 + s)
}

/// Name parts: the stamp, the kind and the position among backups of the same second.
fn parse(name: &str) -> Option<(&str, BackupKind, u32)> {
    let (stamp, rest) = name.strip_suffix(".zip")?.split_once('-')?;
    fields(stamp)?;
    KINDS.iter().find_map(|&(kind, label)| {
        let tail = rest.strip_prefix(label)?;
        match tail.strip_prefix('-') {
            None if tail.is_empty() => Some((stamp, kind, 1)),
            Some(n) => Some((stamp, kind, n.parse().ok()?)),
            None => None,
        }
    })
}

fn kind_label(kind: BackupKind) -> &'static str {
    KINDS
        .iter()
        .find(|(k, _)| *k == kind)
        .map_or("", |(_, label)| label)
}

/// `20261124T142200Z` from an ISO 8601 time; safe in file names on every OS.
fn stamp_of(iso: &str) -> String {
    let digits: String = iso
        .chars()
        .take(19)
        .filter(char::is_ascii_alphanumeric)
        .collect();
    format!("{digits}Z")
}

fn iso_of(stamp: &str) -> String {
    format!(
        "{}-{}-{}T{}:{}:{}Z",
        &stamp[..4],
        &stamp[4..6],
        &stamp[6..8],
        &stamp[9..11],
        &stamp[11..13],
        &stamp[13..15]
    )
}

/// The stamp of the current time.
fn now_stamp() -> Result<String, AppError> {
    Ok(stamp_of(&db::now(&Connection::open_in_memory()?)?))
}

fn dir_of(root: &Path) -> PathBuf {
    root.join(BACKUPS_DIR)
}

/// A listed backup with the parts of its name used for ordering.
struct Found {
    stamp: String,
    position: u32,
    backup: Backup,
}

/// The backups in `root`, newest first. Other files in the folder are ignored.
fn found(root: &Path) -> Result<Vec<Found>, AppError> {
    let entries = match fs::read_dir(dir_of(root)) {
        Ok(entries) => entries,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e.into()),
    };
    let mut all = Vec::new();
    for entry in entries {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let Some((stamp, kind, position)) = parse(&name) else {
            continue;
        };
        let meta = entry.metadata()?;
        if meta.is_file() {
            all.push(Found {
                stamp: stamp.to_owned(),
                position,
                backup: Backup {
                    created_at: iso_of(stamp),
                    kind,
                    size_bytes: u32::try_from(meta.len()).unwrap_or(u32::MAX),
                    file: name,
                },
            });
        }
    }
    all.sort_by(|a, b| (&b.stamp, b.position).cmp(&(&a.stamp, a.position)));
    Ok(all)
}

/// The backups in `root`, newest first.
pub fn list(root: &Path) -> Result<Vec<Backup>, AppError> {
    Ok(found(root)?.into_iter().map(|f| f.backup).collect())
}

/// Whether the folder holds a campaign, or what is left of one that can be restored.
pub fn is_campaign_folder(root: &Path) -> bool {
    root.join(DB_FILE).is_file()
        || list(root).is_ok_and(|all| !all.is_empty())
        || root.join(swap::OLD_DIR).is_dir()
}

/// Opens an existing database to read or copy it. Not read-only: a read-only connection cannot
/// roll back the hot journal a forced quit left, and would call a good campaign damaged.
fn open_raw(db_path: &Path) -> Result<Connection, AppError> {
    let conn = Connection::open_with_flags(db_path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
    conn.busy_timeout(BUSY_WAIT)?;
    Ok(conn)
}

/// The number of campaign rows. A file with no `campaign` table (empty, truncated) is damaged;
/// corruption maps to the same, while a locked or unreadable file keeps its own error.
fn campaign_rows(conn: &Connection) -> Result<i64, AppError> {
    let tables: i64 = conn.query_row(
        "SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name = 'campaign'",
        [],
        |r| r.get(0),
    )?;
    if tables == 0 {
        return Err(AppError::DamagedCampaign);
    }
    Ok(conn.query_row("SELECT count(*) FROM campaign", [], |r| r.get(0))?)
}

/// Checks the database file opens and holds a campaign row: damaged when it cannot be read,
/// not a campaign when it is sound but empty, any other error as it is (locked, permission).
pub fn check_campaign(db_path: &Path) -> Result<(), AppError> {
    match campaign_rows(&open_raw(db_path)?)? {
        0 => Err(AppError::NotACampaign),
        _ => Ok(()),
    }
}

/// Path of a backup, which must be one the listing contains: a name can never leave the folder.
fn find(root: &Path, file: &str) -> Result<PathBuf, AppError> {
    if list(root)?.iter().any(|b| b.file == file) {
        Ok(dir_of(root).join(file))
    } else {
        Err(AppError::NotFound(file.into()))
    }
}

/// The fog masks of the campaign; a missing folder just means there are none.
fn fog_files(root: &Path) -> Result<Vec<PathBuf>, AppError> {
    let entries = match fs::read_dir(root.join(FOG_DIR)) {
        Ok(entries) => entries,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e.into()),
    };
    let mut files = Vec::new();
    for entry in entries {
        let path = entry?.path();
        if path.extension().is_some_and(|e| e == "png") {
            files.push(path);
        }
    }
    Ok(files)
}

/// Writes a backup of `conn` and the fog files, then drops the oldest ones beyond `KEEP`, but
/// never the new one or `protect`. `conn` may be a database that is not migrated yet, but it
/// must hold a campaign: a backup of an empty file would push a good one out.
pub fn create(
    root: &Path,
    conn: &Connection,
    kind: BackupKind,
    protect: Option<&str>,
) -> Result<Backup, AppError> {
    if campaign_rows(conn)? == 0 {
        return Err(AppError::DamagedCampaign);
    }
    let dir = dir_of(root);
    fs::create_dir_all(&dir)?;
    let stamp = stamp_of(&db::now(conn)?);
    let mut position = found(root)?
        .iter()
        .filter(|f| f.stamp == stamp)
        .map(|f| f.position)
        .max()
        .map_or(1, |last| last + 1);
    let name = |position: u32| match position {
        1 => format!("{stamp}-{}.zip", kind_label(kind)),
        n => format!("{stamp}-{}-{n}.zip", kind_label(kind)),
    };
    while dir.join(name(position)).exists() {
        position += 1;
    }
    let name = name(position);
    let snapshot = dir.join(format!("{stamp}.snapshot.tmp"));
    let _ = fs::remove_file(&snapshot);
    let written = db::snapshot(conn, &snapshot).and_then(|()| {
        let mut entries = vec![Entry::File(DB_FILE.into(), snapshot.clone())];
        for path in fog_files(root)? {
            let file = path.file_name().unwrap_or_default().to_string_lossy();
            entries.push(Entry::File(format!("{FOG_DIR}/{file}"), path));
        }
        archive::write(&dir.join(&name), &entries)
    });
    let _ = fs::remove_file(&snapshot);
    written?;
    rotate(root, &[Some(name.as_str()), protect])?;
    list(root)?
        .into_iter()
        .find(|b| b.file == name)
        .ok_or(AppError::NotFound(name))
}

/// Removes the oldest backups beyond `KEEP`, never one of `protect`.
pub fn rotate(root: &Path, protect: &[Option<&str>]) -> Result<(), AppError> {
    let all = list(root)?;
    let mut excess = all.len().saturating_sub(KEEP);
    for backup in all.iter().rev() {
        if excess == 0 {
            break;
        }
        if !protect.contains(&Some(backup.file.as_str())) {
            fs::remove_file(dir_of(root).join(&backup.file))?;
            excess -= 1;
        }
    }
    Ok(())
}

/// Makes an automatic backup when the database or a fog file is newer than the newest backup,
/// going by the time in its name. A backup stamped in the future is ignored, so a wrong clock
/// cannot switch backups off; the worst case is one backup too many. It runs on the raw
/// database, before migrations, so a bad migration can be undone.
pub fn auto(root: &Path) -> Result<Option<Backup>, AppError> {
    let db_path = root.join(DB_FILE);
    let now = now_stamp()?;
    let newest = found(root)?.into_iter().find(|f| f.stamp <= now);
    let changed = match newest.and_then(|f| stamp_secs(&f.stamp)) {
        None => true,
        Some(backed_up) => {
            let mut files = fog_files(root)?;
            files.push(db_path.clone());
            files.iter().any(|path| {
                fs::metadata(path)
                    .and_then(|m| m.modified())
                    .ok()
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .is_some_and(|t| t.as_secs() >= backed_up)
            })
        }
    };
    if !changed {
        return Ok(None);
    }
    let conn = open_raw(&db_path)?;
    create(root, &conn, BackupKind::Automatic, None).map(Some)
}

/// Removes what an interrupted backup or restore left behind: only names this module makes.
fn clean_temp(root: &Path) {
    let _ = fs::remove_dir_all(root.join(STAGING_DIR));
    let Ok(entries) = fs::read_dir(dir_of(root)) else {
        return;
    };
    for entry in entries.filter_map(Result::ok) {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.ends_with(".snapshot.tmp") || name.ends_with(".zip.part") {
            let _ = fs::remove_file(entry.path());
        }
    }
}

/// A backup extracted into a temporary folder and checked; the folder goes away on drop.
pub struct Staged {
    dir: PathBuf,
}

impl Drop for Staged {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.dir);
    }
}

/// Extracts a backup and checks it can be restored: only a database and fog masks, a database
/// that opens, passes the integrity check, holds a campaign and is not from a newer app.
pub fn stage(root: &Path, file: &str) -> Result<Staged, AppError> {
    let zip = find(root, file)?;
    let staged = Staged {
        dir: root.join(STAGING_DIR),
    };
    let _ = fs::remove_dir_all(&staged.dir);
    let mut archive = Archive::open(&zip, CAMPAIGN_LIMITS)?;
    let fog = format!("{FOG_DIR}/");
    let names = archive.entries();
    let only_ours = names.iter().all(|n| n == DB_FILE || n.starts_with(&fog));
    if !only_ours || !names.iter().any(|n| n == DB_FILE) {
        return Err(AppError::InvalidArchive("not a Taleward backup".into()));
    }
    archive.extract_all(&staged.dir)?;
    verify(&staged.dir.join(DB_FILE))
        .map_err(|why| AppError::InvalidArchive(format!("the backup cannot be used: {why}")))?;
    // On disk before the swap starts, so a crash cannot leave a restored database that is not.
    fsync(&staged.dir.join(DB_FILE))?;
    for path in fog_files(&staged.dir)? {
        fsync(&path)?;
    }
    Ok(staged)
}

fn fsync(path: &Path) -> Result<(), AppError> {
    Ok(fs::File::open(path)?.sync_all()?)
}

fn verify(db_path: &Path) -> Result<(), String> {
    let conn = Connection::open_with_flags(db_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| e.to_string())?;
    let sound: String = conn
        .query_row("PRAGMA integrity_check", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    if sound != "ok" {
        return Err("its database is damaged".into());
    }
    let campaigns: i64 = conn
        .query_row("SELECT count(*) FROM campaign", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    if campaigns == 0 {
        return Err("it holds no campaign".into());
    }
    match db::MIGRATIONS.current_version(&conn) {
        Ok(SchemaVersion::Outside(_)) => Err("it comes from a newer version of Taleward".into()),
        Ok(_) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// What the campaign folder held before a restore.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Current {
    /// A readable database, now saved as a before-restore backup.
    Saved,
    /// A database that cannot be read, or no database at all.
    Unreadable,
}

/// Saves the current state as a backup. `protect` is the backup about to be restored.
pub fn save_current(root: &Path, protect: &str) -> Result<Current, AppError> {
    let db_path = root.join(DB_FILE);
    if !db_path.is_file() {
        return Ok(Current::Unreadable);
    }
    let saved = open_raw(&db_path)
        .and_then(|conn| create(root, &conn, BackupKind::BeforeRestore, Some(protect)));
    match saved {
        Ok(_) => Ok(Current::Saved),
        Err(AppError::DamagedCampaign) => Ok(Current::Unreadable),
        Err(e) => Err(e),
    }
}

/// Name of the folder that keeps the files a restore replaced when no backup holds them.
pub fn keep_name(root: &Path) -> Result<String, AppError> {
    let base = format!("{}{}", swap::KEEP_PREFIX, now_stamp()?);
    let mut name = base.clone();
    let mut n = 1;
    while root.join(&name).exists() {
        n += 1;
        name = format!("{base}-{n}");
    }
    Ok(name)
}
