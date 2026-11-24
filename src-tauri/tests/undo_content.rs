//! Undo and redo of the writes of every content area, checked against whole-database snapshots.
mod common;

use common::*;
use rstest::rstest;
use taleward_lib::commands::campaign::{rename_to, set_background_to, set_currency_to};
use taleward_lib::commands::guided::{save_step, transfer};
use taleward_lib::commands::{factions, items, notes, places, quests, systems, trash};
use taleward_lib::domain::entity::{
    EntityData, EntityType, Objective, QuestData, QuestStatus, RelationKind,
};
use taleward_lib::domain::guided::{GuidedStep, StepText, TransferLabels};
use taleward_lib::undo::{redo, undo};

struct Ids {
    quest: String,
    objective: String,
    faction: String,
    other_faction: String,
    npc: String,
    other_npc: String,
    item: String,
    place: String,
    inner_place: String,
    note: String,
    image: String,
}

type Action = fn(&World, &Ids);

/// A campaign with a quest, two factions with a member, an item, two nested places, a note and an image.
fn seeded(w: &World) -> Ids {
    let mut quest = input(EntityType::Quest, "Find the lantern");
    quest.data = EntityData::Quest(QuestData {
        objectives: vec![Objective {
            id: "o1".into(),
            text: "Ask around".into(),
            done: false,
        }],
        ..QuestData::default()
    });
    let quest = taleward_lib::commands::entities::create(&w.state, quest).unwrap();
    let faction = make(w, EntityType::Faction, "Guild");
    let other_faction = make(w, EntityType::Faction, "Crown");
    let npc = make(w, EntityType::Npc, "Aria");
    let other_npc = make(w, EntityType::Npc, "Borin");
    factions::add_members(&w.state, &faction.id, std::slice::from_ref(&npc.id)).unwrap();
    let item = make(w, EntityType::Item, "Rope");
    let place = make(w, EntityType::Place, "Port");
    let inner_place = make(w, EntityType::Place, "Customs");
    places::set_parent(&w.state, &inner_place.id, Some(&place.id)).unwrap();
    let note = make(w, EntityType::Note, "Rumour");
    let image = image_asset(w, 10, 10, 3);
    // Autosaved step fields are not undo steps, so they belong to the starting state.
    let setting = GuidedStep::Setting(StepText {
        name: "Saltmarsh".into(),
        text: "Fog".into(),
    });
    save_step(&w.state, setting).unwrap();
    Ids {
        quest: quest.id,
        objective: "o1".into(),
        faction: faction.id,
        other_faction: other_faction.id,
        npc: npc.id,
        other_npc: other_npc.id,
        item: item.id,
        place: place.id,
        inner_place: inner_place.id,
        note: note.id,
        image,
    }
}

fn ids_of(w: &World, entity_type: EntityType) -> Vec<String> {
    taleward_lib::commands::entities::list(&w.state, entity_type, None, false)
        .unwrap()
        .into_iter()
        .map(|e| e.id)
        .collect()
}

fn act_quest_status(w: &World, i: &Ids) {
    quests::set_status(&w.state, &i.quest, QuestStatus::Failed).unwrap();
}

fn act_quest_objective(w: &World, i: &Ids) {
    quests::toggle(&w.state, &i.quest, &i.objective).unwrap();
}

fn act_quest_complete_and_continue(w: &World, i: &Ids) {
    quests::complete(&w.state, &i.quest, Some("Next".into())).unwrap();
}

fn act_sub_quest(w: &World, i: &Ids) {
    quests::add_sub_quest(&w.state, &i.quest, input(EntityType::Quest, "Part")).unwrap();
}

fn act_faction_add_member(w: &World, i: &Ids) {
    factions::add_members(&w.state, &i.faction, std::slice::from_ref(&i.other_npc)).unwrap();
}

fn act_faction_remove_member(w: &World, i: &Ids) {
    factions::remove_member(&w.state, &i.faction, &i.npc).unwrap();
}

fn act_faction_role(w: &World, i: &Ids) {
    factions::set_member_role(&w.state, &i.faction, &i.npc, "Spy").unwrap();
}

fn act_faction_create_member(w: &World, i: &Ids) {
    factions::create_member(&w.state, &i.faction, input(EntityType::Npc, "Cadi")).unwrap();
}

