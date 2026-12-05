mod common;

use base64::prelude::{Engine, BASE64_STANDARD};
use common::*;
use rstest::rstest;
use std::time::Instant;
use taleward_lib::commands::campaign::{close, open, with_open};
use taleward_lib::commands::fog::{
    add_to_stroke, begin_stroke, end_stroke, flush_all, flush_due, mask_of, paint_all, paint_rect,
    take_restored,
};
use taleward_lib::commands::maps;
use taleward_lib::commands::player::{changes_for, show_map};
use taleward_lib::domain::fog::{FogMask, FogMode, FogOp, FogPoint, FogRect, FogStroke};
use taleward_lib::domain::map::{MapChange, Rect};
use taleward_lib::domain::player::PlayerChange;
use taleward_lib::error::AppError;
use taleward_lib::undo::{redo, undo};

fn pt(x: f64, y: f64) -> FogPoint {
    FogPoint { x, y }
}

fn rect(x: f64, y: f64, w: f64, h: f64, mode: FogMode) -> FogRect {
    FogRect {
        rect: Rect { x, y, w, h },
        mode,
    }
}

/// The map's current mask as a window would fetch it (maps are 100x100 unless said otherwise).
fn mask(w: &World, map_id: &str) -> FogMask {
    let data = mask_of(&w.state, map_id).unwrap();
    let png = BASE64_STANDARD.decode(data.png_base64).unwrap();
    FogMask::from_png(&png, 100, 100).unwrap()
}

/// One whole stroke through begin, add and end.
fn draw(w: &World, map_id: &str, points: Vec<FogPoint>, mode: FogMode) {
    let id = begin_stroke(&w.state, map_id, mode).unwrap();
    add_to_stroke(&w.state, &id, points, 5.0).unwrap();
    end_stroke(&w.state, &id).unwrap();
}

fn reopen(w: &World) {
    close(&w.state).unwrap();
    open(&w.state, &w.campaign_dir()).unwrap();
}

#[rstest]
fn a_new_map_is_fully_revealed(world: World) {
    let map = make_map(&world, "Crypt");

    assert!(!mask(&world, &map.id).covered_at(50.0, 50.0));
}

#[rstest]
fn a_stroke_covers_where_it_was_drawn_and_announces_what_it_painted(world: World) {
    let map = make_map(&world, "Crypt");
    let id = begin_stroke(&world.state, &map.id, FogMode::Cover).unwrap();

    let change =
        add_to_stroke(&world.state, &id, vec![pt(20.0, 50.0), pt(40.0, 50.0)], 5.0).unwrap();

    assert_eq!(change.map_id, map.id);
    assert_eq!(
        change.op,
        FogOp::Stroke(FogStroke {
            points: vec![pt(20.0, 50.0), pt(40.0, 50.0)],
            radius: 5.0,
            mode: FogMode::Cover,
        })
    );
    assert!(mask(&world, &map.id).covered_at(30.0, 50.0));
}

#[rstest]
fn the_next_batch_of_a_stroke_continues_from_the_last_point(world: World) {
    let map = make_map(&world, "Crypt");
    let id = begin_stroke(&world.state, &map.id, FogMode::Cover).unwrap();
    add_to_stroke(&world.state, &id, vec![pt(10.0, 50.0), pt(20.0, 50.0)], 3.0).unwrap();

    let change = add_to_stroke(&world.state, &id, vec![pt(60.0, 50.0)], 3.0).unwrap();

    let FogOp::Stroke(stroke) = change.op else {
        panic!("expected a stroke");
    };
    assert_eq!(stroke.points, vec![pt(20.0, 50.0), pt(60.0, 50.0)]);
    assert!(mask(&world, &map.id).covered_at(40.0, 50.0));
}

#[rstest]
fn strokes_reject_bad_input_and_unknown_ids(world: World) {
    let map = make_map(&world, "Crypt");
    let id = begin_stroke(&world.state, &map.id, FogMode::Cover).unwrap();

    let bad = add_to_stroke(&world.state, &id, vec![], 5.0);
    let unknown = add_to_stroke(&world.state, "nope", vec![pt(1.0, 1.0)], 5.0);
    let ended = end_stroke(&world.state, "nope");

    assert!(matches!(bad, Err(AppError::InvalidInput(_))));
    assert!(matches!(unknown, Err(AppError::NotFound(_))));
    assert!(matches!(ended, Err(AppError::NotFound(_))));
}

