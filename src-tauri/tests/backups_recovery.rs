//! What `recover` makes of the folder when the app was killed at each point of a restore.
//! The leftover files are built by hand, following the order of the swap.

use rstest::rstest;
use std::fs;
use std::path::Path;
use taleward_lib::backups::recover;
use tempfile::TempDir;

type Files<'a> = &'a [(&'a str, &'a str)];

const OLD: &str = ".restore-old";

/// Every file under `dir` as (relative path, content), sorted; the state file is left out.
fn tree(dir: &Path) -> Vec<(String, String)> {
    fn walk(base: &Path, dir: &Path, out: &mut Vec<(String, String)>) {
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                walk(base, &path, out);
            } else {
                let name = path
                    .strip_prefix(base)
                    .unwrap()
                    .to_string_lossy()
                    .into_owned();
                out.push((name, fs::read_to_string(&path).unwrap()));
            }
        }
    }
    let mut out = Vec::new();
    walk(dir, dir, &mut out);
    out.sort();
    out
}

fn put(root: &Path, files: Files) {
    for (name, content) in files {
        let path = root.join(name);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, content).unwrap();
    }
}

fn expected(files: Files) -> Vec<(String, String)> {
    let mut all: Vec<_> = files
        .iter()
        .map(|(n, c)| ((*n).to_owned(), (*c).to_owned()))
        .collect();
    all.sort();
    all
}

/// A campaign folder with a leftover `.restore-old` in the given phase.
fn leftover(old_files: Files, root_files: Files, state: Option<&str>) -> TempDir {
    let dir = tempfile::tempdir().unwrap();
    fs::create_dir(dir.path().join(OLD)).unwrap();
    put(&dir.path().join(OLD), old_files);
    put(dir.path(), root_files);
    if let Some(state) = state {
        fs::write(dir.path().join(OLD).join("state"), state).unwrap();
    }
    dir
}

const OLD_ALL: Files = &[
    ("fog/a.png", "old fog"),
    ("campaign.sqlite-journal", "old journal"),
    ("campaign.sqlite", "old db"),
];
const BACK_ALL: Files = &[
    ("assets/fog/a.png", "old fog"),
    ("campaign.sqlite-journal", "old journal"),
    ("campaign.sqlite", "old db"),
];

/// Killed before the new database is in: the old campaign must be back, whole.
#[rstest]
#[case::before_the_state_was_written(&[], BACK_ALL, None, BACK_ALL)]
#[case::before_the_state_file_was_renamed(&[("state.tmp", "out\n")], BACK_ALL, None, BACK_ALL)]
#[case::nothing_moved_yet(&[], BACK_ALL, Some("out\n"), BACK_ALL)]
#[case::fog_moved_out(
    &[("fog/a.png", "old fog")],
    &[("campaign.sqlite", "old db")],
    Some("out\n"),
    &[("assets/fog/a.png", "old fog"), ("campaign.sqlite", "old db")]
)]
#[case::side_files_moved_out(
    &[("fog/a.png", "old fog"), ("campaign.sqlite-journal", "old journal")],
    &[("campaign.sqlite", "old db")],
    Some("out\n"),
    BACK_ALL
)]
#[case::database_moved_out(OLD_ALL, &[], Some("out\n"), BACK_ALL)]
#[case::all_out_and_state_in(OLD_ALL, &[], Some("in\n"), BACK_ALL)]
#[case::new_fog_in(OLD_ALL, &[("assets/fog/n.png", "new fog")], Some("in\n"), BACK_ALL)]
#[case::new_fog_and_database_in(
    OLD_ALL,
    &[("assets/fog/n.png", "new fog"), ("campaign.sqlite", "new db")],
    Some("in\n"),
    BACK_ALL
)]
#[case::recover_killed_after_the_database_was_put_back(
    &[("fog/a.png", "old fog"), ("campaign.sqlite-journal", "old journal")],
    &[("campaign.sqlite", "old db")],
    Some("out\n"),
    BACK_ALL
)]
#[case::recover_killed_after_the_new_files_were_removed(OLD_ALL, &[], Some("out\n"), BACK_ALL)]
fn an_unfinished_swap_is_undone(
    #[case] old: Files,
    #[case] now: Files,
    #[case] state: Option<&str>,
    #[case] after: Files,
) {
    let dir = leftover(old, now, state);

    recover(dir.path()).unwrap();

    assert_eq!(tree(dir.path()), expected(after));
    assert!(!dir.path().join(OLD).exists());
}

