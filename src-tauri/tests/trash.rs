mod common;

use common::*;
use rstest::rstest;
use taleward_lib::commands::entities::{get, list};
use taleward_lib::commands::{folders, trash};
use taleward_lib::domain::entity::EntityType;
use taleward_lib::error::AppError;

#[rstest]
fn trashed_entities_leave_the_list_and_show_in_the_trash(world: World) {
    let npc = make(&world, EntityType::Npc, "Aria");
    let place = make(&world, EntityType::Place, "Inn");

    let trashed = trash::trash(&world.state, &npc.id).unwrap();
    trash::trash(&world.state, &place.id).unwrap();

    assert!(trashed.deleted_at.is_some());
    assert!(npcs(&world, None).is_empty());
    assert_eq!(names(&trash::list(&world.state, None).unwrap()).len(), 2);
    let only_npcs = trash::list(&world.state, Some(EntityType::Npc)).unwrap();
    assert_eq!(names(&only_npcs), ["Aria"]);
    assert_eq!(get(&world.state, &npc.id).unwrap().id, npc.id);
}

#[rstest]
fn trashing_twice_or_a_missing_entity_fails(world: World) {
    let npc = make(&world, EntityType::Npc, "Aria");
    trash::trash(&world.state, &npc.id).unwrap();

    assert!(matches!(
        trash::trash(&world.state, &npc.id),
        Err(AppError::NotFound(_))
    ));
    assert!(matches!(
        trash::trash(&world.state, "ghost"),
        Err(AppError::NotFound(_))
    ));
}

#[rstest]
fn restore_brings_the_entity_back_to_its_folder(world: World) {
    let allies = folder(&world, "npc", "Allies", None);
    let npc = make_in(&world, EntityType::Npc, "Aria", &allies.id);
    trash::trash(&world.state, &npc.id).unwrap();

    let restored = trash::restore(&world.state, &npc.id).unwrap();

    assert_eq!(restored.deleted_at, None);
    assert_eq!(restored.folder_id.as_deref(), Some(allies.id.as_str()));
    assert_eq!(names(&npcs(&world, Some(&allies.id))), ["Aria"]);
}

#[rstest]
fn restore_goes_to_the_root_when_the_folder_was_deleted(world: World) {
    let allies = folder(&world, "npc", "Allies", None);
    let npc = make_in(&world, EntityType::Npc, "Aria", &allies.id);
    trash::trash(&world.state, &npc.id).unwrap();
    folders::delete(&world.state, &allies.id).unwrap();

    let restored = trash::restore(&world.state, &npc.id).unwrap();

    assert_eq!(restored.folder_id, None);
    assert_eq!(names(&npcs(&world, None)), ["Aria"]);
}

#[rstest]
fn restore_and_purge_only_work_from_the_trash(world: World) {
    let npc = make(&world, EntityType::Npc, "Aria");

    assert_eq!(
        trash::restore(&world.state, &npc.id).unwrap_err(),
        AppError::NotInTrash
    );
    assert_eq!(
        trash::purge(&world.state, &npc.id).unwrap_err(),
        AppError::NotInTrash
    );
    assert!(matches!(
        trash::purge(&world.state, "ghost"),
        Err(AppError::NotFound(_))
    ));
    assert_eq!(npcs(&world, None).len(), 1);
}

#[rstest]
fn purge_deletes_for_good_and_keeps_the_others(world: World) {
    let a = make(&world, EntityType::Npc, "A");
    let b = make(&world, EntityType::Npc, "B");
    trash::trash(&world.state, &a.id).unwrap();
    trash::trash(&world.state, &b.id).unwrap();

    trash::purge(&world.state, &a.id).unwrap();

    assert!(matches!(
        get(&world.state, &a.id),
        Err(AppError::NotFound(_))
    ));
    assert_eq!(names(&trash::list(&world.state, None).unwrap()), ["B"]);
}

#[rstest]
fn empty_trash_deletes_only_trashed_entities(world: World) {
    let kept = make(&world, EntityType::Npc, "Kept");
    for name in ["X", "Y"] {
        let e = make(&world, EntityType::Rule, name);
        trash::trash(&world.state, &e.id).unwrap();
    }

    assert_eq!(trash::empty(&world.state).unwrap(), 2);

    assert!(trash::list(&world.state, None).unwrap().is_empty());
    assert_eq!(
        list(&world.state, EntityType::Npc, None, false).unwrap()[0].id,
        kept.id
    );
}

#[rstest]
fn a_restored_entity_tying_with_a_sibling_keeps_a_stable_order(world: World) {
    let a = make(&world, EntityType::Npc, "A");
    let b = make(&world, EntityType::Npc, "B");
    trash::trash(&world.state, &a.id).unwrap();
    // B takes A's old sort, so the restored A ties with it.
    taleward_lib::commands::campaign::with_open(&world.state, |open| {
        open.conn.execute(
            "UPDATE entities SET sort = ?1 WHERE id = ?2",
            rusqlite::params![a.sort, b.id],
        )?;
        Ok(())
    })
    .unwrap();
    trash::restore(&world.state, &a.id).unwrap();

    let first = names(&npcs(&world, None)).join(",");
    let second = names(&npcs(&world, None)).join(",");
    taleward_lib::commands::campaign::close(&world.state).unwrap();
    taleward_lib::commands::campaign::open(&world.state, &world.campaign_dir()).unwrap();

    assert_eq!(first, "A,B");
    assert_eq!(second, first);
    assert_eq!(names(&npcs(&world, None)).join(","), first);
}
