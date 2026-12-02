pub mod archive;
pub mod backups;
pub mod commands;
pub mod db;
pub mod domain;
pub mod error;
pub mod files;
pub mod library;
pub mod settings;
pub mod undo;

use commands::assets::{import_images, list_assets};
use commands::backups::{backup_warning, create_backup, list_backups, restore_backup};
use commands::campaign::{
    close_campaign, create_campaign, get_campaign, open_campaign, rename_campaign, set_background,
    set_currency, AppState,
};
use commands::dashboard::dashboard;
use commands::encounters::{
    add_all_to_initiative, add_to_initiative, apply_hp_change, duplicate_combatant, end_encounter,
    get_battle_notes, get_encounter, next_turn, remove_from_initiative, set_battle_notes, set_hp,
    set_initiatives, set_token_conditions,
};
use commands::entities::{
    create_entity, duplicate_entity, entity_backlinks, get_entity, list_entities, move_entity,
    set_favorite, update_entity,
};
use commands::events::{create_event, delete_event, journal_timeline, list_events, update_event};
use commands::factions::{
    add_faction_members, create_faction_member, faction_members, faction_relations,
    remove_faction_member, set_faction_member_role, set_faction_relation,
};
use commands::fog::{
    flush_all, flush_due, fog_cover_all, fog_mask, fog_rect, fog_reveal_all, fog_stroke_add,
    fog_stroke_begin, fog_stroke_end,
};
use commands::folders::{create_folder, delete_folder, list_folders, move_folder, rename_folder};
use commands::guided::{get_guided_path, save_guided_step, transfer_guided_step};
use commands::history::{history_status, redo_change, undo_change};
use commands::items::{assign_item, item_holders, set_in_party_chest, unassign_item};
use commands::map_items::{
    add_area, add_pin, add_token, move_pin, move_token, remove_area, remove_pin, remove_token,
    update_area, update_pin, update_token,
};
use commands::maps::{
    create_map, get_map, list_maps, map_of_place, map_panel, move_map, set_map_grid,
    set_map_viewport, trash_map, update_map, world_map_in_trash,
};
use commands::notes::{note_places, set_note_places};
use commands::packs::{export_pack, import_pack, preview_pack_export, preview_pack_import};
use commands::places::{create_place_inside, place_tree, set_place_parent};
use commands::player::{
    player_blank, player_fit, player_hide_image, player_send_view, player_show_image,
    player_show_map, player_status, player_view, player_window_close, player_window_open,
};
use commands::quests::{
    complete_quest, create_sub_quest, quest_chain, quest_chains, set_quest_status, toggle_objective,
};
use commands::scratchpad::{get_scratchpad, set_scratchpad};
use commands::search::search_entities;
use commands::settings::{
    app_settings, recent_campaigns, remove_recent_campaign, set_locale, SettingsFile,
};
use commands::systems::{
    duplicate_system, export_system, get_campaign_system, get_system, import_system, list_systems,
    preview_stats, preview_system_switch, remove_system, save_system, switch_campaign_system,
    LibraryDir,
};
use commands::time::{advance_time, set_calendar, set_game_time, set_weather};
use commands::transfer::{export_campaign_zip, export_markdown, import_campaign_zip};
use commands::trash::{empty_trash, list_trash, purge_entity, restore_entity, trash_entity};
use domain::map::MapChange;
use domain::player::PlayerChange;
use tauri::Manager;
use tauri_specta::{collect_commands, Builder};

/// How often the background thread looks for fog masks to save.
const FOG_POLL: std::time::Duration = std::time::Duration::from_millis(250);

