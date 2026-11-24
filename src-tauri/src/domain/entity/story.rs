use super::EntitySummary;
use serde::{Deserialize, Serialize};
use specta::Type;

/// Quests around one quest, for the arrows and sub-quest list of its sheet.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct QuestChain {
    pub previous: Vec<EntitySummary>,
    pub next: Vec<EntitySummary>,
    pub parent: Option<EntitySummary>,
    pub sub_quests: Vec<EntitySummary>,
}

/// A quest of a chain with its sub-quests.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ChainNode {
    pub quest: EntitySummary,
    pub sub_quests: Vec<EntitySummary>,
}

/// One chain of quests, first to last.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ChainTree {
    pub quests: Vec<ChainNode>,
}

/// An NPC in a faction, with the role it plays there.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Member {
    pub npc: EntitySummary,
    pub role: String,
    pub sort: f64,
}

/// How two factions get along.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum RelationKind {
    Allied,
    Hostile,
    Neutral,
}

impl RelationKind {
    /// Name stored in `links.role` of a `faction_relation` link.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Allied => "allied",
            Self::Hostile => "hostile",
            Self::Neutral => "neutral",
        }
    }

    /// Parses a stored relation kind.
    pub fn parse(name: &str) -> Option<Self> {
        [Self::Allied, Self::Hostile, Self::Neutral]
            .into_iter()
            .find(|k| k.as_str() == name)
    }
}

/// A faction's relation with another faction, seen from the first one.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Relation {
    pub other: EntitySummary,
    pub kind: RelationKind,
}

/// The places a place sits in and the places it contains, for its sheet.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PlaceTree {
    /// Live places from the outermost one down to the direct parent.
    pub ancestors: Vec<EntitySummary>,
    pub children: Vec<EntitySummary>,
}
