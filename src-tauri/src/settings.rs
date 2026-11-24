//! The app-wide `settings.json` in the OS app-data folder, next to the system library.
use crate::domain::settings::Settings;
use crate::error::AppError;
use std::fs;
use std::path::Path;

/// Reads the settings; a missing or unreadable file means defaults, so startup never fails.
pub fn load(file: &Path) -> Settings {
    fs::read_to_string(file)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

/// Writes the settings through a temp file and a rename, so a crash cannot leave half a file.
pub fn save(file: &Path, settings: &Settings) -> Result<(), AppError> {
    let temp = file.with_extension("json.tmp");
    fs::write(&temp, serde_json::to_string_pretty(settings)? + "\n")?;
    Ok(fs::rename(temp, file)?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::settings::{Locale, RecentEntry};
    use rstest::rstest;

    #[rstest]
    #[case::missing(None)]
    #[case::corrupt(Some("{ not json"))]
    #[case::empty(Some(""))]
    #[case::wrong_shape(Some(r#"{"locale":"fr","recent":3}"#))]
    fn unusable_files_load_as_defaults(#[case] content: Option<&str>) {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("settings.json");
        if let Some(content) = content {
            fs::write(&file, content).unwrap();
        }

        assert_eq!(load(&file), Settings::default());
    }

    #[rstest]
    #[case::only_locale(r#"{"locale":"it"}"#, Some(Locale::It), 0)]
    #[case::only_recent(r#"{"recent":[{"path":"p","name":"n","openedAt":"t"}]}"#, None, 1)]
    #[case::unknown_field(r#"{"locale":"en","theme":"dark"}"#, Some(Locale::En), 0)]
    fn partial_files_keep_what_they_hold(
        #[case] content: &str,
        #[case] locale: Option<Locale>,
        #[case] recent: usize,
    ) {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("settings.json");
        fs::write(&file, content).unwrap();

        let settings = load(&file);

        assert_eq!(settings.locale, locale);
        assert_eq!(settings.recent.len(), recent);
    }

    #[test]
    fn saved_settings_round_trip_and_leave_no_temp_file() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("settings.json");
        let mut settings = Settings {
            locale: Some(Locale::It),
            ..Settings::default()
        };
        settings.record(RecentEntry {
            path: "p".into(),
            name: "n".into(),
            opened_at: "t".into(),
        });

        save(&file, &settings).unwrap();

        assert_eq!(load(&file), settings);
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn saving_into_a_missing_folder_fails() {
        let dir = tempfile::tempdir().unwrap();

        let result = save(&dir.path().join("nope/settings.json"), &Settings::default());

        assert!(matches!(result, Err(AppError::Io(_))));
    }
}
