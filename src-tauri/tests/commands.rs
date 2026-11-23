//! The `#[tauri::command]` wrappers, called through a mock app with managed state.
mod common;

use common::{event_input, input};
use rstest::{fixture, rstest};
use std::fs;
use taleward_lib::commands::assets::{import_images, list_assets};
use taleward_lib::commands::campaign::{
    close_campaign, create_campaign, get_campaign, open_campaign, AppState,
};
use taleward_lib::commands::entities::{
    create_entity, duplicate_entity, get_entity, list_entities, move_entity, set_favorite,
    update_entity,
};
use taleward_lib::commands::events::{
    create_event, delete_event, journal_timeline, list_events, update_event,
};
use taleward_lib::commands::folders::{
    create_folder, delete_folder, list_folders, move_folder, rename_folder,
};
use taleward_lib::commands::systems::{
    duplicate_system, export_system, get_campaign_system, get_system, import_system, list_systems,
    preview_system_switch, remove_system, save_system, switch_campaign_system, LibraryDir,
};
use taleward_lib::commands::time::{advance_time, set_calendar, set_game_time, set_weather};
use taleward_lib::commands::trash::{
    empty_trash, list_trash, purge_entity, restore_entity, trash_entity,
};
use taleward_lib::domain::asset::AssetFilter;
use taleward_lib::domain::calendar::{Calendar, GameTime};
use taleward_lib::domain::campaign::{Campaign, Weather, WeatherKind};
use taleward_lib::domain::entity::{Entity, EntityType};
use taleward_lib::domain::folder::Folder;
use taleward_lib::domain::system::{GameSystem, SystemOrigin};
use taleward_lib::error::AppError;
use tauri::test::{mock_app, MockRuntime};
use tauri::{App, Manager, State};
use tempfile::TempDir;

/// A mock app with managed `AppState` and `LibraryDir`, and a scratch folder.
struct Mock {
    app: App<MockRuntime>,
    dir: TempDir,
}

#[fixture]
fn mock() -> Mock {
    let dir = tempfile::tempdir().unwrap();
    let app = mock_app();
    app.manage(AppState::default());
    app.manage(LibraryDir(dir.path().join("library")));
    Mock { app, dir }
}

impl Mock {
    fn st(&self) -> State<'_, AppState> {
        self.app.state()
    }

    fn lib(&self) -> State<'_, LibraryDir> {
        self.app.state()
    }

    fn path(&self, name: &str) -> String {
        self.dir.path().join(name).to_str().unwrap().into()
    }

    /// Creates the campaign "Saga" with the generic system, through the wrapper.
    fn open(&self) -> Campaign {
        create_campaign(
            self.app.handle().clone(),
            self.lib(),
            self.st(),
            self.dir.path().to_str().unwrap().into(),
            "Saga".into(),
            "generic".into(),
        )
        .unwrap()
    }

    fn npc(&self, name: &str) -> Entity {
        create_entity(self.st(), input(EntityType::Npc, name)).unwrap()
    }

    fn folder(&self, name: &str) -> Folder {
        create_folder(self.st(), "npc".into(), name.into(), None).unwrap()
    }

    /// Writes a copy of the generic system under another id and returns its file path.
    fn system_file(&self, id: &str) -> (String, GameSystem) {
        let mut system = get_system(self.lib(), "generic".into()).unwrap();
        system.id = id.into();
        system.name = id.into();
        let path = self.path(&format!("{id}.json"));
        fs::write(&path, serde_json::to_string(&system).unwrap()).unwrap();
        (path, system)
    }
}

// Campaign

#[rstest]
fn campaign_wrappers_create_close_and_reopen(mock: Mock) {
    assert!(get_campaign(mock.st()).unwrap().is_none());

    let created = mock.open();
    assert_eq!(get_campaign(mock.st()).unwrap().unwrap().id, created.id);
    close_campaign(mock.st()).unwrap();
    assert!(get_campaign(mock.st()).unwrap().is_none());
    let reopened = open_campaign(mock.app.handle().clone(), mock.st(), mock.path("Saga")).unwrap();

    assert_eq!(reopened.id, created.id);
}

