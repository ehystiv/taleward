mod common;

use common::{
    folder, image_asset, input, make, make_in, make_map, pin_input, snapshot, world, World,
};
use rstest::rstest;
use rusqlite::Connection;
use serde_json::json;
use std::collections::BTreeMap;
use std::fs;
use std::io::Write;
use std::path::Path;
use taleward_lib::archive::{Archive, CAMPAIGN_LIMITS};
use taleward_lib::commands::campaign::{create_campaign, current, rename_to, with_open, AppState};
use taleward_lib::commands::settings::{recent_campaigns, SettingsFile};
use taleward_lib::commands::systems::LibraryDir;
use taleward_lib::commands::transfer::{
    export_campaign_zip, export_markdown, export_zip, import_campaign_zip, import_zip, markdown,
};
use taleward_lib::commands::{
    entities, events, factions, fog, guided, map_items, notes, places, quests, scratchpad, trash,
};
use taleward_lib::domain::calendar::GameTime;
use taleward_lib::domain::entity::{
    BoxColor, Doc, EntityData, EntityLink, EntityType, ExtraBox, ItemData, JournalData,
    JournalDate, LinkKind, NpcData, Objective, QuestData, RelationKind, SpellData, SpellKind,
    StatValue,
};
use taleward_lib::domain::fog::FogMode;
use taleward_lib::domain::guided::{Antagonist, GuidedStep, StepText};
use taleward_lib::domain::map::{AreaInput, PinKind, Rect};
use taleward_lib::domain::settings::Locale;
use taleward_lib::error::AppError;
use tauri::test::mock_app;
use tauri::Manager;
use tempfile::TempDir;
use zip::write::SimpleFileOptions;
use zip::ZipWriter;

fn text(path: &Path) -> String {
    path.to_str().unwrap().to_owned()
}

fn doc(content: serde_json::Value) -> Doc {
    serde_json::from_value(json!({"type":"doc","content":content})).unwrap()
}

fn paragraph(parts: serde_json::Value) -> serde_json::Value {
    json!({"type":"paragraph","content":parts})
}

fn mention(id: &str) -> serde_json::Value {
    json!({"type":"mention","attrs":{"id":id}})
}

/// Every file under `dir` by relative path, `backups/` left out.
fn files(dir: &Path) -> BTreeMap<String, Vec<u8>> {
    fn walk(root: &Path, dir: &Path, out: &mut BTreeMap<String, Vec<u8>>) {
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                walk(root, &path, out);
            } else {
                let rel = path.strip_prefix(root).unwrap();
                out.insert(
                    rel.to_string_lossy().replace('\\', "/"),
                    fs::read(&path).unwrap(),
                );
            }
        }
    }
    let mut out = BTreeMap::new();
    walk(dir, dir, &mut out);
    out.retain(|name, _| !name.starts_with("backups/"));
    out
}

fn names_in(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    names.sort();
    names
}

fn zip_names(zip: &Path) -> Vec<String> {
    Archive::open(zip, CAMPAIGN_LIMITS)
        .unwrap()
        .entries()
        .to_vec()
}

/// A campaign with an image, a map with fog, a pin and an event.
fn furnish(w: &World) {
    let map = make_map(w, "Harbor");
    fog::paint_all(&w.state, &map.id, FogMode::Cover).unwrap();
    let mut pin = pin_input(PinKind::Pin);
    pin.label = Some("Gate".into());
    map_items::insert_pin(&w.state, &map.id, pin).unwrap();
    events::create(&w.state, common::event_input("Storm")).unwrap();
    let mut aria = input(EntityType::Npc, "Aria");
    aria.image_asset_id = Some(image_asset(w, 50, 50, 2));
    entities::create(&w.state, aria).unwrap();
}

/// The bytes of the exported database, for hand-made archives.
fn good_database(w: &World) -> Vec<u8> {
    let zip = w.dir.path().join("good.zip");
    export_zip(&w.state, &text(&zip)).unwrap();
    Archive::open(&zip, CAMPAIGN_LIMITS)
        .unwrap()
        .read_entry("campaign.sqlite", 1 << 30)
        .unwrap()
}

/// The database after `change` ran on it.
fn changed_database(bytes: &[u8], change: impl FnOnce(&Connection)) -> Vec<u8> {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("db.sqlite");
    fs::write(&path, bytes).unwrap();
    let conn = Connection::open(&path).unwrap();
    change(&conn);
    drop(conn);
    fs::read(path).unwrap()
}

