mod common;

use common::*;
use rstest::rstest;
use taleward_lib::commands::campaign::{close, open};
use taleward_lib::commands::{encounters, map_items, maps};
use taleward_lib::domain::combat::{Encounter, InitiativeValue, TokenCondition};
use taleward_lib::domain::entity::EntityType;
use taleward_lib::domain::map::{Map, Token};
use taleward_lib::error::AppError;
use taleward_lib::undo::{redo, undo};

/// A fighter's token on `map`, backed by an NPC with the given HP and initiative stats.
fn fighter(w: &World, map: &Map, name: &str, hp: Option<f64>, init: Option<f64>) -> Token {
    let npc = make_fighter(w, name, hp, init);
    make_token(w, &map.id, Some(&npc.id))
}

fn encounter(w: &World, map: &Map) -> Encounter {
    encounters::get(&w.state, &map.id).unwrap()
}

fn token(w: &World, map: &Map, id: &str) -> Token {
    maps::get(&w.state, &map.id)
        .unwrap()
        .tokens
        .into_iter()
        .find(|t| t.id == id)
        .unwrap()
}

fn labels(enc: &Encounter) -> Vec<String> {
    enc.combatants
        .iter()
        .map(|c| c.label.clone().unwrap_or_default())
        .collect()
}

fn set_init(w: &World, map: &Map, values: &[(&Token, Option<f64>)]) {
    let values: Vec<_> = values
        .iter()
        .map(|(t, value)| InitiativeValue {
            token_id: t.id.clone(),
            value: *value,
        })
        .collect();
    encounters::save_initiatives(&w.state, &map.id, &values).unwrap();
}

fn cond(key: &str, label: Option<&str>, rounds: Option<u32>) -> TokenCondition {
    TokenCondition {
        key: key.into(),
        label: label.map(Into::into),
        rounds,
    }
}

fn hit(w: &World, token: &Token, amount: i32) {
    encounters::change_hp(&w.state, &token.id, -amount).unwrap();
}

fn active_label(w: &World, map: &Map) -> Option<String> {
    let enc = encounter(w, map);
    let id = enc.active_token_id?;
    enc.combatants
        .into_iter()
        .find(|c| c.token_id == id)
        .and_then(|c| c.label)
}

#[rstest]
#[case::from_the_sheet(Some(12.0), Some(12), Some(12))]
#[case::rounded_and_never_negative(Some(-3.0), Some(0), Some(0))]
#[case::no_hp_stat(None, None, None)]
fn adding_copies_hp_from_the_hp_role_stat(
    world: World,
    #[case] stat: Option<f64>,
    #[case] hp: Option<i32>,
    #[case] hp_max: Option<i32>,
) {
    let map = make_combat_map(&world, "Arena");
    let goblin = fighter(&world, &map, "Goblin", stat, None);

    let delta = encounters::add(&world.state, &map.id, std::slice::from_ref(&goblin.id)).unwrap();

    let added = &delta.tokens[0];
    assert_eq!(
        (added.hp, added.hp_max, added.in_initiative),
        (hp, hp_max, true)
    );
}

#[rstest]
fn adding_keeps_hp_a_token_already_has_and_skips_tokens_without_an_entity(world: World) {
    let map = make_combat_map(&world, "Arena");
    let goblin = fighter(&world, &map, "Goblin", Some(7.0), None);
    let marker = make_token(&world, &map.id, None);
    encounters::set_token_hp(&world.state, &goblin.id, Some(3), Some(9)).unwrap();

    encounters::add(
        &world.state,
        &map.id,
        &[goblin.id.clone(), marker.id.clone()],
    )
    .unwrap();

    let goblin = token(&world, &map, &goblin.id);
    assert_eq!((goblin.hp, goblin.hp_max), (Some(3), Some(9)));
    assert_eq!(token(&world, &map, &marker.id).hp, None);
}

#[rstest]
fn adding_twice_changes_nothing_the_second_time(world: World) {
    let map = make_combat_map(&world, "Arena");
    let goblin = fighter(&world, &map, "Goblin", Some(7.0), None);
    encounters::add(&world.state, &map.id, std::slice::from_ref(&goblin.id)).unwrap();

    let again = encounters::add(&world.state, &map.id, std::slice::from_ref(&goblin.id)).unwrap();
    undo(&world.state).unwrap();

    assert!(again.tokens.is_empty());
    assert!(encounter(&world, &map).combatants.is_empty());
}

