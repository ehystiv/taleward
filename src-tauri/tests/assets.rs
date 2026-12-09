mod common;

use common::*;
use image::{ImageFormat, RgbImage};
use rstest::rstest;
use sha2::Digest;
use std::fs;
use std::path::Path;
use taleward_lib::commands::assets::{import, import_images, list, list_assets};
use taleward_lib::commands::campaign::{close_campaign, create_campaign, open_campaign, AppState};
use taleward_lib::commands::settings::SettingsFile;
use taleward_lib::commands::systems::LibraryDir;
use taleward_lib::commands::{entities, trash};
use taleward_lib::domain::asset::AssetFilter;
use taleward_lib::domain::entity::EntityType;
use taleward_lib::error::AppError;
use tauri::Manager;

/// Writes a solid-color image of the given format and returns its path as a string.
fn picture(dir: &Path, name: &str, w: u32, h: u32, shade: u8) -> String {
    let path = dir.join(name);
    let format = ImageFormat::from_path(&path).unwrap();
    RgbImage::from_pixel(w, h, image::Rgb([shade, 0, 0]))
        .save_with_format(&path, format)
        .unwrap();
    path.to_str().unwrap().into()
}

fn import_one(w: &World, path: String) -> taleward_lib::domain::asset::ImportedAsset {
    import(&w.state, &[path]).unwrap().remove(0)
}

fn asset_files(w: &World) -> Vec<String> {
    let mut names: Vec<String> = ["assets", "assets/thumbs"]
        .iter()
        .flat_map(|d| fs::read_dir(w.dir.path().join("Saga").join(d)).unwrap())
        .filter(|e| e.as_ref().unwrap().path().is_file())
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    names.sort();
    names
}

#[rstest]
#[case::png("a.png", "image/png")]
#[case::jpeg("a.JPG", "image/jpeg")]
fn import_stores_file_thumbnails_and_row(world: World, #[case] name: &str, #[case] mime: &str) {
    let src = tempfile::tempdir().unwrap();

    let result = import_one(&world, picture(src.path(), name, 1000, 500, 9));

    let asset = result.asset;
    assert!(!result.reused);
    assert_eq!((asset.width, asset.height), (Some(1000), Some(500)));
    assert_eq!(asset.mime, mime);
    assert_eq!(asset.sha256.len(), 64);
    assert!(asset.size_bytes > 0);
    for path in [&asset.path, &asset.thumb256, &asset.thumb768] {
        assert!(Path::new(path).is_file(), "{path} missing");
    }
    assert_eq!(
        image::image_dimensions(&asset.thumb256).unwrap(),
        (256, 128)
    );
    assert_eq!(
        image::image_dimensions(&asset.thumb768).unwrap(),
        (768, 384)
    );
}

#[rstest]
fn small_images_are_never_upscaled(world: World) {
    let src = tempfile::tempdir().unwrap();

    let asset = import_one(&world, picture(src.path(), "tiny.png", 40, 30, 1)).asset;

    assert_eq!(image::image_dimensions(&asset.thumb256).unwrap(), (40, 30));
    assert_eq!(image::image_dimensions(&asset.thumb768).unwrap(), (40, 30));
}

#[rstest]
fn same_bytes_under_another_name_are_reused(world: World) {
    let src = tempfile::tempdir().unwrap();
    let first = picture(src.path(), "a.png", 50, 50, 3);
    let copy = src.path().join("copy.png");
    fs::copy(&first, &copy).unwrap();

    let a = import_one(&world, first);
    let b = import_one(&world, copy.to_str().unwrap().into());

    assert!(b.reused);
    assert_eq!(a.asset, b.asset);
    assert_eq!(list(&world.state, AssetFilter::All).unwrap().len(), 1);
}

#[rstest]
fn unsupported_extension_is_rejected(world: World) {
    let src = tempfile::tempdir().unwrap();
    let path = src.path().join("notes.txt");
    fs::write(&path, "hello").unwrap();

    let err = import(&world.state, &[path.to_str().unwrap().into()]).unwrap_err();

    assert!(matches!(err, AppError::InvalidInput(_)));
}

#[rstest]
fn failed_import_leaves_no_files_or_rows(world: World) {
    let src = tempfile::tempdir().unwrap();
    let path = src.path().join("broken.png");
    fs::write(&path, "not an image").unwrap();

    let err = import(&world.state, &[path.to_str().unwrap().into()]).unwrap_err();

    assert!(matches!(err, AppError::InvalidInput(_)));
    assert!(asset_files(&world).is_empty());
    assert!(list(&world.state, AssetFilter::All).unwrap().is_empty());
}

#[rstest]
fn an_image_over_the_size_limit_is_refused_before_it_is_stored(world: World) {
    let src = tempfile::tempdir().unwrap();
    let path = picture(src.path(), "wide.png", 20_001, 1, 1);

    let err = import(&world.state, &[path]).unwrap_err();

    assert!(matches!(err, AppError::InvalidInput(m) if m.contains("too large")));
    assert!(asset_files(&world).is_empty());
}

#[rstest]
fn missing_source_file_is_an_io_error(world: World) {
    let err = import(&world.state, &["/nonexistent/x.png".into()]).unwrap_err();

    assert!(matches!(err, AppError::Io(_)));
}

