use serde_json::Value;
use std::collections::BTreeSet;
use std::fs;

fn read(path: &str) -> Value {
    let full = format!("{}/{path}", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_str(&fs::read_to_string(full).unwrap()).unwrap()
}

fn strings(value: &Value) -> BTreeSet<String> {
    value
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_str().unwrap().to_string())
        .collect()
}

/// Permissions an app command needs: `get_map` -> `allow-get-map`.
fn permission(command: &str) -> String {
    format!("allow-{}", command.replace('_', "-"))
}

/// Every command the frontend can call, read from the generated bindings.
fn commands() -> BTreeSet<String> {
    let bindings =
        fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../src/bindings.ts")).unwrap();
    bindings
        .split("__TAURI_INVOKE<")
        .skip(1)
        .filter_map(|part| part.split_once(">(\"")?.1.split('"').next())
        .map(str::to_string)
        .collect()
}

#[test]
fn the_player_window_is_limited_to_its_view_and_core_events() {
    let player = read("capabilities/player.json");

    assert_eq!(
        strings(&player["windows"]),
        BTreeSet::from(["player".into()])
    );
    assert_eq!(
        strings(&player["permissions"]),
        BTreeSet::from([
            "allow-player-view".to_string(),
            "core:event:allow-listen".to_string(),
            "core:event:allow-unlisten".to_string(),
        ])
    );
}

#[test]
fn the_gm_capability_is_for_the_main_window_and_has_no_player_view() {
    let gm = read("capabilities/default.json");
    let permissions = strings(&gm["permissions"]);

    assert_eq!(strings(&gm["windows"]), BTreeSet::from(["main".into()]));
    assert!(!permissions.contains("allow-player-view"));
    assert!(permissions.contains("allow-fog-stroke-add"));
}

#[test]
fn every_command_is_allowed_to_exactly_one_window() {
    let gm = strings(&read("capabilities/default.json")["permissions"]);
    let player = strings(&read("capabilities/player.json")["permissions"]);

    for command in commands() {
        let allowed = [&gm, &player]
            .iter()
            .filter(|set| set.contains(&permission(&command)))
            .count();
        assert_eq!(
            allowed, 1,
            "{command} must be allowed to exactly one window"
        );
    }
}

#[test]
fn the_main_window_is_labelled_main() {
    let conf = read("tauri.conf.json");

    assert_eq!(conf["app"]["windows"][0]["label"], "main");
}