#[rstest]
fn fog_needs_a_live_map(world: World) {
    let map = make_map(&world, "Crypt");
    maps::trash(&world.state, &map.id).unwrap();

    assert!(matches!(
        begin_stroke(&world.state, &map.id, FogMode::Cover),
        Err(AppError::NotFound(_))
    ));
    assert!(matches!(
        paint_all(&world.state, "nope", FogMode::Cover),
        Err(AppError::NotFound(_))
    ));
}

#[rstest]
fn a_whole_stroke_is_one_undo_step(world: World) {
    let map = make_map(&world, "Crypt");
    let id = begin_stroke(&world.state, &map.id, FogMode::Cover).unwrap();
    add_to_stroke(&world.state, &id, vec![pt(20.0, 20.0)], 5.0).unwrap();
    add_to_stroke(&world.state, &id, vec![pt(80.0, 80.0)], 5.0).unwrap();
    end_stroke(&world.state, &id).unwrap();

    assert!(undo(&world.state).unwrap());

    let after = mask(&world, &map.id);
    assert!(!after.covered_at(20.0, 20.0) && !after.covered_at(80.0, 80.0));
    assert_eq!(take_restored(&world.state).unwrap(), vec![map.id.clone()]);
    assert_eq!(maps::list(&world.state).unwrap().len(), 1);
}

#[rstest]
#[case::rectangle(false)]
#[case::reveal_all(true)]
fn each_whole_operation_is_one_undo_step_that_redo_brings_back(world: World, #[case] all: bool) {
    let map = make_map(&world, "Crypt");
    paint_all(&world.state, &map.id, FogMode::Cover).unwrap();
    let before = mask(&world, &map.id);
    if all {
        paint_all(&world.state, &map.id, FogMode::Reveal).unwrap();
    } else {
        paint_rect(
            &world.state,
            &map.id,
            rect(0.0, 0.0, 30.0, 30.0, FogMode::Reveal),
        )
        .unwrap();
    }
    let applied = mask(&world, &map.id);

    undo(&world.state).unwrap();
    let undone = mask(&world, &map.id);
    redo(&world.state).unwrap();
    let redone = mask(&world, &map.id);

    assert_ne!(applied, before);
    assert_eq!(undone, before);
    assert_eq!(redone, applied);
}

#[rstest]
fn covering_an_already_covered_map_records_no_undo_step(world: World) {
    let map = make_map(&world, "Crypt");
    paint_all(&world.state, &map.id, FogMode::Cover).unwrap();
    paint_all(&world.state, &map.id, FogMode::Cover).unwrap();

    undo(&world.state).unwrap();

    assert_eq!(mask(&world, &map.id), FogMask::revealed(100, 100));
}

#[rstest]
fn a_stroke_that_changes_nothing_records_no_undo_step(world: World) {
    let map = make_map(&world, "Crypt");

    draw(&world, &map.id, vec![pt(-500.0, -500.0)], FogMode::Cover);
    undo(&world.state).unwrap();

    assert!(maps::list(&world.state).unwrap().is_empty());
}

#[rstest]
fn a_new_write_drops_the_redo_history_of_fog(world: World) {
    let map = make_map(&world, "Crypt");
    paint_all(&world.state, &map.id, FogMode::Cover).unwrap();
    undo(&world.state).unwrap();

    paint_rect(
        &world.state,
        &map.id,
        rect(0.0, 0.0, 10.0, 10.0, FogMode::Cover),
    )
    .unwrap();

    assert!(!redo(&world.state).unwrap());
}

#[rstest]
fn closing_and_reopening_restores_the_fog(world: World) {
    let map = make_map(&world, "Crypt");
    draw(
        &world,
        &map.id,
        vec![pt(20.0, 20.0), pt(60.0, 60.0)],
        FogMode::Cover,
    );
    let before = mask(&world, &map.id);

    reopen(&world);

    assert_eq!(mask(&world, &map.id), before);
    assert!(before.covered_at(40.0, 40.0));
}

#[rstest]
fn saving_writes_one_hidden_png_asset_per_map(world: World) {
    let map = make_map(&world, "Crypt");
    paint_all(&world.state, &map.id, FogMode::Cover).unwrap();

    flush_all(&world.state).unwrap();

    let file = world
        .dir
        .path()
        .join(format!("Saga/assets/fog/{}.png", map.id));
    assert!(file.is_file());
    let (in_collection, fog_assets) = with_open(&world.state, |o| {
        let hidden: i64 = o.conn.query_row(
            "SELECT count(*) FROM maps m JOIN assets a ON a.id = m.fog_asset_id WHERE a.in_collection = 0",
            [],
            |r| r.get(0),
        )?;
        Ok((taleward_lib::db::assets::list(&o.conn, false)?.len(), hidden))
    })
    .unwrap();
    assert_eq!((in_collection, fog_assets), (1, 1));
}

