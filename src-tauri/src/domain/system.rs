use crate::domain::entity::{BoxColor, StatValue};
use crate::error::AppError;
use serde::{Deserialize, Serialize};
use specta::Type;
use std::collections::HashSet;

pub const FORMAT: &str = "taleward-system";
/// Version written by this app; versions 1 and 2 are still read.
pub const FORMAT_VERSION: u32 = 3;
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
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct StatField {
    pub key: String,
    pub label: String,
    #[serde(rename = "type")]
    pub field_type: FieldType,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub role: Option<FieldRole>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    /// Group id; in version 1 and 2 files a free-text label (see `derive_groups`).
    pub group: Option<String>,
    /// Value a new NPC starts with.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default: Option<StatValue>,
    /// Lower bound, number and modifier fields only.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min: Option<i32>,
    /// Upper bound, number and modifier fields only.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max: Option<i32>,
    /// One-line hint shown in the NPC form.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub help: Option<String>,
}

/// A named section of stat fields; array order is display order.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct SystemGroup {
    /// Slug referenced by `StatField::group`.
    pub id: String,
    pub label: String,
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

/// A game system file (`*.taleward-system.json`), format version 3.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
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
    /// Absent before version 3.
    #[serde(default)]
    pub groups: Vec<SystemGroup>,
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
        self.validate_conditions()?;
        self.validate_field_keys()?;
        self.validate_groups()?;
        self.fields
            .iter()
            .try_for_each(StatField::validate_constraints)
    }

    fn validate_field_keys(&self) -> Result<(), AppError> {
        match self.fields.iter().find(|f| !is_field_key(&f.key)) {
            Some(f) => Err(AppError::InvalidSystem(format!(
                "field key \"{}\" must be letters, digits or \"_\"",
                f.key
            ))),
            None => Ok(()),
        }
    }

    fn validate_groups(&self) -> Result<(), AppError> {
        let invalid = |msg: String| Err(AppError::InvalidSystem(msg));
        let mut ids = HashSet::new();
        let mut labels = HashSet::new();
        for group in &self.groups {
            if !is_slug(&group.id) {
                return invalid(format!(
                    "group id \"{}\" must be lowercase letters, digits, \"-\" or \"_\"",
                    group.id
                ));
            }
            if !ids.insert(group.id.as_str()) {
                return invalid(format!("duplicate group id \"{}\"", group.id));
            }
            let label = group.label.trim();
            if label.is_empty() {
                return invalid(format!("group \"{}\" has an empty label", group.id));
            }
            if !labels.insert(label.to_lowercase()) {
                return invalid(format!("duplicate group label \"{label}\""));
            }
        }
        for field in &self.fields {
            if let Some(group) = &field.group {
                if !ids.contains(group.as_str()) {
                    return invalid(format!(
                        "field \"{}\" uses unknown group \"{group}\"",
                        field.key
                    ));
                }
            }
        }
        Ok(())
    }

    /// Turns the free-text group labels of version 1 and 2 files into groups with slug ids.
    pub fn derive_groups(&mut self) {
        if !self.groups.is_empty() {
            return;
        }
        for field in &mut self.fields {
            let Some(label) = field.group.take() else {
                continue;
            };
            let label = label.trim().to_string();
            if label.is_empty() {
                continue;
            }
            let id = match self
                .groups
                .iter()
                .find(|g| g.label.to_lowercase() == label.to_lowercase())
            {
                Some(group) => group.id.clone(),
                None => {
                    let id = unique_id(&slugify(&label), &self.groups);
                    self.groups.push(SystemGroup {
                        id: id.clone(),
                        label,
                    });
                    id
                }
            };
            field.group = Some(id);
        }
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

impl StatField {
    fn validate_constraints(&self) -> Result<(), AppError> {
        let invalid = |msg: &str| {
            Err(AppError::InvalidSystem(format!(
                "field \"{}\": {msg}",
                self.key
            )))
        };
        let numeric = matches!(self.field_type, FieldType::Number | FieldType::Modifier);
        if !numeric && (self.min.is_some() || self.max.is_some()) {
            return invalid("min and max apply to number and modifier fields only");
        }
        if let (Some(min), Some(max)) = (self.min, self.max) {
            if min > max {
                return invalid("min must not exceed max");
            }
        }
        let Some(default) = &self.default else {
            return Ok(());
        };
        match (self.field_type, default) {
            (FieldType::Number | FieldType::Modifier, StatValue::Number(n)) => {
                if n.fract() != 0.0 {
                    return invalid("default must be a whole number");
                }
                let below = self.min.is_some_and(|m| *n < f64::from(m));
                let above = self.max.is_some_and(|m| *n > f64::from(m));
                if below || above {
                    return invalid("default is outside min and max");
                }
                Ok(())
            }
            (FieldType::Text, StatValue::Text(_)) | (FieldType::Bool, StatValue::Bool(_)) => Ok(()),
            (FieldType::Dice, StatValue::Text(t)) if is_dice_notation(t) => Ok(()),
            (FieldType::Dice, StatValue::Text(_)) => invalid("default is not dice notation"),
            _ => invalid("default does not match the field type"),
        }
    }
}

/// Dice terms joined by "+" or "-", each `NdM`, `dM` or a plain number; spaces are ignored.
fn is_dice_notation(text: &str) -> bool {
    let compact: String = text.chars().filter(|c| !c.is_whitespace()).collect();
    let digits = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_digit());
    !compact.is_empty()
        && compact.split(['+', '-']).all(|term| {
            let term = term.to_ascii_lowercase();
            match term.split_once('d') {
                Some((count, sides)) => (count.is_empty() || digits(count)) && digits(sides),
                None => digits(&term),
            }
        })
}

