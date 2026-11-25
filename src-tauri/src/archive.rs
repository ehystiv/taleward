//! Zip helpers shared by campaign backups, campaign export/import and content packs.

use crate::error::AppError;
use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

/// Bounds applied when reading an archive from an untrusted source.
#[derive(Debug, Clone, Copy)]
pub struct Limits {
    pub max_entries: usize,
    /// Total uncompressed bytes, counted while reading.
    pub max_bytes: u64,
}

/// Campaign zips hold every image, so they may be large.
pub const CAMPAIGN_LIMITS: Limits = Limits {
    max_entries: 100_000,
    max_bytes: 20 << 30,
};

/// Content packs hold a selection of entities, maps and images.
pub const PACK_LIMITS: Limits = Limits {
    max_entries: 20_000,
    max_bytes: 4 << 30,
};

/// One entry to write: its name inside the archive and where its bytes come from.
pub enum Entry {
    Bytes(String, Vec<u8>),
    File(String, PathBuf),
}

/// Formats that are already compressed; deflating them again only costs time.
fn is_compressed(name: &str) -> bool {
    let ext = name.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    matches!(
        ext.as_str(),
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "zip"
    )
}

fn invalid(e: impl std::fmt::Display) -> AppError {
    AppError::InvalidArchive(e.to_string())
}

