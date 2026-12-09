mod common;

use common::{image_asset, snapshot, world, World};
use rstest::{fixture, rstest};
use taleward_lib::commands::assets;
use taleward_lib::commands::campaign::{
    close, create, current, open, rename_to, set_background_to, set_currency_to, with_open,
    AppState,
};
use taleward_lib::db;
use taleward_lib::domain::asset::AssetFilter;
use taleward_lib::domain::settings::Locale;
use taleward_lib::domain::system::built_in_systems;
use taleward_lib::error::AppError;
use taleward_lib::undo::{redo, undo};
use tempfile::TempDir;

#[fixture]
fn parent() -> TempDir {
    tempfile::tempdir().unwrap()
}

fn lib(dir: &TempDir) -> std::path::PathBuf {
    dir.path().join("library")
}

fn path(dir: &TempDir) -> &str {
    dir.path().to_str().unwrap()
}

#[rstest]
fn create_builds_the_campaign_folder(parent: TempDir) {
    let state = AppState::default();

    let campaign = create(
        &state,
        &lib(&parent),
        path(&parent),
        "  Lost Mines ",
        "generic",
        Locale::En,
    )
    .unwrap();

    let root = parent.path().join("Lost Mines");
    assert!(root.join("campaign.sqlite").is_file());
    assert!(root.join("assets").is_dir());
    assert!(root.join("backups").is_dir());
    assert_eq!(campaign.name, "Lost Mines");
    assert_eq!(campaign.locale, "en");
    assert_eq!(campaign.calendar.months.len(), 12);
    assert_eq!(campaign.game_time.hour, 8);
}

#[rstest]
fn create_in_italian_names_the_calendar_and_built_in_system(parent: TempDir) {
    let state = AppState::default();

    let campaign = create(
        &state,
        &lib(&parent),
        path(&parent),
        "Miniere",
        "dnd5e",
        Locale::It,
    )
    .unwrap();

    assert_eq!(campaign.calendar.months[0].name, "Gennaio");
    assert_eq!(campaign.calendar.weekdays[0], "Lunedì");
    let labels = with_open(&state, |open| {
        let id = campaign.stat_template_id.as_deref().unwrap();
        Ok(db::stat_templates::fields(&open.conn, id)?.unwrap())
    })
    .unwrap();
    assert_eq!(labels[1].label, "CA");
}

#[rstest]
#[case::generic(0)]
#[case::dnd5e(1)]
fn create_copies_the_chosen_system_into_a_linked_template(parent: TempDir, #[case] index: usize) {
    let system = &built_in_systems()[index];

    let campaign = create(
        &AppState::default(),
        &lib(&parent),
        path(&parent),
        "Saga",
        &system.id,
        Locale::En,
    )
    .unwrap();

    let conn = db::open(&parent.path().join("Saga").join("campaign.sqlite")).unwrap();
    let template_id = campaign.stat_template_id.unwrap();
    let fields = db::stat_templates::fields(&conn, &template_id).unwrap();
    assert_eq!(fields, Some(system.fields.clone()));
}

#[rstest]
fn create_rejects_an_unknown_system_without_touching_disk(parent: TempDir) {
    let result = create(
        &AppState::default(),
        &lib(&parent),
        path(&parent),
        "Saga",
        "gurps",
        Locale::En,
    );

    assert_eq!(result.unwrap_err(), AppError::UnknownSystem);
    assert!(!parent.path().join("Saga").exists());
}

#[rstest]
#[case::empty("")]
#[case::blank("   ")]
#[case::slash("a/b")]
#[case::backslash("a\\b")]
#[case::colon("a:b")]
#[case::question("what?")]
#[case::control("a\u{7}b")]
#[case::trailing_dot("name.")]
fn create_rejects_invalid_names(parent: TempDir, #[case] name: &str) {
    let result = create(
        &AppState::default(),
        &lib(&parent),
        path(&parent),
        name,
        "generic",
        Locale::En,
    );

    assert_eq!(result.unwrap_err(), AppError::InvalidName);
}

