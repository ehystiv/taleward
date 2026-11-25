mod common;

use common::*;
use rstest::rstest;
use serde_json::Value;
use std::collections::BTreeMap;
use std::path::Path;
use taleward_lib::archive::{Archive, PACK_LIMITS};
use taleward_lib::commands::packs::{export, export_preview, import};
use taleward_lib::commands::{encounters, entities, factions, fog, items, maps, notes, places};
use taleward_lib::commands::{map_items, quests};
use taleward_lib::domain::combat::TokenCondition;
use taleward_lib::domain::entity::{
    Doc, EntityData, EntityType, ItemData, JournalData, JournalDate, LinkKind, QuestData,
    RelationKind,
};
use taleward_lib::domain::fog::FogMode;
use taleward_lib::domain::map::{AreaInput, MapKind, MapUpdate, PinKind, Rect};
use taleward_lib::domain::pack::{PackMeta, PackSelection};
use taleward_lib::error::AppError;
use taleward_lib::undo::{redo, undo};

fn meta() -> PackMeta {
    PackMeta {
        name: "The Gullet".into(),
        version: "1.0.0".into(),
        author: "Mara".into(),
        license: "CC-BY-4.0".into(),
    }
}

fn mention(id: &str) -> Doc {
    serde_json::from_value(
        serde_json::json!({"type":"doc","content":[{"type":"paragraph",
        "content":[{"type":"text","text":"See "},{"type":"mention","attrs":{"id":id}}]}]}),
    )
    .unwrap()
}

fn with_body(w: &World, id: &str, target: &str) {
    let mut e = entities::get(&w.state, id).unwrap();
    e.body = Some(mention(target));
    let mut input = input(e.entity_type, &e.name);
    input.data = e.data;
    input.image_asset_id = e.image_asset_id;
    input.body = e.body;
    input.links = e.links;
    entities::update(&w.state, id, input).unwrap();
}

/// Everything of every section, plus every map.
fn everything(w: &World) -> PackSelection {
    let ids = EntityType::ALL
        .into_iter()
        .flat_map(|t| entities::list(&w.state, t, None, true).unwrap())
        .map(|e| e.id)
        .collect();
    let map_ids = maps::list(&w.state)
        .unwrap()
        .into_iter()
        .map(|m| m.id)
        .collect();
    PackSelection {
        entity_ids: ids,
        map_ids,
    }
}

fn pack_path(w: &World, name: &str) -> String {
    w.dir.path().join(name).to_str().unwrap().into()
}

fn export_all(w: &World, name: &str) -> String {
    let path = pack_path(w, name);
    export(&w.state, &meta(), &everything(w), &path).unwrap();
    path
}

/// The text of every file in a pack, by name.
fn contents(path: &str) -> BTreeMap<String, Vec<u8>> {
    let mut archive = Archive::open(Path::new(path), PACK_LIMITS).unwrap();
    let names = archive.entries().to_vec();
    names
        .into_iter()
        .map(|n| {
            let bytes = archive.read_entry(&n, 1 << 30).unwrap();
            (n, bytes)
        })
        .collect()
}

fn json(files: &BTreeMap<String, Vec<u8>>, name: &str) -> Value {
    serde_json::from_slice(&files[name]).unwrap()
}

/// Links in a canonical order: ties between them are broken by ids that differ per campaign.
fn canonical(mut entities: Value) -> Value {
    if let Some(links) = entities["links"].as_array_mut() {
        links.sort_by_key(|l| l.to_string());
    }
    entities
}

struct Rich {
    npc: String,
    item: String,
    map: String,
}

