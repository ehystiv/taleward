mod common;

use common::*;
use rstest::rstest;
use taleward_lib::commands::campaign::{close, open, with_open};
use taleward_lib::commands::entities::{duplicate, get, update};
use taleward_lib::commands::guided::{path, save_step, transfer};
use taleward_lib::commands::places::tree;
use taleward_lib::commands::scratchpad;
use taleward_lib::commands::trash;
use taleward_lib::domain::entity::{
    Doc, Entity, EntityData, EntityInput, EntityType, QuestCategory, QuestData, QuestStatus,
};
use taleward_lib::domain::guided::{
    Antagonist, Dungeon, Fork, GuidedPath, GuidedStep, StepText, TransferLabels,
};
use taleward_lib::error::AppError;
use taleward_lib::undo::{redo, undo};

fn text(name: &str, text: &str) -> StepText {
    StepText {
        name: name.into(),
        text: text.into(),
    }
}

/// Every step filled in; room 2 is left unnamed to use the fallback label.
fn filled(number: u8) -> GuidedStep {
    match number {
        1 => GuidedStep::Setting(text("Saltmarsh", "A port town in fog.")),
        2 => GuidedStep::Incident(text("The Drowned Bell", "The bell rings underwater.")),
        3 => GuidedStep::Backstory(text("Old Debts", "A promise was made.")),
        4 => GuidedStep::Antagonist(Antagonist {
            name: "Ilvra".into(),
            look: "Barnacled coat.".into(),
            motivation: "She is late.".into(),
        }),
        5 => GuidedStep::Hooks(text("Hooks", "Each hero owes Ilvra.")),
        6 => GuidedStep::Fork(Fork {
            outcomes: [text("Pay the debt", "Peace."), text("Refuse", "War.")],
        }),
        _ => GuidedStep::Dungeon(Dungeon {
            name: "Sunken Vault".into(),
            rooms: [
                text("Gate", "Rusted."),
                text("", "Flooded."),
                text("Hall", ""),
                text("Crypt", "Cold."),
                text("Altar", "Bright."),
            ],
        }),
    }
}

fn labels() -> TransferLabels {
    TransferLabels {
        room_names: ["Room 1", "Room 2", "Room 3", "Room 4", "Room 5"].map(Into::into),
    }
}

fn save(w: &World, number: u8) {
    save_step(&w.state, filled(number)).unwrap();
}

/// Fills and transfers the given steps in order.
fn transfer_steps(w: &World, numbers: &[u8]) {
    for &n in numbers {
        save(w, n);
        transfer(&w.state, n, &labels()).unwrap();
    }
}

fn guided(w: &World) -> GuidedPath {
    path(&w.state).unwrap()
}

fn created_ids(w: &World, number: u8) -> Vec<String> {
    guided(w).steps[number as usize - 1]
        .created
        .iter()
        .map(|e| e.id.clone())
        .collect()
}

fn entity_named(w: &World, name: &str) -> Entity {
    let id: String = with_open(&w.state, |open| {
        Ok(open
            .conn
            .query_row("SELECT id FROM entities WHERE name = ?1", [name], |r| {
                r.get(0)
            })?)
    })
    .unwrap();
    get(&w.state, &id).unwrap()
}

/// "From kind To" for every link leaving one of the entities, sorted.
fn links_from(w: &World, ids: &[String]) -> Vec<String> {
    with_open(&w.state, |open| {
        let mut stmt = open.conn.prepare(
            "SELECT f.name || ' ' || l.kind || ' ' || t.name FROM links l
             JOIN entities f ON f.id = l.from_id JOIN entities t ON t.id = l.to_id
             WHERE l.from_id = ?1",
        )?;
        let mut out = Vec::new();
        for id in ids {
            for row in stmt.query_map([id], |r| r.get::<_, String>(0))? {
                out.push(row?);
            }
        }
        out.sort();
        Ok(out)
    })
    .unwrap()
}

fn entity_count(w: &World) -> i64 {
    with_open(&w.state, |open| {
        Ok(open
            .conn
            .query_row("SELECT count(*) FROM entities", [], |r| r.get(0))?)
    })
    .unwrap()
}

fn doc(text: &str) -> Doc {
    serde_json::from_value(serde_json::json!({"type":"doc","content":[
        {"type":"paragraph","content":[{"type":"text","text": text}]}]}))
    .unwrap()
}

