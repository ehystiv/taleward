mod common;

use common::{input, world, World};
use rstest::{fixture, rstest};
use std::path::{Path, PathBuf};
use taleward_lib::commands::campaign::{create, with_open, AppState};
use taleward_lib::commands::entities;
use taleward_lib::commands::systems::{
    campaign_system, duplicate, export, find, import, list, preview_switch, remove, save, switch,
};
use taleward_lib::db;
use taleward_lib::domain::entity::{EntityData, EntityType, NpcData, StatValue};
use taleward_lib::domain::settings::Locale;
use taleward_lib::domain::system::{FieldRef, GameSystem, StatField, SystemOrigin};
use taleward_lib::error::AppError;
use taleward_lib::library;
use tempfile::TempDir;

/// A temporary directory holding the library folder and loose files.
struct Lab {
    dir: TempDir,
}

impl Lab {
    fn lib(&self) -> PathBuf {
        self.dir.path().join("library")
    }

    fn file(&self, name: &str) -> PathBuf {
        self.dir.path().join(name)
    }
}

#[fixture]
fn lab() -> Lab {
    Lab {
        dir: tempfile::tempdir().unwrap(),
    }
}

const BUILT_IN_IDS: [&str; 8] = [
    "generic",
    "dnd5e",
    "pf2e",
    "fate-core",
    "fate-accelerated",
    "forged-in-the-dark",
    "brp",
    "cypher",
];

/// The built-in ids followed by `extra`, the order `list` returns.
fn with_built_ins(extra: &[&str]) -> Vec<String> {
    BUILT_IN_IDS
        .iter()
        .chain(extra)
        .map(|s| s.to_string())
        .collect()
}

fn field(key: &str) -> StatField {
    serde_json::from_value(serde_json::json!({ "key": key, "label": key, "type": "number" }))
        .unwrap()
}

fn custom(id: &str, keys: &[&str]) -> GameSystem {
    GameSystem {
        id: id.into(),
        name: format!("System {id}"),
        fields: keys.iter().map(|k| field(k)).collect(),
        ..find(Path::new("."), "generic").unwrap()
    }
}

/// Writes `system` to a loose file and returns its path.
fn system_file(lab: &Lab, name: &str, system: &GameSystem) -> PathBuf {
    let path = lab.file(name);
    std::fs::write(&path, serde_json::to_string(system).unwrap()).unwrap();
    path
}

fn ids(lib: &Path) -> Vec<String> {
    list(lib).systems.into_iter().map(|s| s.id).collect()
}

#[rstest]
fn list_shows_built_ins_first_then_library_by_name(lab: Lab) {
    for (id, name) in [("zeta", "Zeta"), ("alpha", "alpha")] {
        let system = GameSystem {
            name: name.into(),
            ..custom(id, &["a"])
        };
        save(&lab.lib(), &system).unwrap();
    }

    let listed = list(&lab.lib());

    assert_eq!(ids(&lab.lib()), with_built_ins(&["alpha", "zeta"]));
    assert_eq!(listed.systems[0].origin, SystemOrigin::BuiltIn);
    assert_eq!(
        listed.systems[BUILT_IN_IDS.len()].origin,
        SystemOrigin::Library
    );
    assert!(listed.broken.is_empty());
}

#[rstest]
fn list_skips_and_reports_broken_files(lab: Lab) {
    save(&lab.lib(), &custom("ok", &["a"])).unwrap();
    std::fs::write(lab.lib().join("bad.taleward-system.json"), "{ nope").unwrap();
    std::fs::write(lab.lib().join("notes.txt"), "ignored").unwrap();

    let listed = list(&lab.lib());

    assert_eq!(ids(&lab.lib()), with_built_ins(&["ok"]));
    assert_eq!(listed.broken.len(), 1);
    assert_eq!(listed.broken[0].file, "bad.taleward-system.json");
}

#[rstest]
fn saving_a_system_leaves_no_temp_file_behind(lab: Lab) {
    library::save(&lab.lib(), &custom("homebrew", &["a"])).unwrap();

    let names: Vec<_> = std::fs::read_dir(lab.lib())
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    assert_eq!(names, ["homebrew.taleward-system.json"]);
}

#[rstest]
fn import_adds_a_valid_file_then_replaces_the_same_id(lab: Lab) {
    let file = system_file(&lab, "a.json", &custom("homebrew", &["a"]));

    let first = import(&lab.lib(), &file).unwrap();
    let second = import(&lab.lib(), &file).unwrap();

    assert!(!first.replaced);
    assert!(second.replaced);
    assert_eq!(second.system.origin, SystemOrigin::Library);
    assert_eq!(find(&lab.lib(), "homebrew").unwrap().fields.len(), 1);
}

