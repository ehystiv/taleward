use crate::error::AppError;
use serde::{Deserialize, Serialize};
use specta::Type;
use std::collections::HashMap;

/// Deepest nesting accepted in a text that came from outside.
const MAX_DEPTH: usize = 24;

fn bad(message: impl Into<String>) -> AppError {
    AppError::InvalidPack(message.into())
}

/// Node attributes the editor uses: heading level, ordered-list start and mention target.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
pub struct Attrs {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub level: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub start: Option<u32>,
    /// Id of the mentioned entity.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
}

/// An inline mark such as `bold` or `italic`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct Mark {
    #[serde(rename = "type")]
    pub mark_type: String,
}

/// A typed ProseMirror node (TipTap JSON).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct Doc {
    #[serde(rename = "type")]
    pub node_type: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub content: Option<Vec<Doc>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub attrs: Option<Attrs>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub marks: Option<Vec<Mark>>,
}

impl Doc {
    /// Plain text for search: block nodes are separated by newlines and a mention contributes
    /// the name of its target found in `names` (nothing when unknown).
    pub fn plain_text(&self, names: &HashMap<String, String>) -> String {
        if let Some(text) = &self.text {
            return text.clone();
        }
        match self.node_type.as_str() {
            "hardBreak" => return "\n".into(),
            "mention" => {
                return self
                    .mention_id()
                    .and_then(|id| names.get(id))
                    .cloned()
                    .unwrap_or_default()
            }
            _ => {}
        }
        let children = self.content.as_deref().unwrap_or_default();
        let inline = children
            .iter()
            .all(|c| c.text.is_some() || c.content.is_none());
        let parts = children.iter().map(|c| c.plain_text(names));
        if inline {
            parts.collect()
        } else {
            parts.collect::<Vec<_>>().join("\n")
        }
    }

    /// Checks a document that came from outside against what the editor can show: a `doc` root,
    /// known node and mark types, no empty text, supported heading levels, bounded nesting.
    pub fn validate_rich(&self) -> Result<(), AppError> {
        if self.node_type != "doc" {
            return Err(bad("the root of a text must be a doc"));
        }
        self.check_node(0)
    }

    fn check_node(&self, depth: usize) -> Result<(), AppError> {
        if depth > MAX_DEPTH {
            return Err(bad("a text is nested too deeply"));
        }
        let kind = self.node_type.as_str();
        let children = self.content.as_deref().unwrap_or_default();
        let leaf = matches!(kind, "text" | "hardBreak" | "mention");
        let ok = match kind {
            "text" => self.text.as_deref().is_some_and(|t| !t.is_empty()),
            "heading" => self.attrs.as_ref().and_then(|a| a.level) == Some(3),
            "mention" => self
                .attrs
                .as_ref()
                .and_then(|a| a.id.as_deref())
                .is_some_and(|i| !i.is_empty()),
            "doc" | "paragraph" | "blockquote" | "bulletList" | "orderedList" | "listItem"
            | "hardBreak" => true,
            _ => return Err(bad(format!("unknown text element {kind}"))),
        };
        let stray = (kind != "text" && self.text.is_some()) || (leaf && !children.is_empty());
        if !ok || stray {
            return Err(bad(format!("a {kind} element is malformed")));
        }
        for mark in self.marks.iter().flatten() {
            if !matches!(mark.mark_type.as_str(), "bold" | "italic") {
                return Err(bad(format!("unknown text style {}", mark.mark_type)));
            }
        }
        children.iter().try_for_each(|c| c.check_node(depth + 1))
    }

    /// Distinct ids of the mentioned entities, in document order.
    pub fn mention_ids(&self) -> Vec<String> {
        let mut ids = Vec::new();
        self.collect_mentions(&mut ids);
        ids
    }

    fn mention_id(&self) -> Option<&str> {
        self.attrs
            .as_ref()?
            .id
            .as_deref()
            .filter(|_| self.node_type == "mention")
    }