fn hand_zip(dir: &Path, entries: &[(&str, &[u8])]) -> String {
    let path = dir.join("hand.zip");
    let mut zip = ZipWriter::new(fs::File::create(&path).unwrap());
    for (name, data) in entries {
        zip.start_file(*name, SimpleFileOptions::default()).unwrap();
        zip.write_all(data).unwrap();
    }
    zip.finish().unwrap();
    text(&path)
}

fn parent() -> TempDir {
    tempfile::tempdir().unwrap()
}

#[rstest]
fn a_campaign_survives_a_round_trip_through_a_zip(world: World) {
    furnish(&world);
    let zip = world.dir.path().join("saga.zip");
    let other = AppState::default();
    let target = parent();

    export_zip(&world.state, &text(&zip)).unwrap();
    let imported = import_zip(&other, &text(&zip), &text(target.path())).unwrap();

    assert_eq!(snapshot(&other), snapshot(&world.state));
    let folder = target.path().join("Saga");
    assert_eq!(imported.folder, text(&folder.canonicalize().unwrap()));
    assert!(files(&folder).keys().any(|k| k.starts_with("assets/fog/")));
    assert!(folder.join("backups").is_dir());
    let without_database = |mut all: BTreeMap<String, Vec<u8>>| {
        all.remove("campaign.sqlite");
        all
    };
    assert_eq!(
        without_database(files(&folder)),
        without_database(files(Path::new(&world.campaign_dir())))
    );
}

#[rstest]
fn export_leaves_out_backups_and_temporary_files(world: World) {
    furnish(&world);
    let root = world.dir.path().join("Saga");
    fs::write(root.join("backups/old.zip"), b"x").unwrap();
    for junk in ["a.png.part", "b.tmp", ".DS_Store"] {
        fs::write(root.join("assets").join(junk), b"x").unwrap();
    }
    let zip = world.dir.path().join("saga.zip");

    export_zip(&world.state, &text(&zip)).unwrap();

    let names = zip_names(&zip);
    assert!(names.contains(&"campaign.sqlite".to_string()));
    assert!(names
        .iter()
        .all(|n| n == "campaign.sqlite" || n.starts_with("assets/")));
    assert!(!names
        .iter()
        .any(|n| n.contains("part") || n.contains("tmp") || n.contains("DS_Store")));
}

#[rstest]
#[case::assets("Saga/assets")]
#[case::backups("Saga/backups")]
#[case::campaign_root("Saga")]
fn export_refuses_a_destination_inside_the_campaign(world: World, #[case] inside: &str) {
    let zip = world.dir.path().join(inside).join("saga.zip");

    let result = export_zip(&world.state, &text(&zip));

    assert!(matches!(result, Err(AppError::InvalidInput(_))));
    assert!(!zip.exists());
}

#[test]
fn export_needs_an_open_campaign() {
    let dir = parent();

    let result = export_zip(&AppState::default(), &text(&dir.path().join("a.zip")));

    assert_eq!(result.unwrap_err(), AppError::NoCampaignOpen);
}

#[rstest]
#[case::wrapped_in_a_folder("Saga/")]
#[case::at_the_top("")]
fn import_accepts_a_hand_made_archive(world: World, #[case] prefix: &str) {
    let db = good_database(&world);
    let db_name = format!("{prefix}campaign.sqlite");
    let backup = format!("{prefix}backups/old.zip");
    let asset = format!("{prefix}assets/a.png");
    let zip = hand_zip(
        world.dir.path(),
        &[
            (&db_name, &db),
            (&asset, b"png"),
            (&backup, b"old"),
            ("__MACOSX/._x", b"junk"),
            (".DS_Store", b"junk"),
        ],
    );
    let target = parent();

    import_zip(&AppState::default(), &zip, &text(target.path())).unwrap();

    let folder = target.path().join("Saga");
    assert_eq!(names_in(target.path()), ["Saga"]);
    assert_eq!(names_in(&folder), ["assets", "backups", "campaign.sqlite"]);
    assert_eq!(fs::read(folder.join("assets/a.png")).unwrap(), b"png");
    // Only the automatic backup of the first opening.
    let backups = names_in(&folder.join("backups"));
    assert_eq!(backups.len(), 1);
    assert!(backups[0].ends_with("-automatic.zip"));
}

