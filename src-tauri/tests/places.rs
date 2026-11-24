mod common;

use common::*;
use rstest::rstest;
use taleward_lib::commands::campaign::with_open;
use taleward_lib::commands::places::{create_inside, set_parent, tree};
use taleward_lib::commands::trash;
use taleward_lib::domain::entity::{Entity, EntityType};
use taleward_lib::error::AppError;
use taleward_lib::undo::{redo, undo};

fn place(w: &World, name: &str) -> Entity {
    make(w, EntityType::Place, name)
}

/// Puts `child` inside `parent`.
fn put(w: &World, child: &Entity, parent: &Entity) {
    set_parent(&w.state, &child.id, Some(&parent.id)).unwrap();
}

fn ancestors(w: &World, of: &Entity) -> Vec<String> {
    let found = tree(&w.state, &of.id).unwrap().ancestors;
    found.into_iter().map(|p| p.name).collect()
}

fn children(w: &World, of: &Entity) -> Vec<String> {
    let found = tree(&w.state, &of.id).unwrap().children;
    found.into_iter().map(|p| p.name).collect()
}

#[rstest]
fn the_tree_lists_the_whole_path_outermost_first(world: World) {
    let (coast, port, customs) = (
        place(&world, "Coast"),
        place(&world, "Port"),
        place(&world, "Customs"),
    );
    put(&world, &port, &coast);
    put(&world, &customs, &port);

    assert_eq!(ancestors(&world, &customs), ["Coast", "Port"]);
    assert_eq!(ancestors(&world, &coast), Vec::<String>::new());
    assert_eq!(children(&world, &coast), ["Port"]);
}

#[rstest]
fn a_place_joins_its_new_parent_last(world: World) {
    let (port, a, b, c) = (
        place(&world, "Port"),
        place(&world, "A"),
        place(&world, "B"),
        place(&world, "C"),
    );
    put(&world, &a, &port);
    put(&world, &b, &port);
    put(&world, &c, &port);
    put(&world, &a, &port);
    let elsewhere = place(&world, "Elsewhere");
    put(&world, &a, &elsewhere);
    put(&world, &a, &port);

    assert_eq!(children(&world, &port), ["B", "C", "A"]);
}

#[rstest]
fn a_place_has_at_most_one_parent(world: World) {
    let (one, two, child) = (
        place(&world, "One"),
        place(&world, "Two"),
        place(&world, "Child"),
    );
    put(&world, &child, &one);

    put(&world, &child, &two);

    assert_eq!(ancestors(&world, &child), ["Two"]);
    assert!(children(&world, &one).is_empty());
}

#[rstest]
fn no_parent_takes_a_place_out_of_its_parent(world: World) {
    let (port, customs) = (place(&world, "Port"), place(&world, "Customs"));
    put(&world, &customs, &port);

    set_parent(&world.state, &customs.id, None).unwrap();

    assert!(ancestors(&world, &customs).is_empty());
}

#[rstest]
fn setting_the_same_parent_again_is_not_an_undo_step(world: World) {
    let (port, customs) = (place(&world, "Port"), place(&world, "Customs"));
    put(&world, &customs, &port);
    let before = snapshot(&world.state);

    put(&world, &customs, &port);
    set_parent(&world.state, &port.id, None).unwrap();

    assert_eq!(snapshot(&world.state), before);
    undo(&world.state).unwrap();
    assert!(ancestors(&world, &customs).is_empty());
}

#[rstest]
fn changing_the_parent_is_one_undo_step(world: World) {
    let (one, two, child) = (
        place(&world, "One"),
        place(&world, "Two"),
        place(&world, "Child"),
    );
    put(&world, &child, &one);

    assert_undoable(&world, || put(&world, &child, &two));
}

/// Builds Top > Mid > Low > Bottom (each inside the previous) plus an NPC and a trashed place.
struct Chain {
    top: Entity,
    mid: Entity,
    low: Entity,
    bottom: Entity,
    npc: Entity,
    trashed: Entity,
}

fn chain(w: &World) -> Chain {
    let [top, mid, low, bottom] = ["Top", "Mid", "Low", "Bottom"].map(|n| place(w, n));
    put(w, &mid, &top);
    put(w, &low, &mid);
    put(w, &bottom, &low);
    let trashed = place(w, "Gone");
    trash::trash(&w.state, &trashed.id).unwrap();
    Chain {
        top,
        mid,
        low,
        bottom,
        npc: make(w, EntityType::Npc, "Aria"),
        trashed,
    }
}

impl Chain {
    fn named(&self, name: &str) -> &Entity {
        [
            &self.top,
            &self.mid,
            &self.low,
            &self.bottom,
            &self.npc,
            &self.trashed,
        ]
        .into_iter()
        .find(|e| e.name == name)
        .unwrap()
    }
}