#[rstest]
fn open_campaign_rejects_a_folder_that_is_not_a_campaign(mock: Mock) {
    let err = open_campaign(mock.app.handle().clone(), mock.st(), mock.path("nothing"));

    assert_eq!(err.unwrap_err(), AppError::NotACampaign);
}

// Systems

#[rstest]
fn system_library_wrappers_import_duplicate_export_save_and_remove(mock: Mock) {
    let (file, system) = mock.system_file("homebrew");

    let imported = import_system(mock.lib(), file).unwrap();
    assert!(!imported.replaced);
    assert_eq!(get_system(mock.lib(), "homebrew".into()).unwrap(), system);
    let listed = list_systems(mock.lib()).unwrap().systems;
    assert_eq!(
        listed.iter().map(|s| s.origin).collect::<Vec<_>>(),
        [
            SystemOrigin::BuiltIn,
            SystemOrigin::BuiltIn,
            SystemOrigin::Library
        ]
    );

    let copy = duplicate_system(mock.lib(), "dnd5e".into(), "copy".into(), "Copy".into()).unwrap();
    assert_eq!(copy.name, "Copy");
    let renamed = GameSystem {
        name: "Renamed".into(),
        ..copy
    };
    save_system(mock.lib(), renamed).unwrap();
    assert_eq!(
        get_system(mock.lib(), "copy".into()).unwrap().name,
        "Renamed"
    );
    let dest = mock.path("out.json");
    export_system(mock.lib(), "copy".into(), dest.clone()).unwrap();
    assert!(fs::read_to_string(dest).unwrap().contains("Renamed"));

    remove_system(mock.lib(), "copy".into()).unwrap();
    assert_eq!(
        get_system(mock.lib(), "copy".into()).unwrap_err(),
        AppError::UnknownSystem
    );
}

#[rstest]
fn built_in_systems_are_read_only(mock: Mock) {
    let err = remove_system(mock.lib(), "generic".into()).unwrap_err();

    assert_eq!(err, AppError::ReadOnlySystem);
}

#[rstest]
fn campaign_system_wrappers_preview_and_switch(mock: Mock) {
    mock.open();

    let preview = preview_system_switch(mock.lib(), mock.st(), "dnd5e".into()).unwrap();
    let switched = switch_campaign_system(mock.lib(), mock.st(), "dnd5e".into()).unwrap();

    assert!(!preview.added.is_empty());
    assert_ne!(switched.stat_template_id, None);
    let current = get_campaign_system(mock.st()).unwrap();
    assert_eq!(current.id, "dnd5e");
}

// Entities

#[rstest]
fn entity_wrappers_create_read_update_favorite_and_duplicate(mock: Mock) {
    mock.open();

    let aria = mock.npc("Aria");
    assert_eq!(get_entity(mock.st(), aria.id.clone()).unwrap().name, "Aria");
    update_entity(
        mock.st(),
        aria.id.clone(),
        input(EntityType::Npc, "Aria II"),
    )
    .unwrap();
    let starred = set_favorite(mock.st(), aria.id.clone(), true).unwrap();
    let copy = duplicate_entity(mock.st(), aria.id.clone()).unwrap();

    assert_eq!((starred.name.as_str(), starred.favorite), ("Aria II", true));
    assert_ne!(copy.id, aria.id);
    let listed = list_entities(mock.st(), EntityType::Npc, None, false).unwrap();
    assert_eq!(listed.len(), 2);
}

#[rstest]
fn move_entity_wrapper_changes_folder_and_order(mock: Mock) {
    mock.open();
    let folder = mock.folder("Court");
    let (a, b) = (mock.npc("A"), mock.npc("B"));

    let moved = move_entity(mock.st(), b.id.clone(), Some(folder.id.clone()), None, None).unwrap();
    let in_folder = list_entities(mock.st(), EntityType::Npc, Some(folder.id), false).unwrap();

    assert_eq!(moved.folder_id, in_folder[0].folder_id);
    assert_eq!(in_folder.len(), 1);
    assert_eq!(in_folder[0].id, b.id);
    assert_eq!(get_entity(mock.st(), a.id).unwrap().folder_id, None);
}