#[rstest]
#[case::extra_file(&["campaign.sqlite", "notes.txt"])]
#[case::no_database(&["assets/a.png"])]
#[case::escaping_path(&["campaign.sqlite", "../evil"])]
#[case::two_campaigns(&["a/campaign.sqlite", "b/campaign.sqlite"])]
fn import_refuses_other_content(world: World, #[case] entries: &[&str]) {
    let db = good_database(&world);
    let list: Vec<(&str, &[u8])> = entries
        .iter()
        .map(|n| {
            (
                *n,
                if n.ends_with("sqlite") {
                    db.as_slice()
                } else {
                    b"x".as_slice()
                },
            )
        })
        .collect();
    let zip = hand_zip(world.dir.path(), &list);

    assert_refused(&world, &zip, |e| matches!(e, AppError::InvalidArchive(_)));
}

const SAFE_SHA: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

fn asset_row(sha: &str, file_name: &str) -> String {
    format!(
        "INSERT INTO assets (id, sha256, file_name, mime, created_at)
         VALUES ('x', '{sha}', '{file_name}', 'image/png', 'now')"
    )
}

#[rstest]
#[case::newer_schema("PRAGMA user_version = 999".to_string())]
#[case::asset_outside_the_folder(asset_row(SAFE_SHA, "../escape.png"))]
#[case::absolute_asset(asset_row(SAFE_SHA, "/etc/passwd"))]
#[case::asset_with_parent(asset_row(SAFE_SHA, "assets/../../x.png"))]
#[case::windows_drive(asset_row(SAFE_SHA, "C:\\x.png"))]
#[case::hash_that_is_a_path(asset_row("../../evil", "assets/a.png"))]
#[case::uppercase_hash(asset_row(&SAFE_SHA.to_uppercase(), "assets/a.png"))]
#[case::map_id_that_is_a_path("UPDATE maps SET id = '../../evil'".to_string())]
#[case::trigger("CREATE TRIGGER evil AFTER INSERT ON links BEGIN DELETE FROM entities; END".to_string())]
#[case::view("CREATE VIEW leak AS SELECT * FROM entities".to_string())]
#[case::extra_table("CREATE TABLE extra (a)".to_string())]
#[case::missing_table("DROP TABLE scratchpad".to_string())]
fn import_refuses_a_database_it_cannot_trust(world: World, #[case] sql: String) {
    make_map(&world, "Harbor");
    let db = changed_database(&good_database(&world), |conn| {
        conn.execute_batch(&sql).unwrap();
    });
    let zip = hand_zip(world.dir.path(), &[("campaign.sqlite", &db)]);

    assert_refused(&world, &zip, |e| matches!(e, AppError::InvalidArchive(_)));
}

#[rstest]
fn import_refuses_a_damaged_database(world: World) {
    let zip = hand_zip(world.dir.path(), &[("campaign.sqlite", &[b'x'; 3000])]);

    assert_refused(&world, &zip, |e| matches!(e, AppError::InvalidArchive(_)));
}

#[rstest]
fn import_refuses_a_database_without_a_campaign(world: World) {
    let empty = changed_database(&good_database(&world), |conn| {
        conn.execute("DELETE FROM campaign", []).unwrap();
    });
    let zip = hand_zip(world.dir.path(), &[("campaign.sqlite", &empty)]);

    assert_refused(&world, &zip, |e| matches!(e, AppError::InvalidArchive(_)));
}

/// The import fails, leaves nothing in the target folder and keeps the open campaign as it was.
fn assert_refused(world: &World, zip: &str, expected: impl Fn(&AppError) -> bool) {
    let target = parent();
    let before = snapshot(&world.state);

    let error = import_zip(&world.state, zip, &text(target.path())).unwrap_err();

    assert!(expected(&error), "{error:?}");
    assert!(names_in(target.path()).is_empty());
    assert_eq!(snapshot(&world.state), before);
}

#[rstest]
fn import_into_a_missing_folder_fails_cleanly(world: World) {
    let zip = world.dir.path().join("saga.zip");
    export_zip(&world.state, &text(&zip)).unwrap();
    let missing = world.dir.path().join("nope");

    assert!(import_zip(&AppState::default(), &text(&zip), &text(&missing)).is_err());
    assert!(!missing.exists());
}

#[rstest]
fn importing_twice_numbers_the_folder(world: World) {
    let zip = world.dir.path().join("saga.zip");
    export_zip(&world.state, &text(&zip)).unwrap();
    let target = parent();

    for _ in 0..2 {
        import_zip(&AppState::default(), &text(&zip), &text(target.path())).unwrap();
    }

    assert_eq!(names_in(target.path()), ["Saga", "Saga (2)"]);
}

