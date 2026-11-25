//! YAML front matter of a page.

use super::page::format_time;
use super::Note;
use crate::domain::calendar::Calendar;
use crate::domain::entity::{EntityData, JournalDate};

/// A double-quoted YAML string.
fn yaml(text: &str) -> String {
    let mut out = String::from("\"");
    for c in text.chars() {
        match c {
            '\\' => out.push_str("\\\\"),
            '"' => out.push_str("\\\""),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if c.is_control() || matches!(c, '\u{2028}' | '\u{2029}') => {
                out.push_str(&format!("\\u{:04x}", c as u32));
            }
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

/// The snake_case name serde gives a unit variant, as a YAML string.
fn variant(value: impl serde::Serialize) -> String {
    yaml(
        serde_json::to_value(value)
            .ok()
            .as_ref()
            .and_then(|v| v.as_str())
            .unwrap_or_default(),
    )
}

/// A string value, left out when empty.
fn text_field(key: &'static str, value: &str) -> Option<(&'static str, String)> {
    (!value.is_empty()).then(|| (key, yaml(value)))
}

fn opt_text(key: &'static str, value: &Option<String>) -> Option<(&'static str, String)> {
    value.as_deref().and_then(|v| text_field(key, v))
}

fn opt_number<T: ToString>(key: &'static str, value: Option<T>) -> Option<(&'static str, String)> {
    value.map(|v| (key, v.to_string()))
}

/// The simple typed fields as YAML properties.
pub(super) fn front_matter(note: &Note, calendar: &Calendar) -> String {
    let mut fields: Vec<Option<(&str, String)>> = vec![
        Some(("type", yaml(note.entity_type.as_str()))),
        Some(("favorite", note.row.favorite.to_string())),
    ];
    // Obsidian finds the note by its real name too when the file name had to change.
    let name = note.row.name.trim();
    if name != note.stem && !name.is_empty() {
        fields.push(Some(("aliases", format!("[{}]", yaml(name)))));
    }
    match &note.data {
        EntityData::Quest(q) => fields.extend([
            Some(("category", variant(q.category))),
            Some(("status", variant(q.status))),
            text_field("reward", &q.reward),
            opt_number("xp", q.xp),
        ]),
        EntityData::Faction(f) => fields.extend([
            Some(("color", variant(f.color))),
            text_field("motto", &f.motto),
        ]),
        EntityData::Place(p) => fields.push(Some(("place_kind", variant(p.place_kind)))),
        EntityData::Item(i) => fields.extend([
            i.rarity.map(|r| ("rarity", variant(r))),
            opt_number("value", i.value),
            opt_number("weight", i.weight),
            opt_text("attack", &i.attack),
            opt_text("range", &i.range),
            opt_number("attack_bonus", i.attack_bonus),
            Some(("in_party_chest", i.in_party_chest.to_string())),
        ]),
        EntityData::Spell(s) => fields.extend([
            Some(("spell_kind", variant(s.spell_kind))),
            opt_text("range", &s.range),
            opt_text("area", &s.area),
            opt_text("duration", &s.duration),
            opt_text("damage", &s.damage),
            Some(("concentration", s.concentration.to_string())),
            opt_text("higher_levels", &s.higher_levels),
        ]),
        EntityData::Journal(j) => {
            let (kind, date) = match &j.date {
                JournalDate::Game(t) => ("game", format_time(calendar, t)),
                JournalDate::Real { date } => ("real", date.clone()),
            };
            fields.extend([Some(("date_kind", yaml(kind))), Some(("date", yaml(&date)))]);
        }
        EntityData::Npc(_) | EntityData::Note(_) | EntityData::Rule(_) => {}
    }
    let lines: Vec<String> = fields
        .into_iter()
        .flatten()
        .map(|(key, value)| format!("{key}: {value}"))
        .collect();
    format!("---\n{}\n---", lines.join("\n"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;

    #[rstest]
    #[case::plain("a", "\"a\"")]
    #[case::quotes_and_backslash("say \"hi\" \\", "\"say \\\"hi\\\" \\\\\"")]
    #[case::line_breaks("a\nb\r\tc", "\"a\\nb\\r\\tc\"")]
    #[case::control_and_separators("\u{1}\u{2028}", "\"\\u0001\\u2028\"")]
    fn yaml_strings_are_quoted_and_escaped(#[case] text: &str, #[case] expected: &str) {
        assert_eq!(yaml(text), expected);
    }
}