#[rstest]
#[case::built_in_id(serde_json::json!({ "id": "dnd5e" }), AppError::ReadOnlySystem)]
#[case::wrong_format(
    serde_json::json!({ "format": "other" }),
    AppError::InvalidSystem("unknown format \"other\"".into())
)]
#[case::future_version(
    serde_json::json!({ "formatVersion": 4 }),
    AppError::InvalidSystem("unsupported formatVersion 4 (supported: 1 to 3)".into())
)]
#[case::duplicate_condition_keys(
    serde_json::json!({ "conditions": [
        { "key": "a", "label": "A", "color": "rose" },
        { "key": "a", "label": "B", "color": "teal" },
    ] }),
    AppError::InvalidSystem("duplicate condition key \"a\"".into())
)]
#[case::duplicate_keys(
    serde_json::json!({ "fields": [
        { "key": "a", "label": "A", "type": "text" },
        { "key": "a", "label": "B", "type": "text" },
    ] }),
    AppError::InvalidSystem("duplicate field key \"a\"".into())
)]
fn import_rejects_bad_files(
    lab: Lab,
    #[case] patch: serde_json::Value,
    #[case] expected: AppError,
) {
    let mut json = serde_json::to_value(custom("homebrew", &["a"])).unwrap();
    json.as_object_mut()
        .unwrap()
        .extend(patch.as_object().unwrap().clone());
    let file = lab.file("bad.json");
    std::fs::write(&file, json.to_string()).unwrap();

    assert_eq!(import(&lab.lib(), &file).unwrap_err(), expected);
    assert_eq!(ids(&lab.lib()), with_built_ins(&[]));
}

#[rstest]
fn import_rejects_a_condition_with_a_color_outside_the_swatches(lab: Lab) {
    let mut json = serde_json::to_value(custom("homebrew", &["a"])).unwrap();
    json["conditions"] = serde_json::json!([{ "key": "a", "label": "A", "color": "pink" }]);
    let file = lab.file("bad.json");
    std::fs::write(&file, json.to_string()).unwrap();

    assert!(matches!(
        import(&lab.lib(), &file),
        Err(AppError::InvalidSystem(_))
    ));
}

#[rstest]
fn import_rejects_a_rarity_with_a_color_outside_the_swatches(lab: Lab) {
    let mut json = serde_json::to_value(custom("homebrew", &["a"])).unwrap();
    json["rarities"] = serde_json::json!([{ "key": "a", "label": "A", "color": "pink" }]);
    let file = lab.file("bad.json");
    std::fs::write(&file, json.to_string()).unwrap();

    assert!(matches!(
        import(&lab.lib(), &file),
        Err(AppError::InvalidSystem(_))
    ));
    assert_eq!(ids(&lab.lib()), with_built_ins(&[]));
}

#[rstest]
fn custom_rarities_survive_an_import_and_an_export(lab: Lab) {
    let rarities = serde_json::json!([
        { "key": "junk", "label": "Junk", "color": "rose" },
        { "key": "mythic", "label": "Mythic", "color": "teal" },
    ]);
    let mut json = serde_json::to_value(custom("homebrew", &["a"])).unwrap();
    json["rarities"] = rarities.clone();
    let file = lab.file("v3.json");
    std::fs::write(&file, json.to_string()).unwrap();
    let dest = lab.file("out.json");

    import(&lab.lib(), &file).unwrap();
    export(&lab.lib(), "homebrew", &dest).unwrap();

    let written: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(dest).unwrap()).unwrap();
    assert_eq!(written["rarities"], rarities);
}

#[rstest]
fn a_version_1_file_imports_without_conditions_and_exports_as_version_3(lab: Lab) {
    let mut json = serde_json::to_value(custom("old", &["a"])).unwrap();
    json["formatVersion"] = 1.into();
    json.as_object_mut().unwrap().remove("conditions");
    let file = lab.file("v1.json");
    std::fs::write(&file, json.to_string()).unwrap();

    import(&lab.lib(), &file).unwrap();
    let dest = lab.file("out.json");
    export(&lab.lib(), "old", &dest).unwrap();

    assert!(find(&lab.lib(), "old").unwrap().conditions.is_empty());
    let written: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(dest).unwrap()).unwrap();
    assert_eq!(written["formatVersion"], 3);
    assert_eq!(written["conditions"], serde_json::json!([]));
}

#[rstest]
#[case::generic("generic", 5)]
#[case::dnd5e("dnd5e", 15)]
fn built_in_systems_export_their_conditions(lab: Lab, #[case] id: &str, #[case] count: usize) {
    let dest = lab.file("out.json");

    export(&lab.lib(), id, &dest).unwrap();

    let exported = library::read_file(&dest).unwrap();
    assert_eq!(exported.conditions.len(), count);
}

