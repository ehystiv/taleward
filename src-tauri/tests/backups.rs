mod common;

use common::{make, npcs, world, World};
use rstest::rstest;
use rusqlite::Connection;
use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};
use taleward_lib::archive::{self, Archive, Entry, CAMPAIGN_LIMITS};
use taleward_lib::backups::KEEP;
use taleward_lib::commands::backups::{
    backup_warning, create, create_backup, list, list_backups, restore, restore_backup, warning,
};
use taleward_lib::commands::campaign::{close, open, AppState};
use taleward_lib::commands::settings::SettingsFile;
use taleward_lib::db;
use taleward_lib::domain::backup::BackupKind;
use taleward_lib::domain::entity::EntityType;
use taleward_lib::error::AppError;
use taleward_lib::undo::status;
use tauri::test::mock_app;
use tauri::Manager;

const PLANTED: &str = "20200101T000000Z-manual.zip";

fn root(w: &World) -> PathBuf {
    w.dir.path().join("Saga")
}

fn db_path(w: &World) -> PathBuf {
    root(w).join("campaign.sqlite")
}

fn fog_file(w: &World) -> PathBuf {
    root(w).join("assets/fog/m1.png")
}

fn write_fog(w: &World, content: &[u8]) {
    fs::create_dir_all(fog_file(w).parent().unwrap()).unwrap();
    fs::write(fog_file(w), content).unwrap();
}

fn npc_count(w: &World) -> usize {
    npcs(w, None).len()
}

fn root_files(w: &World) -> Vec<String> {
    fs::read_dir(root(w))
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .collect()
}

/// The folders that keep the files a restore replaced when no backup held them.
fn kept_folders(w: &World) -> Vec<PathBuf> {
    root_files(w)
        .into_iter()
        .filter(|n| n.starts_with("campaign.damaged-"))
        .map(|n| root(w).join(n))
        .collect()
}

fn kinds(w: &World) -> Vec<BackupKind> {
    list(&w.state, None)
        .unwrap()
        .iter()
        .map(|b| b.kind)
        .collect()
}

fn set_mtime(path: &Path, time: SystemTime) {
    File::options()
        .write(true)
        .open(path)
        .unwrap()
        .set_modified(time)
        .unwrap();
}

fn touch_in_the_future(path: &Path) {
    set_mtime(path, SystemTime::now() + Duration::from_secs(60));
}

fn touch_in_the_past(path: &Path) {
    set_mtime(path, SystemTime::now() - Duration::from_secs(60));
}

/// Puts a zip named like a backup into `backups/`, holding the given files.
fn plant(w: &World, entries: &[Entry]) {
    let dir = root(w).join("backups");
    fs::create_dir_all(&dir).unwrap();
    archive::write(&dir.join(PLANTED), entries).unwrap();
}

fn plant_db(w: &World, db: &Path) {
    plant(w, &[Entry::File("campaign.sqlite".into(), db.into())]);
}

/// A database with a campaign row whose schema cannot be migrated.
fn unmigratable_db(w: &World) -> PathBuf {
    let path = w.dir.path().join("broken.sqlite");
    Connection::open(&path)
        .unwrap()
        .execute_batch("CREATE TABLE campaign (id TEXT); INSERT INTO campaign VALUES ('x');")
        .unwrap();
    path
}

fn assert_refused(w: &World, result: Result<impl std::fmt::Debug, AppError>) {
    assert!(matches!(result, Err(AppError::InvalidArchive(_))));
    assert!(root_files(w).iter().all(|n| !n.starts_with(".restore")));
}

#[rstest]
fn manual_backup_is_listed_with_its_kind_and_size(world: World) {
    let backup = create(&world.state).unwrap();

    assert_eq!(list(&world.state, None).unwrap(), vec![backup.clone()]);
    assert_eq!(backup.kind, BackupKind::Manual);
    assert!(backup.size_bytes > 0);
    assert!(backup.file.ends_with("-manual.zip"));
}

#[rstest]
fn a_new_campaign_has_no_backup(world: World) {
    assert!(list(&world.state, None).unwrap().is_empty());
}

#[rstest]
fn backups_made_in_one_second_keep_their_order(world: World) {
    let made: Vec<_> = (0..3).map(|_| create(&world.state).unwrap().file).collect();

    let listed: Vec<_> = list(&world.state, None)
        .unwrap()
        .into_iter()
        .map(|b| b.file)
        .collect();

    let newest_first: Vec<_> = made.into_iter().rev().collect();
    assert_eq!(listed, newest_first);
}

