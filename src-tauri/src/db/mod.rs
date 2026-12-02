pub mod assets;
pub mod campaign;
pub mod check;
pub mod dashboard;
pub mod encounters;
pub mod entities;
pub mod events;
pub mod fog;
pub mod folders;
pub mod guided_path;
pub mod links;
pub mod map_items;
pub mod maps;
pub mod scratchpad;
pub mod search;
pub mod stat_templates;

use crate::error::AppError;
use rusqlite::Connection;
use rusqlite_migration::{Migrations, M};
use std::path::Path;
use std::sync::LazyLock;

/// Forward-only migrations, in order; never edit a released one.
pub static MIGRATIONS: LazyLock<Migrations<'static>> = LazyLock::new(|| {
    Migrations::new(vec![
        M::up(include_str!("../../migrations/0001_init.sql")),
        M::up(include_str!("../../migrations/0002_stat_template_meta.sql")),
        M::up(include_str!("../../migrations/0003_map_pin_links.sql")),
        M::up(include_str!(
            "../../migrations/0004_asset_original_name.sql"
        )),
        M::up(include_str!("../../migrations/0005_combat.sql")),
        M::up(include_str!("../../migrations/0006_currency.sql")),
        M::up(include_str!("../../migrations/0007_template_groups.sql")),
        M::up(include_str!("../../migrations/0008_template_rarities.sql")),
    ])
});

/// Generates a new UUID v7 id.
pub fn new_id() -> String {
    uuid::Uuid::now_v7().to_string()
}

/// Current UTC time as an ISO 8601 string, from SQLite so all timestamps share one format.
pub fn now(conn: &Connection) -> Result<String, AppError> {
    Ok(
        conn.query_row("SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now')", [], |r| {
            r.get(0)
        })?,
    )
}

/// Opens (or creates) the database at `path` and migrates it to the latest version.
pub fn open(path: &Path) -> Result<Connection, AppError> {
    prepare(Connection::open(path)?)
}

/// Opens an in-memory database, fully migrated; used by tests.
pub fn open_in_memory() -> Result<Connection, AppError> {
    prepare(Connection::open_in_memory()?)
}

/// Writes a consistent copy of the database to `dest`, which must not exist yet.
pub fn snapshot(conn: &Connection, dest: &Path) -> Result<(), AppError> {
    let dest = dest
        .to_str()
        .ok_or_else(|| AppError::Io("the path is not valid UTF-8".into()))?;
    conn.execute("VACUUM INTO ?1", [dest])?;
    Ok(())
}

/// An in-memory database migrated to `version` only; used to compare schemas.
pub(crate) fn open_in_memory_at(version: usize) -> Result<Connection, AppError> {
    let mut conn = Connection::open_in_memory()?;
    MIGRATIONS.to_version(&mut conn, version)?;
    Ok(conn)
}