#[rstest]
fn a_system_file_with_an_overlong_formula_is_an_error_not_a_crash(lab: Lab) {
    let deep = format!("{}1{}", "(".repeat(1000), ")".repeat(1000));
    let mut system = find(Path::new("."), "generic").unwrap();
    system.fields[0].formula = Some(deep);
    let file = lab.file("deep.taleward-system.json");
    library::write_file(&file, &system).unwrap();

    let err = library::read_file(&file).unwrap_err();

    assert!(matches!(err, AppError::InvalidSystem(_)), "{err:?}");
}

#[rstest]
fn import_rejects_a_file_that_is_not_json(lab: Lab) {
    let file = lab.file("bad.json");
    std::fs::write(&file, "garbage").unwrap();

    assert!(matches!(
        import(&lab.lib(), &file),
        Err(AppError::InvalidSystem(_))
    ));
}

#[rstest]
#[case::built_in("dnd5e")]
#[case::library("homebrew")]
fn export_round_trips_through_import(lab: Lab, #[case] id: &str) {
    save(&lab.lib(), &custom("homebrew", &["a", "b"])).unwrap();
    let dest = lab.file("out.json");
    let other_lib = lab.file("other-library");
    let original = find(&lab.lib(), id).unwrap();

    export(&lab.lib(), id, &dest).unwrap();
    // Built-in ids cannot be imported, so rename the way a user would.
    let renamed = GameSystem {
        id: "imported".into(),
        ..library::read_file(&dest).unwrap()
    };
    import(&other_lib, &system_file(&lab, "renamed.json", &renamed)).unwrap();

    let imported = find(&other_lib, "imported").unwrap();
    assert_eq!(
        imported,
        GameSystem {
            id: "imported".into(),
            ..original
        }
    );
}

#[rstest]
fn save_rejects_built_in_ids_and_invalid_systems(lab: Lab) {
    let built_in = GameSystem {
        id: "generic".into(),
        ..custom("x", &["a"])
    };

    assert_eq!(
        save(&lab.lib(), &built_in).unwrap_err(),
        AppError::ReadOnlySystem
    );
    assert!(matches!(
        save(&lab.lib(), &custom("x", &[])),
        Err(AppError::InvalidSystem(_))
    ));
}

#[rstest]
fn duplicate_a_built_in_then_edit_the_copy(lab: Lab) {
    let mut copy = duplicate(&lab.lib(), "dnd5e", "my-5e", "My 5e").unwrap();
    copy.fields.truncate(2);
    save(&lab.lib(), &copy).unwrap();

    let stored = find(&lab.lib(), "my-5e").unwrap();

    assert_eq!(stored.name, "My 5e");
    assert_eq!(stored.fields.len(), 2);
    assert!(find(&lab.lib(), "dnd5e").unwrap().fields.len() > 2);
}

#[rstest]
#[case::built_in_target("generic", "dnd5e", AppError::ReadOnlySystem)]
#[case::missing_source("nope", "x", AppError::UnknownSystem)]
#[case::taken_id("a", "a", AppError::InvalidInput("a system with this id already exists".into()))]
fn duplicate_rejects(lab: Lab, #[case] id: &str, #[case] new_id: &str, #[case] expected: AppError) {
    save(&lab.lib(), &custom("a", &["a"])).unwrap();

    assert_eq!(
        duplicate(&lab.lib(), id, new_id, "Name").unwrap_err(),
        expected
    );
}

#[rstest]
fn remove_deletes_library_systems_only(lab: Lab) {
    save(&lab.lib(), &custom("a", &["a"])).unwrap();

    remove(&lab.lib(), "a").unwrap();

    assert_eq!(ids(&lab.lib()), with_built_ins(&[]));
    assert_eq!(
        remove(&lab.lib(), "a").unwrap_err(),
        AppError::UnknownSystem
    );
    assert_eq!(
        remove(&lab.lib(), "generic").unwrap_err(),
        AppError::ReadOnlySystem
    );
}

#[rstest]
fn ids_cannot_escape_the_library_folder(lab: Lab) {
    assert_eq!(
        find(&lab.lib(), "../escape").unwrap_err(),
        AppError::UnknownSystem
    );
}

#[rstest]
fn create_campaign_accepts_a_library_system(lab: Lab) {
    save(&lab.lib(), &custom("homebrew", &["a", "b"])).unwrap();

    let campaign = create(
        &AppState::default(),
        &lab.lib(),
        lab.dir.path().to_str().unwrap(),
        "Saga",
        "homebrew",
        Locale::En,
    )
    .unwrap();

    let conn = db::open(&lab.dir.path().join("Saga/campaign.sqlite")).unwrap();
    let copy = db::stat_templates::system(&conn, &campaign.stat_template_id.unwrap()).unwrap();
    assert_eq!(copy.unwrap().id, "homebrew");
}

