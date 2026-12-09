mod common;

use common::*;
use rstest::rstest;
use std::fs;
use taleward_lib::commands::campaign::with_open;
use taleward_lib::commands::{folders, map_items, maps, trash};
use taleward_lib::domain::entity::{Attrs, Doc, EntityData, EntityType, PlaceData, PlaceKind};
use taleward_lib::domain::map::{
    AreaInput, Grid, GridShape, MapInput, MapKind, MapUpdate, PinKind, Rect, Viewport,
};
use taleward_lib::error::AppError;
use taleward_lib::undo::{redo, undo};

fn update_of(name: &str, kind: MapKind) -> MapUpdate {
    MapUpdate {
        name: name.into(),
        kind,
        is_combat: false,
        folder_id: None,
    }
}

fn map_names(w: &World) -> Vec<String> {
    maps::list(&w.state)
        .unwrap()
        .into_iter()
        .map(|m| m.name)
        .collect()
}

fn mention(id: &str) -> Doc {
    let text = |node_type: &str| Doc {
        node_type: node_type.into(),
        content: None,
        text: None,
        attrs: None,
        marks: None,
    };
    Doc {
        content: Some(vec![Doc {
            content: Some(vec![Doc {
                attrs: Some(Attrs {
                    id: Some(id.into()),
                    ..Attrs::default()
                }),
                ..text("mention")
            }]),
            ..text("paragraph")
        }]),
        ..text("doc")
    }
}

#[rstest]
fn creating_a_map_creates_its_place_with_default_grid(world: World) {
    let asset = image_asset(&world, 300, 200, 1);

    let map = maps::create(&world.state, map_input(&asset, "  Crypt ")).unwrap();

    assert_eq!(map.name, "Crypt");
    assert_eq!((map.width, map.height), (300, 200));
    assert_eq!(map.grid, Grid::default());
    let place = taleward_lib::commands::entities::get(&world.state, &map.place_id).unwrap();
    assert_eq!(place.entity_type, EntityType::Place);
    assert_eq!(
        place.data,
        EntityData::Place(PlaceData {
            place_kind: PlaceKind::Map
        })
    );
}

#[rstest]
fn creating_a_map_can_link_an_existing_place(world: World) {
    let place = make(&world, EntityType::Place, "Inn");
    let asset = image_asset(&world, 100, 100, 1);
    let input = MapInput {
        place_id: Some(place.id.clone()),
        name: None,
        ..map_input(&asset, "")
    };

    let map = maps::create(&world.state, input).unwrap();

    assert_eq!(
        (map.place_id.as_str(), map.name.as_str()),
        (place.id.as_str(), "Inn")
    );
    let linked = taleward_lib::commands::entities::get(&world.state, &place.id).unwrap();
    assert!(matches!(
        linked.data,
        EntityData::Place(PlaceData {
            place_kind: PlaceKind::Map
        })
    ));
}

#[rstest]
fn a_place_can_only_have_one_map(world: World) {
    let map = make_map(&world, "Crypt");
    let asset = image_asset(&world, 100, 100, 2);
    let input = MapInput {
        place_id: Some(map.place_id),
        ..map_input(&asset, "")
    };

    assert!(matches!(
        maps::create(&world.state, input),
        Err(AppError::InvalidInput(_))
    ));
}

#[rstest]
#[case::no_name(None, false)]
#[case::blank_name(Some("  "), false)]
#[case::named(Some("Crypt"), true)]
fn a_new_place_needs_a_name(world: World, #[case] name: Option<&str>, #[case] ok: bool) {
    let asset = image_asset(&world, 100, 100, 1);
    let input = MapInput {
        name: name.map(Into::into),
        ..map_input(&asset, "")
    };

    assert_eq!(maps::create(&world.state, input).is_ok(), ok);
}

