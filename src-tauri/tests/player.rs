mod common;

use common::*;
use rstest::{fixture, rstest};
use serde_json::Value;
use std::sync::{Arc, Mutex};
use taleward_lib::commands::campaign::{with_open, AppState};
use taleward_lib::commands::encounters::{add, save_initiatives, set_token_hp, write_battle_notes};
use taleward_lib::commands::fog::paint_all;
use taleward_lib::commands::fog::{
    fog_cover_all, fog_mask, fog_rect, fog_reveal_all, fog_stroke_add, fog_stroke_begin,
    fog_stroke_end,
};
use taleward_lib::commands::history::{redo_change, undo_change};
use taleward_lib::commands::maps::{emit_change, trash, MAP_CHANGED};
use taleward_lib::commands::player::{
    changes_for, close_window, fit, hide_image, open_window, send_view, set_blank, show_image,
    show_map, view, PLAYER_CHANGED,
};
use taleward_lib::commands::player::{
    player_blank, player_fit, player_hide_image, player_send_view, player_show_image,
    player_show_map, player_status, player_view, player_window_close, player_window_open,
};
use taleward_lib::commands::settings::SettingsFile;
use taleward_lib::commands::{encounters, map_items};
use taleward_lib::domain::combat::InitiativeValue;
use taleward_lib::domain::entity::Doc;
use taleward_lib::domain::fog::{FogMode, FogPoint, FogRect};
use taleward_lib::domain::map::{AreaInput, ItemRef, MapChange, PinKind, Rect, Token, TokenInput};
use taleward_lib::domain::player::PlayerChange;
use taleward_lib::error::AppError;
use tauri::test::{mock_app, MockRuntime};
use tauri::{App, Listener, Manager, WebviewUrl, WebviewWindowBuilder};

/// A combat map with a visible and a hidden token and pin, GM-only data on all of them.
struct Table {
    world: World,
    map: String,
    seen_token: Token,
    hidden_token: Token,
    seen_pin: String,
    hidden_pin: String,
}

fn text_doc(text: &str) -> Doc {
    let node = |node_type: &str| Doc {
        node_type: node_type.into(),
        content: None,
        text: None,
        attrs: None,
        marks: None,
    };
    Doc {
        content: Some(vec![Doc {
            text: Some(text.into()),
            ..node("text")
        }]),
        ..node("doc")
    }
}

fn token_at(entity: &str, label: &str, hidden: bool) -> TokenInput {
    TokenInput {
        label: Some(label.into()),
        hidden,
        ..token_input(Some(entity))
    }
}

#[fixture]
fn table() -> Table {
    let world = world();
    let map = make_combat_map(&world, "Dungeon");
    let ogre = make_fighter(&world, "Ogre", Some(77.0), Some(2.0)).id;
    let lich = make_fighter(&world, "Lich", Some(88.0), None).id;
    let seen_token = map_items::insert_token(
        &world.state,
        &map.id,
        token_at(&ogre, "Visible Ogre", false),
    )
    .unwrap();
    let hidden_token =
        map_items::insert_token(&world.state, &map.id, token_at(&lich, "Secret Lich", true))
            .unwrap();
    let ids = vec![seen_token.id.clone(), hidden_token.id.clone()];
    add(&world.state, &map.id, &ids).unwrap();
    set_token_hp(&world.state, &seen_token.id, Some(41), Some(77)).unwrap();
    let values = vec![InitiativeValue {
        token_id: seen_token.id.clone(),
        value: Some(19.5),
    }];
    save_initiatives(&world.state, &map.id, &values).unwrap();
    write_battle_notes(&world.state, &map.id, "BATTLE-SECRET").unwrap();
    let pin = |label: &str, hidden: bool| taleward_lib::domain::map::PinInput {
        label: Some(label.into()),
        body: Some(text_doc("PIN-BODY-SECRET")),
        target_entity_id: Some(ogre.clone()),
        hidden,
        ..pin_input(PinKind::Pin)
    };
    let seen_pin =
        map_items::insert_pin(&world.state, &map.id, pin("Visible Door", false)).unwrap();
    let hidden_pin =
        map_items::insert_pin(&world.state, &map.id, pin("Secret Door", true)).unwrap();
    let area = AreaInput {
        rect: Rect {
            x: 0.0,
            y: 0.0,
            w: 10.0,
            h: 10.0,
        },
        body: Some("AREA-SECRET".into()),
    };
    map_items::insert_area(&world.state, &map.id, area).unwrap();
    Table {
        map: map.id,
        seen_token,
        hidden_token,
        seen_pin: seen_pin.id,
        hidden_pin: hidden_pin.id,
        world,
    }
}

