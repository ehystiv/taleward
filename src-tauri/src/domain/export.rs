use serde::{Deserialize, Serialize};
use specta::Type;

/// Result of a Markdown export: the folder written and how many files it holds.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownExport {
    pub path: String,
    pub files: u32,
}
