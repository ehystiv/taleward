use serde::{Deserialize, Serialize};
use specta::Type;

/// Most campaigns kept in the recent list.
const MAX_RECENT: usize = 10;

/// A language the app is translated into.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum Locale {
    En,
    It,
}

/// One campaign in the recent list, as stored.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RecentEntry {
    pub path: String,
    pub name: String,
    /// ISO 8601 UTC.
    pub opened_at: String,
}

/// A recent campaign as listed, with whether its folder still holds a campaign.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RecentCampaign {
    pub path: String,
    pub name: String,
    pub opened_at: String,
    pub exists: bool,
}

/// The app-wide settings the frontend reads.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct AppSettings {
    pub locale: Option<Locale>,
}

/// Content of `settings.json`. Unknown fields are ignored so an older app can read a newer file.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub locale: Option<Locale>,
    /// Newest first, unique by path, at most `MAX_RECENT`.
    pub recent: Vec<RecentEntry>,
}

impl Settings {
    /// Puts a campaign at the top of the recent list, replacing its earlier entry.
    pub fn record(&mut self, entry: RecentEntry) {
        self.recent.retain(|e| e.path != entry.path);
        self.recent.insert(0, entry);
        self.recent.truncate(MAX_RECENT);
    }

    /// Updates the shown name of a recent campaign; false when it is not listed or already has it.
    pub fn rename(&mut self, path: &str, name: &str) -> bool {
        match self.recent.iter_mut().find(|e| e.path == path) {
            Some(entry) if entry.name != name => {
                entry.name = name.into();
                true
            }
            _ => false,
        }
    }

    /// Drops a campaign from the list; its files are never touched.
    pub fn forget(&mut self, path: &str) {
        self.recent.retain(|e| e.path != path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(path: &str) -> RecentEntry {
        RecentEntry {
            path: path.into(),
            name: path.to_uppercase(),
            opened_at: "t".into(),
        }
    }

    fn paths(settings: &Settings) -> Vec<&str> {
        settings.recent.iter().map(|e| e.path.as_str()).collect()
    }

    #[test]
    fn record_puts_the_newest_first() {
        let mut settings = Settings::default();

        settings.record(entry("a"));
        settings.record(entry("b"));

        assert_eq!(paths(&settings), ["b", "a"]);
    }

    #[test]
    fn record_moves_a_known_path_to_the_top_without_duplicating_it() {
        let mut settings = Settings::default();
        ["a", "b", "c"]
            .iter()
            .for_each(|p| settings.record(entry(p)));

        settings.record(RecentEntry {
            name: "Again".into(),
            ..entry("a")
        });

        assert_eq!(paths(&settings), ["a", "c", "b"]);
        assert_eq!(settings.recent[0].name, "Again");
    }

    #[test]
    fn record_keeps_the_ten_newest() {
        let mut settings = Settings::default();

        (0..12).for_each(|i| settings.record(entry(&i.to_string())));

        assert_eq!(settings.recent.len(), MAX_RECENT);
        assert_eq!(settings.recent[0].path, "11");
        assert_eq!(settings.recent[9].path, "2");
    }

    #[test]
    fn rename_changes_only_the_listed_entry() {
        let mut settings = Settings::default();
        settings.record(entry("a"));

        assert!(settings.rename("a", "New"));
        assert!(!settings.rename("a", "New"));
        assert!(!settings.rename("zzz", "Ignored"));

        assert_eq!(settings.recent.len(), 1);
        assert_eq!(settings.recent[0].name, "New");
    }

    #[test]
    fn forget_removes_the_entry() {
        let mut settings = Settings::default();
        settings.record(entry("a"));
        settings.record(entry("b"));

        settings.forget("a");

        assert_eq!(paths(&settings), ["b"]);
    }
}