impl Table {
    fn state(&self) -> &AppState {
        &self.world.state
    }

    fn player_json(&self) -> String {
        serde_json::to_string(&view(self.state()).unwrap()).unwrap()
    }
}

#[rstest]
fn nothing_is_shown_until_the_gm_shows_a_map(table: Table) {
    let v = view(table.state()).unwrap();

    assert!(v.map.is_none() && v.tokens.is_empty() && v.pins.is_empty() && v.fog.is_none());
    assert!(!v.blank && v.image.is_none() && v.view.is_none());
}

#[rstest]
fn the_view_holds_only_visible_tokens_and_pins(table: Table) {
    show_map(table.state(), &table.map).unwrap();

    let v = view(table.state()).unwrap();

    assert_eq!(v.map.unwrap().id, table.map);
    let tokens: Vec<_> = v.tokens.iter().map(|t| t.id.as_str()).collect();
    let pins: Vec<_> = v.pins.iter().map(|p| p.id.as_str()).collect();
    assert_eq!(tokens, [table.seen_token.id.as_str()]);
    assert_eq!(pins, [table.seen_pin.as_str()]);
    assert!(v.fog.is_some());
}

fn ids(v: &taleward_lib::domain::player::PlayerView) -> Vec<String> {
    let tokens = v.tokens.iter().map(|t| t.id.clone());
    tokens.chain(v.pins.iter().map(|p| p.id.clone())).collect()
}

fn changes(table: &Table, change: MapChange) -> Vec<PlayerChange> {
    with_open(table.state(), |o| changes_for(o, &change)).unwrap()
}

#[rstest]
fn tokens_and_pins_under_fog_are_not_in_the_view(table: Table) {
    paint_all(table.state(), &table.map, FogMode::Cover).unwrap();
    show_map(table.state(), &table.map).unwrap();

    let v = view(table.state()).unwrap();

    assert!(ids(&v).is_empty());
    assert!(!table.player_json().contains(&table.seen_token.id));
}

#[rstest]
fn revealing_fog_sends_what_it_uncovers_and_covering_again_removes_it(table: Table) {
    paint_all(table.state(), &table.map, FogMode::Cover).unwrap();
    show_map(table.state(), &table.map).unwrap();
    view(table.state()).unwrap();

    let revealed = paint_all(table.state(), &table.map, FogMode::Reveal).unwrap();
    let uncovered = changes(&table, MapChange::FogChanged(revealed));
    let covered = paint_all(table.state(), &table.map, FogMode::Cover).unwrap();
    let recovered = changes(&table, MapChange::FogChanged(covered));

    let upserted: Vec<_> = uncovered
        .iter()
        .filter_map(|c| match c {
            PlayerChange::TokenUpserted(t) => Some(t.id.clone()),
            PlayerChange::PinUpserted(p) => Some(p.id.clone()),
            _ => None,
        })
        .collect();
    assert_eq!(
        upserted,
        [table.seen_token.id.clone(), table.seen_pin.clone()]
    );
    assert!(!upserted.contains(&table.hidden_token.id));
    assert!(recovered.contains(&PlayerChange::TokenRemoved(table.seen_token.id.clone())));
    assert!(recovered.contains(&PlayerChange::PinRemoved(table.seen_pin.clone())));
}

#[rstest]
fn a_token_edit_under_fog_stays_unannounced(table: Table) {
    paint_all(table.state(), &table.map, FogMode::Cover).unwrap();
    show_map(table.state(), &table.map).unwrap();
    view(table.state()).unwrap();

    let out = changes(&table, MapChange::TokenUpserted(table.seen_token.clone()));

    assert!(out.is_empty());
}

#[rstest]
fn the_active_token_under_fog_is_not_announced(table: Table) {
    encounters::advance_turn(table.state(), &table.map).unwrap();
    paint_all(table.state(), &table.map, FogMode::Cover).unwrap();
    show_map(table.state(), &table.map).unwrap();

    assert_eq!(view(table.state()).unwrap().active_token_id, None);
}