// Folders

#[rstest]
fn folder_wrappers_create_rename_move_and_delete(mock: Mock) {
    mock.open();

    let (a, b) = (mock.folder("A"), mock.folder("B"));
    let renamed = rename_folder(mock.st(), b.id.clone(), "Renamed".into()).unwrap();
    let moved = move_folder(mock.st(), b.id.clone(), Some(a.id.clone()), None, None).unwrap();
    assert_eq!(renamed.name, "Renamed");
    assert_eq!(moved.parent_id.as_deref(), Some(a.id.as_str()));
    assert_eq!(list_folders(mock.st(), "npc".into()).unwrap().len(), 2);

    delete_folder(mock.st(), b.id).unwrap();

    assert_eq!(list_folders(mock.st(), "npc".into()).unwrap().len(), 1);
}

// Trash

#[rstest]
fn trash_wrappers_trash_restore_purge_and_empty(mock: Mock) {
    mock.open();
    let (a, b, c) = (mock.npc("A"), mock.npc("B"), mock.npc("C"));

    trash_entity(mock.st(), a.id.clone()).unwrap();
    trash_entity(mock.st(), b.id.clone()).unwrap();
    trash_entity(mock.st(), c.id.clone()).unwrap();
    assert_eq!(
        list_trash(mock.st(), Some(EntityType::Npc)).unwrap().len(),
        3
    );
    assert_eq!(
        list_trash(mock.st(), Some(EntityType::Place))
            .unwrap()
            .len(),
        0
    );
    let restored = restore_entity(mock.st(), a.id.clone()).unwrap();
    purge_entity(mock.st(), b.id).unwrap();
    let emptied = empty_trash(mock.st()).unwrap();

    assert_eq!(restored.deleted_at, None);
    assert_eq!(emptied, 1);
    assert!(list_trash(mock.st(), None).unwrap().is_empty());
    assert_eq!(get_entity(mock.st(), a.id).unwrap().name, "A");
}

// Assets

#[rstest]
fn time_wrappers_change_the_clock_and_weather(mock: Mock) {
    mock.open();

    let advanced = advance_time(mock.st(), 1440).unwrap();
    let weather = Weather {
        kind: WeatherKind::Fog,
        note: None,
    };
    let foggy = set_weather(mock.st(), Some(weather.clone())).unwrap();
    let moved = set_game_time(mock.st(), GameTime::start()).unwrap();
    let mut calendar = Calendar::gregorian();
    calendar.epoch_year = 5;
    let recalendared = set_calendar(mock.st(), calendar).unwrap();

    assert_eq!(advanced.game_time.day, 2);
    assert_eq!(foggy.weather, Some(weather));
    assert_eq!(moved.game_time, GameTime::start());
    assert_eq!(recalendared.calendar.epoch_year, 5);
}

#[rstest]
fn event_wrappers_create_update_list_delete_and_build_the_timeline(mock: Mock) {
    mock.open();

    let event = create_event(mock.st(), event_input("Feast")).unwrap();
    let renamed = update_event(mock.st(), event.id.clone(), event_input("Banquet")).unwrap();
    let timeline = journal_timeline(mock.st()).unwrap();
    delete_event(mock.st(), event.id).unwrap();

    assert_eq!(renamed.title, "Banquet");
    assert_eq!(timeline.len(), 1);
    assert!(list_events(mock.st()).unwrap().is_empty());
}