fn npc_with_stats(w: &World, stats: &[(&str, StatValue)]) -> String {
    let mut npc = input(EntityType::Npc, "Aria");
    npc.data = EntityData::Npc(NpcData {
        stats: stats
            .iter()
            .map(|(k, v)| ((*k).into(), v.clone()))
            .collect(),
        ..NpcData::default()
    });
    entities::create(&w.state, npc).unwrap().id
}

fn stats_of(w: &World, id: &str) -> serde_json::Value {
    let entity = entities::get(&w.state, id).unwrap();
    serde_json::to_value(entity.data).unwrap()["stats"].clone()
}

#[rstest]
fn campaign_system_returns_the_stored_copy(world: World) {
    let system = campaign_system(&world.state).unwrap();

    assert_eq!(system, find(Path::new("."), "generic").unwrap());
}

#[rstest]
fn switching_the_system_carries_its_conditions_into_the_campaign(world: World, lab: Lab) {
    assert_eq!(campaign_system(&world.state).unwrap().conditions.len(), 5);

    switch(&world.state, &lab.lib(), "dnd5e").unwrap();

    let conditions = campaign_system(&world.state).unwrap().conditions;
    assert_eq!(conditions.len(), 15);
    assert_eq!(conditions[0].key, "blinded");
}

#[rstest]
fn preview_lists_kept_moved_and_added_fields(world: World, lab: Lab) {
    save(&lab.lib(), &custom("t", &["hp_max", "brand_new"])).unwrap();

    let preview = preview_switch(&world.state, &lab.lib(), "t").unwrap();

    let keys = |v: Vec<FieldRef>| v.into_iter().map(|f| f.key).collect::<Vec<_>>();
    assert_eq!(keys(preview.kept), ["hp_max"]);
    assert_eq!(keys(preview.moved), ["defense", "init", "speed"]);
    assert_eq!(keys(preview.added), ["brand_new"]);
}

#[rstest]
fn switching_keeps_every_npc_stat_and_switching_back_restores_the_fields(world: World, lab: Lab) {
    save(&lab.lib(), &custom("t", &["hp_max", "brand_new"])).unwrap();
    let id = npc_with_stats(
        &world,
        &[
            ("hp_max", StatValue::Number(12.0)),
            ("defense", StatValue::Number(15.0)),
            ("speed", StatValue::Text("30 ft".into())),
        ],
    );
    let before = stats_of(&world, &id);

    switch(&world.state, &lab.lib(), "t").unwrap();
    let switched = campaign_system(&world.state).unwrap();
    let after_switch = stats_of(&world, &id);
    switch(&world.state, &lab.lib(), "generic").unwrap();
    let back = campaign_system(&world.state).unwrap();

    assert_eq!(switched.id, "t");
    assert_eq!(after_switch, before);
    assert_eq!(stats_of(&world, &id), before);
    assert!(back.fields.iter().any(|f| f.key == "defense"));
    let templates: i64 = with_open(&world.state, |o| {
        Ok(o.conn
            .query_row("SELECT count(*) FROM stat_templates", [], |r| r.get(0))
            .unwrap())
    })
    .unwrap();
    assert_eq!(templates, 1, "old copies are not left behind");
}

#[rstest]
fn switch_to_an_unknown_system_changes_nothing(world: World, lab: Lab) {
    let before = campaign_system(&world.state).unwrap();

    let result = switch(&world.state, &lab.lib(), "nope");

    assert_eq!(result.unwrap_err(), AppError::UnknownSystem);
    assert_eq!(campaign_system(&world.state).unwrap(), before);
}

fn formula_system() -> GameSystem {
    let mut system = custom("calc", &["str"]);
    system.fields.push(
        serde_json::from_value(serde_json::json!({
            "key": "str_mod", "label": "Mod", "type": "modifier",
            "formula": "floor((str - 10) / 2)"
        }))
        .unwrap(),
    );
    system
}

#[rstest]
fn switching_to_a_system_with_a_formula_recomputes_existing_npcs(world: World, lab: Lab) {
    save(&lab.lib(), &formula_system()).unwrap();
    let id = npc_with_stats(&world, &[("str", StatValue::Number(16.0))]);

    switch(&world.state, &lab.lib(), "calc").unwrap();

    assert_eq!(
        stats_of(&world, &id),
        serde_json::json!({ "str": 16.0, "str_mod": 3.0 })
    );
}

#[rstest]
fn switching_leaves_deleted_npcs_untouched(world: World, lab: Lab) {
    save(&lab.lib(), &formula_system()).unwrap();
    let id = npc_with_stats(&world, &[("str", StatValue::Number(16.0))]);
    taleward_lib::commands::trash::trash(&world.state, &id).unwrap();

    switch(&world.state, &lab.lib(), "calc").unwrap();

    assert_eq!(stats_of(&world, &id), serde_json::json!({ "str": 16.0 }));
}
