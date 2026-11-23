mod common;

use common::*;
use rstest::rstest;
use taleward_lib::commands::entities::{create, update};
use taleward_lib::commands::events::{self, timeline};
use taleward_lib::commands::trash;
use taleward_lib::domain::calendar::GameTime;
use taleward_lib::domain::entity::{EntityData, EntityType, JournalData, JournalDate};
use taleward_lib::domain::event::{EventInput, EventKind, TimelineItem};
use taleward_lib::error::AppError;

fn at(year: i32, month: u32, day: u32, hour: u32) -> GameTime {
    GameTime {
        year,
        month,
        day,
        hour,
        minute: 0,
    }
}

fn event_at(title: &str, date: GameTime) -> EventInput {
    EventInput {
        game_date: date,
        ..event_input(title)
    }
}

fn journal(name: &str, date: JournalDate) -> taleward_lib::domain::entity::EntityInput {
    let mut entry = input(EntityType::Journal, name);
    entry.data = EntityData::Journal(JournalData { date });
    entry
}

fn game(date: GameTime) -> JournalDate {
    JournalDate::Game(date)
}

/// Titles of the timeline items, entries and events alike.
fn labels(world: &World) -> Vec<String> {
    timeline(&world.state)
        .unwrap()
        .into_iter()
        .map(|item| match item {
            TimelineItem::Entry { entry, .. } => format!("entry:{}", entry.name),
            TimelineItem::Event { event, .. } => format!("event:{}", event.title),
        })
        .collect()
}

#[rstest]
fn an_event_is_created_listed_updated_and_deleted(world: World) {
    let created = events::create(
        &world.state,
        EventInput {
            body: Some("The king dies".into()),
            kind: EventKind::History,
            ..event_at("  Coronation ", at(3, 2, 14, 9))
        },
    )
    .unwrap();
    let updated = events::update(&world.state, &created.id, event_input("Wake")).unwrap();

    assert_eq!(created.title, "Coronation");
    assert_eq!(created.body.as_deref(), Some("The king dies"));
    assert_eq!(updated.id, created.id);
    assert_eq!(updated.body, None);
    assert_eq!(events::list(&world.state).unwrap(), [updated]);
    events::delete(&world.state, &created.id).unwrap();
    assert!(events::list(&world.state).unwrap().is_empty());
}

#[rstest]
#[case::empty_title(EventInput { title: " ".into(), ..event_input("x") })]
#[case::invalid_date(event_at("x", at(1, 13, 1, 0)))]
fn invalid_events_are_rejected(world: World, #[case] bad: EventInput) {
    let existing = events::create(&world.state, event_input("Ok")).unwrap();

    let created = events::create(&world.state, bad.clone());
    let updated = events::update(&world.state, &existing.id, bad);

    assert!(matches!(created, Err(AppError::InvalidInput(_))));
    assert!(matches!(updated, Err(AppError::InvalidInput(_))));
    assert_eq!(events::list(&world.state).unwrap(), [existing]);
}

#[rstest]
fn a_blank_event_body_is_dropped(world: World) {
    let input = EventInput {
        body: Some(" \n".into()),
        ..event_input("x")
    };

    assert_eq!(events::create(&world.state, input).unwrap().body, None);
}

#[rstest]
fn unknown_events_cannot_be_updated_or_deleted(world: World) {
    let missing = AppError::NotFound("nope".into());

    assert_eq!(
        events::update(&world.state, "nope", event_input("x")).unwrap_err(),
        missing
    );
    assert_eq!(events::delete(&world.state, "nope").unwrap_err(), missing);
}

#[rstest]
fn the_timeline_sorts_entries_and_events_across_years(world: World) {
    create(&world.state, journal("Late entry", game(at(5, 1, 1, 0)))).unwrap();
    events::create(&world.state, event_at("Old war", at(-40, 6, 1, 0))).unwrap();
    create(&world.state, journal("Morning", game(at(2, 3, 4, 8)))).unwrap();
    events::create(&world.state, event_at("Evening feast", at(2, 3, 4, 20))).unwrap();
    events::create(&world.state, event_at("Next month", at(2, 4, 1, 0))).unwrap();

    assert_eq!(
        labels(&world),
        [
            "event:Old war",
            "entry:Morning",
            "event:Evening feast",
            "event:Next month",
            "entry:Late entry"
        ]
    );
}

#[rstest]
fn on_the_same_moment_events_come_before_entries_then_by_title(world: World) {
    let date = at(2, 3, 4, 8);
    create(&world.state, journal("B entry", game(date))).unwrap();
    create(&world.state, journal("A entry", game(date))).unwrap();
    events::create(&world.state, event_at("Z event", date)).unwrap();
    events::create(&world.state, event_at("Y event", date)).unwrap();

    assert_eq!(
        labels(&world),
        [
            "event:Y event",
            "event:Z event",
            "entry:A entry",
            "entry:B entry"
        ]
    );
}

#[rstest]
fn the_timeline_skips_real_dated_and_trashed_entries(world: World) {
    let real = JournalDate::Real {
        date: "2026-01-01".into(),
    };
    create(&world.state, journal("Real", real)).unwrap();
    let trashed = create(&world.state, journal("Gone", game(at(1, 1, 1, 0)))).unwrap();
    trash::trash(&world.state, &trashed.id).unwrap();
    create(&world.state, journal("Kept", game(at(1, 1, 2, 0)))).unwrap();

    assert_eq!(labels(&world), ["entry:Kept"]);
}

#[rstest]
fn a_timeline_entry_carries_its_summary_and_date(world: World) {
    let date = at(7, 2, 3, 4);
    let entry = create(&world.state, journal("Dream", game(date))).unwrap();

    let items = timeline(&world.state).unwrap();

    assert!(matches!(
        &items[..],
        [TimelineItem::Entry { date: d, entry: e }] if *d == date && e.id == entry.id
    ));
}

#[rstest]
#[case::invalid_game_date(game(at(1, 13, 1, 0)))]
#[case::bad_real_date(JournalDate::Real { date: "2026-02-30".into() })]
fn invalid_journal_dates_are_rejected(world: World, #[case] date: JournalDate) {
    let valid = create(&world.state, journal("Ok", game(at(1, 1, 1, 0)))).unwrap();

    let created = create(&world.state, journal("Bad", date.clone()));
    let updated = update(&world.state, &valid.id, journal("Ok", date));

    assert!(matches!(created, Err(AppError::InvalidInput(_))));
    assert!(matches!(updated, Err(AppError::InvalidInput(_))));
}

#[rstest]
fn journal_entries_support_generic_search_and_backlinks(world: World) {
    let npc = make(&world, EntityType::Npc, "Aria");
    let mut entry = journal("Met Aria", game(at(1, 1, 1, 0)));
    entry.body = Some(
        serde_json::from_value(serde_json::json!({"type":"doc","content":[{"type":"paragraph",
            "content":[{"type":"mention","attrs":{"id": npc.id}},{"type":"text","text":" sings"}]}]}))
        .unwrap(),
    );
    let entry = create(&world.state, entry).unwrap();

    let backlinks = taleward_lib::commands::entities::backlinks(&world.state, &npc.id).unwrap();
    let hits = taleward_lib::commands::search::search_entities_in(&world.state, "sings").unwrap();

    assert_eq!(backlinks.len(), 1);
    assert_eq!(backlinks[0].id, entry.id);
    assert_eq!(hits.len(), 1);
}
