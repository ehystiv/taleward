//! Shared fixtures and builders for the integration tests.
#![allow(dead_code)]

use image::{ImageFormat, RgbImage};
use rstest::fixture;
use taleward_lib::commands::campaign::{create, with_open, AppState};
use taleward_lib::commands::{assets, entities, folders, map_items, maps};
use taleward_lib::domain::calendar::GameTime;
use taleward_lib::domain::entity::BoxColor;
use taleward_lib::domain::entity::{
    EmptyData, Entity, EntityData, EntityInput, EntityLink, EntitySummary, EntityType, FactionData,
    ItemData, JournalData, JournalDate, LinkKind, NpcData, PlaceData, QuestData, SpellData,
    StatValue,
};
use taleward_lib::domain::event::{EventInput, EventKind};
use taleward_lib::domain::folder::Folder;
use taleward_lib::domain::map::{
    Alignment, Map, MapInput, MapKind, MapUpdate, PinInput, PinKind, Token, TokenInput,
};
use taleward_lib::domain::settings::Locale;
use taleward_lib::undo::{redo, undo};
use tempfile::TempDir;

/// An open campaign in a temporary directory.
pub struct World {
    pub state: AppState,
    pub dir: TempDir,
}

#[fixture]
pub fn world() -> World {
    let dir = tempfile::tempdir().unwrap();
    let state = AppState::default();
    create(
        &state,
        &dir.path().join("library"),
        dir.path().to_str().unwrap(),
        "Saga",
        "generic",
        Locale::En,
    )
    .unwrap();
    World { state, dir }
}

impl World {
    pub fn campaign_dir(&self) -> String {
        self.dir.path().join("Saga").to_str().unwrap().into()
    }
}

/// Default (valid) input of an entity of the given type.
pub fn input(entity_type: EntityType, name: &str) -> EntityInput {
    let data = match entity_type {
        EntityType::Quest => EntityData::Quest(QuestData::default()),
        EntityType::Faction => EntityData::Faction(FactionData::default()),
        EntityType::Place => EntityData::Place(PlaceData::default()),
        EntityType::Item => EntityData::Item(ItemData::default()),
        EntityType::Spell => EntityData::Spell(SpellData::default()),
        EntityType::Journal => EntityData::Journal(JournalData {
            date: JournalDate::Game(GameTime::start()),
        }),
        EntityType::Note => EntityData::Note(EmptyData::default()),
        EntityType::Rule => EntityData::Rule(EmptyData::default()),
        _ => EntityData::Npc(NpcData::default()),
    };
    EntityInput {
        entity_type,
        name: name.into(),
        image_asset_id: None,
        folder_id: None,
        favorite: false,
        body: None,
        data,
        links: vec![],
    }
}

pub fn event_input(title: &str) -> EventInput {
    EventInput {
        game_date: GameTime::start(),
        title: title.into(),
        body: None,
        kind: EventKind::Other,
    }
}

pub fn in_folder(mut input: EntityInput, folder_id: &str) -> EntityInput {
    input.folder_id = Some(folder_id.into());
    input
}

pub fn link(to_id: &str, kind: LinkKind, sort: f64) -> EntityLink {
    EntityLink {
        to_id: to_id.into(),
        kind,
        sort,
    }
}

pub fn make(w: &World, entity_type: EntityType, name: &str) -> Entity {
    entities::create(&w.state, input(entity_type, name)).unwrap()
}

pub fn make_in(w: &World, entity_type: EntityType, name: &str, folder_id: &str) -> Entity {
    entities::create(&w.state, in_folder(input(entity_type, name), folder_id)).unwrap()
}

pub fn folder(w: &World, scope: &str, name: &str, parent_id: Option<&str>) -> Folder {
    folders::create(&w.state, scope, name, parent_id.map(Into::into)).unwrap()
}

pub fn names(list: &[EntitySummary]) -> Vec<&str> {
    list.iter().map(|e| e.name.as_str()).collect()
}

pub fn npcs(w: &World, folder_id: Option<&str>) -> Vec<EntitySummary> {
    entities::list(&w.state, EntityType::Npc, folder_id, false).unwrap()
}

/// Every table the core writes: name, columns to dump, ordering.
const TABLES: [(&str, &str, &str); 14] = [
    ("campaign", "id, name, locale, calendar, game_time, weather, stat_template_id, background_asset_id, currency, created_at, updated_at", "id"),
    ("assets", "id, sha256, file_name, mime, width, height, in_collection, created_at, original_name", "id"),
    ("stat_templates", "id, name, fields, system_id, version, author, license, conditions, groups, rarities", "id"),
    ("folders", "id, scope, name, parent_id, sort", "id"),
    ("entities", "id, type, name, image_asset_id, body, body_text, data, folder_id, favorite, sort, deleted_at, created_at, updated_at", "id"),
    ("links", "from_id, to_id, kind, role, sort", "from_id, to_id, kind"),
    ("maps", "id, place_id, kind, is_combat, image_asset_id, width, height, grid, fog_asset_id, viewport, battle_notes, folder_id, sort", "id"),
    ("map_tokens", "id, map_id, entity_id, label, x, y, size, alignment, hp, hp_max, initiative, in_initiative, conditions, hidden", "id"),
    ("map_pins", "id, map_id, x, y, color, label, body, target_entity_id, target_map_id, scale, hidden, kind, icon", "id"),
    ("map_areas", "id, map_id, geometry, body", "id"),
    ("encounters", "map_id, round, active_token_id", "map_id"),
    ("events", "id, game_date, title, body, kind", "id"),
    ("guided_path", "step, data", "step"),
    ("scratchpad", "id, body", "id"),
];