#[rstest]
fn add_all_takes_npcs_and_unnamed_tokens_but_not_items(world: World) {
    let map = make_combat_map(&world, "Arena");
    fighter(&world, &map, "Goblin", None, None);
    let marker = make_token(&world, &map.id, None);
    let rope = make(&world, EntityType::Item, "Rope");
    make_token(&world, &map.id, Some(&rope.id));

    let delta = encounters::add_all(&world.state, &map.id).unwrap();

    assert_eq!(delta.tokens.len(), 2);
    assert!(delta.tokens.iter().any(|t| t.id == marker.id));
    assert_eq!(encounter(&world, &map).combatants.len(), 2);
}

#[rstest]
fn the_panel_lists_combatants_by_initiative_with_ties_in_creation_order(world: World) {
    let map = make_combat_map(&world, "Arena");
    let a = fighter(&world, &map, "Aria", None, Some(3.0));
    fighter(&world, &map, "Borin", None, None);
    let c = fighter(&world, &map, "Cyra", None, None);
    let d = fighter(&world, &map, "Dax", None, None);
    encounters::add_all(&world.state, &map.id).unwrap();

    set_init(
        &world,
        &map,
        &[(&a, Some(10.0)), (&c, Some(15.5)), (&d, Some(10.0))],
    );

    let enc = encounter(&world, &map);
    assert_eq!(labels(&enc), ["Cyra", "Aria", "Dax", "Borin"]);
    assert_eq!(enc.combatants[1].initiative_modifier, Some(3.0));
    assert_eq!(enc.combatants[3].initiative_modifier, None);
    assert_eq!(enc.combatants[3].entity.as_ref().unwrap().name, "Borin");
    assert_eq!((enc.round, enc.active_token_id), (1, None));
}

#[rstest]
fn setting_initiatives_is_one_undo_step(world: World) {
    let map = make_combat_map(&world, "Arena");
    let a = fighter(&world, &map, "Aria", None, None);
    let b = fighter(&world, &map, "Borin", None, None);
    encounters::add_all(&world.state, &map.id).unwrap();

    set_init(&world, &map, &[(&a, Some(5.0)), (&b, Some(9.0))]);
    undo(&world.state).unwrap();

    assert_eq!(token(&world, &map, &a.id).initiative, None);
    assert_eq!(token(&world, &map, &b.id).initiative, None);
    assert!(token(&world, &map, &a.id).in_initiative);
    redo(&world.state).unwrap();
    assert_eq!(token(&world, &map, &b.id).initiative, Some(9.0));
}

#[rstest]
fn setting_initiatives_rejects_bad_values_and_changes_nothing(world: World) {
    let map = make_combat_map(&world, "Arena");
    let a = fighter(&world, &map, "Aria", None, None);
    let outsider = fighter(&world, &map, "Borin", None, None);
    encounters::add(&world.state, &map.id, std::slice::from_ref(&a.id)).unwrap();
    let value = |t: &Token, value| InitiativeValue {
        token_id: t.id.clone(),
        value,
    };

    let not_a_number =
        encounters::save_initiatives(&world.state, &map.id, &[value(&a, Some(f64::NAN))]);
    let not_in_it = encounters::save_initiatives(
        &world.state,
        &map.id,
        &[value(&a, Some(4.0)), value(&outsider, Some(2.0))],
    );

    assert!(matches!(not_a_number, Err(AppError::InvalidInput(_))));
    assert!(matches!(not_in_it, Err(AppError::InvalidInput(_))));
    assert_eq!(token(&world, &map, &a.id).initiative, None);
    assert!(encounters::save_initiatives(&world.state, &map.id, &[])
        .unwrap()
        .tokens
        .is_empty());
}

#[rstest]
fn turns_follow_the_order_skip_the_defeated_and_count_rounds(world: World) {
    let map = make_combat_map(&world, "Arena");
    let a = fighter(&world, &map, "Aria", Some(10.0), None);
    let b = fighter(&world, &map, "Borin", Some(10.0), None);
    let c = fighter(&world, &map, "Cyra", Some(10.0), None);
    encounters::add_all(&world.state, &map.id).unwrap();
    set_init(
        &world,
        &map,
        &[(&a, Some(3.0)), (&b, Some(2.0)), (&c, Some(1.0))],
    );
    hit(&world, &b, 10);

    let mut seen = vec![];
    for _ in 0..4 {
        let delta = encounters::advance_turn(&world.state, &map.id).unwrap();
        seen.push((active_label(&world, &map), delta.round));
    }

    let expected = [("Aria", 1), ("Cyra", 1), ("Aria", 2), ("Cyra", 2)];
    let expected: Vec<_> = expected
        .iter()
        .map(|(n, r)| (Some(n.to_string()), *r))
        .collect();
    assert_eq!(seen, expected);
}

