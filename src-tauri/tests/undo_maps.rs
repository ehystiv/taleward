//! Undo and redo of the map, token, pin, area, encounter and fog writes.
mod common;

use base64::prelude::{Engine, BASE64_STANDARD};
use common::*;
use rstest::rstest;
use taleward_lib::commands::fog::{
    add_to_stroke, begin_stroke, end_stroke, mask_of, paint_all, paint_rect,
};
use taleward_lib::commands::{encounters, map_items, maps, trash};
use taleward_lib::domain::combat::{InitiativeValue, TokenCondition};
use taleward_lib::domain::entity::EntityType;
use taleward_lib::domain::fog::{FogMode, FogPoint, FogRect};
use taleward_lib::domain::map::{AreaInput, Grid, MapKind, MapUpdate, PinKind, Rect, Viewport};
use taleward_lib::undo::{redo, undo};

struct Ids {
    map: String,
    folder: String,
    place: String,
    /// Token of the fighter whose turn it is.
    active: String,
    waiting: String,
    loose: String,
    pin: String,
    area: String,
    image: String,
}

type Action = fn(&World, &Ids);

/// A combat map with two fighters in the initiative (the first one's turn), a loose token, a pin and an area.
fn seeded(w: &World) -> Ids {
    let map = make_combat_map(w, "Crypt");
    let image = image_asset(w, 100, 100, 9);
    let folder = folder(w, "map", "Dungeons", None);
    let place = make(w, EntityType::Place, "Elsewhere");
    let fighter = |name: &str, hp, init| {
        let npc = make_fighter(w, name, Some(hp), Some(init));
        make_token(w, &map.id, Some(&npc.id)).id
    };
    let active = fighter("Aria", 10.0, 5.0);
    let waiting = fighter("Borin", 8.0, 2.0);
    let loose = make_token(w, &map.id, None).id;
    let pin = map_items::insert_pin(&w.state, &map.id, pin_input(PinKind::Pin))
        .unwrap()
        .id;
    let area = map_items::insert_area(&w.state, &map.id, area_input())
        .unwrap()
        .id;
    let ids = [&active, &waiting].map(|id| id.clone());
    encounters::add(&w.state, &map.id, &ids).unwrap();
    let values: Vec<_> = ids
        .iter()
        .zip([5.0, 2.0])
        .map(|(token_id, value)| InitiativeValue {
            token_id: token_id.clone(),
            value: Some(value),
        })
        .collect();
    encounters::save_initiatives(&w.state, &map.id, &values).unwrap();
    encounters::advance_turn(&w.state, &map.id).unwrap();
    Ids {
        map: map.id,
        folder: folder.id,
        place: place.id,
        active,
        waiting,
        loose,
        pin,
        area,
        image,
    }
}

fn area_input() -> AreaInput {
    AreaInput {
        rect: Rect {
            x: 1.0,
            y: 1.0,
            w: 10.0,
            h: 10.0,
        },
        body: None,
    }
}

fn act_map_create(w: &World, i: &Ids) {
    maps::create(&w.state, map_input(&i.image, "Cellar")).unwrap();
}

fn act_map_update(w: &World, i: &Ids) {
    let update = MapUpdate {
        name: "Crypt of Dust".into(),
        kind: MapKind::Interactive,
        is_combat: true,
        folder_id: Some(i.folder.clone()),
    };
    maps::update(&w.state, &i.map, update).unwrap();
}

fn act_map_grid(w: &World, i: &Ids) {
    let grid = Grid {
        size: 25.0,
        ..Grid::default()
    };
    maps::set_grid(&w.state, &i.map, grid).unwrap();
}

fn act_map_move(w: &World, i: &Ids) {
    maps::move_to(&w.state, &i.map, Some(i.folder.clone()), None).unwrap();
}

fn act_map_trash(w: &World, i: &Ids) {
    maps::trash(&w.state, &i.map).unwrap();
}

fn act_place_trash_with_map(w: &World, i: &Ids) {
    let place = maps::get(&w.state, &i.map).unwrap().map.place_id;
    trash::trash(&w.state, &place).unwrap();
}

fn act_token_add(w: &World, i: &Ids) {
    make_token(w, &i.map, Some(&i.place));
}

fn act_token_update(w: &World, i: &Ids) {
    let input = taleward_lib::domain::map::TokenInput {
        label: Some("Scout".into()),
        hidden: true,
        ..token_input(None)
    };
    map_items::replace_token(&w.state, &i.loose, input).unwrap();
}

fn act_token_move(w: &World, i: &Ids) {
    map_items::shift_token(&w.state, &i.loose, 40.0, 50.0).unwrap();
}

