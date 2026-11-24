use super::calendar::{Calendar, GameTime};
use serde::{Deserialize, Serialize};
use specta::Type;

/// Preset weather of the campaign.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum WeatherKind {
    None,
    Clear,
    Cloudy,
    Rain,
    Storm,
    Fog,
    Snow,
    Wind,
}

/// Current weather: a preset and an optional note; stored as JSON in `campaign.weather`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct Weather {
    pub kind: WeatherKind,
    pub note: Option<String>,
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
    /// Index into `calendar.weekdays` of the current game day.
    pub weekday: u32,
    pub weather: Option<Weather>,
    pub stat_template_id: Option<String>,
    /// Label of the money unit shown next to item values, e.g. "gp".
    pub currency: String,
    pub background_asset_id: Option<String>,
    /// The campaign folder on disk (empty for an in-memory database).
    pub folder: String,
    pub created_at: String,
    pub updated_at: String,
}
