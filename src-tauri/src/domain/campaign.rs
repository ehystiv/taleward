use serde::{Deserialize, Serialize};
use specta::Type;

/// One month of the in-game calendar.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct Month {
    pub name: String,
    pub days: u32,
}

/// In-game calendar, stored as JSON in `campaign.calendar`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Calendar {
    pub months: Vec<Month>,
    pub weekdays: Vec<String>,
    pub epoch_year: i32,
}

/// Current in-game date and time, stored as JSON in `campaign.game_time`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct GameTime {
    pub year: i32,
    pub month: u32,
    pub day: u32,
    pub hour: u32,
    pub minute: u32,
}

/// The single campaign row of a campaign database.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Campaign {
    pub id: String,
    pub name: String,
    pub locale: String,
    pub calendar: Calendar,
    pub game_time: GameTime,
    pub weather: Option<String>,
    pub stat_template_id: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

impl Calendar {
    /// Gregorian-like calendar used until the GM configures one (milestone 5).
    pub fn gregorian() -> Self {
        const MONTHS: [(&str, u32); 12] = [
            ("January", 31),
            ("February", 28),
            ("March", 31),
            ("April", 30),
            ("May", 31),
            ("June", 30),
            ("July", 31),
            ("August", 31),
            ("September", 30),
            ("October", 31),
            ("November", 30),
            ("December", 31),
        ];
        const WEEKDAYS: [&str; 7] = [
            "Monday",
            "Tuesday",
            "Wednesday",
            "Thursday",
            "Friday",
            "Saturday",
            "Sunday",
        ];
        Self {
            months: MONTHS
                .iter()
                .map(|(name, days)| Month {
                    name: (*name).into(),
                    days: *days,
                })
                .collect(),
            weekdays: WEEKDAYS.iter().map(|d| (*d).into()).collect(),
            epoch_year: 1,
        }
    }
}

impl GameTime {
    /// Starting date of a new campaign: year 1, January 1st, 08:00.
    pub fn start() -> Self {
        Self {
            year: 1,
            month: 1,
            day: 1,
            hour: 8,
            minute: 0,
        }
    }
}
