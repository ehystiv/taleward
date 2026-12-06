mod common;

use common::*;
use rstest::rstest;
use taleward_lib::commands::campaign::with_open;
use taleward_lib::commands::entities::{create, duplicate, get, update};
use taleward_lib::commands::quests::{add_sub_quest, chain, chains, complete, set_status, toggle};
use taleward_lib::commands::trash;
use taleward_lib::domain::entity::{
    Entity, EntityData, EntityInput, EntityType, Objective, QuestCategory, QuestData, QuestStatus,
};
use taleward_lib::error::AppError;
use taleward_lib::undo::{redo, undo};

fn quest_input(name: &str, data: QuestData) -> EntityInput {
    EntityInput {
        data: EntityData::Quest(data),
        ..input(EntityType::Quest, name)
    }
}

fn quest(w: &World, name: &str) -> Entity {
    make(w, EntityType::Quest, name)
}

fn quest_data(entity: &Entity) -> QuestData {
    match &entity.data {
        EntityData::Quest(q) => q.clone(),
        other => panic!("not a quest: {other:?}"),
    }
}

fn objective(id: &str, done: bool) -> Objective {
    Objective {
        id: id.into(),
        text: format!("Do {id}"),
        done,
    }
}

/// Completes `id` with "continue" and returns the new quest.
fn continue_from(w: &World, id: &str, name: &str) -> Entity {
    complete(&w.state, id, Some(name.into())).unwrap().unwrap()
}

fn names_of(list: &[taleward_lib::domain::entity::EntitySummary]) -> Vec<&str> {
    names(list)
}

#[rstest]
#[case::failed(QuestStatus::Failed)]
#[case::completed(QuestStatus::Completed)]
#[case::back_to_active(QuestStatus::Active)]
fn set_status_changes_only_the_status(world: World, #[case] status: QuestStatus) {
    let created = create(
        &world.state,
        quest_input(
            "Find the key",
            QuestData {
                category: QuestCategory::Main,
                reward: "Gold".into(),
                ..Default::default()
            },
        ),
    )
    .unwrap();

    let updated = set_status(&world.state, &created.id, status).unwrap();

    assert_eq!(
        quest_data(&updated),
        QuestData {
            category: QuestCategory::Main,
            status,
            reward: "Gold".into(),
            ..Default::default()
        }
    );
}

#[rstest]
fn set_status_rejects_other_types(world: World) {
    let npc = make(&world, EntityType::Npc, "Aria");

    let result = set_status(&world.state, &npc.id, QuestStatus::Failed);

    assert!(matches!(result, Err(AppError::InvalidInput(_))));
}

#[rstest]
fn toggle_flips_one_objective_back_and_forth(world: World) {
    let data = QuestData {
        objectives: vec![objective("a", false), objective("b", true)],
        ..Default::default()
    };
    let created = create(&world.state, quest_input("Tasks", data)).unwrap();

    let first = toggle(&world.state, &created.id, "a").unwrap();
    let second = toggle(&world.state, &created.id, "b").unwrap();

    let done = |e: &Entity| {
        quest_data(e)
            .objectives
            .iter()
            .map(|o| o.done)
            .collect::<Vec<_>>()
    };
    assert_eq!(done(&first), [true, true]);
    assert_eq!(done(&second), [true, false]);
}

#[rstest]
fn toggle_rejects_an_unknown_objective(world: World) {
    let created = quest(&world, "Empty");

    let result = toggle(&world.state, &created.id, "nope");

    assert_eq!(result.unwrap_err(), AppError::NotFound("nope".into()));
}

#[rstest]
fn complete_without_continue_only_marks_it_done(world: World) {
    let created = quest(&world, "One shot");

    let next = complete(&world.state, &created.id, None).unwrap();

    assert!(next.is_none());
    let done = get(&world.state, &created.id).unwrap();
    assert_eq!(quest_data(&done).status, QuestStatus::Completed);
}

#[rstest]
fn continue_creates_the_next_quest_with_the_same_category_and_folder(world: World) {
    let folder = folder(&world, "quest", "Act one", None);
    let data = QuestData {
        category: QuestCategory::Companion,
        objectives: vec![objective("a", true)],
        reward: "Pie".into(),
        xp: Some(100),
        ..Default::default()
    };
    let first = create(
        &world.state,
        in_folder(quest_input("Start", data), &folder.id),
    )
    .unwrap();

    let next = continue_from(&world, &first.id, "Start (continued)");

    assert_eq!(next.name, "Start (continued)");
    assert_eq!(next.folder_id.as_deref(), Some(folder.id.as_str()));
    assert_eq!(
        quest_data(&next),
        QuestData {
            category: QuestCategory::Companion,
            ..Default::default()
        }
    );
    assert_eq!(
        quest_data(&get(&world.state, &first.id).unwrap()).status,
        QuestStatus::Completed
    );
}

#[rstest]
fn a_three_quest_chain_is_navigable_both_ways(world: World) {
    let a = quest(&world, "A");
    let b = continue_from(&world, &a.id, "B");
    let c = continue_from(&world, &b.id, "C");

    let (from_a, from_b, from_c) = (
        chain(&world.state, &a.id).unwrap(),
        chain(&world.state, &b.id).unwrap(),
        chain(&world.state, &c.id).unwrap(),
    );

    assert_eq!(names_of(&from_a.next), ["B"]);
    assert!(from_a.previous.is_empty());
    assert_eq!(names_of(&from_b.previous), ["A"]);
    assert_eq!(names_of(&from_b.next), ["C"]);
    assert_eq!(names_of(&from_c.previous), ["B"]);
    assert!(from_c.next.is_empty());
}