fn act_token_remove(w: &World, i: &Ids) {
    map_items::delete_token(&w.state, &i.loose).unwrap();
}

fn act_token_remove_active(w: &World, i: &Ids) {
    map_items::delete_token(&w.state, &i.active).unwrap();
}

fn act_pin_add(w: &World, i: &Ids) {
    map_items::insert_pin(&w.state, &i.map, pin_input(PinKind::Pin)).unwrap();
}

fn act_pin_update(w: &World, i: &Ids) {
    let input = taleward_lib::domain::map::PinInput {
        label: Some("Door".into()),
        hidden: true,
        ..pin_input(PinKind::Pin)
    };
    map_items::replace_pin(&w.state, &i.pin, input).unwrap();
}

fn act_pin_move(w: &World, i: &Ids) {
    map_items::shift_pin(&w.state, &i.pin, 30.0, 30.0).unwrap();
}

fn act_pin_remove(w: &World, i: &Ids) {
    map_items::delete_pin(&w.state, &i.pin).unwrap();
}

fn act_area_add(w: &World, i: &Ids) {
    map_items::insert_area(&w.state, &i.map, area_input()).unwrap();
}

fn act_area_update(w: &World, i: &Ids) {
    let input = AreaInput {
        body: Some("Trapped".into()),
        ..area_input()
    };
    map_items::replace_area(&w.state, &i.area, input).unwrap();
}

fn act_area_remove(w: &World, i: &Ids) {
    map_items::delete_area(&w.state, &i.area).unwrap();
}

fn act_initiative_add_loose(w: &World, i: &Ids) {
    encounters::add(&w.state, &i.map, std::slice::from_ref(&i.loose)).unwrap();
}

fn act_initiative_add_all(w: &World, i: &Ids) {
    encounters::add_all(&w.state, &i.map).unwrap();
}

fn act_initiative_remove_active(w: &World, i: &Ids) {
    encounters::remove(&w.state, &i.active).unwrap();
}

fn act_initiative_values(w: &World, i: &Ids) {
    let value = InitiativeValue {
        token_id: i.waiting.clone(),
        value: Some(20.0),
    };
    encounters::save_initiatives(&w.state, &i.map, &[value]).unwrap();
}

fn act_next_turn(w: &World, i: &Ids) {
    encounters::advance_turn(&w.state, &i.map).unwrap();
}

fn act_hp_change(w: &World, i: &Ids) {
    encounters::change_hp(&w.state, &i.active, -3).unwrap();
}

fn act_hp_set(w: &World, i: &Ids) {
    encounters::set_token_hp(&w.state, &i.active, Some(1), Some(12)).unwrap();
}

fn act_conditions(w: &World, i: &Ids) {
    let stunned = TokenCondition {
        key: "stunned".into(),
        label: None,
        rounds: Some(2),
    };
    encounters::set_conditions(&w.state, &i.active, vec![stunned]).unwrap();
}

fn act_duplicate_combatant(w: &World, i: &Ids) {
    encounters::duplicate(&w.state, &i.waiting).unwrap();
}

fn act_end_encounter(w: &World, i: &Ids) {
    encounters::end(&w.state, &i.map, false).unwrap();
}

fn act_end_encounter_and_reset(w: &World, i: &Ids) {
    encounters::end(&w.state, &i.map, true).unwrap();
}

#[rstest]
#[case::map_create(act_map_create as Action)]
#[case::map_update(act_map_update as Action)]
#[case::map_grid(act_map_grid as Action)]
#[case::map_move(act_map_move as Action)]
#[case::map_trash(act_map_trash as Action)]
#[case::place_trash_with_map(act_place_trash_with_map as Action)]
#[case::token_add(act_token_add as Action)]
#[case::token_update(act_token_update as Action)]
#[case::token_move(act_token_move as Action)]
#[case::token_remove(act_token_remove as Action)]
#[case::token_remove_active(act_token_remove_active as Action)]
#[case::pin_add(act_pin_add as Action)]
#[case::pin_update(act_pin_update as Action)]
#[case::pin_move(act_pin_move as Action)]
#[case::pin_remove(act_pin_remove as Action)]
#[case::area_add(act_area_add as Action)]
#[case::area_update(act_area_update as Action)]
#[case::area_remove(act_area_remove as Action)]
#[case::initiative_add_loose(act_initiative_add_loose as Action)]
#[case::initiative_add_all(act_initiative_add_all as Action)]
#[case::initiative_remove_active(act_initiative_remove_active as Action)]
#[case::initiative_values(act_initiative_values as Action)]
#[case::next_turn(act_next_turn as Action)]
#[case::hp_change(act_hp_change as Action)]
#[case::hp_set(act_hp_set as Action)]
#[case::conditions(act_conditions as Action)]
#[case::duplicate_combatant(act_duplicate_combatant as Action)]
#[case::end_encounter(act_end_encounter as Action)]
#[case::end_encounter_and_reset(act_end_encounter_and_reset as Action)]
fn undo_restores_the_exact_state_and_redo_reapplies_it(world: World, #[case] action: Action) {
    let ids = seeded(&world);

    assert_undoable(&world, || action(&world, &ids));
}

