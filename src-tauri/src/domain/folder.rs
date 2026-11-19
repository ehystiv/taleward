use serde::{Deserialize, Serialize};
use specta::Type;

/// A folder of an entity section (or of maps), nestable through `parent_id`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Folder {
    pub id: String,
    /// An entity type name, or `map`.
    pub scope: String,
    pub name: String,
    pub parent_id: Option<String>,
    pub sort: f64,
}