#[rstest]
fn create_rejects_a_non_empty_folder(parent: TempDir) {
    let root = parent.path().join("Taken");
    std::fs::create_dir(&root).unwrap();
    std::fs::write(root.join("file.txt"), "x").unwrap();

    let result = create(
        &AppState::default(),
        &lib(&parent),
        path(&parent),
        "Taken",
        "generic",
        Locale::En,
    );

    assert_eq!(result.unwrap_err(), AppError::FolderNotEmpty);
}

#[rstest]
fn create_accepts_an_existing_empty_folder(parent: TempDir) {
    std::fs::create_dir(parent.path().join("Empty")).unwrap();

    assert!(create(
        &AppState::default(),
        &lib(&parent),
        path(&parent),
        "Empty",
        "generic",
        Locale::En
    )
    .is_ok());
}

#[rstest]
fn reopening_returns_the_same_campaign(parent: TempDir) {
    let created = create(
        &AppState::default(),
        &lib(&parent),
        path(&parent),
        "Saga",
        "generic",
        Locale::En,
    )
    .unwrap();
    let dir = parent.path().join("Saga");

    let reopened = open(&AppState::default(), dir.to_str().unwrap()).unwrap();

    assert_eq!(reopened, created);
}

#[rstest]
fn open_rejects_a_folder_without_database(parent: TempDir) {
    let result = open(&AppState::default(), path(&parent));

    assert_eq!(result.unwrap_err(), AppError::NotACampaign);
}

#[rstest]
fn open_rejects_a_database_without_campaign_row(parent: TempDir) {
    taleward_lib::db::open(&parent.path().join("campaign.sqlite")).unwrap();

    let result = open(&AppState::default(), path(&parent));

    assert_eq!(result.unwrap_err(), AppError::NotACampaign);
}

#[rstest]
fn get_is_none_after_close(parent: TempDir) {
    let state = AppState::default();
    let created = create(
        &state,
        &lib(&parent),
        path(&parent),
        "Saga",
        "generic",
        Locale::En,
    )
    .unwrap();
    assert_eq!(current(&state).unwrap(), Some(created));

    close(&state).unwrap();

    assert_eq!(current(&state).unwrap(), None);
}

#[rstest]
fn the_app_keeps_working_after_a_panic_while_the_state_is_locked(world: World) {
    let state = std::sync::Arc::new(world.state);
    let poisoner = state.clone();
    let _ = std::thread::spawn(move || {
        let _guard = poisoner.0.lock().unwrap();
        panic!("poison the mutex");
    })
    .join();

    assert!(current(&state).unwrap().is_some());
}

#[rstest]
fn a_new_campaign_counts_in_gold_pieces(world: World) {
    assert_eq!(current(&world.state).unwrap().unwrap().currency, "gp");
}

#[rstest]
#[case::plain("eur", "eur")]
#[case::trimmed("  silver  ", "silver")]
#[case::longest("123456789012", "123456789012")]
#[case::multibyte("€€€", "€€€")]
fn the_currency_is_trimmed_and_saved(world: World, #[case] given: &str, #[case] saved: &str) {
    let campaign = set_currency_to(&world.state, given).unwrap();

    assert_eq!(campaign.currency, saved);
    assert_eq!(current(&world.state).unwrap().unwrap().currency, saved);
}

#[rstest]
#[case::empty("")]
#[case::blank("   ")]
#[case::too_long("1234567890123")]
fn an_invalid_currency_is_refused_and_changes_nothing(world: World, #[case] given: &str) {
    let before = snapshot(&world.state);

    let result = set_currency_to(&world.state, given);

    assert!(matches!(result, Err(AppError::InvalidInput(_))));
    assert_eq!(snapshot(&world.state), before);
    assert!(!undo(&world.state).unwrap());
}