#[rstest]
fn create_rejects_bad_references_and_combat_world_maps(world: World) {
    let asset = image_asset(&world, 100, 100, 1);
    let npc = make(&world, EntityType::Npc, "Aria");
    let npc_folder = folder(&world, "npc", "Allies", None);
    let ghost_asset = map_input("ghost", "A");
    let not_a_place = MapInput {
        place_id: Some(npc.id),
        ..map_input(&asset, "")
    };
    let wrong_folder = MapInput {
        folder_id: Some(npc_folder.id),
        ..map_input(&asset, "B")
    };
    let combat_world = MapInput {
        kind: MapKind::World,
        is_combat: true,
        ..map_input(&asset, "C")
    };

    for input in [ghost_asset, not_a_place, wrong_folder, combat_world] {
        assert!(maps::create(&world.state, input).is_err());
    }
    assert!(map_names(&world).is_empty());
}

#[rstest]
fn there_is_at_most_one_world_map(world: World) {
    let asset = image_asset(&world, 100, 100, 1);
    let world_input = |name: &str| MapInput {
        kind: MapKind::World,
        ..map_input(&asset, name)
    };
    let first = maps::create(&world.state, world_input("Realm")).unwrap();
    let other = make_map(&world, "Crypt");

    assert!(maps::create(&world.state, world_input("Realm 2")).is_err());
    assert!(maps::update(&world.state, &other.id, update_of("Crypt", MapKind::World)).is_err());
    let again = maps::update(&world.state, &first.id, update_of("Realm", MapKind::World));
    assert_eq!(again.unwrap().kind, MapKind::World);
}

#[rstest]
fn trashing_the_place_hides_the_map_until_it_is_restored(world: World) {
    let map = make_map(&world, "Crypt");
    let npc = make(&world, EntityType::Npc, "Aria");
    let token = make_token(&world, &map.id, Some(&npc.id));

    maps::trash(&world.state, &map.id).unwrap();

    assert!(map_names(&world).is_empty());
    assert!(matches!(
        maps::get(&world.state, &map.id),
        Err(AppError::NotFound(_))
    ));
    assert!(matches!(
        map_items::shift_token(&world.state, &token.id, 1.0, 1.0),
        Err(AppError::NotFound(_))
    ));
    trash::restore(&world.state, &map.place_id).unwrap();
    assert_eq!(map_names(&world), ["Crypt"]);
    assert_eq!(maps::get(&world.state, &map.id).unwrap().tokens.len(), 1);
}

#[rstest]
fn the_trashed_world_map_is_reported_until_it_is_restored(world: World) {
    let asset = image_asset(&world, 100, 100, 1);
    let input = MapInput {
        kind: MapKind::World,
        ..map_input(&asset, "Realm")
    };
    let realm = maps::create(&world.state, input).unwrap();
    let other = make_map(&world, "Crypt");
    maps::trash(&world.state, &other.id).unwrap();
    assert_eq!(maps::world_in_trash(&world.state).unwrap(), None);

    maps::trash(&world.state, &realm.id).unwrap();
    assert_eq!(
        maps::world_in_trash(&world.state).unwrap(),
        Some(realm.place_id.clone())
    );

    trash::restore(&world.state, &realm.place_id).unwrap();
    assert_eq!(maps::world_in_trash(&world.state).unwrap(), None);
}

#[rstest]
fn purging_the_place_removes_the_map(world: World) {
    let map = make_map(&world, "Crypt");
    maps::trash(&world.state, &map.id).unwrap();

    trash::purge(&world.state, &map.place_id).unwrap();

    let left = with_open(&world.state, |o| {
        Ok(o.conn
            .query_row("SELECT count(*) FROM maps", [], |r| r.get::<_, i64>(0))?)
    })
    .unwrap();
    assert_eq!(left, 0);
}

#[rstest]
fn maps_list_in_folders_and_reorder(world: World) {
    let dungeons = folder(&world, "map", "Dungeons", None);
    let a = make_map(&world, "A");
    let b = make_map(&world, "B");
    let c = make_map(&world, "C");

    maps::move_to(&world.state, &c.id, None, Some(&a.id)).unwrap();
    maps::move_to(&world.state, &b.id, Some(dungeons.id.clone()), None).unwrap();

    assert_eq!(map_names(&world), ["C", "A", "B"]);
    let listed = maps::list(&world.state).unwrap();
    let in_dungeons: Vec<_> = listed
        .iter()
        .filter(|m| m.folder_id.as_deref() == Some(dungeons.id.as_str()))
        .map(|m| m.name.as_str())
        .collect();
    assert_eq!(in_dungeons, ["B"]);
}