/// A campaign using every type, link kind and map feature a pack carries, with battle state.
fn rich(w: &World) -> Rich {
    let folder = folder(w, "quest", "Act 1", None);
    let quest = make_in(w, EntityType::Quest, "Oil for the Lamps", &folder.id);
    let sub =
        quests::add_sub_quest(&w.state, &quest.id, input(EntityType::Quest, "Find tar")).unwrap();
    quests::complete(&w.state, &quest.id, Some("Light them".into())).unwrap();
    let mut item_input = input(EntityType::Item, "Lantern");
    item_input.image_asset_id = Some(image_asset(w, 40, 40, 9));
    let item = entities::create(&w.state, item_input).unwrap();
    items::set_chest(&w.state, &item.id, true).unwrap();
    let spell = make(w, EntityType::Spell, "Hush");
    let mut npc_input = input(EntityType::Npc, "Aria");
    npc_input.links = vec![
        link(&item.id, LinkKind::HasItem, 0.0),
        link(&spell.id, LinkKind::HasSpell, 1.0),
    ];
    let npc = entities::create(&w.state, npc_input).unwrap();
    let (guild, rivals) = (
        make(w, EntityType::Faction, "Guild"),
        make(w, EntityType::Faction, "Rivals"),
    );
    factions::add_members(&w.state, &guild.id, std::slice::from_ref(&npc.id)).unwrap();
    factions::set_member_role(&w.state, &guild.id, &npc.id, "Captain").unwrap();
    factions::set_relation(&w.state, &guild.id, &rivals.id, Some(RelationKind::Hostile)).unwrap();
    let (coast, port) = (
        make(w, EntityType::Place, "Coast"),
        make(w, EntityType::Place, "Port"),
    );
    places::set_parent(&w.state, &port.id, Some(&coast.id)).unwrap();
    let note = make(w, EntityType::Note, "Rumours");
    notes::set_places(&w.state, &note.id, std::slice::from_ref(&port.id)).unwrap();
    let mut journal = input(EntityType::Journal, "Day one");
    journal.data = EntityData::Journal(JournalData {
        date: JournalDate::Real {
            date: "2026-11-24".into(),
        },
    });
    entities::create(&w.state, journal).unwrap();
    make(w, EntityType::Rule, "Flanking");
    with_body(w, &npc.id, &quest.id);
    with_body(w, &note.id, &sub.id);

    let map = make_combat_map(w, "Cellar");
    let other = make_map(w, "Tower");
    let world = image_asset(w, 60, 60, 4);
    let overworld = maps::create(&w.state, map_input(&world, "Overworld")).unwrap();
    maps::update(
        &w.state,
        &overworld.id,
        MapUpdate {
            name: "Overworld".into(),
            kind: MapKind::World,
            is_combat: false,
            folder_id: None,
        },
    )
    .unwrap();
    let fighter = make_token(w, &map.id, Some(&npc.id)).id;
    let mut hidden = token_input(None);
    hidden.hidden = true;
    hidden.label = Some("Trap".into());
    map_items::insert_token(&w.state, &map.id, hidden).unwrap();
    let mut pin = pin_input(PinKind::Pin);
    pin.target_entity_id = Some(npc.id.clone());
    pin.body = Some(mention(&quest.id));
    map_items::insert_pin(&w.state, &map.id, pin).unwrap();
    let mut door = pin_input(PinKind::Link);
    door.target_map_id = Some(other.id.clone());
    door.hidden = true;
    map_items::insert_pin(&w.state, &map.id, door).unwrap();
    let area = AreaInput {
        rect: Rect {
            x: 1.0,
            y: 2.0,
            w: 30.0,
            h: 40.0,
        },
        body: Some("Slippery".into()),
    };
    map_items::insert_area(&w.state, &map.id, area).unwrap();
    battle(w, &map.id, &fighter);
    Rich {
        npc: npc.id,
        item: item.id,
        map: map.id,
    }
}

/// Everything a pack must leave behind: initiative, HP, conditions, fog and battle notes.
fn battle(w: &World, map_id: &str, token_id: &str) {
    encounters::add_all(&w.state, map_id).unwrap();
    encounters::set_token_hp(&w.state, token_id, Some(3), Some(9)).unwrap();
    let dazed = TokenCondition {
        key: "custom:dazed".into(),
        label: Some("Dazed".into()),
        rounds: None,
    };
    encounters::set_conditions(&w.state, token_id, vec![dazed]).unwrap();
    encounters::write_battle_notes(&w.state, map_id, "secret plan").unwrap();
    fog::paint_all(&w.state, map_id, FogMode::Cover).unwrap();
}

fn count(w: &World, entity_type: EntityType) -> usize {
    entities::list(&w.state, entity_type, None, true)
        .unwrap()
        .len()
}