#[rstest]
#[case::reserved_name("CON", "CON_")]
#[case::forbidden_characters("Saga: part 1?", "Saga- part 1-")]
#[case::trailing_dot("Saga.", "Saga")]
fn import_names_the_folder_after_the_campaign(
    world: World,
    #[case] name: &str,
    #[case] folder: &str,
) {
    rename_to(&world.state, name).unwrap();
    let zip = world.dir.path().join("saga.zip");
    export_zip(&world.state, &text(&zip)).unwrap();
    let target = parent();

    let opened = import_zip(&AppState::default(), &text(&zip), &text(target.path())).unwrap();

    assert_eq!(names_in(target.path()), [folder]);
    assert_eq!(opened.name, name);
}

#[rstest]
fn a_successful_import_replaces_the_open_campaign(world: World) {
    let source = world.dir.path().join("Saga");
    let zip = world.dir.path().join("saga.zip");
    export_zip(&world.state, &text(&zip)).unwrap();
    let target = parent();

    import_zip(&world.state, &text(&zip), &text(target.path())).unwrap();

    let open = current(&world.state).unwrap().unwrap();
    assert_eq!(
        open.folder,
        text(&target.path().join("Saga").canonicalize().unwrap())
    );
    assert!(source.exists());
}

/// Every file of a Markdown export by relative path.
fn export_notes(w: &World) -> BTreeMap<String, String> {
    let out = markdown(&w.state, &text(w.dir.path()), Locale::En).unwrap();
    files(Path::new(&out.path))
        .into_iter()
        .map(|(name, bytes)| (name, String::from_utf8_lossy(&bytes).into_owned()))
        .collect()
}

/// Builds a campaign that touches every part of the Markdown export.
fn story(w: &World) {
    let docks = folder(w, "npc", "Docks", None);
    let lower = folder(w, "npc", "Lower town", Some(&docks.id));
    let brann = make(w, EntityType::Npc, "Brann");
    let ghost = make(w, EntityType::Npc, "Ghost");
    let lanterns = make(w, EntityType::Faction, "Lanterns");
    let lamp = make(w, EntityType::Item, "Lamp");
    let mut aria = input(EntityType::Npc, "Aria");
    aria.folder_id = Some(lower.id.clone());
    aria.favorite = true;
    aria.image_asset_id = Some(image_asset(w, 100, 100, 1));
    aria.body = Some(doc(json!([paragraph(json!([
        {"type":"text","text":"Friend of "}, mention(&brann.id),
        {"type":"text","text":", enemy of "}, mention(&ghost.id),
        {"type":"text","text":" * 1."}
    ]))])));
    aria.data = EntityData::Npc(NpcData {
        stats: [
            ("hp_max".to_string(), StatValue::Number(12.0)),
            ("legacy".to_string(), StatValue::Text("old: stat".into())),
        ]
        .into(),
        extra_boxes: vec![ExtraBox {
            id: "b".into(),
            title: "Secrets".into(),
            text: "Owes a debt".into(),
            color: BoxColor::Rose,
        }],
        ..NpcData::default()
    });
    aria.links = vec![EntityLink {
        to_id: lamp.id.clone(),
        kind: LinkKind::HasItem,
        sort: 0.0,
    }];
    let aria = entities::create(&w.state, aria).unwrap();
    factions::add_members(&w.state, &lanterns.id, std::slice::from_ref(&aria.id)).unwrap();
    factions::set_member_role(&w.state, &lanterns.id, &aria.id, "Captain").unwrap();
    trash::trash(&w.state, &ghost.id).unwrap();
    // Names that collide once sanitized.
    make(w, EntityType::Place, "aria");
    make_in(
        w,
        EntityType::Rule,
        "A/B [x]",
        &folder(w, "rule", "Odd: name", None).id,
    );
    let harbor = make_map(w, "Harbor");
    let mut pin = pin_input(PinKind::Pin);
    pin.label = Some("Gate".into());
    pin.hidden = true;
    pin.target_entity_id = Some(brann.id.clone());
    pin.body = Some(doc(json!([paragraph(
        json!([{"type":"text","text":"Locked"}])
    )])));
    map_items::insert_pin(&w.state, &harbor.id, pin).unwrap();
    map_items::insert_area(
        &w.state,
        &harbor.id,
        AreaInput {
            rect: Rect {
                x: 0.0,
                y: 0.0,
                w: 5.0,
                h: 5.0,
            },
            body: Some("Cellar".into()),
        },
    )
    .unwrap();
    events::create(&w.state, common::event_input("Storm")).unwrap();
    scratchpad::set(
        &w.state,
        Some(doc(json!([paragraph(json!([mention(&lanterns.id)]))]))),
    )
    .unwrap();
}

