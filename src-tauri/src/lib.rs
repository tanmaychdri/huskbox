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
use tauri::{
    Emitter, Manager,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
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
            let app_state = AppState::new(data_dir);
            let initial_settings = app_state.settings.load();
            app.manage(app_state);

            // Apply saved screen-capture protection setting to main & popup windows
            settings::apply_capture_protection(app.handle(), initial_settings.capture_protection);

            // Build system tray icon & context menu (Open / Lock / Quit)
            let open_item = MenuItem::with_id(app, "open", "Open HuskBox", true, None::<&str>)?;
            let lock_item = MenuItem::with_id(app, "lock", "Lock Vault", true, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let tray_menu = Menu::with_items(app, &[&open_item, &lock_item, &sep, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::with_id("huskbox-tray")
                .menu(&tray_menu)
                .tooltip("HuskBox — Offline Password Manager")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                    }
                    "lock" => {
                        if let Some(state) = app.try_state::<AppState>() {
                            state.vault.lock();
                            state.session.lock();
                        }
                        let _ = app.emit("huskbox://locked", ());
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let tray = tray_builder.build(app)?;
            app.manage(tray);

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
        .on_window_event(|window, event| {
            // Hide the main window to the system tray on close instead of destroying it,
            // so "Open HuskBox" / tray click can restore it immediately. ("Quit" exits.)
            if window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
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
            commands::vault_unlock_recovery,
            commands::vault_change_master_password,
            commands::vault_unlock_pin,
            commands::vault_set_pin,
            commands::vault_remove_pin,
            commands::vault_lock,
            commands::vault_reset,
            // Exclusions
            commands::exclusions_list,
            commands::exclusion_add,
            commands::exclusion_remove,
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
            // Health & Password History
            commands::vault_health_audit,
            commands::entry_get_history,
            commands::entry_reveal_history,
            commands::entry_restore_history,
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
            commands::settings_get_custom_theme,
            commands::settings_set_custom_theme,
            commands::settings_clear_custom_theme,
            // Autofill engine
            autofill::autofill_get_context,
            autofill::autofill_get_matches,
            autofill::autofill_fill,
            autofill::autofill_dismiss,
            autofill::autofill_resize,
        ])
        .run(tauri::generate_context!())
        .expect("error while running HuskBox");
}
