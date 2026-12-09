use crate::domain::calendar::{Calendar, GameTime};
use crate::domain::campaign::Campaign;
use crate::domain::settings::Locale;
use crate::error::AppError;
use rusqlite::{params, Connection, OptionalExtension};
use std::path::Path;

const NOW: &str = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";

/// Inserts the campaign row with the default calendar (named in `locale`) and time, linked to a
/// stat template.
pub fn insert(
    conn: &Connection,
    id: &str,
    name: &str,
    stat_template_id: &str,
    locale: Locale,
) -> Result<(), AppError> {
    let calendar = serde_json::to_string(&Calendar::gregorian(locale))?;
    let game_time = serde_json::to_string(&GameTime::start())?;
    conn.execute(
        &format!(
            "INSERT INTO campaign (id, name, calendar, game_time, stat_template_id, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, {NOW}, {NOW})"
        ),
        params![id, name, calendar, game_time, stat_template_id],
    )?;
    Ok(())
}

/// Points the campaign at another stat template.
pub fn set_stat_template(conn: &Connection, stat_template_id: &str) -> Result<(), AppError> {
    conn.execute(
        &format!("UPDATE campaign SET stat_template_id = ?1, updated_at = {NOW}"),
        [stat_template_id],
    )?;
    Ok(())
}

/// Returns the single campaign row, if any.
pub fn get(conn: &Connection) -> Result<Option<Campaign>, AppError> {
    let row = conn
        .query_row(
            "SELECT id, name, locale, calendar, game_time, weather, stat_template_id, currency, background_asset_id, created_at, updated_at
             FROM campaign LIMIT 1",
            [],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, Option<String>>(5)?,
                    r.get(6)?,
                    r.get(7)?,
                    r.get(8)?,
                    r.get(9)?,
                    r.get(10)?,
                ))
            },
        )
        .optional()?;
    row.map(
        |(
            id,
            name,
            locale,
            calendar,
            game_time,
            weather,
            stat_template_id,
            currency,
            background_asset_id,
            created_at,
            updated_at,
        )| {
            let calendar: Calendar = serde_json::from_str(&calendar)?;
            let game_time: GameTime = serde_json::from_str(&game_time)?;
            Ok(Campaign {
                id,
                name,
                locale,
                weekday: calendar.weekday(&game_time),
                calendar,
                game_time,
                weather: weather.map(|w| serde_json::from_str(&w)).transpose()?,
                stat_template_id,
                currency,
                background_asset_id,
                folder: conn
                    .path()
                    .map(Path::new)
                    .and_then(Path::parent)
                    .map(|p| p.to_string_lossy().into_owned())
                    .unwrap_or_default(),
                created_at,
                updated_at,
            })
        },
    )
    .transpose()
}

/// The campaign calendar.
pub fn calendar(conn: &Connection) -> Result<Calendar, AppError> {
    Ok(get(conn)?.ok_or(AppError::NotACampaign)?.calendar)
}

/// Writes the editable fields (name, calendar, time, weather, currency, background) and
/// `updated_at`; also used by undo.
pub fn save(conn: &Connection, c: &Campaign) -> Result<(), AppError> {
    let weather = c.weather.as_ref().map(serde_json::to_string).transpose()?;
    conn.execute(
        "UPDATE campaign SET name = ?1, calendar = ?2, game_time = ?3, weather = ?4, currency = ?5,
           background_asset_id = ?6, updated_at = ?7",
        params![
            c.name,
            serde_json::to_string(&c.calendar)?,
            serde_json::to_string(&c.game_time)?,
            weather,
            c.currency,
            c.background_asset_id,
            c.updated_at
        ],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    #[test]
    fn get_is_none_without_row() {
        assert_eq!(get(&open_in_memory().unwrap()).unwrap(), None);
    }

    #[test]
    fn get_fails_on_corrupt_json() {
        let conn = open_in_memory().unwrap();
        insert(&conn, "id", "Saga", "t", Locale::En).unwrap();
        conn.execute("UPDATE campaign SET calendar = 'nope'", [])
            .unwrap();

        assert!(matches!(get(&conn), Err(AppError::Database(_))));
    }
}