#[rstest]
fn markdown_names_section_folders_in_the_app_language(world: World) {
    story(&world);

    let out = markdown(&world.state, &text(world.dir.path()), Locale::It).unwrap();

    let folders: Vec<_> = files(Path::new(&out.path))
        .into_keys()
        .filter_map(|name| name.split_once('/').map(|(folder, _)| folder.to_owned()))
        .collect();
    assert!(folders.contains(&"PNG".to_owned()));
    assert!(folders.contains(&"Luoghi".to_owned()));
    assert!(!folders.contains(&"NPCs".to_owned()));
}

#[rstest]
fn markdown_has_a_note_per_live_entry_in_its_section_folder(world: World) {
    story(&world);

    let notes = export_notes(&world);

    let md: Vec<&str> = notes
        .keys()
        .map(String::as_str)
        .filter(|n| n.ends_with(".md"))
        .collect();
    assert_eq!(
        md,
        [
            "Calendar.md",
            "Factions/Lanterns.md",
            "Items/Lamp.md",
            "NPCs/Brann.md",
            "NPCs/Docks/Lower town/Aria.md",
            "Places/Harbor.md",
            "Places/aria (2).md",
            "Rules/Odd- name/A-B -x-.md",
            "Scratchpad.md",
        ]
    );
}

#[rstest]
fn markdown_has_front_matter_stats_boxes_and_links(world: World) {
    story(&world);

    let aria = &export_notes(&world)["NPCs/Docks/Lower town/Aria.md"];

    assert!(aria.starts_with("---\ntype: \"npc\"\nfavorite: true\n---\n\n![[img1_100x100.png]]\n\n## Stats\n\n- **HP max:** 12\n\n## Other fields\n\n- **legacy:** old: stat\n\n## Secrets\n\nOwes a debt\n\n"), "{aria}");
    assert!(
        aria.contains("Friend of [[Brann]], enemy of Ghost \\* 1.\n"),
        "{aria}"
    );
    assert!(
        aria.contains("## Factions\n\n- [[Lanterns]]: Captain"),
        "{aria}"
    );
    assert!(aria.contains("## Gear\n\n- [[Lamp]]"), "{aria}");
}

#[rstest]
fn markdown_links_both_ends_of_a_relation_by_file_name(world: World) {
    story(&world);
    let notes = export_notes(&world);

    assert!(notes["Factions/Lanterns.md"].contains("## Members\n\n- [[Aria]]: Captain"));
    assert_eq!(notes["Scratchpad.md"], "[[Lanterns]]\n");
    assert!(notes["Places/Harbor.md"].contains("[[Brann]]"));
}

#[rstest]
fn markdown_keeps_file_names_unique_and_links_by_them(world: World) {
    story(&world);
    let place = make(&world, EntityType::Place, "Aria");
    let mut note = input(EntityType::Note, "Mentions");
    note.body = Some(doc(json!([paragraph(json!([mention(&place.id)]))])));
    entities::create(&world.state, note).unwrap();

    let notes = export_notes(&world);

    assert!(notes.contains_key("Places/Aria (3).md"));
    assert_eq!(
        notes["Notes/Mentions.md"].lines().last().unwrap(),
        "[[Aria (3)|Aria]]"
    );
}

#[rstest]
fn markdown_lists_the_pins_and_text_areas_of_a_map(world: World) {
    story(&world);

    let harbor = &export_notes(&world)["Places/Harbor.md"];

    assert!(harbor.contains("## Map\n\n![[img1_100x100.png]]\n\n### Pins\n\n- **Gate** (hidden): [[Brann]]\n  Locked\n\n### Text areas\n\n- Cellar\n"), "{harbor}");
}

#[rstest]
fn markdown_copies_each_image_once(world: World) {
    story(&world);

    let notes = export_notes(&world);

    let images: Vec<&String> = notes
        .keys()
        .filter(|n| n.starts_with("attachments/"))
        .collect();
    assert_eq!(images, ["attachments/img1_100x100.png"]);
}

#[rstest]
fn markdown_writes_the_calendar_and_leaves_out_the_trash(world: World) {
    story(&world);

    let notes = export_notes(&world);

    assert!(
        notes["Calendar.md"].starts_with("# Calendar\n\n## Storm\n\n*1 January 1, 08:00 - other*")
    );
    assert!(!notes.keys().any(|n| n.contains("Ghost")));
}