#[rstest]
fn a_timed_condition_counts_down_at_the_start_of_its_owners_turn_and_expires(world: World) {
    let map = make_combat_map(&world, "Arena");
    let a = fighter(&world, &map, "Aria", None, None);
    let b = fighter(&world, &map, "Borin", None, None);
    encounters::add_all(&world.state, &map.id).unwrap();
    set_init(&world, &map, &[(&a, Some(2.0)), (&b, Some(1.0))]);
    let conditions = vec![
        cond("prone", None, Some(2)),
        cond("custom:cursed", Some("Cursed"), None),
    ];
    encounters::set_conditions(&world.state, &b.id, conditions).unwrap();
    let rounds_of_prone = || {
        token(&world, &map, &b.id)
            .conditions
            .iter()
            .find(|c| c.key == "prone")
            .and_then(|c| c.rounds)
    };

    let mut left = vec![];
    for _ in 0..5 {
        encounters::advance_turn(&world.state, &map.id).unwrap();
        left.push(rounds_of_prone());
    }

    // Borin's turns are the 2nd and 4th steps.
    assert_eq!(left, [Some(2), Some(1), Some(1), None, None]);
    assert_eq!(token(&world, &map, &b.id).conditions.len(), 1);
}

#[rstest]
fn the_delta_of_a_turn_carries_the_token_whose_conditions_changed(world: World) {
    let map = make_combat_map(&world, "Arena");
    let a = fighter(&world, &map, "Aria", None, None);
    encounters::add_all(&world.state, &map.id).unwrap();
    encounters::set_conditions(&world.state, &a.id, vec![cond("prone", None, Some(1))]).unwrap();

    let delta = encounters::advance_turn(&world.state, &map.id).unwrap();

    assert_eq!(delta.active_token_id.as_deref(), Some(a.id.as_str()));
    assert_eq!(delta.tokens.len(), 1);
    assert_eq!(delta.tokens[0].id, a.id);
    assert!(delta.tokens[0].conditions.is_empty());
}

#[rstest]
fn the_turn_does_not_move_when_everyone_is_defeated(world: World) {
    let map = make_combat_map(&world, "Arena");
    let a = fighter(&world, &map, "Aria", Some(5.0), None);
    encounters::add_all(&world.state, &map.id).unwrap();
    encounters::advance_turn(&world.state, &map.id).unwrap();
    hit(&world, &a, 5);

    let delta = encounters::advance_turn(&world.state, &map.id).unwrap();
    undo(&world.state).unwrap();

    assert!(delta.tokens.is_empty());
    assert_eq!(delta.active_token_id.as_deref(), Some(a.id.as_str()));
    // The skipped call recorded nothing, so undo reverted the damage.
    assert_eq!(token(&world, &map, &a.id).hp, Some(5));
}

#[rstest]
fn undoing_a_turn_restores_round_active_and_conditions(world: World) {
    let map = make_combat_map(&world, "Arena");
    let a = fighter(&world, &map, "Aria", None, None);
    let b = fighter(&world, &map, "Borin", None, None);
    encounters::add_all(&world.state, &map.id).unwrap();
    set_init(&world, &map, &[(&a, Some(2.0)), (&b, Some(1.0))]);
    encounters::set_conditions(&world.state, &a.id, vec![cond("prone", None, Some(2))]).unwrap();
    for _ in 0..3 {
        encounters::advance_turn(&world.state, &map.id).unwrap();
    }
    let after = encounter(&world, &map);
    assert_eq!(after.round, 2);

    undo(&world.state).unwrap();
    let undone = encounter(&world, &map);
    redo(&world.state).unwrap();

    assert_eq!(
        (undone.round, active_label(&world, &map)),
        (1, Some("Aria".into()))
    );
    assert_eq!(encounter(&world, &map), after);
}

