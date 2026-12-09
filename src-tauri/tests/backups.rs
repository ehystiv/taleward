mod common;

use common::{make, npcs, world, World};
use rstest::rstest;
use rusqlite::Connection;
use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};
use taleward_lib::archive::{self, Archive, Entry, CAMPAIGN_LIMITS};
use taleward_lib::backups::{self, KEEP};
use taleward_lib::commands::backups::{
    backup_warning, create, create_backup, list, list_backups, restore, restore_backup, warning,
};
use taleward_lib::commands::campaign::{close, open, AppState};
use taleward_lib::commands::settings::SettingsFile;
use taleward_lib::db;
use taleward_lib::domain::backup::BackupKind;
use taleward_lib::domain::entity::EntityType;
use taleward_lib::domain::settings::Locale;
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
#[case::manual_only(12, 0, 12, 0)]
#[case::automatic_over_the_cap(2, 12, 2, KEEP)]
#[case::automatic_under_the_cap(0, 3, 0, 3)]
fn only_automatic_backups_are_rotated(
    world: World,
    #[case] manual: usize,
    #[case] automatic: usize,
    #[case] manual_left: usize,
    #[case] automatic_left: usize,
) {
    let conn = Connection::open(db_path(&world)).unwrap();
    for (kind, count) in [
        (BackupKind::Manual, manual),
        (BackupKind::Automatic, automatic),
    ] {
        for _ in 0..count {
            backups::create(&root(&world), &conn, kind, None).unwrap();
        }
    }

    let left = kinds(&world);

    let count = |kind| left.iter().filter(|k| **k == kind).count();
    assert_eq!(count(BackupKind::Manual), manual_left);
    assert_eq!(count(BackupKind::Automatic), automatic_left);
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
#[case::trigger("CREATE TRIGGER evil AFTER INSERT ON entities BEGIN SELECT 1; END;")]
#[case::unexpected_table("CREATE TABLE extra (x TEXT);")]
#[case::asset_outside_the_folder(
    "INSERT INTO assets (id, sha256, file_name, mime, created_at) VALUES ('a', '{h}', '../x', 'image/png', 'now');"
)]
fn a_hostile_backup_database_is_refused(world: World, #[case] sql: &str) {
    let hostile = world.dir.path().join("hostile.sqlite");
    db::snapshot(&Connection::open(db_path(&world)).unwrap(), &hostile).unwrap();
    Connection::open(&hostile)
        .unwrap()
        .execute_batch(&sql.replace("{h}", &"a".repeat(64)))
        .unwrap();
    plant_db(&world, &hostile);

    assert_refused(&world, restore(&world.state, None, PLANTED));
    assert_eq!(npc_count(&world), 0);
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
        Locale::En,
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

#[rstest]
#[case::empty(0)]
#[case::truncated(100)]
fn an_empty_or_truncated_database_is_damaged_not_migrated_nor_backed_up(
    world: World,
    #[case] bytes: usize,
) {
    let backup = create(&world.state).unwrap();
    let dir = world.campaign_dir();
    close(&world.state).unwrap();
    fs::write(db_path(&world), vec![0u8; bytes]).unwrap();

    let result = open(&world.state, &dir);

    assert_eq!(result.unwrap_err(), AppError::DamagedCampaign);
    assert_eq!(fs::metadata(db_path(&world)).unwrap().len(), bytes as u64);
    assert_eq!(list(&world.state, Some(&dir)).unwrap(), vec![backup]);
}

#[rstest]
fn a_missing_database_is_recovered_keeping_the_fog_that_had_no_copy(world: World) {
    let backup = create(&world.state).unwrap();
    write_fog(&world, b"live fog");
    let dir = world.campaign_dir();
    close(&world.state).unwrap();
    fs::remove_file(db_path(&world)).unwrap();

    restore(&AppState::default(), Some(&dir), &backup.file).unwrap();

    let kept = kept_folders(&world);
    assert_eq!(kept.len(), 1);
    assert_eq!(fs::read(kept[0].join("fog/m1.png")).unwrap(), b"live fog");
}

#[rstest]
fn a_damaged_database_keeps_its_fog_and_leaves_no_side_file(world: World) {
    let backup = create(&world.state).unwrap();
    write_fog(&world, b"live fog");
    let dir = world.campaign_dir();
    close(&world.state).unwrap();
    fs::write(db_path(&world), vec![5u8; 100]).unwrap();
    fs::write(root(&world).join("campaign.sqlite-journal"), b"j").unwrap();

    restore(&AppState::default(), Some(&dir), &backup.file).unwrap();

    let kept = kept_folders(&world);
    assert!(!root(&world).join("campaign.sqlite-journal").exists());
    assert_eq!(fs::read(kept[0].join("fog/m1.png")).unwrap(), b"live fog");
}

#[rstest]
fn a_folder_with_only_backups_still_counts_as_a_campaign(world: World) {
    create(&world.state).unwrap();
    close(&world.state).unwrap();
    fs::remove_file(db_path(&world)).unwrap();

    assert!(taleward_lib::backups::is_campaign_folder(&root(&world)));
    assert_eq!(
        open(&world.state, &world.campaign_dir()).unwrap_err(),
        AppError::NotACampaign
    );
}

#[rstest]
fn a_backup_stamped_in_the_future_does_not_stop_automatic_backups(world: World) {
    let dir = world.campaign_dir();
    plant_db(&world, &db_path(&world));
    fs::rename(
        root(&world).join("backups").join(PLANTED),
        root(&world).join("backups/29990101T000000Z-manual.zip"),
    )
    .unwrap();
    close(&world.state).unwrap();

    open(&world.state, &dir).unwrap();

    assert_eq!(kinds(&world), [BackupKind::Manual, BackupKind::Automatic]);
}

#[rstest]
fn the_new_backup_is_never_the_one_rotated_out(world: World) {
    // Ten backups stamped in the future would otherwise rank above the new one.
    for n in 1..=KEEP {
        plant_db(&world, &db_path(&world));
        fs::rename(
            root(&world).join("backups").join(PLANTED),
            root(&world).join(format!("299901{n:02}T000000Z-manual.zip")),
        )
        .unwrap();
    }

    let backup = create(&world.state).unwrap();

    assert!(list(&world.state, None)
        .unwrap()
        .iter()
        .any(|b| b.file == backup.file));
}

#[rstest]
fn a_fog_folder_that_cannot_be_read_fails_the_backup(world: World) {
    fs::create_dir_all(root(&world).join("assets")).unwrap();
    fs::write(root(&world).join("assets/fog"), b"not a folder").unwrap();

    assert!(create(&world.state).is_err());
    assert!(list(&world.state, None).unwrap().is_empty());
}

#[rstest]
fn names_with_impossible_dates_are_not_backups(world: World) {
    let dir = root(&world).join("backups");
    fs::create_dir_all(&dir).unwrap();
    for name in [
        "20261340T000000Z-manual.zip",
        "20260230T000000Z-manual.zip",
        "20261124T250000Z-manual.zip",
    ] {
        fs::write(dir.join(name), b"x").unwrap();
    }

    assert!(list(&world.state, None).unwrap().is_empty());
}

#[rstest]
fn a_new_backup_in_a_busy_second_never_reuses_a_name(world: World) {
    let first = create(&world.state).unwrap();
    let stamp = first.file.split('-').next().unwrap().to_owned();
    fs::write(
        root(&world)
            .join("backups")
            .join(format!("{stamp}-manual-5.zip")),
        b"x",
    )
    .unwrap();

    let next = create(&world.state).unwrap();

    assert!(next.file == format!("{stamp}-manual-6.zip") || !next.file.starts_with(&stamp));
}

#[rstest]
fn opening_removes_the_temporary_files_of_an_interrupted_backup(world: World) {
    let dir = world.campaign_dir();
    create(&world.state).unwrap();
    close(&world.state).unwrap();
    let leftover = root(&world).join("backups/20200101T000000Z.snapshot.tmp");
    fs::write(&leftover, b"x").unwrap();

    open(&world.state, &dir).unwrap();

    assert!(!leftover.exists());
}

#[rstest]
fn opening_finishes_a_restore_that_was_killed_after_the_old_database_moved_out(world: World) {
    let dir = world.campaign_dir();
    close(&world.state).unwrap();
    let old = root(&world).join(".restore-old");
    fs::create_dir(&old).unwrap();
    fs::write(old.join("state"), "out\n").unwrap();
    fs::rename(db_path(&world), old.join("campaign.sqlite")).unwrap();

    let campaign = open(&world.state, &dir).unwrap();

    assert_eq!(campaign.name, "Saga");
    assert!(!old.exists());
}

/// A copy of the campaign folder as a forced quit leaves it: a transaction spilled to the
/// database file, its rollback journal beside it, nothing committed.
fn with_hot_journal(world: &World) -> PathBuf {
    let copy = world.dir.path().join("Copy");
    fs::create_dir_all(&copy).unwrap();
    let conn = Connection::open(db_path(world)).unwrap();
    conn.execute_batch(
        "CREATE TABLE junk (x BLOB); PRAGMA cache_size = 10; PRAGMA cache_spill = 1; BEGIN;",
    )
    .unwrap();
    for _ in 0..200 {
        conn.execute("INSERT INTO junk VALUES (zeroblob(8000))", [])
            .unwrap();
    }
    let journal = root(world).join("campaign.sqlite-journal");
    assert!(journal.is_file(), "the transaction did not spill");
    fs::copy(db_path(world), copy.join("campaign.sqlite")).unwrap();
    fs::copy(journal, copy.join("campaign.sqlite-journal")).unwrap();
    conn.execute_batch("ROLLBACK").unwrap();
    copy
}

#[rstest]
fn a_campaign_left_with_a_hot_journal_opens_with_its_data_from_before_the_write(world: World) {
    close(&world.state).unwrap();
    let copy = with_hot_journal(&world);

    let campaign = open(&AppState::default(), copy.to_str().unwrap()).unwrap();

    assert_eq!(campaign.name, "Saga");
    let junk: i64 = Connection::open(copy.join("campaign.sqlite"))
        .unwrap()
        .query_row("SELECT count(*) FROM junk", [], |r| r.get(0))
        .unwrap();
    assert_eq!(junk, 0);
}

#[rstest]
fn the_automatic_backup_of_a_hot_journal_campaign_is_a_good_one(world: World) {
    close(&world.state).unwrap();
    let copy = with_hot_journal(&world);
    let state = AppState::default();
    open(&state, copy.to_str().unwrap()).unwrap();

    let backup = list(&state, None).unwrap().remove(0);
    let out = world.dir.path().join("hot-extracted");
    Archive::open(&copy.join("backups").join(backup.file), CAMPAIGN_LIMITS)
        .unwrap()
        .extract_all(&out)
        .unwrap();
    let check: String = Connection::open(out.join("campaign.sqlite"))
        .unwrap()
        .query_row("PRAGMA integrity_check", [], |r| r.get(0))
        .unwrap();
    assert_eq!(check, "ok");
}

#[rstest]
#[case::garbage(Some(vec![7u8; 8192]), AppError::DamagedCampaign)]
#[case::empty_file(Some(vec![]), AppError::DamagedCampaign)]
#[case::sound_but_no_campaign(None, AppError::NotACampaign)]
fn a_database_that_is_not_a_good_campaign_is_told_apart(
    world: World,
    #[case] bytes: Option<Vec<u8>>,
    #[case] expected: AppError,
) {
    close(&world.state).unwrap();
    match bytes {
        Some(bytes) => fs::write(db_path(&world), bytes).unwrap(),
        None => {
            Connection::open(db_path(&world))
                .unwrap()
                .execute_batch("DELETE FROM campaign")
                .unwrap();
        }
    }

    let result = open(&world.state, &world.campaign_dir());

    assert_eq!(result.unwrap_err(), expected);
}

#[rstest]
fn a_locked_database_is_not_called_damaged_and_is_not_set_aside(world: World) {
    let backup = create(&world.state).unwrap();
    let dir = world.campaign_dir();
    close(&world.state).unwrap();
    let holder = Connection::open(db_path(&world)).unwrap();
    holder.execute_batch("BEGIN EXCLUSIVE").unwrap();

    let opened = open(&world.state, &dir).unwrap_err();
    let restored = restore(&AppState::default(), Some(&dir), &backup.file).unwrap_err();

    assert!(matches!(opened, AppError::Database(_)), "{opened:?}");
    assert!(matches!(restored, AppError::Database(_)), "{restored:?}");
    assert!(kept_folders(&world).is_empty());
    assert!(db_path(&world).is_file());
}