#[rstest]
fn the_view_leaks_no_gm_data(table: Table) {
    encounters::advance_turn(table.state(), &table.map).unwrap();
    show_map(table.state(), &table.map).unwrap();

    let json = table.player_json();

    assert!(json.contains("Visible Ogre") && json.contains("Visible Door"));
    for secret in [
        table.hidden_token.id.as_str(),
        table.hidden_pin.as_str(),
        "Secret Lich",
        "Secret Door",
        "PIN-BODY-SECRET",
        "AREA-SECRET",
        "BATTLE-SECRET",
        table.seen_token.entity_id.as_deref().unwrap(),
        "hpMax",
        "\"hp\"",
        "initiative",
        "targetEntityId",
        "\"body\"",
        "\"name\"",
        "Dungeon",
    ] {
        assert!(!json.contains(secret), "leaked {secret}");
    }
}

#[rstest]
fn a_hidden_active_token_is_not_announced_in_the_view(table: Table) {
    show_map(table.state(), &table.map).unwrap();
    let mut active = None;
    while active.as_deref() != Some(table.hidden_token.id.as_str()) {
        active = encounters::advance_turn(table.state(), &table.map)
            .unwrap()
            .active_token_id;
    }

    assert_eq!(view(table.state()).unwrap().active_token_id, None);
}

#[rstest]
fn the_visible_active_token_is_in_the_view(table: Table) {
    show_map(table.state(), &table.map).unwrap();
    let mut active = None;
    while active.as_deref() != Some(table.seen_token.id.as_str()) {
        active = encounters::advance_turn(table.state(), &table.map)
            .unwrap()
            .active_token_id;
    }

    assert_eq!(
        view(table.state()).unwrap().active_token_id,
        Some(table.seen_token.id.clone())
    );
}

#[rstest]
fn deltas_follow_visibility_changes_of_the_shown_map(table: Table) {
    show_map(table.state(), &table.map).unwrap();
    view(table.state()).unwrap();
    let reveal = map_items::replace_token(
        table.state(),
        &table.hidden_token.id,
        token_at(
            table.hidden_token.entity_id.as_deref().unwrap(),
            "Secret Lich",
            false,
        ),
    )
    .unwrap();
    let hide = map_items::replace_token(
        table.state(),
        &table.seen_token.id,
        token_at(
            table.seen_token.entity_id.as_deref().unwrap(),
            "Visible Ogre",
            true,
        ),
    )
    .unwrap();

    let [revealed, hidden] = [reveal, hide].map(|t| {
        with_open(table.state(), |o| {
            changes_for(o, &MapChange::TokenUpserted(t))
        })
        .unwrap()
    });

    assert!(
        matches!(revealed.as_slice(), [PlayerChange::TokenUpserted(t)] if t.id == table.hidden_token.id)
    );
    assert_eq!(
        hidden,
        vec![PlayerChange::TokenRemoved(table.seen_token.id.clone())]
    );
}

#[rstest]
fn deltas_of_hidden_things_carry_nothing(table: Table) {
    show_map(table.state(), &table.map).unwrap();
    view(table.state()).unwrap();
    let hidden = ItemRef {
        map_id: table.map.clone(),
        id: table.hidden_token.id.clone(),
    };

    let removal = with_open(table.state(), |o| {
        changes_for(o, &MapChange::TokenRemoved(hidden))
    })
    .unwrap();

    assert!(removal.is_empty());
}

#[rstest]
fn nothing_is_forwarded_while_no_map_is_shown(table: Table) {
    let out = with_open(table.state(), |o| changes_for(o, &MapChange::Reloaded)).unwrap();

    assert!(out.is_empty());
}

#[rstest]
fn camera_image_and_blank_are_view_state(table: Table) {
    let asset = image_asset(&table.world, 20, 20, 9);
    show_map(table.state(), &table.map).unwrap();

    send_view(
        table.state(),
        Rect {
            x: 5.0,
            y: 6.0,
            w: 200.0,
            h: 100.0,
        },
    )
    .unwrap();
    let overlay = show_image(table.state(), &asset, "  Ogre portrait  ").unwrap();
    set_blank(table.state(), true).unwrap();
    let v = view(table.state()).unwrap();

    assert_eq!(
        v.view,
        Some(Rect {
            x: 5.0,
            y: 6.0,
            w: 200.0,
            h: 100.0
        })
    );
    assert_eq!(v.image.as_ref(), Some(&overlay));
    assert_eq!(overlay.title, "Ogre portrait");
    assert!(overlay.path.ends_with(".png") && v.blank);

    fit(table.state()).unwrap();
    hide_image(table.state()).unwrap();
    set_blank(table.state(), false).unwrap();
    let v = view(table.state()).unwrap();
    assert!(v.view.is_none() && v.image.is_none() && !v.blank);
}

