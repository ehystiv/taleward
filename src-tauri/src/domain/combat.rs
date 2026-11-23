//! Combat state of tokens and the pure rules of an encounter (order, turns, conditions).
use crate::domain::entity::EntitySummary;
use crate::domain::map::{Alignment, Token};
use crate::domain::system::{is_slug, SystemCondition};
use crate::error::AppError;
use serde::{Deserialize, Serialize};
use specta::Type;
use std::cmp::Ordering;
use std::collections::HashSet;

/// Prefix of a condition key that is not in the game system.
pub const CUSTOM_PREFIX: &str = "custom:";

fn invalid(message: &str) -> AppError {
    AppError::InvalidInput(message.into())
}

/// A condition on a token: a system condition by key, or `custom:<slug>` with its own label.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct TokenCondition {
    pub key: String,
    /// Required for custom conditions; ignored for system ones.
    pub label: Option<String>,
    /// Turns left; it counts down at the start of the token's turn and the condition ends at 0.
    pub rounds: Option<u32>,
}

/// Checks a token's conditions against the system's list.
pub fn validate_conditions(
    conditions: &[TokenCondition],
    system: &[SystemCondition],
) -> Result<(), AppError> {
    let mut seen = HashSet::new();
    for c in conditions {
        if !seen.insert(c.key.as_str()) {
            return Err(invalid("a condition is listed twice"));
        }
        if c.rounds == Some(0) {
            return Err(invalid("rounds must be at least 1"));
        }
        match c.key.strip_prefix(CUSTOM_PREFIX) {
            Some(slug) => {
                let named = c.label.as_deref().is_some_and(|l| !l.trim().is_empty());
                if !is_slug(slug) || !named {
                    return Err(invalid("a custom condition needs a slug key and a label"));
                }
            }
            None if system.iter().any(|s| s.key == c.key) => {}
            None => return Err(invalid("unknown condition")),
        }
    }
    Ok(())
}

/// Counts every timed condition down by one turn and drops those that reach 0.
pub fn tick_conditions(conditions: Vec<TokenCondition>) -> Vec<TokenCondition> {
    conditions
        .into_iter()
        .filter_map(|c| match c.rounds {
            Some(n) if n <= 1 => None,
            Some(n) => Some(TokenCondition {
                rounds: Some(n - 1),
                ..c
            }),
            None => Some(c),
        })
        .collect()
}

impl Token {
    /// A token at 0 HP skips its turn.
    pub fn is_defeated(&self) -> bool {
        self.hp == Some(0)
    }
}

/// Initiative order: highest first, unset last, ties by token id (the order tokens were created).
pub fn sort_by_initiative(tokens: &mut [Token]) {
    tokens.sort_by(|a, b| {
        let by_value = match (a.initiative, b.initiative) {
            (Some(x), Some(y)) => y.total_cmp(&x),
            (Some(_), None) => Ordering::Less,
            (None, Some(_)) => Ordering::Greater,
            (None, None) => Ordering::Equal,
        };
        by_value.then_with(|| a.id.cmp(&b.id))
    });
}

/// Who plays after `active` in `order`: the next token that is not defeated. The flag is true
/// when the turn wrapped past the end of the order, which starts a new round.
pub fn next_in_order<'a>(order: &'a [Token], active: Option<&str>) -> Option<(&'a Token, bool)> {
    let start = active
        .and_then(|id| order.iter().position(|t| t.id == id))
        .map_or(0, |i| i + 1);
    let alive = |t: &&Token| !t.is_defeated();
    if let Some(token) = order[start..].iter().find(alive) {
        return Some((token, false));
    }
    order.iter().find(alive).map(|token| (token, start > 0))
}

/// Round counter and whose turn it is on a map.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct EncounterState {
    pub map_id: String,
    pub round: u32,
    pub active_token_id: Option<String>,
}

impl EncounterState {
    /// A fresh encounter: round 1, nobody's turn yet.
    pub fn new(map_id: &str) -> Self {
        Self {
            map_id: map_id.into(),
            round: 1,
            active_token_id: None,
        }
    }
}

/// A token in the initiative panel.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Combatant {
    pub token_id: String,
    pub label: Option<String>,
    pub entity: Option<EntitySummary>,
    pub alignment: Alignment,
    pub hp: Option<i32>,
    pub hp_max: Option<i32>,
    pub initiative: Option<f64>,
    pub conditions: Vec<TokenCondition>,
    pub defeated: bool,
    /// The NPC's stat with the `initiative` role, for rolling d20 + modifier.
    pub initiative_modifier: Option<f64>,
}

/// The initiative panel of a combat map.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Encounter {
    pub round: u32,
    pub active_token_id: Option<String>,
    /// In initiative order.
    pub combatants: Vec<Combatant>,
}

