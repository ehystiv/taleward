mod common;

use common::*;
use rstest::rstest;
use taleward_lib::commands::entities::{backlinks, create, duplicate, get, update};
use taleward_lib::commands::factions::{
    add_members, create_member, members, relations, remove_member, set_member_role, set_relation,
};
use taleward_lib::commands::trash;
use taleward_lib::domain::entity::{Entity, EntityType, RelationKind};
use taleward_lib::error::AppError;
use taleward_lib::undo::{redo, undo};

fn faction(w: &World, name: &str) -> Entity {
    make(w, EntityType::Faction, name)
}

fn ids(entities: &[&Entity]) -> Vec<String> {
    entities.iter().map(|e| e.id.clone()).collect()
}

fn member_roles(w: &World, faction_id: &str) -> Vec<(String, String)> {
    members(&w.state, faction_id)
        .unwrap()
        .into_iter()
        .map(|m| (m.npc.name, m.role))
        .collect()
}

fn roles(pairs: &[(&str, &str)]) -> Vec<(String, String)> {
    pairs
        .iter()
        .map(|(n, r)| (n.to_string(), r.to_string()))
        .collect()
}

fn relation_view(w: &World, faction_id: &str) -> Vec<(String, RelationKind)> {
    relations(&w.state, faction_id)
        .unwrap()
        .into_iter()
        .map(|r| (r.other.name, r.kind))
        .collect()
}

#[rstest]
fn a_faction_holds_five_members_with_roles(world: World) {
    let guild = faction(&world, "Guild");
    let npcs: Vec<_> = ["A", "B", "C", "D", "E"]
        .iter()
        .map(|n| make(&world, EntityType::Npc, n))
        .collect();
    add_members(
        &world.state,
        &guild.id,
        &ids(&npcs.iter().collect::<Vec<_>>()),
    )
    .unwrap();

    set_member_role(&world.state, &guild.id, &npcs[0].id, "  Captain ").unwrap();
    set_member_role(&world.state, &guild.id, &npcs[3].id, "Spy").unwrap();

    assert_eq!(
        member_roles(&world, &guild.id),
        roles(&[
            ("A", "Captain"),
            ("B", ""),
            ("C", ""),
            ("D", "Spy"),
            ("E", "")
        ])
    );
}

#[rstest]
fn add_members_skips_existing_and_repeated_ids_and_appends_in_order(world: World) {
    let guild = faction(&world, "Guild");
    let (a, b, c) = (
        make(&world, EntityType::Npc, "A"),
        make(&world, EntityType::Npc, "B"),
        make(&world, EntityType::Npc, "C"),
    );
    add_members(&world.state, &guild.id, &ids(&[&b])).unwrap();
    set_member_role(&world.state, &guild.id, &b.id, "Boss").unwrap();

    add_members(&world.state, &guild.id, &ids(&[&a, &b, &c, &a])).unwrap();

    assert_eq!(
        member_roles(&world, &guild.id),
        roles(&[("B", "Boss"), ("A", ""), ("C", "")])
    );
}

#[rstest]
fn an_npc_has_a_role_in_each_of_its_factions(world: World) {
    let (guild, order) = (faction(&world, "Guild"), faction(&world, "Order"));
    let aria = make(&world, EntityType::Npc, "Aria");
    for f in [&guild, &order] {
        add_members(&world.state, &f.id, &ids(&[&aria])).unwrap();
    }

    set_member_role(&world.state, &guild.id, &aria.id, "Spy").unwrap();
    set_member_role(&world.state, &order.id, &aria.id, "Knight").unwrap();

    assert_eq!(member_roles(&world, &guild.id), roles(&[("Aria", "Spy")]));
    assert_eq!(
        member_roles(&world, &order.id),
        roles(&[("Aria", "Knight")])
    );
}

#[rstest]
fn remove_member_drops_only_that_membership(world: World) {
    let (guild, order) = (faction(&world, "Guild"), faction(&world, "Order"));
    let aria = make(&world, EntityType::Npc, "Aria");
    for f in [&guild, &order] {
        add_members(&world.state, &f.id, &ids(&[&aria])).unwrap();
    }

    remove_member(&world.state, &guild.id, &aria.id).unwrap();

    assert!(member_roles(&world, &guild.id).is_empty());
    assert_eq!(member_roles(&world, &order.id).len(), 1);
}