/// Killed once the new database was open: the restore stands and only the cleaning is left.
#[rstest]
#[case::old_files_deleted(None, &[("campaign.sqlite", "new db")])]
#[case::foreign_keep_name_ignored(Some("../outside"), &[("campaign.sqlite", "new db")])]
#[case::old_files_kept(
    Some("campaign.damaged-20261124T142200Z"),
    &[
        ("campaign.sqlite", "new db"),
        ("campaign.damaged-20261124T142200Z/campaign.sqlite", "old db"),
        ("campaign.damaged-20261124T142200Z/campaign.sqlite-journal", "old journal"),
        ("campaign.damaged-20261124T142200Z/fog/a.png", "old fog"),
    ]
)]
fn a_committed_swap_is_finished(#[case] keep: Option<&str>, #[case] after: Files) {
    let state = format!("committed\n{}", keep.unwrap_or(""));
    let dir = leftover(OLD_ALL, &[("campaign.sqlite", "new db")], Some(&state));

    recover(dir.path()).unwrap();

    assert_eq!(tree(dir.path()), expected(after));
    assert!(!dir.path().join(OLD).exists());
}

#[rstest]
#[case::undone(Some("out\n"))]
#[case::finished(Some("committed\ncampaign.damaged-x"))]
#[case::empty_leftover(None)]
fn recovering_twice_changes_nothing_more(#[case] state: Option<&str>) {
    let dir = leftover(OLD_ALL, &[], state);
    recover(dir.path()).unwrap();
    let once = tree(dir.path());

    recover(dir.path()).unwrap();

    assert_eq!(tree(dir.path()), once);
}

#[test]
fn a_folder_being_deleted_is_deleted_for_good() {
    let dir = tempfile::tempdir().unwrap();
    put(
        dir.path(),
        &[
            (".restore-trash/campaign.sqlite", "old db"),
            ("campaign.sqlite", "new db"),
        ],
    );

    recover(dir.path()).unwrap();

    assert_eq!(tree(dir.path()), expected(&[("campaign.sqlite", "new db")]));
}

#[test]
fn leftovers_without_a_state_but_with_files_are_never_deleted() {
    let dir = leftover(OLD_ALL, &[], None);

    recover(dir.path()).unwrap();

    assert!(dir.path().join(OLD).join("campaign.sqlite").is_file());
}

#[test]
fn only_the_temporary_files_this_app_makes_are_cleaned() {
    let dir = tempfile::tempdir().unwrap();
    put(
        dir.path(),
        &[
            ("backups/20261124T142200Z.snapshot.tmp", "x"),
            ("backups/20261124T142200Z-manual.zip.part", "x"),
            ("backups/20261124T142200Z-manual.zip", "keep"),
            ("backups/notes.tmp", "keep"),
            (".restore-staging/campaign.sqlite", "x"),
        ],
    );

    recover(dir.path()).unwrap();

    let names: Vec<String> = tree(dir.path()).into_iter().map(|(n, _)| n).collect();
    assert_eq!(
        names,
        ["backups/20261124T142200Z-manual.zip", "backups/notes.tmp"]
    );
}

#[test]
fn a_fog_folder_recreated_meanwhile_is_kept_aside_and_the_old_fog_wins() {
    let dir = leftover(
        &[("fog/a.png", "old fog")],
        &[
            ("assets/fog/n.png", "new fog"),
            ("campaign.sqlite", "old db"),
        ],
        Some("out\n"),
    );

    recover(dir.path()).unwrap();

    let all = tree(dir.path());
    let names: Vec<&str> = all.iter().map(|(n, _)| n.as_str()).collect();
    assert_eq!(names.len(), 3);
    assert!(all.contains(&("assets/fog/a.png".into(), "old fog".into())));
    assert!(all.contains(&("campaign.sqlite".into(), "old db".into())));
    assert!(names
        .iter()
        .any(|n| n.starts_with("campaign.damaged-") && n.ends_with("/fog/n.png")));
    assert!(!dir.path().join(OLD).exists());
}

#[test]
fn an_empty_fog_folder_recreated_meanwhile_does_not_block_recovery() {
    let dir = leftover(&[("fog/a.png", "old fog")], &[], Some("out\n"));
    fs::create_dir_all(dir.path().join("assets/fog")).unwrap();

    recover(dir.path()).unwrap();

    assert_eq!(
        tree(dir.path()),
        expected(&[("assets/fog/a.png", "old fog")])
    );
}
