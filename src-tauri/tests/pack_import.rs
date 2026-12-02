mod common;

use common::*;
use image::{ImageFormat, RgbImage};
use rstest::{fixture, rstest};
use sha2::{Digest, Sha256};
use std::io::Cursor;
use taleward_lib::archive::{self, Entry};
use taleward_lib::commands::packs::{import, import_preview};
use taleward_lib::commands::{entities, maps};
use taleward_lib::domain::calendar::GameTime;
use taleward_lib::domain::entity::{
    BoxColor, Doc, EntityData, EntityType, ItemData, JournalData, JournalDate, NpcData, Objective,
    PlaceData, PlaceKind, QuestData,
};
use taleward_lib::domain::map::{Alignment, Grid, MapKind, PinKind, Rect};
use taleward_lib::domain::pack::{
    Manifest, PackArea, PackEntities, PackEntity, PackLink, PackLinkKind, PackMap, PackPin,
    PackToken, PACK_FORMAT, PACK_FORMAT_VERSION,
};
use taleward_lib::error::AppError;
use taleward_lib::undo::undo;

/// The files of a pack, ready to be changed before they are written.
#[derive(Clone)]
struct Parts {
    manifest: Manifest,
    entities: PackEntities,
    maps: Vec<PackMap>,
    images: Vec<(String, Vec<u8>)>,
    /// Replaces or adds a raw file after the typed ones are serialized.
    raw: Vec<(String, Option<Vec<u8>>)>,
}

fn png(shade: u8) -> (String, Vec<u8>) {
    let mut bytes = Vec::new();
    RgbImage::from_pixel(32, 32, image::Rgb([shade, 1, 2]))
        .write_to(&mut Cursor::new(&mut bytes), ImageFormat::Png)
        .unwrap();
    (image_name(&bytes, "png"), bytes)
}

fn image_name(bytes: &[u8], ext: &str) -> String {
    let sha: String = Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    format!("{sha}.{ext}")
}

fn entity(id: &str, name: &str, data: EntityData) -> PackEntity {
    PackEntity {
        id: id.into(),
        name: name.into(),
        image: None,
        body: None,
        data,
    }
}

fn npc(id: &str) -> PackEntity {
    entity(id, "Aria", EntityData::Npc(NpcData::default()))
}

fn place(id: &str) -> PackEntity {
    let data = EntityData::Place(PlaceData {
        place_kind: PlaceKind::Standard,
    });
    entity(id, "Cellar", data)
}

fn link(from: &str, to: &str, kind: PackLinkKind) -> PackLink {
    PackLink {
        from: from.into(),
        to: to.into(),
        kind,
        role: None,
        sort: 0.0,
    }
}

fn mention(id: &str) -> Doc {
    serde_json::from_value(
        serde_json::json!({"type":"doc","content":[{"type":"paragraph",
        "content":[{"type":"mention","attrs":{"id":id}}]}]}),
    )
    .unwrap()
}

fn map(id: &str, place: &str, image: &str) -> PackMap {
    PackMap {
        id: id.into(),
        place: place.into(),
        kind: MapKind::Interactive,
        is_combat: false,
        image: image.into(),
        grid: Grid::default(),
        tokens: vec![PackToken {
            id: "t1".into(),
            entity: Some("n1".into()),
            label: None,
            x: 1.0,
            y: 2.0,
            size: 1,
            alignment: Alignment::Enemy,
            hidden: false,
        }],
        pins: vec![PackPin {
            id: "p1".into(),
            kind: PinKind::Pin,
            x: 3.0,
            y: 4.0,
            color: BoxColor::Teal,
            label: None,
            body: None,
            entity: None,
            map: None,
            icon: None,
            scale: 1.0,
            hidden: false,
        }],
        areas: vec![PackArea {
            id: "a1".into(),
            rect: Rect {
                x: 0.0,
                y: 0.0,
                w: 5.0,
                h: 5.0,
            },
            body: None,
        }],
    }
}