#[rstest]
fn move_rejects_other_scopes_and_unknown_neighbours(world: World) {
    let map = make_map(&world, "A");
    let npc_folder = folder(&world, "npc", "Allies", None);

    assert!(maps::move_to(&world.state, &map.id, Some(npc_folder.id), None).is_err());
    assert!(maps::move_to(&world.state, &map.id, None, Some("ghost")).is_err());
}

#[rstest]
fn a_folder_with_maps_cannot_be_deleted(world: World) {
    let dungeons = folder(&world, "map", "Dungeons", None);
    let map = make_map(&world, "A");
    maps::move_to(&world.state, &map.id, Some(dungeons.id.clone()), None).unwrap();

    assert_eq!(
        folders::delete(&world.state, &dungeons.id).unwrap_err(),
        AppError::FolderInUse
    );
}

#[rstest]
fn deleting_a_folder_sends_its_trashed_maps_to_the_root(world: World) {
    let dungeons = folder(&world, "map", "Dungeons", None);
    let map = make_map(&world, "A");
    maps::move_to(&world.state, &map.id, Some(dungeons.id.clone()), None).unwrap();
    maps::trash(&world.state, &map.id).unwrap();

    folders::delete(&world.state, &dungeons.id).unwrap();

    trash::restore(&world.state, &map.place_id).unwrap();
    assert_eq!(maps::list(&world.state).unwrap()[0].folder_id, None);
}

#[rstest]
fn update_renames_the_place_and_moves_the_map_to_the_end_of_a_folder(world: World) {
    let dungeons = folder(&world, "map", "Dungeons", None);
    let map = make_map(&world, "Crypt");
    let update = MapUpdate {
        name: " Tomb ".into(),
        kind: MapKind::Interactive,
        is_combat: true,
        folder_id: Some(dungeons.id.clone()),
    };

    let updated = maps::update(&world.state, &map.id, update).unwrap();

    assert_eq!(updated.name, "Tomb");
    assert!(updated.is_combat);
    assert_eq!(updated.folder_id, Some(dungeons.id));
    let place = taleward_lib::commands::entities::get(&world.state, &map.place_id).unwrap();
    assert_eq!(place.name, "Tomb");
    assert!(maps::update(&world.state, &map.id, update_of(" ", MapKind::Interactive)).is_err());
}

#[rstest]
fn grid_and_viewport_are_saved_and_validated(world: World) {
    let map = make_map(&world, "Crypt");
    let hex = Grid {
        shape: GridShape::Hex,
        size: 80.0,
        ..Grid::default()
    };
    let bad = Grid {
        size: 0.0,
        ..Grid::default()
    };
    let view = Viewport {
        x: 1.0,
        y: 2.0,
        zoom: 1.5,
    };

    maps::set_grid(&world.state, &map.id, hex.clone()).unwrap();
    maps::set_viewport(&world.state, &map.id, view.clone()).unwrap();

    assert!(maps::set_grid(&world.state, &map.id, bad).is_err());
    assert!(maps::set_viewport(
        &world.state,
        &map.id,
        Viewport {
            zoom: 0.0,
            ..view.clone()
        }
    )
    .is_err());
    let saved = maps::get(&world.state, &map.id).unwrap().map;
    assert_eq!((saved.grid, saved.viewport), (hex, Some(view)));
}

#[rstest]
fn saving_the_viewport_is_not_an_undo_step(world: World) {
    let map = make_map(&world, "Crypt");
    let hex = Grid {
        shape: GridShape::Hex,
        ..Grid::default()
    };
    maps::set_grid(&world.state, &map.id, hex).unwrap();
    maps::set_viewport(
        &world.state,
        &map.id,
        Viewport {
            x: 0.0,
            y: 0.0,
            zoom: 2.0,
        },
    )
    .unwrap();

    undo(&world.state).unwrap();

    let after = maps::get(&world.state, &map.id).unwrap().map;
    assert_eq!(after.grid, Grid::default());
}