#[rstest]
fn only_the_last_ten_backups_are_kept(world: World) {
    let first = create(&world.state).unwrap();
    for _ in 0..KEEP {
        create(&world.state).unwrap();
    }

    let all = list(&world.state, None).unwrap();

    assert_eq!(all.len(), KEEP);
    assert!(all.iter().all(|b| b.file != first.file));
}

#[rstest]
fn listing_ignores_other_files(world: World) {
    let backup = create(&world.state).unwrap();
    let dir = root(&world).join("backups");
    for name in [
        "notes.txt",
        "2026-11-24.zip",
        "20261124T142200Z-weekly.zip",
        "20261124T142200Z-manual-x.zip",
    ] {
        fs::write(dir.join(name), b"x").unwrap();
    }

    assert_eq!(list(&world.state, None).unwrap(), vec![backup]);
}

#[rstest]
fn listing_a_folder_works_without_an_open_campaign(world: World) {
    create(&world.state).unwrap();

    let all = list(&AppState::default(), root(&world).to_str()).unwrap();

    assert_eq!(all.len(), 1);
}

#[rstest]
fn opening_a_changed_campaign_makes_one_automatic_backup_and_an_unchanged_one_none(world: World) {
    let dir = world.campaign_dir();
    close(&world.state).unwrap();
    touch_in_the_past(&db_path(&world));

    open(&world.state, &dir).unwrap();
    let first = list(&world.state, None).unwrap();
    close(&world.state).unwrap();
    open(&world.state, &dir).unwrap();

    assert_eq!(first.len(), 1);
    assert_eq!(first[0].kind, BackupKind::Automatic);
    assert_eq!(list(&world.state, None).unwrap(), first);
}

#[rstest]
fn opening_after_a_database_change_makes_a_backup(world: World) {
    let dir = world.campaign_dir();
    create(&world.state).unwrap();
    close(&world.state).unwrap();
    touch_in_the_future(&db_path(&world));

    open(&world.state, &dir).unwrap();

    assert_eq!(kinds(&world), [BackupKind::Automatic, BackupKind::Manual]);
}

#[rstest]
fn opening_after_a_fog_change_makes_a_backup(world: World) {
    let dir = world.campaign_dir();
    write_fog(&world, b"old");
    create(&world.state).unwrap();
    close(&world.state).unwrap();
    touch_in_the_future(&fog_file(&world));

    open(&world.state, &dir).unwrap();

    assert_eq!(kinds(&world).len(), 2);
}

#[rstest]
fn the_automatic_backup_is_taken_before_migrations(world: World) {
    let dir = world.campaign_dir();
    close(&world.state).unwrap();
    let (calendar, time): (String, String) = Connection::open(db_path(&world))
        .unwrap()
        .query_row("SELECT calendar, game_time FROM campaign", [], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })
        .unwrap();
    fs::remove_file(db_path(&world)).unwrap();
    let mut old = Connection::open(db_path(&world)).unwrap();
    db::MIGRATIONS.to_version(&mut old, 3).unwrap();
    old.execute(
        "INSERT INTO campaign (id, name, calendar, game_time, created_at, updated_at)
         VALUES ('c', 'Old', ?1, ?2, 'n', 'n')",
        [calendar, time],
    )
    .unwrap();
    drop(old);

    open(&world.state, &dir).unwrap();

    let backup = list(&world.state, None).unwrap().remove(0);
    let zip = root(&world).join("backups").join(backup.file);
    let out = world.dir.path().join("extracted");
    Archive::open(&zip, CAMPAIGN_LIMITS)
        .unwrap()
        .extract_all(&out)
        .unwrap();
    let version: i64 = Connection::open(out.join("campaign.sqlite"))
        .unwrap()
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .unwrap();
    assert_eq!(version, 3);
}

#[rstest]
fn a_failed_automatic_backup_does_not_block_opening_and_is_reported(world: World) {
    let dir = world.campaign_dir();
    close(&world.state).unwrap();
    // A file where the folder belongs makes the backup fail.
    fs::remove_dir_all(root(&world).join("backups")).unwrap();
    fs::write(root(&world).join("backups"), b"in the way").unwrap();

    open(&world.state, &dir).unwrap();

    assert!(warning(&world.state).unwrap().is_some());
}

#[rstest]
fn there_is_no_warning_without_a_failure(world: World) {
    assert_eq!(warning(&world.state).unwrap(), None);
    assert_eq!(warning(&AppState::default()).unwrap(), None);
}