/// A valid pack: an NPC, a place with a map holding a token, a pin and an area.
#[fixture]
fn parts() -> Parts {
    let (name, bytes) = png(7);
    Parts {
        manifest: Manifest {
            format: PACK_FORMAT.into(),
            format_version: PACK_FORMAT_VERSION,
            name: "Hostile".into(),
            version: "1".into(),
            author: String::new(),
            license: String::new(),
            system_name: Some("D&D 5e".into()),
        },
        entities: PackEntities {
            entities: vec![npc("n1"), place("pl")],
            links: vec![],
        },
        maps: vec![map("m1", "pl", &name)],
        images: vec![(name, bytes)],
        raw: vec![],
    }
}

fn pretty<T: serde::Serialize>(value: &T) -> Vec<u8> {
    serde_json::to_vec(value).unwrap()
}

/// Writes the pack as a zip and returns its path.
fn write(w: &World, parts: &Parts) -> String {
    let mut files = vec![
        ("manifest.json".to_string(), Some(pretty(&parts.manifest))),
        ("entities.json".to_string(), Some(pretty(&parts.entities))),
    ];
    files.extend(
        parts
            .maps
            .iter()
            .map(|m| (format!("maps/{}.json", m.id), Some(pretty(m)))),
    );
    files.extend(
        parts
            .images
            .iter()
            .map(|(n, b)| (format!("images/{n}"), Some(b.clone()))),
    );
    for (name, bytes) in &parts.raw {
        files.retain(|(n, _)| n != name);
        files.push((name.clone(), bytes.clone()));
    }
    let entries: Vec<Entry> = files
        .into_iter()
        .filter_map(|(n, b)| Some(Entry::Bytes(n, b?)))
        .collect();
    let path = w.dir.path().join("pack.zip");
    archive::write(&path, &entries).unwrap();
    path.to_str().unwrap().into()
}

fn import_parts(
    w: &World,
    parts: &Parts,
) -> Result<taleward_lib::domain::pack::PackImportResult, AppError> {
    import(&w.state, &write(w, parts))
}

fn invalid(result: Result<impl std::fmt::Debug, AppError>) -> bool {
    matches!(result, Err(AppError::InvalidPack(_)))
}

fn raw(parts: &mut Parts, name: &str, bytes: &[u8]) {
    parts.raw.push((name.into(), Some(bytes.to_vec())));
}

