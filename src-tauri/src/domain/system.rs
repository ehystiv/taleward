use crate::error::AppError;
use serde::{Deserialize, Serialize};
use specta::Type;
use std::collections::HashSet;

const FORMAT: &str = "taleward-system";
const SUPPORTED_VERSION: u32 = 1;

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

/// Id and name of a game system, as listed in the picker.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct SystemSummary {
    pub id: String,
    pub name: String,
}

impl GameSystem {
    /// Checks the format header and the field list.
    pub fn validate(&self) -> Result<(), AppError> {
        let invalid = |msg: String| Err(AppError::InvalidSystem(msg));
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

    /// Id and name for the picker.
    pub fn summary(&self) -> SystemSummary {
        SystemSummary {
            id: self.id.clone(),
            name: self.name.clone(),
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
    fn validate_rejects_invalid_systems(#[case] s: GameSystem) {
        assert!(matches!(s.validate(), Err(AppError::InvalidSystem(_))));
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
