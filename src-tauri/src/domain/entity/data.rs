use super::{EntityType, JournalData};
use crate::domain::system::is_slug;
use crate::error::AppError;
use serde::{Deserialize, Serialize};
use specta::Type;
use std::collections::{BTreeMap, HashSet};

/// Value of one NPC stat; the stat template says which kind each key holds.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(untagged)]
pub enum StatValue {
    Bool(bool),
    Number(f64),
    Text(String),
}

/// Swatches available to NPC extra boxes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum BoxColor {
    Blue,
    Sage,
    Teal,
    Magenta,
    Rose,
    Amber,
    Violet,
    Green,
}

/// A titled free-text box on an NPC sheet.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct ExtraBox {
    pub id: String,
    pub title: String,
    pub text: String,
    pub color: BoxColor,
}

/// NPC `data`. Stats outside the current template stay here (no loss on template switch).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(default, deny_unknown_fields)]
pub struct NpcData {
    pub stats: BTreeMap<String, StatValue>,
    pub extra_boxes: Vec<ExtraBox>,
    pub notes_attacks: String,
    pub notes_spells: String,
    pub notes_gear: String,
}

/// Whether a place is a plain location or has maps.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum PlaceKind {
    #[default]
    Standard,
    Map,
}

/// Place `data`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(default, deny_unknown_fields)]
pub struct PlaceData {
    pub place_kind: PlaceKind,
}

/// Item `data`; `in_party_chest` is managed from milestone 9.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(default, deny_unknown_fields)]
pub struct ItemData {
    /// Key of a rarity of the campaign's game system.
    pub rarity: Option<String>,
    pub value: Option<f64>,
    pub weight: Option<f64>,
    pub attack: Option<String>,
    pub range: Option<String>,
    pub attack_bonus: Option<i32>,
    pub in_party_chest: bool,
}

/// Weapon, spell or ability.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum SpellKind {
    Weapon,
    #[default]
    Spell,
    Ability,
}

/// Weapon/spell `data`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(default, deny_unknown_fields)]
pub struct SpellData {
    pub spell_kind: SpellKind,
    pub range: Option<String>,
    pub area: Option<String>,
    pub duration: Option<String>,
    pub damage: Option<String>,
    pub concentration: bool,
    pub higher_levels: Option<String>,
}

/// Quest category; each has its own color.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum QuestCategory {
    Main,
    #[default]
    Side,
    Companion,
}

/// Quest progress.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum QuestStatus {
    #[default]
    Active,
    Completed,
    Failed,
}

/// One checklist line of a quest.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct Objective {
    pub id: String,
    pub text: String,
    pub done: bool,
}

/// Quest `data`; chain and sub-quest relations live in `links`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(default, deny_unknown_fields)]
pub struct QuestData {
    pub category: QuestCategory,
    pub status: QuestStatus,
    pub objectives: Vec<Objective>,
    pub reward: String,
    pub xp: Option<u32>,
}

/// Faction `data`; members and relations live in `links`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(default, deny_unknown_fields)]
pub struct FactionData {
    pub color: BoxColor,
    pub motto: String,
}

impl Default for FactionData {
    fn default() -> Self {
        Self {
            color: BoxColor::Blue,
            motto: String::new(),
        }
    }
}

/// `data` of types that have no type-specific fields.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct EmptyData {}

/// Typed `data` of an entity, tagged by its entity type (the tag is not stored in the database).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum EntityData {
    Quest(QuestData),
    Npc(NpcData),
    Faction(FactionData),
    Place(PlaceData),
    Item(ItemData),
    Spell(SpellData),
    Journal(JournalData),
    Note(EmptyData),
    Rule(EmptyData),
}

impl EntityData {
    /// The entity type this data belongs to.
    pub fn entity_type(&self) -> EntityType {
        match self {
            Self::Quest(_) => EntityType::Quest,
            Self::Faction(_) => EntityType::Faction,
            Self::Npc(_) => EntityType::Npc,
            Self::Place(_) => EntityType::Place,
            Self::Item(_) => EntityType::Item,
            Self::Spell(_) => EntityType::Spell,
            Self::Journal(_) => EntityType::Journal,
            Self::Note(_) => EntityType::Note,
            Self::Rule(_) => EntityType::Rule,
        }
    }

    /// Checks the rules serde cannot express.
    pub fn validate(&self) -> Result<(), AppError> {
        match self {
            Self::Npc(npc) => {
                let mut seen = HashSet::new();
                if npc.extra_boxes.iter().any(|b| !seen.insert(b.id.as_str())) {
                    return Err(AppError::InvalidInput("duplicate extra box id".into()));
                }
            }
            Self::Quest(quest) => {
                let mut seen = HashSet::new();
                if quest.objectives.iter().any(|o| !seen.insert(o.id.as_str())) {
                    return Err(AppError::InvalidInput("duplicate objective id".into()));
                }
                if quest.objectives.iter().any(|o| o.text.trim().is_empty()) {
                    return Err(AppError::InvalidInput("an objective is empty".into()));
                }
            }
            Self::Item(item) => {
                if item.rarity.as_deref().is_some_and(|r| !is_slug(r)) {
                    return Err(AppError::InvalidInput(
                        "the rarity must be a slug key".into(),
                    ));
                }
                let negative = |v: Option<f64>| v.is_some_and(|v| !v.is_finite() || v < 0.0);
                if negative(item.value) || negative(item.weight) {
                    return Err(AppError::InvalidInput(
                        "value and weight must not be negative".into(),
                    ));
                }
            }
            Self::Journal(journal) => journal.validate()?,
            _ => {}
        }
        Ok(())
    }