#[rstest]
fn undoing_the_first_turn_forgets_the_encounter_counters(world: World) {
    let map = make_combat_map(&world, "Arena");
    fighter(&world, &map, "Aria", None, None);
    encounters::add_all(&world.state, &map.id).unwrap();
    encounters::advance_turn(&world.state, &map.id).unwrap();

    undo(&world.state).unwrap();

    let enc = encounter(&world, &map);
    assert_eq!((enc.round, enc.active_token_id), (1, None));
}

#[rstest]
#[case::damage(Some(10), Some(10), -4, Some(6))]
#[case::overkill_stops_at_zero(Some(3), Some(10), -9, Some(0))]
#[case::heal(Some(3), Some(10), 4, Some(7))]
#[case::heal_stops_at_max(Some(8), Some(10), 9, Some(10))]
#[case::no_max_heals_freely(Some(8), None, 50, Some(58))]
#[case::unknown_hp_counts_as_full(None, Some(10), -3, Some(7))]
#[case::unknown_everything(None, None, -3, Some(0))]
fn hp_changes_stay_between_zero_and_the_maximum(
    world: World,
    #[case] hp: Option<i32>,
    #[case] hp_max: Option<i32>,
    #[case] amount: i32,
    #[case] expected: Option<i32>,
) {
    let map = make_combat_map(&world, "Arena");
    let goblin = fighter(&world, &map, "Goblin", None, None);
    encounters::set_token_hp(&world.state, &goblin.id, hp, hp_max).unwrap();

    let delta = encounters::change_hp(&world.state, &goblin.id, amount).unwrap();

    assert_eq!(delta.tokens[0].hp, expected);
    assert_eq!(token(&world, &map, &goblin.id).hp_max, hp_max);
}

#[rstest]
fn damage_is_one_undo_step_and_marks_the_combatant_defeated(world: World) {
    let map = make_combat_map(&world, "Arena");
    let goblin = fighter(&world, &map, "Goblin", Some(7.0), None);
    encounters::add_all(&world.state, &map.id).unwrap();

    hit(&world, &goblin, 7);
    let defeated = encounter(&world, &map).combatants[0].defeated;
    undo(&world.state).unwrap();

    assert!(defeated);
    assert!(!encounter(&world, &map).combatants[0].defeated);
    assert_eq!(token(&world, &map, &goblin.id).hp, Some(7));
}

#[rstest]
#[case::negative_hp(Some(-1), Some(5))]
#[case::zero_max(Some(0), Some(0))]
#[case::above_max(Some(6), Some(5))]
fn set_hp_rejects_impossible_values(
    world: World,
    #[case] hp: Option<i32>,
    #[case] max: Option<i32>,
) {
    let map = make_combat_map(&world, "Arena");
    let goblin = fighter(&world, &map, "Goblin", None, None);

    let result = encounters::set_token_hp(&world.state, &goblin.id, hp, max);

    assert!(matches!(result, Err(AppError::InvalidInput(_))));
}

#[rstest]
fn conditions_are_checked_against_the_system_and_normalized(world: World) {
    let map = make_combat_map(&world, "Arena");
    let goblin = fighter(&world, &map, "Goblin", None, None);
    let wanted = vec![
        cond("prone", Some("ignored"), Some(3)),
        cond("custom:on-fire", Some("  On fire "), None),
    ];

    encounters::set_conditions(&world.state, &goblin.id, wanted).unwrap();

    let saved = token(&world, &map, &goblin.id).conditions;
    assert_eq!(
        saved,
        [
            cond("prone", None, Some(3)),
            cond("custom:on-fire", Some("On fire"), None)
        ]
    );
    for bad in [
        vec![cond("burning", None, None)],
        vec![cond("custom:x", None, None)],
        vec![cond("prone", None, Some(0))],
    ] {
        let result = encounters::set_conditions(&world.state, &goblin.id, bad);
        assert!(matches!(result, Err(AppError::InvalidInput(_))));
    }
    assert_eq!(token(&world, &map, &goblin.id).conditions, saved);
}

