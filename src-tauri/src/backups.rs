//! Backup files of a campaign: naming, listing, rotation, snapshots and the restore swap.
//! A backup is `backups/<UTC stamp>-<kind>.zip` holding the database and the fog masks; images
//! are left out because the app never deletes or changes them.

use crate::archive::{self, Archive, Entry, CAMPAIGN_LIMITS};
use crate::commands::campaign::DB_FILE;
use crate::db;
use crate::domain::backup::{Backup, BackupKind};
use crate::error::AppError;
use rusqlite::{Connection, OpenFlags};
use rusqlite_migration::SchemaVersion;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

pub const BACKUPS_DIR: &str = "backups";
/// Backups kept, all kinds together.
pub const KEEP: usize = 10;
const FOG_DIR: &str = "assets/fog";
const STAGING_DIR: &str = ".restore-staging";
const OLD_DIR: &str = ".restore-old";
/// SQLite side files; a leftover one would be applied to the restored database.
const SIDE_FILES: [&str; 3] = ["-journal", "-wal", "-shm"];
const KINDS: [(BackupKind, &str); 3] = [
    (BackupKind::Automatic, "automatic"),
    (BackupKind::Manual, "manual"),
    (BackupKind::BeforeRestore, "before-restore"),
];

/// Name parts: the stamp, the kind and the position among backups of the same second.
fn parse(name: &str) -> Option<(&str, BackupKind, u32)> {
    let (stamp, rest) = name.strip_suffix(".zip")?.split_once('-')?;
    let digits = |s: Option<&str>| s.is_some_and(|s| s.bytes().all(|b| b.is_ascii_digit()));
    let valid = stamp.len() == 16
        && digits(stamp.get(..8))
        && stamp.as_bytes()[8] == b'T'
        && digits(stamp.get(9..15))
        && stamp.ends_with('Z');
    if !valid {
        return None;
    }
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

fn dir_of(root: &Path) -> PathBuf {
    root.join(BACKUPS_DIR)
}

/// The backups in `root`, newest first. Other files in the folder are ignored.
pub fn list(root: &Path) -> Result<Vec<Backup>, AppError> {
    let entries = match fs::read_dir(dir_of(root)) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e.into()),
    };
    let mut found = Vec::new();
    for entry in entries {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let Some((stamp, kind, n)) = parse(&name) else {
            continue;
        };
        let meta = entry.metadata()?;
        if !meta.is_file() {
            continue;
        }
        let backup = Backup {
            created_at: iso_of(stamp),
            kind,
            size_bytes: u32::try_from(meta.len()).unwrap_or(u32::MAX),
            file: name.clone(),
        };
        found.push(((stamp.to_owned(), n), backup));
    }
    found.sort_by(|a, b| b.0.cmp(&a.0));
    Ok(found.into_iter().map(|(_, b)| b).collect())
}

/// Path of a backup, which must be one the listing contains: a name can never leave the folder.
fn find(root: &Path, file: &str) -> Result<PathBuf, AppError> {
    if list(root)?.iter().any(|b| b.file == file) {
        Ok(dir_of(root).join(file))
    } else {
        Err(AppError::NotFound(file.into()))
    }
}

fn fog_files(root: &Path) -> Vec<PathBuf> {
    let Ok(entries) = fs::read_dir(root.join(FOG_DIR)) else {
        return Vec::new();
    };
    entries
        .filter_map(Result::ok)
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|e| e == "png"))
        .collect()
}

/// Writes a backup of `conn` and the fog files, then drops the oldest ones beyond `KEEP`,
/// except `protect`. `conn` may be a database that is not migrated yet.
pub fn create(
    root: &Path,
    conn: &Connection,
    kind: BackupKind,
    protect: Option<&str>,
) -> Result<Backup, AppError> {
    let dir = dir_of(root);
    fs::create_dir_all(&dir)?;
    let stamp = stamp_of(&db::now(conn)?);
    let same_second = list(root)?
        .iter()
        .filter(|b| b.file.starts_with(&stamp))
        .count();
    let label = kind_label(kind);
    let name = match same_second {
        0 => format!("{stamp}-{label}.zip"),
        n => format!("{stamp}-{label}-{}.zip", n + 1),
    };
    let snapshot = dir.join(format!("{stamp}.snapshot.tmp"));
    let _ = fs::remove_file(&snapshot);
    let written = db::snapshot(conn, &snapshot).and_then(|()| {
        let mut entries = vec![Entry::File(DB_FILE.into(), snapshot.clone())];
        for path in fog_files(root) {
            let file = path.file_name().unwrap_or_default().to_string_lossy();
            entries.push(Entry::File(format!("{FOG_DIR}/{file}"), path));
        }
        archive::write(&dir.join(&name), &entries)
    });
    let _ = fs::remove_file(&snapshot);
    written?;
    rotate(root, protect)?;
    list(root)?
        .into_iter()
        .find(|b| b.file == name)
        .ok_or(AppError::NotFound(name))
}