#[rstest]
#[case::plain(None, "Goblin", &[], "Goblin")]
#[case::second(None, "Goblin", &["Goblin"], "Goblin 2")]
#[case::fills_the_gap(None, "Goblin", &["Goblin", "Goblin 2", "Goblin 4"], "Goblin 3")]
#[case::explicit(Some("Boss"), "Goblin", &["Goblin"], "Boss")]
fn token_labels_default_to_the_entity_name(
    world: World,
    #[case] label: Option<&str>,
    #[case] name: &str,
    #[case] existing: &[&str],
    #[case] expected: &str,
) {
    let map = make_map(&world, "Crypt");
    let goblin = make(&world, EntityType::Npc, name);
    for taken in existing {
        let input = taleward_lib::domain::map::TokenInput {
            label: Some((*taken).into()),
            ..token_input(Some(&goblin.id))
        };
        map_items::insert_token(&world.state, &map.id, input).unwrap();
    }
    let input = taleward_lib::domain::map::TokenInput {
        label: label.map(Into::into),
        ..token_input(Some(&goblin.id))
    };

    let token = map_items::insert_token(&world.state, &map.id, input).unwrap();

    assert_eq!(token.label.as_deref(), Some(expected));
}

#[rstest]
fn a_token_without_entity_or_label_stays_unnamed(world: World) {
    let map = make_map(&world, "Crypt");

    assert_eq!(make_token(&world, &map.id, None).label, None);
}

#[rstest]
fn token_inputs_are_validated(world: World) {
    let map = make_map(&world, "Crypt");
    let big = taleward_lib::domain::map::TokenInput {
        size: 5,
        ..token_input(None)
    };
    let ghost = token_input(Some("ghost"));

    assert!(map_items::insert_token(&world.state, &map.id, big).is_err());
    assert!(map_items::insert_token(&world.state, &map.id, ghost).is_err());
    assert!(map_items::insert_token(&world.state, "ghost", token_input(None)).is_err());
    assert!(map_items::shift_token(&world.state, "ghost", 1.0, 1.0).is_err());
    let token = make_token(&world, &map.id, None);
    assert!(map_items::shift_token(&world.state, &token.id, f64::NAN, 1.0).is_err());
}

#[rstest]
fn tokens_move_update_and_leave(world: World) {
    let map = make_map(&world, "Crypt");
    let token = make_token(&world, &map.id, None);

    let moved = map_items::shift_token(&world.state, &token.id, 70.0, 80.0).unwrap();
    let hidden = taleward_lib::domain::map::TokenInput {
        hidden: true,
        size: 2,
        ..token_input(None)
    };
    let updated = map_items::replace_token(&world.state, &token.id, hidden).unwrap();
    let removed = map_items::delete_token(&world.state, &token.id).unwrap();

    assert_eq!((moved.x, moved.y), (70.0, 80.0));
    assert!(updated.hidden && updated.size == 2 && updated.map_id == map.id);
    assert_eq!(removed.id, token.id);
    assert!(maps::get(&world.state, &map.id).unwrap().tokens.is_empty());
}

#[rstest]
fn map_detail_includes_the_entities_that_tokens_and_pins_point_to(world: World) {
    let map = make_map(&world, "Crypt");
    let goblin = make(&world, EntityType::Npc, "Goblin");
    let spell = make(&world, EntityType::Spell, "Fireball");
    make_token(&world, &map.id, Some(&goblin.id));
    make_token(&world, &map.id, Some(&goblin.id));
    let pin = taleward_lib::domain::map::PinInput {
        target_entity_id: Some(spell.id.clone()),
        ..pin_input(PinKind::Pin)
    };
    map_items::insert_pin(&world.state, &map.id, pin).unwrap();

    let detail = maps::get(&world.state, &map.id).unwrap();

    let mut names: Vec<_> = detail.entities.iter().map(|e| e.name.as_str()).collect();
    names.sort();
    assert_eq!(names, ["Fireball", "Goblin"]);
    assert_eq!((detail.tiles.cols, detail.tiles.rows), (1, 1));
}