fn act_faction_relation(w: &World, i: &Ids) {
    let kind = Some(RelationKind::Hostile);
    factions::set_relation(&w.state, &i.faction, &i.other_faction, kind).unwrap();
}

fn act_item_chest(w: &World, i: &Ids) {
    items::set_chest(&w.state, &i.item, true).unwrap();
}

fn act_item_assign(w: &World, i: &Ids) {
    items::assign(&w.state, &i.item, &i.npc).unwrap();
}

fn act_currency(w: &World, _: &Ids) {
    set_currency_to(&w.state, "sp").unwrap();
}

fn act_rename(w: &World, _: &Ids) {
    rename_to(&w.state, "Renamed saga").unwrap();
}

fn act_background(w: &World, i: &Ids) {
    set_background_to(&w.state, Some(i.image.clone())).unwrap();
}

fn act_place_parent(w: &World, i: &Ids) {
    places::set_parent(&w.state, &i.place, Some(&i.inner_place)).unwrap_err();
    places::set_parent(&w.state, &i.inner_place, None).unwrap();
}

fn act_place_create_inside(w: &World, i: &Ids) {
    places::create_inside(&w.state, &i.place, input(EntityType::Place, "Cellar")).unwrap();
}

fn act_note_places(w: &World, i: &Ids) {
    let both = [i.place.clone(), i.inner_place.clone()];
    notes::set_places(&w.state, &i.note, &both).unwrap();
}

fn act_guided_transfer(w: &World, _: &Ids) {
    let labels = TransferLabels {
        room_names: Default::default(),
    };
    transfer(&w.state, 1, &labels).unwrap();
}

#[rstest]
#[case::quest_status(act_quest_status as Action)]
#[case::quest_objective(act_quest_objective as Action)]
#[case::quest_complete_and_continue(act_quest_complete_and_continue as Action)]
#[case::sub_quest(act_sub_quest as Action)]
#[case::faction_add_member(act_faction_add_member as Action)]
#[case::faction_remove_member(act_faction_remove_member as Action)]
#[case::faction_role(act_faction_role as Action)]
#[case::faction_create_member(act_faction_create_member as Action)]
#[case::faction_relation(act_faction_relation as Action)]
#[case::item_chest(act_item_chest as Action)]
#[case::item_assign(act_item_assign as Action)]
#[case::currency(act_currency as Action)]
#[case::rename_campaign(act_rename as Action)]
#[case::background(act_background as Action)]
#[case::place_parent(act_place_parent as Action)]
#[case::place_create_inside(act_place_create_inside as Action)]
#[case::note_places(act_note_places as Action)]
#[case::guided_transfer(act_guided_transfer as Action)]
fn undo_restores_the_exact_state_and_redo_reapplies_it(world: World, #[case] action: Action) {
    let ids = seeded(&world);

    assert_undoable(&world, || action(&world, &ids));
}

#[rstest]
fn undoing_every_step_in_order_returns_to_the_start_and_redoing_returns_to_the_end(world: World) {
    let ids = seeded(&world);
    let start = snapshot(&world.state);
    let steps: [Action; 8] = [
        act_quest_status,
        act_faction_role,
        act_item_assign,
        act_rename,
        act_background,
        act_place_create_inside,
        act_note_places,
        act_guided_transfer,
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
fn switching_the_game_system_is_a_setting_and_not_an_undo_step(world: World) {
    let ids = seeded(&world);
    let library = world.dir.path().join("library");
    act_quest_status(&world, &ids);

    systems::switch(&world.state, &library, "dnd5e").unwrap();

    assert!(undo(&world.state).unwrap());
    assert_eq!(systems::campaign_system(&world.state).unwrap().id, "dnd5e");
    let quest = taleward_lib::commands::entities::get(&world.state, &ids.quest).unwrap();
    let EntityData::Quest(data) = quest.data else {
        panic!("not a quest");
    };
    assert_eq!(data.status, QuestStatus::Active);
}

#[rstest]
fn emptying_the_trash_is_not_undoable_and_drops_the_history(world: World) {
    let ids = seeded(&world);
    trash::trash(&world.state, &ids.other_npc).unwrap();

    trash::empty(&world.state).unwrap();

    assert!(!undo(&world.state).unwrap());
    assert!(!ids_of(&world, EntityType::Npc).contains(&ids.other_npc));
}