/// Dumps every row of every table the core writes, to compare whole states.
pub fn snapshot(state: &AppState) -> String {
    with_open(state, |open| {
        let dumps = TABLES.map(|(table, columns, order)| {

            let sql = format!(
                "SELECT coalesce(json_group_array(json_array({columns})), '') FROM (SELECT * FROM {table} ORDER BY {order})"
            );
            let dump: String = open.conn.query_row(&sql, [], |r| r.get(0)).unwrap();
            format!("{table}: {dump}")
        });
        Ok(dumps.join("\n"))
    })
    .unwrap()
}

/// Fails with only the table dumps that differ, since a whole snapshot is far too long to read.
pub fn assert_same_snapshot(actual: &str, expected: &str, context: &str) {
    for (a, e) in actual.lines().zip(expected.lines()) {
        assert!(a == e, "{context}:\n  now: {a}\n  was: {e}");
    }
}

/// Runs a write, then checks that undo restores the exact state and redo applies it again.
pub fn assert_undoable(w: &World, write: impl FnOnce()) {
    let initial = snapshot(&w.state);
    write();
    let changed = snapshot(&w.state);
    assert_ne!(changed, initial, "the write changed nothing");

    assert!(undo(&w.state).unwrap());
    assert_same_snapshot(&snapshot(&w.state), &initial, "undo did not restore");

    assert!(redo(&w.state).unwrap());
    assert_same_snapshot(&snapshot(&w.state), &changed, "redo did not reapply");
}

/// Imports a solid image of the given size and returns its asset id; `shade` makes it unique.
pub fn image_asset(w: &World, width: u32, height: u32, shade: u8) -> String {
    let path = w
        .dir
        .path()
        .join(format!("img{shade}_{width}x{height}.png"));
    RgbImage::from_pixel(width, height, image::Rgb([shade, 0, 0]))
        .save_with_format(&path, ImageFormat::Png)
        .unwrap();
    let paths = [path.to_str().unwrap().to_string()];
    assets::import(&w.state, &paths).unwrap().remove(0).asset.id
}

pub fn map_input(asset_id: &str, name: &str) -> MapInput {
    MapInput {
        image_asset_id: asset_id.into(),
        name: Some(name.into()),
        place_id: None,
        kind: MapKind::Interactive,
        is_combat: false,
        folder_id: None,
    }
}

/// A map on a fresh 100x100 image.
pub fn make_map(w: &World, name: &str) -> Map {
    let asset = image_asset(w, 100, 100, 1);
    maps::create(&w.state, map_input(&asset, name)).unwrap()
}

pub fn token_input(entity_id: Option<&str>) -> TokenInput {
    TokenInput {
        entity_id: entity_id.map(Into::into),
        label: None,
        x: 10.0,
        y: 20.0,
        size: 1,
        alignment: Alignment::Neutral,
        hidden: false,
    }
}

pub fn make_token(w: &World, map_id: &str, entity_id: Option<&str>) -> Token {
    map_items::insert_token(&w.state, map_id, token_input(entity_id)).unwrap()
}

pub fn pin_input(kind: PinKind) -> PinInput {
    PinInput {
        kind,
        x: 5.0,
        y: 6.0,
        color: BoxColor::Teal,
        label: None,
        body: None,
        target_entity_id: None,
        target_map_id: None,
        icon: None,
        scale: 1.0,
        hidden: false,
    }
}

/// A combat map on a fresh 100x100 image whose grid cells are 50 px.
pub fn make_combat_map(w: &World, name: &str) -> Map {
    let map = make_map(w, name);
    let update = MapUpdate {
        name: name.into(),
        kind: MapKind::Interactive,
        is_combat: true,
        folder_id: None,
    };
    maps::update(&w.state, &map.id, update).unwrap()
}

/// An NPC with the Generic system's HP and initiative stats.
pub fn make_fighter(w: &World, name: &str, hp: Option<f64>, init: Option<f64>) -> Entity {
    let stat =
        |key: &str, value: Option<f64>| value.map(|v| (key.to_string(), StatValue::Number(v)));
    let mut npc = input(EntityType::Npc, name);
    npc.data = EntityData::Npc(NpcData {
        stats: [stat("hp_max", hp), stat("init", init)]
            .into_iter()
            .flatten()
            .collect(),
        ..NpcData::default()
    });
    entities::create(&w.state, npc).unwrap()
}
