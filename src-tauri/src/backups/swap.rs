//! The file moves of a restore, ordered so that the app being killed at any point leaves
//! something `recover` can finish or undo, whichever way the files are found.
//!
//! The old files go to `.restore-old/` and a `state` file there says how far the swap got:
//! - `out`: old files are being moved out; the new ones are not in yet.
//! - `in`: every old file is out; the new ones are being moved in, the database last.
//! - `committed`: the new database opened and migrated; only cleaning up is left.
//!
//! A leftover folder is never deleted before it has been through `recover`.

use super::{clean_temp, Staged, FOG_DIR};
use crate::commands::campaign::DB_FILE;
use crate::error::AppError;
use crate::files;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

pub(super) const OLD_DIR: &str = ".restore-old";
const TRASH_DIR: &str = ".restore-trash";
const STATE_FILE: &str = "state";
/// Start of the names of the folders that keep what no backup could save.
pub(super) const KEEP_PREFIX: &str = "campaign.damaged-";
/// SQLite side files; a leftover one would be applied to the restored database.
const SIDE_FILES: [&str; 3] = ["-journal", "-wal", "-shm"];
const ROLLBACK_TRIES: u32 = 3;
const ROLLBACK_PAUSE: Duration = Duration::from_millis(150);

#[derive(Clone, Copy, PartialEq, Eq)]
enum Phase {
    Out,
    In,
    Committed,
}

impl Phase {
    fn word(self) -> &'static str {
        match self {
            Self::Out => "out",
            Self::In => "in",
            Self::Committed => "committed",
        }
    }
}

/// How far the swap got, and the folder that keeps the old files afterwards, if any.
struct State {
    phase: Phase,
    keep: Option<String>,
}

fn is_keep_name(name: &str) -> bool {
    name.strip_prefix(KEEP_PREFIX)
        .is_some_and(|rest| rest.chars().all(|c| c.is_ascii_alphanumeric() || c == '-'))
}

fn read_state(old: &Path) -> Option<State> {
    let text = fs::read_to_string(old.join(STATE_FILE)).ok()?;
    let (word, keep) = text.split_once('\n')?;
    let phase = [Phase::Out, Phase::In, Phase::Committed]
        .into_iter()
        .find(|p| p.word() == word)?;
    Some(State {
        phase,
        // A campaign folder may come from someone else: only a name this module makes is used.
        keep: is_keep_name(keep).then(|| keep.to_owned()),
    })
}

/// Written through a temporary file, so the state is never half written.
fn write_state(old: &Path, phase: Phase, keep: Option<&str>) -> Result<(), AppError> {
    let tmp = old.join(format!("{STATE_FILE}.tmp"));
    fs::write(&tmp, format!("{}\n{}", phase.word(), keep.unwrap_or("")))?;
    files::sync(&tmp)?;
    fs::rename(&tmp, old.join(STATE_FILE))?;
    Ok(())
}

/// What a campaign folder holds that a restore replaces: name inside `.restore-old/` and the
/// place in the folder. The database comes last, so it is the last to leave and the last to enter.
fn replaced(root: &Path) -> Vec<(String, PathBuf)> {
    let mut all = vec![("fog".to_owned(), root.join(FOG_DIR))];
    for suffix in SIDE_FILES {
        let name = format!("{DB_FILE}{suffix}");
        all.push((name.clone(), root.join(name)));
    }
    all.push((DB_FILE.to_owned(), root.join(DB_FILE)));
    all
}

fn remove_any(path: &Path) -> Result<(), AppError> {
    if path.is_dir() {
        fs::remove_dir_all(path)?;
    } else if path.exists() {
        fs::remove_file(path)?;
    }
    Ok(())
}

/// Whether a folder has nothing in it (or is not a folder).
fn is_empty_dir(path: &Path) -> bool {
    path.is_dir() && fs::read_dir(path).is_ok_and(|mut it| it.next().is_none())
}

/// Moves what sits where an old file must go into a `campaign.damaged-*` folder: the old file
/// wins, and what was created meanwhile is kept, not deleted. An empty folder is just removed.
fn clear_target(
    root: &Path,
    target: &Path,
    name: &str,
    aside: &mut Option<PathBuf>,
) -> Result<(), AppError> {
    if is_empty_dir(target) {
        return Ok(fs::remove_dir(target)?);
    }
    let dir = match aside {
        Some(dir) => dir.clone(),
        None => {
            let dir = root.join(super::keep_name(root)?);
            fs::create_dir(&dir)?;
            *aside = Some(dir.clone());
            dir
        }
    };
    Ok(fs::rename(target, dir.join(name))?)
}