#[rstest]
#[case::duplicate_entity_id(|p: &mut Parts| p.entities.entities[1].id = "n1".into())]
#[case::empty_entity_name(|p: &mut Parts| p.entities.entities[0].name = " ".into())]
#[case::missing_entity_image(|p: &mut Parts| p.entities.entities[0].image = Some("x.png".into()))]
#[case::dangling_mention(|p: &mut Parts| p.entities.entities[0].body = Some(mention("zzz")))]
#[case::negative_item_value(|p: &mut Parts| p.entities.entities.push(entity("i", "Gem", EntityData::Item(ItemData { value: Some(-1.0), ..ItemData::default() }))))]
#[case::duplicate_objective_ids(|p: &mut Parts| {
    let objective = |text: &str| Objective { id: "o".into(), text: text.into(), done: false };
    let quest = QuestData { objectives: vec![objective("a"), objective("b")], ..QuestData::default() };
    p.entities.entities.push(entity("q", "Quest", EntityData::Quest(quest)));
})]
#[case::unknown_text_element(|p: &mut Parts| p.entities.entities[0].body = Some(serde_json::from_value(serde_json::json!({"type":"doc","content":[{"type":"table"}]})).unwrap()))]
#[case::text_with_a_wrong_root(|p: &mut Parts| p.entities.entities[0].body = Some(serde_json::from_value(serde_json::json!({"type":"paragraph"})).unwrap()))]
#[case::long_license(|p: &mut Parts| p.manifest.license = "l".repeat(121))]
#[case::long_entity_id(|p: &mut Parts| p.entities.entities[0].id = "i".repeat(65))]
#[case::unused_image(|p: &mut Parts| { let (n, b) = png(99); p.images.push((n, b)); })]
#[case::empty_pack_name(|p: &mut Parts| p.manifest.name = "  ".into())]
#[case::link_to_nothing(|p: &mut Parts| p.entities.links.push(link("n1", "zzz", PackLinkKind::HasItem)))]
#[case::link_between_wrong_types(|p: &mut Parts| p.entities.links.push(link("n1", "pl", PackLinkKind::HasItem)))]
#[case::link_to_itself(|p: &mut Parts| p.entities.links.push(link("pl", "pl", PackLinkKind::LocatedIn)))]
#[case::repeated_link(|p: &mut Parts| {
    p.entities.entities.push(entity("f", "Guild", EntityData::Faction(Default::default())));
    p.entities.links.extend([link("n1", "f", PackLinkKind::MemberOf), link("n1", "f", PackLinkKind::MemberOf)]);
})]
#[case::relation_without_a_kind(|p: &mut Parts| {
    p.entities.entities.extend([entity("f", "A", EntityData::Faction(Default::default())), entity("g", "B", EntityData::Faction(Default::default()))]);
    p.entities.links.push(link("f", "g", PackLinkKind::FactionRelation));
})]
#[case::place_inside_two_places(|p: &mut Parts| {
    p.entities.entities.extend([place("a"), place("b")]);
    p.entities.links.extend([link("pl", "a", PackLinkKind::LocatedIn), link("pl", "b", PackLinkKind::LocatedIn)]);
})]
#[case::places_inside_each_other(|p: &mut Parts| {
    p.entities.entities.push(place("a"));
    p.entities.links.extend([link("pl", "a", PackLinkKind::LocatedIn), link("a", "pl", PackLinkKind::LocatedIn)]);
})]
#[case::quest_followed_twice(|p: &mut Parts| {
    let quest = |id: &str| entity(id, id, EntityData::Quest(QuestData::default()));
    p.entities.entities.extend([quest("a"), quest("b"), quest("c")]);
    p.entities.links.extend([link("b", "a", PackLinkKind::Follows), link("c", "a", PackLinkKind::Follows)]);
})]
#[case::map_on_a_missing_place(|p: &mut Parts| p.maps[0].place = "zzz".into())]
#[case::map_on_an_npc(|p: &mut Parts| p.maps[0].place = "n1".into())]
#[case::two_maps_on_one_place(|p: &mut Parts| { let mut m = p.maps[0].clone(); m.id = "m2".into(); p.maps.push(m); })]
#[case::map_without_its_image(|p: &mut Parts| p.maps[0].image = "x.png".into())]
#[case::combat_world_map(|p: &mut Parts| { p.maps[0].kind = MapKind::World; p.maps[0].is_combat = true; })]
#[case::flat_grid(|p: &mut Parts| p.maps[0].grid.size = 0.0)]
#[case::huge_token(|p: &mut Parts| p.maps[0].tokens[0].size = 9)]
#[case::token_of_nothing(|p: &mut Parts| p.maps[0].tokens[0].entity = Some("zzz".into()))]
#[case::repeated_token_id(|p: &mut Parts| { let t = p.maps[0].tokens[0].clone(); p.maps[0].tokens.push(t); })]
#[case::invisible_pin(|p: &mut Parts| p.maps[0].pins[0].scale = 0.0)]
#[case::pin_of_nothing(|p: &mut Parts| p.maps[0].pins[0].entity = Some("zzz".into()))]
#[case::pin_mentioning_nothing(|p: &mut Parts| p.maps[0].pins[0].body = Some(mention("zzz")))]
#[case::pin_to_a_missing_map(|p: &mut Parts| p.maps[0].pins[0].map = Some("zzz".into()))]
#[case::door_to_its_own_map(|p: &mut Parts| { p.maps[0].pins[0].kind = PinKind::Link; p.maps[0].pins[0].map = Some("m1".into()); })]
#[case::empty_area(|p: &mut Parts| p.maps[0].areas[0].rect.w = 0.0)]
fn a_hostile_pack_is_refused_and_the_campaign_is_left_alone(
    parts: Parts,
    #[case] spoil: fn(&mut Parts),
) {
    let w = world();
    let mut parts = parts;
    spoil(&mut parts);
    let before = snapshot(&w.state);

    let result = import_parts(&w, &parts);

    assert!(invalid(result));
    assert_same_snapshot(&snapshot(&w.state), &before, "the campaign changed");
}

