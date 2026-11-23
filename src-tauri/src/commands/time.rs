use crate::commands::campaign::{with_open, AppState};
use crate::db;
use crate::domain::calendar::{Calendar, GameTime};
use crate::domain::campaign::{Campaign, Weather};
use crate::error::AppError;
use tauri::State;

/// Edits the clock fields of the campaign in one undo step and returns the updated campaign.
fn edit(
    state: &AppState,
    change: impl FnOnce(&mut Campaign) -> Result<(), AppError>,
) -> Result<Campaign, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            rec.track_campaign(tx)?;
            let mut campaign = db::campaign::get(tx)?.ok_or(AppError::NotACampaign)?;
            change(&mut campaign)?;
            campaign.updated_at = db::now(tx)?;
            db::campaign::save(tx, &campaign)?;
            db::campaign::get(tx)?.ok_or(AppError::NotACampaign)
        })
    })
}

/// Sets the current in-game date and time.
pub fn set_time(state: &AppState, time: GameTime) -> Result<Campaign, AppError> {
    edit(state, |c| {
        c.calendar.validate_time(&time)?;
        c.game_time = time;
        Ok(())
    })
}

/// Moves the in-game time forward.
pub fn advance(state: &AppState, minutes: u32) -> Result<Campaign, AppError> {
    edit(state, |c| {
        c.game_time = c.calendar.advance(&c.game_time, minutes)?;
        Ok(())
    })
}

/// Sets the weather; `None` clears it. A blank note is dropped.
pub fn set_weather_to(state: &AppState, weather: Option<Weather>) -> Result<Campaign, AppError> {
    edit(state, |c| {
        c.weather = weather.map(|w| Weather {
            note: w.note.filter(|n| !n.trim().is_empty()),
            ..w
        });
        Ok(())
    })
}

/// Replaces the calendar and clamps the current time into it. Dates already stored in events
/// and journal entries are kept as they are.
pub fn set_calendar_to(state: &AppState, calendar: Calendar) -> Result<Campaign, AppError> {
    calendar.validate()?;
    edit(state, |c| {
        c.game_time = calendar.clamp(c.game_time);
        c.calendar = calendar;
        Ok(())
    })
}

/// Sets the current in-game date and time.
#[tauri::command]
#[specta::specta]
pub fn set_game_time(state: State<'_, AppState>, time: GameTime) -> Result<Campaign, AppError> {
    set_time(&state, time)
}

/// Advances the in-game time by a number of minutes.
#[tauri::command]
#[specta::specta]
pub fn advance_time(state: State<'_, AppState>, minutes: u32) -> Result<Campaign, AppError> {
    advance(&state, minutes)
}

/// Sets or clears the weather.
#[tauri::command]
#[specta::specta]
pub fn set_weather(
    state: State<'_, AppState>,
    weather: Option<Weather>,
) -> Result<Campaign, AppError> {
    set_weather_to(&state, weather)
}

/// Replaces the calendar of the campaign.
#[tauri::command]
#[specta::specta]
pub fn set_calendar(state: State<'_, AppState>, calendar: Calendar) -> Result<Campaign, AppError> {
    set_calendar_to(&state, calendar)
}
