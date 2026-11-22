use serde::{Deserialize, Serialize};
use specta::Type;
use std::collections::HashMap;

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
}