#[rstest]
fn markdown_skips_the_pages_that_would_be_empty(world: World) {
    make(&world, EntityType::Note, "Only");

    let notes = export_notes(&world);

    assert_eq!(notes.keys().collect::<Vec<_>>(), ["Notes/Only.md"]);
}

#[rstest]
fn markdown_reports_its_folder_and_file_count(world: World) {
    story(&world);

    let first = markdown(&world.state, &text(world.dir.path()), Locale::En).unwrap();
    let second = markdown(&world.state, &text(world.dir.path()), Locale::En).unwrap();

    assert!(first.path.ends_with("Saga (markdown)"));
    assert!(second.path.ends_with("Saga (markdown) (2)"));
    assert_eq!(first.files, 9);
}

#[rstest]
fn markdown_into_a_missing_folder_fails_cleanly(world: World) {
    let missing = world.dir.path().join("nope");

    assert!(markdown(&world.state, &text(&missing), Locale::En).is_err());
    assert!(!missing.exists());
}

#[test]
fn markdown_needs_an_open_campaign() {
    let dir = parent();

    let result = markdown(&AppState::default(), &text(dir.path()), Locale::En);

    assert_eq!(result.unwrap_err(), AppError::NoCampaignOpen);
}

#[rstest]
fn markdown_survives_a_missing_image_file(world: World) {
    story(&world);
    let removed = with_open(&world.state, |open| {
        let file: String = open
            .conn
            .query_row(
                "SELECT file_name FROM assets WHERE in_collection = 1 LIMIT 1",
                [],
                |r| r.get(0),
            )
            .unwrap();
        fs::remove_file(open.root.join(&file)).unwrap();
        Ok(file)
    })
    .unwrap();

    let notes = export_notes(&world);

    assert!(removed.starts_with("assets/"));
    assert!(!notes.keys().any(|n| n.starts_with("attachments/")));
    assert!(notes["NPCs/Docks/Lower town/Aria.md"].contains("![[img1_100x100.png]]"));
}

fn with_data(w: &World, name: &str, data: EntityData) -> taleward_lib::domain::entity::Entity {
    let mut entry = input(data.entity_type(), name);
    entry.data = data;
    entities::create(&w.state, entry).unwrap()
}

/// One entry of every section that `story` leaves out, with the fields that section keeps.
fn catalog(w: &World) {
    let main = with_data(
        w,
        "Find the lamp",
        EntityData::Quest(QuestData {
            reward: "A \"fair\" sum".into(),
            xp: Some(250),
            objectives: vec![
                Objective {
                    id: "1".into(),
                    text: "Ask around".into(),
                    done: true,
                },
                Objective {
                    id: "2".into(),
                    text: "Dive".into(),
                    done: false,
                },
            ],
            ..QuestData::default()
        }),
    );
    quests::complete(&w.state, &main.id, Some("Return it".into())).unwrap();
    quests::add_sub_quest(&w.state, &main.id, input(EntityType::Quest, "Hire a boat")).unwrap();
    with_data(
        w,
        "Glow",
        EntityData::Spell(SpellData {
            spell_kind: SpellKind::Weapon,
            range: Some("30 ft".into()),
            damage: Some("1d6".into()),
            concentration: true,
            ..SpellData::default()
        }),
    );
    with_data(
        w,
        "Brass lamp",
        EntityData::Item(ItemData {
            rarity: Some("very_rare".into()),
            value: Some(12.5),
            attack_bonus: Some(2),
            ..ItemData::default()
        }),
    );
    for (name, date) in [
        ("Day one", JournalDate::Game(GameTime::start())),
        (
            "Real day",
            JournalDate::Real {
                date: "2026-02-03".into(),
            },
        ),
    ] {
        with_data(w, name, EntityData::Journal(JournalData { date }));
    }
    let guild = make(w, EntityType::Faction, "Guild");
    let order = make(w, EntityType::Faction, "Order");
    factions::set_relation(&w.state, &guild.id, &order.id, Some(RelationKind::Hostile)).unwrap();
    let town = make(w, EntityType::Place, "Town");
    let inn = make(w, EntityType::Place, "Inn");
    places::set_parent(&w.state, &inn.id, Some(&town.id)).unwrap();
    let diary = make(w, EntityType::Note, "Diary");
    notes::set_places(&w.state, &diary.id, std::slice::from_ref(&inn.id)).unwrap();
    let mut npc = input(EntityType::Npc, "Mute");
    npc.data = EntityData::Npc(NpcData {
        stats: [
            ("speed".to_string(), StatValue::Text("fast".into())),
            ("flying".to_string(), StatValue::Bool(true)),
            ("deaf".to_string(), StatValue::Bool(false)),
        ]
        .into(),
        extra_boxes: vec![ExtraBox {
            id: "b".into(),
            title: " ".into(),
            text: "Line one\n\nLine two".into(),
            color: BoxColor::Sage,
        }],
        notes_attacks: "Bites".into(),
        ..NpcData::default()
    });
    entities::create(&w.state, npc).unwrap();
    let first = make_map(w, "Cellar");
    let second = taleward_lib::commands::maps::create(
        &w.state,
        common::map_input(&image_asset(w, 60, 60, 9), "Attic"),
    )
    .unwrap();
    let mut door = pin_input(PinKind::Link);
    door.target_map_id = Some(second.id.clone());
    map_items::insert_pin(&w.state, &first.id, door).unwrap();
    guided::save_step(
        &w.state,
        GuidedStep::Antagonist(Antagonist {
            name: "Vex".into(),
            look: "Pale".into(),
            motivation: String::new(),
        }),
    )
    .unwrap();
    guided::save_step(
        &w.state,
        GuidedStep::Setting(StepText {
            name: String::new(),
            text: "A drowned port".into(),
        }),
    )
    .unwrap();
    make(w, EntityType::Note, "Map.png");
    let mut event = common::event_input("Feast");
    event.body = Some("Bring *bread*".into());
    events::create(&w.state, event).unwrap();
}

