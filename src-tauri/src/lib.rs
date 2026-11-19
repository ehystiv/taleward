pub mod commands;
pub mod db;
pub mod domain;
pub mod error;
pub mod undo;

use commands::assets::{import_images, list_assets};
use commands::campaign::{
    close_campaign, create_campaign, get_campaign, list_systems, open_campaign, AppState,
};
use commands::entities::{
    create_entity, duplicate_entity, get_entity, list_entities, move_entity, set_favorite,
    update_entity,
};
use commands::folders::{create_folder, delete_folder, list_folders, move_folder, rename_folder};
use commands::trash::{empty_trash, list_trash, purge_entity, restore_entity, trash_entity};
use tauri_specta::{collect_commands, Builder};

/// Builds the specta builder holding every command exposed to the frontend.
fn specta_builder() -> Builder<tauri::Wry> {
    Builder::<tauri::Wry>::new().commands(collect_commands![
        create_campaign::<tauri::Wry>,
        open_campaign::<tauri::Wry>,
        close_campaign,
        get_campaign,
        list_systems,
        list_entities,
        get_entity,
        create_entity,
        update_entity,
        duplicate_entity,
        set_favorite,
        move_entity,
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
        list_assets
    ])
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
        .invoke_handler(builder.invoke_handler())
        .run(tauri::generate_context!())
        .expect("error while running Taleward");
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
}