#[rstest]
fn list_is_newest_first_and_tracks_usage(world: World) {
    let src = tempfile::tempdir().unwrap();
    let old = import_one(&world, picture(src.path(), "old.png", 10, 10, 1)).asset;
    let new = import_one(&world, picture(src.path(), "new.png", 10, 10, 2)).asset;
    let mut input = input(EntityType::Npc, "Aria");
    input.image_asset_id = Some(old.id.clone());
    let npc = entities::create(&world.state, input).unwrap();

    let all = list(&world.state, AssetFilter::All).unwrap();
    let unused = list(&world.state, AssetFilter::Unused).unwrap();
    assert_eq!(
        all.iter().map(|a| (&a.id, a.used_by)).collect::<Vec<_>>(),
        [(&new.id, 0), (&old.id, 1)]
    );
    assert_eq!(unused.len(), 1);
    assert_eq!(unused[0].id, new.id);

    trash::trash(&world.state, &npc.id).unwrap();

    assert_eq!(list(&world.state, AssetFilter::Unused).unwrap().len(), 2);
}

#[test]
fn opening_a_campaign_allows_its_assets_in_the_asset_protocol() {
    let app = tauri::test::mock_app();
    let library = tempfile::tempdir().unwrap();
    app.manage(AppState::default());
    app.manage(LibraryDir(library.path().to_path_buf()));
    app.manage(SettingsFile(library.path().join("settings.json")));
    let parent = tempfile::tempdir().unwrap();
    let src = tempfile::tempdir().unwrap();
    let parent_dir = parent.path().to_str().unwrap().to_string();

    create_campaign(
        app.handle().clone(),
        app.state(),
        app.state(),
        app.state(),
        parent_dir,
        "Saga".into(),
        "generic".into(),
    )
    .unwrap();
    let imported =
        import_images(app.state(), vec![picture(src.path(), "a.png", 10, 10, 1)]).unwrap();
    close_campaign(app.handle().clone(), app.state()).unwrap();
    let campaign_dir = parent.path().join("Saga").to_str().unwrap().to_string();
    open_campaign(app.handle().clone(), app.state(), app.state(), campaign_dir).unwrap();

    assert!(app
        .asset_protocol_scope()
        .is_allowed(&imported[0].asset.thumb256));
    assert_eq!(list_assets(app.state(), AssetFilter::All).unwrap().len(), 1);
}

#[rstest]
fn import_keeps_the_original_file_name(world: World) {
    let src = tempfile::tempdir().unwrap();

    let asset = import_one(&world, picture(src.path(), "cave map.png", 20, 20, 4)).asset;

    assert_eq!(asset.name, "cave map.png");
    assert!(asset.file_name.starts_with("assets/"));
}

#[rstest]
fn reimporting_keeps_the_first_name(world: World) {
    let src = tempfile::tempdir().unwrap();
    let first = picture(src.path(), "first.png", 20, 20, 5);
    let copy = src.path().join("second.png");
    fs::copy(&first, &copy).unwrap();

    import_one(&world, first);
    let again = import_one(&world, copy.to_str().unwrap().into());

    assert_eq!(again.asset.name, "first.png");
}

fn stored_file(w: &World, asset: &taleward_lib::domain::asset::Asset) -> std::path::PathBuf {
    w.dir.path().join("Saga").join(&asset.file_name)
}

#[rstest]
fn reimporting_the_file_from_the_campaign_assets_folder_keeps_it(world: World) {
    let src = tempfile::tempdir().unwrap();
    let first = import_one(&world, picture(src.path(), "a.png", 50, 50, 3)).asset;
    let stored = stored_file(&world, &first);
    let before = fs::read(&stored).unwrap();
    // A restore leaves the file without its row.
    world
        .state
        .0
        .lock()
        .unwrap()
        .as_ref()
        .unwrap()
        .conn
        .execute("DELETE FROM assets", [])
        .unwrap();

    let again = import_one(&world, stored.to_str().unwrap().into());

    assert!(!again.reused);
    assert_eq!(fs::read(&stored).unwrap(), before);
    assert_eq!(list(&world.state, AssetFilter::All).unwrap().len(), 1);
}

#[rstest]
fn a_failed_import_leaves_existing_files_alone(world: World) {
    let src = tempfile::tempdir().unwrap();
    let broken = src.path().join("broken.png");
    fs::write(&broken, "not an image").unwrap();
    let sha: String = sha2::Sha256::digest(b"not an image")
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    let existing = world
        .dir
        .path()
        .join("Saga")
        .join(format!("assets/{sha}.png"));
    fs::write(&existing, "not an image").unwrap();

    import(&world.state, &[broken.to_str().unwrap().into()]).unwrap_err();

    assert_eq!(fs::read_to_string(existing).unwrap(), "not an image");
}

#[rstest]
fn a_stored_file_with_the_wrong_content_is_repaired(world: World) {
    let src = tempfile::tempdir().unwrap();
    let path = picture(src.path(), "a.png", 50, 50, 3);
    let first = import_one(&world, path.clone()).asset;
    let stored = stored_file(&world, &first);
    world
        .state
        .0
        .lock()
        .unwrap()
        .as_ref()
        .unwrap()
        .conn
        .execute("DELETE FROM assets", [])
        .unwrap();
    fs::write(&stored, "garbage").unwrap();

    import_one(&world, path.clone());

    assert_eq!(fs::read(stored).unwrap(), fs::read(path).unwrap());
    assert!(asset_files(&world).iter().all(|n| !n.ends_with(".part")));
}

#[rstest]
fn a_read_only_source_imports_as_a_writable_copy(world: World) {
    let src = tempfile::tempdir().unwrap();
    let path = picture(src.path(), "a.png", 10, 10, 9);
    let mut permissions = fs::metadata(&path).unwrap().permissions();
    permissions.set_readonly(true);
    fs::set_permissions(&path, permissions).unwrap();

    let asset = import_one(&world, path).asset;

    assert!(!fs::metadata(asset.path).unwrap().permissions().readonly());
}