#[rstest]
fn duplicating_adds_a_numbered_copy_one_cell_over_with_full_hp(world: World) {
    let map = make_combat_map(&world, "Arena");
    let goblin = fighter(&world, &map, "Goblin", Some(7.0), None);
    encounters::add_all(&world.state, &map.id).unwrap();
    hit(&world, &goblin, 5);
    encounters::set_conditions(&world.state, &goblin.id, vec![cond("prone", None, None)]).unwrap();
    set_init(&world, &map, &[(&goblin, Some(12.0))]);

    let first = encounters::duplicate(&world.state, &goblin.id).unwrap();
    let second = encounters::duplicate(&world.state, &first.tokens[0].id).unwrap();

    let copy = &first.tokens[0];
    assert_eq!(copy.label.as_deref(), Some("Goblin 2"));
    assert_eq!(second.tokens[0].label.as_deref(), Some("Goblin 3"));
    assert_eq!((copy.x, copy.y), (goblin.x + 50.0, goblin.y));
    assert_eq!((copy.hp, copy.hp_max), (Some(7), Some(7)));
    assert_eq!(copy.entity_id, goblin.entity_id);
    assert!(copy.in_initiative && copy.initiative.is_none() && copy.conditions.is_empty());
    assert_eq!(encounter(&world, &map).combatants.len(), 3);
}

#[rstest]
fn duplicating_is_one_undo_step_and_stays_on_the_map(world: World) {
    let map = make_combat_map(&world, "Arena");
    let goblin = fighter(&world, &map, "Goblin", Some(7.0), None);
    map_items::shift_token(&world.state, &goblin.id, 90.0, 20.0).unwrap();

    let delta = encounters::duplicate(&world.state, &goblin.id).unwrap();
    assert_eq!(delta.tokens[0].x, 100.0);
    undo(&world.state).unwrap();

    assert_eq!(maps::get(&world.state, &map.id).unwrap().tokens.len(), 1);
}

#[rstest]
fn duplicating_a_token_without_an_entity_keeps_its_own_label_base(world: World) {
    let map = make_combat_map(&world, "Arena");
    let input = taleward_lib::domain::map::TokenInput {
        label: Some("Bandit 4".into()),
        ..token_input(None)
    };
    let bandit = map_items::insert_token(&world.state, &map.id, input).unwrap();
    let marker = make_token(&world, &map.id, None);

    let copy = encounters::duplicate(&world.state, &bandit.id).unwrap();
    let unnamed = encounters::duplicate(&world.state, &marker.id).unwrap();

    assert_eq!(copy.tokens[0].label.as_deref(), Some("Bandit"));
    assert_eq!(unnamed.tokens[0].label, None);
    assert_eq!(copy.tokens[0].hp, None);
}

#[rstest]
fn removing_the_active_combatant_hands_the_turn_back_to_the_previous_one(world: World) {
    let map = make_combat_map(&world, "Arena");
    let a = fighter(&world, &map, "Aria", None, None);
    let b = fighter(&world, &map, "Borin", None, None);
    let c = fighter(&world, &map, "Cyra", None, None);
    encounters::add_all(&world.state, &map.id).unwrap();
    set_init(
        &world,
        &map,
        &[(&a, Some(3.0)), (&b, Some(2.0)), (&c, Some(1.0))],
    );
    encounters::advance_turn(&world.state, &map.id).unwrap();
    encounters::advance_turn(&world.state, &map.id).unwrap();

    let removed = encounters::remove(&world.state, &b.id).unwrap();
    encounters::advance_turn(&world.state, &map.id).unwrap();

    assert_eq!(removed.active_token_id.as_deref(), Some(a.id.as_str()));
    assert!(!removed.tokens[0].in_initiative && removed.tokens[0].initiative.is_none());
    assert_eq!(active_label(&world, &map), Some("Cyra".into()));
    undo(&world.state).unwrap();
    undo(&world.state).unwrap();
    assert_eq!(active_label(&world, &map), Some("Borin".into()));
}

#[rstest]
fn removing_a_token_that_is_not_in_the_initiative_is_a_no_op(world: World) {
    let map = make_combat_map(&world, "Arena");
    let a = fighter(&world, &map, "Aria", None, None);

    let delta = encounters::remove(&world.state, &a.id).unwrap();

    assert!(delta.tokens.is_empty());
}

