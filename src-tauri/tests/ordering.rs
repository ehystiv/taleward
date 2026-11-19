mod common;

use common::*;
use rstest::rstest;
use taleward_lib::commands::campaign::{close, open};
use taleward_lib::commands::entities::{create, move_to};
use taleward_lib::commands::folders;
use taleward_lib::domain::entity::{EntitySummary, EntityType};
use taleward_lib::error::AppError;

/// Creates npcs A, B, C in the root and returns their ids.
fn abc(w: &World) -> Vec<String> {
    ["A", "B", "C"]
        .iter()
        .map(|n| make(w, EntityType::Npc, n).id)
        .collect()
}

#[rstest]
fn new_entities_are_appended(world: World) {
    abc(&world);

    assert_eq!(names(&npcs(&world, None)), ["A", "B", "C"]);
}

#[rstest]
#[case::between("C", Some(0), None, ["A", "C", "B"])]
#[case::to_start("C", None, Some(0), ["C", "A", "B"])]
#[case::to_end("A", Some(2), None, ["B", "C", "A"])]
#[case::to_end_without_neighbours("A", None, None, ["B", "C", "A"])]
#[case::before_the_middle("C", None, Some(1), ["A", "C", "B"])]
fn moves_within_a_folder(
    world: World,
    #[case] moved: &str,
    #[case] after: Option<usize>,
    #[case] before: Option<usize>,
    #[case] expected: [&str; 3],
) {
    let ids = abc(&world);
    let id_of = |name: &str| ids[["A", "B", "C"].iter().position(|n| *n == name).unwrap()].clone();

    move_to(
        &world.state,
        &id_of(moved),
        None,
        after.map(|i| ids[i].as_str()),
        before.map(|i| ids[i].as_str()),
    )
    .unwrap();

    assert_eq!(names(&npcs(&world, None)), expected);
}

#[rstest]
fn moves_across_folders(world: World) {
    let ids = abc(&world);
    let target = folder(&world, "npc", "Allies", None);
    let in_target = make_in(&world, EntityType::Npc, "X", &target.id);

    move_to(
        &world.state,
        &ids[0],
        Some(target.id.clone()),
        None,
        Some(&in_target.id),
    )
    .unwrap();

    assert_eq!(names(&npcs(&world, Some(&target.id))), ["A", "X"]);
    assert_eq!(names(&npcs(&world, None)), ["B", "C"]);
}

#[rstest]
fn moving_to_a_missing_folder_or_neighbour_fails(world: World) {
    let ids = abc(&world);

    assert!(matches!(
        move_to(&world.state, &ids[0], Some("ghost".into()), None, None),
        Err(AppError::NotFound(_))
    ));
    assert!(matches!(
        move_to(&world.state, &ids[0], None, Some("ghost"), None),
        Err(AppError::InvalidInput(_))
    ));
}

#[rstest]
fn a_tiny_gap_renumbers_the_siblings(world: World) {
    let ids = abc(&world);
    let mut inserted = Vec::new();
    // Always inserting right after A halves the gap to B until it runs out.
    for i in 0..45 {
        let e = make(&world, EntityType::Npc, &format!("E{i}"));
        move_to(&world.state, &e.id, None, Some(&ids[0]), None).unwrap();
        inserted.push(format!("E{i}"));
    }

    let list = npcs(&world, None);

    let mut expected = vec!["A".to_string()];
    expected.extend(inserted.into_iter().rev());
    expected.extend(["B".into(), "C".into()]);
    assert_eq!(names(&list), expected);
    assert!(list.windows(2).all(|w| w[1].sort - w[0].sort >= 1e-6));
}

fn sorted_names(list: &[EntitySummary]) -> Vec<String> {
    list.iter().map(|e| e.name.clone()).collect()
}

#[rstest]
fn order_persists_after_reopening_the_campaign(world: World) {
    let ids = abc(&world);
    let section = folder(&world, "npc", "Allies", None);
    let other = folder(&world, "npc", "Foes", None);
    move_to(&world.state, &ids[2], None, None, Some(&ids[0])).unwrap();
    folders::move_to(&world.state, &other.id, None, None, Some(&section.id)).unwrap();
    let before = (
        sorted_names(&npcs(&world, None)),
        folders::list(&world.state, "npc").unwrap(),
    );

    close(&world.state).unwrap();
    open(&world.state, &world.campaign_dir()).unwrap();

    let after = (
        sorted_names(&npcs(&world, None)),
        folders::list(&world.state, "npc").unwrap(),
    );
    assert_eq!(before.0, ["C", "A", "B"]);
    assert_eq!(after, before);
    let reopened = create(&world.state, input(EntityType::Npc, "D")).unwrap();
    assert_eq!(npcs(&world, None).last().unwrap().id, reopened.id);
}