#[rstest]
fn member_commands_reject_bad_targets(world: World) {
    let guild = faction(&world, "Guild");
    let aria = make(&world, EntityType::Npc, "Aria");
    let place = make(&world, EntityType::Place, "Inn");

    let not_member = remove_member(&world.state, &guild.id, &aria.id);
    let role = set_member_role(&world.state, &guild.id, &aria.id, "x");
    let wrong_type = add_members(&world.state, &guild.id, &ids(&[&place]));
    let not_faction = add_members(&world.state, &aria.id, &ids(&[&aria]));

    assert!(matches!(not_member, Err(AppError::NotFound(_))));
    assert!(matches!(role, Err(AppError::NotFound(_))));
    assert!(matches!(wrong_type, Err(AppError::InvalidInput(_))));
    assert!(matches!(not_faction, Err(AppError::InvalidInput(_))));
}

#[rstest]
fn trashed_npcs_are_hidden_and_come_back_with_their_role(world: World) {
    let guild = faction(&world, "Guild");
    let aria = make(&world, EntityType::Npc, "Aria");
    add_members(&world.state, &guild.id, &ids(&[&aria])).unwrap();
    set_member_role(&world.state, &guild.id, &aria.id, "Spy").unwrap();

    trash::trash(&world.state, &aria.id).unwrap();
    assert!(member_roles(&world, &guild.id).is_empty());
    trash::restore(&world.state, &aria.id).unwrap();

    assert_eq!(member_roles(&world, &guild.id), roles(&[("Aria", "Spy")]));
}

#[rstest]
fn create_member_creates_the_npc_and_its_membership(world: World) {
    let guild = faction(&world, "Guild");
    let existing = make(&world, EntityType::Npc, "Existing");
    add_members(&world.state, &guild.id, &ids(&[&existing])).unwrap();

    let created = create_member(&world.state, &guild.id, input(EntityType::Npc, "Newbie")).unwrap();

    assert_eq!(created.entity_type, EntityType::Npc);
    assert_eq!(
        member_roles(&world, &guild.id),
        roles(&[("Existing", ""), ("Newbie", "")])
    );
}

#[rstest]
fn create_member_rejects_non_npcs(world: World) {
    let guild = faction(&world, "Guild");

    let result = create_member(&world.state, &guild.id, input(EntityType::Place, "Inn"));

    assert!(matches!(result, Err(AppError::InvalidInput(_))));
}

#[rstest]
fn create_member_is_one_undo_step(world: World) {
    let guild = faction(&world, "Guild");
    let before = snapshot(&world.state);

    create_member(&world.state, &guild.id, input(EntityType::Npc, "Newbie")).unwrap();
    let after = snapshot(&world.state);
    undo(&world.state).unwrap();
    let undone = snapshot(&world.state);
    redo(&world.state).unwrap();

    assert_eq!(undone, before);
    assert_eq!(snapshot(&world.state), after);
}

#[rstest]
fn membership_changes_are_undoable(world: World) {
    let guild = faction(&world, "Guild");
    let aria = make(&world, EntityType::Npc, "Aria");
    let start = snapshot(&world.state);
    add_members(&world.state, &guild.id, &ids(&[&aria])).unwrap();
    set_member_role(&world.state, &guild.id, &aria.id, "Spy").unwrap();
    remove_member(&world.state, &guild.id, &aria.id).unwrap();

    for _ in 0..3 {
        assert!(undo(&world.state).unwrap());
    }

    assert_eq!(snapshot(&world.state), start);
}

#[rstest]
fn saving_forms_keeps_memberships(world: World) {
    let guild = faction(&world, "Guild");
    let aria = make(&world, EntityType::Npc, "Aria");
    add_members(&world.state, &guild.id, &ids(&[&aria])).unwrap();
    set_member_role(&world.state, &guild.id, &aria.id, "Spy").unwrap();

    update(&world.state, &aria.id, input(EntityType::Npc, "Aria II")).unwrap();
    update(
        &world.state,
        &guild.id,
        input(EntityType::Faction, "Guild II"),
    )
    .unwrap();
    let copy = duplicate(&world.state, &aria.id, "Copy").unwrap();

    assert_eq!(
        member_roles(&world, &guild.id),
        roles(&[("Aria II", "Spy")])
    );
    assert!(get(&world.state, &copy.id).is_ok());
}

