mod common;

use common::*;
use rstest::rstest;
use taleward_lib::commands::entities::{create, get, update};
use taleward_lib::commands::items::{assign, holders, set_chest, unassign};
use taleward_lib::commands::trash;
use taleward_lib::domain::entity::{Entity, EntityData, EntityType, ItemData, LinkKind, Rarity};
use taleward_lib::error::AppError;
use taleward_lib::undo::{redo, undo};

fn in_chest(item: &Entity) -> bool {
    match &item.data {
        EntityData::Item(data) => data.in_party_chest,
        other => panic!("not an item: {other:?}"),
    }
}

/// The ids of an NPC's gear, in list order.
fn gear(w: &World, npc_id: &str) -> Vec<String> {
    let mut links: Vec<_> = get(&w.state, npc_id)
        .unwrap()
        .links
        .into_iter()
        .filter(|l| l.kind == LinkKind::HasItem)
        .collect();
    links.sort_by(|a, b| a.sort.total_cmp(&b.sort));
    links.into_iter().map(|l| l.to_id).collect()
}

#[rstest]
fn the_chest_flag_changes_only_that_field(world: World) {
    let mut rich = input(EntityType::Item, "Crown");
    rich.data = EntityData::Item(ItemData {
        rarity: Some(Rarity::Legendary),
        value: Some(900.0),
        attack: Some("1d6".into()),
        ..Default::default()
    });
    rich.body = Some(
        serde_json::from_value(serde_json::json!({
            "type": "doc",
            "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Heavy"}]}]
        }))
        .unwrap(),
    );
    let item = create(&world.state, rich).unwrap();

    let stored = set_chest(&world.state, &item.id, true).unwrap();

    let EntityData::Item(original) = item.data.clone() else {
        panic!("not an item");
    };
    let expected_data = EntityData::Item(ItemData {
        in_party_chest: true,
        ..original
    });
    assert_eq!(stored.data, expected_data);
    assert_eq!(stored.body, item.body);
    assert_eq!(stored.name, item.name);
}

#[rstest]
fn the_chest_flag_can_be_cleared_and_undone(world: World) {
    let item = make(&world, EntityType::Item, "Rope");
    set_chest(&world.state, &item.id, true).unwrap();
    let full = snapshot(&world.state);

    let cleared = set_chest(&world.state, &item.id, false).unwrap();
    undo(&world.state).unwrap();

    assert!(!in_chest(&cleared));
    assert_eq!(snapshot(&world.state), full);
    redo(&world.state).unwrap();
    assert!(!in_chest(&get(&world.state, &item.id).unwrap()));
}

#[rstest]
#[case::not_an_item(EntityType::Npc)]
#[case::trashed(EntityType::Item)]
fn the_chest_flag_needs_a_live_item(world: World, #[case] entity_type: EntityType) {
    let entity = make(&world, entity_type, "X");
    if entity_type == EntityType::Item {
        trash::trash(&world.state, &entity.id).unwrap();
    }

    assert!(set_chest(&world.state, &entity.id, true).is_err());
}

#[rstest]
fn assigning_appends_to_the_gear_and_keeps_every_other_link(world: World) {
    let spell = make(&world, EntityType::Spell, "Fireball");
    let first = make(&world, EntityType::Item, "Rope");
    let second = make(&world, EntityType::Item, "Lamp");
    let friend = make(&world, EntityType::Npc, "Borin");
    let mut aria = input(EntityType::Npc, "Aria");
    aria.body = Some(
        serde_json::from_value(serde_json::json!({"type":"doc","content":[
            {"type":"paragraph","content":[{"type":"mention","attrs":{"id": friend.id}}]}]}))
        .unwrap(),
    );
    aria.links = vec![
        link(&spell.id, LinkKind::HasSpell, 0.0),
        link(&first.id, LinkKind::HasItem, 4.0),
    ];
    let aria = create(&world.state, aria).unwrap();
    let before = get(&world.state, &aria.id).unwrap();

    assign(&world.state, &second.id, &aria.id).unwrap();

    let after = get(&world.state, &aria.id).unwrap();
    assert_eq!(
        gear(&world, &aria.id),
        [first.id.clone(), second.id.clone()]
    );
    let others = |e: &Entity| {
        e.links
            .iter()
            .filter(|l| l.to_id != second.id)
            .cloned()
            .collect::<Vec<_>>()
    };
    assert_eq!(others(&after), others(&before));
    assert_eq!(after.body, before.body);
}

#[rstest]
fn assigning_to_an_empty_gear_starts_the_list(world: World) {
    let item = make(&world, EntityType::Item, "Rope");
    let npc = make(&world, EntityType::Npc, "Aria");

    assign(&world.state, &item.id, &npc.id).unwrap();

    assert_eq!(gear(&world, &npc.id), [item.id]);
}