#[rstest]
fn a_link_starts_without_a_target_and_targets_only_another_live_map(world: World) {
    let from = make_map(&world, "Crypt");
    let to = make_map(&world, "Hall");
    let link_to = |id: &str| taleward_lib::domain::map::PinInput {
        target_map_id: Some(id.into()),
        icon: Some("door-open".into()),
        ..pin_input(PinKind::Link)
    };

    let link = map_items::insert_pin(&world.state, &from.id, link_to(&to.id)).unwrap();

    assert_eq!(
        (link.kind, link.icon.as_deref()),
        (PinKind::Link, Some("door-open"))
    );
    assert!(map_items::insert_pin(&world.state, &from.id, pin_input(PinKind::Link)).is_ok());
    assert!(map_items::insert_pin(&world.state, &from.id, link_to(&from.id)).is_err());
    assert!(map_items::insert_pin(&world.state, &from.id, link_to("ghost")).is_err());
    maps::trash(&world.state, &to.id).unwrap();
    assert!(map_items::insert_pin(&world.state, &from.id, link_to(&to.id)).is_err());
}

#[rstest]
fn pins_can_target_an_entity_a_map_or_nothing(world: World) {
    let map = make_map(&world, "Crypt");
    let npc = make(&world, EntityType::Npc, "Aria");
    let with = |entity: Option<&str>, target_map: Option<&str>| {
        map_items::insert_pin(
            &world.state,
            &map.id,
            taleward_lib::domain::map::PinInput {
                target_entity_id: entity.map(Into::into),
                target_map_id: target_map.map(Into::into),
                body: Some(mention(&npc.id)),
                ..pin_input(PinKind::Pin)
            },
        )
    };

    assert!(with(None, None).is_ok());
    assert!(with(Some(&npc.id), None).is_ok());
    assert!(with(None, Some(&map.id)).is_ok());
    assert!(with(Some("ghost"), None).is_err());
    assert!(with(Some(&npc.id), Some(&map.id)).is_err());
}

#[rstest]
fn pins_move_update_and_leave(world: World) {
    let map = make_map(&world, "Crypt");
    let pin = map_items::insert_pin(&world.state, &map.id, pin_input(PinKind::Pin)).unwrap();

    let moved = map_items::shift_pin(&world.state, &pin.id, 9.0, 8.0).unwrap();
    let label = taleward_lib::domain::map::PinInput {
        label: Some(" Trap ".into()),
        hidden: true,
        ..pin_input(PinKind::Pin)
    };
    let updated = map_items::replace_pin(&world.state, &pin.id, label).unwrap();
    let removed = map_items::delete_pin(&world.state, &pin.id).unwrap();

    assert_eq!((moved.x, moved.y), (9.0, 8.0));
    assert_eq!(updated.label.as_deref(), Some("Trap"));
    assert!(updated.hidden);
    assert_eq!(removed.map_id, map.id);
    assert!(map_items::shift_pin(&world.state, &pin.id, 1.0, 1.0).is_err());
    assert!(map_items::shift_pin(&world.state, &pin.id, f64::NAN, 1.0).is_err());
}

#[rstest]
fn areas_are_added_updated_and_removed(world: World) {
    let map = make_map(&world, "Crypt");
    let rect = |w: f64| Rect {
        x: 1.0,
        y: 2.0,
        w,
        h: 4.0,
    };
    let input = |w: f64, body: &str| AreaInput {
        rect: rect(w),
        body: Some(body.into()),
    };

    let area = map_items::insert_area(&world.state, &map.id, input(3.0, "Cold room")).unwrap();
    let updated = map_items::replace_area(&world.state, &area.id, input(5.0, " ")).unwrap();
    let removed = map_items::delete_area(&world.state, &area.id).unwrap();

    assert_eq!(area.body.as_deref(), Some("Cold room"));
    assert_eq!((updated.rect, updated.body), (rect(5.0), None));
    assert_eq!(removed.id, area.id);
    assert!(map_items::insert_area(&world.state, &map.id, input(0.0, "x")).is_err());
    assert!(map_items::replace_area(&world.state, &area.id, input(1.0, "x")).is_err());
}