    /// JSON stored in `entities.data`, without the type tag.
    pub fn to_json(&self) -> Result<String, AppError> {
        let mut value = serde_json::to_value(self)?;
        if let Some(object) = value.as_object_mut() {
            object.remove("type");
        }
        Ok(value.to_string())
    }

    /// Parses `entities.data` of an entity of type `entity_type`.
    pub fn from_json(entity_type: EntityType, json: &str) -> Result<Self, AppError> {
        let mut value: serde_json::Value = serde_json::from_str(json)?;
        if let Some(object) = value.as_object_mut() {
            object.insert("type".into(), entity_type.as_str().into());
        }
        Ok(serde_json::from_value(value)?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;
    use serde_json::{json, Value};

    #[rstest]
    #[case::npc_full(json!({"type":"npc","stats":{"hp_max":12,"name":"x","flag":true},
        "extra_boxes":[{"id":"b","title":"T","text":"t","color":"teal"}],
        "notes_attacks":"a","notes_spells":"s","notes_gear":"g"}))]
    #[case::npc_empty(json!({"type":"npc"}))]
    #[case::place(json!({"type":"place","place_kind":"map"}))]
    #[case::item_with_a_custom_rarity(json!({"type":"item","rarity":"mythic"}))]
    #[case::item(json!({"type":"item","rarity":"very_rare","value":12.5,"weight":1,
        "attack":"1d8","range":"5 ft","attack_bonus":2,"in_party_chest":false}))]
    #[case::spell(json!({"type":"spell","spell_kind":"weapon","concentration":true,"damage":"2d6"}))]
    #[case::journal(json!({"type":"journal","date":{"kind":"real","date":"2026-01-31"}}))]
    #[case::note(json!({"type":"note"}))]
    #[case::rule(json!({"type":"rule"}))]
    #[case::quest_empty(json!({"type":"quest"}))]
    #[case::quest_full(json!({"type":"quest","category":"main","status":"failed",
        "objectives":[{"id":"o","text":"Find it","done":true}],"reward":"Gold","xp":250}))]
    #[case::faction_empty(json!({"type":"faction"}))]
    #[case::faction_full(json!({"type":"faction","color":"rose","motto":"Onward"}))]
    fn accepts_valid_payloads(#[case] payload: Value) {
        let data: EntityData = serde_json::from_value(payload).unwrap();

        assert!(data.validate().is_ok());
    }

    #[rstest]
    #[case::unknown_field(json!({"type":"npc","level":3}))]
    #[case::bad_stat_value(json!({"type":"npc","stats":{"hp":[1]}}))]
    #[case::bad_color(json!({"type":"npc","extra_boxes":[{"id":"b","title":"","text":"","color":"mauve"}]}))]
    #[case::bad_place_kind(json!({"type":"place","place_kind":"city"}))]
    #[case::string_value(json!({"type":"item","value":"cheap"}))]
    #[case::bad_spell_kind(json!({"type":"spell","spell_kind":"potion"}))]
    #[case::fields_on_note(json!({"type":"note","range":"x"}))]
    #[case::bad_quest_category(json!({"type":"quest","category":"epic"}))]
    #[case::bad_quest_status(json!({"type":"quest","status":"paused"}))]
    #[case::negative_xp(json!({"type":"quest","xp":-5}))]
    #[case::objective_missing_text(json!({"type":"quest","objectives":[{"id":"o","done":false}]}))]
    #[case::bad_faction_color(json!({"type":"faction","color":"mauve"}))]
    #[case::unknown_faction_field(json!({"type":"faction","leader":"x"}))]
    fn rejects_invalid_payloads(#[case] payload: Value) {
        assert!(serde_json::from_value::<EntityData>(payload).is_err());
    }

    #[rstest]
    #[case::bad_journal_date(json!({"type":"journal","date":{"kind":"real","date":"2026-02-30"}}))]
    #[case::non_slug_rarity(json!({"type":"item","rarity":"Very Rare"}))]
    #[case::negative_value(json!({"type":"item","value":-1}))]
    #[case::negative_weight(json!({"type":"item","weight":-0.5}))]
    #[case::duplicate_box_ids(json!({"type":"npc","extra_boxes":[
        {"id":"b","title":"","text":"","color":"sage"},
        {"id":"b","title":"","text":"","color":"blue"}]}))]
    #[case::duplicate_objective_ids(json!({"type":"quest","objectives":[
        {"id":"o","text":"a","done":false},{"id":"o","text":"b","done":false}]}))]
    #[case::blank_objective(json!({"type":"quest","objectives":[{"id":"o","text":"  ","done":false}]}))]
    fn validation_rejects_rule_violations(#[case] payload: Value) {
        let data: EntityData = serde_json::from_value(payload).unwrap();

        assert!(matches!(data.validate(), Err(AppError::InvalidInput(_))));
    }

    #[test]
    fn stored_json_has_no_type_tag_and_round_trips() {
        let data = EntityData::Spell(SpellData {
            concentration: true,
            ..Default::default()
        });

        let json = data.to_json().unwrap();

        assert!(!json.contains("\"type\""));
        assert_eq!(
            EntityData::from_json(EntityType::Spell, &json).unwrap(),
            data
        );
    }

    #[test]
    fn stored_json_of_the_wrong_type_is_rejected() {
        let json = EntityData::Item(ItemData::default()).to_json().unwrap();

        assert!(EntityData::from_json(EntityType::Place, &json).is_err());
    }
}
