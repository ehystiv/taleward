mod common;

use common::*;
use rstest::rstest;
use std::time::Instant;
use taleward_lib::commands::campaign::with_open;
use taleward_lib::commands::dashboard::get;
use taleward_lib::commands::quests::set_status;
use taleward_lib::commands::trash;
use taleward_lib::domain::calendar::GameTime;
use taleward_lib::domain::entity::{
    Doc, Entity, EntityData, EntityType, JournalData, JournalDate, QuestStatus,
};

fn quest(w: &World, name: &str, status: QuestStatus) -> Entity {
    let quest = make(w, EntityType::Quest, name);
    set_status(&w.state, &quest.id, status).unwrap();
    quest
}

/// Pins the update time, which the dashboard sorts quests by.
fn touched(w: &World, id: &str, updated_at: &str) {
    with_open(&w.state, |open| {
        open.conn.execute(
            "UPDATE entities SET updated_at = ?2 WHERE id = ?1",
            [id, updated_at],
        )?;
        Ok(())
    })
    .unwrap();
}

fn journal(w: &World, name: &str, date: JournalDate) -> Entity {
    let mut entry = input(EntityType::Journal, name);
    entry.data = EntityData::Journal(JournalData { date });
    taleward_lib::commands::entities::create(&w.state, entry).unwrap()
}

fn game(year: i32, month: u32, day: u32, hour: u32) -> JournalDate {
    JournalDate::Game(GameTime {
        year,
        month,
        day,
        hour,
        minute: 0,
    })
}

fn real(date: &str) -> JournalDate {
    JournalDate::Real { date: date.into() }
}

fn latest(w: &World) -> Option<String> {
    get(&w.state).unwrap().latest_journal.map(|e| e.name)
}

#[rstest]
fn an_empty_campaign_counts_zero_of_every_section_in_order(world: World) {
    let dashboard = get(&world.state).unwrap();

    let types: Vec<_> = dashboard.counts.iter().map(|c| c.entity_type).collect();
    assert_eq!(types, EntityType::ALL);
    assert!(dashboard.counts.iter().all(|c| c.count == 0));
    assert!(dashboard.active_quests.is_empty());
    assert_eq!(dashboard.latest_journal, None);
}

#[rstest]
fn counts_include_live_entities_only(world: World) {
    make(&world, EntityType::Npc, "Aria");
    make(&world, EntityType::Npc, "Borin");
    let gone = make(&world, EntityType::Npc, "Ghost");
    make(&world, EntityType::Rule, "No flanking");
    trash::trash(&world.state, &gone.id).unwrap();

    let counts = get(&world.state).unwrap().counts;

    let of = |t: EntityType| counts.iter().find(|c| c.entity_type == t).unwrap().count;
    assert_eq!(of(EntityType::Npc), 2);
    assert_eq!(of(EntityType::Rule), 1);
    assert_eq!(of(EntityType::Place), 0);
}

#[rstest]
fn active_quests_are_the_live_active_ones_most_recently_updated_first(world: World) {
    let old = quest(&world, "Old", QuestStatus::Active);
    let new = quest(&world, "New", QuestStatus::Active);
    let middle = quest(&world, "Middle", QuestStatus::Active);
    let done = quest(&world, "Done", QuestStatus::Completed);
    let failed = quest(&world, "Failed", QuestStatus::Failed);
    let gone = quest(&world, "Gone", QuestStatus::Active);
    trash::trash(&world.state, &gone.id).unwrap();
    for (entity, when) in [
        (&old, "2026-01-01T00:00:00.000Z"),
        (&middle, "2026-02-01T00:00:00.000Z"),
        (&new, "2026-03-01T00:00:00.000Z"),
        (&done, "2026-04-01T00:00:00.000Z"),
        (&failed, "2026-05-01T00:00:00.000Z"),
        (&gone, "2026-06-01T00:00:00.000Z"),
    ] {
        touched(&world, &entity.id, when);
    }

    let found = get(&world.state).unwrap().active_quests;

    assert_eq!(names(&found), ["New", "Middle", "Old"]);
}

