use crate::commands::campaign::{with_open, AppState, OpenCampaign};
use crate::db::{self, assets, assets::AssetRow, campaign};
use crate::domain::asset::{Asset, AssetFilter, ImportedAsset};
use crate::domain::map::{MapTiles, TILE_SIZE};
use crate::error::AppError;
use crate::files;
use image::{DynamicImage, ImageFormat, ImageReader};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use tauri::State;

const THUMB_SIZES: [u32; 2] = [256, 768];

/// Allowed extensions and their MIME types.
pub(crate) const FORMATS: [(&str, &str); 5] = [
    ("png", "image/png"),
    ("jpg", "image/jpeg"),
    ("jpeg", "image/jpeg"),
    ("webp", "image/webp"),
    ("gif", "image/gif"),
];

fn thumb_path(root: &Path, sha256: &str, size: u32) -> PathBuf {
    root.join("assets")
        .join("thumbs")
        .join(format!("{sha256}_{size}.webp"))
}

fn to_asset(root: &Path, row: AssetRow) -> Asset {
    let path = root.join(&row.file_name);
    let size_bytes = fs::metadata(&path).map_or(0, |m| m.len().try_into().unwrap_or(u32::MAX));
    let text = |p: PathBuf| p.to_string_lossy().into_owned();
    Asset {
        thumb256: text(thumb_path(root, &row.sha256, 256)),
        thumb768: text(thumb_path(root, &row.sha256, 768)),
        path: text(path),
        id: row.id,
        sha256: row.sha256,
        name: row
            .original_name
            .unwrap_or_else(|| row.file_name.trim_start_matches("assets/").to_owned()),
        file_name: row.file_name,
        mime: row.mime,
        width: row.width,
        height: row.height,
        created_at: row.created_at,
        used_by: row.used_by,
        size_bytes,
    }
}

pub(crate) fn sha256_hex(path: &Path) -> Result<String, AppError> {
    let mut file = File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hasher
        .finalize()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect())
}

/// Longest side of an image and its largest pixel count: far above the 8000 x 8000 maps of
/// the spec, yet small enough to decode in memory.
const MAX_SIDE: u32 = 20_000;
const MAX_PIXELS: u64 = 200_000_000;

/// Whether an image of this size is small enough to decode in memory.
pub(crate) fn within_limits(width: u32, height: u32) -> bool {
    width <= MAX_SIDE && height <= MAX_SIDE && u64::from(width) * u64::from(height) <= MAX_PIXELS
}

fn bad_image(e: impl std::fmt::Display) -> AppError {
    AppError::InvalidInput(format!("unreadable image: {e}"))
}

/// A free name beside `path` for a file being written; `.part` files are never exported.
fn part_path(path: &Path) -> PathBuf {
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    path.with_file_name(format!("{name}.{}.part", db::new_id()))
}

/// Writes `path` through a temporary file and a rename, so an existing file is never left
/// half written.
fn write_atomic(
    path: &Path,
    write: impl FnOnce(&Path) -> Result<(), AppError>,
) -> Result<(), AppError> {
    let part = part_path(path);
    let done = write(&part)
        .and_then(|()| files::sync(&part))
        .and_then(|()| Ok(fs::rename(&part, path)?));
    if done.is_err() {
        let _ = fs::remove_file(&part);
        return done;
    }
    Ok(())
}

/// Writes the thumbnails, shrinking to fit the box and never upscaling.
fn write_thumbnails(
    root: &Path,
    sha256: &str,
    image: &DynamicImage,
    created: &mut Vec<PathBuf>,
) -> Result<(), AppError> {
    for size in THUMB_SIZES {
        let fitted = if image.width() <= size && image.height() <= size {
            image.clone()
        } else {
            image.thumbnail(size, size)
        };
        let path = thumb_path(root, sha256, size);
        let existed = path.exists();
        write_atomic(&path, |part| {
            // The WebP encoder only takes 8-bit channels.
            DynamicImage::ImageRgba8(fitted.to_rgba8())
                .save_with_format(part, ImageFormat::WebP)
                .map_err(bad_image)
        })?;
        if !existed {
            created.push(path);
        }
    }
    Ok(())
}

fn tiles_dir(root: &Path, sha256: &str) -> PathBuf {
    root.join("assets").join("tiles").join(sha256)
}

