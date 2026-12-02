use crate::domain::system::{default_rarities, GameSystem, StatField, FORMAT, FORMAT_VERSION};
use crate::error::AppError;
use rusqlite::{params, Connection, OptionalExtension};

/// Inserts a copy of a game system as a stat template with the given id.
pub fn insert(conn: &Connection, id: &str, system: &GameSystem) -> Result<(), AppError> {
    conn.execute(
        "INSERT INTO stat_templates (id, name, fields, system_id, version, author, license, conditions, groups, rarities)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            id,
            system.name,
            serde_json::to_string(&system.fields)?,
            system.id,
            system.version,
            system.author,
            system.license,
            serde_json::to_string(&system.conditions)?,
            serde_json::to_string(&system.groups)?,
            serde_json::to_string(&system.rarities)?
        ],
    )?;
    Ok(())
}

/// Returns the fields of a stat template, if it exists.
pub fn fields(conn: &Connection, id: &str) -> Result<Option<Vec<StatField>>, AppError> {
    Ok(system(conn, id)?.map(|s| s.fields))
}

/// Returns a stat template as the game system it was copied from, if it exists.
pub fn system(conn: &Connection, id: &str) -> Result<Option<GameSystem>, AppError> {
    let row = conn
        .query_row(
            "SELECT system_id, name, version, author, license, fields, conditions, groups, rarities FROM stat_templates WHERE id = ?1",
            [id],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                    r.get::<_, String>(7)?,
                    r.get::<_, Option<String>>(8)?,
                ))
            },
        )
        .optional()?;
    row.map(
        |(id, name, version, author, license, fields, conditions, groups, rarities)| {
            let mut system = GameSystem {
                format: FORMAT.into(),
                format_version: FORMAT_VERSION,
                id,
                name,
                version,
                author,
                license,
                fields: serde_json::from_str(&fields)?,
                conditions: serde_json::from_str(&conditions)?,
                groups: serde_json::from_str(&groups)?,
                // NULL predates rarities: the defaults, never written back.
                rarities: match rarities {
                    Some(json) => serde_json::from_str(&json)?,
                    None => default_rarities(),
                },
            };
            // Deterministic on every read, so it is intentionally never written back.
            system.derive_groups();
            Ok(system)
        },
    )
    .transpose()
}

/// Deletes a stat template.
pub fn delete(conn: &Connection, id: &str) -> Result<(), AppError> {
    conn.execute("DELETE FROM stat_templates WHERE id = ?1", [id])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::domain::entity::BoxColor;
    use crate::domain::system::{built_in_systems, SystemRarity};
    use rstest::rstest;

    #[test]
    fn inserted_system_round_trips() {
        let conn = open_in_memory().unwrap();
        let dnd = built_in_systems().remove(1);

        insert(&conn, "t1", &dnd).unwrap();

        assert_eq!(system(&conn, "t1").unwrap(), Some(dnd.clone()));
        assert_eq!(fields(&conn, "t1").unwrap(), Some(dnd.fields));
        assert_eq!(system(&conn, "missing").unwrap(), None);
    }

    #[test]
    fn delete_removes_the_template() {
        let conn = open_in_memory().unwrap();
        insert(&conn, "t1", &built_in_systems()[0]).unwrap();

        delete(&conn, "t1").unwrap();

        assert_eq!(system(&conn, "t1").unwrap(), None);
    }

    #[test]
    fn inserted_system_keeps_its_groups() {
        let conn = open_in_memory().unwrap();
        let dnd = built_in_systems().remove(1);
        assert!(!dnd.groups.is_empty());

        insert(&conn, "t1", &dnd).unwrap();

        assert_eq!(system(&conn, "t1").unwrap().unwrap().groups, dnd.groups);
    }

    #[test]
    fn old_rows_get_groups_derived_from_field_labels() {
        let conn = open_in_memory().unwrap();
        conn.execute(
            "INSERT INTO stat_templates (id, name, fields, groups) VALUES ('t', 'T', ?1, '[]')",
            [
                r#"[{"key":"str","label":"Str","type":"number","group":"Core Stats"},
                 {"key":"x","label":"X","type":"text"}]"#,
            ],
        )
        .unwrap();

        let system = system(&conn, "t").unwrap().unwrap();

        assert_eq!(system.groups.len(), 1);
        assert_eq!(system.groups[0].id, "core-stats");
        assert_eq!(system.groups[0].label, "Core Stats");
        let groups: Vec<_> = system.fields.iter().map(|f| f.group.as_deref()).collect();
        assert_eq!(groups, [Some("core-stats"), None]);
    }

    fn with_rarities(rarities: Vec<SystemRarity>) -> GameSystem {
        GameSystem {
            rarities,
            ..built_in_systems().remove(0)
        }
    }

    #[rstest]
    #[case::custom(vec![
        SystemRarity { key: "mythic".into(), label: "Mythic".into(), color: BoxColor::Teal },
        SystemRarity { key: "junk".into(), label: "Junk".into(), color: BoxColor::Rose },
    ])]
    #[case::none(vec![])]
    fn rarities_round_trip_in_order(#[case] rarities: Vec<SystemRarity>) {
        let conn = open_in_memory().unwrap();

        insert(&conn, "t1", &with_rarities(rarities.clone())).unwrap();

        assert_eq!(system(&conn, "t1").unwrap().unwrap().rarities, rarities);
    }

    #[test]
    fn a_row_without_stored_rarities_reads_the_defaults() {
        let conn = open_in_memory().unwrap();
        conn.execute(
            "INSERT INTO stat_templates (id, name, fields) VALUES ('t', 'T', '[]')",
            [],
        )
        .unwrap();

        let rarities = system(&conn, "t").unwrap().unwrap().rarities;

        let keys: Vec<_> = rarities.iter().map(|r| r.key.as_str()).collect();
        assert_eq!(
            keys,
            [
                "common",
                "uncommon",
                "rare",
                "very_rare",
                "legendary",
                "artifact"
            ]
        );
    }
}
