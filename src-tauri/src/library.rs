//! The app-wide game system library: one `<id>.taleward-system.json` per system.
use crate::domain::system::{BrokenSystem, GameSystem, FORMAT_VERSION};
use crate::error::AppError;
use crate::files;
use std::fs;
use std::path::{Path, PathBuf};

const SUFFIX: &str = ".taleward-system.json";

/// Reads and validates a system file; older versions are upgraded in memory.
pub fn read_file(path: &Path) -> Result<GameSystem, AppError> {
    let system: GameSystem = serde_json::from_str(&fs::read_to_string(path)?)
        .map_err(|e| AppError::InvalidSystem(e.to_string()))?;
    system.validate()?;
    Ok(GameSystem {
        format_version: FORMAT_VERSION,
        ..system
    })
}

/// Writes a system as pretty JSON in the current format version, replacing the file if it exists.
/// It goes through a synced temp file and a rename, so a crash cannot leave a half-written file.
pub fn write_file(path: &Path, system: &GameSystem) -> Result<(), AppError> {
    let current = GameSystem {
        format_version: FORMAT_VERSION,
        ..system.clone()
    };
    let mut temp = path.as_os_str().to_owned();
    temp.push(".tmp");
    let temp = PathBuf::from(temp);
    fs::write(&temp, serde_json::to_string_pretty(&current)? + "\n")?;
    files::sync(&temp)?;
    Ok(fs::rename(temp, path)?)
}

/// Path of a library system; the id is checked so it cannot escape the folder.
fn path_of(dir: &Path, id: &str) -> Result<PathBuf, AppError> {
    let safe = !id.is_empty()
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "-_".contains(c));
    if !safe {
        return Err(AppError::UnknownSystem);
    }
    Ok(dir.join(format!("{id}{SUFFIX}")))
}

/// Whether the library holds a system with this id.
pub fn contains(dir: &Path, id: &str) -> Result<bool, AppError> {
    Ok(path_of(dir, id)?.is_file())
}

/// Returns a library system.
pub fn get(dir: &Path, id: &str) -> Result<GameSystem, AppError> {
    let path = path_of(dir, id)?;
    if !path.is_file() {
        return Err(AppError::UnknownSystem);
    }
    read_file(&path)
}

/// Saves a system to the library, creating the folder if needed.
pub fn save(dir: &Path, system: &GameSystem) -> Result<(), AppError> {
    let path = path_of(dir, &system.id)?;
    fs::create_dir_all(dir)?;
    write_file(&path, system)
}

/// Removes a system from the library.
pub fn remove(dir: &Path, id: &str) -> Result<(), AppError> {
    let path = path_of(dir, id)?;
    if !path.is_file() {
        return Err(AppError::UnknownSystem);
    }
    Ok(fs::remove_file(path)?)
}

/// Lists the library sorted by name; unreadable or invalid files are reported, not fatal.
pub fn list(dir: &Path) -> (Vec<GameSystem>, Vec<BrokenSystem>) {
    let mut systems = vec![];
    let mut broken = vec![];
    let mut files: Vec<_> = fs::read_dir(dir)
        .map(|entries| entries.flatten().map(|e| e.path()).collect())
        .unwrap_or_default();
    files.sort();
    for path in files {
        let file = path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_string();
        if !file.ends_with(SUFFIX) {
            continue;
        }
        match read_file(&path) {
            Ok(system) => systems.push(system),
            Err(e) => broken.push(BrokenSystem {
                file,
                reason: e.to_string(),
            }),
        }
    }
    systems.sort_by_key(|s| s.name.to_lowercase());
    (systems, broken)
}
