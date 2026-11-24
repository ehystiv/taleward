use super::entity::EntitySummary;
use crate::error::AppError;
use serde::{Deserialize, Serialize};
use specta::Type;

/// Number of steps of the guided path.
pub const STEPS: u8 = 7;
/// Outcomes of the narrative fork.
pub const OUTCOMES: usize = 2;
/// Rooms of the dungeon.
pub const ROOMS: usize = 5;

/// A name with a free text, the shape of most steps.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(default, deny_unknown_fields)]
pub struct StepText {
    pub name: String,
    pub text: String,
}

/// Antagonist fields.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(default, deny_unknown_fields)]
pub struct Antagonist {
    pub name: String,
    pub look: String,
    pub motivation: String,
}

/// The two outcomes of the narrative fork.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(default, deny_unknown_fields)]
pub struct Fork {
    pub outcomes: [StepText; OUTCOMES],
}

/// The dungeon and its rooms, in order.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(default, deny_unknown_fields)]
pub struct Dungeon {
    pub name: String,
    pub rooms: [StepText; ROOMS],
}

/// The fields of one step, tagged by step; the step number is its position in this list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "step", rename_all = "snake_case")]
pub enum GuidedStep {
    Setting(StepText),
    Incident(StepText),
    Backstory(StepText),
    Antagonist(Antagonist),
    Hooks(StepText),
    Fork(Fork),
    Dungeon(Dungeon),
}

impl GuidedStep {
    /// The step with every field empty; `None` when `number` is not 1..=7.
    pub fn empty(number: u8) -> Option<Self> {
        Some(match number {
            1 => Self::Setting(Default::default()),
            2 => Self::Incident(Default::default()),
            3 => Self::Backstory(Default::default()),
            4 => Self::Antagonist(Default::default()),
            5 => Self::Hooks(Default::default()),
            6 => Self::Fork(Default::default()),
            7 => Self::Dungeon(Default::default()),
            _ => return None,
        })
    }

    /// The step number, 1..=7.
    pub fn number(&self) -> u8 {
        match self {
            Self::Setting(_) => 1,
            Self::Incident(_) => 2,
            Self::Backstory(_) => 3,
            Self::Antagonist(_) => 4,
            Self::Hooks(_) => 5,
            Self::Fork(_) => 6,
            Self::Dungeon(_) => 7,
        }
    }
}

/// What `guided_path.data` holds: the fields and the entities the last transfer created.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct StoredStep {
    pub data: GuidedStep,
    /// Ids in creation order; the first is the step's main entity.
    pub created: Vec<String>,
}

impl StoredStep {
    /// A step nobody has touched yet.
    pub fn empty(number: u8) -> Result<Self, AppError> {
        Ok(Self {
            data: GuidedStep::empty(number)
                .ok_or_else(|| AppError::InvalidInput("the step must be 1 to 7".into()))?,
            created: vec![],
        })
    }
}

/// One step as the UI shows it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GuidedStepView {
    pub data: GuidedStep,
    /// What the last transfer created and is not in the Trash.
    pub created: Vec<EntitySummary>,
    /// False while something the last transfer created is still alive.
    pub can_transfer: bool,
}

/// The seven steps, in order.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GuidedPath {
    pub steps: Vec<GuidedStepView>,
}

/// Texts the core cannot produce itself because it has no UI language.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TransferLabels {
    /// Names for dungeon rooms left unnamed, in room order.
    pub room_names: [String; ROOMS],
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;
    use serde_json::{json, Value};

    #[rstest]
    #[case::setting(json!({"step":"setting","name":"Port","text":"Foggy"}))]
    #[case::antagonist(json!({"step":"antagonist","name":"Ilvra","look":"Coat","motivation":"Debt"}))]
    #[case::empty_fork(json!({"step":"fork"}))]
    #[case::dungeon(json!({"step":"dungeon","name":"Vault","rooms":[{},{},{},{},{"name":"Boss"}]}))]
    fn accepts_valid_steps(#[case] payload: Value) {
        assert!(serde_json::from_value::<GuidedStep>(payload).is_ok());
    }

    #[rstest]
    #[case::unknown_step(json!({"step":"epilogue"}))]
    #[case::unknown_field(json!({"step":"setting","mood":"dark"}))]
    #[case::one_outcome(json!({"step":"fork","outcomes":[{}]}))]
    #[case::three_outcomes(json!({"step":"fork","outcomes":[{},{},{}]}))]
    #[case::four_rooms(json!({"step":"dungeon","rooms":[{},{},{},{}]}))]
    #[case::six_rooms(json!({"step":"dungeon","rooms":[{},{},{},{},{},{}]}))]
    #[case::unknown_room_field(json!({"step":"dungeon","rooms":[{"loot":1},{},{},{},{}]}))]
    fn rejects_invalid_steps(#[case] payload: Value) {
        assert!(serde_json::from_value::<GuidedStep>(payload).is_err());
    }

    #[test]
    fn every_step_number_has_an_empty_step_that_knows_its_number() {
        for number in 1..=STEPS {
            assert_eq!(GuidedStep::empty(number).unwrap().number(), number);
        }
    }

    #[rstest]
    #[case(0)]
    #[case(8)]
    fn step_numbers_outside_the_path_are_rejected(#[case] number: u8) {
        assert!(matches!(
            StoredStep::empty(number),
            Err(AppError::InvalidInput(_))
        ));
    }
}