#[rstest]
fn a_pack_survives_a_round_trip_between_campaigns() {
    let (a, b) = (world(), world());
    rich(&a);
    let first = export_all(&a, "first.zip");

    let result = import(&b.state, &first).unwrap();
    let second = export_all(&b, "second.zip");

    assert_eq!((result.entities, result.maps), (16, 3));
    let (one, two) = (contents(&first), contents(&second));
    assert_eq!(
        one.keys().collect::<Vec<_>>(),
        two.keys().collect::<Vec<_>>()
    );
    for name in one.keys().filter(|n| n.ends_with(".json")) {
        let (x, y) = (json(&one, name), json(&two, name));
        assert_eq!(canonical(x), canonical(y), "{name} differs");
    }
}

#[rstest]
fn every_id_is_new_and_each_section_gets_a_folder_named_after_the_pack() {
    let (a, b) = (world(), world());
    let r = rich(&a);
    let first = export_all(&a, "first.zip");

    import(&b.state, &first).unwrap();

    let imported = entities::list(&b.state, EntityType::Npc, None, true).unwrap();
    assert_eq!(imported.len(), 1);
    assert_ne!(imported[0].id, r.npc);
    let folder_id = imported[0].folder_id.clone().unwrap();
    let folders = taleward_lib::commands::folders::list(&b.state, "npc").unwrap();
    assert_eq!(folders.len(), 1);
    assert_eq!(
        (folders[0].id.clone(), folders[0].name.as_str()),
        (folder_id, "The Gullet")
    );
    let map_folders = taleward_lib::commands::folders::list(&b.state, "map").unwrap();
    assert_eq!(map_folders[0].name, "The Gullet");
    assert!(maps::list(&b.state).unwrap().iter().all(|m| m.id != r.map));
}

#[rstest]
fn imported_text_links_and_mentions_work_like_typed_ones() {
    let (a, b) = (world(), world());
    rich(&a);
    import(&b.state, &export_all(&a, "first.zip")).unwrap();

    let npc = entities::list(&b.state, EntityType::Npc, None, true)
        .unwrap()
        .remove(0);
    let quest = entities::list(&b.state, EntityType::Quest, None, true)
        .unwrap()
        .into_iter()
        .find(|q| q.name == "Oil for the Lamps")
        .unwrap();
    let backlinks = entities::backlinks(&b.state, &quest.id).unwrap();

    assert!(backlinks
        .iter()
        .any(|l| l.id == npc.id && l.kind == "mention"));
    let full = entities::get(&b.state, &npc.id).unwrap();
    assert_eq!(full.links.len(), 2);
    assert_eq!(full.body_text.as_deref(), Some("See Oil for the Lamps"));
    let found = taleward_lib::commands::search::search_entities_in(&b.state, "Lamps").unwrap();
    assert!(found.iter().any(|h| h.id == npc.id));
}

#[rstest]
fn one_undo_removes_the_import_and_redo_brings_it_back() {
    let (a, b) = (world(), world());
    rich(&a);
    let path = export_all(&a, "first.zip");
    import(&b.state, &path).unwrap();
    assert!(undo(&b.state).unwrap());

    // The images stay in the Collection, so the second import changes only what undo reverts.
    assert_undoable(&b, || {
        import(&b.state, &path).unwrap();
    });

    assert_eq!(count(&b, EntityType::Npc), 1);
    assert!(undo(&b.state).unwrap());
    assert_eq!(count(&b, EntityType::Npc), 0);
    assert!(redo(&b.state).unwrap());
    assert_eq!(count(&b, EntityType::Npc), 1);
}

#[rstest]
fn importing_twice_makes_a_second_copy() {
    let (a, b) = (world(), world());
    rich(&a);
    let path = export_all(&a, "first.zip");

    import(&b.state, &path).unwrap();
    import(&b.state, &path).unwrap();

    assert_eq!(count(&b, EntityType::Npc), 2);
    assert_eq!(maps::list(&b.state).unwrap().len(), 6);
    assert_eq!(
        taleward_lib::commands::folders::list(&b.state, "npc")
            .unwrap()
            .len(),
        2
    );
}

