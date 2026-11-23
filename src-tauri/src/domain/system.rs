use crate::domain::entity::BoxColor;
use crate::error::AppError;
use serde::{Deserialize, Serialize};
use specta::Type;
use std::collections::HashSet;

pub const FORMAT: &str = "taleward-system";
/// Version written by this app; version 1 files (no conditions) are still read.
pub const FORMAT_VERSION: u32 = 2;
const OLDEST_VERSION: u32 = 1;

/// Value type of a stat field.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum FieldType {
    Number,
    Modifier,
    Text,
    Dice,
    Bool,
}

/// What Map Mode uses a field for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum FieldRole {
    Hp,
    Initiative,
}

/// One NPC stat field of a game system.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct StatField {
    pub key: String,
    pub label: String,
    #[serde(rename = "type")]
    pub field_type: FieldType,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub role: Option<FieldRole>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub group: Option<String>,
}

/// A status condition a token can carry, shown as a colored chip. Labels only, no rules text.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct SystemCondition {
    /// Slug: lowercase letters, digits, "-" or "_".
    pub key: String,
    pub label: String,
    pub color: BoxColor,
}

/// A game system file (`*.taleward-system.json`), format version 2.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GameSystem {
    pub format: String,
    pub format_version: u32,
    pub id: String,
    pub name: String,
    pub version: String,
    pub author: String,
    pub license: String,
    pub fields: Vec<StatField>,
    /// Absent in version 1 files.
    #[serde(default)]
    pub conditions: Vec<SystemCondition>,
}

/// Where a game system comes from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum SystemOrigin {
    BuiltIn,
    Library,
}

/// A game system as listed in the picker and the library.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct SystemSummary {
    pub id: String,
    pub name: String,
    pub version: String,
    pub author: String,
    pub license: String,
    pub origin: SystemOrigin,
}

/// A library file that could not be loaded, and why.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct BrokenSystem {
    pub file: String,
    pub reason: String,
}

/// Every available system plus the library files that were skipped.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct SystemList {
    pub systems: Vec<SystemSummary>,
    pub broken: Vec<BrokenSystem>,
}

/// Outcome of importing a system file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct ImportResult {
    pub system: SystemSummary,
    pub replaced: bool,
}

/// A field identified by key, with its label for display.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct FieldRef {
    pub key: String,
    pub label: String,
}

/// What switching a campaign to another system does to its fields, compared by key.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct SwitchPreview {
    /// In both systems: the NPC values keep showing.
    pub kept: Vec<FieldRef>,
    /// Only in the current system: values stay stored and show as "Other fields".
    pub moved: Vec<FieldRef>,
    /// Only in the target system: empty until filled in.
    pub added: Vec<FieldRef>,
}

impl GameSystem {
    /// Checks the format header and the field list.
    pub fn validate(&self) -> Result<(), AppError> {
        let invalid = |msg: String| Err(AppError::InvalidSystem(msg));
        let id_ok = !self.id.is_empty()
            && self
                .id
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
        if !id_ok {
            return invalid("the id must be letters, digits, \"-\" or \"_\"".into());
        }
        if self.format != FORMAT {
            return invalid(format!("unknown format \"{}\"", self.format));
        }
        if !(OLDEST_VERSION..=FORMAT_VERSION).contains(&self.format_version) {
            return invalid(format!(
                "unsupported formatVersion {} (supported: {OLDEST_VERSION} to {FORMAT_VERSION})",
                self.format_version
            ));
        }
        if self.fields.is_empty() {
            return invalid("a system needs at least one field".into());
        }
        let mut keys = HashSet::new();
        let mut roles = HashSet::new();
        for field in &self.fields {
            if field.key.trim().is_empty() {
                return invalid("field keys must not be empty".into());
            }
            if !keys.insert(field.key.as_str()) {
                return invalid(format!("duplicate field key \"{}\"", field.key));
            }
            if let Some(role) = field.role {
                if !roles.insert(role) {
                    return invalid(format!("more than one field has role {role:?}"));
                }
            }
        }
        self.validate_conditions()
    }

    fn validate_conditions(&self) -> Result<(), AppError> {
        let mut keys = HashSet::new();
        for condition in &self.conditions {
            if !is_slug(&condition.key) {
                return Err(AppError::InvalidSystem(format!(
                    "condition keys must be letters, digits, \"-\" or \"_\": \"{}\"",
                    condition.key
                )));
            }
            if condition.label.trim().is_empty() {
                return Err(AppError::InvalidSystem(
                    "condition labels must not be empty".into(),
                ));
            }
            if !keys.insert(condition.key.as_str()) {
                return Err(AppError::InvalidSystem(format!(
                    "duplicate condition key \"{}\"",
                    condition.key
                )));
            }
        }
        Ok(())
    }

    /// Listing entry for this system.
    pub fn summary(&self, origin: SystemOrigin) -> SystemSummary {
        SystemSummary {
            id: self.id.clone(),
            name: self.name.clone(),
            version: self.version.clone(),
            author: self.author.clone(),
            license: self.license.clone(),
            origin,
        }
    }

