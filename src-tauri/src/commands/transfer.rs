mod markdown;

use crate::archive::{self, Archive, Entry, CAMPAIGN_LIMITS};
use crate::commands::campaign::{allow_assets, open, with_open, AppState, OpenCampaign, DB_FILE};
use crate::commands::fog::flush_all;
use crate::commands::player::close_window;
use crate::commands::settings::{remember_open, SettingsFile};
use crate::db::{self, assets, campaign, check, entities, events, folders, links, map_items, maps};
use crate::db::{guided_path, scratchpad, stat_templates};
use crate::domain::campaign::Campaign;
use crate::domain::export::{safe_folder_name, MarkdownExport};
use crate::domain::guided::STEPS;
use crate::domain::settings::Locale;
use crate::error::AppError;
use crate::settings;
use markdown::Snapshot;
use rusqlite::Connection;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Runtime, State};

const ASSETS: &str = "assets";
const BACKUPS: &str = "backups";
/// The fog masks are the only images the app rewrites while it runs.
const FOG_DIR: &str = "assets/fog";

fn invalid(message: &str) -> AppError {
    AppError::InvalidArchive(message.into())
}

/// A folder this module created: removed on drop unless `keep` is called.
struct Scratch {
    path: PathBuf,
    armed: bool,
}

impl Scratch {
    /// Creates `path`, which must not exist yet; its parent must.
    fn create(path: PathBuf) -> Result<Self, AppError> {
        fs::create_dir(&path)?;
        Ok(Self { path, armed: true })
    }

    /// A hidden work folder beside (or inside) `base`.
    fn work_in(base: &Path, purpose: &str) -> Result<Self, AppError> {
        Self::create(base.join(format!(".taleward-{purpose}-{}", db::new_id())))
    }

    /// Keeps the folder and returns its path.
    fn keep(mut self) -> PathBuf {
        self.armed = false;
        self.path.clone()
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        if self.armed {
            let _ = fs::remove_dir_all(&self.path);
        }
    }
}

/// `<parent>/<name>`, or `<name> (2)`, `<name> (3)`… when that exists.
fn free_path(parent: &Path, name: &str) -> PathBuf {
    let mut path = parent.join(name);
    let mut n = 1;
    while path.exists() {
        n += 1;
        path = parent.join(format!("{name} ({n})"));
    }
    path
}

/// What the app leaves beside a campaign: backups, a damaged database kept by a restore and a
/// restore in progress. Dropped on import.
fn is_leftover(name: &str) -> bool {
    is_junk(name)
        || name == BACKUPS
        || name.starts_with("campaign.damaged-")
        || name.starts_with(".restore-")
}

/// Files the app leaves behind or the OS adds; never exported, ignored on import.
fn is_junk(name: &str) -> bool {
    name.split('/').any(|part| {
        matches!(part, "__MACOSX" | ".DS_Store" | "Thumbs.db" | "desktop.ini")
            || part.starts_with("._")
    }) || name.ends_with(".part")
        || name.ends_with(".tmp")
}

/// Writes the open campaign as a zip at `dest`.
pub fn export_zip(state: &AppState, dest: &str) -> Result<(), AppError> {
    let dest = Path::new(dest);
    let parent = match dest.parent() {
        Some(p) if !p.as_os_str().is_empty() => p,
        _ => Path::new("."),
    };
    with_open(state, |open| refuse_inside_campaign(&open.root, parent))?;
    // Beside the destination, so the copy of the database is on the same disk.
    let work = Scratch::work_in(parent, "export")?;
    // The lock covers only what changes while the app runs: fog and the database. Images never
    // change, so the zip is written without it and other commands keep working.
    let entries = with_open(state, |open| stage(open, &work.path))?;
    archive::write(dest, &entries)
}

/// Saves the fog, snapshots the database and lists the files to zip.
fn stage(open: &mut OpenCampaign, work: &Path) -> Result<Vec<Entry>, AppError> {
    open.flush_fog()?;
    let database = work.join(DB_FILE);
    db::snapshot(&open.conn, &database)?;
    let mut entries = vec![Entry::File(DB_FILE.into(), database)];
    list_assets(&open.root, ASSETS, work, &mut entries)?;
    Ok(entries)
}