/// Writes `entries` to `dest` through a temporary file beside it, so a failure never leaves a
/// partial archive behind.
pub fn write(dest: &Path, entries: &[Entry]) -> Result<(), AppError> {
    let mut tmp_name = dest.as_os_str().to_owned();
    tmp_name.push(".part");
    let tmp = PathBuf::from(tmp_name);
    let result = write_entries(&tmp, entries).and_then(|()| Ok(fs::rename(&tmp, dest)?));
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

fn write_entries(path: &Path, entries: &[Entry]) -> Result<(), AppError> {
    let mut zip = ZipWriter::new(File::create(path)?);
    for entry in entries {
        let name = match entry {
            Entry::Bytes(name, _) | Entry::File(name, _) => name,
        };
        let method = if is_compressed(name) {
            CompressionMethod::Stored
        } else {
            CompressionMethod::Deflated
        };
        // Large images need the zip64 extension.
        let options = SimpleFileOptions::default()
            .compression_method(method)
            .large_file(true);
        zip.start_file(name.as_str(), options).map_err(invalid)?;
        match entry {
            Entry::Bytes(_, bytes) => zip.write_all(bytes)?,
            Entry::File(_, source) => {
                io::copy(&mut File::open(source)?, &mut zip)?;
            }
        };
    }
    zip.finish().map_err(invalid)?.sync_all()?;
    Ok(())
}

/// A validated archive: safe names, no symlinks, no duplicates, bounded entry count.
pub struct Archive {
    zip: ZipArchive<File>,
    names: Vec<String>,
    /// Position in the zip of each file name.
    index: HashMap<String, usize>,
    /// Bytes still allowed to be read, shared by every read.
    remaining: u64,
}

impl Archive {
    /// Opens `path` and checks every entry against `limits`.
    pub fn open(path: &Path, limits: Limits) -> Result<Self, AppError> {
        let mut zip = ZipArchive::new(File::open(path)?).map_err(invalid)?;
        if zip.len() > limits.max_entries {
            return Err(invalid("too many entries"));
        }
        let mut names = Vec::new();
        let mut index = HashMap::new();
        let mut seen = HashSet::new();
        for i in 0..zip.len() {
            let file = zip.by_index_raw(i).map_err(invalid)?;
            if file.is_symlink() {
                return Err(invalid("symbolic links are not allowed"));
            }
            // `enclosed_name` silently drops a leading slash, so check the raw name too.
            let raw = file.name().map_err(invalid)?;
            if raw.starts_with(['/', '\\']) {
                return Err(invalid("absolute paths are not allowed"));
            }
            let path = file
                .enclosed_name()
                .ok_or_else(|| invalid("unsafe entry path"))?;
            let name = path
                .components()
                .map(|c| c.as_os_str().to_string_lossy())
                .collect::<Vec<_>>()
                .join("/");
            // Windows and macOS ignore case, so two such files would overwrite each other.
            if !seen.insert(name.to_lowercase()) {
                return Err(invalid(format!("duplicate entry {name}")));
            }
            if !file.is_dir() {
                index.insert(name.clone(), i);
                names.push(name);
            }
        }
        Ok(Self {
            zip,
            names,
            index,
            remaining: limits.max_bytes,
        })
    }

    /// Names of the files in the archive, with `/` separators.
    pub fn entries(&self) -> &[String] {
        &self.names
    }

    /// Reads one entry into memory, failing when it holds more than `max` bytes.
    pub fn read_entry(&mut self, name: &str, max: u64) -> Result<Vec<u8>, AppError> {
        let index = self.index_of(name)?;
        let file = self.zip.by_index(index).map_err(invalid)?;
        let mut bytes = Vec::new();
        file.take(max.min(self.remaining) + 1)
            .read_to_end(&mut bytes)?;
        let read = bytes.len() as u64;
        if read > max {
            return Err(invalid(format!("{name} is too large")));
        }
        if read > self.remaining {
            return Err(invalid("the archive is too large once read"));
        }
        self.remaining -= read;
        Ok(bytes)
    }

    /// Extracts every file into `dir`, which must be empty.
    pub fn extract_all(&mut self, dir: &Path) -> Result<(), AppError> {
        fs::create_dir_all(dir)?;
        if fs::read_dir(dir)?.next().is_some() {
            return Err(AppError::FolderNotEmpty);
        }
        for name in self.names.clone() {
            let target = dir.join(&name);
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent)?;
            }
            let index = self.index_of(&name)?;
            let file = self.zip.by_index(index).map_err(invalid)?;
            let copied = io::copy(
                &mut file.take(self.remaining + 1),
                &mut File::create(&target)?,
            )?;
            if copied > self.remaining {
                return Err(invalid("the archive is too large once extracted"));
            }
            self.remaining -= copied;
        }
        Ok(())
    }

    fn index_of(&self, name: &str) -> Result<usize, AppError> {
        self.index
            .get(name)
            .copied()
            .ok_or_else(|| AppError::NotFound(name.into()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::{fixture, rstest};
    use tempfile::TempDir;

    const LIMITS: Limits = Limits {
        max_entries: 10,
        max_bytes: 100,
    };

    #[fixture]
    fn dir() -> TempDir {
        tempfile::tempdir().unwrap()
    }

    fn bytes(name: &str, data: &[u8]) -> Entry {
        Entry::Bytes(name.into(), data.to_vec())
    }

    /// Writes a raw zip so tests can use names `write` would never produce.
    fn raw_zip(path: &Path, files: &[(&str, &[u8])]) {
        let mut zip = ZipWriter::new(File::create(path).unwrap());
        for (name, data) in files {
            zip.start_file(*name, SimpleFileOptions::default()).unwrap();
            zip.write_all(data).unwrap();
        }
        zip.finish().unwrap();
    }

    /// Rewrites a name in both headers; the writer refuses to produce such names itself.
    fn patch_names(path: &Path, from: &str, to: &str) {
        if from.is_empty() {
            return;
        }
        let mut data = fs::read(path).unwrap();
        let (from, to) = (from.as_bytes(), to.as_bytes());
        for i in 0..data.len() - from.len() {
            if &data[i..i + from.len()] == from {
                data[i..i + from.len()].copy_from_slice(to);
            }
        }
        fs::write(path, data).unwrap();
    }

    #[rstest]
    fn round_trips_bytes_and_files(dir: TempDir) {
        let source = dir.path().join("pic.png");
        fs::write(&source, b"image").unwrap();
        let zip_path = dir.path().join("a.zip");
        let entries = [
            bytes("campaign.json", b"{}"),
            Entry::File("assets/pic.png".into(), source),
        ];

        write(&zip_path, &entries).unwrap();
        let mut archive = Archive::open(&zip_path, LIMITS).unwrap();

        assert_eq!(archive.entries(), ["campaign.json", "assets/pic.png"]);
        assert_eq!(archive.read_entry("assets/pic.png", 10).unwrap(), b"image");
    }

    #[rstest]
    #[case::image("a.PNG", CompressionMethod::Stored)]
    #[case::json("a.json", CompressionMethod::Deflated)]
    fn picks_compression_by_extension(
        dir: TempDir,
        #[case] name: &str,
        #[case] expected: CompressionMethod,
    ) {
        let zip_path = dir.path().join("a.zip");
        write(&zip_path, &[bytes(name, &[0; 64])]).unwrap();

        let mut zip = ZipArchive::new(File::open(&zip_path).unwrap()).unwrap();

        assert_eq!(zip.by_index(0).unwrap().compression(), expected);
    }

    #[rstest]
    fn a_failed_write_leaves_no_files_behind(dir: TempDir) {
        let zip_path = dir.path().join("a.zip");
        let missing = Entry::File("x".into(), dir.path().join("missing"));

        assert!(write(&zip_path, &[missing]).is_err());

        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
    }

    #[rstest]
    #[case::escaping(&[("../evil", b"x".as_slice())], "", "")]
    #[case::absolute(&[("xetc/evil", b"x".as_slice())], "xetc/evil", "/etc/evil")]
    #[case::duplicate(&[("a/b", b"x".as_slice()), ("a/./b", b"y".as_slice())], "", "")]
    #[case::same_ignoring_case(&[("a.png", b"x".as_slice()), ("A.png", b"y".as_slice())], "", "")]
    fn open_rejects_unsafe_archives(
        dir: TempDir,
        #[case] files: &[(&str, &[u8])],
        #[case] from: &str,
        #[case] to: &str,
    ) {
        let zip_path = dir.path().join("a.zip");
        raw_zip(&zip_path, files);
        patch_names(&zip_path, from, to);

        let result = Archive::open(&zip_path, LIMITS);

        assert!(matches!(result, Err(AppError::InvalidArchive(_))));
    }

    #[rstest]
    fn open_rejects_symlinks(dir: TempDir) {
        let zip_path = dir.path().join("a.zip");
        let mut zip = ZipWriter::new(File::create(&zip_path).unwrap());
        zip.add_symlink("link", "/etc/passwd", SimpleFileOptions::default())
            .unwrap();
        zip.finish().unwrap();

        assert!(matches!(
            Archive::open(&zip_path, LIMITS),
            Err(AppError::InvalidArchive(_))
        ));
    }

    #[rstest]
    fn open_rejects_too_many_entries(dir: TempDir) {
        let zip_path = dir.path().join("a.zip");
        let names: Vec<String> = (0..11).map(|i| format!("f{i}")).collect();
        let files: Vec<(&str, &[u8])> =
            names.iter().map(|n| (n.as_str(), b"".as_slice())).collect();
        raw_zip(&zip_path, &files);

        assert!(matches!(
            Archive::open(&zip_path, LIMITS),
            Err(AppError::InvalidArchive(_))
        ));
    }

    #[rstest]
    fn read_entry_rejects_an_entry_over_the_cap(dir: TempDir) {
        let zip_path = dir.path().join("a.zip");
        raw_zip(&zip_path, &[("a", &[0; 20])]);
        let mut archive = Archive::open(&zip_path, LIMITS).unwrap();

        assert!(matches!(
            archive.read_entry("a", 10),
            Err(AppError::InvalidArchive(_))
        ));
        assert!(matches!(
            archive.read_entry("b", 10),
            Err(AppError::NotFound(_))
        ));
    }

    #[rstest]
    fn read_entry_shares_one_budget_between_reads(dir: TempDir) {
        let zip_path = dir.path().join("a.zip");
        raw_zip(&zip_path, &[("a", &[0; 60]), ("b", &[0; 60])]);
        let mut archive = Archive::open(&zip_path, LIMITS).unwrap();

        assert!(archive.read_entry("a", 100).is_ok());
        assert!(matches!(
            archive.read_entry("b", 100),
            Err(AppError::InvalidArchive(_))
        ));
    }

    #[rstest]
    fn extract_all_writes_nested_files(dir: TempDir) {
        let zip_path = dir.path().join("a.zip");
        raw_zip(&zip_path, &[("a/b.txt", b"hi")]);
        let out = dir.path().join("out");

        Archive::open(&zip_path, LIMITS)
            .unwrap()
            .extract_all(&out)
            .unwrap();

        assert_eq!(fs::read(out.join("a/b.txt")).unwrap(), b"hi");
    }

    #[rstest]
    fn extract_all_requires_an_empty_directory(dir: TempDir) {
        let zip_path = dir.path().join("a.zip");
        raw_zip(&zip_path, &[("a", b"x")]);
        let out = dir.path().join("out");
        fs::create_dir(&out).unwrap();
        fs::write(out.join("old"), b"x").unwrap();

        let result = Archive::open(&zip_path, LIMITS).unwrap().extract_all(&out);

        assert_eq!(result.unwrap_err(), AppError::FolderNotEmpty);
    }

    #[rstest]
    fn extract_all_counts_the_bytes_it_reads(dir: TempDir) {
        let zip_path = dir.path().join("a.zip");
        raw_zip(&zip_path, &[("a", &[0; 60]), ("b", &[0; 60])]);

        let result = Archive::open(&zip_path, LIMITS)
            .unwrap()
            .extract_all(&dir.path().join("out"));

        assert!(matches!(result, Err(AppError::InvalidArchive(_))));
    }
}
