mod common;

use common::*;
use rstest::rstest;
use taleward_lib::commands::campaign::{close, open};
use taleward_lib::commands::entities::{create, duplicate, favorite, move_to, update};
use taleward_lib::commands::{events, folders, time, trash};
use taleward_lib::domain::calendar::{Calendar, GameTime};
use taleward_lib::domain::campaign::{Weather, WeatherKind};
use taleward_lib::domain::entity::{EntityData, EntityType, LinkKind, NpcData};
use taleward_lib::error::AppError;
use taleward_lib::undo::{redo, undo};

/// Ids of the fixture entities and folders every case starts from.
struct Ids {
    npc: String,
    other_npc: String,
    spell: String,
    item: String,
    trashed: String,
    folder: String,
    other_folder: String,
    deleted_folder: String,
    tight_a: String,
    event: String,
}

/// A campaign with linked NPCs, folders, a trashed entity and a tightly packed folder.
fn seeded(w: &World) -> Ids {
    let folder_ = folder(w, "npc", "Allies", None);
    let other_folder = folder(w, "npc", "Foes", None);
    let deleted_folder = folder(w, "npc", "Doomed", None);
    let spell = make(w, EntityType::Spell, "Fireball");
    let item = make(w, EntityType::Item, "Rope");
    let mut linked = input(EntityType::Npc, "Aria");
    linked.links = vec![
        link(&spell.id, LinkKind::HasSpell, 1.0),
        link(&item.id, LinkKind::HasItem, 1.0),
    ];
    let npc = create(&w.state, in_folder(linked, &folder_.id)).unwrap();
    let other_npc = make(w, EntityType::Npc, "Borin");
    let trashed = make_in(w, EntityType::Npc, "Ghost", &deleted_folder.id);
    trash::trash(&w.state, &trashed.id).unwrap();
    let tight_a = make_in(w, EntityType::Npc, "P", &other_folder.id);
    let tight_b = make_in(w, EntityType::Npc, "Q", &other_folder.id);
    let event = events::create(&w.state, event_input("Feast")).unwrap();
    let year_end = GameTime {
        month: 12,
        day: 31,
        ..GameTime::start()
    };
    time::set_time(&w.state, year_end).unwrap();
    taleward_lib::commands::campaign::with_open(&w.state, |open| {
        open.conn.execute(
            "UPDATE entities SET sort = 1000 WHERE id = ?1",
            [&tight_a.id],
        )?;
        open.conn.execute(
            "UPDATE entities SET sort = 1000.000000001 WHERE id = ?1",
            [&tight_b.id],
        )?;
        Ok(())
    })
    .unwrap();
    Ids {
        npc: npc.id,
        other_npc: other_npc.id,
        spell: spell.id,
        item: item.id,
        trashed: trashed.id,
        folder: folder_.id,
        other_folder: other_folder.id,
        deleted_folder: deleted_folder.id,
        tight_a: tight_a.id,
        event: event.id,
    }
}

type Action = fn(&World, &Ids);

fn act_create(w: &World, ids: &Ids) {
    let mut npc = input(EntityType::Npc, "New");
    npc.links = vec![link(&ids.item.clone(), LinkKind::HasItem, 1.0)];
    create(&w.state, npc).unwrap();
}

fn act_update(w: &World, ids: &Ids) {
    let mut changed = input(EntityType::Npc, "Renamed");
    changed.data = EntityData::Npc(NpcData {
        notes_gear: "sword".into(),
        ..Default::default()
    });
    changed.links = vec![link(&ids.spell, LinkKind::HasSpell, 5.0)];
    update(&w.state, &ids.npc, in_folder(changed, &ids.other_folder)).unwrap();
}

fn act_duplicate(w: &World, ids: &Ids) {
    duplicate(&w.state, &ids.npc).unwrap();
}

fn act_favorite(w: &World, ids: &Ids) {
    favorite(&w.state, &ids.npc, true).unwrap();
}

fn act_move(w: &World, ids: &Ids) {
    move_to(&w.state, &ids.npc, None, Some(&ids.other_npc), None).unwrap();
}

fn act_move_with_renumbering(w: &World, ids: &Ids) {
    move_to(
        &w.state,
        &ids.npc,
        Some(ids.other_folder.clone()),
        Some(&ids.tight_a),
        None,
    )
    .unwrap();
}

fn act_trash(w: &World, ids: &Ids) {
    trash::trash(&w.state, &ids.npc).unwrap();
}

fn act_restore(w: &World, ids: &Ids) {
    trash::restore(&w.state, &ids.trashed).unwrap();
}

fn act_folder_create(w: &World, ids: &Ids) {
    folders::create(&w.state, "npc", "Fresh", Some(ids.folder.clone())).unwrap();
}

fn act_folder_rename(w: &World, ids: &Ids) {
    folders::rename(&w.state, &ids.folder, "Renamed").unwrap();
}

fn act_folder_move(w: &World, ids: &Ids) {
    folders::move_to(
        &w.state,
        &ids.other_folder,
        Some(ids.folder.clone()),
        None,
        None,
    )
    .unwrap();
}

