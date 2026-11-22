mod data;
mod doc;
mod reference;

pub use data::*;
pub use doc::*;
pub use reference::*;

use serde::{Deserialize, Serialize};
use specta::Type;

/// Kind of a generic entity; one section of the app each.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum EntityType {
    Quest,
    Npc,
    Faction,
    Place,
    Item,
    Spell,
    Journal,
    Note,
    Rule,
}

impl EntityType {
    const ALL: [Self; 9] = [
        Self::Quest,
        Self::Npc,
        Self::Faction,
        Self::Place,
        Self::Item,
        Self::Spell,
        Self::Journal,
        Self::Note,
        Self::Rule,
    ];

    /// Name stored in `entities.type` (and used as a folder scope).
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Quest => "quest",
            Self::Npc => "npc",
            Self::Faction => "faction",
            Self::Place => "place",
            Self::Item => "item",
            Self::Spell => "spell",
            Self::Journal => "journal",
            Self::Note => "note",
            Self::Rule => "rule",
        }
    }

    /// Parses a stored type name.
    pub fn parse(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|t| t.as_str() == name)
    }

    /// Whether entities of this type can be created yet (quests, factions and journal come later).
    pub fn is_supported(self) -> bool {
        !matches!(self, Self::Quest | Self::Faction | Self::Journal)
    }
}

/// Kind of an NPC's linked list.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum LinkKind {
    HasSpell,
    HasItem,
}

impl LinkKind {
    /// Name stored in `links.kind`.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::HasSpell => "has_spell",
            Self::HasItem => "has_item",
        }
    }

    /// Parses a stored link kind.
    pub fn parse(name: &str) -> Option<Self> {
        [Self::HasSpell, Self::HasItem]
            .into_iter()
            .find(|k| k.as_str() == name)
    }

    /// The entity type the link must point to.
    pub fn target_type(self) -> EntityType {
        match self {
            Self::HasSpell => EntityType::Spell,
            Self::HasItem => EntityType::Item,
        }
    }
}

/// An outgoing link of an entity, ordered by `sort`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct EntityLink {
    pub to_id: String,
    pub kind: LinkKind,
    pub sort: f64,
}

/// A full entity, as shown in its sheet.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Entity {
    pub id: String,
    #[serde(rename = "type")]
    pub entity_type: EntityType,
    pub name: String,
    pub image_asset_id: Option<String>,
    pub body: Option<Doc>,
    pub body_text: Option<String>,
    pub data: EntityData,
    pub links: Vec<EntityLink>,
    pub folder_id: Option<String>,
    pub favorite: bool,
    pub sort: f64,
    pub deleted_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

/// An entity without its body, enough for cards, tables and the Trash.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct EntitySummary {
    pub id: String,
    #[serde(rename = "type")]
    pub entity_type: EntityType,
    pub name: String,
    pub image_asset_id: Option<String>,
    pub folder_id: Option<String>,
    pub favorite: bool,
    pub sort: f64,
    pub data: EntityData,
    pub deleted_at: Option<String>,
    /// ISO 8601 UTC.
    pub updated_at: String,
    /// First non-empty line of the body text, at most 140 characters.
    pub excerpt: String,
}

/// Editable fields of an entity, for create and update.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct EntityInput {
    #[serde(rename = "type")]
    pub entity_type: EntityType,
    pub name: String,
    pub image_asset_id: Option<String>,
    pub folder_id: Option<String>,
    pub favorite: bool,
    pub body: Option<Doc>,
    pub data: EntityData,
    /// Replaces the NPC's has_spell / has_item links.
    pub links: Vec<EntityLink>,
}
