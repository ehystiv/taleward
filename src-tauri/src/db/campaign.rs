use crate::domain::campaign::{Calendar, Campaign, GameTime};
use crate::error::AppError;
use rusqlite::{params, Connection, OptionalExtension};

const NOW: &str = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";

/// Inserts the campaign row with the given id and name and the default calendar and time.
pub fn insert(conn: &Connection, id: &str, name: &str) -> Result<(), AppError> {
    let calendar = serde_json::to_string(&Calendar::gregorian())?;
    let game_time = serde_json::to_string(&GameTime::start())?;
    conn.execute(
        &format!(
            "INSERT INTO campaign (id, name, calendar, game_time, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, {NOW}, {NOW})"
        ),
        params![id, name, calendar, game_time],
    )?;
    Ok(())
}

/// Returns the single campaign row, if any.
pub fn get(conn: &Connection) -> Result<Option<Campaign>, AppError> {
    let row = conn
        .query_row(
            "SELECT id, name, locale, calendar, game_time, weather, created_at, updated_at
             FROM campaign LIMIT 1",
            [],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get(5)?,
                    r.get(6)?,
                    r.get(7)?,
                ))
            },
        )
        .optional()?;
    row.map(
        |(id, name, locale, calendar, game_time, weather, created_at, updated_at)| {
            Ok(Campaign {
                id,
                name,
                locale,
                calendar: serde_json::from_str(&calendar)?,
                game_time: serde_json::from_str(&game_time)?,
                weather,
                created_at,
                updated_at,
            })
        },
    )
    .transpose()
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
        insert(&conn, "id", "Saga").unwrap();
        conn.execute("UPDATE campaign SET calendar = 'nope'", [])
            .unwrap();

        assert!(matches!(get(&conn), Err(AppError::Database(_))));
    }
}