/// Removes the oldest backups beyond `KEEP`, never `protect`.
pub fn rotate(root: &Path, protect: Option<&str>) -> Result<(), AppError> {
    let all = list(root)?;
    let mut excess = all.len().saturating_sub(KEEP);
    for backup in all.iter().rev() {
        if excess == 0 {
            break;
        }
        if Some(backup.file.as_str()) != protect {
            fs::remove_file(dir_of(root).join(&backup.file))?;
            excess -= 1;
        }
    }
    Ok(())
}

fn modified(path: &Path) -> Option<SystemTime> {
    fs::metadata(path).and_then(|m| m.modified()).ok()
}

/// Makes an automatic backup when the database or a fog file is newer than the newest backup.
/// It runs on the raw database, before migrations, so a bad migration can be undone.
pub fn auto(root: &Path) -> Result<Option<Backup>, AppError> {
    let db_path = root.join(DB_FILE);
    let newest = list(root)?
        .first()
        .and_then(|b| modified(&dir_of(root).join(&b.file)));
    let changed = newest.is_none_or(|backed_up| {
        std::iter::once(db_path.clone())
            .chain(fog_files(root))
            .any(|p| modified(&p).is_some_and(|t| t > backed_up))
    });
    if !changed {
        return Ok(None);
    }
    let conn = Connection::open(&db_path)?;
    create(root, &conn, BackupKind::Automatic, None).map(Some)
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
    Ok(staged)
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
    /// A database that cannot be read; it is kept aside after the restore.
    Damaged,
    /// No database at all.
    Missing,
}

/// Saves the current state as a backup. `protect` is the backup about to be restored.
pub fn save_current(root: &Path, protect: &str) -> Result<Current, AppError> {
    let db_path = root.join(DB_FILE);
    if !db_path.is_file() {
        return Ok(Current::Missing);
    }
    let saved = Connection::open(&db_path)
        .map_err(AppError::from)
        .and_then(|conn| create(root, &conn, BackupKind::BeforeRestore, Some(protect)));
    match saved {
        Ok(_) => Ok(Current::Saved),
        Err(AppError::DamagedCampaign) => Ok(Current::Damaged),
        Err(e) => Err(e),
    }
}

/// File name for a damaged database that was replaced.
pub fn damaged_name() -> Result<String, AppError> {
    let stamp = stamp_of(&db::now(&Connection::open_in_memory()?)?);
    Ok(format!("campaign.damaged-{stamp}.sqlite"))
}

/// The files of a restore in motion: the old ones are moved aside, the new ones moved in, and
/// every move can be undone until `commit`.
pub struct Swap {
    root: PathBuf,
    old: PathBuf,
    moves: Vec<(PathBuf, PathBuf)>,
}

impl Swap {
    /// Moves the current database, its side files and fog away and the staged ones in. The
    /// database must not be open: Windows cannot rename an open file.
    pub fn start(root: &Path, staged: &Staged) -> Result<Self, AppError> {
        let mut swap = Self {
            root: root.into(),
            old: root.join(OLD_DIR),
            moves: Vec::new(),
        };
        match swap.run(staged) {
            Ok(()) => Ok(swap),
            Err(e) => {
                swap.rollback();
                Err(e)
            }
        }
    }

    fn run(&mut self, staged: &Staged) -> Result<(), AppError> {
        let _ = fs::remove_dir_all(&self.old);
        fs::create_dir_all(&self.old)?;
        let db_files = std::iter::once(DB_FILE.to_owned())
            .chain(SIDE_FILES.iter().map(|s| format!("{DB_FILE}{s}")));
        for name in db_files {
            let path = self.root.join(&name);
            if path.exists() {
                self.mv(path, self.old.join(name))?;
            }
        }
        let fog = self.root.join(FOG_DIR);
        if fog.is_dir() {
            self.mv(fog, self.old.join("fog"))?;
        }
        self.mv(staged.dir.join(DB_FILE), self.root.join(DB_FILE))?;
        let staged_fog = staged.dir.join(FOG_DIR);
        if staged_fog.is_dir() {
            fs::create_dir_all(self.root.join("assets"))?;
            self.mv(staged_fog, self.root.join(FOG_DIR))?;
        }
        Ok(())
    }

    fn mv(&mut self, from: PathBuf, to: PathBuf) -> Result<(), AppError> {
        fs::rename(&from, &to)?;
        self.moves.push((from, to));
        Ok(())
    }

    /// Puts every file back where it was.
    pub fn rollback(mut self) {
        for (from, to) in self.moves.drain(..).rev() {
            let _ = fs::rename(to, from);
        }
        let _ = fs::remove_dir(&self.old);
    }

    /// Makes the restore final: the old database is kept as `damaged` when given, else deleted.
    pub fn commit(self, damaged: Option<&str>) {
        if let Some(name) = damaged {
            if fs::rename(self.old.join(DB_FILE), self.root.join(name)).is_err() {
                return;
            }
        }
        let _ = fs::remove_dir_all(&self.old);
    }
}