#[rstest]
fn backlinks_list_the_member_npcs_of_a_faction(world: World) {
    let guild = faction(&world, "Guild");
    let aria = make(&world, EntityType::Npc, "Aria");
    add_members(&world.state, &guild.id, &ids(&[&aria])).unwrap();

    let found = backlinks(&world.state, &guild.id).unwrap();

    assert_eq!(
        found
            .iter()
            .map(|b| (b.name.as_str(), b.kind.as_str()))
            .collect::<Vec<_>>(),
        [("Aria", "member_of")]
    );
}

#[rstest]
fn a_relation_is_the_same_from_both_factions(world: World) {
    let (a, b) = (faction(&world, "Alpha"), faction(&world, "Beta"));

    set_relation(&world.state, &a.id, &b.id, Some(RelationKind::Hostile)).unwrap();

    assert_eq!(
        relation_view(&world, &a.id),
        [("Beta".into(), RelationKind::Hostile)]
    );
    assert_eq!(
        relation_view(&world, &b.id),
        [("Alpha".into(), RelationKind::Hostile)]
    );
}

#[rstest]
fn setting_a_relation_from_the_other_side_replaces_it(world: World) {
    let (a, b) = (faction(&world, "Alpha"), faction(&world, "Beta"));
    set_relation(&world.state, &a.id, &b.id, Some(RelationKind::Hostile)).unwrap();

    set_relation(&world.state, &b.id, &a.id, Some(RelationKind::Allied)).unwrap();

    assert_eq!(
        relation_view(&world, &a.id),
        [("Beta".into(), RelationKind::Allied)]
    );
    assert_eq!(relations(&world.state, &b.id).unwrap().len(), 1);
}

#[rstest]
fn none_removes_the_relation(world: World) {
    let (a, b) = (faction(&world, "Alpha"), faction(&world, "Beta"));
    set_relation(&world.state, &a.id, &b.id, Some(RelationKind::Neutral)).unwrap();

    set_relation(&world.state, &b.id, &a.id, None).unwrap();

    assert!(relations(&world.state, &a.id).unwrap().is_empty());
}

#[rstest]
fn relations_list_several_factions_by_name_and_skip_trashed_ones(world: World) {
    let (a, b, c, d) = (
        faction(&world, "Alpha"),
        faction(&world, "Beta"),
        faction(&world, "Cobalt"),
        faction(&world, "Delta"),
    );
    set_relation(&world.state, &c.id, &a.id, Some(RelationKind::Allied)).unwrap();
    set_relation(&world.state, &a.id, &b.id, Some(RelationKind::Hostile)).unwrap();
    set_relation(&world.state, &a.id, &d.id, Some(RelationKind::Neutral)).unwrap();

    trash::trash(&world.state, &d.id).unwrap();

    assert_eq!(
        relation_view(&world, &a.id),
        [
            ("Beta".into(), RelationKind::Hostile),
            ("Cobalt".into(), RelationKind::Allied)
        ]
    );
}

#[rstest]
fn relation_rejects_the_same_faction_and_non_factions(world: World) {
    let a = faction(&world, "Alpha");
    let npc = make(&world, EntityType::Npc, "Aria");

    let same = set_relation(&world.state, &a.id, &a.id, Some(RelationKind::Allied));
    let other = set_relation(&world.state, &a.id, &npc.id, Some(RelationKind::Allied));

    assert!(matches!(same, Err(AppError::InvalidInput(_))));
    assert!(matches!(other, Err(AppError::InvalidInput(_))));
}

#[rstest]
fn relation_changes_undo_and_redo_from_either_side(world: World) {
    let (a, b) = (faction(&world, "Alpha"), faction(&world, "Beta"));
    let start = snapshot(&world.state);
    set_relation(&world.state, &a.id, &b.id, Some(RelationKind::Allied)).unwrap();
    let allied = snapshot(&world.state);
    set_relation(&world.state, &b.id, &a.id, Some(RelationKind::Hostile)).unwrap();

    undo(&world.state).unwrap();
    assert_eq!(snapshot(&world.state), allied);
    undo(&world.state).unwrap();
    assert_eq!(snapshot(&world.state), start);
    redo(&world.state).unwrap();

    assert_eq!(snapshot(&world.state), allied);
}

#[rstest]
fn faction_data_round_trips(world: World) {
    let mut f = input(EntityType::Faction, "Guild");
    f.data = taleward_lib::domain::entity::EntityData::Faction(
        taleward_lib::domain::entity::FactionData {
            color: taleward_lib::domain::entity::BoxColor::Rose,
            motto: "Onward".into(),
        },
    );

    let created = create(&world.state, f.clone()).unwrap();

    assert_eq!(created.data, f.data);
}