#[rstest]
fn showing_a_map_resets_the_camera(table: Table) {
    show_map(table.state(), &table.map).unwrap();
    send_view(
        table.state(),
        Rect {
            x: 1.0,
            y: 1.0,
            w: 1.0,
            h: 1.0,
        },
    )
    .unwrap();

    show_map(table.state(), &table.map).unwrap();

    assert!(view(table.state()).unwrap().view.is_none());
}

#[rstest]
fn the_shown_image_only_carries_its_file_and_title(table: Table) {
    let asset = image_asset(&table.world, 20, 20, 9);
    show_image(table.state(), &asset, "Ogre").unwrap();

    let image = serde_json::to_value(view(table.state()).unwrap().image).unwrap();

    let mut keys: Vec<_> = image.as_object().unwrap().keys().cloned().collect();
    keys.sort();
    assert_eq!(keys, ["path", "title"]);
}

#[rstest]
fn commands_reject_unknown_ids_and_bad_input(table: Table) {
    assert!(matches!(
        show_map(table.state(), "nope"),
        Err(AppError::NotFound(_))
    ));
    assert!(matches!(
        show_image(table.state(), "nope", "x"),
        Err(AppError::NotFound(_))
    ));
    let bad = Rect {
        x: 0.0,
        y: 0.0,
        w: 0.0,
        h: 10.0,
    };
    assert!(matches!(
        send_view(table.state(), bad),
        Err(AppError::InvalidInput(_))
    ));
}

#[rstest]
fn a_trashed_shown_map_leaves_an_empty_view(table: Table) {
    show_map(table.state(), &table.map).unwrap();
    trash(table.state(), &table.map).unwrap();

    assert!(view(table.state()).unwrap().map.is_none());
}

#[rstest]
fn a_pin_of_a_link_kind_keeps_only_its_marker(table: Table) {
    let map = make_map(&table.world, "Elsewhere");
    let link = taleward_lib::domain::map::PinInput {
        target_map_id: Some(table.map.clone()),
        ..pin_input(PinKind::Link)
    };
    map_items::insert_pin(table.state(), &map.id, link).unwrap();
    show_map(table.state(), &map.id).unwrap();

    let json = table.player_json();

    assert!(json.contains("\"kind\":\"link\"") && !json.contains("targetMapId"));
}

// The Player Window and its events

struct Windows {
    app: App<MockRuntime>,
    player: Arc<Mutex<Vec<String>>>,
    gm: Arc<Mutex<Vec<String>>>,
}

/// A mock app with a GM ("main") and a Player window, each recording the events it receives.
fn windows(table: &Table) -> Windows {
    let app = mock_app();
    let source = table.world.campaign_dir();
    let state = AppState::default();
    taleward_lib::commands::campaign::open(&state, &source).unwrap();
    app.manage(state);
    app.manage(SettingsFile(table.world.dir.path().join("settings.json")));
    let record = |label: &str| {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let window = WebviewWindowBuilder::new(&app, label, WebviewUrl::default())
            .build()
            .unwrap();
        for event in [PLAYER_CHANGED, MAP_CHANGED] {
            let sink = Arc::clone(&seen);
            window.listen(event, move |e| {
                sink.lock()
                    .unwrap()
                    .push(format!("{event} {}", e.payload()));
            });
        }
        seen
    };
    Windows {
        player: record("player"),
        gm: record("main"),
        app,
    }
}

#[rstest]
fn only_the_player_window_gets_player_events_and_only_the_gm_gets_map_events(table: Table) {
    let w = windows(&table);
    let state = w.app.state::<AppState>();
    show_map(&state, &table.map).unwrap();
    let token = Token {
        hidden: false,
        ..table.seen_token.clone()
    };

    emit_change(w.app.handle(), MapChange::TokenUpserted(token));

    let player = w.player.lock().unwrap().join("\n");
    let gm = w.gm.lock().unwrap().join("\n");
    assert!(player.contains(PLAYER_CHANGED) && !player.contains(MAP_CHANGED));
    assert!(gm.contains(MAP_CHANGED) && !gm.contains(PLAYER_CHANGED));
}