fn act_folder_delete(w: &World, ids: &Ids) {
    folders::delete(&w.state, &ids.deleted_folder).unwrap();
}

fn act_advance(w: &World, _: &Ids) {
    time::advance(&w.state, 1440).unwrap();
}

fn act_weather(w: &World, _: &Ids) {
    let weather = Weather {
        kind: WeatherKind::Storm,
        note: Some("Thunder".into()),
    };
    time::set_weather_to(&w.state, Some(weather)).unwrap();
}

fn act_calendar_with_clamp(w: &World, _: &Ids) {
    let mut calendar = Calendar::gregorian();
    calendar.months.truncate(1);
    time::set_calendar_to(&w.state, calendar).unwrap();
}

fn act_event_create(w: &World, _: &Ids) {
    events::create(&w.state, event_input("Siege")).unwrap();
}

fn act_event_update(w: &World, ids: &Ids) {
    events::update(&w.state, &ids.event, event_input("Renamed")).unwrap();
}

fn act_event_delete(w: &World, ids: &Ids) {
    events::delete(&w.state, &ids.event).unwrap();
}

#[rstest]
#[case::create(act_create as Action)]
#[case::update(act_update as Action)]
#[case::duplicate(act_duplicate as Action)]
#[case::favorite(act_favorite as Action)]
#[case::move_entity(act_move as Action)]
#[case::move_with_renumbering(act_move_with_renumbering as Action)]
#[case::trash(act_trash as Action)]
#[case::restore(act_restore as Action)]
#[case::folder_create(act_folder_create as Action)]
#[case::folder_rename(act_folder_rename as Action)]
#[case::folder_move(act_folder_move as Action)]
#[case::folder_delete(act_folder_delete as Action)]
#[case::advance_time(act_advance as Action)]
#[case::weather(act_weather as Action)]
#[case::calendar_with_clamp(act_calendar_with_clamp as Action)]
#[case::event_create(act_event_create as Action)]
#[case::event_update(act_event_update as Action)]
#[case::event_delete(act_event_delete as Action)]
fn undo_restores_the_exact_state_and_redo_reapplies_it(world: World, #[case] action: Action) {
    let ids = seeded(&world);
    let initial = snapshot(&world.state);

    action(&world, &ids);
    let changed = snapshot(&world.state);
    assert_ne!(changed, initial);

    assert!(undo(&world.state).unwrap());
    assert_eq!(snapshot(&world.state), initial);

    assert!(redo(&world.state).unwrap());
    assert_eq!(snapshot(&world.state), changed);
}

#[rstest]
fn undo_and_redo_with_nothing_to_do_return_false(world: World) {
    assert!(!undo(&world.state).unwrap());
    assert!(!redo(&world.state).unwrap());
}

#[rstest]
fn a_new_write_clears_the_redo_history(world: World) {
    make(&world, EntityType::Npc, "A");
    undo(&world.state).unwrap();

    make(&world, EntityType::Npc, "B");

    assert!(!redo(&world.state).unwrap());
    assert_eq!(names(&npcs(&world, None)), ["B"]);
}

#[rstest]
fn the_stack_keeps_the_last_hundred_steps(world: World) {
    for i in 0..105 {
        make(&world, EntityType::Note, &format!("n{i}"));
    }

    let mut undone = 0;
    while undo(&world.state).unwrap() {
        undone += 1;
    }

    assert_eq!(undone, 100);
    assert_eq!(
        taleward_lib::commands::entities::list(&world.state, EntityType::Note, None, false)
            .unwrap()
            .len(),
        5
    );
}

#[rstest]
fn closing_or_reopening_the_campaign_clears_the_history(world: World) {
    make(&world, EntityType::Npc, "A");

    close(&world.state).unwrap();
    assert_eq!(undo(&world.state).unwrap_err(), AppError::NoCampaignOpen);
    open(&world.state, &world.campaign_dir()).unwrap();

    assert!(!undo(&world.state).unwrap());
    assert_eq!(npcs(&world, None).len(), 1);
}

#[rstest]
fn purging_drops_the_history_it_would_invalidate(world: World) {
    let a = make(&world, EntityType::Npc, "A");
    trash::trash(&world.state, &a.id).unwrap();

    trash::purge(&world.state, &a.id).unwrap();

    assert!(!undo(&world.state).unwrap());
}

#[rstest]
fn a_failing_undo_keeps_the_step_on_the_stack(world: World) {
    let spell = make(&world, EntityType::Spell, "Fireball");
    let mut npc = input(EntityType::Npc, "Aria");
    npc.links = vec![link(&spell.id, LinkKind::HasSpell, 1.0)];
    create(&world.state, npc).unwrap();
    // Remove the spell behind the stack's back so re-applying the NPC's links must fail.
    taleward_lib::commands::campaign::with_open(&world.state, |open| {
        open.conn
            .execute("DELETE FROM entities WHERE id = ?1", [&spell.id])?;
        Ok(())
    })
    .unwrap();

    assert!(undo(&world.state).unwrap());
    assert!(redo(&world.state).is_err());
    assert!(redo(&world.state).is_err());
}