    fn collect_mentions(&self, ids: &mut Vec<String>) {
        if let Some(id) = self.mention_id() {
            if !ids.iter().any(|i| i == id) {
                ids.push(id.into());
            }
        }
        for child in self.content.iter().flatten() {
            child.collect_mentions(ids);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;
    use serde_json::json;

    fn names() -> HashMap<String, String> {
        HashMap::from([("a".into(), "Aria".into())])
    }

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
    #[case::known_mention_uses_the_name(
        json!({"type":"doc","content":[{"type":"paragraph","content":[
            {"type":"text","text":"Met "},{"type":"mention","attrs":{"id":"a"}}]}]}),
        "Met Aria"
    )]
    #[case::unknown_mention_adds_nothing(
        json!({"type":"doc","content":[{"type":"paragraph","content":[
            {"type":"text","text":"Met "},{"type":"mention","attrs":{"id":"zzz"}}]}]}),
        "Met "
    )]
    #[case::list_items_are_separate_lines(
        json!({"type":"doc","content":[{"type":"bulletList","content":[
            {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"x"}]}]},
            {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"y"}]}]}]}]}),
        "x\ny"
    )]
    #[case::empty_doc(json!({"type":"doc"}), "")]
    fn plain_text_joins_blocks_with_newlines(
        #[case] doc: serde_json::Value,
        #[case] expected: &str,
    ) {
        let doc: Doc = serde_json::from_value(doc).unwrap();

        assert_eq!(doc.plain_text(&names()), expected);
    }

    #[test]
    fn tiptap_document_round_trips() {
        let value = json!({"type":"doc","content":[
            {"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Title"}]},
            {"type":"orderedList","attrs":{"start":3},"content":[{"type":"listItem","content":[
                {"type":"paragraph","content":[
                    {"type":"text","text":"bold","marks":[{"type":"bold"},{"type":"italic"}]},
                    {"type":"mention","attrs":{"id":"a"}}]}]}]}]});

        let doc: Doc = serde_json::from_value(value.clone()).unwrap();

        assert_eq!(serde_json::to_value(doc).unwrap(), value);
    }

    #[test]
    fn mention_ids_are_distinct_and_in_document_order() {
        let doc: Doc = serde_json::from_value(json!({"type":"doc","content":[
            {"type":"paragraph","content":[{"type":"mention","attrs":{"id":"b"}},{"type":"mention","attrs":{"id":"a"}}]},
            {"type":"blockquote","content":[{"type":"paragraph","content":[{"type":"mention","attrs":{"id":"b"}}]}]}]}))
        .unwrap();

        assert_eq!(doc.mention_ids(), ["b", "a"]);
    }

    fn rich(value: serde_json::Value) -> Result<(), AppError> {
        serde_json::from_value::<Doc>(value)
            .unwrap()
            .validate_rich()
    }

    #[test]
    fn a_document_the_editor_can_show_is_valid() {
        assert!(rich(json!({"type":"doc","content":[
            {"type":"heading","attrs":{"level":3},"content":[{"type":"text","text":"T"}]},
            {"type":"paragraph","content":[
                {"type":"text","text":"b","marks":[{"type":"bold"}]},
                {"type":"hardBreak"},
                {"type":"mention","attrs":{"id":"a"}}]}]}))
        .is_ok());
    }

    #[rstest]
    #[case::wrong_root(json!({"type":"paragraph"}))]
    #[case::unknown_node(json!({"type":"doc","content":[{"type":"table"}]}))]
    #[case::empty_text(json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":""}]}]}))]
    #[case::text_without_text(json!({"type":"doc","content":[{"type":"text"}]}))]
    #[case::text_on_a_block(json!({"type":"doc","content":[{"type":"paragraph","text":"x"}]}))]
    #[case::heading_level(json!({"type":"doc","content":[{"type":"heading","attrs":{"level":1}}]}))]
    #[case::mention_without_id(json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"mention"}]}]}))]
    #[case::mention_with_content(json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"mention","attrs":{"id":"a"},"content":[{"type":"text","text":"x"}]}]}]}))]
    #[case::unknown_mark(json!({"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"x","marks":[{"type":"strike"}]}]}]}))]
    fn a_document_the_editor_cannot_show_is_refused(#[case] value: serde_json::Value) {
        assert!(matches!(rich(value), Err(AppError::InvalidPack(_))));
    }

    #[test]
    fn a_deeply_nested_document_is_refused() {
        let mut node = json!({"type":"paragraph"});
        for _ in 0..40 {
            node = json!({"type":"blockquote","content":[node]});
        }

        assert!(rich(json!({"type":"doc","content":[node]})).is_err());
    }
}