#[rstest]
#[case::not_json("entities.json", b"{".as_slice())]
#[case::wrong_shape("entities.json", br#"{"entities":5}"#.as_slice())]
#[case::unknown_field("manifest.json", br#"{"format":"taleward-pack","formatVersion":1,"name":"x","version":"1","author":"","license":"","systemName":null,"extra":1}"#.as_slice())]
#[case::another_format("manifest.json", br#"{"format":"zip","formatVersion":1}"#.as_slice())]
#[case::a_newer_version("manifest.json", br#"{"format":"taleward-pack","formatVersion":2,"future":true}"#.as_slice())]
#[case::an_unknown_version("manifest.json", br#"{"format":"taleward-pack","formatVersion":"one"}"#.as_slice())]
#[case::an_unexpected_file("notes.txt", b"hi".as_slice())]
#[case::a_stray_folder("other/entities.json", b"{}".as_slice())]
#[case::a_badly_named_map("maps/a b.json", b"{}".as_slice())]
#[case::a_map_in_the_wrong_file("maps/other.json", br#"{"id":"m1"}"#.as_slice())]
#[case::an_odd_image_name("images/x.png", b"png".as_slice())]
fn a_pack_with_bad_files_is_refused(parts: Parts, #[case] name: &str, #[case] bytes: &[u8]) {
    let w = world();
    let mut parts = parts;
    raw(&mut parts, name, bytes);
    let before = snapshot(&w.state);

    let result = import_parts(&w, &parts);

    assert!(invalid(result));
    assert_same_snapshot(&snapshot(&w.state), &before, "the campaign changed");
}

#[rstest]
#[case::manifest("manifest.json")]
#[case::entities("entities.json")]
fn a_pack_missing_a_main_file_is_refused(parts: Parts, #[case] name: &str) {
    let w = world();
    let mut parts = parts;
    parts.raw.push((name.into(), None));

    assert!(invalid(import_parts(&w, &parts)));
}

#[rstest]
#[case::wrong_hash(png(1).1, true)]
#[case::not_an_image(b"not an image".to_vec(), false)]
fn an_image_must_be_what_its_name_says(
    parts: Parts,
    #[case] bytes: Vec<u8>,
    #[case] keep_name_of_other_bytes: bool,
) {
    let w = world();
    let mut parts = parts;
    let name = if keep_name_of_other_bytes {
        parts.images[0].0.clone()
    } else {
        image_name(&bytes, "png")
    };
    parts.maps[0].image = name.clone();
    parts.images = vec![(name, bytes)];
    let before = snapshot(&w.state);

    let result = import_parts(&w, &parts);

    assert!(invalid(result));
    assert_same_snapshot(&snapshot(&w.state), &before, "the campaign changed");
}

#[rstest]
fn a_file_that_is_not_a_zip_is_not_a_pack() {
    let w = world();
    let path = w.dir.path().join("pack.zip");
    std::fs::write(&path, b"plain text").unwrap();

    let result = import(&w.state, path.to_str().unwrap());

    assert!(matches!(result, Err(AppError::InvalidArchive(_))));
}

#[rstest]
fn a_valid_pack_imports_and_names_its_place_and_places_its_map(parts: Parts) {
    let w = world();

    let result = import_parts(&w, &parts).unwrap();

    assert_eq!((result.entities, result.maps), (2, 1));
    let map = &maps::list(&w.state).unwrap()[0];
    let place = entities::get(&w.state, &map.place_id).unwrap();
    assert_eq!(place.name, "Cellar");
    assert_eq!(
        place.data,
        EntityData::Place(PlaceData {
            place_kind: PlaceKind::Map
        })
    );
    let detail = maps::get(&w.state, &map.id).unwrap();
    assert_eq!(
        (detail.tokens.len(), detail.pins.len(), detail.areas.len()),
        (1, 1, 1)
    );
    assert!(detail.tokens[0].entity_id.is_some());
    assert!(detail.map.folder_id.is_some());
}

#[rstest]
fn a_game_date_outside_the_calendar_becomes_the_current_time(parts: Parts) {
    let w = world();
    let mut parts = parts;
    let odd = GameTime {
        month: 13,
        ..GameTime::start()
    };
    let journal = JournalData {
        date: JournalDate::Game(odd),
    };
    parts
        .entities
        .entities
        .push(entity("j", "Day", EntityData::Journal(journal)));

    import_parts(&w, &parts).unwrap();

    let found = entities::list(&w.state, EntityType::Journal, None, true).unwrap();
    let EntityData::Journal(data) = &found[0].data else {
        panic!("not a journal");
    };
    assert_eq!(data.date, JournalDate::Game(GameTime::start()));
}

