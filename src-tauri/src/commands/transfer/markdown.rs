//! Markdown export: one note per entry in a folder per section, `[[links]]` for relations and
//! mentions, images in `attachments/`. Rendering is pure; the caller reads and writes the disk.

mod prose;

use crate::db::assets::AssetRow;
use crate::db::entities::EntityRow;
use crate::db::links::LinkRow;
use crate::domain::calendar::{Calendar, GameTime};
use crate::domain::campaign::Campaign;
use crate::domain::entity::{Doc, EntityData, EntityType, JournalDate, StatValue};
use crate::domain::event::Event;
use crate::domain::export::{safe_file_name, safe_folder_name, unique_in};
use crate::domain::folder::Folder;
use crate::domain::map::{Area, MapSummary, Pin, PinKind};
use crate::domain::system::StatField;
use crate::error::AppError;
use prose::{escape_label, plain};
use std::collections::{HashMap, HashSet};

/// Everything the export reads from the campaign, gathered in one go.
pub struct Snapshot {
    pub campaign: Campaign,
    pub fields: Vec<StatField>,
    /// Trash included: a mention of a trashed entry still shows its name.
    pub entities: Vec<EntityRow>,
    pub folders: Vec<Folder>,
    pub links: Vec<LinkRow>,
    pub maps: Vec<MapSummary>,
    pub pins: Vec<Pin>,
    pub areas: Vec<Area>,
    pub assets: Vec<AssetRow>,
    pub events: Vec<Event>,
    pub scratchpad: Option<Doc>,
}

/// What to write: notes as (path in the export, text) and images as (path in the export,
/// path in the campaign folder).
pub struct Output {
    pub notes: Vec<(String, String)>,
    pub attachments: Vec<(String, String)>,
}

/// A live entry with its parsed data and the name of its file.
struct Note<'a> {
    row: &'a EntityRow,
    entity_type: EntityType,
    data: EntityData,
    body: Option<Doc>,
    stem: String,
    path: String,
}

fn section(entity_type: EntityType) -> &'static str {
    match entity_type {
        EntityType::Quest => "Quests",
        EntityType::Journal => "Journal",
        EntityType::Npc => "NPCs",
        EntityType::Faction => "Factions",
        EntityType::Place => "Places",
        EntityType::Item => "Items",
        EntityType::Spell => "Weapons and Spells",
        EntityType::Note => "Notes",
        EntityType::Rule => "Rules",
    }
}

/// Renders the whole export.
pub fn render(snap: &Snapshot) -> Result<Output, AppError> {
    let notes = build_notes(snap)?;
    let ctx = Context::new(snap, &notes);
    let mut attachments = Attachments::new(&snap.assets);
    let mut files: Vec<(String, String)> = notes
        .iter()
        .map(|note| {
            (
                format!("{}.md", note.path),
                ctx.page(note, &mut attachments),
            )
        })
        .collect();
    if !snap.events.is_empty() {
        files.push(("Calendar.md".into(), ctx.calendar_page()));
    }
    if let Some(text) = snap
        .scratchpad
        .as_ref()
        .map(|d| prose::render(d, &|id| ctx.mention(id)))
        .filter(|t| !t.is_empty())
    {
        files.push(("Scratchpad.md".into(), format!("{text}\n")));
    }
    Ok(Output {
        notes: files,
        attachments: attachments.files,
    })
}

fn build_notes(snap: &Snapshot) -> Result<Vec<Note<'_>>, AppError> {
    let mut folders = FolderPaths::new(&snap.folders);
    // Obsidian resolves links by file name, so every note needs its own, whatever its folder.
    let mut taken: HashSet<String> = ["calendar".into(), "scratchpad".into()].into();
    snap.entities
        .iter()
        .filter(|row| row.deleted_at.is_none())
        .map(|row| {
            let entity_type = row.parsed_type()?;
            let stem = unique_in(&mut taken, &safe_file_name(&row.name));
            let mut path = section(entity_type).to_owned();
            if let Some(folder) = row.folder_id.as_deref().map(|id| folders.path(id, 0)) {
                if !folder.is_empty() {
                    path = format!("{path}/{folder}");
                }
            }
            Ok(Note {
                row,
                entity_type,
                data: EntityData::from_json(entity_type, &row.data)?,
                body: row.body.as_deref().map(serde_json::from_str).transpose()?,
                path: format!("{path}/{stem}"),
                stem,
            })
        })
        .collect()
}