#[rstest]
fn nothing_of_the_battle_goes_into_the_zip_and_it_is_not_imported() {
    let (a, b) = (world(), world());
    let r = rich(&a);
    let path = export_all(&a, "first.zip");

    let text: String = contents(&path)
        .iter()
        .filter(|(name, _)| name.ends_with(".json"))
        .map(|(_, bytes)| String::from_utf8_lossy(bytes).into_owned())
        .collect();
    import(&b.state, &path).unwrap();

    for word in [
        "hp",
        "initiative",
        "conditions",
        "Dazed",
        "fog",
        "secret plan",
        "round",
    ] {
        assert!(!text.contains(word), "the pack mentions {word}");
    }
    assert!(text.contains("\"in_party_chest\": false"));
    let imported = maps::list(&b.state).unwrap();
    let cellar = imported.iter().find(|m| m.name == "Cellar").unwrap();
    let detail = maps::get(&b.state, &cellar.id).unwrap();
    assert!(detail
        .tokens
        .iter()
        .all(|t| t.hp.is_none() && !t.in_initiative && t.conditions.is_empty()));
    assert_eq!(encounters::battle_notes(&b.state, &cellar.id).unwrap(), "");
    assert_ne!(detail.map.id, r.map);
}

#[rstest]
fn a_mention_of_something_left_out_becomes_its_name() {
    let w = world();
    let (aria, gone) = (
        make(&w, EntityType::Npc, "Aria"),
        make(&w, EntityType::Npc, "Borin"),
    );
    with_body(&w, &aria.id, &gone.id);
    let selection = PackSelection {
        entity_ids: vec![aria.id],
        map_ids: vec![],
    };

    let preview = export_preview(&w.state, &selection).unwrap();
    let path = pack_path(&w, "p.zip");
    export(&w.state, &meta(), &selection, &path).unwrap();

    assert_eq!((preview.entities, preview.plain_mentions), (1, 1));
    let entities = json(&contents(&path), "entities.json");
    let inline = &entities["entities"][0]["body"]["content"][0]["content"];
    assert_eq!(inline[1]["type"], "text");
    assert_eq!(inline[1]["text"], "Borin");
}

#[rstest]
fn a_link_is_kept_only_when_both_ends_are_in_the_pack() {
    let w = world();
    let r = rich(&w);
    let only_npc = PackSelection {
        entity_ids: vec![r.npc.clone()],
        map_ids: vec![],
    };
    let with_item = PackSelection {
        entity_ids: vec![r.npc.clone(), r.item.clone()],
        map_ids: vec![],
    };
    let links = |s: &PackSelection| {
        let path = pack_path(&w, "p.zip");
        export(&w.state, &meta(), s, &path).unwrap();
        json(&contents(&path), "entities.json")["links"]
            .as_array()
            .unwrap()
            .len()
    };

    assert_eq!(links(&only_npc), 0);
    assert_eq!(links(&with_item), 1);
}

#[rstest]
fn a_selected_map_brings_its_place_and_its_image() {
    let w = world();
    let r = rich(&w);
    let selection = PackSelection {
        entity_ids: vec![],
        map_ids: vec![r.map.clone()],
    };

    let preview = export_preview(&w.state, &selection).unwrap();

    assert_eq!(
        (
            preview.entities,
            preview.maps,
            preview.images,
            preview.added_places
        ),
        (1, 1, 1, 1)
    );
}

#[rstest]
fn a_map_whose_place_is_selected_adds_no_place() {
    let w = world();
    let r = rich(&w);
    let place = maps::get(&w.state, &r.map).unwrap().map.place_id;
    let selection = PackSelection {
        entity_ids: vec![place],
        map_ids: vec![r.map.clone()],
    };

    assert_eq!(
        export_preview(&w.state, &selection).unwrap().added_places,
        0
    );
}

#[rstest]
fn units_and_doors_left_behind_keep_what_they_can() {
    let w = world();
    let r = rich(&w);
    let place = maps::get(&w.state, &r.map).unwrap().map.place_id;
    let selection = PackSelection {
        entity_ids: vec![place],
        map_ids: vec![r.map.clone()],
    };
    let path = pack_path(&w, "p.zip");

    export(&w.state, &meta(), &selection, &path).unwrap();

    let files = contents(&path);
    let map_file = files.keys().find(|n| n.starts_with("maps/")).unwrap();
    let map = json(&files, map_file);
    assert_eq!(map["tokens"][0]["entity"], Value::Null);
    assert_eq!(map["tokens"][0]["label"], "Aria");
    let kinds: Vec<_> = map["pins"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p["kind"].clone())
        .collect();
    assert_eq!(kinds, ["pin", "pin"]);
    assert!(map["pins"][0]["entity"].is_null());
}

