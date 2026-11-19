use crate::error::AppError;
use serde::{Deserialize, Serialize};
use specta::Type;
use std::collections::HashSet;

pub const FORMAT: &str = "taleward-system";
pub const SUPPORTED_VERSION: u32 = 1;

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

/// A game system file (`*.taleward-system.json`), format version 1.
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
        if self.format_version != SUPPORTED_VERSION {
            return invalid(format!(
                "unsupported formatVersion {} (supported: {SUPPORTED_VERSION})",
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
            format_version: SUPPORTED_VERSION,
            id: "test".into(),
            name: "Test".into(),
            version: "1.0.0".into(),
            author: "Taleward".into(),
            license: "CC-BY-4.0".into(),
            fields,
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
    #[case::future_version(GameSystem { format_version: 2, ..system(vec![field("a", None)]) })]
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