/// Where the tiles of a `width` x `height` image live and how many there are.
pub(crate) fn tile_layout(root: &Path, sha256: &str, width: u32, height: u32) -> MapTiles {
    MapTiles {
        size: TILE_SIZE,
        cols: width.div_ceil(TILE_SIZE),
        rows: height.div_ceil(TILE_SIZE),
        dir: tiles_dir(root, sha256).to_string_lossy().into_owned(),
    }
}

/// Cuts a map image into tiles, skipping the ones already written for this asset.
pub(crate) fn ensure_tiles(
    root: &Path,
    asset: &AssetRow,
    width: u32,
    height: u32,
) -> Result<MapTiles, AppError> {
    let tiles = tile_layout(root, &asset.sha256, width, height);
    let dir = PathBuf::from(&tiles.dir);
    let missing: Vec<(u32, u32)> = (0..tiles.rows)
        .flat_map(|row| (0..tiles.cols).map(move |col| (col, row)))
        .filter(|(col, row)| !dir.join(format!("{col}_{row}.webp")).exists())
        .collect();
    if missing.is_empty() {
        return Ok(tiles);
    }
    fs::create_dir_all(&dir)?;
    let image = image::open(root.join(&asset.file_name)).map_err(bad_image)?;
    for (col, row) in missing {
        let (x, y) = (col * TILE_SIZE, row * TILE_SIZE);
        let tile = image.crop_imm(x, y, TILE_SIZE.min(width - x), TILE_SIZE.min(height - y));
        let path = dir.join(format!("{col}_{row}.webp"));
        // The WebP encoder only takes 8-bit channels.
        let saved = DynamicImage::ImageRgba8(tile.to_rgba8())
            .save_with_format(&path, ImageFormat::WebP)
            .map_err(bad_image);
        if saved.is_err() {
            let _ = fs::remove_file(&path);
        }
        saved?;
    }
    Ok(tiles)
}

/// Copies the file into the campaign and makes its thumbnails. A good copy already there (the
/// source may be that very file) is left alone; a bad one is replaced. On failure only the
/// files this call created are removed.
fn store(
    root: &Path,
    source: &Path,
    sha256: &str,
    ext: &str,
    mime: &str,
) -> Result<AssetRow, AppError> {
    let mut created = Vec::new();
    let stored = copy_in(root, source, sha256, ext, mime, &mut created);
    if stored.is_err() {
        for path in created {
            let _ = fs::remove_file(path);
        }
    }
    stored
}

fn copy_in(
    root: &Path,
    source: &Path,
    sha256: &str,
    ext: &str,
    mime: &str,
    created: &mut Vec<PathBuf>,
) -> Result<AssetRow, AppError> {
    let file_name = format!("assets/{sha256}.{ext}");
    let dest = root.join(&file_name);
    fs::create_dir_all(root.join("assets").join("thumbs"))?;
    // Read the header first: decoding a huge image can exhaust the memory.
    let (source_width, source_height) = ImageReader::open(source)?
        .with_guessed_format()?
        .into_dimensions()
        .map_err(bad_image)?;
    if !within_limits(source_width, source_height) {
        return Err(AppError::InvalidInput(
            "the image is too large: at most 20000 px per side and 200 megapixels".into(),
        ));
    }
    if !dest.exists() || sha256_hex(&dest)? != sha256 {
        let existed = dest.exists();
        // Not `fs::copy`, which would copy a read-only flag too.
        write_atomic(&dest, |part| {
            io::copy(&mut File::open(source)?, &mut File::create(part)?)?;
            Ok(())
        })?;
        if !existed {
            created.push(dest.clone());
        }
    }
    let (width, height) = ImageReader::open(&dest)?
        .with_guessed_format()?
        .into_dimensions()
        .map_err(bad_image)?;
    write_thumbnails(
        root,
        sha256,
        &image::open(&dest).map_err(bad_image)?,
        created,
    )?;
    Ok(AssetRow {
        id: db::new_id(),
        sha256: sha256.into(),
        file_name,
        original_name: source.file_name().map(|n| n.to_string_lossy().into_owned()),
        mime: mime.into(),
        width: Some(width),
        height: Some(height),
        created_at: String::new(),
        used_by: 0,
    })
}

