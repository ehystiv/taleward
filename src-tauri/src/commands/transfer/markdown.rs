//! Markdown export: one note per entry in a folder per section, `[[links]]` for relations and
//! mentions, images in `attachments/`. Rendering is pure; the caller reads and writes the disk.

mod front;
mod page;
mod prose;

use crate::db::assets::AssetRow;
use crate::db::entities::EntityRow;
use crate::db::links::LinkRow;
use crate::domain::calendar::Calendar;
use crate::domain::campaign::Campaign;
use crate::domain::entity::{Doc, EntityData, EntityType};
use crate::domain::event::Event;
use crate::domain::export::{fold_extension, safe_file_name, safe_folder_name, unique_in};
use crate::domain::folder::Folder;
use crate::domain::guided::GuidedStep;
use crate::domain::map::{Area, MapSummary, Pin};
use crate::domain::settings::Locale;
use crate::domain::system::StatField;
use crate::error::AppError;
use prose::escape_label;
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
    /// The seven steps of the guided path, in order.
    pub guided: Vec<GuidedStep>,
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

/// A file name for a note: `Map.png` would make `[[Map.png]]` point at an image, not the note.
fn note_name(name: &str) -> String {
    fold_extension(safe_file_name(name))
}

/// Folder of a section, named in the app language.
fn section(entity_type: EntityType, locale: Locale) -> &'static str {
    use EntityType::{Faction, Item, Journal, Note, Npc, Place, Quest, Rule, Spell};
    match (locale, entity_type) {
        (Locale::En, Quest) => "Quests",
        (Locale::En, Journal) => "Journal",
        (Locale::En, Npc) => "NPCs",
        (Locale::En, Faction) => "Factions",
        (Locale::En, Place) => "Places",
        (Locale::En, Item) => "Items",
        (Locale::En, Spell) => "Weapons and Spells",
        (Locale::En, Note) => "Notes",
        (Locale::En, Rule) => "Rules",
        (Locale::It, Quest) => "Missioni",
        (Locale::It, Journal) => "Diario",
        (Locale::It, Npc) => "PNG",
        (Locale::It, Faction) => "Fazioni",
        (Locale::It, Place) => "Luoghi",
        (Locale::It, Item) => "Oggetti",
        (Locale::It, Spell) => "Armi e incantesimi",
        (Locale::It, Note) => "Note",
        (Locale::It, Rule) => "Regole",
    }
}

/// Renders the whole export.
pub fn render(snap: &Snapshot, locale: Locale) -> Result<Output, AppError> {
    let notes = build_notes(snap, locale)?;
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
    if let Some(text) = ctx.guided_page() {
        files.push(("Guided path.md".into(), text));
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

fn build_notes(snap: &Snapshot, locale: Locale) -> Result<Vec<Note<'_>>, AppError> {
    let mut folders = FolderPaths::new(&snap.folders);
    // Obsidian resolves links by file name, so every note needs its own, whatever its folder.
    let mut taken: HashSet<String> = ["calendar", "scratchpad", "guided path"]
        .map(String::from)
        .into();
    snap.entities
        .iter()
        .filter(|row| row.deleted_at.is_none())
        .map(|row| {
            let entity_type = row.parsed_type()?;
            let stem = unique_in(&mut taken, &note_name(&row.name));
            let mut path = section(entity_type, locale).to_owned();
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
    taken: HashMap<(&'a str, Option<&'a str>), HashSet<String>>,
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
        let key = (folder.scope.as_str(), folder.parent_id.as_deref());
        let name = unique_in(
            self.taken.entry(key).or_default(),
            &fold_extension(safe_folder_name(&folder.name)),
        );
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
        let extension = asset
            .file_name
            .rsplit('.')
            .next()
            .filter(|e| e.len() <= 5 && e.bytes().all(|b| b.is_ascii_alphanumeric()))
            .unwrap_or("bin");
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
}

#[cfg(test)]
mod tests {
    use super::*;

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