#[rstest]
fn saving_again_updates_the_same_asset_and_equal_masks_of_two_maps_coexist(world: World) {
    let first = make_map(&world, "Crypt");
    let second = make_map(&world, "Lair");
    for map in [&first, &second] {
        paint_all(&world.state, &map.id, FogMode::Cover).unwrap();
    }
    flush_all(&world.state).unwrap();
    paint_rect(
        &world.state,
        &first.id,
        rect(0.0, 0.0, 10.0, 10.0, FogMode::Reveal),
    )
    .unwrap();
    flush_all(&world.state).unwrap();

    reopen(&world);

    assert!(!mask(&world, &first.id).covered_at(5.0, 5.0));
    assert!(mask(&world, &second.id).covered_at(5.0, 5.0));
    let rows: i64 = with_open(&world.state, |o| {
        Ok(o.conn.query_row(
            "SELECT count(*) FROM assets WHERE in_collection = 0",
            [],
            |r| r.get(0),
        )?)
    })
    .unwrap();
    assert_eq!(rows, 2);
}

fn fog_file(w: &World, map_id: &str) -> std::path::PathBuf {
    w.dir.path().join(format!("Saga/assets/fog/{map_id}.png"))
}

#[rstest]
#[case::rectangle("rect")]
#[case::fill("fill")]
#[case::stroke("stroke")]
fn a_finished_operation_is_saved_at_once(world: World, #[case] op: &str) {
    let map = make_map(&world, "Crypt");

    match op {
        "rect" => {
            paint_rect(
                &world.state,
                &map.id,
                rect(0.0, 0.0, 10.0, 10.0, FogMode::Cover),
            )
            .unwrap();
        }
        "fill" => {
            paint_all(&world.state, &map.id, FogMode::Cover).unwrap();
        }
        _ => draw(&world, &map.id, vec![pt(20.0, 20.0)], FogMode::Cover),
    }

    assert!(fog_file(&world, &map.id).is_file());
}

#[rstest]
fn the_background_save_waits_for_a_stroke_in_progress_to_be_quiet(world: World) {
    let map = make_map(&world, "Crypt");
    let id = begin_stroke(&world.state, &map.id, FogMode::Cover).unwrap();
    add_to_stroke(&world.state, &id, vec![pt(20.0, 20.0)], 5.0).unwrap();

    flush_due(&world.state).unwrap();

    assert!(!fog_file(&world, &map.id).exists());
}

#[rstest]
fn a_missing_or_wrong_sized_file_falls_back_to_a_revealed_map(world: World) {
    let map = make_map(&world, "Crypt");
    paint_all(&world.state, &map.id, FogMode::Cover).unwrap();
    close(&world.state).unwrap();
    let file = world
        .dir
        .path()
        .join(format!("Saga/assets/fog/{}.png", map.id));
    std::fs::write(&file, FogMask::revealed(10, 10).to_png().unwrap()).unwrap();

    open(&world.state, &world.campaign_dir()).unwrap();

    assert_eq!(mask(&world, &map.id), FogMask::revealed(100, 100));
}

#[rstest]
fn a_map_removed_by_undo_does_not_break_saving(world: World) {
    let map = make_map(&world, "Crypt");
    paint_all(&world.state, &map.id, FogMode::Cover).unwrap();
    undo(&world.state).unwrap();
    undo(&world.state).unwrap();

    flush_all(&world.state).unwrap();

    assert!(maps::list(&world.state).unwrap().is_empty());
}

#[rstest]
fn a_stroke_reaches_the_player_within_20_ms_on_a_2048_mask(world: World) {
    let asset = image_asset(&world, 2048, 2048, 7);
    let map = taleward_lib::commands::maps::create(&world.state, map_input(&asset, "Big")).unwrap();
    show_map(&world.state, &map.id).unwrap();
    let id = begin_stroke(&world.state, &map.id, FogMode::Cover).unwrap();
    let points = vec![pt(1000.0, 1000.0), pt(1040.0, 1010.0)];

    let started = Instant::now();
    let change = add_to_stroke(&world.state, &id, points, 30.0).unwrap();
    let delta = with_open(&world.state, |o| {
        changes_for(o, &MapChange::FogChanged(change))
    })
    .unwrap();
    let elapsed = started.elapsed();

    assert!(matches!(delta.as_slice(), [PlayerChange::FogChanged(_)]));
    assert!(elapsed.as_millis() < 20, "took {elapsed:?}");
}
