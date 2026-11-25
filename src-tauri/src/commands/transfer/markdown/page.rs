//! The text of each page: sheet details, relations, maps, calendar and guided path.

use super::front::front_matter;
use super::prose::{self, escape_label, plain};
use super::{Attachments, Context, Note};
use crate::domain::calendar::{Calendar, GameTime};
use crate::domain::entity::{EntityData, EntityType, StatValue};
use crate::domain::event::Event;
use crate::domain::guided::GuidedStep;
use crate::domain::map::{Pin, PinKind};
use std::collections::HashSet;

impl<'a> Context<'a> {
    pub(super) fn page(&self, note: &Note, attachments: &mut Attachments) -> String {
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

    /// The guided path as one page, with the steps that were filled in.
    pub(super) fn guided_page(&self) -> Option<String> {
        let sections: Vec<String> = self.snap.guided.iter().flat_map(guided_sections).collect();
        (!sections.is_empty()).then(|| format!("# Guided path\n\n{}\n", sections.join("\n\n")))
    }

    pub(super) fn calendar_page(&self) -> String {
        let mut events: Vec<&Event> = self.snap.events.iter().collect();
        events.sort_by_key(|e| (e.game_date.key(), e.id.as_str()));
        let entries: Vec<String> = events
            .into_iter()
            .map(|e| {
                let mut entry = format!(
                    "## {}\n\n*{} - {}*",
                    escape_label(&e.title),
                    escape_label(&format_time(self.calendar, &e.game_date)),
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

/// Bullets; extra lines of an item line up under its text.
fn bullets(items: &[String]) -> String {
    items
        .iter()
        .map(|item| prose::hang("- ", item))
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

pub(super) fn format_time(calendar: &Calendar, t: &GameTime) -> String {
    let month = usize::try_from(t.month)
        .ok()
        .and_then(|m| calendar.months.get(m.wrapping_sub(1)))
        .map_or_else(|| t.month.to_string(), |m| m.name.clone());
    format!(
        "{} {month} {}, {:02}:{:02}",
        t.day, t.year, t.hour, t.minute
    )
}

/// A titled section with a name and a text; `None` when both are empty.
fn named(title: &str, name: &str, text: &str) -> Option<String> {
    let name = (!name.trim().is_empty()).then(|| format!("**{}**", escape_label(name)));
    let text = Some(plain(text)).filter(|t| !t.is_empty());
    let body: Vec<String> = name.into_iter().chain(text).collect();
    (!body.is_empty()).then(|| format!("## {title}\n\n{}", body.join("\n\n")))
}

fn guided_sections(step: &GuidedStep) -> Vec<String> {
    let sections = match step {
        GuidedStep::Setting(s) => vec![named("Setting", &s.name, &s.text)],
        GuidedStep::Incident(s) => vec![named("Incident", &s.name, &s.text)],
        GuidedStep::Backstory(s) => vec![named("Backstory", &s.name, &s.text)],
        GuidedStep::Hooks(s) => vec![named("Hooks", &s.name, &s.text)],
        GuidedStep::Antagonist(a) => {
            let fields: Vec<String> = [("Look", &a.look), ("Motivation", &a.motivation)]
                .into_iter()
                .filter(|(_, v)| !v.trim().is_empty())
                .map(|(k, v)| format!("**{k}:** {}", escape_label(v)))
                .collect();
            let name =
                (!a.name.trim().is_empty()).then(|| format!("**{}**", escape_label(&a.name)));
            let body: Vec<String> = name.into_iter().chain(fields).collect();
            vec![(!body.is_empty()).then(|| format!("## Antagonist\n\n{}", bullets(&body)))]
        }
        GuidedStep::Fork(f) => f
            .outcomes
            .iter()
            .enumerate()
            .map(|(i, o)| named(&format!("Outcome {}", i + 1), &o.name, &o.text))
            .collect(),
        GuidedStep::Dungeon(d) => std::iter::once(named("Dungeon", &d.name, ""))
            .chain(
                d.rooms
                    .iter()
                    .enumerate()
                    .map(|(i, r)| named(&format!("Dungeon room {}", i + 1), &r.name, &r.text)),
            )
            .collect(),
    };
    sections.into_iter().flatten().collect()
}
