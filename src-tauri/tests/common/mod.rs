//! Shared fixtures and builders for the integration tests.
#![allow(dead_code)]

use rstest::fixture;
use taleward_lib::commands::campaign::{create, with_open, AppState};
use taleward_lib::commands::{entities, folders};
use taleward_lib::domain::calendar::GameTime;
use taleward_lib::domain::entity::{
    EmptyData, Entity, EntityData, EntityInput, EntityLink, EntitySummary, EntityType, FactionData,
    ItemData, JournalData, JournalDate, LinkKind, NpcData, PlaceData, QuestData, SpellData,
};
use taleward_lib::domain::event::{EventInput, EventKind};
use taleward_lib::domain::folder::Folder;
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

/// Dumps every row of the tables the core writes, to compare whole states.
pub fn snapshot(state: &AppState) -> String {
    with_open(state, |open| {
        let dump = |sql: &str| -> String {
            open.conn.query_row(sql, [], |r| r.get(0)).unwrap()
        };
        Ok([
            dump("SELECT coalesce(json_group_array(json_array(id, type, name, image_asset_id, body, body_text, data, folder_id, favorite, sort, deleted_at, created_at, updated_at)), '') FROM (SELECT * FROM entities ORDER BY id)"),
            dump("SELECT coalesce(json_group_array(json_array(id, scope, name, parent_id, sort)), '') FROM (SELECT * FROM folders ORDER BY id)"),
            dump("SELECT coalesce(json_group_array(json_array(id, game_date, title, body, kind)), '') FROM (SELECT * FROM events ORDER BY id)"),
            dump("SELECT json_array(calendar, game_time, weather, updated_at) FROM campaign"),
            dump("SELECT coalesce(json_group_array(json_array(from_id, to_id, kind, role, sort)), '') FROM (SELECT * FROM links ORDER BY from_id, to_id, kind)"),
        ]
        .join("\n"))
    })
    .unwrap()
}
