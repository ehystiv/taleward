mod common;

use common::{world, World};
use rstest::{fixture, rstest};
use std::fs;
use std::path::{Path, PathBuf};
use taleward_lib::commands::campaign::{create, rename_to, AppState};
use taleward_lib::commands::settings::{
    current, forget, recent, remember_open, set_locale_to, sync_name,
};
use taleward_lib::domain::settings::Locale;
use tempfile::TempDir;

/// A scratch folder holding the settings file and the campaigns.
struct Home {
    dir: TempDir,
}

#[fixture]
fn home() -> Home {
    Home {
        dir: tempfile::tempdir().unwrap(),
    }
}

impl Home {
    fn file(&self) -> PathBuf {
        self.dir.path().join("settings.json")
    }

    /// Creates a campaign folder under this home and remembers it as opened.
    fn open(&self, name: &str) -> AppState {
        let state = AppState::default();
        let library = self.dir.path().join("library");
        create(
            &state,
            &library,
            self.dir.path().to_str().unwrap(),
            name,
            "generic",
            Locale::En,
        )
        .unwrap();
        remember_open(&self.file(), &state);
        state
    }

    fn path(&self, name: &str) -> String {
        self.dir.path().join(name).to_str().unwrap().into()
    }

    fn names(&self) -> Vec<String> {
        recent(&self.file()).into_iter().map(|r| r.name).collect()
    }
}

#[rstest]
fn opening_records_the_campaign_with_its_folder_name_and_time(home: Home) {
    home.open("Saga");

    let listed = recent(&home.file());

    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].path, home.path("Saga"));
    assert_eq!(listed[0].name, "Saga");
    assert!(listed[0].opened_at.ends_with('Z'));
    assert!(listed[0].exists);
}

#[rstest]
fn the_newest_campaign_is_first_and_reopening_moves_it_up_without_duplicating(home: Home) {
    let first = home.open("First");
    home.open("Second");
    home.open("Third");

    remember_open(&home.file(), &first);

    assert_eq!(home.names(), ["First", "Third", "Second"]);
}

#[rstest]
fn only_the_ten_newest_campaigns_are_kept(home: Home) {
    for i in 0..11 {
        home.open(&format!("Campaign {i}"));
    }

    let names = home.names();

    assert_eq!(names.len(), 10);
    assert_eq!(names[0], "Campaign 10");
    assert_eq!(names[9], "Campaign 1");
}

#[rstest]
fn a_folder_that_is_gone_is_listed_as_missing(home: Home) {
    home.open("Saga");
    home.open("Other");
    fs::remove_dir_all(home.dir.path().join("Saga")).unwrap();

    let listed = recent(&home.file());

    assert_eq!(
        listed
            .iter()
            .map(|r| (r.name.as_str(), r.exists))
            .collect::<Vec<_>>(),
        [("Other", true), ("Saga", false)]
    );
}

#[rstest]
fn a_folder_without_a_database_is_listed_as_missing(home: Home) {
    home.open("Saga");
    fs::remove_file(home.dir.path().join("Saga/campaign.sqlite")).unwrap();

    assert!(!recent(&home.file())[0].exists);
}

#[rstest]
fn forgetting_a_campaign_only_edits_the_list(home: Home) {
    home.open("Saga");
    home.open("Other");

    forget(&home.file(), &home.path("Saga")).unwrap();
    forget(&home.file(), &home.path("never listed")).unwrap();

    assert_eq!(home.names(), ["Other"]);
    assert!(home.dir.path().join("Saga/campaign.sqlite").is_file());
}

#[rstest]
fn renaming_the_open_campaign_updates_its_recent_entry(home: Home) {
    let state = home.open("Saga");

    rename_to(&state, "Ashes").unwrap();
    sync_name(&home.file(), &state);

    assert_eq!(home.names(), ["Ashes"]);
    assert_eq!(recent(&home.file())[0].path, home.path("Saga"));
}

#[rstest]
fn syncing_the_name_does_not_list_a_campaign_that_was_not_remembered(world: World) {
    let file = world.dir.path().join("settings.json");

    sync_name(&file, &world.state);

    assert!(!file.exists());
}

#[rstest]
fn the_language_is_unset_until_chosen_and_then_remembered(home: Home) {
    assert_eq!(current(&home.file()).locale, None);

    set_locale_to(&home.file(), Locale::It).unwrap();
    home.open("Saga");

    assert_eq!(current(&home.file()).locale, Some(Locale::It));
    assert_eq!(home.names(), ["Saga"]);
}

#[rstest]
fn a_corrupt_settings_file_acts_as_empty_and_is_replaced_on_the_next_write(home: Home) {
    fs::write(home.file(), "{ not json").unwrap();
    assert!(recent(&home.file()).is_empty());
    assert_eq!(current(&home.file()).locale, None);

    home.open("Saga");

    assert_eq!(home.names(), ["Saga"]);
}

#[rstest]
fn failing_to_write_the_settings_does_not_stop_a_campaign_from_opening(home: Home) {
    let state = AppState::default();
    let library = home.dir.path().join("library");
    create(
        &state,
        &library,
        home.dir.path().to_str().unwrap(),
        "Saga",
        "generic",
        Locale::En,
    )
    .unwrap();
    let unwritable = Path::new(&home.path("missing folder")).join("settings.json");

    remember_open(&unwritable, &state);

    assert!(!unwritable.exists());
    assert!(taleward_lib::commands::campaign::current(&state)
        .unwrap()
        .is_some());
}