#[rstest]
fn assigning_twice_does_nothing_and_adds_no_undo_step(world: World) {
    let item = make(&world, EntityType::Item, "Rope");
    let npc = make(&world, EntityType::Npc, "Aria");
    assign(&world.state, &item.id, &npc.id).unwrap();
    let assigned = snapshot(&world.state);

    assign(&world.state, &item.id, &npc.id).unwrap();

    assert_eq!(snapshot(&world.state), assigned);
    undo(&world.state).unwrap();
    assert!(gear(&world, &npc.id).is_empty());
}

#[rstest]
fn assigning_is_one_undo_step(world: World) {
    let item = make(&world, EntityType::Item, "Rope");
    let npc = make(&world, EntityType::Npc, "Aria");
    let initial = snapshot(&world.state);

    assign(&world.state, &item.id, &npc.id).unwrap();
    let assigned = snapshot(&world.state);
    undo(&world.state).unwrap();
    assert_eq!(snapshot(&world.state), initial);
    redo(&world.state).unwrap();

    assert_eq!(snapshot(&world.state), assigned);
}

#[rstest]
#[case::npc_as_item(EntityType::Npc, EntityType::Npc)]
#[case::item_as_npc(EntityType::Item, EntityType::Item)]
fn assigning_needs_an_item_and_an_npc(
    world: World,
    #[case] item_type: EntityType,
    #[case] npc_type: EntityType,
) {
    let item = make(&world, item_type, "A");
    let npc = make(&world, npc_type, "B");

    assert!(matches!(
        assign(&world.state, &item.id, &npc.id),
        Err(AppError::InvalidInput(_))
    ));
}

#[rstest]
fn assigning_to_a_trashed_npc_fails(world: World) {
    let item = make(&world, EntityType::Item, "Rope");
    let npc = make(&world, EntityType::Npc, "Aria");
    trash::trash(&world.state, &npc.id).unwrap();

    assert!(matches!(
        assign(&world.state, &item.id, &npc.id),
        Err(AppError::NotFound(_))
    ));
}

#[rstest]
fn unassigning_removes_only_that_item_and_can_be_undone(world: World) {
    let spell = make(&world, EntityType::Spell, "Fireball");
    let rope = make(&world, EntityType::Item, "Rope");
    let lamp = make(&world, EntityType::Item, "Lamp");
    let mut aria = input(EntityType::Npc, "Aria");
    aria.links = vec![
        link(&spell.id, LinkKind::HasSpell, 0.0),
        link(&rope.id, LinkKind::HasItem, 0.0),
        link(&lamp.id, LinkKind::HasItem, 1.0),
    ];
    let aria = create(&world.state, aria).unwrap();
    let initial = snapshot(&world.state);

    unassign(&world.state, &rope.id, &aria.id).unwrap();

    assert_eq!(gear(&world, &aria.id), [lamp.id]);
    let left = get(&world.state, &aria.id).unwrap();
    assert!(left.links.iter().any(|l| l.to_id == spell.id));
    undo(&world.state).unwrap();
    assert_eq!(snapshot(&world.state), initial);
}

#[rstest]
fn unassigning_an_item_that_is_not_there_adds_no_undo_step(world: World) {
    let item = make(&world, EntityType::Item, "Rope");
    let npc = make(&world, EntityType::Npc, "Aria");
    let other = make(&world, EntityType::Npc, "Borin");
    assign(&world.state, &item.id, &other.id).unwrap();

    unassign(&world.state, &item.id, &npc.id).unwrap();

    undo(&world.state).unwrap();
    assert!(gear(&world, &other.id).is_empty());
}

#[rstest]
fn holders_lists_live_carriers_by_name_and_ignores_mentions(world: World) {
    let item = make(&world, EntityType::Item, "Rope");
    let zed = make(&world, EntityType::Npc, "Zed");
    let aria = make(&world, EntityType::Npc, "Aria");
    let ghost = make(&world, EntityType::Npc, "Ghost");
    let reader = make(&world, EntityType::Npc, "Reader");
    for npc in [&zed, &aria, &ghost] {
        assign(&world.state, &item.id, &npc.id).unwrap();
    }
    trash::trash(&world.state, &ghost.id).unwrap();
    let mut mentioning = input(EntityType::Npc, "Reader");
    mentioning.body = Some(
        serde_json::from_value(serde_json::json!({"type":"doc","content":[
            {"type":"paragraph","content":[{"type":"mention","attrs":{"id": item.id}}]}]}))
        .unwrap(),
    );
    update(&world.state, &reader.id, mentioning).unwrap();

    let found = holders(&world.state, &item.id).unwrap();

    assert_eq!(names(&found), ["Aria", "Zed"]);
}