#[rstest]
fn the_party_chest_and_the_inner_ids_start_fresh(parts: Parts) {
    let w = world();
    let mut parts = parts;
    let quest = QuestData {
        objectives: vec![Objective {
            id: "o1".into(),
            text: "Go".into(),
            done: true,
        }],
        ..QuestData::default()
    };
    let chest = ItemData {
        in_party_chest: true,
        ..ItemData::default()
    };
    parts.entities.entities.extend([
        entity("q", "Quest", EntityData::Quest(quest)),
        entity("i", "Gem", EntityData::Item(chest)),
    ]);

    import_parts(&w, &parts).unwrap();

    let gem = &entities::list(&w.state, EntityType::Item, None, true).unwrap()[0];
    assert_eq!(gem.data, EntityData::Item(ItemData::default()));
    let found = entities::list(&w.state, EntityType::Quest, None, true).unwrap();
    let EntityData::Quest(data) = &found[0].data else {
        panic!("not a quest");
    };
    assert_ne!(data.objectives[0].id, "o1");
    assert!(data.objectives[0].done);
}

#[rstest]
fn an_item_with_a_rarity_the_campaign_does_not_know_is_imported_with_it(parts: Parts) {
    let w = world();
    let mut parts = parts;
    let lamp = ItemData {
        rarity: Some("mythic".into()),
        ..ItemData::default()
    };
    parts
        .entities
        .entities
        .push(entity("i", "Lamp", EntityData::Item(lamp.clone())));

    import_parts(&w, &parts).unwrap();

    let found = entities::list(&w.state, EntityType::Item, None, true).unwrap();
    assert_eq!(found[0].data, EntityData::Item(lamp));
}

fn with_world(mut parts: Parts, extra: bool) -> Parts {
    parts.maps[0].kind = MapKind::World;
    if extra {
        let (name, bytes) = png(9);
        parts.entities.entities.push(place("pl2"));
        let mut second = map("m2", "pl2", &name);
        second.kind = MapKind::World;
        parts.maps.push(second);
        parts.images.push((name, bytes));
    }
    parts
}

fn kinds(w: &World) -> Vec<MapKind> {
    let mut kinds: Vec<_> = maps::list(&w.state)
        .unwrap()
        .into_iter()
        .map(|m| m.kind)
        .collect();
    kinds.sort_by_key(|k| *k == MapKind::World);
    kinds
}

#[rstest]
#[case::the_first_is_kept(false, vec![MapKind::World])]
#[case::an_extra_one_is_not(true, vec![MapKind::Interactive, MapKind::World])]
fn a_pack_brings_at_most_one_world_map(
    parts: Parts,
    #[case] extra: bool,
    #[case] expected: Vec<MapKind>,
) {
    let w = world();

    import_parts(&w, &with_world(parts, extra)).unwrap();

    assert_eq!(kinds(&w), expected);
}

#[rstest]
fn a_world_map_becomes_ordinary_when_the_campaign_has_one(parts: Parts) {
    let w = world();
    let existing = maps::create(&w.state, map_input(&image_asset(&w, 50, 50, 3), "Old")).unwrap();
    let update = taleward_lib::domain::map::MapUpdate {
        name: "Old".into(),
        kind: MapKind::World,
        is_combat: false,
        folder_id: None,
    };
    maps::update(&w.state, &existing.id, update).unwrap();
    let path = write(&w, &with_world(parts, false));

    let preview = import_preview(&w.state, &path).unwrap();
    import(&w.state, &path).unwrap();

    assert!(preview.world_map_becomes_interactive);
    assert_eq!(kinds(&w), vec![MapKind::Interactive, MapKind::World]);
}

#[rstest]
fn the_preview_counts_what_the_pack_holds(parts: Parts) {
    let w = world();
    let path = write(&w, &parts);

    let preview = import_preview(&w.state, &path).unwrap();

    let counts: Vec<_> = preview
        .counts
        .iter()
        .map(|c| (c.entity_type, c.count))
        .collect();
    assert_eq!(counts, [(EntityType::Npc, 1), (EntityType::Place, 1)]);
    assert_eq!((preview.maps, preview.images), (1, 1));
    assert_eq!(preview.meta.name, "Hostile");
    assert_eq!(preview.system_name.as_deref(), Some("D&D 5e"));
    assert_eq!(preview.campaign_system, "Generic");
    assert!(!preview.world_map_becomes_interactive);
}

