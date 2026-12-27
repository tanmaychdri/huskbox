// HuskBox — Rust core library
// Modules: crypto, vault, auth, commands, settings
// Rule: no unwrap() outside tests, no secrets in logs

pub mod autofill;
pub mod commands;
pub mod crypto;
pub mod vault;
pub mod auth;
pub mod settings;
pub mod error;

pub use error::AppError;

use commands::AppState;
use tauri::Manager;
use tracing_subscriber::EnvFilter;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Initialize tracing (metadata only — never logs secrets)
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| EnvFilter::new("huskbox=info,warn")),
        )
        .with_target(false)
        .init();

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            // Determine data directory: %APPDATA%\HuskBox
            let data_dir = app
                .path()
                .app_data_dir()
                .expect("Failed to resolve app data dir");
            std::fs::create_dir_all(&data_dir)
                .expect("Failed to create app data dir");

            tracing::info!(path = %data_dir.display(), "App data dir");

            // Register managed state
            app.manage(AppState::new(data_dir));

            // Initialize and register autofill detector state & service
            let detector_state = std::sync::Arc::new(autofill::DetectorState::new());
            app.manage(detector_state.clone());
            autofill::start_autofill_service(app.handle().clone(), detector_state);

            // Ensure main window has the app icon explicitly applied
            if let Some(main_win) = app.get_webview_window("main") {
                if let Some(icon) = app.default_window_icon() {
                    let _ = main_win.set_icon(icon.clone());
                } else if let Ok(img) = tauri::image::Image::from_bytes(include_bytes!("../icons/128x128.png")) {
                    let _ = main_win.set_icon(img);
                }
            }

            // Ensure popup window starts hidden
            if let Some(popup) = app.get_webview_window("popup") {
                let _ = popup.hide();
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Vault lifecycle
            commands::vault_exists,
            commands::vault_has_pin,
            commands::vault_has_face_id,
            commands::vault_get_face_template,
            commands::vault_set_face_id,
            commands::vault_unlock_face_id,
            commands::vault_remove_face_id,
            commands::vault_create,
            commands::vault_unlock_master,
            commands::vault_unlock_pin,
            commands::vault_set_pin,
            commands::vault_lock,
            commands::vault_reset,
            // Auth
            commands::auth_check_hello_available,
            // Entries
            commands::entries_list,
            commands::entry_get,
            commands::entry_get_full,
            commands::entry_reveal,
            commands::entry_save,
            commands::entry_delete,
            // Trash Bin
            commands::entries_list_trash,
            commands::entry_restore,
            commands::entry_delete_permanent,
            commands::entries_empty_trash,
            // Browser CSV Import / Export / Purge
            commands::vault_preview_csv,
            commands::vault_import_csv,
            commands::vault_export_csv,
            commands::vault_purge_entries,
            // Generator
            commands::generator_generate,
            // Crypto utils
            commands::crypto_benchmark_kdf,
            // Settings
            commands::settings_get,
            commands::settings_set,
            // Autofill engine
            autofill::autofill_get_context,
            autofill::autofill_get_matches,
            autofill::autofill_fill,
            autofill::autofill_dismiss,
        ])
        .run(tauri::generate_context!())
        .expect("error while running HuskBox");
}