/// Builds the specta builder holding every command exposed to the frontend.
fn specta_builder() -> Builder<tauri::Wry> {
    Builder::<tauri::Wry>::new()
        // Without this specta types every f64 as `number | null` (for NaN/Infinity). The UI
        // never sends those, so required floats stay `number`; `Option<f64>` keeps its null.
        .semantic_types(
            specta_typescript::semantic::Configuration::default().enable_lossless_floats(),
        )
        .commands(collect_commands![
            create_campaign::<tauri::Wry>,
            open_campaign::<tauri::Wry>,
            close_campaign::<tauri::Wry>,
            get_campaign,
            set_currency,
            rename_campaign,
            set_background,
            recent_campaigns,
            remove_recent_campaign,
            app_settings,
            set_locale,
            dashboard,
            list_systems,
            get_system,
            import_system,
            export_system,
            save_system,
            duplicate_system,
            remove_system,
            get_campaign_system,
            preview_system_switch,
            preview_stats,
            switch_campaign_system,
            list_entities,
            get_entity,
            create_entity,
            update_entity,
            duplicate_entity,
            set_favorite,
            move_entity,
            entity_backlinks,
            search_entities,
            set_quest_status,
            toggle_objective,
            complete_quest,
            create_sub_quest,
            quest_chain,
            quest_chains,
            set_in_party_chest,
            assign_item,
            unassign_item,
            item_holders,
            place_tree,
            set_place_parent,
            create_place_inside,
            set_note_places,
            note_places,
            map_of_place,
            get_scratchpad,
            set_scratchpad,
            get_guided_path,
            save_guided_step,
            transfer_guided_step,
            faction_members,
            add_faction_members,
            remove_faction_member,
            set_faction_member_role,
            create_faction_member,
            faction_relations,
            set_faction_relation,
            trash_entity,
            restore_entity,
            list_trash,
            purge_entity,
            empty_trash,
            list_folders,
            create_folder,
            rename_folder,
            move_folder,
            delete_folder,
            import_images,
            list_assets,
            set_game_time,
            advance_time,
            set_weather,
            set_calendar,
            list_events,
            create_event,
            update_event,
            delete_event,
            journal_timeline,
            list_maps,
            world_map_in_trash,
            get_map,
            create_map::<tauri::Wry>,
            update_map::<tauri::Wry>,
            set_map_grid::<tauri::Wry>,
            set_map_viewport,
            move_map::<tauri::Wry>,
            trash_map::<tauri::Wry>,
            map_panel,
            add_token::<tauri::Wry>,
            update_token::<tauri::Wry>,
            move_token::<tauri::Wry>,
            remove_token::<tauri::Wry>,
            add_pin::<tauri::Wry>,
            update_pin::<tauri::Wry>,
            move_pin::<tauri::Wry>,
            remove_pin::<tauri::Wry>,
            add_area::<tauri::Wry>,
            update_area::<tauri::Wry>,
            remove_area::<tauri::Wry>,
            get_encounter,
            add_to_initiative::<tauri::Wry>,
            add_all_to_initiative::<tauri::Wry>,
            remove_from_initiative::<tauri::Wry>,
            set_initiatives::<tauri::Wry>,
            next_turn::<tauri::Wry>,
            apply_hp_change::<tauri::Wry>,
            set_hp::<tauri::Wry>,
            set_token_conditions::<tauri::Wry>,
            duplicate_combatant::<tauri::Wry>,
            end_encounter::<tauri::Wry>,
            get_battle_notes,
            set_battle_notes,
            fog_stroke_begin,
            fog_stroke_add::<tauri::Wry>,
            fog_stroke_end,
            fog_rect::<tauri::Wry>,
            fog_cover_all::<tauri::Wry>,
            fog_reveal_all::<tauri::Wry>,
            fog_mask,
            player_window_open::<tauri::Wry>,
            player_window_close::<tauri::Wry>,
            player_show_map::<tauri::Wry>,
            player_send_view::<tauri::Wry>,
            player_fit::<tauri::Wry>,
            player_show_image::<tauri::Wry>,
            player_hide_image::<tauri::Wry>,
            player_blank::<tauri::Wry>,
            player_status::<tauri::Wry>,
            player_view,
            history_status,
            undo_change::<tauri::Wry>,
            redo_change::<tauri::Wry>,
            list_backups,
            backup_warning,
            create_backup,
            restore_backup::<tauri::Wry>,
            export_campaign_zip,
            import_campaign_zip::<tauri::Wry>,
            export_markdown,
            preview_pack_export,
            export_pack,
            preview_pack_import,
            import_pack
        ])
        .typ::<MapChange>()
        .typ::<PlayerChange>()
}

/// Replaces the Quit item (Cmd+Q) of the macOS app menu: the native one ends the process without
/// a close request, so pending text would be lost. The new one closes the main window, which
/// runs the same save-then-close flow. Quit from the Dock or at logout is not covered.
#[cfg(target_os = "macos")]
fn quit_through_main_window(app: &tauri::App) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem, MenuItemKind};
    const QUIT: &str = "quit";
    let menu = Menu::default(app.handle())?;
    if let Some(MenuItemKind::Submenu(app_menu)) = menu.items()?.into_iter().next() {
        let items = app_menu.items()?;
        let is_quit = |item: &MenuItemKind<_>| {
            matches!(item, MenuItemKind::Predefined(p)
                if p.text().is_ok_and(|t| t.to_lowercase().contains("quit")))
        };
        // The default menu ends with Quit, which is the fallback if its text is not recognised.
        if let Some(old) = items.iter().find(|i| is_quit(i)).or(items.last()) {
            app_menu.remove(old)?;
        }
        let quit = MenuItem::with_id(app, QUIT, "Quit Taleward", true, Some("Cmd+Q"))?;
        app_menu.append(&quit)?;
    }
    app.set_menu(menu)?;
    app.on_menu_event(|app, event| {
        if event.id() != QUIT {
            return;
        }
        match app.get_webview_window("main") {
            Some(window) => {
                // A minimized window could not show the "Close anyway?" question.
                let _ = window.unminimize();
                let _ = window.set_focus();
                let _ = window.close();
            }
            None => app.exit(0),
        }
    });
    Ok(())
}

/// Starts the Tauri application.
pub fn run() {
    let builder = specta_builder();

    #[cfg(debug_assertions)]
    builder
        .export(
            specta_typescript::Typescript::default(),
            "../src/bindings.ts",
        )
        .expect("failed to export TypeScript bindings");

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::default())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            let dir = data_dir.join("systems");
            std::fs::create_dir_all(&dir)?;
            app.manage(LibraryDir(dir));
            app.manage(SettingsFile(data_dir.join("settings.json")));
            #[cfg(target_os = "macos")]
            quit_through_main_window(app)?;
            // Debounced fog saving: masks that were quiet for a second are written to disk.
            let handle = app.handle().clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(FOG_POLL);
                let _ = flush_due(&handle.state::<AppState>());
            });
            Ok(())
        })
        .invoke_handler(builder.invoke_handler())
        // The Player Window must not keep the app alive once the GM window is gone.
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                window.app_handle().exit(0);
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building Taleward")
        .run(|app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                let _ = flush_all(&app.state::<AppState>());
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Regenerates `src/bindings.ts` so `cargo test` keeps it in sync.
    #[test]
    fn exports_typescript_bindings() {
        specta_builder()
            .export(
                specta_typescript::Typescript::default(),
                concat!(env!("CARGO_MANIFEST_DIR"), "/../src/bindings.ts"),
            )
            .unwrap();
    }

    #[test]
    fn bindings_type_required_floats_as_number() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../src/bindings.ts");
        specta_builder()
            .export(specta_typescript::Typescript::default(), path)
            .unwrap();
        let bindings = std::fs::read_to_string(path).unwrap();

        assert!(bindings.contains("\tscale: number,"));
        assert!(!bindings.contains("scale: number | null"));
    }
}