/// One initiative value to save; `None` clears it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InitiativeValue {
    pub token_id: String,
    pub value: Option<f64>,
}

/// What a combat write changed, sent as `MapChange::EncounterUpdated`: the changed tokens and
/// the encounter counters after the write. The panel refetches the encounter; the canvas patches `tokens`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct EncounterDelta {
    pub map_id: String,
    pub round: u32,
    pub active_token_id: Option<String>,
    pub tokens: Vec<Token>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;

    pub fn token(id: &str, initiative: Option<f64>, hp: Option<i32>) -> Token {
        Token {
            id: id.into(),
            map_id: "m".into(),
            entity_id: None,
            label: None,
            x: 0.0,
            y: 0.0,
            size: 1,
            alignment: Alignment::Neutral,
            hidden: false,
            hp,
            hp_max: None,
            initiative,
            in_initiative: true,
            conditions: vec![],
        }
    }

    fn ids(tokens: &[Token]) -> Vec<&str> {
        tokens.iter().map(|t| t.id.as_str()).collect()
    }

    fn cond(key: &str, label: Option<&str>, rounds: Option<u32>) -> TokenCondition {
        TokenCondition {
            key: key.into(),
            label: label.map(Into::into),
            rounds,
        }
    }

    fn system() -> Vec<SystemCondition> {
        serde_json::from_value(serde_json::json!([
            { "key": "prone", "label": "Prone", "color": "teal" }
        ]))
        .unwrap()
    }

    #[test]
    fn sorts_by_initiative_then_unset_last_then_creation_order() {
        let mut tokens = vec![
            token("d", None, None),
            token("c", Some(10.0), None),
            token("b", Some(15.5), None),
            token("a", Some(10.0), None),
            token("e", Some(-1.0), None),
        ];

        sort_by_initiative(&mut tokens);

        assert_eq!(ids(&tokens), ["b", "a", "c", "e", "d"]);
    }

    #[rstest]
    #[case::starts_at_the_top(None, Some(("a", false)))]
    #[case::skips_defeated(Some("a"), Some(("c", false)))]
    #[case::wraps_into_a_new_round(Some("c"), Some(("a", true)))]
    #[case::unknown_active_starts_over(Some("gone"), Some(("a", false)))]
    fn next_in_order_picks_the_next_live_token(
        #[case] active: Option<&str>,
        #[case] expected: Option<(&str, bool)>,
    ) {
        let order = [
            token("a", Some(3.0), Some(5)),
            token("b", Some(2.0), Some(0)),
            token("c", Some(1.0), None),
        ];

        let next = next_in_order(&order, active).map(|(t, wrapped)| (t.id.as_str(), wrapped));

        assert_eq!(next, expected);
    }

    #[test]
    fn next_in_order_is_none_when_everyone_is_defeated() {
        let order = [token("a", None, Some(0))];

        assert!(next_in_order(&order, None).is_none());
        assert!(next_in_order(&[], Some("a")).is_none());
    }

    #[test]
    fn a_lone_combatant_wraps_onto_itself() {
        let order = [token("a", None, Some(4))];

        let (next, wrapped) = next_in_order(&order, Some("a")).unwrap();

        assert_eq!((next.id.as_str(), wrapped), ("a", true));
    }

    #[test]
    fn ticking_counts_down_and_drops_expired_conditions() {
        let before = vec![
            cond("prone", None, Some(3)),
            cond("stunned", None, Some(1)),
            cond("custom:cursed", Some("Cursed"), None),
        ];

        let after = tick_conditions(before);

        assert_eq!(
            after,
            [
                cond("prone", None, Some(2)),
                cond("custom:cursed", Some("Cursed"), None)
            ]
        );
    }

    #[rstest]
    #[case::system(vec![cond("prone", None, Some(2))], true)]
    #[case::custom(vec![cond("custom:cursed", Some("Cursed"), None)], true)]
    #[case::none(vec![], true)]
    #[case::unknown(vec![cond("burning", None, None)], false)]
    #[case::custom_without_label(vec![cond("custom:cursed", None, None)], false)]
    #[case::custom_blank_label(vec![cond("custom:cursed", Some(" "), None)], false)]
    #[case::custom_bad_slug(vec![cond("custom:Bad Slug", Some("X"), None)], false)]
    #[case::zero_rounds(vec![cond("prone", None, Some(0))], false)]
    #[case::twice(vec![cond("prone", None, None), cond("prone", None, Some(2))], false)]
    fn validates_token_conditions(#[case] conditions: Vec<TokenCondition>, #[case] ok: bool) {
        assert_eq!(validate_conditions(&conditions, &system()).is_ok(), ok);
    }

    #[test]
    fn new_encounter_starts_at_round_one() {
        let state = EncounterState::new("m");

        assert_eq!((state.round, state.active_token_id), (1, None));
    }
}