/// Puts the old files back where they were. The state file goes only after every file is back:
/// a failure leaves it, so a later `recover` can finish.
fn put_back(root: &Path, old: &Path) -> Result<(), AppError> {
    let mut aside = None;
    for (name, target) in replaced(root) {
        let kept = old.join(&name);
        if !kept.exists() {
            continue;
        }
        if target.exists() {
            clear_target(root, &target, &name, &mut aside)?;
        }
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::rename(&kept, &target)?;
    }
    // Renamed first: a kill while deleting leaves a folder `recover` knows to delete.
    let trash = root.join(TRASH_DIR);
    fs::rename(old, &trash)?;
    Ok(fs::remove_dir_all(trash)?)
}

/// Ends a committed swap: the old files are deleted, or moved to the `keep` folder.
fn finish(root: &Path, old: &Path, keep: Option<&str>) -> Result<(), AppError> {
    if !old.exists() {
        return Ok(());
    }
    let has_files = fs::read_dir(old)?
        .filter_map(Result::ok)
        .any(|e| e.file_name() != STATE_FILE);
    match keep {
        Some(name) if has_files => {
            let kept = root.join(name);
            fs::rename(old, &kept)?;
            let _ = fs::remove_file(kept.join(STATE_FILE));
        }
        _ => {
            // Renamed first: a kill while deleting leaves a folder `recover` knows to delete.
            let trash = root.join(TRASH_DIR);
            fs::rename(old, &trash)?;
            fs::remove_dir_all(trash)?;
        }
    }
    Ok(())
}

/// Finishes or undoes a restore the app was killed in the middle of, and cleans up temporary
/// files. Safe to run again at any point, including after being killed itself.
pub fn recover(root: &Path) -> Result<(), AppError> {
    clean_temp(root);
    let trash = root.join(TRASH_DIR);
    if trash.exists() {
        fs::remove_dir_all(trash)?;
    }
    let old = root.join(OLD_DIR);
    if !old.exists() {
        return Ok(());
    }
    let Some(state) = read_state(&old) else {
        // Killed before the state was written, so nothing was moved. A folder holding more than
        // the temporary state file is left alone.
        let _ = fs::remove_file(old.join(format!("{STATE_FILE}.tmp")));
        let _ = fs::remove_dir(&old);
        return Ok(());
    };
    match state.phase {
        Phase::Committed => finish(root, &old, state.keep.as_deref()),
        Phase::In => {
            // Everything old is in `.restore-old`, so what is in the folder now is new. The state
            // goes back to `out` before any old file moves, or a second run would delete it.
            for (_, target) in replaced(root) {
                remove_any(&target)?;
            }
            write_state(&old, Phase::Out, state.keep.as_deref())?;
            put_back(root, &old)
        }
        Phase::Out => put_back(root, &old),
    }
}

/// A restore in motion: the old files are moved aside and the new ones moved in.
pub struct Swap {
    root: PathBuf,
    old: PathBuf,
    keep: Option<String>,
}

impl Swap {
    /// Moves the current database, its side files and fog away and the staged ones in. The
    /// database must not be open: Windows cannot rename an open file. The old files are kept in
    /// the folder `keep` when given; no backup holds them.
    pub fn start(root: &Path, staged: &Staged, keep: Option<String>) -> Result<Self, AppError> {
        let old = root.join(OLD_DIR);
        if old.exists() {
            return Err(AppError::Io("an earlier restore is not finished".into()));
        }
        let swap = Self {
            root: root.into(),
            old,
            keep,
        };
        match swap.run(staged) {
            Ok(()) => Ok(swap),
            Err(e) => swap.rollback().and(Err(e)),
        }
    }

    fn run(&self, staged: &Staged) -> Result<(), AppError> {
        fs::create_dir(&self.old)?;
        write_state(&self.old, Phase::Out, self.keep.as_deref())?;
        for (name, target) in replaced(&self.root) {
            if target.exists() {
                fs::rename(&target, self.old.join(name))?;
            }
        }
        write_state(&self.old, Phase::In, self.keep.as_deref())?;
        let staged_fog = staged.dir.join(FOG_DIR);
        if staged_fog.is_dir() {
            fs::create_dir_all(self.root.join("assets"))?;
            fs::rename(staged_fog, self.root.join(FOG_DIR))?;
        }
        fs::rename(staged.dir.join(DB_FILE), self.root.join(DB_FILE))?;
        Ok(())
    }

    /// Undoes the swap, trying again for a moment: an antivirus may hold a file.
    pub fn rollback(self) -> Result<(), AppError> {
        let mut result = recover(&self.root);
        for _ in 1..ROLLBACK_TRIES {
            if result.is_ok() {
                break;
            }
            std::thread::sleep(ROLLBACK_PAUSE);
            result = recover(&self.root);
        }
        result
    }

    /// The point of no return: from here a kill finishes the restore instead of undoing it.
    pub fn mark_committed(&self) -> Result<(), AppError> {
        write_state(&self.old, Phase::Committed, self.keep.as_deref())
    }

    /// Deletes or keeps the old files. A failure is left for `recover`.
    pub fn finish(self) {
        let _ = finish(&self.root, &self.old, self.keep.as_deref());
    }
}