/// Folder paths inside a section; siblings with the same name get a number.
struct FolderPaths<'a> {
    by_id: HashMap<&'a str, &'a Folder>,
    done: HashMap<&'a str, String>,
    taken: HashMap<Option<&'a str>, HashSet<String>>,
}

impl<'a> FolderPaths<'a> {
    fn new(folders: &'a [Folder]) -> Self {
        Self {
            by_id: folders.iter().map(|f| (f.id.as_str(), f)).collect(),
            done: HashMap::new(),
            taken: HashMap::new(),
        }
    }

    /// The path of a folder; empty for an unknown one. `depth` stops a damaged parent cycle.
    fn path(&mut self, id: &'a str, depth: u8) -> String {
        if let Some(path) = self.done.get(id) {
            return path.clone();
        }
        let Some(folder) = self.by_id.get(id).copied() else {
            return String::new();
        };
        let parent = match folder.parent_id.as_deref() {
            Some(parent) if depth < 32 => self.path(parent, depth + 1),
            _ => String::new(),
        };
        let taken = self.taken.entry(folder.parent_id.as_deref()).or_default();
        let name = unique_in(taken, &safe_folder_name(&folder.name));
        let path = if parent.is_empty() {
            name
        } else {
            format!("{parent}/{name}")
        };
        self.done.insert(id, path.clone());
        path
    }
}

/// Images copied into `attachments/`, once per asset.
struct Attachments<'a> {
    assets: HashMap<&'a str, &'a AssetRow>,
    taken: HashSet<String>,
    names: HashMap<&'a str, String>,
    files: Vec<(String, String)>,
}

impl<'a> Attachments<'a> {
    fn new(assets: &'a [AssetRow]) -> Self {
        Self {
            assets: assets.iter().map(|a| (a.id.as_str(), a)).collect(),
            taken: HashSet::new(),
            names: HashMap::new(),
            files: Vec::new(),
        }
    }

    /// The `![[…]]` embed of an image, or nothing when the asset is unknown. `hint` names images
    /// that were imported without a file name.
    fn embed(&mut self, asset_id: &str, hint: &str) -> Option<String> {
        let asset = *self.assets.get(asset_id)?;
        if let Some(name) = self.names.get(asset.id.as_str()) {
            return Some(format!("![[{name}]]"));
        }
        let extension = asset.file_name.rsplit('.').next().unwrap_or("png");
        let base = asset
            .original_name
            .as_deref()
            .map(|n| n.rsplit_once('.').map_or(n, |(stem, _)| stem))
            .filter(|n| !n.trim().is_empty())
            .unwrap_or(hint);
        let stem = safe_file_name(base);
        let mut name = format!("{stem}.{extension}");
        let mut n = 1;
        while !self.taken.insert(name.to_lowercase()) {
            n += 1;
            name = format!("{stem} ({n}).{extension}");
        }
        self.files
            .push((format!("attachments/{name}"), asset.file_name.clone()));
        self.names.insert(asset.id.as_str(), name.clone());
        Some(format!("![[{name}]]"))
    }
}

/// Lookups shared by every page.
struct Context<'a> {
    snap: &'a Snapshot,
    live: HashMap<&'a str, &'a Note<'a>>,
    names: HashMap<&'a str, &'a str>,
    outgoing: HashMap<&'a str, Vec<&'a LinkRow>>,
    incoming: HashMap<&'a str, Vec<&'a LinkRow>>,
    place_of_map: HashMap<&'a str, &'a str>,
    calendar: &'a Calendar,
}