#[rstest]
fn undoing_a_turn_that_started_a_new_round_restores_the_round(world: World) {
    let ids = seeded(&world);
    act_next_turn(&world, &ids);
    let second_turn = snapshot(&world.state);

    act_next_turn(&world, &ids);
    assert_eq!(encounters::get(&world.state, &ids.map).unwrap().round, 2);
    undo(&world.state).unwrap();

    assert_same_snapshot(&snapshot(&world.state), &second_turn, "undoing the wrap");
}

#[rstest]
fn removing_the_active_combatant_and_undoing_makes_it_the_active_one_again(world: World) {
    let ids = seeded(&world);

    map_items::delete_token(&world.state, &ids.active).unwrap();
    undo(&world.state).unwrap();

    let encounter = encounters::get(&world.state, &ids.map).unwrap();
    assert_eq!(encounter.active_token_id, Some(ids.active));
}

/// The map's mask as a window would fetch it.
fn mask_png(w: &World, map_id: &str) -> Vec<u8> {
    let data = mask_of(&w.state, map_id).unwrap();
    BASE64_STANDARD.decode(data.png_base64).unwrap()
}

fn paint_a_rect(w: &World, i: &Ids) {
    let rect = FogRect {
        rect: Rect {
            x: 0.0,
            y: 0.0,
            w: 30.0,
            h: 30.0,
        },
        mode: FogMode::Cover,
    };
    paint_rect(&w.state, &i.map, rect).unwrap();
}

fn paint_everything(w: &World, i: &Ids) {
    paint_all(&w.state, &i.map, FogMode::Cover).unwrap();
}

fn paint_a_stroke(w: &World, i: &Ids) {
    let id = begin_stroke(&w.state, &i.map, FogMode::Cover).unwrap();
    let points = vec![FogPoint { x: 20.0, y: 20.0 }, FogPoint { x: 60.0, y: 60.0 }];
    add_to_stroke(&w.state, &id, points, 5.0).unwrap();
    end_stroke(&w.state, &id).unwrap();
}

#[rstest]
#[case::rect(paint_a_rect as Action)]
#[case::cover_all(paint_everything as Action)]
#[case::stroke(paint_a_stroke as Action)]
fn undo_restores_the_fog_mask_and_redo_paints_it_again(world: World, #[case] paint: Action) {
    let ids = seeded(&world);
    let before = mask_png(&world, &ids.map);

    paint(&world, &ids);
    let painted = mask_png(&world, &ids.map);
    assert!(undo(&world.state).unwrap());
    let undone = mask_png(&world, &ids.map);
    assert!(redo(&world.state).unwrap());

    assert_ne!(painted, before);
    assert_eq!(undone, before);
    assert_eq!(mask_png(&world, &ids.map), painted);
}

#[rstest]
fn undoing_every_map_write_in_order_returns_to_the_start_and_redoing_returns_to_the_end(
    world: World,
) {
    let ids = seeded(&world);
    let start = snapshot(&world.state);
    let steps: [Action; 7] = [
        act_map_update,
        act_token_move,
        act_pin_remove,
        act_area_update,
        act_next_turn,
        act_hp_change,
        act_token_remove_active,
    ];

    for step in steps {
        step(&world, &ids);
    }
    let end = snapshot(&world.state);
    for _ in steps {
        assert!(undo(&world.state).unwrap());
    }
    assert_same_snapshot(&snapshot(&world.state), &start, "undoing everything");
    for _ in steps {
        assert!(redo(&world.state).unwrap());
    }

    assert_same_snapshot(&snapshot(&world.state), &end, "redoing everything");
}

#[rstest]
fn undoing_a_map_edit_leaves_the_camera_where_it_is(world: World) {
    let ids = seeded(&world);
    act_map_grid(&world, &ids);
    let camera = Viewport {
        x: 12.0,
        y: 34.0,
        zoom: 2.0,
    };
    maps::set_viewport(&world.state, &ids.map, camera.clone()).unwrap();

    undo(&world.state).unwrap();

    assert_eq!(
        maps::get(&world.state, &ids.map).unwrap().map.viewport,
        Some(camera)
    );
}
