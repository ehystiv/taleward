//! NPC stats whose value comes from a formula in the campaign's game system.
mod common;

use common::*;
use rstest::rstest;
use serde_json::json;
use std::collections::BTreeMap;
use std::path::Path;
use taleward_lib::commands::campaign::with_open;
use taleward_lib::commands::entities::{create, duplicate, get, update};
use taleward_lib::commands::systems::{find, save, switch};
use taleward_lib::domain::entity::{EntityData, EntityInput, EntityType, NpcData, StatValue};
use taleward_lib::domain::system::{GameSystem, StatField};
use taleward_lib::undo::undo;

/// Switches the campaign to a system where `str_mod` is computed from `str`.
fn with_formula_system(w: &World) {
    let field = |json: serde_json::Value| -> StatField { serde_json::from_value(json).unwrap() };
    let system = GameSystem {
        id: "calc".into(),
        name: "Calc".into(),
        fields: vec![
            field(json!({ "key": "str", "label": "Str", "type": "number" })),
            field(json!({
                "key": "str_mod", "label": "Mod", "type": "modifier",
                "formula": "floor((str - 10) / 2)"
            })),
        ],
        ..find(Path::new("."), "generic").unwrap()
    };
    let lib = w.dir.path().join("library");
    save(&lib, &system).unwrap();
    switch(&w.state, &lib, "calc").unwrap();
}

fn npc_input(name: &str, stats: &[(&str, f64)]) -> EntityInput {
    let mut npc = input(EntityType::Npc, name);
    npc.data = EntityData::Npc(NpcData {
        stats: numbers(stats),
        ..NpcData::default()
    });
    npc
}

fn numbers(pairs: &[(&str, f64)]) -> BTreeMap<String, StatValue> {
    pairs
        .iter()
        .map(|(k, v)| ((*k).into(), StatValue::Number(*v)))
        .collect()
}

fn stats_of(w: &World, id: &str) -> BTreeMap<String, StatValue> {
    match get(&w.state, id).unwrap().data {
        EntityData::Npc(npc) => npc.stats,
        other => panic!("expected an NPC, got {other:?}"),
    }
}

#[rstest]
fn creating_an_npc_stores_the_computed_values(world: World) {
    with_formula_system(&world);

    let created = create(&world.state, npc_input("Aria", &[("str", 16.0)])).unwrap();

    assert_eq!(
        stats_of(&world, &created.id),
        numbers(&[("str", 16.0), ("str_mod", 3.0)])
    );
}

#[rstest]
fn creating_overwrites_a_computed_value_sent_by_the_client(world: World) {
    with_formula_system(&world);

    let created = create(
        &world.state,
        npc_input("Aria", &[("str", 16.0), ("str_mod", 99.0)]),
    )
    .unwrap();

    assert_eq!(
        stats_of(&world, &created.id)["str_mod"],
        StatValue::Number(3.0)
    );
}

#[rstest]
fn updating_an_npc_recomputes_and_overwrites_the_client_value(world: World) {
    with_formula_system(&world);
    let created = create(&world.state, npc_input("Aria", &[("str", 16.0)])).unwrap();

    update(
        &world.state,
        &created.id,
        npc_input("Aria", &[("str", 8.0), ("str_mod", 99.0)]),
    )
    .unwrap();

    assert_eq!(
        stats_of(&world, &created.id),
        numbers(&[("str", 8.0), ("str_mod", -1.0)])
    );
}

#[rstest]
fn undoing_an_update_restores_the_previous_computed_values(world: World) {
    with_formula_system(&world);
    let created = create(&world.state, npc_input("Aria", &[("str", 16.0)])).unwrap();
    update(
        &world.state,
        &created.id,
        npc_input("Aria", &[("str", 8.0)]),
    )
    .unwrap();

    undo(&world.state).unwrap();

    assert_eq!(
        stats_of(&world, &created.id),
        numbers(&[("str", 16.0), ("str_mod", 3.0)])
    );
}

#[rstest]
fn an_npc_without_the_inputs_gets_no_computed_value(world: World) {
    with_formula_system(&world);

    let created = create(&world.state, npc_input("Aria", &[])).unwrap();

    assert!(stats_of(&world, &created.id).is_empty());
}

#[rstest]
fn duplicating_an_npc_keeps_the_stored_values(world: World) {
    with_formula_system(&world);
    let created = create(&world.state, npc_input("Aria", &[("str", 16.0)])).unwrap();

    let copy = duplicate(&world.state, &created.id, "Copy").unwrap();

    assert_eq!(
        stats_of(&world, &copy.id),
        numbers(&[("str", 16.0), ("str_mod", 3.0)])
    );
}

#[rstest]
#[case::create(false)]
#[case::update(true)]
fn npc_writes_keep_the_sent_stats_when_the_campaign_has_no_system(
    world: World,
    #[case] via_update: bool,
) {
    with_open(&world.state, |open| {
        open.conn
            .execute("UPDATE campaign SET stat_template_id = NULL", [])?;
        Ok(())
    })
    .unwrap();
    let input = npc_input("Aria", &[("str", 16.0)]);

    let saved = if via_update {
        let seed = create(&world.state, npc_input("Aria", &[])).unwrap();
        update(&world.state, &seed.id, input).unwrap()
    } else {
        create(&world.state, input).unwrap()
    };

    assert_eq!(stats_of(&world, &saved.id), numbers(&[("str", 16.0)]));
}
