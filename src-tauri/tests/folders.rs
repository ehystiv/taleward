mod common;

use common::*;
use rstest::rstest;
use taleward_lib::commands::entities::list;
use taleward_lib::commands::{folders, trash};
use taleward_lib::domain::entity::EntityType;
use taleward_lib::error::AppError;

fn folder_names(w: &World, scope: &str) -> Vec<String> {
    folders::list(&w.state, scope)
        .unwrap()
        .into_iter()
        .map(|f| f.name)
        .collect()
}

#[rstest]
fn folders_nest_and_list_by_scope(world: World) {
    let parent = folder(&world, "npc", " Allies ", None);
    let child = folder(&world, "npc", "Elves", Some(&parent.id));
    folder(&world, "place", "Towns", None);

    assert_eq!(parent.name, "Allies");
    assert_eq!(child.parent_id.as_deref(), Some(parent.id.as_str()));
    assert_eq!(folder_names(&world, "npc"), ["Allies", "Elves"]);
    assert_eq!(folder_names(&world, "map"), Vec::<String>::new());
}

#[rstest]
#[case::unknown_scope("dragons", "X", None)]
#[case::blank_name("npc", "  ", None)]
#[case::missing_parent("npc", "X", Some("ghost"))]
fn create_rejects_bad_input(
    world: World,
    #[case] scope: &str,
    #[case] name: &str,
    #[case] parent: Option<&str>,
) {
    let result = folders::create(&world.state, scope, name, parent.map(Into::into));

    assert!(result.is_err());
}

#[rstest]
fn a_parent_must_belong_to_the_same_scope(world: World) {
    let towns = folder(&world, "place", "Towns", None);

    let result = folders::create(&world.state, "npc", "X", Some(towns.id));

    assert!(matches!(result, Err(AppError::InvalidInput(_))));
}

#[rstest]
fn rename_trims_and_validates(world: World) {
    let f = folder(&world, "npc", "Old", None);

    assert_eq!(
        folders::rename(&world.state, &f.id, " New ").unwrap().name,
        "New"
    );
    assert!(folders::rename(&world.state, &f.id, "").is_err());
    assert!(matches!(
        folders::rename(&world.state, "ghost", "x"),
        Err(AppError::NotFound(_))
    ));
}

#[rstest]
fn move_reorders_and_reparents(world: World) {
    let a = folder(&world, "npc", "A", None);
    let b = folder(&world, "npc", "B", None);
    let c = folder(&world, "npc", "C", None);

    folders::move_to(&world.state, &c.id, None, None, Some(&a.id)).unwrap();
    assert_eq!(folder_names(&world, "npc"), ["C", "A", "B"]);

    let moved = folders::move_to(&world.state, &a.id, Some(b.id.clone()), None, None).unwrap();
    assert_eq!(moved.parent_id.as_deref(), Some(b.id.as_str()));
}

#[rstest]
fn move_rejects_cycles(world: World) {
    let a = folder(&world, "npc", "A", None);
    let b = folder(&world, "npc", "B", Some(&a.id));
    let c = folder(&world, "npc", "C", Some(&b.id));

    for target in [&a.id, &b.id, &c.id] {
        let result = folders::move_to(&world.state, &a.id, Some(target.clone()), None, None);
        assert!(
            matches!(result, Err(AppError::InvalidInput(_))),
            "into {target}"
        );
    }
}

#[rstest]
fn delete_removes_an_empty_folder(world: World) {
    let f = folder(&world, "npc", "Empty", None);

    folders::delete(&world.state, &f.id).unwrap();

    assert!(folders::list(&world.state, "npc").unwrap().is_empty());
    assert!(matches!(
        folders::delete(&world.state, &f.id),
        Err(AppError::NotFound(_))
    ));
}

#[rstest]
fn delete_refuses_folders_with_subfolders_or_live_entities(world: World) {
    let with_child = folder(&world, "npc", "Parent", None);
    folder(&world, "npc", "Child", Some(&with_child.id));
    let with_entity = folder(&world, "npc", "Full", None);
    make_in(&world, EntityType::Npc, "Aria", &with_entity.id);

    for f in [&with_child, &with_entity] {
        assert_eq!(
            folders::delete(&world.state, &f.id).unwrap_err(),
            AppError::FolderInUse
        );
    }
}

#[rstest]
fn delete_sends_trashed_entities_to_the_root(world: World) {
    let f = folder(&world, "npc", "Allies", None);
    let npc = make_in(&world, EntityType::Npc, "Aria", &f.id);
    trash::trash(&world.state, &npc.id).unwrap();

    folders::delete(&world.state, &f.id).unwrap();

    let trashed = trash::list(&world.state, None).unwrap();
    assert_eq!(trashed[0].folder_id, None);
    assert!(list(&world.state, EntityType::Npc, None, true)
        .unwrap()
        .is_empty());
}

#[rstest]
fn moving_between_tightly_packed_folders_renumbers_them(world: World) {
    let a = folder(&world, "npc", "A", None);
    let b = folder(&world, "npc", "B", None);
    let c = folder(&world, "npc", "C", None);
    taleward_lib::commands::campaign::with_open(&world.state, |open| {
        open.conn
            .execute("UPDATE folders SET sort = 5 WHERE id = ?1", [&a.id])?;
        open.conn.execute(
            "UPDATE folders SET sort = 5.000000001 WHERE id = ?1",
            [&b.id],
        )?;
        Ok(())
    })
    .unwrap();

    folders::move_to(&world.state, &c.id, None, Some(&a.id), None).unwrap();

    let sorts: Vec<f64> = folders::list(&world.state, "npc")
        .unwrap()
        .iter()
        .map(|f| f.sort)
        .collect();
    assert_eq!(folder_names(&world, "npc"), ["A", "C", "B"]);
    assert_eq!(sorts, [1000.0, 2000.0, 3000.0]);
}