#[rstest]
#[case::itself("Mid", "Mid")]
#[case::its_child("Mid", "Low")]
#[case::a_deep_descendant("Top", "Bottom")]
#[case::the_middle_of_the_chain_into_its_end("Mid", "Bottom")]
#[case::an_npc_as_parent("Mid", "Aria")]
#[case::an_npc_as_child("Aria", "Mid")]
#[case::a_trashed_parent("Mid", "Gone")]
#[case::a_trashed_child("Gone", "Mid")]
fn invalid_moves_are_refused_and_change_nothing(
    world: World,
    #[case] child: &str,
    #[case] parent: &str,
) {
    let c = chain(&world);
    let before = snapshot(&world.state);

    let result = set_parent(&world.state, &c.named(child).id, Some(&c.named(parent).id));

    assert!(result.is_err());
    assert_eq!(snapshot(&world.state), before);
}

#[rstest]
fn an_unknown_parent_is_refused(world: World) {
    let port = place(&world, "Port");

    let result = set_parent(&world.state, &port.id, Some("nope"));

    assert_eq!(result.unwrap_err(), AppError::NotFound("nope".into()));
}

#[rstest]
fn a_place_cannot_go_inside_what_a_trashed_place_still_holds(world: World) {
    let c = chain(&world);
    trash::trash(&world.state, &c.low.id).unwrap();

    let result = set_parent(&world.state, &c.top.id, Some(&c.bottom.id));

    assert!(result.is_err());
}

#[rstest]
fn a_trashed_place_hides_its_parent_from_its_children_until_restored(world: World) {
    let c = chain(&world);
    trash::trash(&world.state, &c.mid.id).unwrap();

    assert!(ancestors(&world, &c.low).is_empty());
    assert!(children(&world, &c.top).is_empty());
    trash::restore(&world.state, &c.mid.id).unwrap();
    assert_eq!(ancestors(&world, &c.low), ["Top", "Mid"]);
}

#[rstest]
fn a_loop_in_the_stored_links_does_not_hang_the_tree(world: World) {
    let (a, b) = (place(&world, "A"), place(&world, "B"));
    put(&world, &b, &a);
    with_open(&world.state, |open| {
        open.conn.execute(
            "INSERT INTO links (from_id, to_id, kind) VALUES (?1, ?2, 'located_in')",
            [&a.id, &b.id],
        )?;
        Ok(())
    })
    .unwrap();

    assert_eq!(ancestors(&world, &a), ["B"]);
}

#[rstest]
fn the_tree_of_something_that_is_not_a_place_is_refused(world: World) {
    let npc = make(&world, EntityType::Npc, "Aria");

    assert!(tree(&world.state, &npc.id).is_err());
}

#[rstest]
fn a_place_is_created_inside_another_in_one_undo_step(world: World) {
    let port = place(&world, "Port");
    let mut created = None;

    assert_undoable(&world, || {
        created = Some(create_inside(
            &world.state,
            &port.id,
            input(EntityType::Place, "Cellar"),
        ));
    });

    let cellar = created.unwrap().unwrap();
    assert_eq!(cellar.name, "Cellar");
    assert_eq!(children(&world, &port), ["Cellar"]);
}

#[rstest]
fn new_places_go_after_the_existing_children(world: World) {
    let port = place(&world, "Port");
    for name in ["A", "B"] {
        create_inside(&world.state, &port.id, input(EntityType::Place, name)).unwrap();
    }

    assert_eq!(children(&world, &port), ["A", "B"]);
}

#[rstest]
fn creating_something_else_inside_a_place_is_refused(world: World) {
    let port = place(&world, "Port");
    let before = snapshot(&world.state);

    let result = create_inside(&world.state, &port.id, input(EntityType::Npc, "Aria"));

    assert!(matches!(result, Err(AppError::InvalidInput(_))));
    assert_eq!(snapshot(&world.state), before);
}

#[rstest]
fn creating_inside_a_trashed_or_missing_place_is_refused_and_leaves_nothing(world: World) {
    let gone = place(&world, "Gone");
    trash::trash(&world.state, &gone.id).unwrap();
    let before = snapshot(&world.state);

    assert!(create_inside(&world.state, &gone.id, input(EntityType::Place, "X")).is_err());
    assert!(create_inside(&world.state, "nope", input(EntityType::Place, "X")).is_err());

    assert_eq!(snapshot(&world.state), before);
}

#[rstest]
fn redoing_a_nested_creation_restores_the_link(world: World) {
    let port = place(&world, "Port");
    create_inside(&world.state, &port.id, input(EntityType::Place, "Cellar")).unwrap();

    undo(&world.state).unwrap();
    assert!(children(&world, &port).is_empty());
    redo(&world.state).unwrap();

    assert_eq!(children(&world, &port), ["Cellar"]);
}