#[rstest]
fn restore_brings_back_the_data_and_the_fog(world: World) {
    make(&world, EntityType::Npc, "Aria");
    write_fog(&world, b"before");
    let backup = create(&world.state).unwrap();
    make(&world, EntityType::Npc, "Borin");
    write_fog(&world, b"after");

    let campaign = restore(&world.state, None, &backup.file).unwrap();

    assert_eq!(campaign.name, "Saga");
    assert_eq!(npc_count(&world), 1);
    assert_eq!(fs::read(fog_file(&world)).unwrap(), b"before");
}

#[rstest]
fn restore_saves_the_current_state_first_and_clears_the_undo_history(world: World) {
    let backup = create(&world.state).unwrap();
    make(&world, EntityType::Npc, "Aria");
    assert_eq!(status(&world.state).unwrap(), (true, false));

    restore(&world.state, None, &backup.file).unwrap();

    assert_eq!(status(&world.state).unwrap(), (false, false));
    assert_eq!(
        kinds(&world),
        [BackupKind::BeforeRestore, BackupKind::Manual]
    );
    let safety = list(&world.state, None).unwrap().remove(0);
    restore(&world.state, None, &safety.file).unwrap();
    assert_eq!(npc_count(&world), 1);
}

#[rstest]
fn restore_leaves_no_temporary_files(world: World) {
    let backup = create(&world.state).unwrap();

    restore(&world.state, None, &backup.file).unwrap();

    assert!(root_files(&world)
        .iter()
        .all(|n| !n.starts_with(".restore")));
}

#[rstest]
fn a_leftover_journal_is_not_applied_to_the_restored_database(world: World) {
    let backup = create(&world.state).unwrap();
    let journal = root(&world).join("campaign.sqlite-journal");
    fs::write(&journal, vec![7u8; 2048]).unwrap();

    restore(&world.state, None, &backup.file).unwrap();

    assert!(!journal.exists());
    assert_eq!(npc_count(&world), 0);
}

#[rstest]
fn restore_rejects_a_name_that_is_not_in_the_listing(world: World) {
    create(&world.state).unwrap();
    fs::write(world.dir.path().join("evil.zip"), b"x").unwrap();

    let result = restore(&world.state, None, "../evil.zip");

    assert_eq!(
        result.unwrap_err(),
        AppError::NotFound("../evil.zip".into())
    );
}

#[rstest]
fn a_backup_that_is_not_a_zip_is_refused_and_the_campaign_untouched(world: World) {
    make(&world, EntityType::Npc, "Aria");
    fs::create_dir_all(root(&world).join("backups")).unwrap();
    fs::write(root(&world).join("backups").join(PLANTED), b"not a zip").unwrap();

    let result = restore(&world.state, None, PLANTED);

    assert_refused(&world, result);
    assert_eq!(npc_count(&world), 1);
    assert_eq!(kinds(&world), [BackupKind::Manual]);
}

#[rstest]
fn a_backup_with_a_damaged_database_is_refused(world: World) {
    let bad = world.dir.path().join("bad.sqlite");
    fs::write(&bad, vec![9u8; 8192]).unwrap();
    plant_db(&world, &bad);

    assert_refused(&world, restore(&world.state, None, PLANTED));
}

#[rstest]
fn a_backup_with_unexpected_files_is_refused(world: World) {
    plant(
        &world,
        &[
            Entry::Bytes("campaign.sqlite".into(), vec![]),
            Entry::Bytes("assets/x.png".into(), vec![]),
        ],
    );

    assert_refused(&world, restore(&world.state, None, PLANTED));
}

#[rstest]
fn a_backup_without_a_database_is_refused(world: World) {
    plant(&world, &[Entry::Bytes("assets/fog/a.png".into(), vec![])]);

    assert_refused(&world, restore(&world.state, None, PLANTED));
}

#[rstest]
fn a_backup_from_a_newer_version_is_refused(world: World) {
    let newer = world.dir.path().join("newer.sqlite");
    db::snapshot(&Connection::open(db_path(&world)).unwrap(), &newer).unwrap();
    Connection::open(&newer)
        .unwrap()
        .pragma_update(None, "user_version", 999)
        .unwrap();
    plant_db(&world, &newer);

    let result = restore(&world.state, None, PLANTED);

    assert!(matches!(&result, Err(AppError::InvalidArchive(m)) if m.contains("newer")));
}