fn prepare(mut conn: Connection) -> Result<Connection, AppError> {
    // Off by default in SQLite; the schema relies on cascades.
    conn.pragma_update(None, "foreign_keys", "ON")?;
    MIGRATIONS.to_latest(&mut conn)?;
    Ok(conn)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::stat_templates;
    use crate::domain::entity::{EntityData, EntityType};
    use rstest::{fixture, rstest};

    #[fixture]
    pub fn conn() -> Connection {
        open_in_memory().unwrap()
    }

    fn exec(conn: &Connection, sql: &str) -> rusqlite::Result<usize> {
        conn.execute(sql, [])
    }

    fn fts_hits(conn: &Connection, word: &str) -> i64 {
        conn.query_row(
            "SELECT count(*) FROM entities_fts WHERE entities_fts MATCH ?1",
            [word],
            |r| r.get(0),
        )
        .unwrap()
    }

    const NPC: &str = "INSERT INTO entities (id, type, name, body_text, created_at, updated_at)
        VALUES ('a', 'npc', 'Aria', 'loves dragons', 'now', 'now')";

    #[rstest]
    fn snapshot_copies_the_data_to_a_new_file(conn: Connection) {
        exec(&conn, NPC).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let dest = dir.path().join("copy.sqlite");

        snapshot(&conn, &dest).unwrap();

        let copy = open(&dest).unwrap();
        let name: String = copy
            .query_row("SELECT name FROM entities", [], |r| r.get(0))
            .unwrap();
        assert_eq!(name, "Aria");
    }

    #[rstest]
    fn snapshot_refuses_an_existing_file(conn: Connection) {
        let dir = tempfile::tempdir().unwrap();
        let dest = dir.path().join("copy.sqlite");
        std::fs::write(&dest, vec![1u8; 4096]).unwrap();

        assert!(snapshot(&conn, &dest).is_err());
    }

    #[test]
    fn migrations_are_valid() {
        MIGRATIONS.validate().unwrap();
    }

    #[rstest]
    fn migrations_apply_on_empty_db(conn: Connection) {
        let tables: i64 = conn
            .query_row(
                "SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name = 'campaign'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(tables, 1);
    }

    #[rstest]
    #[case::bad_entity_type(
        "INSERT INTO entities (id, type, name, created_at, updated_at) VALUES ('a','dragon','x','n','n')"
    )]
    #[case::bad_link_kind("INSERT INTO links (from_id, to_id, kind) VALUES ('a','a','friend')")]
    fn check_constraints_reject_invalid_values(conn: Connection, #[case] sql: &str) {
        exec(&conn, NPC).unwrap();
        assert!(exec(&conn, sql).is_err());
    }

    #[rstest]
    fn assets_without_an_original_name_are_still_valid(conn: Connection) {
        exec(&conn, "INSERT INTO assets (id, sha256, file_name, mime, created_at) VALUES ('i','h','f','image/png','n')").unwrap();
        let name: Option<String> = conn
            .query_row("SELECT original_name FROM assets", [], |r| r.get(0))
            .unwrap();
        assert_eq!(name, None);
    }

    #[rstest]
    fn existing_stat_templates_start_without_conditions(conn: Connection) {
        exec(
            &conn,
            "INSERT INTO stat_templates (id, name, fields) VALUES ('t','T','[]')",
        )
        .unwrap();
        let conditions: String = conn
            .query_row("SELECT conditions FROM stat_templates", [], |r| r.get(0))
            .unwrap();
        assert_eq!(conditions, "[]");
    }

    #[rstest]
    fn existing_stat_templates_start_without_groups(conn: Connection) {
        exec(
            &conn,
            "INSERT INTO stat_templates (id, name, fields) VALUES ('t','T','[]')",
        )
        .unwrap();
        let groups: String = conn
            .query_row("SELECT groups FROM stat_templates", [], |r| r.get(0))
            .unwrap();
        assert_eq!(groups, "[]");
    }

    #[test]
    fn upgrading_from_0006_derives_groups_from_old_field_labels() {
        let mut conn = open_in_memory_at(6).unwrap();
        conn.execute(
            "INSERT INTO stat_templates (id, name, fields) VALUES ('t','T',?1)",
            [
                r#"[{"key":"str","label":"STR","type":"number","group":"Abilities"},
                 {"key":"hp","label":"HP","type":"number"}]"#,
            ],
        )
        .unwrap();

        MIGRATIONS.to_latest(&mut conn).unwrap();

        let system = stat_templates::system(&conn, "t").unwrap().unwrap();
        assert_eq!(system.groups.len(), 1);
        assert_eq!(system.groups[0].id, "abilities");
        assert_eq!(system.groups[0].label, "Abilities");
        assert_eq!(system.fields[0].group.as_deref(), Some("abilities"));
        assert_eq!(system.fields[1].group, None);
    }

    #[test]
    fn existing_stat_templates_start_without_rarities() {
        let mut conn = open_in_memory_at(7).unwrap();
        conn.execute(
            "INSERT INTO stat_templates (id, name, fields) VALUES ('t','T','[]')",
            [],
        )
        .unwrap();

        MIGRATIONS.to_latest(&mut conn).unwrap();

        let rarities: Option<String> = conn
            .query_row("SELECT rarities FROM stat_templates", [], |r| r.get(0))
            .unwrap();
        assert_eq!(rarities, None);
    }

    #[test]
    fn upgrading_from_0007_gives_existing_templates_the_default_rarities() {
        let mut conn = open_in_memory_at(7).unwrap();
        conn.execute(
            "INSERT INTO stat_templates (id, name, fields) VALUES ('t','T','[]')",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO entities (id, type, name, data, created_at, updated_at)
             VALUES ('i', 'item', 'Lamp', '{\"rarity\":\"very_rare\"}', 'now', 'now')",
            [],
        )
        .unwrap();

        MIGRATIONS.to_latest(&mut conn).unwrap();

        let system = stat_templates::system(&conn, "t").unwrap().unwrap();
        let keys: Vec<_> = system.rarities.iter().map(|r| r.key.as_str()).collect();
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
        let data: String = conn
            .query_row("SELECT data FROM entities WHERE id = 'i'", [], |r| r.get(0))
            .unwrap();
        let item = EntityData::from_json(EntityType::Item, &data).unwrap();
        assert!(matches!(item, EntityData::Item(i) if i.rarity.as_deref() == Some("very_rare")));
    }

    #[rstest]
    fn campaigns_start_with_the_gp_currency(conn: Connection) {
        exec(&conn, "INSERT INTO campaign (id, name, calendar, game_time, created_at, updated_at) VALUES ('c','Saga','{}','{}','n','n')").unwrap();
        let currency: String = conn
            .query_row("SELECT currency FROM campaign", [], |r| r.get(0))
            .unwrap();
        assert_eq!(currency, "gp");
    }

    #[rstest]
    fn only_one_world_map_is_allowed(conn: Connection) {
        exec(&conn, NPC).unwrap();
        exec(&conn, "INSERT INTO assets (id, sha256, file_name, mime, created_at) VALUES ('i','h','f','image/png','n')").unwrap();
        let map = |id: &str| {
            format!(
                "INSERT INTO maps (id, place_id, kind, image_asset_id, width, height, grid)
                 VALUES ('{id}','a','world','i',1,1,'{{}}')"
            )
        };
        exec(&conn, &map("m1")).unwrap();
        assert!(exec(&conn, &map("m2")).is_err());
    }

    #[rstest]
    fn existing_pins_become_plain_pins_and_kind_is_checked(conn: Connection) {
        exec(&conn, NPC).unwrap();
        exec(&conn, "INSERT INTO assets (id, sha256, file_name, mime, created_at) VALUES ('i','h','f','image/png','n')").unwrap();
        exec(&conn, "INSERT INTO maps (id, place_id, kind, image_asset_id, width, height, grid) VALUES ('m','a','interactive','i',1,1,'{}')").unwrap();
        let pin = |kind: &str| {
            format!(
                "INSERT INTO map_pins (id, map_id, x, y, color) VALUES ('{kind}','m',0,0,'blue')"
            )
        };
        exec(&conn, &pin("p")).unwrap();
        let kind: String = conn
            .query_row("SELECT kind FROM map_pins", [], |r| r.get(0))
            .unwrap();
        assert_eq!(kind, "pin");
        let bad = "INSERT INTO map_pins (id, map_id, x, y, color, kind) VALUES ('q','m',0,0,'blue','door')";
        assert!(exec(&conn, bad).is_err());
    }

    #[rstest]
    fn deleting_an_entity_cascades_its_links(conn: Connection) {
        exec(&conn, NPC).unwrap();
        exec(&conn, "INSERT INTO entities (id, type, name, created_at, updated_at) VALUES ('b','place','Inn','n','n')").unwrap();
        exec(
            &conn,
            "INSERT INTO links (from_id, to_id, kind) VALUES ('a','b','located_in')",
        )
        .unwrap();

        exec(&conn, "DELETE FROM entities WHERE id = 'b'").unwrap();

        let left: i64 = conn
            .query_row("SELECT count(*) FROM links", [], |r| r.get(0))
            .unwrap();
        assert_eq!(left, 0);
    }

    #[rstest]
    fn fts_follows_insert_update_and_delete(conn: Connection) {
        exec(&conn, NPC).unwrap();
        assert_eq!(fts_hits(&conn, "dragons"), 1);

        exec(
            &conn,
            "UPDATE entities SET body_text = 'hates owls' WHERE id = 'a'",
        )
        .unwrap();
        assert_eq!(fts_hits(&conn, "dragons"), 0);
        assert_eq!(fts_hits(&conn, "owls"), 1);

        exec(&conn, "DELETE FROM entities WHERE id = 'a'").unwrap();
        assert_eq!(fts_hits(&conn, "owls"), 0);
    }
}