/// Lowercase ASCII text with every other run of characters turned into one "-".
fn slugify(label: &str) -> String {
    let mut slug = String::new();
    for c in label.chars() {
        if c.is_ascii_alphanumeric() {
            slug.push(c.to_ascii_lowercase());
        } else if !slug.ends_with('-') {
            slug.push('-');
        }
    }
    let slug = slug.trim_matches('-');
    if slug.is_empty() {
        "group".into()
    } else {
        slug.into()
    }
}

fn unique_id(base: &str, groups: &[SystemGroup]) -> String {
    let taken = |id: &str| groups.iter().any(|g| g.id == id);
    let mut id = base.to_string();
    let mut n = 2;
    while taken(&id) {
        id = format!("{base}-{n}");
        n += 1;
    }
    id
}

/// Letters, digits and "_", at least one character.
fn is_field_key(key: &str) -> bool {
    !key.is_empty() && key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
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
            default: None,
            min: None,
            max: None,
            help: None,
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
            groups: vec![],
        }
    }

    /// A v3 system parsed from JSON, so the new keys are written the way a file would.
    fn parsed(groups: serde_json::Value, fields: serde_json::Value) -> GameSystem {
        serde_json::from_value(serde_json::json!({
            "format": FORMAT, "formatVersion": 3, "id": "test", "name": "Test",
            "version": "1.0.0", "author": "Taleward", "license": "CC-BY-4.0",
            "groups": groups, "fields": fields,
        }))
        .unwrap()
    }

    fn one_field(extra: serde_json::Value) -> GameSystem {
        let mut f = serde_json::json!({ "key": "a", "label": "A", "type": "number" });
        f.as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        parsed(
            serde_json::json!([{ "id": "g", "label": "G" }]),
            serde_json::json!([f]),
        )
    }

    fn group_ids(s: &GameSystem) -> Vec<&str> {
        s.groups.iter().map(|g| g.id.as_str()).collect()
    }

    fn field_groups(s: &GameSystem) -> Vec<Option<&str>> {
        s.fields.iter().map(|f| f.group.as_deref()).collect()
    }

    fn labeled(labels: &[Option<&str>]) -> GameSystem {
        let fields = labels
            .iter()
            .enumerate()
            .map(|(i, g)| serde_json::json!({ "key": format!("k{i}"), "label": "K", "type": "number", "group": g }))
            .collect::<Vec<_>>();
        let mut s = parsed(serde_json::json!([]), serde_json::Value::Array(fields));
        s.format_version = 2;
        s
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
    #[case::future_version(GameSystem { format_version: 4, ..system(vec![field("a", None)]) })]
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
    #[case::v3(3)]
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

    #[rstest]
    #[case::space(serde_json::json!("hp max"))]
    #[case::dash(serde_json::json!("hp-max"))]
    fn validate_rejects_field_keys_with_invalid_characters(#[case] key: serde_json::Value) {
        let s = one_field(serde_json::json!({ "key": key }));
        assert!(matches!(s.validate(), Err(AppError::InvalidSystem(_))));
    }

    #[rstest]
    #[case::not_a_slug(serde_json::json!([{ "id": "Not A Slug", "label": "A" }]))]
    #[case::duplicate_id(serde_json::json!([{ "id": "a", "label": "A" }, { "id": "a", "label": "B" }]))]
    #[case::blank_label(serde_json::json!([{ "id": "a", "label": "  " }]))]
    #[case::duplicate_label_ignoring_case(
        serde_json::json!([{ "id": "a", "label": "Body" }, { "id": "b", "label": " body " }])
    )]
    fn validate_rejects_invalid_groups(#[case] groups: serde_json::Value) {
        let s = parsed(
            groups,
            serde_json::json!([{ "key": "a", "label": "A", "type": "number" }]),
        );
        assert!(matches!(s.validate(), Err(AppError::InvalidSystem(_))));
    }

    #[test]
    fn validate_rejects_a_field_in_a_missing_group() {
        let s = one_field(serde_json::json!({ "group": "nope" }));
        assert!(matches!(s.validate(), Err(AppError::InvalidSystem(_))));
    }

    #[rstest]
    #[case::min_on_text(serde_json::json!({ "type": "text", "min": 1 }))]
    #[case::max_on_bool(serde_json::json!({ "type": "bool", "max": 1 }))]
    #[case::min_above_max(serde_json::json!({ "min": 5, "max": 4 }))]
    #[case::number_default_given_text(serde_json::json!({ "default": "x" }))]
    #[case::bool_default_given_number(serde_json::json!({ "type": "bool", "default": 1 }))]
    #[case::text_default_given_number(serde_json::json!({ "type": "text", "default": 1 }))]
    #[case::dice_default_not_notation(serde_json::json!({ "type": "dice", "default": "2x6" }))]
    #[case::dice_default_given_number(serde_json::json!({ "type": "dice", "default": 6 }))]
    #[case::default_below_min(serde_json::json!({ "min": 1, "max": 30, "default": 0 }))]
    #[case::default_above_max(serde_json::json!({ "min": 1, "max": 30, "default": 31 }))]
    #[case::fractional_default(serde_json::json!({ "default": 1.5 }))]
    fn validate_rejects_invalid_field_constraints(#[case] extra: serde_json::Value) {
        let s = one_field(extra);
        assert!(matches!(s.validate(), Err(AppError::InvalidSystem(_))));
    }

    #[rstest]
    #[case::unknown_field_key(serde_json::json!({
        "format": FORMAT, "formatVersion": 3, "id": "t", "name": "T", "version": "1", "author": "a",
        "license": "l", "fields": [{ "key": "a", "label": "A", "type": "number", "colour": "red" }]
    }))]
    #[case::unknown_system_key(serde_json::json!({
        "format": FORMAT, "formatVersion": 3, "id": "t", "name": "T", "version": "1", "author": "a",
        "license": "l", "fields": [], "rarity": []
    }))]
    #[case::unknown_group_key(serde_json::json!({
        "format": FORMAT, "formatVersion": 3, "id": "t", "name": "T", "version": "1", "author": "a",
        "license": "l", "fields": [], "groups": [{ "id": "a", "label": "A", "icon": "x" }]
    }))]
    fn parsing_rejects_unknown_keys(#[case] json: serde_json::Value) {
        assert!(serde_json::from_value::<GameSystem>(json).is_err());
    }

    #[test]
    fn validate_accepts_a_system_using_every_new_key() {
        let s = parsed(
            serde_json::json!([{ "id": "body", "label": "Body" }, { "id": "mind_2", "label": "Mind" }]),
            serde_json::json!([
                { "key": "str_1", "label": "Str", "type": "number", "group": "body",
                  "default": 10, "min": 1, "max": 30, "help": "Raw power" },
                { "key": "wis", "label": "Wis", "type": "modifier", "group": "mind_2", "min": -5, "default": 0 },
                { "key": "name", "label": "Name", "type": "text", "default": "Anon" },
                { "key": "atk", "label": "Atk", "type": "dice", "default": "2d6 + 3 - d4" },
                { "key": "flat", "label": "Flat", "type": "dice", "default": "5" },
                { "key": "alive", "label": "Alive", "type": "bool", "default": true },
                { "key": "loose", "label": "Loose", "type": "number" }
            ]),
        );
        s.validate().unwrap();
    }

    #[test]
    fn derive_groups_builds_groups_from_labels_in_first_seen_order() {
        let mut s = labeled(&[
            Some("Hit Points"),
            None,
            Some("Abilities"),
            Some("Hit Points"),
        ]);

        s.derive_groups();

        assert_eq!(group_ids(&s), ["hit-points", "abilities"]);
        assert_eq!(s.groups[0].label, "Hit Points");
        assert_eq!(
            field_groups(&s),
            [
                Some("hit-points"),
                None,
                Some("abilities"),
                Some("hit-points")
            ]
        );
    }

    #[rstest]
    #[case::duplicate_slug(&["A b", "a-b", "a_b!"], &["a-b", "a-b-2", "a-b-3"])]
    #[case::empty_slug(&["!!!"], &["group"])]
    #[case::trims_dashes(&["  Saves  "], &["saves"])]
    fn derive_groups_makes_unique_slug_ids(#[case] labels: &[&str], #[case] ids: &[&str]) {
        let mut s = labeled(&labels.iter().map(|l| Some(*l)).collect::<Vec<_>>());

        s.derive_groups();

        assert_eq!(group_ids(&s), ids);
        s.validate().unwrap();
    }

    #[test]
    fn derive_groups_merges_labels_equal_after_trim_and_case() {
        let mut s = labeled(&[Some("Saves"), Some(" saves ")]);

        s.derive_groups();

        assert_eq!(group_ids(&s), ["saves"]);
        assert_eq!(s.groups[0].label, "Saves");
        assert_eq!(field_groups(&s), [Some("saves"), Some("saves")]);
        s.validate().unwrap();
    }

    #[test]
    fn derive_groups_drops_blank_labels() {
        let mut s = labeled(&[Some("  "), Some("Saves")]);

        s.derive_groups();

        assert_eq!(group_ids(&s), ["saves"]);
        assert_eq!(field_groups(&s), [None, Some("saves")]);
        s.validate().unwrap();
    }

    #[test]
    fn derive_groups_keeps_existing_groups() {
        let mut s = parsed(
            serde_json::json!([{ "id": "body", "label": "Body" }]),
            serde_json::json!([{ "key": "a", "label": "A", "type": "number", "group": "body" }]),
        );

        s.derive_groups();

        assert_eq!(group_ids(&s), ["body"]);
        assert_eq!(field_groups(&s), [Some("body")]);
    }

    #[test]
    fn built_in_systems_are_v3_and_dnd5e_has_bounded_ability_group() {
        let systems = built_in_systems();
        assert!(systems.iter().all(|s| s.format_version == 3));
        let dnd = &systems[1];
        assert_eq!(group_ids(dnd), ["abilities"]);
        let abilities: Vec<_> = dnd
            .fields
            .iter()
            .filter(|f| f.group.as_deref() == Some("abilities"))
            .collect();
        assert_eq!(abilities.len(), 6);
        assert!(abilities
            .iter()
            .all(|f| f.min == Some(1) && f.max == Some(30)));
    }

    #[test]
    fn new_field_keys_serialize_when_set() {
        let s = one_field(serde_json::json!({ "default": 3, "min": 1, "max": 9, "help": "h" }));
        let json = serde_json::to_value(&s.fields[0]).unwrap();
        assert_eq!(json["default"], 3.0);
        assert_eq!(
            (json["min"].as_i64(), json["max"].as_i64()),
            (Some(1), Some(9))
        );
        assert_eq!(json["help"], "h");
    }
}