#[rstest]
#[case::quest_fields(
    "Quests/Find the lamp.md",
    "category: \"side\"\nstatus: \"completed\"\nreward: \"A \\\"fair\\\" sum\"\nxp: 250\n"
)]
#[case::objectives(
    "Quests/Find the lamp.md",
    "## Objectives\n\n- [x] Ask around\n- [ ] Dive"
)]
#[case::next_quest("Quests/Find the lamp.md", "## Followed by\n\n- [[Return it]]")]
#[case::previous_quest("Quests/Return it.md", "## Follows\n\n- [[Find the lamp]]")]
#[case::sub_quest("Quests/Find the lamp.md", "## Sub-quests\n\n- [[Hire a boat]]")]
#[case::parent_quest("Quests/Hire a boat.md", "## Part of\n\n- [[Find the lamp]]")]
#[case::spell(
    "Weapons and Spells/Glow.md",
    "spell_kind: \"weapon\"\nrange: \"30 ft\"\ndamage: \"1d6\"\nconcentration: true"
)]
#[case::item(
    "Items/Brass lamp.md",
    "rarity: \"very_rare\"\nvalue: 12.5\nattack_bonus: 2\nin_party_chest: false"
)]
#[case::game_date(
    "Journal/Day one.md",
    "date_kind: \"game\"\ndate: \"1 January 1, 08:00\""
)]
#[case::real_date("Journal/Real day.md", "date_kind: \"real\"\ndate: \"2026-02-03\"")]
#[case::faction_relation("Factions/Guild.md", "## Relations\n\n- [[Order]]: hostile")]
#[case::relation_from_the_other_side("Factions/Order.md", "## Relations\n\n- [[Guild]]: hostile")]
#[case::parent_place("Places/Inn.md", "## Located in\n\n- [[Town]]")]
#[case::child_place("Places/Town.md", "## Contains\n\n- [[Inn]]")]
#[case::notes_of_a_place("Places/Inn.md", "## Notes\n\n- [[Diary]]")]
#[case::places_of_a_note("Notes/Diary.md", "## Places\n\n- [[Inn]]")]
#[case::text_and_boolean_stats(
    "NPCs/Mute.md",
    "- **Speed:** fast\n\n## Other fields\n\n- **deaf:** no\n- **flying:** yes"
)]
#[case::untitled_box_and_paragraphs("NPCs/Mute.md", "## Box\n\nLine one\n\nLine two")]
#[case::note_fallbacks("NPCs/Mute.md", "## Attack notes\n\nBites")]
#[case::map_link("Places/Cellar.md", "- **Map link**: [[Attic]]")]
#[case::guided_setting("Guided path.md", "# Guided path\n\n## Setting\n\nA drowned port")]
#[case::guided_antagonist("Guided path.md", "## Antagonist\n\n- **Vex**\n- **Look:** Pale")]
#[case::note_that_looks_like_an_image("Notes/Map-png.md", "aliases: [\"Map.png\"]")]
#[case::event_text("Calendar.md", "Bring \\*bread\\*")]
fn markdown_keeps_what_each_section_holds(
    world: World,
    #[case] file: &str,
    #[case] expected: &str,
) {
    catalog(&world);

    let notes = export_notes(&world);

    assert!(notes[file].contains(expected), "{file}:\n{}", notes[file]);
}