#[rstest]
fn the_panel_lists_live_quests_and_notes_linking_to_the_place(world: World) {
    let map = make_map(&world, "Crypt");
    let linking = |entity_type: EntityType, name: &str| {
        let mut input = input(entity_type, name);
        input.body = Some(mention(&map.place_id));
        taleward_lib::commands::entities::create(&world.state, input).unwrap()
    };
    linking(EntityType::Quest, "Find the relic");
    linking(EntityType::Note, "Crypt notes");
    linking(EntityType::Npc, "Warden");
    let trashed = linking(EntityType::Quest, "Old quest");
    trash::trash(&world.state, &trashed.id).unwrap();
    make(&world, EntityType::Quest, "Unrelated");

    let panel = maps::panel(&world.state, &map.id).unwrap();

    assert_eq!(panel.place.name, "Crypt");
    assert_eq!(names(&panel.quests), ["Find the relic"]);
    assert_eq!(names(&panel.notes), ["Crypt notes"]);
}

#[rstest]
fn a_place_knows_its_live_map(world: World) {
    let map = make_map(&world, "Crypt");
    let bare = make(&world, EntityType::Place, "Bare");

    assert_eq!(
        maps::of_place(&world.state, &map.place_id).unwrap(),
        Some(map.id.clone())
    );
    assert_eq!(maps::of_place(&world.state, &bare.id).unwrap(), None);
    assert_eq!(maps::of_place(&world.state, "nope").unwrap(), None);
    trash::trash(&world.state, &map.place_id).unwrap();
    assert_eq!(maps::of_place(&world.state, &map.place_id).unwrap(), None);
}

#[rstest]
fn the_panel_returns_the_place_body(world: World) {
    let map = make_map(&world, "Crypt");
    let npc = make(&world, EntityType::Npc, "Aria");
    let mut place = input(EntityType::Place, "Crypt");
    place.body = Some(mention(&npc.id));
    place.data = EntityData::Place(PlaceData {
        place_kind: PlaceKind::Map,
    });
    taleward_lib::commands::entities::update(&world.state, &map.place_id, place).unwrap();

    let panel = maps::panel(&world.state, &map.id).unwrap();

    assert!(panel.body.is_some());
}

fn token_count(w: &World, map_id: &str) -> usize {
    maps::get(&w.state, map_id).unwrap().tokens.len()
}

#[rstest]
fn undo_and_redo_cover_tokens(world: World) {
    let map = make_map(&world, "Crypt");
    let token = make_token(&world, &map.id, None);
    map_items::shift_token(&world.state, &token.id, 50.0, 60.0).unwrap();
    map_items::delete_token(&world.state, &token.id).unwrap();

    undo(&world.state).unwrap();
    assert_eq!(token_count(&world, &map.id), 1);
    undo(&world.state).unwrap();
    assert_eq!(maps::get(&world.state, &map.id).unwrap().tokens[0].x, 10.0);
    undo(&world.state).unwrap();
    assert_eq!(token_count(&world, &map.id), 0);
    redo(&world.state).unwrap();
    redo(&world.state).unwrap();
    assert_eq!(maps::get(&world.state, &map.id).unwrap().tokens[0].x, 50.0);
}

