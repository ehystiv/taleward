use super::EntityType;
use serde::{Deserialize, Serialize};
use specta::Type;

/// An entity that links to another one ("Referenced by").
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Backlink {
    pub id: String,
    #[serde(rename = "type")]
    pub entity_type: EntityType,
    pub name: String,
    pub image_asset_id: Option<String>,
    /// The `links.kind` of the incoming link, e.g. `mention` or `has_item`.
    pub kind: String,
}

/// A global search result; `snippet` wraps matches in U+E000 / U+E001 (private-use markers).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub id: String,
    #[serde(rename = "type")]
    pub entity_type: EntityType,
    pub name: String,
    pub image_asset_id: Option<String>,
    pub snippet: String,
}
