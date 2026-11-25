//! Small file helpers shared by the modules that write to the campaign folder.

use crate::error::AppError;
use std::fs::OpenOptions;
use std::path::Path;

/// Flushes a written file to disk. Opened for writing: Windows refuses to flush a read-only handle.
pub fn sync(path: &Path) -> Result<(), AppError> {
    Ok(OpenOptions::new().write(true).open(path)?.sync_all()?)
}
