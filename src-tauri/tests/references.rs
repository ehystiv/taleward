mod common;

use common::*;
use rstest::rstest;
use serde_json::json;
use taleward_lib::commands::campaign::with_open;
use taleward_lib::commands::entities::{backlinks, create, duplicate, get, update};
use taleward_lib::commands::search::search_entities_in;
use taleward_lib::commands::trash;
use taleward_lib::domain::entity::{Doc, EntityInput, EntityType, LinkKind};
use taleward_lib::undo::{redo, undo};

/// A document with one paragraph mentioning each id, after the text "See ".
fn mentioning(ids: &[&str]) -> Doc {
    let mut inline = vec![json!({"type":"text","text":"See "})];
    inline.extend(
        ids.iter()
            .map(|id| json!({"type":"mention","attrs":{"id":id}})),
    );
    serde_json::from_value(json!({"type":"doc","content":[{"type":"paragraph","content":inline}]}))
        .unwrap()
}

fn with_body(entity_type: EntityType, name: &str, body: Doc) -> EntityInput {
    EntityInput {
        body: Some(body),
        ..input(entity_type, name)
    }
}

fn mention_targets(w: &World, from_id: &str) -> Vec<String> {
    with_open(&w.state, |open| {
        let mut stmt = open.conn.prepare(
            "SELECT to_id FROM links WHERE from_id = ?1 AND kind = 'mention' ORDER BY sort",
        )?;
        let rows = stmt.query_map([from_id], |r| r.get(0))?;
        Ok(rows.collect::<Result<_, _>>()?)
    })
    .unwrap()
}

#[rstest]
fn saving_regenerates_mention_rows_and_the_search_text(world: World) {
    let aria = make(&world, EntityType::Npc, "Aria");
    let inn = make(&world, EntityType::Place, "Inn");

    let note = create(
        &world.state,
        with_body(
            EntityType::Note,
            "Log",
            mentioning(&[&aria.id, &inn.id, &aria.id]),
        ),
    )
    .unwrap();
    assert_eq!(
        mention_targets(&world, &note.id),
        [aria.id.clone(), inn.id.clone()]
    );
    assert_eq!(note.body_text.as_deref(), Some("See AriaInnAria"));

    update(
        &world.state,
        &note.id,
        with_body(EntityType::Note, "Log", mentioning(&[&inn.id])),
    )
    .unwrap();
    assert_eq!(mention_targets(&world, &note.id), vec![inn.id.clone()]);
    assert!(get(&world.state, &note.id).unwrap().links.is_empty());
}

#[rstest]
fn self_and_unknown_mentions_are_skipped(world: World) {
    let note = make(&world, EntityType::Note, "Log");

    update(
        &world.state,
        &note.id,
        with_body(EntityType::Note, "Log", mentioning(&[&note.id, "ghost"])),
    )
    .unwrap();

    assert!(mention_targets(&world, &note.id).is_empty());
}

#[rstest]
fn duplicate_copies_mentions(world: World) {
    let aria = make(&world, EntityType::Npc, "Aria");
    let note = create(
        &world.state,
        with_body(EntityType::Note, "Log", mentioning(&[&aria.id])),
    )
    .unwrap();

    let copy = duplicate(&world.state, &note.id, "Copy").unwrap();

    assert_eq!(mention_targets(&world, &copy.id), [aria.id]);
}

#[rstest]
fn backlinks_follow_a_rename_and_skip_trashed_sources(world: World) {
    let aria = make(&world, EntityType::Npc, "Aria");
    let spell = make(&world, EntityType::Spell, "Fireball");
    let keep = create(
        &world.state,
        with_body(EntityType::Note, "Keep", mentioning(&[&spell.id])),
    )
    .unwrap();
    let gone = create(
        &world.state,
        with_body(EntityType::Note, "Gone", mentioning(&[&spell.id])),
    )
    .unwrap();
    let mut caster = input(EntityType::Npc, "Zed");
    caster.links = vec![link(&spell.id, LinkKind::HasSpell, 1.0)];
    create(&world.state, caster).unwrap();
    trash::trash(&world.state, &gone.id).unwrap();

    update(
        &world.state,
        &spell.id,
        input(EntityType::Spell, "Fire Orb"),
    )
    .unwrap();

    let found: Vec<_> = backlinks(&world.state, &spell.id)
        .unwrap()
        .into_iter()
        .map(|b| (b.entity_type, b.name, b.kind))
        .collect();
    assert_eq!(
        found,
        [
            (EntityType::Note, "Keep".into(), "mention".into()),
            (EntityType::Npc, "Zed".into(), "has_spell".into()),
        ]
    );
    assert_eq!(backlinks(&world.state, &aria.id).unwrap(), []);
    assert_eq!(backlinks(&world.state, &keep.id).unwrap(), []);
}

#[rstest]
fn undo_and_redo_restore_mentions(world: World) {
    let aria = make(&world, EntityType::Npc, "Aria");
    let inn = make(&world, EntityType::Place, "Inn");
    let note = create(
        &world.state,
        with_body(EntityType::Note, "Log", mentioning(&[&aria.id])),
    )
    .unwrap();
    update(
        &world.state,
        &note.id,
        with_body(EntityType::Note, "Log", mentioning(&[&inn.id])),
    )
    .unwrap();

    assert!(undo(&world.state).unwrap());
    assert_eq!(mention_targets(&world, &note.id), vec![aria.id.clone()]);

    assert!(redo(&world.state).unwrap());
    assert_eq!(mention_targets(&world, &note.id), [inn.id]);
}

#[rstest]
fn search_finds_a_mention_by_the_target_name(world: World) {
    let aria = make(&world, EntityType::Npc, "Aria");
    let note = create(
        &world.state,
        with_body(EntityType::Note, "Log", mentioning(&[&aria.id])),
    )
    .unwrap();

    let hits = search_entities_in(&world.state, "aria").unwrap();

    let mut found: Vec<_> = hits.iter().map(|h| h.id.clone()).collect();
    found.sort();
    let mut expected = [aria.id, note.id];
    expected.sort();
    assert_eq!(found, expected);
}