/// Runs `f` on the open campaign, which must still be the one the import started in.
pub fn locked<T>(
    state: &AppState,
    (root, campaign_id): &(PathBuf, String),
    f: impl FnOnce(&mut OpenCampaign) -> Result<T, AppError>,
) -> Result<T, AppError> {
    with_open(state, |open| {
        if open.root != *root || campaign_id_of(open)? != *campaign_id {
            return Err(AppError::InvalidInput(
                "the campaign was closed or changed during the import".into(),
            ));
        }
        f(open)
    })
}

fn campaign_id_of(open: &OpenCampaign) -> Result<String, AppError> {
    Ok(campaign::get(&open.conn)?.ok_or(AppError::NotACampaign)?.id)
}

/// The folder and id of the open campaign, to recognise it when the lock is taken again.
pub fn identity(state: &AppState) -> Result<(PathBuf, String), AppError> {
    with_open(state, |open| Ok((open.root.clone(), campaign_id_of(open)?)))
}

/// Imports one file. Hashing, decoding and thumbnails run without the campaign lock; it is
/// taken only to look the hash up and to insert the row.
fn import_one(
    state: &AppState,
    who: &(PathBuf, String),
    path: &str,
) -> Result<ImportedAsset, AppError> {
    let source = Path::new(path);
    let ext = source
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_lowercase)
        .unwrap_or_default();
    let mime = FORMATS
        .iter()
        .find(|(e, _)| *e == ext)
        .map(|(_, m)| *m)
        .ok_or_else(|| AppError::InvalidInput(format!("unsupported image type: {path}")))?;
    let sha256 = sha256_hex(source)?;
    let reuse = |row: AssetRow| ImportedAsset {
        asset: to_asset(&who.0, row),
        reused: true,
    };
    if let Some(row) = locked(state, who, |o| assets::find_by_sha(&o.conn, &sha256))? {
        return Ok(reuse(row));
    }
    let stored = store(&who.0, source, &sha256, &ext, mime)?;
    let inserted = locked(state, who, |open| {
        // Another import may have added the same image meanwhile.
        if let Some(row) = assets::find_by_sha(&open.conn, &sha256)? {
            return Ok(Err(row));
        }
        let mut row = stored;
        let tx = open.conn.transaction()?;
        row.created_at = db::now(&tx)?;
        assets::insert(&tx, &row)?;
        tx.commit()?;
        Ok(Ok(row))
    });
    match inserted {
        Ok(Ok(row)) => Ok(ImportedAsset {
            asset: to_asset(&who.0, row),
            reused: false,
        }),
        Ok(Err(row)) => Ok(reuse(row)),
        // The files stay, unused: another import may have just registered the same image.
        Err(e) => Err(e),
    }
}

/// Imports image files into the Collection, reusing assets with identical content.
/// Not undoable: it writes files on disk, and unused assets are harmless.
pub fn import(state: &AppState, paths: &[String]) -> Result<Vec<ImportedAsset>, AppError> {
    import_into(state, &identity(state)?, paths)
}

/// Imports image files into the Collection of one campaign, failing if it is no longer open.
pub(crate) fn import_into(
    state: &AppState,
    who: &(PathBuf, String),
    paths: &[String],
) -> Result<Vec<ImportedAsset>, AppError> {
    paths.iter().map(|p| import_one(state, who, p)).collect()
}

/// Lists the Collection, newest first.
pub fn list(state: &AppState, filter: AssetFilter) -> Result<Vec<Asset>, AppError> {
    with_open(state, |open| {
        let rows = assets::list(&open.conn, filter == AssetFilter::Unused)?;
        Ok(rows.into_iter().map(|r| to_asset(&open.root, r)).collect())
    })
}

/// Imports image files into the Collection.
#[tauri::command(async)]
#[specta::specta]
pub fn import_images(
    state: State<'_, AppState>,
    paths: Vec<String>,
) -> Result<Vec<ImportedAsset>, AppError> {
    import(&state, &paths)
}

/// Lists the Collection's images, newest first.
#[tauri::command]
#[specta::specta]
pub fn list_assets(
    state: State<'_, AppState>,
    filter: AssetFilter,
) -> Result<Vec<Asset>, AppError> {
    list(&state, filter)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn assets_without_an_original_name_show_their_storage_name() {
        let row = AssetRow {
            id: "i".into(),
            sha256: "abc".into(),
            file_name: "assets/abc.png".into(),
            original_name: None,
            mime: "image/png".into(),
            width: None,
            height: None,
            created_at: "n".into(),
            used_by: 0,
        };

        assert_eq!(to_asset(Path::new("/c"), row).name, "abc.png");
    }
}