/// An export written inside the campaign folder would end up in the next export or backup.
fn refuse_inside_campaign(root: &Path, parent: &Path) -> Result<(), AppError> {
    let parent = if parent.as_os_str().is_empty() {
        Path::new(".")
    } else {
        parent
    };
    if let (Ok(parent), Ok(root)) = (parent.canonicalize(), root.canonicalize()) {
        if parent.starts_with(root) {
            return Err(AppError::InvalidInput(
                "choose a destination outside the campaign folder".into(),
            ));
        }
    }
    Ok(())
}

/// Adds the files of `dir` (relative name `rel`) to `entries`. Fog masks are copied to `work`
/// first because the app rewrites them.
fn list_assets(
    root: &Path,
    rel: &str,
    work: &Path,
    entries: &mut Vec<Entry>,
) -> Result<(), AppError> {
    let dir = root.join(rel);
    if !dir.is_dir() {
        return Ok(());
    }
    let mut children = fs::read_dir(&dir)?.collect::<Result<Vec<_>, _>>()?;
    children.sort_by_key(|c| c.file_name());
    for child in children {
        let name = format!("{rel}/{}", child.file_name().to_string_lossy());
        let kind = child.file_type()?;
        if kind.is_dir() {
            list_assets(root, &name, work, entries)?;
        } else if kind.is_file() && !is_junk(&name) {
            let source = if rel == FOG_DIR {
                let copy = work.join(child.file_name());
                fs::copy(child.path(), &copy)?;
                copy
            } else {
                child.path()
            };
            entries.push(Entry::File(name, source));
        }
    }
    Ok(())
}

/// Unpacks a campaign zip into a new folder under `parent_dir` and opens it.
pub fn import_zip(
    state: &AppState,
    zip_path: &str,
    parent_dir: &str,
) -> Result<Campaign, AppError> {
    let parent = Path::new(parent_dir);
    // The old campaign's fog is saved first: a failure here leaves everything as it was.
    flush_all(state)?;
    let mut archive = Archive::open(Path::new(zip_path), CAMPAIGN_LIMITS)?;
    let prefix = layout(archive.entries())?;
    // Unpacked beside the final place so the last step is a rename on the same disk.
    let work = Scratch::work_in(parent, "import")?;
    let unpacked = work.path.join("unpacked");
    archive.extract_all(&unpacked)?;
    let root = if prefix.is_empty() {
        unpacked
    } else {
        unpacked.join(prefix.trim_end_matches('/'))
    };
    let campaign = check_campaign(&root).map_err(|e| match e {
        AppError::DamagedCampaign | AppError::NotACampaign => {
            invalid("the campaign database is damaged or empty")
        }
        other => other,
    })?;
    // The app's own leftovers and OS junk are not part of the campaign.
    for child in fs::read_dir(&root)? {
        let child = child?;
        if is_leftover(&child.file_name().to_string_lossy()) {
            if child.file_type()?.is_dir() {
                fs::remove_dir_all(child.path())?;
            } else {
                fs::remove_file(child.path())?;
            }
        }
    }
    fs::create_dir(root.join(BACKUPS))?;
    let target = free_path(parent, &safe_folder_name(&campaign.name));
    fs::rename(&root, &target)?;
    let target_text = target.to_string_lossy();
    open(state, &target_text).inspect_err(|_| {
        let _ = fs::remove_dir_all(&target);
    })
}

