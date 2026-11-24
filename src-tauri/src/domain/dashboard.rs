use crate::domain::entity::{Entity, EntitySummary, EntityType};
use serde::{Deserialize, Serialize};
use specta::Type;

/// How many live entities a section holds.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct EntityCount {
    #[serde(rename = "type")]
    pub entity_type: EntityType,
    pub count: u32,
}

/// What the Dashboard shows besides the clock: counters and the most recent story.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Dashboard {
    /// One entry per section, empty ones included.
    pub counts: Vec<EntityCount>,
    /// At most five, most recently updated first.
    pub active_quests: Vec<EntitySummary>,
    /// The newest in-game entry, or the newest real-dated one when none is in-game.
    pub latest_journal: Option<Entity>,
}