#[rstest]
fn ending_keeps_hp_and_conditions_unless_reset(world: World) {
    let map = make_combat_map(&world, "Arena");
    let a = fighter(&world, &map, "Aria", Some(10.0), None);
    encounters::add_all(&world.state, &map.id).unwrap();
    hit(&world, &a, 4);
    encounters::set_conditions(&world.state, &a.id, vec![cond("prone", None, None)]).unwrap();
    set_init(&world, &map, &[(&a, Some(9.0))]);
    encounters::advance_turn(&world.state, &map.id).unwrap();
    encounters::advance_turn(&world.state, &map.id).unwrap();

    let kept = encounters::end(&world.state, &map.id, false).unwrap();
    let after_keep = token(&world, &map, &a.id);
    undo(&world.state).unwrap();
    let reset = encounters::end(&world.state, &map.id, true).unwrap();
    let after_reset = token(&world, &map, &a.id);

    assert_eq!((kept.round, kept.active_token_id), (1, None));
    assert_eq!((reset.round, reset.tokens.len()), (1, 1));
    assert_eq!((after_keep.hp, after_keep.conditions.len()), (Some(6), 1));
    assert!(!after_keep.in_initiative && after_keep.initiative.is_none());
    assert_eq!(
        (
            after_reset.hp,
            after_reset.hp_max,
            after_reset.conditions.len()
        ),
        (None, None, 0)
    );
    let enc = encounter(&world, &map);
    assert!(enc.combatants.is_empty());
    assert_eq!((enc.round, enc.active_token_id), (1, None));
}

#[rstest]
fn ending_an_empty_encounter_changes_nothing(world: World) {
    let map = make_combat_map(&world, "Arena");

    let delta = encounters::end(&world.state, &map.id, true).unwrap();

    assert!(delta.tokens.is_empty());
}

#[rstest]
fn undoing_the_end_brings_the_encounter_back(world: World) {
    let map = make_combat_map(&world, "Arena");
    let a = fighter(&world, &map, "Aria", None, None);
    encounters::add_all(&world.state, &map.id).unwrap();
    set_init(&world, &map, &[(&a, Some(9.0))]);
    encounters::advance_turn(&world.state, &map.id).unwrap();
    encounters::advance_turn(&world.state, &map.id).unwrap();
    let before = encounter(&world, &map);

    encounters::end(&world.state, &map.id, true).unwrap();
    undo(&world.state).unwrap();

    assert_eq!(encounter(&world, &map), before);
    assert_eq!(before.round, 2);
}

#[rstest]
fn editing_a_token_keeps_its_combat_state(world: World) {
    let map = make_combat_map(&world, "Arena");
    let goblin = fighter(&world, &map, "Goblin", Some(7.0), None);
    encounters::add_all(&world.state, &map.id).unwrap();
    encounters::set_conditions(&world.state, &goblin.id, vec![cond("prone", None, None)]).unwrap();
    set_init(&world, &map, &[(&goblin, Some(4.0))]);

    let input = taleward_lib::domain::map::TokenInput {
        x: 30.0,
        ..token_input(goblin.entity_id.as_deref())
    };
    map_items::replace_token(&world.state, &goblin.id, input).unwrap();

    let edited = token(&world, &map, &goblin.id);
    assert_eq!(edited.x, 30.0);
    assert_eq!(
        (edited.hp, edited.initiative, edited.in_initiative),
        (Some(7), Some(4.0), true)
    );
    assert_eq!(edited.conditions.len(), 1);
}

#[rstest]
fn combat_is_refused_on_maps_that_are_not_combat_maps(world: World) {
    let map = make_map(&world, "Village");
    let goblin = fighter(&world, &map, "Goblin", Some(7.0), None);
    let refused =
        |r: Result<_, AppError>| matches!(r.map(|_: ()| ()), Err(AppError::InvalidInput(_)));
    let ids = [goblin.id.clone()];
    let state = &world.state;

    assert!(refused(encounters::get(state, &map.id).map(|_| ())));
    assert!(refused(encounters::add(state, &map.id, &ids).map(|_| ())));
    assert!(refused(encounters::add_all(state, &map.id).map(|_| ())));
    assert!(refused(encounters::remove(state, &goblin.id).map(|_| ())));
    assert!(refused(
        encounters::save_initiatives(state, &map.id, &[]).map(|_| ())
    ));
    assert!(refused(
        encounters::advance_turn(state, &map.id).map(|_| ())
    ));
    assert!(refused(
        encounters::change_hp(state, &goblin.id, -1).map(|_| ())
    ));
    assert!(refused(
        encounters::set_token_hp(state, &goblin.id, Some(1), None).map(|_| ())
    ));
    assert!(refused(
        encounters::set_conditions(state, &goblin.id, vec![]).map(|_| ())
    ));
    assert!(refused(
        encounters::duplicate(state, &goblin.id).map(|_| ())
    ));
    assert!(refused(encounters::end(state, &map.id, false).map(|_| ())));
    assert!(refused(
        encounters::battle_notes(state, &map.id).map(|_| ())
    ));
    assert!(refused(encounters::write_battle_notes(state, &map.id, "x")));
}

