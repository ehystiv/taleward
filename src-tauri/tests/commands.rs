//! The `#[tauri::command]` wrappers, called through a mock app with managed state.
mod common;

use common::{event_input, input, pin_input, token_input};
use rstest::{fixture, rstest};
use std::fs;
use std::sync::{Arc, Mutex};
use taleward_lib::commands::assets::{import_images, list_assets};
use taleward_lib::commands::campaign::{
    close_campaign, create_campaign, get_campaign, open_campaign, rename_campaign, set_background,
    set_currency, AppState,
};
use taleward_lib::commands::dashboard::dashboard;
use taleward_lib::commands::encounters::{
    add_all_to_initiative, add_to_initiative, apply_hp_change, duplicate_combatant, end_encounter,
    get_battle_notes, get_encounter, next_turn, remove_from_initiative, set_battle_notes, set_hp,
    set_initiatives, set_token_conditions,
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
use taleward_lib::commands::guided::{get_guided_path, save_guided_step, transfer_guided_step};
use taleward_lib::commands::history::{history_status, redo_change, undo_change};
use taleward_lib::commands::items::{assign_item, item_holders, set_in_party_chest, unassign_item};
use taleward_lib::commands::map_items::{
    add_area, add_pin, add_token, move_pin, move_token, remove_area, remove_pin, remove_token,
    update_area, update_pin, update_token,
};
use taleward_lib::commands::maps::{
    create_map, get_map, list_maps, map_of_place, map_panel, move_map, set_map_grid,
    set_map_viewport, trash_map, update_map, MAP_CHANGED,
};
use taleward_lib::commands::notes::{note_places, set_note_places};
use taleward_lib::commands::places::{create_place_inside, place_tree, set_place_parent};
use taleward_lib::commands::scratchpad::{get_scratchpad, set_scratchpad};
use taleward_lib::commands::settings::{
    app_settings, recent_campaigns, remove_recent_campaign, set_locale, SettingsFile,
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
use taleward_lib::domain::combat::{InitiativeValue, TokenCondition};
use taleward_lib::domain::entity::{Entity, EntityType};
use taleward_lib::domain::folder::Folder;
use taleward_lib::domain::guided::{GuidedStep, StepText, TransferLabels};
use taleward_lib::domain::map::{
    AreaInput, Grid, MapChange, MapInput, MapKind, MapUpdate, PinKind, Rect, Viewport,
};
use taleward_lib::domain::settings::Locale;
use taleward_lib::domain::system::{GameSystem, SystemOrigin};
use taleward_lib::error::AppError;
use tauri::test::{mock_app, MockRuntime};
use tauri::{App, Listener, Manager, State, WebviewUrl, WebviewWindowBuilder};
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
    app.manage(SettingsFile(dir.path().join("settings.json")));
    Mock { app, dir }
}

impl Mock {
    fn st(&self) -> State<'_, AppState> {
        self.app.state()
    }

    fn lib(&self) -> State<'_, LibraryDir> {
        self.app.state()
    }

    fn settings(&self) -> State<'_, SettingsFile> {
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
            self.settings(),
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
    close_campaign(mock.app.handle().clone(), mock.st()).unwrap();
    assert!(get_campaign(mock.st()).unwrap().is_none());
    let reopened = open_campaign(
        mock.app.handle().clone(),
        mock.settings(),
        mock.st(),
        mock.path("Saga"),
    )
    .unwrap();

    assert_eq!(reopened.id, created.id);
}