#[rstest]
fn at_most_five_active_quests_are_listed(world: World) {
    for i in 0..7 {
        let q = make(&world, EntityType::Quest, &format!("Q{i}"));
        touched(&world, &q.id, &format!("2026-01-0{}T00:00:00.000Z", i + 1));
    }

    let found = get(&world.state).unwrap().active_quests;

    assert_eq!(names(&found), ["Q6", "Q5", "Q4", "Q3", "Q2"]);
}

#[rstest]
fn the_latest_journal_entry_is_the_newest_in_game_date_not_the_last_written(world: World) {
    journal(&world, "Year 2", game(2, 1, 1, 8));
    journal(&world, "Late hour", game(3, 5, 9, 20));
    journal(&world, "Early hour", game(3, 5, 9, 7));
    journal(&world, "Year 1", game(1, 12, 30, 8));

    assert_eq!(latest(&world).as_deref(), Some("Late hour"));
}

#[rstest]
fn an_in_game_entry_beats_a_newer_real_dated_one(world: World) {
    journal(&world, "Real", real("2030-01-01"));
    journal(&world, "Game", game(1, 1, 1, 8));

    assert_eq!(latest(&world).as_deref(), Some("Game"));
}

#[rstest]
fn without_in_game_entries_the_newest_real_date_wins(world: World) {
    journal(&world, "Older", real("2025-03-01"));
    journal(&world, "Newest", real("2026-02-10"));
    journal(&world, "Middle", real("2026-01-30"));

    assert_eq!(latest(&world).as_deref(), Some("Newest"));
}

#[rstest]
fn entries_on_the_same_date_go_by_the_last_update(world: World) {
    let first = journal(&world, "First", game(1, 1, 1, 8));
    let second = journal(&world, "Second", game(1, 1, 1, 8));
    touched(&world, &first.id, "2026-05-01T00:00:00.000Z");
    touched(&world, &second.id, "2026-04-01T00:00:00.000Z");

    assert_eq!(latest(&world).as_deref(), Some("First"));
}

#[rstest]
fn a_trashed_entry_is_never_the_latest(world: World) {
    journal(&world, "Kept", game(1, 1, 1, 8));
    let newest = journal(&world, "Trashed", game(5, 1, 1, 8));
    trash::trash(&world.state, &newest.id).unwrap();

    assert_eq!(latest(&world).as_deref(), Some("Kept"));
}

#[rstest]
fn the_latest_entry_comes_with_its_body(world: World) {
    let mut entry = input(EntityType::Journal, "Session 1");
    entry.body = Some(Doc {
        node_type: "text".into(),
        content: None,
        text: Some("The tide gate".into()),
        attrs: None,
        marks: None,
    });
    let created = taleward_lib::commands::entities::create(&world.state, entry).unwrap();

    let found = get(&world.state).unwrap().latest_journal.unwrap();

    assert_eq!(found.id, created.id);
    assert!(found.body.is_some());
}

#[rstest]
fn the_dashboard_of_two_thousand_entities_is_fast(world: World) {
    with_open(&world.state, |open| {
        let tx = open.conn.transaction()?;
        for i in 0..2000 {
            let (kind, data) = match i % 4 {
                0 => ("quest", r#"{"status":"active"}"#.to_string()),
                1 => ("quest", r#"{"status":"completed"}"#.to_string()),
                2 => (
                    "journal",
                    format!(r#"{{"date":{{"kind":"game","year":{i},"month":1,"day":1,"hour":8,"minute":0}}}}"#),
                ),
                _ => ("note", "{}".to_string()),
            };
            tx.execute(
                "INSERT INTO entities (id, type, name, data, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, 'now', 'now')",
                (format!("e{i}"), kind, format!("Entity {i}"), data),
            )?;
        }
        tx.commit()?;
        Ok(())
    })
    .unwrap();

    let started = Instant::now();
    let dashboard = get(&world.state).unwrap();

    assert!(started.elapsed().as_millis() < 100);
    assert_eq!(dashboard.active_quests.len(), 5);
    assert_eq!(dashboard.latest_journal.unwrap().name, "Entity 1998");
}
