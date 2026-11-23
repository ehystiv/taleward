use super::calendar::GameTime;
use super::entity::EntitySummary;
use serde::{Deserialize, Serialize};
use specta::Type;

/// What an event on the Journal timeline is about.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum EventKind {
    History,
    Deadline,
    Session,
    Other,
}

impl EventKind {
    const ALL: [Self; 4] = [Self::History, Self::Deadline, Self::Session, Self::Other];

    /// Name stored in `events.kind`.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::History => "history",
            Self::Deadline => "deadline",
            Self::Session => "session",
            Self::Other => "other",
        }
    }

    /// Parses a stored kind.
    pub fn parse(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|k| k.as_str() == name)
    }
}

/// An in-game event; it lives only on the Journal timeline.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub id: String,
    pub game_date: GameTime,
    pub title: String,
    /// Plain text.
    pub body: Option<String>,
    pub kind: EventKind,
}

/// Editable fields of an event, for create and update.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EventInput {
    pub game_date: GameTime,
    pub title: String,
    pub body: Option<String>,
    pub kind: EventKind,
}

/// One row of the Journal timeline: an in-game journal entry or an event.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum TimelineItem {
    Entry {
        date: GameTime,
        entry: Box<EntitySummary>,
    },
    Event {
        date: GameTime,
        event: Event,
    },
}

impl TimelineItem {
    /// Sort key: date, then events before entries, then title.
    fn key(&self) -> ((i32, u32, u32, u32, u32), u8, &str) {
        match self {
            Self::Event { date, event } => (date.key(), 0, &event.title),
            Self::Entry { date, entry } => (date.key(), 1, &entry.name),
        }
    }

    /// Sorts items chronologically.
    pub fn sort(items: &mut [Self]) {
        items.sort_by(|a, b| a.key().cmp(&b.key()));
    }
}