#[rstest]
fn undo_and_redo_cover_pins_grid_and_map_creation(world: World) {
    let map = make_map(&world, "Crypt");
    map_items::insert_pin(&world.state, &map.id, pin_input(PinKind::Pin)).unwrap();
    let hex = Grid {
        shape: GridShape::Hex,
        ..Grid::default()
    };
    maps::set_grid(&world.state, &map.id, hex.clone()).unwrap();

    undo(&world.state).unwrap();
    assert_eq!(
        maps::get(&world.state, &map.id).unwrap().map.grid,
        Grid::default()
    );
    undo(&world.state).unwrap();
    assert!(maps::get(&world.state, &map.id).unwrap().pins.is_empty());
    undo(&world.state).unwrap();
    assert!(maps::list(&world.state).unwrap().is_empty());
    assert!(matches!(
        taleward_lib::commands::entities::get(&world.state, &map.place_id),
        Err(AppError::NotFound(_))
    ));
    redo(&world.state).unwrap();
    redo(&world.state).unwrap();
    redo(&world.state).unwrap();
    let back = maps::get(&world.state, &map.id).unwrap();
    assert_eq!((back.map.grid, back.pins.len()), (hex, 1));
}

#[rstest]
fn undo_restores_a_trashed_map(world: World) {
    let map = make_map(&world, "Crypt");
    maps::trash(&world.state, &map.id).unwrap();

    undo(&world.state).unwrap();

    assert_eq!(map_names(&world), ["Crypt"]);
}

#[rstest]
#[case::small(100, 100, 1, 1)]
#[case::exact(2048, 2048, 1, 1)]
#[case::large(5000, 3000, 3, 2)]
fn tiles_cover_the_image_with_edge_tiles_cut_short(
    world: World,
    #[case] width: u32,
    #[case] height: u32,
    #[case] cols: u32,
    #[case] rows: u32,
) {
    let asset = image_asset(&world, width, height, 1);

    let map = maps::create(&world.state, map_input(&asset, "Big")).unwrap();

    let tiles = maps::get(&world.state, &map.id).unwrap().tiles;
    assert_eq!((tiles.size, tiles.cols, tiles.rows), (2048, cols, rows));
    let last = format!("{}/{}_{}.webp", tiles.dir, cols - 1, rows - 1);
    let (w, h) = image::image_dimensions(&last).unwrap();
    assert_eq!(
        (w, h),
        (width - (cols - 1) * 2048, height - (rows - 1) * 2048)
    );
    assert_eq!(
        fs::read_dir(&tiles.dir).unwrap().count() as u32,
        cols * rows
    );
}

#[rstest]
fn tiles_of_the_same_asset_are_reused(world: World) {
    let asset = image_asset(&world, 100, 100, 1);
    let first = maps::create(&world.state, map_input(&asset, "A")).unwrap();
    let tiles = maps::get(&world.state, &first.id).unwrap().tiles;
    let tile = format!("{}/0_0.webp", tiles.dir);
    let stamp = || fs::metadata(&tile).unwrap().modified().unwrap();
    let before = stamp();

    let second = maps::create(&world.state, map_input(&asset, "B")).unwrap();

    assert_eq!(stamp(), before);
    assert_eq!(maps::get(&world.state, &second.id).unwrap().tiles, tiles);
}

#[rstest]
fn a_failed_tiling_creates_no_map(world: World) {
    let asset = image_asset(&world, 100, 100, 1);
    let file = with_open(&world.state, |o| {
        Ok(o.root.join(format!(
            "assets/{}",
            fs::read_dir(o.root.join("assets"))
                .unwrap()
                .filter_map(|e| e.ok())
                .find(|e| e.path().extension().is_some_and(|x| x == "png"))
                .unwrap()
                .file_name()
                .to_string_lossy()
        )))
    })
    .unwrap();
    fs::write(file, b"not an image").unwrap();

    let result = maps::create(&world.state, map_input(&asset, "Broken"));

    assert!(matches!(result, Err(AppError::InvalidInput(_))));
    assert!(map_names(&world).is_empty());
    assert!(
        taleward_lib::commands::entities::list(&world.state, EntityType::Place, None, false)
            .unwrap()
            .is_empty()
    );
}

#[rstest]
fn assets_without_dimensions_are_rejected(world: World) {
    let asset = image_asset(&world, 100, 100, 1);
    with_open(&world.state, |o| {
        o.conn.execute("UPDATE assets SET width = NULL", [])?;
        Ok(())
    })
    .unwrap();

    assert!(maps::create(&world.state, map_input(&asset, "A")).is_err());
}