fn default_data(entity_type: EntityType) -> EntityData {
    match entity_type {
        EntityType::Quest => EntityData::Quest(QuestData {
            category: QuestCategory::Main,
            status: QuestStatus::Active,
            ..Default::default()
        }),
        other => input(other, "").data,
    }
}

#[rstest]
fn a_new_campaign_has_seven_empty_steps_that_can_be_transferred(world: World) {
    let steps = guided(&world).steps;

    assert_eq!(steps.len(), 7);
    assert!(steps.iter().all(|s| s.created.is_empty() && s.can_transfer));
    assert_eq!(steps[0].data, GuidedStep::Setting(StepText::default()));
    assert_eq!(steps[6].data, GuidedStep::Dungeon(Dungeon::default()));
}

#[rstest]
fn saved_steps_come_back_in_their_place(world: World) {
    for n in [7, 4, 6] {
        save(&world, n);
    }

    let steps = guided(&world).steps;

    assert_eq!(steps[3].data, filled(4));
    assert_eq!(steps[5].data, filled(6));
    assert_eq!(steps[6].data, filled(7));
    assert_eq!(steps[0].data, GuidedStep::Setting(StepText::default()));
}

#[rstest]
fn saving_a_step_adds_no_undo_step(world: World) {
    make(&world, EntityType::Note, "Kept");
    save(&world, 1);

    undo(&world.state).unwrap();

    assert_eq!(entity_count(&world), 0);
    assert_eq!(guided(&world).steps[0].data, filled(1));
}

#[rstest]
fn saving_a_step_keeps_what_it_created(world: World) {
    transfer_steps(&world, &[1]);
    let created = created_ids(&world, 1);

    save_step(&world.state, GuidedStep::Setting(text("Other", "Text"))).unwrap();

    assert_eq!(created_ids(&world, 1), created);
    assert_eq!(
        guided(&world).steps[0].data,
        GuidedStep::Setting(text("Other", "Text"))
    );
}

#[rstest]
fn the_scratchpad_saves_clears_and_adds_no_undo_step(world: World) {
    assert_eq!(scratchpad::get(&world.state).unwrap(), None);
    make(&world, EntityType::Note, "Kept");

    scratchpad::set(&world.state, Some(doc("Idea"))).unwrap();
    assert_eq!(scratchpad::get(&world.state).unwrap(), Some(doc("Idea")));
    scratchpad::set(&world.state, Some(doc("Better"))).unwrap();
    assert_eq!(scratchpad::get(&world.state).unwrap(), Some(doc("Better")));
    undo(&world.state).unwrap();
    assert_eq!(scratchpad::get(&world.state).unwrap(), Some(doc("Better")));

    scratchpad::set(&world.state, None).unwrap();
    assert_eq!(scratchpad::get(&world.state).unwrap(), None);
}

/// One entity a transfer is expected to create: type, name and plain-text description.
type Made = (EntityType, &'static str, &'static str);

