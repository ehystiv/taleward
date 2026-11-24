use serde::Serialize;
use specta::Type;

/// Error returned by every command; the frontend maps `kind` to a translated message.
#[derive(Debug, thiserror::Error, Serialize, Type, PartialEq, Eq)]
#[serde(tag = "kind", content = "detail")]
pub enum AppError {
    #[error("invalid campaign name")]
    InvalidName,
    #[error("the target folder is not empty")]
    FolderNotEmpty,
    #[error("the folder is not a campaign")]
    NotACampaign,
    #[error("unknown game system")]
    UnknownSystem,
    #[error("invalid game system: {0}")]
    InvalidSystem(String),
    #[error("built-in game systems are read-only")]
    ReadOnlySystem,
    #[error("no campaign is open")]
    NoCampaignOpen,
    #[error("not found: {0}")]
    NotFound(String),
    #[error("the folder still contains subfolders or entities")]
    FolderInUse,
    #[error("the entity is not in the Trash")]
    NotInTrash,
    #[error("invalid input: {0}")]
    InvalidInput(String),
    #[error("the campaign database is damaged")]
    DamagedCampaign,
    #[error("invalid archive: {0}")]
    InvalidArchive(String),
    #[error("invalid content pack: {0}")]
    InvalidPack(String),
    #[error("I/O error: {0}")]
    Io(String),
    #[error("database error: {0}")]
    Database(String),
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        Self::Io(e.to_string())
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(e: rusqlite::Error) -> Self {
        use rusqlite::ErrorCode::{DatabaseCorrupt, NotADatabase};
        match e.sqlite_error_code() {
            Some(DatabaseCorrupt | NotADatabase) => Self::DamagedCampaign,
            _ => Self::Database(e.to_string()),
        }
    }
}

impl From<rusqlite_migration::Error> for AppError {
    fn from(e: rusqlite_migration::Error) -> Self {
        match e {
            rusqlite_migration::Error::RusqliteError { err, .. } => err.into(),
            other => Self::Database(other.to_string()),
        }
    }
}

impl From<serde_json::Error> for AppError {
    fn from(e: serde_json::Error) -> Self {
        Self::Database(e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;
    use serde_json::json;

    #[rstest]
    #[case(AppError::InvalidName, json!({ "kind": "InvalidName" }))]
    #[case(AppError::Io("boom".into()), json!({ "kind": "Io", "detail": "boom" }))]
    fn serializes_as_kind_and_detail(#[case] error: AppError, #[case] expected: serde_json::Value) {
        assert_eq!(serde_json::to_value(error).unwrap(), expected);
    }

    #[test]
    fn converts_foreign_errors_into_matching_variants() {
        let io = std::io::Error::other("disk");
        assert_eq!(AppError::from(io), AppError::Io("disk".into()));
        let db = AppError::from(rusqlite::Error::QueryReturnedNoRows);
        assert!(matches!(db, AppError::Database(_)));
        let json = serde_json::from_str::<u8>("x").unwrap_err();
        assert!(matches!(AppError::from(json), AppError::Database(_)));
        let mig = AppError::from(rusqlite_migration::Error::MigrationDefinition(
            rusqlite_migration::MigrationDefinitionError::NoMigrationsDefined,
        ));
        assert!(matches!(mig, AppError::Database(_)));
    }

    #[rstest]
    #[case(rusqlite::ffi::SQLITE_NOTADB)]
    #[case(rusqlite::ffi::SQLITE_CORRUPT)]
    fn maps_corruption_to_damaged_campaign(#[case] code: i32) {
        let e = rusqlite::Error::SqliteFailure(rusqlite::ffi::Error::new(code), None);
        assert_eq!(AppError::from(e), AppError::DamagedCampaign);
    }
}
