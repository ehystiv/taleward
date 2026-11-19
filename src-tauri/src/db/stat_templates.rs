use crate::domain::system::StatField;
use crate::error::AppError;
use rusqlite::{params, Connection};

/// Inserts a stat template with the given id, name and fields.
pub fn insert(
    conn: &Connection,
    id: &str,
    name: &str,
    fields: &[StatField],
) -> Result<(), AppError> {
    conn.execute(
        "INSERT INTO stat_templates (id, name, fields) VALUES (?1, ?2, ?3)",
        params![id, name, serde_json::to_string(fields)?],
    )?;
    Ok(())
}

/// Returns the fields of a stat template, if it exists.
pub fn fields(conn: &Connection, id: &str) -> Result<Option<Vec<StatField>>, AppError> {
    use rusqlite::OptionalExtension;
    let json: Option<String> = conn
        .query_row(
            "SELECT fields FROM stat_templates WHERE id = ?1",
            [id],
            |r| r.get(0),
        )
        .optional()?;
    Ok(json.map(|j| serde_json::from_str(&j)).transpose()?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::domain::system::built_in_systems;

    #[test]
    fn inserted_fields_round_trip() {
        let conn = open_in_memory().unwrap();
        let system = &built_in_systems()[1];

        insert(&conn, "t1", &system.name, &system.fields).unwrap();

        assert_eq!(fields(&conn, "t1").unwrap(), Some(system.fields.clone()));
        assert_eq!(fields(&conn, "missing").unwrap(), None);
    }
}