#[rstest]
fn adding_a_token_of_another_map_is_refused(world: World) {
    let arena = make_combat_map(&world, "Arena");
    let other = make_combat_map(&world, "Other");
    let goblin = fighter(&world, &other, "Goblin", None, None);

    let result = encounters::add(&world.state, &arena.id, &[goblin.id]);

    assert!(matches!(result, Err(AppError::InvalidInput(_))));
}

#[rstest]
fn battle_notes_are_saved_without_an_undo_step(world: World) {
    let map = make_combat_map(&world, "Arena");
    let goblin = fighter(&world, &map, "Goblin", None, None);
    encounters::set_token_hp(&world.state, &goblin.id, Some(7), Some(7)).unwrap();
    hit(&world, &goblin, 1);
    assert_eq!(encounters::battle_notes(&world.state, &map.id).unwrap(), "");

    encounters::write_battle_notes(&world.state, &map.id, "Goblins flee at half HP").unwrap();
    undo(&world.state).unwrap();

    let notes = encounters::battle_notes(&world.state, &map.id).unwrap();
    assert_eq!(notes, "Goblins flee at half HP");
    assert_eq!(token(&world, &map, &goblin.id).hp, Some(7));
}

#[rstest]
fn notes_survive_undoing_a_map_edit(world: World) {
    let map = make_combat_map(&world, "Arena");
    maps::set_grid(&world.state, &map.id, Default::default()).unwrap();
    encounters::write_battle_notes(&world.state, &map.id, "kept").unwrap();

    undo(&world.state).unwrap();

    assert_eq!(
        encounters::battle_notes(&world.state, &map.id).unwrap(),
        "kept"
    );
}

#[rstest]
fn a_whole_encounter_survives_reopening_the_campaign(world: World) {
    let map = make_combat_map(&world, "Arena");
    let aria = fighter(&world, &map, "Aria", Some(20.0), Some(3.0));
    let goblin = fighter(&world, &map, "Goblin", Some(7.0), Some(1.0));
    let second = fighter(&world, &map, "Goblin", Some(7.0), Some(1.0));
    encounters::add_all(&world.state, &map.id).unwrap();
    set_init(
        &world,
        &map,
        &[
            (&aria, Some(18.0)),
            (&goblin, Some(12.0)),
            (&second, Some(12.0)),
        ],
    );
    encounters::set_conditions(&world.state, &goblin.id, vec![cond("prone", None, Some(1))])
        .unwrap();
    let turn = || encounters::advance_turn(&world.state, &map.id).unwrap();

    turn(); // Aria
    turn(); // Goblin: prone expires
    assert!(token(&world, &map, &goblin.id).conditions.is_empty());
    hit(&world, &second, 9); // defeated
    encounters::change_hp(&world.state, &aria.id, -5).unwrap();
    turn(); // Goblin 2 is skipped, new round: Aria
    let delta = turn(); // Goblin
    assert_eq!(delta.round, 2);
    let before = encounter(&world, &map);
    assert_eq!(labels(&before), ["Aria", "Goblin", "Goblin 2"]);
    assert!(before.combatants[2].defeated);

    close(&world.state).unwrap();
    open(&world.state, &world.campaign_dir()).unwrap();

    let after = encounter(&world, &map);
    assert_eq!(after, before);
    assert_eq!(
        (after.round, active_label(&world, &map)),
        (2, Some("Goblin".into()))
    );
    assert_eq!(after.combatants[0].hp, Some(15));

    encounters::end(&world.state, &map.id, false).unwrap();
    close(&world.state).unwrap();
    open(&world.state, &world.campaign_dir()).unwrap();

    let ended = encounter(&world, &map);
    assert!(ended.combatants.is_empty());
    assert_eq!((ended.round, ended.active_token_id), (1, None));
    assert_eq!(token(&world, &map, &aria.id).hp, Some(15));
}