#[rstest]
fn a_backup_without_a_campaign_is_refused(world: World) {
    let empty = world.dir.path().join("empty.sqlite");
    Connection::open(&empty)
        .unwrap()
        .execute_batch("CREATE TABLE campaign (id TEXT);")
        .unwrap();
    plant_db(&world, &empty);

    assert_refused(&world, restore(&world.state, None, PLANTED));
}

#[rstest]
fn a_failure_after_the_swap_began_puts_the_old_files_back(world: World) {
    make(&world, EntityType::Npc, "Aria");
    write_fog(&world, b"live fog");
    plant_db(&world, &unmigratable_db(&world));

    let result = restore(&world.state, None, PLANTED);

    assert!(result.is_err());
    assert_eq!(npc_count(&world), 1);
    assert_eq!(fs::read(fog_file(&world)).unwrap(), b"live fog");
    assert!(root_files(&world)
        .iter()
        .all(|n| !n.starts_with(".restore")));
    make(&world, EntityType::Npc, "Borin");
    assert_eq!(npc_count(&world), 2);
}

#[rstest]
fn the_backup_being_restored_is_not_rotated_out_when_the_restore_fails(world: World) {
    plant_db(&world, &unmigratable_db(&world));
    for _ in 0..KEEP - 1 {
        create(&world.state).unwrap();
    }
    assert_eq!(list(&world.state, None).unwrap().len(), KEEP);

    let result = restore(&world.state, None, PLANTED);

    assert!(result.is_err());
    let all = list(&world.state, None).unwrap();
    assert!(all.iter().any(|b| b.file == PLANTED));
}

#[rstest]
fn a_damaged_database_is_recovered_and_kept_aside(world: World) {
    make(&world, EntityType::Npc, "Aria");
    let backup = create(&world.state).unwrap();
    let dir = world.campaign_dir();
    close(&world.state).unwrap();
    fs::write(db_path(&world), vec![5u8; 8192]).unwrap();
    assert_eq!(
        open(&world.state, &dir).unwrap_err(),
        AppError::DamagedCampaign
    );

    let campaign = restore(&world.state, Some(&dir), &backup.file).unwrap();

    assert_eq!(campaign.name, "Saga");
    assert_eq!(npc_count(&world), 1);
    let kept = kept_folders(&world);
    assert_eq!(kept.len(), 1);
    assert_eq!(
        fs::read(kept[0].join("campaign.sqlite")).unwrap(),
        vec![5u8; 8192]
    );
    assert_eq!(kinds(&world), [BackupKind::Manual]);
}

#[rstest]
fn a_folder_without_a_database_can_be_restored(world: World) {
    let backup = create(&world.state).unwrap();
    let dir = world.campaign_dir();
    close(&world.state).unwrap();
    fs::remove_file(db_path(&world)).unwrap();

    restore(&AppState::default(), Some(&dir), &backup.file).unwrap();

    assert!(db_path(&world).is_file());
}

#[rstest]
fn a_folder_that_is_not_a_campaign_is_refused(world: World) {
    let nothing = world.dir.path().join("nothing");
    fs::create_dir_all(&nothing).unwrap();

    let result = restore(&AppState::default(), nothing.to_str(), "x.zip");

    assert_eq!(result.unwrap_err(), AppError::NotACampaign);
}

#[rstest]
fn restore_without_a_folder_needs_an_open_campaign() {
    let result = restore(&AppState::default(), None, "x.zip");

    assert_eq!(result.unwrap_err(), AppError::NoCampaignOpen);
}

#[rstest]
fn restoring_a_folder_replaces_another_open_campaign(world: World) {
    let backup = create(&world.state).unwrap();
    let dir = world.campaign_dir();
    let other = AppState::default();
    taleward_lib::commands::campaign::create(
        &other,
        &world.dir.path().join("library"),
        world.dir.path().to_str().unwrap(),
        "Other",
        "generic",
    )
    .unwrap();

    let campaign = restore(&other, Some(&dir), &backup.file).unwrap();

    assert_eq!(campaign.name, "Saga");
}

#[rstest]
fn the_commands_list_create_warn_and_restore(world: World) {
    let app = mock_app();
    app.manage(world.state);
    app.manage(SettingsFile(world.dir.path().join("settings.json")));

    let backup = create_backup(app.state()).unwrap();
    let listed = list_backups(app.state(), None).unwrap();
    let warned = backup_warning(app.state()).unwrap();
    let restored = restore_backup(
        app.handle().clone(),
        app.state(),
        app.state(),
        None,
        backup.file.clone(),
    )
    .unwrap();

    assert_eq!(listed, vec![backup]);
    assert_eq!(warned, None);
    assert_eq!(restored.name, "Saga");
}
