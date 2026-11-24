use crate::domain::entity::EntityType;
use serde::{Deserialize, Serialize};
use specta::Type;

/// Descriptive fields of a content pack, written to its manifest.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PackMeta {
    pub name: String,
    pub version: String,
    pub author: String,
    pub license: String,
}

/// What the GM picked to put in a pack.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PackSelection {
    pub entity_ids: Vec<String>,
    pub map_ids: Vec<String>,
}

/// What exporting a selection would write, including what the export adds on its own.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PackExportPreview {
    pub entities: u32,
    pub maps: u32,
    pub images: u32,
    /// Places pulled in so maps and nested places keep their parents.
    pub added_places: u32,
    /// Mentions of entities outside the pack, which become plain text.
    pub plain_mentions: u32,
}

/// Entities of one type found in a pack.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PackTypeCount {
    pub entity_type: EntityType,
    pub count: u32,
}

/// What importing a pack would add to the open campaign.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PackPreview {
    pub meta: PackMeta,
    /// Name of the game system the pack was made for, when its manifest says so.
    pub system_name: Option<String>,
    /// Name of the open campaign's game system.
    pub campaign_system: String,
    pub counts: Vec<PackTypeCount>,
    pub maps: u32,
    pub images: u32,
    /// The pack holds a world map and the campaign already has one.
    pub world_map_becomes_interactive: bool,
}

/// What an import added.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PackImportResult {
    pub entities: u32,
    pub maps: u32,
}