#[rstest]
fn open_campaign_rejects_a_folder_that_is_not_a_campaign(mock: Mock) {
    let err = open_campaign(
        mock.app.handle().clone(),
        mock.settings(),
        mock.st(),
        mock.path("nothing"),
    );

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
    let copy = duplicate_entity(mock.st(), aria.id.clone(), "Aria copy".into()).unwrap();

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
    let mut calendar = Calendar::gregorian(Locale::En);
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

// Maps and the map://changed event

/// Collects the payloads of `map://changed`, which only the GM window ("main") receives.
fn watch(mock: &Mock) -> Arc<Mutex<Vec<MapChange>>> {
    let seen = Arc::new(Mutex::new(Vec::new()));
    let sink = Arc::clone(&seen);
    let gm = WebviewWindowBuilder::new(&mock.app, "main", WebviewUrl::default())
        .build()
        .unwrap();
    gm.listen(MAP_CHANGED, move |event| {
        sink.lock()
            .unwrap()
            .push(serde_json::from_str(event.payload()).unwrap());
    });
    seen
}

fn kinds(seen: &Arc<Mutex<Vec<MapChange>>>) -> Vec<String> {
    let value = serde_json::to_value(&*seen.lock().unwrap()).unwrap();
    value
        .as_array()
        .unwrap()
        .iter()
        .map(|c| c["kind"].as_str().unwrap().to_string())
        .collect()
}

#[rstest]
fn map_wrappers_emit_one_change_per_write_and_none_for_the_viewport(mock: Mock) {
    mock.open();
    let seen = watch(&mock);
    let picture = mock.path("a.png");
    image::RgbImage::new(8, 8).save(&picture).unwrap();
    let asset = import_images(mock.st(), vec![picture])
        .unwrap()
        .remove(0)
        .asset
        .id;
    let app = || mock.app.handle().clone();
    let map_input = MapInput {
        image_asset_id: asset,
        name: Some("Crypt".into()),
        place_id: None,
        kind: MapKind::Interactive,
        is_combat: false,
        folder_id: None,
    };

    let map = create_map(app(), mock.st(), map_input).unwrap();
    let rename = MapUpdate {
        name: "Tomb".into(),
        kind: MapKind::Interactive,
        is_combat: false,
        folder_id: None,
    };
    update_map(app(), mock.st(), map.id.clone(), rename).unwrap();
    set_map_grid(app(), mock.st(), map.id.clone(), Grid::default()).unwrap();
    move_map(app(), mock.st(), map.id.clone(), None, None).unwrap();
    let viewport = Viewport {
        x: 0.0,
        y: 0.0,
        zoom: 1.0,
    };
    set_map_viewport(mock.st(), map.id.clone(), viewport).unwrap();
    let token = add_token(app(), mock.st(), map.id.clone(), token_input(None)).unwrap();
    update_token(app(), mock.st(), token.id.clone(), token_input(None)).unwrap();
    move_token(app(), mock.st(), token.id.clone(), 1.0, 2.0).unwrap();
    remove_token(app(), mock.st(), token.id).unwrap();
    let pin = add_pin(app(), mock.st(), map.id.clone(), pin_input(PinKind::Pin)).unwrap();
    update_pin(app(), mock.st(), pin.id.clone(), pin_input(PinKind::Pin)).unwrap();
    move_pin(app(), mock.st(), pin.id.clone(), 1.0, 2.0).unwrap();
    remove_pin(app(), mock.st(), pin.id).unwrap();
    let area_input = AreaInput {
        rect: Rect {
            x: 0.0,
            y: 0.0,
            w: 1.0,
            h: 1.0,
        },
        body: None,
    };
    let area = add_area(app(), mock.st(), map.id.clone(), area_input.clone()).unwrap();
    update_area(app(), mock.st(), area.id.clone(), area_input).unwrap();
    remove_area(app(), mock.st(), area.id).unwrap();
    undo_change(app(), mock.settings(), mock.st()).unwrap();
    redo_change(app(), mock.settings(), mock.st()).unwrap();
    trash_map(app(), mock.st(), map.id.clone()).unwrap();

    assert_eq!(
        kinds(&seen),
        [
            "MapUpdated",
            "MapUpdated",
            "MapUpdated",
            "MapUpdated",
            "TokenUpserted",
            "TokenUpserted",
            "TokenUpserted",
            "TokenRemoved",
            "PinUpserted",
            "PinUpserted",
            "PinUpserted",
            "PinRemoved",
            "AreaUpserted",
            "AreaUpserted",
            "AreaRemoved",
            "Reloaded",
            "Reloaded",
            "MapRemoved",
        ]
    );
}

#[rstest]
fn undo_and_redo_wrappers_stay_silent_when_there_is_nothing_to_do(mock: Mock) {
    mock.open();
    let seen = watch(&mock);

    assert!(!undo_change(mock.app.handle().clone(), mock.settings(), mock.st()).unwrap());
    assert!(!redo_change(mock.app.handle().clone(), mock.settings(), mock.st()).unwrap());

    assert!(kinds(&seen).is_empty());
}

#[rstest]
fn combat_wrappers_emit_one_encounter_delta_per_write_and_none_for_notes(mock: Mock) {
    mock.open();
    let picture = mock.path("a.png");
    image::RgbImage::new(8, 8).save(&picture).unwrap();
    let asset = import_images(mock.st(), vec![picture])
        .unwrap()
        .remove(0)
        .asset
        .id;
    let app = || mock.app.handle().clone();
    let map_input = MapInput {
        image_asset_id: asset,
        name: Some("Arena".into()),
        place_id: None,
        kind: MapKind::Interactive,
        is_combat: true,
        folder_id: None,
    };
    let map = create_map(app(), mock.st(), map_input).unwrap().id;
    let first = add_token(app(), mock.st(), map.clone(), token_input(None))
        .unwrap()
        .id;
    let second = add_token(app(), mock.st(), map.clone(), token_input(None))
        .unwrap()
        .id;
    let seen = watch(&mock);
    let st = || mock.st();

    add_to_initiative(app(), st(), map.clone(), vec![first.clone()]).unwrap();
    add_all_to_initiative(app(), st(), map.clone()).unwrap();
    let values = vec![InitiativeValue {
        token_id: first.clone(),
        value: Some(9.0),
    }];
    set_initiatives(app(), st(), map.clone(), values).unwrap();
    next_turn(app(), st(), map.clone()).unwrap();
    set_hp(app(), st(), first.clone(), Some(5), Some(5)).unwrap();
    apply_hp_change(app(), st(), first.clone(), -2).unwrap();
    let prone = TokenCondition {
        key: "prone".into(),
        label: None,
        rounds: None,
    };
    set_token_conditions(app(), st(), first.clone(), vec![prone]).unwrap();
    duplicate_combatant(app(), st(), first.clone()).unwrap();
    remove_from_initiative(app(), st(), second).unwrap();
    end_encounter(app(), st(), map.clone(), false).unwrap();
    set_battle_notes(st(), map.clone(), "plan".into()).unwrap();

    assert_eq!(kinds(&seen), vec!["EncounterUpdated"; 10]);
    assert_eq!(get_battle_notes(st(), map.clone()).unwrap(), "plan");
    assert!(get_encounter(st(), map).unwrap().combatants.is_empty());
}

#[rstest]
fn map_read_wrappers_list_get_and_build_the_panel(mock: Mock) {
    mock.open();
    let picture = mock.path("a.png");
    image::RgbImage::new(8, 8).save(&picture).unwrap();
    let asset = import_images(mock.st(), vec![picture])
        .unwrap()
        .remove(0)
        .asset
        .id;
    let map_input = MapInput {
        image_asset_id: asset,
        name: Some("Crypt".into()),
        place_id: None,
        kind: MapKind::Interactive,
        is_combat: false,
        folder_id: None,
    };
    let map = create_map(mock.app.handle().clone(), mock.st(), map_input).unwrap();

    assert_eq!(list_maps(mock.st()).unwrap()[0].id, map.id);
    assert_eq!(get_map(mock.st(), map.id.clone()).unwrap().map, map);
    assert_eq!(map_panel(mock.st(), map.id).unwrap().place.name, "Crypt");
}

#[rstest]
fn item_and_idea_wrappers_write_and_read_through_the_core(mock: Mock) {
    mock.open();
    let item = create_entity(mock.st(), input(EntityType::Item, "Rope")).unwrap();
    let npc = mock.npc("Aria");

    set_in_party_chest(mock.st(), item.id.clone(), true).unwrap();
    assign_item(mock.st(), item.id.clone(), npc.id.clone()).unwrap();
    assert_eq!(item_holders(mock.st(), item.id.clone()).unwrap().len(), 1);
    unassign_item(mock.st(), item.id.clone(), npc.id).unwrap();
    assert!(item_holders(mock.st(), item.id).unwrap().is_empty());
    assert_eq!(set_currency(mock.st(), "sp".into()).unwrap().currency, "sp");

    set_scratchpad(mock.st(), None).unwrap();
    assert_eq!(get_scratchpad(mock.st()).unwrap(), None);
    let setting = GuidedStep::Setting(StepText {
        name: "Saltmarsh".into(),
        text: String::new(),
    });
    save_guided_step(mock.st(), setting).unwrap();
    let labels = TransferLabels {
        room_names: Default::default(),
    };
    let path = transfer_guided_step(mock.st(), 1, labels).unwrap();
    assert_eq!(get_guided_path(mock.st()).unwrap(), path);
    let place = path.steps[0].created[0].id.clone();
    assert_eq!(place_tree(mock.st(), place).unwrap().ancestors, vec![]);
}

#[rstest]
fn app_settings_wrappers_remember_campaigns_and_the_language(mock: Mock) {
    assert!(recent_campaigns(mock.settings()).is_empty());
    assert_eq!(app_settings(mock.settings()).locale, None);

    mock.open();
    let renamed = rename_campaign(mock.settings(), mock.st(), "Ashes".into()).unwrap();
    set_locale(mock.settings(), Locale::It).unwrap();

    assert_eq!(renamed.name, "Ashes");
    let listed = recent_campaigns(mock.settings());
    assert_eq!((listed[0].name.as_str(), listed[0].exists), ("Ashes", true));
    assert_eq!(listed[0].path, mock.path("Saga"));
    assert_eq!(app_settings(mock.settings()).locale, Some(Locale::It));
    remove_recent_campaign(mock.settings(), mock.path("Saga")).unwrap();
    assert!(recent_campaigns(mock.settings()).is_empty());
    assert!(fs::metadata(mock.path("Saga/campaign.sqlite")).is_ok());
}

#[rstest]
fn undo_and_redo_wrappers_keep_the_recent_name_in_step_with_the_campaign(mock: Mock) {
    let app = || mock.app.handle().clone();
    mock.open();
    rename_campaign(mock.settings(), mock.st(), "Ashes".into()).unwrap();

    undo_change(app(), mock.settings(), mock.st()).unwrap();
    let undone = recent_campaigns(mock.settings())[0].name.clone();
    redo_change(app(), mock.settings(), mock.st()).unwrap();

    assert_eq!(undone, "Saga");
    assert_eq!(recent_campaigns(mock.settings())[0].name, "Ashes");
}

#[rstest]
fn opening_a_campaign_succeeds_even_when_the_settings_cannot_be_written(mock: Mock) {
    mock.app
        .manage(SettingsFile(mock.dir.path().join("no/such/settings.json")));
    mock.open();
    close_campaign(mock.app.handle().clone(), mock.st()).unwrap();

    let reopened = open_campaign(
        mock.app.handle().clone(),
        mock.settings(),
        mock.st(),
        mock.path("Saga"),
    );

    assert!(reopened.is_ok());
}

#[rstest]
fn history_status_follows_undo_and_redo(mock: Mock) {
    let app = || mock.app.handle().clone();
    mock.open();
    let status = || history_status(mock.st()).unwrap();
    assert_eq!((status().can_undo, status().can_redo), (false, false));

    mock.npc("Aria");
    assert_eq!((status().can_undo, status().can_redo), (true, false));
    undo_change(app(), mock.settings(), mock.st()).unwrap();

    assert_eq!((status().can_undo, status().can_redo), (false, true));
}

#[rstest]
fn campaign_place_note_map_and_dashboard_wrappers_work_through_the_core(mock: Mock) {
    let campaign = mock.open();
    assert!(campaign.folder.ends_with("Saga"));
    let picture = mock.path("a.png");
    image::RgbImage::new(8, 8).save(&picture).unwrap();
    let image = import_images(mock.st(), vec![picture]).unwrap()[0]
        .asset
        .id
        .clone();
    let with_background = set_background(mock.st(), Some(image)).unwrap();
    assert!(with_background.background_asset_id.is_some());

    let port = create_entity(mock.st(), input(EntityType::Place, "Port")).unwrap();
    let cellar = create_place_inside(
        mock.st(),
        port.id.clone(),
        input(EntityType::Place, "Cellar"),
    )
    .unwrap();
    let customs = create_entity(mock.st(), input(EntityType::Place, "Customs")).unwrap();
    set_place_parent(mock.st(), customs.id.clone(), Some(port.id.clone())).unwrap();
    let tree = place_tree(mock.st(), cellar.id.clone()).unwrap();
    assert_eq!(tree.ancestors[0].id, port.id);
    assert_eq!(
        place_tree(mock.st(), port.id.clone())
            .unwrap()
            .children
            .len(),
        2
    );

    let note = create_entity(mock.st(), input(EntityType::Note, "Rumour")).unwrap();
    set_note_places(mock.st(), note.id.clone(), vec![port.id.clone()]).unwrap();
    assert_eq!(note_places(mock.st(), note.id).unwrap()[0].id, port.id);

    assert_eq!(map_of_place(mock.st(), port.id).unwrap(), None);
    let counts = dashboard(mock.st()).unwrap().counts;
    let places = counts
        .iter()
        .find(|c| c.entity_type == EntityType::Place)
        .unwrap();
    assert_eq!(places.count, 3);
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
#[case::duplicate_entity(|m: &Mock| duplicate_entity(m.st(), "x".into(), "Y".into()).map(drop))]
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
#[case::set_calendar(|m: &Mock| set_calendar(m.st(), Calendar::gregorian(Locale::En)).map(drop))]
#[case::list_events(|m: &Mock| list_events(m.st()).map(drop))]
#[case::create_event(|m: &Mock| create_event(m.st(), event_input("A")).map(drop))]
#[case::update_event(|m: &Mock| update_event(m.st(), "x".into(), event_input("A")).map(drop))]
#[case::delete_event(|m: &Mock| delete_event(m.st(), "x".into()))]
#[case::journal_timeline(|m: &Mock| journal_timeline(m.st()).map(drop))]
#[case::import_images(|m: &Mock| import_images(m.st(), vec![]).map(drop))]
#[case::list_assets(|m: &Mock| list_assets(m.st(), AssetFilter::All).map(drop))]
#[case::list_maps(|m: &Mock| list_maps(m.st()).map(drop))]
#[case::get_map(|m: &Mock| get_map(m.st(), "x".into()).map(drop))]
#[case::map_panel(|m: &Mock| map_panel(m.st(), "x".into()).map(drop))]
#[case::set_map_viewport(|m: &Mock| set_map_viewport(m.st(), "x".into(), Viewport { x: 0.0, y: 0.0, zoom: 1.0 }))]
#[case::get_encounter(|m: &Mock| get_encounter(m.st(), "x".into()).map(drop))]
#[case::get_battle_notes(|m: &Mock| get_battle_notes(m.st(), "x".into()).map(drop))]
#[case::set_battle_notes(|m: &Mock| set_battle_notes(m.st(), "x".into(), String::new()))]
#[case::set_currency(|m: &Mock| set_currency(m.st(), "sp".into()).map(drop))]
#[case::set_in_party_chest(|m: &Mock| set_in_party_chest(m.st(), "x".into(), true).map(drop))]
#[case::assign_item(|m: &Mock| assign_item(m.st(), "x".into(), "y".into()))]
#[case::unassign_item(|m: &Mock| unassign_item(m.st(), "x".into(), "y".into()))]
#[case::item_holders(|m: &Mock| item_holders(m.st(), "x".into()).map(drop))]
#[case::place_tree(|m: &Mock| place_tree(m.st(), "x".into()).map(drop))]
#[case::get_scratchpad(|m: &Mock| get_scratchpad(m.st()).map(drop))]
#[case::set_scratchpad(|m: &Mock| set_scratchpad(m.st(), None))]
#[case::get_guided_path(|m: &Mock| get_guided_path(m.st()).map(drop))]
#[case::save_guided_step(|m: &Mock| save_guided_step(m.st(), GuidedStep::Setting(StepText::default())))]
#[case::transfer_guided_step(|m: &Mock| transfer_guided_step(m.st(), 1, TransferLabels { room_names: Default::default() }).map(drop))]
#[case::rename_campaign(|m: &Mock| rename_campaign(m.settings(), m.st(), "A".into()).map(drop))]
#[case::set_background(|m: &Mock| set_background(m.st(), None).map(drop))]
#[case::set_place_parent(|m: &Mock| set_place_parent(m.st(), "x".into(), None))]
#[case::create_place_inside(|m: &Mock| create_place_inside(m.st(), "x".into(), input(EntityType::Place, "A")).map(drop))]
#[case::set_note_places(|m: &Mock| set_note_places(m.st(), "x".into(), vec![]))]
#[case::note_places(|m: &Mock| note_places(m.st(), "x".into()).map(drop))]
#[case::map_of_place(|m: &Mock| map_of_place(m.st(), "x".into()).map(drop))]
#[case::dashboard(|m: &Mock| dashboard(m.st()).map(drop))]
#[case::history_status(|m: &Mock| history_status(m.st()).map(drop))]
#[case::undo_change(|m: &Mock| undo_change(m.app.handle().clone(), m.settings(), m.st()).map(drop))]
fn wrappers_fail_when_no_campaign_is_open(
    mock: Mock,
    #[case] call: fn(&Mock) -> Result<(), AppError>,
) {
    assert_eq!(call(&mock).unwrap_err(), AppError::NoCampaignOpen);
}