/// Where the campaign sits in the archive: at the top, or inside one folder (`"X/"`), as when a
/// user zips a campaign folder by hand. Anything but the database and `assets/` is refused;
/// backups and OS junk are skipped.
fn layout(names: &[String]) -> Result<String, AppError> {
    let kept: Vec<&str> = names
        .iter()
        .map(String::as_str)
        .filter(|n| !is_junk(n))
        .collect();
    let top = kept.first().and_then(|n| n.split_once('/')).map(|(t, _)| t);
    let prefix = match top {
        Some(top) if !kept.contains(&DB_FILE) => format!("{top}/"),
        _ => String::new(),
    };
    for name in &kept {
        let known = name.strip_prefix(prefix.as_str()).is_some_and(|rest| {
            rest == DB_FILE
                || rest.starts_with(&format!("{ASSETS}/"))
                || is_leftover(rest.split('/').next().unwrap_or_default())
        });
        if !known {
            return Err(AppError::InvalidArchive(format!("unexpected file {name}")));
        }
    }
    if !kept.iter().any(|n| *n == format!("{prefix}{DB_FILE}")) {
        return Err(invalid("the archive holds no campaign"));
    }
    Ok(prefix)
}

/// Checks the unpacked database and returns its campaign. Runs before anything is opened.
fn check_campaign(root: &Path) -> Result<Campaign, AppError> {
    let path = root.join(DB_FILE);
    check::verify_file(&path)?;
    // Closed again before the folder is renamed: Windows cannot move an open file.
    let conn = db::open(&path)?;
    let campaign = campaign::get(&conn)?.ok_or(AppError::NotACampaign)?;
    check::check_path_columns(&conn)?;
    Ok(campaign)
}

/// Creates a file that must not exist yet, with its folders. Two names that only differ by
/// Unicode normalization are the same file on macOS; failing beats overwriting a note.
fn create_new(path: &Path) -> Result<File, AppError> {
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder)?;
    }
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(|e| match e.kind() {
            io::ErrorKind::AlreadyExists => AppError::Io(format!(
                "two entries would be saved as {}: rename one and export again",
                path.display()
            )),
            _ => e.into(),
        })
}

/// Writes the open campaign as Markdown files in a new folder under `parent_dir`.
pub fn markdown(
    state: &AppState,
    parent_dir: &str,
    locale: Locale,
) -> Result<MarkdownExport, AppError> {
    let (root, snapshot) = with_open(state, |open| {
        refuse_inside_campaign(&open.root, Path::new(parent_dir))?;
        Ok((open.root.clone(), snapshot(&open.conn)?))
    })?;
    let output = markdown::render(&snapshot, locale)?;
    let name = format!("{} (markdown)", safe_folder_name(&snapshot.campaign.name));
    let dir = Scratch::create(free_path(Path::new(parent_dir), &name))?;
    for (rel, text) in &output.notes {
        create_new(&dir.path.join(rel))?.write_all(text.as_bytes())?;
    }
    for (rel, source) in &output.attachments {
        // The folder may never have gone through the import check, so the name is checked again.
        // An image deleted by hand must not block the export of the notes.
        let from = root.join(source);
        if check::is_inside(source) && from.is_file() {
            io::copy(
                &mut File::open(from)?,
                &mut create_new(&dir.path.join(rel))?,
            )?;
        }
    }
    Ok(MarkdownExport {
        files: u32::try_from(output.notes.len()).unwrap_or(u32::MAX),
        path: dir.keep().to_string_lossy().into_owned(),
    })
}

/// Reads everything the export needs in a few queries.
fn snapshot(conn: &Connection) -> Result<Snapshot, AppError> {
    let campaign = campaign::get(conn)?.ok_or(AppError::NotACampaign)?;
    let fields = match campaign.stat_template_id.as_deref() {
        Some(id) => stat_templates::fields(conn, id)?.unwrap_or_default(),
        None => Vec::new(),
    };
    Ok(Snapshot {
        fields,
        entities: entities::all_rows(conn)?,
        folders: folders::all(conn)?,
        links: links::all(conn)?,
        maps: maps::list(conn)?,
        pins: map_items::all_pins(conn)?,
        areas: map_items::all_areas(conn)?,
        assets: assets::list(conn, false)?,
        events: events::list(conn)?,
        scratchpad: scratchpad::get(conn)?,
        guided: (1..=STEPS)
            .map(|n| guided_path::get(conn, n).map(|stored| stored.data))
            .collect::<Result<_, _>>()?,
        campaign,
    })
}

