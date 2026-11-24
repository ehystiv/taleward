use serde::{Deserialize, Serialize};
use specta::Type;

/// An imported image of the campaign's Collection, with the absolute paths of its files.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Asset {
    pub id: String,
    pub sha256: String,
    /// Storage path inside the campaign.
    pub file_name: String,
    /// Name to show: the imported file's own name, or the storage name for older assets.
    pub name: String,
    pub mime: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub created_at: String,
    /// Non-deleted entities using this image, plus one when it is the campaign background.
    pub used_by: u32,
    pub size_bytes: u32,
    pub path: String,
    pub thumb256: String,
    pub thumb768: String,
}

/// Which assets `list_assets` returns.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum AssetFilter {
    All,
    Unused,
}

/// Outcome of importing one file: `reused` when the same bytes were already in the Collection.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct ImportedAsset {
    pub asset: Asset,
    pub reused: bool,
}