#[rstest]
fn a_campaign_without_an_assets_folder_still_exports(world: World) {
    fs::remove_dir_all(world.dir.path().join("Saga/assets")).unwrap();
    let zip = world.dir.path().join("saga.zip");

    export_zip(&world.state, &text(&zip)).unwrap();

    assert_eq!(zip_names(&zip), ["campaign.sqlite"]);
}

#[test]
fn the_command_wrappers_export_and_import_through_the_app() {
    let dir = parent();
    let app = mock_app();
    app.manage(AppState::default());
    app.manage(LibraryDir(dir.path().join("library")));
    app.manage(SettingsFile(dir.path().join("settings.json")));
    create_campaign(
        app.handle().clone(),
        app.state(),
        app.state(),
        app.state(),
        text(dir.path()),
        "Saga".into(),
        "generic".into(),
    )
    .unwrap();
    let zip = text(&dir.path().join("saga.zip"));
    let out = dir.path().join("out");
    fs::create_dir(&out).unwrap();

    export_campaign_zip(app.state(), zip.clone()).unwrap();
    let notes = export_markdown(app.state(), app.state(), text(&out)).unwrap();
    let imported = import_campaign_zip(
        app.handle().clone(),
        app.state(),
        app.state(),
        zip,
        text(&out),
    )
    .unwrap();

    assert!(notes.path.ends_with("Saga (markdown)"));
    assert_eq!(
        imported.folder,
        text(&out.join("Saga").canonicalize().unwrap())
    );
    let recent = recent_campaigns(app.state());
    assert_eq!(recent[0].name, "Saga");
}

#[rstest]
fn markdown_refuses_a_folder_inside_the_campaign(world: World) {
    let inside = world.dir.path().join("Saga/backups");

    let result = markdown(&world.state, &text(&inside), Locale::En);

    assert!(matches!(result, Err(AppError::InvalidInput(_))));
    assert_eq!(names_in(&inside), Vec::<String>::new());
}

#[rstest]
#[case::damaged_copy("campaign.damaged-1.sqlite")]
#[case::restore_in_progress(".restore-1/campaign.sqlite")]
fn import_drops_the_apps_own_leftovers(world: World, #[case] leftover: &str) {
    let db = good_database(&world);
    let zip = hand_zip(
        world.dir.path(),
        &[("campaign.sqlite", &db), (leftover, b"old")],
    );
    let target = parent();

    import_zip(&AppState::default(), &zip, &text(target.path())).unwrap();

    assert_eq!(
        names_in(&target.path().join("Saga")),
        ["backups", "campaign.sqlite"]
    );
}

#[rstest]
#[case::journal("campaign.sqlite-journal")]
#[case::wal("campaign.sqlite-wal")]
fn import_refuses_a_journal_beside_the_database(world: World, #[case] extra: &str) {
    let db = good_database(&world);
    let zip = hand_zip(world.dir.path(), &[("campaign.sqlite", &db), (extra, b"x")]);

    assert_refused(&world, &zip, |e| matches!(e, AppError::InvalidArchive(_)));
}

#[rstest]
fn a_failed_fog_save_stops_the_import_and_keeps_the_open_campaign(world: World) {
    let zip = world.dir.path().join("saga.zip");
    export_zip(&world.state, &text(&zip)).unwrap();
    let map = make_map(&world, "Harbor");
    // The mask cannot be written once its folder is a file, so the cover stays unsaved.
    let assets = world.dir.path().join("Saga/assets");
    fs::remove_dir_all(&assets).unwrap();
    fs::write(&assets, b"not a folder").unwrap();
    fog::paint_all(&world.state, &map.id, FogMode::Cover).unwrap();
    let target = parent();

    let result = import_zip(&world.state, &text(&zip), &text(target.path()));

    assert!(result.is_err());
    assert!(names_in(target.path()).is_empty());
    let open = current(&world.state).unwrap().unwrap();
    assert_eq!(
        open.folder,
        text(&world.dir.path().join("Saga").canonicalize().unwrap())
    );
}