#[rstest]
#[case::setting(1, &[], &[(EntityType::Place, "Saltmarsh", "A port town in fog.")], &[])]
#[case::incident(
    2, &[1],
    &[(EntityType::Quest, "The Drowned Bell", "The bell rings underwater.\nSaltmarsh")],
    &["The Drowned Bell mention Saltmarsh"]
)]
#[case::backstory(
    3, &[1, 2],
    &[(EntityType::Note, "Old Debts", "A promise was made.\nSaltmarsh The Drowned Bell")],
    &["Old Debts mention Saltmarsh", "Old Debts mention The Drowned Bell"]
)]
#[case::antagonist(
    4, &[1, 2],
    &[(EntityType::Npc, "Ilvra", "Barnacled coat.\nShe is late.\nSaltmarsh The Drowned Bell")],
    &["Ilvra mention Saltmarsh", "Ilvra mention The Drowned Bell"]
)]
#[case::hooks(
    5, &[1, 2],
    &[(EntityType::Note, "Hooks", "Each hero owes Ilvra.\nThe Drowned Bell")],
    &["Hooks mention The Drowned Bell"]
)]
#[case::fork(
    6, &[1, 2],
    &[(EntityType::Quest, "Pay the debt", "Peace."), (EntityType::Quest, "Refuse", "War.")],
    &["Pay the debt sub_quest_of The Drowned Bell", "Refuse sub_quest_of The Drowned Bell"]
)]
#[case::dungeon(
    7, &[1, 2],
    &[
        (EntityType::Place, "Sunken Vault", ""),
        (EntityType::Place, "Gate", "Rusted."),
        (EntityType::Place, "Room 2", "Flooded."),
        (EntityType::Place, "Hall", ""),
        (EntityType::Place, "Crypt", "Cold."),
        (EntityType::Place, "Altar", "Bright."),
    ],
    &[
        "Altar located_in Sunken Vault",
        "Crypt located_in Sunken Vault",
        "Gate located_in Sunken Vault",
        "Hall located_in Sunken Vault",
        "Room 2 located_in Sunken Vault",
        "Sunken Vault located_in Saltmarsh",
    ]
)]
fn transfer_creates_the_entities_and_links_of_each_step(
    world: World,
    #[case] step: u8,
    #[case] prior: &[u8],
    #[case] made: &[Made],
    #[case] links: &[&str],
) {
    transfer_steps(&world, prior);
    let before = entity_count(&world);
    save(&world, step);

    let result = transfer(&world.state, step, &labels()).unwrap();

    let view = &result.steps[step as usize - 1];
    assert!(!view.can_transfer);
    let created: Vec<_> = view
        .created
        .iter()
        .map(|e| get(&world.state, &e.id).unwrap())
        .collect();
    let actual: Vec<_> = created
        .iter()
        .map(|e| {
            (
                e.entity_type,
                e.name.as_str(),
                e.body_text.clone().unwrap_or_default(),
            )
        })
        .collect();
    let expected: Vec<_> = made
        .iter()
        .map(|(t, n, b)| (*t, *n, b.to_string()))
        .collect();
    assert_eq!(actual, expected);
    assert!(created
        .iter()
        .all(|e| e.data == default_data(e.entity_type)));
    assert_eq!(entity_count(&world), before + made.len() as i64);
    let ids: Vec<_> = created.iter().map(|e| e.id.clone()).collect();
    assert_eq!(links_from(&world, &ids), links);
}

#[rstest]
#[case::antagonist_without_setting(4, &[2], &[], &["Ilvra mention The Drowned Bell"])]
#[case::antagonist_with_trashed_setting(4, &[1, 2], &[1], &["Ilvra mention The Drowned Bell"])]
#[case::backstory_with_nothing(3, &[], &[], &[])]
#[case::incident_with_trashed_setting(2, &[1], &[1], &[])]
#[case::fork_without_incident(6, &[1], &[], &[])]
#[case::fork_with_trashed_incident(6, &[1, 2], &[2], &[])]
fn transfer_sets_a_link_only_to_live_transferred_steps(
    world: World,
    #[case] step: u8,
    #[case] prior: &[u8],
    #[case] trashed: &[u8],
    #[case] links: &[&str],
) {
    transfer_steps(&world, prior);
    for &n in trashed {
        trash::trash(&world.state, &created_ids(&world, n)[0]).unwrap();
    }
    save(&world, step);

    transfer(&world.state, step, &labels()).unwrap();

    let ids = created_ids(&world, step);
    assert_eq!(links_from(&world, &ids), links);
}

#[rstest]
fn a_dungeon_without_a_setting_still_locates_its_rooms(world: World) {
    transfer_steps(&world, &[7]);

    let ids = created_ids(&world, 7);

    assert_eq!(links_from(&world, &ids[..1]), Vec::<String>::new());
    assert_eq!(links_from(&world, &ids[1..]).len(), 5);
}

#[rstest]
#[case::no_setting_name(GuidedStep::Setting(StepText::default()), 1)]
#[case::blank_name(GuidedStep::Incident(text("  ", "Text")), 2)]
#[case::no_antagonist_name(GuidedStep::Antagonist(Antagonist::default()), 4)]
#[case::one_outcome_unnamed(
    GuidedStep::Fork(Fork { outcomes: [text("Pay", ""), StepText::default()] }),
    6
)]
#[case::no_dungeon_name(GuidedStep::Dungeon(Dungeon::default()), 7)]
fn transfer_without_a_required_name_creates_nothing(
    world: World,
    #[case] step: GuidedStep,
    #[case] number: u8,
) {
    save_step(&world.state, step).unwrap();
    let before = snapshot(&world.state);

    let result = transfer(&world.state, number, &labels());

    assert!(matches!(result, Err(AppError::InvalidInput(_))));
    assert_eq!(snapshot(&world.state), before);
    assert!(!undo(&world.state).unwrap());
}