impl<'a> Context<'a> {
    fn new(snap: &'a Snapshot, notes: &'a [Note<'a>]) -> Self {
        let mut outgoing: HashMap<&str, Vec<&LinkRow>> = HashMap::new();
        let mut incoming: HashMap<&str, Vec<&LinkRow>> = HashMap::new();
        for link in &snap.links {
            outgoing.entry(&link.from_id).or_default().push(link);
            incoming.entry(&link.to_id).or_default().push(link);
        }
        Self {
            snap,
            live: notes.iter().map(|n| (n.row.id.as_str(), n)).collect(),
            names: snap
                .entities
                .iter()
                .map(|e| (e.id.as_str(), e.name.as_str()))
                .collect(),
            outgoing,
            incoming,
            place_of_map: snap
                .maps
                .iter()
                .map(|m| (m.id.as_str(), m.place_id.as_str()))
                .collect(),
            calendar: &snap.campaign.calendar,
        }
    }

    /// `[[File]]`, or `[[File|Name]]` when the file name had to change; `None` when the entry
    /// is trashed or missing.
    fn link(&self, id: &str) -> Option<String> {
        let note = self.live.get(id)?;
        let alias = note
            .row
            .name
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ");
        let alias = alias.replace(['[', ']', '|', '#', '^'], " ");
        Some(if alias == note.stem {
            format!("[[{}]]", note.stem)
        } else {
            format!("[[{}|{alias}]]", note.stem)
        })
    }

    /// A mention: a link, the plain name of a trashed entry, or nothing.
    fn mention(&self, id: &str) -> String {
        self.link(id)
            .or_else(|| self.names.get(id).map(|n| escape_label(n)))
            .unwrap_or_default()
    }

    fn prose(&self, doc: &Doc) -> String {
        prose::render(doc, &|id| self.mention(id))
    }

    /// Live entries on the other end of `id`'s links of `kind`, with the link's role.
    fn related(&self, id: &str, kind: &str, outgoing: bool) -> Vec<(String, &str)> {
        let index = if outgoing {
            &self.outgoing
        } else {
            &self.incoming
        };
        index
            .get(id)
            .into_iter()
            .flatten()
            .filter(|l| l.kind == kind)
            .filter_map(|l| {
                let other = if outgoing { &l.to_id } else { &l.from_id };
                Some((self.link(other)?, l.role.as_deref().unwrap_or_default()))
            })
            .collect()
    }

    fn page(&self, note: &Note, attachments: &mut Attachments) -> String {
        let mut parts = vec![front_matter(note, self.calendar)];
        if let Some(image) = note
            .row
            .image_asset_id
            .as_deref()
            .and_then(|id| attachments.embed(id, &note.row.name))
        {
            parts.push(image);
        }
        parts.extend(self.details(note));
        if let Some(body) = note
            .body
            .as_ref()
            .map(|d| self.prose(d))
            .filter(|t| !t.is_empty())
        {
            parts.push(body);
        }
        parts.extend(self.relations(note));
        if note.entity_type == EntityType::Place {
            parts.extend(self.maps(note, attachments));
        }
        format!("{}\n", parts.join("\n\n"))
    }

    /// Stats, boxes and checklists: what the sheet shows before the free text.
    fn details(&self, note: &Note) -> Vec<String> {
        match &note.data {
            EntityData::Npc(npc) => {
                let mut sections = Vec::new();
                let mut stats = Vec::new();
                for field in &self.snap.fields {
                    if let Some(value) = npc.stats.get(&field.key) {
                        stats.push(stat_line(&field.label, value));
                    }
                }
                sections.extend(list_section("Stats", stats));
                let known: HashSet<&str> =
                    self.snap.fields.iter().map(|f| f.key.as_str()).collect();
                let other = npc
                    .stats
                    .iter()
                    .filter(|(key, _)| !known.contains(key.as_str()))
                    .map(|(key, value)| stat_line(key, value))
                    .collect();
                sections.extend(list_section("Other fields", other));
                for b in &npc.extra_boxes {
                    let title = if b.title.trim().is_empty() {
                        "Box"
                    } else {
                        &b.title
                    };
                    sections.extend(text_section(title, &b.text));
                }
                sections.extend(text_section("Attack notes", &npc.notes_attacks));
                sections.extend(text_section("Spell notes", &npc.notes_spells));
                sections.extend(text_section("Gear notes", &npc.notes_gear));
                sections
            }
            EntityData::Quest(quest) => list_section(
                "Objectives",
                quest
                    .objectives
                    .iter()
                    .map(|o| {
                        format!(
                            "[{}] {}",
                            if o.done { "x" } else { " " },
                            escape_label(&o.text)
                        )
                    })
                    .collect(),
            )
            .into_iter()
            .collect(),
            _ => Vec::new(),
        }
    }

    /// Links to other entries, listed under a heading each.
    fn relations(&self, note: &Note) -> Vec<String> {
        let id = note.row.id.as_str();
        let plain_links = |kind: &str, outgoing: bool| {
            self.related(id, kind, outgoing)
                .into_iter()
                .map(|(link, _)| link)
                .collect::<Vec<_>>()
        };
        let with_role = |kind: &str, outgoing: bool| {
            self.related(id, kind, outgoing)
                .into_iter()
                .map(|(link, role)| {
                    if role.is_empty() {
                        link
                    } else {
                        format!("{link}: {}", escape_label(role))
                    }
                })
                .collect::<Vec<_>>()
        };
        let sections: Vec<(&str, Vec<String>)> = match note.entity_type {
            EntityType::Quest => vec![
                ("Follows", plain_links("follows", true)),
                ("Followed by", plain_links("follows", false)),
                ("Part of", plain_links("sub_quest_of", true)),
                ("Sub-quests", plain_links("sub_quest_of", false)),
            ],
            EntityType::Npc => vec![
                ("Factions", with_role("member_of", true)),
                ("Gear", plain_links("has_item", true)),
                ("Spells", plain_links("has_spell", true)),
            ],
            EntityType::Faction => {
                let mut relations = with_role("faction_relation", true);
                relations.extend(with_role("faction_relation", false));
                vec![
                    ("Members", with_role("member_of", false)),
                    ("Relations", relations),
                ]
            }
            EntityType::Place => vec![
                ("Located in", plain_links("located_in", true)),
                ("Contains", plain_links("located_in", false)),
                ("Notes", plain_links("note_of", false)),
            ],
            EntityType::Note => vec![("Places", plain_links("note_of", true))],
            _ => Vec::new(),
        };
        sections
            .into_iter()
            .filter_map(|(title, items)| list_section(title, items))
            .collect()
    }

    /// The maps of a place with their pins and text areas, hidden ones included.
    fn maps(&self, note: &Note, attachments: &mut Attachments) -> Vec<String> {
        let id = note.row.id.as_str();
        let mut sections = Vec::new();
        for map in self.snap.maps.iter().filter(|m| m.place_id == id) {
            let mut section = String::from("## Map");
            if let Some(image) = attachments.embed(&map.image_asset_id, &note.row.name) {
                section = format!("{section}\n\n{image}");
            }
            let pins: Vec<String> = self
                .snap
                .pins
                .iter()
                .filter(|p| p.map_id == map.id)
                .map(|p| self.pin_line(p))
                .collect();
            let areas: Vec<String> = self
                .snap
                .areas
                .iter()
                .filter(|a| a.map_id == map.id)
                .filter_map(|a| a.body.as_deref().map(plain))
                .filter(|text| !text.is_empty())
                .collect();
            for (title, items) in [("Pins", pins), ("Text areas", areas)] {
                if !items.is_empty() {
                    section = format!("{section}\n\n### {title}\n\n{}", bullets(&items));
                }
            }
            sections.push(section);
        }
        sections
    }

    fn pin_line(&self, pin: &Pin) -> String {
        let fallback = if pin.kind == PinKind::Link {
            "Map link"
        } else {
            "Pin"
        };
        let label = pin
            .label
            .as_deref()
            .filter(|l| !l.trim().is_empty())
            .unwrap_or(fallback);
        let target = pin
            .target_entity_id
            .as_deref()
            .or_else(|| {
                let map = pin.target_map_id.as_deref()?;
                self.place_of_map.get(map).copied()
            })
            .and_then(|id| self.link(id));
        let mut line = format!("**{}**", escape_label(label));
        if pin.hidden {
            line.push_str(" (hidden)");
        }
        if let Some(target) = target {
            line = format!("{line}: {target}");
        }
        let text = pin.body.as_ref().map(|d| self.prose(d)).unwrap_or_default();
        if text.is_empty() {
            line
        } else {
            format!("{line}\n{text}")
        }
    }

    fn calendar_page(&self) -> String {
        let mut events: Vec<&Event> = self.snap.events.iter().collect();
        events.sort_by_key(|e| (e.game_date.key(), e.id.as_str()));
        let entries: Vec<String> = events
            .into_iter()
            .map(|e| {
                let mut entry = format!(
                    "## {}\n\n*{} - {}*",
                    escape_label(&e.title),
                    format_time(self.calendar, &e.game_date),
                    e.kind.as_str()
                );
                if let Some(text) = e.body.as_deref().map(plain).filter(|t| !t.is_empty()) {
                    entry = format!("{entry}\n\n{text}");
                }
                entry
            })
            .collect();
        format!("# Calendar\n\n{}\n", entries.join("\n\n"))
    }
}

/// A list item whose extra lines line up under its text.
fn indent_item(text: &str) -> String {
    let mut lines = text.lines();
    let first = lines.next().unwrap_or_default();
    let rest = lines.map(|l| {
        if l.is_empty() {
            String::new()
        } else {
            format!("  {l}")
        }
    });
    std::iter::once(format!("- {first}"))
        .chain(rest)
        .collect::<Vec<_>>()
        .join("\n")
}

/// Bullets; extra lines of an item line up under its text.
fn bullets(items: &[String]) -> String {
    items
        .iter()
        .map(|item| indent_item(item))
        .collect::<Vec<_>>()
        .join("\n")
}

fn list_section(title: &str, items: Vec<String>) -> Option<String> {
    (!items.is_empty()).then(|| format!("## {title}\n\n{}", bullets(&items)))
}

fn text_section(title: &str, text: &str) -> Option<String> {
    let text = plain(text);
    (!text.is_empty()).then(|| format!("## {}\n\n{text}", escape_label(title)))
}

fn stat_line(label: &str, value: &StatValue) -> String {
    let value = match value {
        StatValue::Bool(true) => "yes".into(),
        StatValue::Bool(false) => "no".into(),
        StatValue::Number(n) => n.to_string(),
        StatValue::Text(text) => escape_label(text),
    };
    format!("**{}:** {value}", escape_label(label))
}

fn format_time(calendar: &Calendar, t: &GameTime) -> String {
    let month = usize::try_from(t.month)
        .ok()
        .and_then(|m| calendar.months.get(m.wrapping_sub(1)))
        .map_or_else(|| t.month.to_string(), |m| m.name.clone());
    format!(
        "{} {month} {}, {:02}:{:02}",
        t.day, t.year, t.hour, t.minute
    )
}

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
fn front_matter(note: &Note, calendar: &Calendar) -> String {
    let mut fields: Vec<Option<(&str, String)>> = vec![
        Some(("type", yaml(note.entity_type.as_str()))),
        Some(("favorite", note.row.favorite.to_string())),
    ];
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

    #[test]
    fn a_folder_cycle_ends_instead_of_looping() {
        let folder = |id: &str, parent: &str| Folder {
            id: id.into(),
            scope: "npc".into(),
            name: id.into(),
            parent_id: Some(parent.into()),
            sort: 0.0,
        };
        let folders = [folder("a", "b"), folder("b", "a")];
        let mut paths = FolderPaths::new(&folders);

        let path = paths.path("a", 0);

        assert!(!path.is_empty());
        assert_eq!(paths.path("missing", 0), "");
    }
}