#[rstest]
fn the_preview_does_not_change_the_campaign(parts: Parts) {
    let w = world();
    let path = write(&w, &parts);
    let before = snapshot(&w.state);

    import_preview(&w.state, &path).unwrap();

    assert_same_snapshot(&snapshot(&w.state), &before, "the preview wrote");
}

#[rstest]
fn the_import_checks_the_pack_again_whatever_the_preview_said(parts: Parts) {
    let w = world();
    let path = write(&w, &parts);
    import_preview(&w.state, &path).unwrap();
    let mut spoiled = parts;
    spoiled.maps[0].tokens[0].size = 9;
    let other = write(&w, &spoiled);

    assert!(invalid(import(&w.state, &other)));
}

#[rstest]
fn a_pack_without_a_map_or_image_imports_as_one_undo_step(parts: Parts) {
    let w = world();
    let mut parts = parts;
    parts.maps.clear();
    parts.images.clear();

    assert_undoable(&w, || {
        import_parts(&w, &parts).unwrap();
    });

    assert!(undo(&w.state).unwrap());
    assert!(maps::list(&w.state).unwrap().is_empty());
}

#[rstest]
fn a_step_of_an_import_refuses_to_run_in_another_campaign() {
    let (a, b) = (world(), world());
    let who = taleward_lib::commands::assets::identity(&a.state).unwrap();

    let same = taleward_lib::commands::assets::locked(&a.state, &who, |_| Ok(()));
    let other = taleward_lib::commands::assets::locked(&b.state, &who, |_| Ok(()));

    assert!(same.is_ok());
    assert!(matches!(other, Err(AppError::InvalidInput(_))));
}

fn named_image(bytes: Vec<u8>, ext: &str) -> (String, Vec<u8>) {
    (image_name(&bytes, ext), bytes)
}

#[rstest]
#[case::png_named_jpg(named_image(png(7).1, "jpg"))]
#[case::too_wide(named_image(blank(20_001, 1), "png"))]
#[case::too_many_pixels(named_image(blank(15_000, 15_000), "png"))]
fn an_image_that_is_not_what_it_claims_is_refused(parts: Parts, #[case] image: (String, Vec<u8>)) {
    let w = world();
    let mut parts = parts;
    parts.maps[0].image = image.0.clone();
    parts.images = vec![image];

    assert!(invalid(import_parts(&w, &parts)));
}

fn blank(width: u32, height: u32) -> Vec<u8> {
    let mut bytes = Vec::new();
    image::GrayImage::new(width, height)
        .write_to(&mut Cursor::new(&mut bytes), ImageFormat::Png)
        .unwrap();
    bytes
}

#[rstest]
fn a_very_long_chain_of_places_is_checked_without_trouble(parts: Parts) {
    let w = world();
    let mut parts = parts;
    let count = 20_000;
    for n in 0..count {
        parts.entities.entities.push(place(&format!("c{n}")));
    }
    for n in 1..count {
        let (from, to) = (format!("c{n}"), format!("c{}", n - 1));
        parts
            .entities
            .links
            .push(link(&from, &to, PackLinkKind::LocatedIn));
    }
    let path = write(&w, &parts);

    let preview = import_preview(&w.state, &path).unwrap();

    let places = preview
        .counts
        .iter()
        .find(|c| c.entity_type == EntityType::Place);
    assert_eq!(places.map(|c| c.count), Some(count + 1));
}

#[rstest]
fn a_chain_that_closes_on_itself_is_refused_however_long(parts: Parts) {
    let w = world();
    let mut parts = parts;
    for n in 0..1000 {
        parts.entities.entities.push(place(&format!("c{n}")));
        let (from, to) = (format!("c{n}"), format!("c{}", (n + 1) % 1000));
        parts
            .entities
            .links
            .push(link(&from, &to, PackLinkKind::LocatedIn));
    }

    assert!(invalid(import_parts(&w, &parts)));
}