#[rstest]
fn the_player_window_never_hears_about_hidden_tokens(table: Table) {
    let w = windows(&table);
    let state = w.app.state::<AppState>();
    show_map(&state, &table.map).unwrap();
    view(&state).unwrap();

    emit_change(
        w.app.handle(),
        MapChange::TokenUpserted(table.hidden_token.clone()),
    );

    assert!(w.player.lock().unwrap().is_empty());
    assert_eq!(w.gm.lock().unwrap().len(), 1);
}

#[rstest]
fn the_player_window_opens_once_and_closing_is_always_fine() {
    let app = mock_app();
    assert!(close_window(app.handle()).is_ok());

    open_window(app.handle()).unwrap();
    open_window(app.handle()).unwrap();

    assert_eq!(app.webview_windows().len(), 1);
    assert!(app.get_webview_window("player").is_some());
    assert!(close_window(app.handle()).is_ok());
}

/// The `kind` of every recorded event payload, in order.
fn kinds(seen: &Arc<Mutex<Vec<String>>>) -> Vec<String> {
    seen.lock()
        .unwrap()
        .iter()
        .map(|line| {
            let payload: Value = serde_json::from_str(line.split_once(' ').unwrap().1).unwrap();
            payload["kind"].as_str().unwrap().to_string()
        })
        .collect()
}

#[rstest]
fn player_wrappers_tell_the_player_window_what_changed(table: Table) {
    let w = windows(&table);
    let (app, st) = (|| w.app.handle().clone(), || w.app.state::<AppState>());
    let asset = image_asset(&table.world, 20, 20, 9);
    let rect = Rect {
        x: 1.0,
        y: 2.0,
        w: 30.0,
        h: 20.0,
    };

    player_window_open(app(), st()).unwrap();
    player_show_map(app(), st(), table.map.clone()).unwrap();
    player_send_view(app(), st(), rect).unwrap();
    player_fit(app(), st()).unwrap();
    player_show_image(app(), st(), asset, "Ogre".into()).unwrap();
    player_hide_image(app(), st()).unwrap();
    player_blank(app(), st(), true).unwrap();
    let status = player_status(app(), st()).unwrap();
    let seen = player_view(st()).unwrap();
    player_window_close(app()).unwrap();

    assert_eq!(
        kinds(&w.player),
        [
            "MapShown",
            "ViewSent",
            "Fit",
            "ShowImage",
            "HideImage",
            "Blank"
        ]
    );
    assert!(w.gm.lock().unwrap().is_empty());
    assert!(status.open && status.blank && !status.image_shown);
    assert_eq!(status.map_id.as_deref(), Some(table.map.as_str()));
    assert!(seen.map.is_some());
}

#[rstest]
fn fog_wrappers_tell_both_windows_and_undo_resets_the_fog(table: Table) {
    let w = windows(&table);
    let (app, st) = (|| w.app.handle().clone(), || w.app.state::<AppState>());
    let settings = || w.app.state::<SettingsFile>();
    player_show_map(app(), st(), table.map.clone()).unwrap();
    let point = FogPoint { x: 10.0, y: 10.0 };

    let stroke = fog_stroke_begin(st(), table.map.clone(), FogMode::Cover).unwrap();
    fog_stroke_add(app(), st(), stroke.clone(), vec![point], 4.0).unwrap();
    fog_stroke_end(st(), stroke).unwrap();
    let rect = FogRect {
        rect: Rect {
            x: 0.0,
            y: 0.0,
            w: 5.0,
            h: 5.0,
        },
        mode: FogMode::Reveal,
    };
    fog_rect(app(), st(), table.map.clone(), rect).unwrap();
    fog_cover_all(app(), st(), table.map.clone()).unwrap();
    fog_reveal_all(app(), st(), table.map.clone()).unwrap();
    undo_change(app(), settings(), st()).unwrap();
    redo_change(app(), settings(), st()).unwrap();

    // Besides the fog, the players hear about tokens and pins the fog uncovered or covered.
    let fog_only = |seen| {
        kinds(seen)
            .into_iter()
            .filter(|k| k == "FogChanged")
            .count()
    };
    assert_eq!(kinds(&w.gm), vec!["FogChanged"; 6]);
    assert_eq!(fog_only(&w.player), 6);
    assert_eq!(kinds(&w.player)[0], "MapShown");
    assert!(fog_mask(st(), table.map.clone()).unwrap().width > 0);
}