#[rstest]
fn a_quest_can_only_be_continued_once(world: World) {
    let a = quest(&world, "A");
    continue_from(&world, &a.id, "B");

    let result = complete(&world.state, &a.id, Some("B2".into()));

    assert!(matches!(result, Err(AppError::InvalidInput(_))));
}

#[rstest]
fn a_failed_continue_leaves_the_quest_untouched(world: World) {
    let a = quest(&world, "A");
    continue_from(&world, &a.id, "B");
    let before = snapshot(&world.state);

    let _ = complete(&world.state, &a.id, Some("B2".into()));

    assert_eq!(snapshot(&world.state), before);
}

#[rstest]
fn continue_is_one_undo_step_and_redo_restores_it(world: World) {
    let a = quest(&world, "A");
    let before = snapshot(&world.state);
    let next = continue_from(&world, &a.id, "B");
    let after = snapshot(&world.state);

    assert!(undo(&world.state).unwrap());

    assert_eq!(snapshot(&world.state), before);
    assert!(redo(&world.state).unwrap());
    assert_eq!(snapshot(&world.state), after);
    assert_eq!(names_of(&chain(&world.state, &a.id).unwrap().next), ["B"]);
    assert_eq!(get(&world.state, &next.id).unwrap().name, "B");
}

#[rstest]
fn sub_quests_list_under_their_parent(world: World) {
    let parent = quest(&world, "Parent");

    let child = add_sub_quest(&world.state, &parent.id, input(EntityType::Quest, "Child")).unwrap();

    let of_parent = chain(&world.state, &parent.id).unwrap();
    let of_child = chain(&world.state, &child.id).unwrap();
    assert_eq!(names_of(&of_parent.sub_quests), ["Child"]);
    assert_eq!(of_child.parent.map(|p| p.name), Some("Parent".into()));
}

#[rstest]
fn sub_quest_creation_is_one_undo_step(world: World) {
    let parent = quest(&world, "Parent");
    let before = snapshot(&world.state);

    add_sub_quest(&world.state, &parent.id, input(EntityType::Quest, "Child")).unwrap();
    undo(&world.state).unwrap();

    assert_eq!(snapshot(&world.state), before);
}

#[rstest]
fn sub_quest_needs_a_live_quest_parent_and_a_quest_input(world: World) {
    let npc = make(&world, EntityType::Npc, "Aria");
    let trashed = quest(&world, "Gone");
    trash::trash(&world.state, &trashed.id).unwrap();
    let live = quest(&world, "Live");
    let sub =
        |parent: &str, kind| add_sub_quest(&world.state, parent, input(kind, "Child")).unwrap_err();

    assert!(matches!(
        sub(&npc.id, EntityType::Quest),
        AppError::InvalidInput(_)
    ));
    assert!(matches!(
        sub(&trashed.id, EntityType::Quest),
        AppError::NotFound(_)
    ));
    assert!(matches!(
        sub(&live.id, EntityType::Npc),
        AppError::InvalidInput(_)
    ));
}

#[rstest]
fn chains_view_lists_chains_with_sub_quests_and_omits_lone_quests(world: World) {
    quest(&world, "Lone");
    let a = quest(&world, "A");
    let b = continue_from(&world, &a.id, "B");
    add_sub_quest(&world.state, &b.id, input(EntityType::Quest, "B1")).unwrap();
    let solo_parent = quest(&world, "Parent");
    add_sub_quest(
        &world.state,
        &solo_parent.id,
        input(EntityType::Quest, "P1"),
    )
    .unwrap();

    let trees = chains(&world.state).unwrap();

    let shape: Vec<Vec<(&str, Vec<&str>)>> = trees
        .iter()
        .map(|t| {
            t.quests
                .iter()
                .map(|n| (n.quest.name.as_str(), names_of(&n.sub_quests)))
                .collect()
        })
        .collect();
    assert_eq!(
        shape,
        [
            vec![("A", vec![]), ("B", vec!["B1"])],
            vec![("Parent", vec!["P1"])]
        ]
    );
}

#[rstest]
fn trashed_quests_leave_chains_and_neighbours(world: World) {
    let a = quest(&world, "A");
    let b = continue_from(&world, &a.id, "B");
    continue_from(&world, &b.id, "C");

    trash::trash(&world.state, &b.id).unwrap();

    assert!(chain(&world.state, &a.id).unwrap().next.is_empty());
    assert!(chains(&world.state).unwrap().is_empty());
}

#[rstest]
fn a_follows_cycle_in_the_database_does_not_hang_the_chains_view(world: World) {
    let a = quest(&world, "A");
    let b = continue_from(&world, &a.id, "B");
    let c = continue_from(&world, &b.id, "C");
    with_open(&world.state, |open| {
        open.conn.execute(
            "INSERT INTO links (from_id, to_id, kind) VALUES (?1, ?2, 'follows')",
            [&a.id, &c.id],
        )?;
        Ok(())
    })
    .unwrap();

    assert!(chains(&world.state).is_ok());
}

#[rstest]
fn saving_and_duplicating_keep_the_chain_links_where_they_belong(world: World) {
    let a = quest(&world, "A");
    let b = continue_from(&world, &a.id, "B");
    let parent = quest(&world, "Parent");
    add_sub_quest(&world.state, &parent.id, input(EntityType::Quest, "Child")).unwrap();

    update(&world.state, &b.id, input(EntityType::Quest, "B renamed")).unwrap();
    let copy = duplicate(&world.state, &b.id, "Copy").unwrap();

    let of_b = chain(&world.state, &b.id).unwrap();
    assert_eq!(names_of(&of_b.previous), ["A"]);
    let of_copy = chain(&world.state, &copy.id).unwrap();
    assert!(of_copy.previous.is_empty() && of_copy.next.is_empty());
}