#[rstest]
#[case::unknown_entity(PackSelection { entity_ids: vec!["x".into()], map_ids: vec![] })]
#[case::unknown_map(PackSelection { entity_ids: vec![], map_ids: vec!["x".into()] })]
fn selecting_something_that_does_not_exist_fails(#[case] selection: PackSelection) {
    let w = world();

    let result = export_preview(&w.state, &selection);

    assert!(matches!(result, Err(AppError::NotFound(_))));
}

#[rstest]
#[case::no_name("", "1.0")]
#[case::no_version("Pack", "  ")]
#[case::long_name(&"n".repeat(121), "1.0")]
fn a_pack_needs_a_short_name_and_a_version(#[case] name: &str, #[case] version: &str) {
    let w = world();
    let meta = PackMeta {
        name: name.into(),
        version: version.into(),
        ..meta()
    };

    let result = export(&w.state, &meta, &everything(&w), &pack_path(&w, "p.zip"));

    assert!(matches!(result, Err(AppError::InvalidInput(_))));
}

#[rstest]
fn the_party_chest_and_the_system_are_exported_as_they_should() {
    let w = world();
    let mut item = input(EntityType::Item, "Chest gold");
    item.data = EntityData::Item(ItemData {
        in_party_chest: true,
        ..ItemData::default()
    });
    entities::create(&w.state, item).unwrap();
    let mut quest = input(EntityType::Quest, "Q");
    quest.data = EntityData::Quest(QuestData::default());
    entities::create(&w.state, quest).unwrap();

    let path = export_all(&w, "p.zip");

    let files = contents(&path);
    assert_eq!(json(&files, "manifest.json")["systemName"], "Generic");
    assert_eq!(json(&files, "manifest.json")["formatVersion"], 1);
    assert_eq!(
        json(&files, "entities.json")["entities"][1]["data"]["in_party_chest"],
        false
    );
}

#[rstest]
fn what_is_exported_can_always_be_imported_even_after_a_trash_and_restore() {
    let (a, b) = (world(), world());
    let first = make(&a, EntityType::Quest, "First");
    let next = quests::complete(&a.state, &first.id, Some("Second".into()))
        .unwrap()
        .unwrap();
    taleward_lib::commands::trash::trash(&a.state, &next.id).unwrap();
    let other = quests::complete(&a.state, &first.id, Some("Other".into()))
        .unwrap()
        .unwrap();
    taleward_lib::commands::trash::restore(&a.state, &next.id).unwrap();
    assert_ne!(other.id, next.id);

    let path = export_all(&a, "p.zip");

    let result = import(&b.state, &path).unwrap();
    assert_eq!(result.entities, 3);
    let links = json(&contents(&path), "entities.json")["links"]
        .as_array()
        .unwrap()
        .len();
    assert_eq!(links, 1);
}

#[rstest]
fn a_mention_of_a_trashed_entry_becomes_its_name_and_nothing_else_of_it_is_exported() {
    let w = world();
    let (aria, gone) = (
        make(&w, EntityType::Npc, "Aria"),
        make(&w, EntityType::Npc, "Borin"),
    );
    with_body(&w, &aria.id, &gone.id);
    taleward_lib::commands::trash::trash(&w.state, &gone.id).unwrap();

    let path = export_all(&w, "p.zip");

    let files = contents(&path);
    let entities = json(&files, "entities.json");
    assert_eq!(entities["entities"].as_array().unwrap().len(), 1);
    assert_eq!(
        entities["entities"][0]["body"]["content"][0]["content"][1]["text"],
        "Borin"
    );
}

#[rstest]
fn an_image_file_that_is_gone_is_named_in_the_error() {
    let w = world();
    let mut item = input(EntityType::Item, "Lantern");
    item.image_asset_id = Some(image_asset(&w, 20, 20, 5));
    entities::create(&w.state, item).unwrap();
    for file in std::fs::read_dir(w.dir.path().join("Saga/assets"))
        .unwrap()
        .flatten()
    {
        if file.path().is_file() {
            std::fs::remove_file(file.path()).unwrap();
        }
    }

    let result = export(&w.state, &meta(), &everything(&w), &pack_path(&w, "p.zip"));

    assert!(matches!(result, Err(AppError::NotFound(m)) if m.contains("assets/")));
}
