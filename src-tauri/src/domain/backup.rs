use serde::{Deserialize, Serialize};
use specta::Type;

/// Why a backup was made.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum BackupKind {
    Automatic,
    Manual,
    BeforeRestore,
}

/// A database snapshot in the campaign's `backups/` folder.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Backup {
    /// File name inside `backups/`.
    pub file: String,
    pub created_at: String,
    pub kind: BackupKind,
    pub size_bytes: u32,
}