#[rstest]
fn an_unnamed_room_without_a_fallback_label_is_refused(world: World) {
    save(&world, 7);
    let blank = TransferLabels {
        room_names: Default::default(),
    };

    assert!(matches!(
        transfer(&world.state, 7, &blank),
        Err(AppError::InvalidInput(_))
    ));
}

#[rstest]
#[case(0)]
#[case(8)]
fn transfer_rejects_a_step_outside_the_path(world: World, #[case] number: u8) {
    assert!(matches!(
        transfer(&world.state, number, &labels()),
        Err(AppError::InvalidInput(_))
    ));
}

#[rstest]
fn a_step_cannot_be_transferred_while_something_it_created_is_alive(world: World) {
    transfer_steps(&world, &[6]);
    let ids = created_ids(&world, 6);
    trash::trash(&world.state, &ids[0]).unwrap();

    let again = transfer(&world.state, 6, &labels());

    assert!(matches!(again, Err(AppError::InvalidInput(_))));
    let view = &guided(&world).steps[5];
    assert!(!view.can_transfer);
    assert_eq!(view.created.len(), 1);
}

#[rstest]
#[case::trashed(false)]
#[case::purged(true)]
fn a_step_can_be_transferred_again_when_everything_it_created_is_gone(
    world: World,
    #[case] purge: bool,
) {
    transfer_steps(&world, &[6]);
    let old = created_ids(&world, 6);
    for id in &old {
        trash::trash(&world.state, id).unwrap();
    }
    assert!(guided(&world).steps[5].can_transfer);
    assert!(guided(&world).steps[5].created.is_empty());
    if purge {
        trash::empty(&world.state).unwrap();
    }

    transfer(&world.state, 6, &labels()).unwrap();

    let new = created_ids(&world, 6);
    assert_eq!(new.len(), 2);
    assert!(new.iter().all(|id| !old.contains(id)));
    assert!(!guided(&world).steps[5].can_transfer);
}

#[rstest]
#[case::single(&[1])]
#[case::linked(&[1, 2, 4])]
#[case::dungeon_with_setting(&[1, 7])]
fn undo_removes_what_the_transfer_created_and_redo_brings_it_back(
    world: World,
    #[case] steps: &[u8],
) {
    let (last, prior) = steps.split_last().unwrap();
    transfer_steps(&world, prior);
    save(&world, *last);
    let before = snapshot(&world.state);

    transfer(&world.state, *last, &labels()).unwrap();
    let after = snapshot(&world.state);
    let created = created_ids(&world, *last);

    assert!(undo(&world.state).unwrap());
    assert_eq!(snapshot(&world.state), before);
    assert!(guided(&world).steps[*last as usize - 1].can_transfer);
    assert!(redo(&world.state).unwrap());
    assert_eq!(snapshot(&world.state), after);
    assert_eq!(created_ids(&world, *last), created);
}

#[rstest]
fn undoing_a_transfer_keeps_the_text_saved_after_it(world: World) {
    transfer_steps(&world, &[1]);
    let edited = GuidedStep::Setting(text("Saltmarsh", "Rewritten after transfer."));
    save_step(&world.state, edited.clone()).unwrap();

    undo(&world.state).unwrap();

    let view = &guided(&world).steps[0];
    assert_eq!(view.data, edited);
    assert!(view.created.is_empty());
    assert_eq!(entity_count(&world), 0);
    redo(&world.state).unwrap();
    assert_eq!(guided(&world).steps[0].data, edited);
    assert_eq!(guided(&world).steps[0].created.len(), 1);
}

#[rstest]
fn a_second_transfer_undoes_back_to_the_first_one(world: World) {
    transfer_steps(&world, &[1]);
    let first = created_ids(&world, 1);
    trash::trash(&world.state, &first[0]).unwrap();
    transfer(&world.state, 1, &labels()).unwrap();

    undo(&world.state).unwrap();

    assert_eq!(created_ids(&world, 1), Vec::<String>::new());
    undo(&world.state).unwrap();
    assert_eq!(guided(&world).steps[0].created.len(), 1);
}

