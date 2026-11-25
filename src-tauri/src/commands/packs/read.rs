//! Opens a pack file and checks it before anything reaches the campaign.

use super::validate::{bad, validate};
use crate::archive::{Archive, PACK_LIMITS};
use crate::commands::assets::{sha256_hex, FORMATS};
use crate::domain::pack::{Manifest, PackEntities, PackMap, PACK_FORMAT, PACK_FORMAT_VERSION};
use crate::error::AppError;
use image::{ImageFormat, ImageReader};
use serde::de::DeserializeOwned;
use std::fs;
use std::path::{Path, PathBuf};

/// Largest JSON entry accepted; a pack of several thousand entries stays well under it.
const MAX_JSON_BYTES: u64 = 64 << 20;
/// Total of all JSON entries, much smaller than what a pack of images may weigh.
const MAX_JSON_TOTAL: u64 = 128 << 20;
/// Longest side of an image and its largest pixel count: far above the 8000 x 8000 maps of
/// the spec, yet small enough to decode in memory.
const MAX_SIDE: u32 = 20_000;
const MAX_PIXELS: u64 = 200_000_000;
/// Largest image accepted; images are read whole to be hashed.
const MAX_IMAGE_BYTES: u64 = 256 << 20;
const MANIFEST: &str = "manifest.json";
const ENTITIES: &str = "entities.json";

/// A pack that passed every check except the content of its images.
pub(super) struct Pack {
    pub manifest: Manifest,
    pub entities: PackEntities,
    pub maps: Vec<PackMap>,
    /// File names found in `images/`.
    pub images: Vec<String>,
}

fn is_id(text: &str) -> bool {
    (1..=64).contains(&text.len())
        && text
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// `<sha256>.<ext>` with a supported extension, as the exporter names images.
pub(super) fn is_image_name(name: &str) -> bool {
    let Some((sha, ext)) = name.split_once('.') else {
        return false;
    };
    sha.len() == 64
        && sha.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
        && FORMATS.iter().any(|(e, _)| *e == ext)
}

fn read_json<T: DeserializeOwned>(
    archive: &mut Archive,
    budget: &mut u64,
    name: &str,
) -> Result<T, AppError> {
    let bytes = archive.read_entry(name, MAX_JSON_BYTES.min(*budget))?;
    *budget -= bytes.len() as u64;
    serde_json::from_slice(&bytes).map_err(|e| bad(format!("{name}: {e}")))
}

/// Reads the manifest, naming the problem when the file is not a pack this version understands.
fn read_manifest(archive: &mut Archive, budget: &mut u64) -> Result<Manifest, AppError> {
    let value: serde_json::Value = read_json(archive, budget, MANIFEST)?;
    if value["format"] != PACK_FORMAT {
        return Err(bad("the file is not a Taleward content pack"));
    }
    match value["formatVersion"].as_u64() {
        Some(v) if v == u64::from(PACK_FORMAT_VERSION) => {}
        Some(v) if v > u64::from(PACK_FORMAT_VERSION) => {
            return Err(bad("the pack was made by a newer version of Taleward"))
        }
        _ => return Err(bad("the pack has an unknown format version")),
    }
    serde_json::from_value(value).map_err(|e| bad(format!("{MANIFEST}: {e}")))
}

/// Opens `path` and returns its checked content; only the expected entries are allowed.
pub(super) fn load(path: &Path) -> Result<(Archive, Pack), AppError> {
    let mut archive = Archive::open(path, PACK_LIMITS)?;
    let (mut map_files, mut images) = (vec![], vec![]);
    for main in [MANIFEST, ENTITIES] {
        if !archive.entries().iter().any(|n| n == main) {
            return Err(bad(format!("{main} is missing")));
        }
    }
    for name in archive.entries() {
        match name.split_once('/') {
            None if name == MANIFEST || name == ENTITIES => {}
            Some(("maps", file)) if file.strip_suffix(".json").is_some_and(is_id) => {
                map_files.push(name.clone());
            }
            Some(("images", file)) if is_image_name(file) => images.push(file.to_owned()),
            _ => return Err(bad(format!("unexpected file {name}"))),
        }
    }
    let mut budget = MAX_JSON_TOTAL;
    let manifest = read_manifest(&mut archive, &mut budget)?;
    let entities = read_json(&mut archive, &mut budget, ENTITIES)?;
    let mut maps = vec![];
    for file in map_files {
        let map: PackMap = read_json(&mut archive, &mut budget, &file)?;
        if file != format!("maps/{}.json", map.id) {
            return Err(bad(format!("{file} holds another map")));
        }
        maps.push(map);
    }
    let pack = Pack {
        manifest,
        entities,
        maps,
        images,
    };
    validate(&pack)?;
    Ok((archive, pack))
}

/// Checks the header and the content of an image file: the format must be the one its name
/// says, the size within limits, and the pixels must decode.
fn check_image(file: &Path, ext: &str) -> bool {
    let open = || ImageReader::open(file).and_then(|r| r.with_guessed_format());
    let Ok(mut reader) = open() else {
        return false;
    };
    if reader.format().is_none() || reader.format() != ImageFormat::from_extension(ext) {
        return false;
    }
    let Ok((width, height)) = open()
        .map_err(|_| ())
        .and_then(|r| r.into_dimensions().map_err(|_| ()))
    else {
        return false;
    };
    let small = width <= MAX_SIDE
        && height <= MAX_SIDE
        && u64::from(width) * u64::from(height) <= MAX_PIXELS;
    // The checks above replace the decoder's own limits, which would refuse the largest image.
    reader.no_limits();
    small && reader.decode().is_ok()
}

/// Writes every image into `dir` after checking that it hashes to its name and is what its
/// extension says. Returns each file name with the file it was written to.
pub(super) fn stage_images(
    archive: &mut Archive,
    pack: &Pack,
    dir: &Path,
) -> Result<Vec<(String, PathBuf)>, AppError> {
    let mut staged = vec![];
    for name in &pack.images {
        let bytes = archive.read_entry(&format!("images/{name}"), MAX_IMAGE_BYTES)?;
        let file = dir.join(name);
        fs::write(&file, bytes)?;
        let (hash, ext) = name.split_once('.').unwrap_or_default();
        if sha256_hex(&file)? != hash || !check_image(&file, ext) {
            return Err(bad(format!("the image {name} is damaged or too large")));
        }
        staged.push((name.clone(), file));
    }
    Ok(staged)
}
