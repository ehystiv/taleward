use serde::{Deserialize, Serialize};
use specta::Type;
use std::collections::BTreeMap;

/// Value of a ProseMirror node attribute.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(untagged)]
pub enum AttrValue {
    Bool(bool),
    Number(f64),
    Text(String),
}

/// A minimal typed ProseMirror node; marks are not kept until the editor arrives (milestone 3).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct Doc {
    #[serde(rename = "type")]
    pub node_type: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub content: Option<Vec<Doc>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub attrs: Option<BTreeMap<String, AttrValue>>,
}

impl Doc {
    /// Plain text for search: block nodes are separated by newlines.
    pub fn plain_text(&self) -> String {
        if let Some(text) = &self.text {
            return text.clone();
        }
        if self.node_type == "hardBreak" {
            return "\n".into();
        }
        let children = self.content.as_deref().unwrap_or_default();
        let inline = children
            .iter()
            .all(|c| c.text.is_some() || c.content.is_none());
        let parts = children.iter().map(Doc::plain_text);
        if inline {
            parts.collect()
        } else {
            parts.collect::<Vec<_>>().join("\n")
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;
    use serde_json::json;

    #[rstest]
    #[case::paragraphs(
        json!({"type":"doc","content":[
            {"type":"paragraph","content":[{"type":"text","text":"First"}]},
            {"type":"paragraph","content":[{"type":"text","text":"Second"}]}]}),
        "First\nSecond"
    )]
    #[case::empty_paragraph_keeps_a_blank_line(
        json!({"type":"doc","content":[
            {"type":"paragraph","content":[{"type":"text","text":"A"}]},
            {"type":"paragraph"},
            {"type":"paragraph","content":[{"type":"text","text":"B"}]}]}),
        "A\n\nB"
    )]
    #[case::inline_runs_and_breaks(
        json!({"type":"doc","content":[{"type":"paragraph","content":[
            {"type":"text","text":"one"},{"type":"hardBreak"},{"type":"text","text":"two"}]}]}),
        "one\ntwo"
    )]
    #[case::empty_doc(json!({"type":"doc"}), "")]
    fn plain_text_joins_blocks_with_newlines(
        #[case] doc: serde_json::Value,
        #[case] expected: &str,
    ) {
        let doc: Doc = serde_json::from_value(doc).unwrap();

        assert_eq!(doc.plain_text(), expected);
    }

    #[test]
    fn attrs_round_trip() {
        let value = json!({"type":"heading","attrs":{"level":2.0,"id":"x","open":true}});

        let doc: Doc = serde_json::from_value(value.clone()).unwrap();

        assert_eq!(serde_json::to_value(doc).unwrap(), value);
    }
}