    /// How switching from this system to `target` treats fields.
    pub fn preview_switch(&self, target: &GameSystem) -> SwitchPreview {
        let field_ref = |f: &StatField| FieldRef {
            key: f.key.clone(),
            label: f.label.clone(),
        };
        let has = |s: &GameSystem, key: &str| s.fields.iter().any(|f| f.key == key);
        let pick = |from: &GameSystem, other: &GameSystem, in_other: bool| {
            from.fields
                .iter()
                .filter(|f| has(other, &f.key) == in_other)
                .map(field_ref)
                .collect()
        };
        SwitchPreview {
            kept: pick(target, self, true),
            moved: pick(self, target, false),
            added: pick(target, self, false),
        }
    }
}

/// Lowercase letters, digits, "-" and "_", at least one character.
pub fn is_slug(text: &str) -> bool {
    !text.is_empty()
        && text
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_')
}

/// Built-in systems embedded in the binary, Generic first.
pub fn built_in_systems() -> Vec<GameSystem> {
    [
        include_str!("../../systems/generic.taleward-system.json"),
        include_str!("../../systems/dnd5e.taleward-system.json"),
    ]
    .iter()
    // Built-ins are shipped with the app; a parse failure is a build-time bug caught by tests.
    .map(|json| serde_json::from_str(json).expect("built-in system file is valid"))
    .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;

    fn field(key: &str, role: Option<FieldRole>) -> StatField {
        StatField {
            key: key.into(),
            label: key.into(),
            field_type: FieldType::Number,
            role,
            group: None,
        }
    }

    fn system(fields: Vec<StatField>) -> GameSystem {
        GameSystem {
            format: FORMAT.into(),
            format_version: FORMAT_VERSION,
            id: "test".into(),
            name: "Test".into(),
            version: "1.0.0".into(),
            author: "Taleward".into(),
            license: "CC-BY-4.0".into(),
            fields,
            conditions: vec![],
        }
    }

    fn condition(key: &str, label: &str) -> SystemCondition {
        SystemCondition {
            key: key.into(),
            label: label.into(),
            color: BoxColor::Rose,
        }
    }

    fn with_conditions(conditions: Vec<SystemCondition>) -> GameSystem {
        GameSystem {
            conditions,
            ..system(vec![field("a", None)])
        }
    }

    #[test]
    fn every_built_in_system_is_valid() {
        let systems = built_in_systems();
        assert_eq!(systems.len(), 2);
        for s in systems {
            s.validate().unwrap();
        }
    }

    #[rstest]
    #[case::wrong_format(GameSystem { format: "other".into(), ..system(vec![field("a", None)]) })]
    #[case::future_version(GameSystem { format_version: 3, ..system(vec![field("a", None)]) })]
    #[case::version_zero(GameSystem { format_version: 0, ..system(vec![field("a", None)]) })]
    #[case::duplicate_condition(with_conditions(vec![condition("a", "A"), condition("a", "B")]))]
    #[case::empty_condition_key(with_conditions(vec![condition("", "A")]))]
    #[case::unsafe_condition_key(with_conditions(vec![condition("Out Of", "A")]))]
    #[case::custom_prefix_key(with_conditions(vec![condition("custom:x", "A")]))]
    #[case::blank_condition_label(with_conditions(vec![condition("a", " ")]))]
    #[case::duplicate_keys(system(vec![field("a", None), field("a", None)]))]
    #[case::empty_key(system(vec![field(" ", None)]))]
    #[case::same_role_twice(system(vec![
        field("a", Some(FieldRole::Hp)),
        field("b", Some(FieldRole::Hp)),
    ]))]
    #[case::no_fields(system(vec![]))]
    #[case::unsafe_id(GameSystem { id: "../x".into(), ..system(vec![field("a", None)]) })]
    fn validate_rejects_invalid_systems(#[case] s: GameSystem) {
        assert!(matches!(s.validate(), Err(AppError::InvalidSystem(_))));
    }

    #[rstest]
    #[case::v1(1)]
    #[case::v2(2)]
    fn validate_accepts_supported_versions(#[case] version: u32) {
        let s = GameSystem {
            format_version: version,
            ..with_conditions(vec![condition("a", "A")])
        };
        s.validate().unwrap();
    }

    #[test]
    fn built_in_systems_ship_conditions() {
        let systems = built_in_systems();
        assert!(systems.iter().all(|s| s.format_version == FORMAT_VERSION));
        assert_eq!(systems[0].conditions.len(), 5);
        assert_eq!(systems[1].conditions.len(), 15);
    }

    #[test]
    fn preview_switch_splits_fields_by_key() {
        let current = system(vec![field("a", None), field("b", None)]);
        let target = system(vec![field("b", None), field("c", None)]);

        let preview = current.preview_switch(&target);

        let keys = |v: &[FieldRef]| v.iter().map(|f| f.key.clone()).collect::<Vec<_>>();
        assert_eq!(keys(&preview.kept), ["b"]);
        assert_eq!(keys(&preview.moved), ["a"]);
        assert_eq!(keys(&preview.added), ["c"]);
    }

    #[test]
    fn field_serializes_type_and_skips_empty_options() {
        let json = serde_json::to_value(field("a", Some(FieldRole::Hp))).unwrap();
        assert_eq!(
            json,
            serde_json::json!({ "key": "a", "label": "a", "type": "number", "role": "hp" })
        );
    }
}