/// Exports the open campaign as a zip file.
#[tauri::command(async)]
#[specta::specta]
pub fn export_campaign_zip(state: State<'_, AppState>, dest: String) -> Result<(), AppError> {
    export_zip(&state, &dest)
}

/// Imports a campaign zip as a new campaign and opens it.
#[tauri::command(async)]
#[specta::specta]
pub fn import_campaign_zip<R: Runtime>(
    app: AppHandle<R>,
    settings: State<'_, SettingsFile>,
    state: State<'_, AppState>,
    zip_path: String,
    parent_dir: String,
) -> Result<Campaign, AppError> {
    let campaign = import_zip(&state, &zip_path, &parent_dir)?;
    close_window(&app)?;
    allow_assets(&app, &state)?;
    remember_open(&settings.0, &state);
    Ok(campaign)
}

/// Exports the open campaign as Markdown files.
#[tauri::command(async)]
#[specta::specta]
pub fn export_markdown(
    state: State<'_, AppState>,
    settings: State<'_, SettingsFile>,
    parent_dir: String,
) -> Result<MarkdownExport, AppError> {
    let locale = settings::load(&settings.0).locale.unwrap_or(Locale::En);
    markdown(&state, &parent_dir, locale)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;

    fn names(list: &[&str]) -> Vec<String> {
        list.iter().map(|n| (*n).to_owned()).collect()
    }

    #[rstest]
    #[case::top(&["campaign.sqlite", "assets/a.png"], "")]
    #[case::wrapped(&["Saga/campaign.sqlite", "Saga/assets/a.png"], "Saga/")]
    #[case::junk_and_backups_ignored(
        &["campaign.sqlite", "__MACOSX/._x", ".DS_Store", "assets/.DS_Store", "backups/old.zip"], ""
    )]
    #[case::wrapped_junk(&["Saga/campaign.sqlite", "__MACOSX/Saga/._campaign.sqlite"], "Saga/")]
    fn layout_finds_the_campaign(#[case] list: &[&str], #[case] prefix: &str) {
        assert_eq!(layout(&names(list)).unwrap(), prefix);
    }

    #[rstest]
    #[case::empty(&[])]
    #[case::no_database(&["assets/a.png"])]
    #[case::stray_file(&["campaign.sqlite", "notes.txt"])]
    #[case::stray_file_in_wrapper(&["Saga/campaign.sqlite", "Saga/notes.txt"])]
    #[case::two_folders(&["a/campaign.sqlite", "b/campaign.sqlite"])]
    #[case::database_too_deep(&["Saga/more/campaign.sqlite"])]
    fn layout_refuses_other_content(#[case] list: &[&str]) {
        assert!(matches!(
            layout(&names(list)),
            Err(AppError::InvalidArchive(_))
        ));
    }

    #[test]
    fn scratch_removes_its_folder_unless_kept() {
        let base = tempfile::tempdir().unwrap();
        let dropped = Scratch::create(base.path().join("a")).unwrap();
        let kept = Scratch::create(base.path().join("b")).unwrap();

        drop(dropped);
        let kept_path = kept.keep();

        assert!(!base.path().join("a").exists());
        assert!(kept_path.exists());
    }

    #[test]
    fn free_path_numbers_the_name_until_it_is_free() {
        let base = tempfile::tempdir().unwrap();
        fs::create_dir(base.path().join("Saga")).unwrap();
        fs::create_dir(base.path().join("Saga (2)")).unwrap();

        assert_eq!(free_path(base.path(), "Saga"), base.path().join("Saga (3)"));
        assert_eq!(free_path(base.path(), "Other"), base.path().join("Other"));
    }

    #[rstest]
    #[case("assets/a.png", false)]
    #[case("assets/a.png.part", true)]
    #[case("assets/fog/x.png.tmp", true)]
    #[case("assets/.DS_Store", true)]
    #[case("__MACOSX/a", true)]
    #[case("assets/._a.png", true)]
    fn junk_is_recognised(#[case] name: &str, #[case] junk: bool) {
        assert_eq!(is_junk(name), junk);
    }
}