#[rstest]
fn asset_wrappers_import_and_list(mock: Mock) {
    mock.open();
    let picture = mock.path("a.png");
    image::RgbImage::new(8, 8).save(&picture).unwrap();

    let imported = import_images(mock.st(), vec![picture]).unwrap();

    let all = list_assets(mock.st(), AssetFilter::All).unwrap();
    assert_eq!(all[0].id, imported[0].asset.id);
    assert_eq!(
        list_assets(mock.st(), AssetFilter::Unused).unwrap().len(),
        1
    );
}

// Without an open campaign

#[rstest]
#[case::get_campaign_system(|m: &Mock| get_campaign_system(m.st()).map(drop))]
#[case::preview_system_switch(|m: &Mock| preview_system_switch(m.lib(), m.st(), "dnd5e".into()).map(drop))]
#[case::switch_campaign_system(|m: &Mock| switch_campaign_system(m.lib(), m.st(), "dnd5e".into()).map(drop))]
#[case::list_entities(|m: &Mock| list_entities(m.st(), EntityType::Npc, None, false).map(drop))]
#[case::get_entity(|m: &Mock| get_entity(m.st(), "x".into()).map(drop))]
#[case::create_entity(|m: &Mock| create_entity(m.st(), input(EntityType::Npc, "A")).map(drop))]
#[case::update_entity(|m: &Mock| update_entity(m.st(), "x".into(), input(EntityType::Npc, "A")).map(drop))]
#[case::duplicate_entity(|m: &Mock| duplicate_entity(m.st(), "x".into()).map(drop))]
#[case::set_favorite(|m: &Mock| set_favorite(m.st(), "x".into(), true).map(drop))]
#[case::move_entity(|m: &Mock| move_entity(m.st(), "x".into(), None, None, None).map(drop))]
#[case::list_folders(|m: &Mock| list_folders(m.st(), "npc".into()).map(drop))]
#[case::create_folder(|m: &Mock| create_folder(m.st(), "npc".into(), "A".into(), None).map(drop))]
#[case::rename_folder(|m: &Mock| rename_folder(m.st(), "x".into(), "A".into()).map(drop))]
#[case::move_folder(|m: &Mock| move_folder(m.st(), "x".into(), None, None, None).map(drop))]
#[case::delete_folder(|m: &Mock| delete_folder(m.st(), "x".into()))]
#[case::trash_entity(|m: &Mock| trash_entity(m.st(), "x".into()).map(drop))]
#[case::restore_entity(|m: &Mock| restore_entity(m.st(), "x".into()).map(drop))]
#[case::list_trash(|m: &Mock| list_trash(m.st(), None).map(drop))]
#[case::purge_entity(|m: &Mock| purge_entity(m.st(), "x".into()))]
#[case::empty_trash(|m: &Mock| empty_trash(m.st()).map(drop))]
#[case::set_game_time(|m: &Mock| set_game_time(m.st(), GameTime::start()).map(drop))]
#[case::advance_time(|m: &Mock| advance_time(m.st(), 60).map(drop))]
#[case::set_weather(|m: &Mock| set_weather(m.st(), None).map(drop))]
#[case::set_calendar(|m: &Mock| set_calendar(m.st(), Calendar::gregorian()).map(drop))]
#[case::list_events(|m: &Mock| list_events(m.st()).map(drop))]
#[case::create_event(|m: &Mock| create_event(m.st(), event_input("A")).map(drop))]
#[case::update_event(|m: &Mock| update_event(m.st(), "x".into(), event_input("A")).map(drop))]
#[case::delete_event(|m: &Mock| delete_event(m.st(), "x".into()))]
#[case::journal_timeline(|m: &Mock| journal_timeline(m.st()).map(drop))]
#[case::import_images(|m: &Mock| import_images(m.st(), vec![]).map(drop))]
#[case::list_assets(|m: &Mock| list_assets(m.st(), AssetFilter::All).map(drop))]
fn wrappers_fail_when_no_campaign_is_open(
    mock: Mock,
    #[case] call: fn(&Mock) -> Result<(), AppError>,
) {
    assert_eq!(call(&mock).unwrap_err(), AppError::NoCampaignOpen);
}