#[rstest]
fn changing_the_currency_is_one_undo_step(world: World) {
    set_currency_to(&world.state, "sp").unwrap();
    let changed = snapshot(&world.state);

    undo(&world.state).unwrap();
    assert_eq!(current(&world.state).unwrap().unwrap().currency, "gp");
    redo(&world.state).unwrap();

    assert_eq!(snapshot(&world.state), changed);
}

#[rstest]
#[case::plain("Ashes", "Ashes")]
#[case::trimmed("  Ashes of the North  ", "Ashes of the North")]
#[case::characters_a_folder_cannot_hold("What: if?", "What: if?")]
#[case::longest(&"é".repeat(120), &"é".repeat(120))]
fn renaming_saves_the_trimmed_name_and_keeps_the_folder(
    world: World,
    #[case] given: &str,
    #[case] saved: &str,
) {
    let renamed = rename_to(&world.state, given).unwrap();

    assert_eq!(renamed.name, saved);
    assert_eq!(current(&world.state).unwrap().unwrap().name, saved);
    assert!(world.dir.path().join("Saga/campaign.sqlite").is_file());
    assert!(renamed.folder.ends_with("Saga"));
}

#[rstest]
#[case::empty("")]
#[case::blank("   ")]
#[case::too_long(&"x".repeat(121))]
fn an_invalid_name_is_refused_and_changes_nothing(world: World, #[case] given: &str) {
    let before = snapshot(&world.state);

    let result = rename_to(&world.state, given);

    assert!(matches!(result, Err(AppError::InvalidInput(_))));
    assert_eq!(snapshot(&world.state), before);
    assert!(!undo(&world.state).unwrap());
}

#[rstest]
fn renaming_is_one_undo_step(world: World) {
    rename_to(&world.state, "Ashes").unwrap();

    undo(&world.state).unwrap();
    assert_eq!(current(&world.state).unwrap().unwrap().name, "Saga");
    redo(&world.state).unwrap();

    assert_eq!(current(&world.state).unwrap().unwrap().name, "Ashes");
}

#[rstest]
fn the_background_is_set_cleared_and_undone(world: World) {
    let asset = image_asset(&world, 10, 10, 1);
    assert_eq!(
        current(&world.state).unwrap().unwrap().background_asset_id,
        None
    );

    let set = set_background_to(&world.state, Some(asset.clone())).unwrap();
    let cleared = set_background_to(&world.state, None).unwrap();
    undo(&world.state).unwrap();

    assert_eq!(set.background_asset_id, Some(asset.clone()));
    assert_eq!(cleared.background_asset_id, None);
    let now = current(&world.state).unwrap().unwrap();
    assert_eq!(now.background_asset_id, Some(asset));
}

#[rstest]
fn an_unknown_background_asset_is_refused(world: World) {
    let result = set_background_to(&world.state, Some("nope".into()));

    assert_eq!(result.unwrap_err(), AppError::NotFound("nope".into()));
    assert!(!undo(&world.state).unwrap());
}

#[rstest]
fn the_background_counts_as_a_use_of_its_image(world: World) {
    let asset = image_asset(&world, 10, 10, 1);
    let used_by = |w: &World| assets::list(&w.state, AssetFilter::All).unwrap()[0].used_by;
    assert_eq!(used_by(&world), 0);

    set_background_to(&world.state, Some(asset)).unwrap();

    assert_eq!(used_by(&world), 1);
    assert!(assets::list(&world.state, AssetFilter::Unused)
        .unwrap()
        .is_empty());
}

#[rstest]
fn the_campaign_knows_its_folder(world: World) {
    let campaign = current(&world.state).unwrap().unwrap();

    assert_eq!(
        std::fs::canonicalize(&campaign.folder).unwrap(),
        std::fs::canonicalize(world.campaign_dir()).unwrap()
    );
}

#[rstest]
fn open_reports_a_file_that_is_not_a_database_as_damaged(parent: TempDir) {
    std::fs::write(parent.path().join("campaign.sqlite"), vec![7u8; 4096]).unwrap();

    let result = open(&AppState::default(), path(&parent));

    assert_eq!(result.unwrap_err(), AppError::DamagedCampaign);
}