#[rstest]
fn place_tree_lists_where_a_place_is_and_what_it_contains(world: World) {
    transfer_steps(&world, &[1, 7]);
    let setting = created_ids(&world, 1).remove(0);
    let dungeon = created_ids(&world, 7).remove(0);

    let top = tree(&world.state, &setting).unwrap();
    let middle = tree(&world.state, &dungeon).unwrap();

    assert!(top.ancestors.is_empty());
    assert_eq!(names(&top.children), ["Sunken Vault"]);
    assert_eq!(names(&middle.ancestors), ["Saltmarsh"]);
    assert_eq!(
        names(&middle.children),
        ["Gate", "Room 2", "Hall", "Crypt", "Altar"]
    );
}

#[rstest]
fn place_tree_skips_trashed_places_and_rejects_other_types(world: World) {
    transfer_steps(&world, &[7]);
    let ids = created_ids(&world, 7);
    trash::trash(&world.state, &ids[1]).unwrap();
    let note = make(&world, EntityType::Note, "N");

    let children = tree(&world.state, &ids[0]).unwrap().children;

    assert_eq!(children.len(), 4);
    assert!(tree(&world.state, &note.id).is_err());
}

#[rstest]
fn location_links_survive_form_saves_and_are_not_duplicated(world: World) {
    transfer_steps(&world, &[1, 7]);
    let setting = created_ids(&world, 1).remove(0);
    let dungeon = entity_named(&world, "Sunken Vault");
    let form = EntityInput {
        name: "Sunken Vault II".into(),
        ..input(EntityType::Place, "")
    };

    update(&world.state, &dungeon.id, form).unwrap();
    let copy = duplicate(&world.state, &dungeon.id, "Copy").unwrap();

    assert_eq!(
        tree(&world.state, &dungeon.id).unwrap().ancestors[0].id,
        setting
    );
    assert!(tree(&world.state, &copy.id).unwrap().ancestors.is_empty());
}

#[rstest]
fn the_whole_path_transfers_in_order_and_survives_reopening(world: World) {
    transfer_steps(&world, &[1, 2, 3, 4, 5, 6, 7]);

    let assert_complete = |w: &World| {
        let g = guided(w);
        assert!(g.steps.iter().all(|s| !s.can_transfer));
        let sizes: Vec<_> = g.steps.iter().map(|s| s.created.len()).collect();
        assert_eq!(sizes, [1, 1, 1, 1, 1, 2, 6]);
        let all: Vec<String> = (1..=7).flat_map(|n| created_ids(w, n)).collect();
        assert_eq!(all.len() as i64, entity_count(w));
        let mut links = links_from(w, &all);
        links.sort();
        let mut expected = vec![
            "Altar located_in Sunken Vault",
            "Crypt located_in Sunken Vault",
            "Gate located_in Sunken Vault",
            "Hall located_in Sunken Vault",
            "Hooks mention The Drowned Bell",
            "Ilvra mention Saltmarsh",
            "Ilvra mention The Drowned Bell",
            "Old Debts mention Saltmarsh",
            "Old Debts mention The Drowned Bell",
            "Pay the debt sub_quest_of The Drowned Bell",
            "Refuse sub_quest_of The Drowned Bell",
            "Room 2 located_in Sunken Vault",
            "Sunken Vault located_in Saltmarsh",
            "The Drowned Bell mention Saltmarsh",
        ];
        expected.sort();
        assert_eq!(links, expected);
        let types: Vec<_> = all
            .iter()
            .map(|id| get(&w.state, id).unwrap().entity_type)
            .collect();
        assert_eq!(types.iter().filter(|t| **t == EntityType::Place).count(), 7);
        assert_eq!(types.iter().filter(|t| **t == EntityType::Quest).count(), 3);
        assert_eq!(types.iter().filter(|t| **t == EntityType::Note).count(), 2);
        assert_eq!(types.iter().filter(|t| **t == EntityType::Npc).count(), 1);
    };
    assert_complete(&world);
    let before = guided(&world);

    close(&world.state).unwrap();
    open(&world.state, &world.campaign_dir()).unwrap();

    assert_eq!(guided(&world), before);
    assert_complete(&world);
}

#[rstest]
fn the_scratchpad_and_steps_survive_reopening(world: World) {
    scratchpad::set(&world.state, Some(doc("Idea"))).unwrap();
    save(&world, 4);

    close(&world.state).unwrap();
    open(&world.state, &world.campaign_dir()).unwrap();

    assert_eq!(scratchpad::get(&world.state).unwrap(), Some(doc("Idea")));
    assert_eq!(guided(&world).steps[3].data, filled(4));
}
