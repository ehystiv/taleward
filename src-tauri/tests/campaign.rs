use rstest::{fixture, rstest};
use taleward_lib::commands::campaign::{close, create, current, open, AppState};
use taleward_lib::error::AppError;
use tempfile::TempDir;

#[fixture]
fn parent() -> TempDir {
    tempfile::tempdir().unwrap()
}

fn path(dir: &TempDir) -> &str {
    dir.path().to_str().unwrap()
}

#[rstest]
fn create_builds_the_campaign_folder(parent: TempDir) {
    let state = AppState::default();

    let campaign = create(&state, path(&parent), "  Lost Mines ").unwrap();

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
#[case::empty("")]
#[case::blank("   ")]
#[case::slash("a/b")]
#[case::backslash("a\\b")]
#[case::colon("a:b")]
#[case::question("what?")]
#[case::control("a\u{7}b")]
#[case::trailing_dot("name.")]
fn create_rejects_invalid_names(parent: TempDir, #[case] name: &str) {
    let result = create(&AppState::default(), path(&parent), name);

    assert_eq!(result.unwrap_err(), AppError::InvalidName);
}

#[rstest]
fn create_rejects_a_non_empty_folder(parent: TempDir) {
    let root = parent.path().join("Taken");
    std::fs::create_dir(&root).unwrap();
    std::fs::write(root.join("file.txt"), "x").unwrap();

    let result = create(&AppState::default(), path(&parent), "Taken");

    assert_eq!(result.unwrap_err(), AppError::FolderNotEmpty);
}

#[rstest]
fn create_accepts_an_existing_empty_folder(parent: TempDir) {
    std::fs::create_dir(parent.path().join("Empty")).unwrap();

    assert!(create(&AppState::default(), path(&parent), "Empty").is_ok());
}

#[rstest]
fn reopening_returns_the_same_campaign(parent: TempDir) {
    let created = create(&AppState::default(), path(&parent), "Saga").unwrap();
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
    let created = create(&state, path(&parent), "Saga").unwrap();
    assert_eq!(current(&state).unwrap(), Some(created));

    close(&state).unwrap();

    assert_eq!(current(&state).unwrap(), None);
}

#[test]
fn poisoned_state_reports_an_error() {
    let state = std::sync::Arc::new(AppState::default());
    let poisoner = state.clone();
    let _ = std::thread::spawn(move || {
        let _guard = poisoner.0.lock().unwrap();
        panic!("poison the mutex");
    })
    .join();

    assert!(matches!(current(&state), Err(AppError::Io(_))));
}
