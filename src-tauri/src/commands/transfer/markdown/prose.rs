//! ProseMirror documents and plain text as Markdown that renders back to the same text.

use crate::domain::entity::Doc;

/// Resolves a mention id to the Markdown that replaces it.
pub type Mentions<'a> = &'a dyn Fn(&str) -> String;

/// Characters that mean something inline in Markdown or Obsidian (`#` makes a tag, `$` math).
const SPECIAL: &str = "\\`*_[]<>|~#$&^";

/// Escapes text for use inside a line; line breaks are kept.
pub fn escape_text(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len());
    for (i, &c) in chars.iter().enumerate() {
        // `%%` starts an Obsidian comment and `==` a highlight, only as a pair.
        let paired = matches!(c, '%' | '=')
            && (chars.get(i + 1) == Some(&c) || (i > 0 && chars[i - 1] == c));
        if SPECIAL.contains(c) || paired {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

/// Escapes text that must stay on one line, such as a heading or a list label.
pub fn escape_label(text: &str) -> String {
    escape_text(&text.split_whitespace().collect::<Vec<_>>().join(" "))
}

/// Stops a line from starting a list, heading rule or numbered list.
fn escape_line_start(line: &str) -> String {
    let line = line.trim_start();
    let digits = line.chars().take_while(char::is_ascii_digit).count();
    let marker = line[digits..].chars().next();
    if digits > 0 && matches!(marker, Some('.' | ')')) {
        return format!("{}\\{}", &line[..digits], &line[digits..]);
    }
    if line.starts_with(['-', '+', '=']) {
        return format!("\\{line}");
    }
    line.into()
}

/// Plain multi-line text as paragraphs, one per non-empty line.
pub fn plain(text: &str) -> String {
    text.lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .map(|l| escape_line_start(&escape_text(l)))
        .collect::<Vec<_>>()
        .join("\n\n")
}

/// Renders the blocks of a document, separated by blank lines.
pub fn render(doc: &Doc, mentions: Mentions) -> String {
    join_blocks(blocks(doc, mentions), false)
}

struct Block {
    text: String,
    is_list: bool,
}

fn blocks(node: &Doc, mentions: Mentions) -> Vec<Block> {
    node.content
        .iter()
        .flatten()
        .filter_map(|child| block(child, mentions))
        .collect()
}

fn block(node: &Doc, mentions: Mentions) -> Option<Block> {
    let text = |text: String| {
        (!text.is_empty()).then_some(Block {
            text,
            is_list: false,
        })
    };
    match node.node_type.as_str() {
        "paragraph" => text(inline(
            node.content.as_deref().unwrap_or_default(),
            mentions,
        )),
        "heading" => {
            let level = node.attrs.as_ref().and_then(|a| a.level).unwrap_or(1);
            // A heading is one line.
            let title =
                inline(node.content.as_deref().unwrap_or_default(), mentions).replace("\\\n", " ");
            text(format!("{} {title}", "#".repeat(level.clamp(1, 6).into())))
        }
        "bulletList" => list(node, mentions, |_| "- ".into()),
        "orderedList" => {
            let start = node.attrs.as_ref().and_then(|a| a.start).unwrap_or(1);
            list(node, mentions, |i| format!("{}. ", start as usize + i))
        }
        "blockquote" => text(
            join_blocks(blocks(node, mentions), false)
                .lines()
                .map(|l| {
                    if l.is_empty() {
                        ">".into()
                    } else {
                        format!("> {l}")
                    }
                })
                .collect::<Vec<_>>()
                .join("\n"),
        ),
        // Unknown nodes keep their content: loose inline runs become a paragraph.
        "text" | "hardBreak" | "mention" => text(inline(std::slice::from_ref(node), mentions)),
        _ => text(join_blocks(blocks(node, mentions), false)),
    }
}

/// Blocks separated by blank lines; a list nests inside the item text above it without one.
fn join_blocks(blocks: Vec<Block>, in_item: bool) -> String {
    let mut out = String::new();
    for (i, b) in blocks.iter().enumerate() {
        if i > 0 {
            // A comment keeps two lists in a row from merging into one.
            out.push_str(match (blocks[i - 1].is_list, b.is_list) {
                (true, true) => "\n\n<!-- -->\n\n",
                (false, true) if in_item => "\n",
                _ => "\n\n",
            });
        }
        out.push_str(&b.text);
    }
    out
}

fn list(node: &Doc, mentions: Mentions, marker: impl Fn(usize) -> String) -> Option<Block> {
    let items: Vec<String> = node
        .content
        .iter()
        .flatten()
        .enumerate()
        .map(|(i, item)| hang(&marker(i), &join_blocks(blocks(item, mentions), true)))
        .collect();
    (!items.is_empty()).then(|| Block {
        text: items.join("\n"),
        is_list: true,
    })
}

/// A list item: `marker` before the first line, the other lines lined up under the text.
pub fn hang(marker: &str, body: &str) -> String {
    let pad = " ".repeat(marker.len());
    let mut lines = body.lines();
    let first = lines.next().unwrap_or_default();
    let rest = lines.map(|l| {
        if l.is_empty() {
            String::new()
        } else {
            format!("{pad}{l}")
        }
    });
    std::iter::once(format!("{marker}{first}").trim_end().to_owned())
        .chain(rest)
        .collect::<Vec<_>>()
        .join("\n")
}

fn marks(node: &Doc) -> Vec<&str> {
    let mut names: Vec<&str> = node
        .marks
        .iter()
        .flatten()
        .map(|m| m.mark_type.as_str())
        .filter(|m| matches!(*m, "bold" | "italic"))
        .collect();
    names.sort_unstable();
    names
}

/// Wraps `text` in the delimiters of its marks, keeping edge spaces outside them.
fn wrap(text: &str, marks: &[&str]) -> String {
    let core = text.trim();
    if core.is_empty() || marks.is_empty() {
        return text.into();
    }
    let delimiter = match marks {
        ["bold"] => "**",
        ["italic"] => "*",
        _ => "***",
    };
    let start = &text[..text.len() - text.trim_start().len()];
    let end = &text[text.trim_end().len()..];
    format!("{start}{delimiter}{core}{delimiter}{end}")
}

/// Renders the inline nodes of a paragraph or heading, line by line.
fn inline(nodes: &[Doc], mentions: Mentions) -> String {
    let mut out = String::new();
    let mut run: Option<(String, Vec<&str>)> = None;
    let flush = |out: &mut String, run: &mut Option<(String, Vec<&str>)>| {
        if let Some((text, marks)) = run.take() {
            out.push_str(&wrap(&escape_text(&text), &marks));
        }
    };
    for node in nodes {
        if let Some(text) = &node.text {
            let marks = marks(node);
            match &mut run {
                // Adjacent runs with the same marks merge so delimiters do not pile up.
                Some((joined, current)) if *current == marks => joined.push_str(text),
                _ => {
                    flush(&mut out, &mut run);
                    run = Some((text.clone(), marks));
                }
            }
            continue;
        }
        flush(&mut out, &mut run);
        match node.node_type.as_str() {
            "hardBreak" => out.push_str("\\\n"),
            "mention" => {
                let text = node
                    .attrs
                    .as_ref()
                    .and_then(|a| a.id.as_deref())
                    .map_or_else(String::new, mentions);
                // `![[…]]` would embed the note instead of linking it.
                if text.starts_with("[[") && out.ends_with('!') {
                    out.insert(out.len() - 1, '\\');
                }
                out.push_str(&text);
            }
            _ => out.push_str(&inline(
                node.content.as_deref().unwrap_or_default(),
                mentions,
            )),
        }
    }
    flush(&mut out, &mut run);
    out.replace("\r\n", "\n")
        .split('\n')
        .map(escape_line_start)
        .collect::<Vec<_>>()
        .join("\n")
        .trim_end_matches("\\\n")
        .trim()
        .to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;
    use serde_json::{json, Value};

    fn mentions(id: &str) -> String {
        match id {
            "a" => "[[Aria]]".into(),
            "trashed" => "Old Tom".into(),
            _ => String::new(),
        }
    }

    fn text(t: &str) -> Value {
        json!({"type":"text","text":t})
    }

    fn doc(content: Vec<Value>) -> Value {
        json!({"type":"doc","content":content})
    }

    fn para(content: Vec<Value>) -> Value {
        json!({"type":"paragraph","content":content})
    }

    fn marked(t: &str, marks: &[&str]) -> Value {
        let marks: Vec<Value> = marks.iter().map(|m| json!({"type":m})).collect();
        json!({"type":"text","text":t,"marks":marks})
    }

    fn item(content: Vec<Value>) -> Value {
        json!({"type":"listItem","content":content})
    }

    #[rstest]
    #[case::paragraphs(
        doc(vec![para(vec![text("One")]), para(vec![text("Two")])]),
        "One\n\nTwo"
    )]
    #[case::empty_paragraph_is_dropped(
        doc(vec![para(vec![text("A")]), json!({"type":"paragraph"}), para(vec![text("B")])]),
        "A\n\nB"
    )]
    #[case::heading(
        doc(vec![json!({"type":"heading","attrs":{"level":3},"content":[text("Title")]})]),
        "### Title"
    )]
    #[case::bold_and_italic(
        doc(vec![para(vec![marked("b", &["bold"]), text(" "), marked("i", &["italic"]), text(" "), marked("both", &["bold","italic"])])]),
        "**b** *i* ***both***"
    )]
    #[case::marks_keep_edge_spaces_outside(
        doc(vec![para(vec![text("a"), marked(" b ", &["bold"]), text("c")])]),
        "a **b** c"
    )]
    #[case::equal_runs_merge(
        doc(vec![para(vec![marked("a", &["bold"]), marked("b", &["bold"])])]),
        "**ab**"
    )]
    #[case::hard_break(
        doc(vec![para(vec![text("one"), json!({"type":"hardBreak"}), text("two")])]),
        "one\\\ntwo"
    )]
    #[case::bullet_list(
        doc(vec![json!({"type":"bulletList","content":[
            item(vec![para(vec![text("x")])]), item(vec![para(vec![text("y")])])]})]),
        "- x\n- y"
    )]
    #[case::ordered_list_with_start(
        doc(vec![json!({"type":"orderedList","attrs":{"start":3},"content":[
            item(vec![para(vec![text("x")])]), item(vec![para(vec![text("y")])])]})]),
        "3. x\n4. y"
    )]
    #[case::nested_list_and_second_paragraph(
        doc(vec![json!({"type":"bulletList","content":[item(vec![
            para(vec![text("x")]),
            json!({"type":"bulletList","content":[item(vec![para(vec![text("inner")])])]}),
            para(vec![text("more")])])]})]),
        "- x\n  - inner\n\n  more"
    )]
    #[case::empty_list_item(
        doc(vec![json!({"type":"bulletList","content":[item(vec![])]})]),
        "-"
    )]
    #[case::blockquote(
        doc(vec![json!({"type":"blockquote","content":[para(vec![text("a")]), para(vec![text("b")])]})]),
        "> a\n>\n> b"
    )]
    #[case::mentions(
        doc(vec![para(vec![text("Met "), json!({"type":"mention","attrs":{"id":"a"}}),
            text(" and "), json!({"type":"mention","attrs":{"id":"trashed"}}),
            json!({"type":"mention","attrs":{"id":"gone"}})])]),
        "Met [[Aria]] and Old Tom"
    )]
    #[case::unknown_container_keeps_its_content(
        doc(vec![json!({"type":"callout","content":[para(vec![text("kept")])]})]),
        "kept"
    )]
    #[case::unknown_inline_wrapper_keeps_its_text(
        doc(vec![para(vec![json!({"type":"span","content":[text("kept")]})])]),
        "kept"
    )]
    #[case::loose_text_at_block_level(doc(vec![text("a_b")]), "a\\_b")]
    #[case::unknown_marks_are_ignored(
        doc(vec![para(vec![marked("x", &["underline"])])]),
        "x"
    )]
    #[case::heading_with_a_break(
        doc(vec![json!({"type":"heading","attrs":{"level":3},"content":[text("a"), json!({"type":"hardBreak"}), text("b")]})]),
        "### a b"
    )]
    #[case::adjacent_lists_stay_apart(
        doc(vec![
            json!({"type":"bulletList","content":[item(vec![para(vec![text("x")])])]}),
            json!({"type":"bulletList","content":[item(vec![para(vec![text("y")])])]})]),
        "- x\n\n<!-- -->\n\n- y"
    )]
    #[case::nested_ordered_list_with_a_start(
        doc(vec![json!({"type":"orderedList","content":[item(vec![
            para(vec![text("x")]),
            json!({"type":"orderedList","attrs":{"start":9},"content":[
                item(vec![para(vec![text("a")])]), item(vec![para(vec![text("b")])])]})])]})]),
        "1. x\n   9. a\n   10. b"
    )]
    #[case::exclamation_before_a_link(
        doc(vec![para(vec![text("Wow!"), json!({"type":"mention","attrs":{"id":"a"}})])]),
        "Wow\\![[Aria]]"
    )]
    #[case::comment_and_highlight_pairs(
        doc(vec![para(vec![text("50% 100%% a == b ==c")])]),
        "50% 100\\%\\% a \\=\\= b \\=\\=c"
    )]
    #[case::empty_document(json!({"type":"doc"}), "")]
    fn renders_every_node(#[case] doc: Value, #[case] expected: &str) {
        let doc: Doc = serde_json::from_value(doc).unwrap();

        assert_eq!(render(&doc, &mentions), expected);
    }

    #[rstest]
    #[case::inline_characters(
        "*a* _b_ `c` [d] <e> f|g ~h~ #tag $x$ &amp; ^k",
        "\\*a\\* \\_b\\_ \\`c\\` \\[d\\] \\<e\\> f\\|g \\~h\\~ \\#tag \\$x\\$ \\&amp; \\^k"
    )]
    #[case::backslash("a\\b", "a\\\\b")]
    #[case::list_marker("- not a list", "\\- not a list")]
    #[case::plus_marker("+ not a list", "\\+ not a list")]
    #[case::rule("---", "\\---")]
    #[case::numbered("12. not a list", "12\\. not a list")]
    #[case::numbered_paren("1) not a list", "1\\) not a list")]
    #[case::plain_number("2026 was long", "2026 was long")]
    fn plain_text_stays_plain(#[case] text: &str, #[case] expected: &str) {
        let doc: Doc =
            serde_json::from_value(doc(vec![para(vec![json!({"type":"text","text":text})])]))
                .unwrap();

        assert_eq!(render(&doc, &mentions), expected);
        assert_eq!(plain(text), expected);
    }

    #[test]
    fn every_line_after_a_break_is_escaped() {
        let doc: Doc = serde_json::from_value(doc(vec![para(vec![
            text("a"),
            json!({"type":"hardBreak"}),
            text("- b"),
        ])]))
        .unwrap();

        assert_eq!(render(&doc, &mentions), "a\\\n\\- b");
    }

    #[test]
    fn plain_text_becomes_one_paragraph_per_line() {
        assert_eq!(plain("a\n\n  b  \r\nc"), "a\n\nb\n\nc");
    }

    #[test]
    fn labels_stay_on_one_line() {
        assert_eq!(escape_label("a\n  b *c*"), "a b \\*c\\*");
    }
}
