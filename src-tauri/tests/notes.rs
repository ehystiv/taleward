mod common;

use common::*;
use rstest::rstest;
use taleward_lib::commands::entities::{duplicate, update};
use taleward_lib::commands::notes::{places, set_places};
use taleward_lib::commands::{maps, trash};
use taleward_lib::domain::entity::{Entity, EntityType};
use taleward_lib::error::AppError;

fn place(w: &World, name: &str) -> Entity {
    make(w, EntityType::Place, name)
}

fn ids(entities: &[&Entity]) -> Vec<String> {
    entities.iter().map(|e| e.id.clone()).collect()
}

fn linked(w: &World, note: &Entity) -> Vec<String> {
    names(&places(&w.state, &note.id).unwrap())
        .into_iter()
        .map(String::from)
        .collect()
}

#[rstest]
fn a_note_lists_its_places_in_the_order_they_were_set(world: World) {
    let note = make(&world, EntityType::Note, "Rumour");
    let (port, cellar) = (place(&world, "Port"), place(&world, "Cellar"));

    set_places(&world.state, &note.id, &ids(&[&cellar, &port])).unwrap();

    assert_eq!(linked(&world, &note), ["Cellar", "Port"]);
}

#[rstest]
fn setting_places_replaces_the_earlier_ones_and_none_clears_them(world: World) {
    let note = make(&world, EntityType::Note, "Rumour");
    let (port, cellar) = (place(&world, "Port"), place(&world, "Cellar"));
    set_places(&world.state, &note.id, &ids(&[&port])).unwrap();

    set_places(&world.state, &note.id, &ids(&[&cellar])).unwrap();
    assert_eq!(linked(&world, &note), ["Cellar"]);
    set_places(&world.state, &note.id, &[]).unwrap();

    assert!(linked(&world, &note).is_empty());
}

#[rstest]
fn linking_places_is_one_undo_step(world: World) {
    let note = make(&world, EntityType::Note, "Rumour");
    let (port, cellar) = (place(&world, "Port"), place(&world, "Cellar"));
    set_places(&world.state, &note.id, &ids(&[&port])).unwrap();

    assert_undoable(&world, || {
        set_places(&world.state, &note.id, &ids(&[&cellar, &port])).unwrap();
    });
}

#[rstest]
fn trashed_places_drop_out_of_the_list_and_return_on_restore(world: World) {
    let note = make(&world, EntityType::Note, "Rumour");
    let (port, cellar) = (place(&world, "Port"), place(&world, "Cellar"));
    set_places(&world.state, &note.id, &ids(&[&port, &cellar])).unwrap();

    trash::trash(&world.state, &port.id).unwrap();
    assert_eq!(linked(&world, &note), ["Cellar"]);
    trash::restore(&world.state, &port.id).unwrap();

    assert_eq!(linked(&world, &note), ["Port", "Cellar"]);
}

#[rstest]
fn saving_or_duplicating_the_note_leaves_its_places_alone(world: World) {
    let note = make(&world, EntityType::Note, "Rumour");
    let port = place(&world, "Port");
    set_places(&world.state, &note.id, &ids(&[&port])).unwrap();

    update(&world.state, &note.id, input(EntityType::Note, "Rumour v2")).unwrap();
    let copy = duplicate(&world.state, &note.id, "Copy").unwrap();

    assert_eq!(linked(&world, &note), ["Port"]);
    assert!(linked(&world, &copy).is_empty());
}

#[rstest]
fn an_invalid_list_is_refused_and_changes_nothing(world: World) {
    let note = make(&world, EntityType::Note, "Rumour");
    let (port, npc) = (place(&world, "Port"), make(&world, EntityType::Npc, "Aria"));
    let gone = place(&world, "Gone");
    trash::trash(&world.state, &gone.id).unwrap();
    set_places(&world.state, &note.id, &ids(&[&port])).unwrap();
    let before = snapshot(&world.state);

    for bad in [
        ids(&[&port, &port]),
        ids(&[&npc]),
        ids(&[&gone]),
        vec!["nope".into()],
    ] {
        assert!(set_places(&world.state, &note.id, &bad).is_err());
    }

    assert_eq!(snapshot(&world.state), before);
}

#[rstest]
fn only_notes_can_be_linked_to_places(world: World) {
    let npc = make(&world, EntityType::Npc, "Aria");
    let port = place(&world, "Port");

    let result = set_places(&world.state, &npc.id, &ids(&[&port]));

    assert!(matches!(result, Err(AppError::InvalidInput(_))));
    assert!(places(&world.state, &npc.id).is_err());
}

#[rstest]
fn the_map_panel_lists_notes_linked_with_note_of(world: World) {
    let map = make_map(&world, "Crypt");
    let note = make(&world, EntityType::Note, "Crypt notes");
    make(&world, EntityType::Note, "Unrelated");

    set_places(&world.state, &note.id, std::slice::from_ref(&map.place_id)).unwrap();

    let panel = maps::panel(&world.state, &map.id).unwrap();
    assert_eq!(names(&panel.notes), ["Crypt notes"]);
}
