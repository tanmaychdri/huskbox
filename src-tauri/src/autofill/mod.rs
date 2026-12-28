// autofill/mod.rs — Autofill engine module
// Combines background window/form detection with keystroke injection.

pub mod detector;
pub mod filler;

use std::sync::Arc;
use tauri::{AppHandle, Manager, State};
use uuid::Uuid;

use crate::commands::AppState;
use crate::vault::model::EntryListItem;
pub use detector::{AutofillContext, DetectorState, start_autofill_service};

#[tauri::command]
pub fn autofill_get_context(
    detector: State<Arc<DetectorState>>,
) -> Option<AutofillContext> {
    detector.current_context.lock().ok().and_then(|c| c.clone())
}

#[tauri::command]
pub fn autofill_get_matches(
    query: Option<String>,
    state: State<AppState>,
    detector: State<Arc<DetectorState>>,
) -> Result<Vec<EntryListItem>, String> {
    let (proc_name, hint, window_title) = detector
        .current_context
        .lock()
        .ok()
        .and_then(|c| {
            c.as_ref().map(|ctx| {
                (
                    ctx.process_name.clone(),
                    ctx.domain_hint.clone(),
                    ctx.window_title.clone(),
                )
            })
        })
        .unwrap_or_default();

    state
        .vault
        .entries_match_autofill_ranked(&proc_name, &hint, &window_title, query.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn autofill_fill(
    entry_id: String,
    fill_password_only: Option<bool>,
    state: State<AppState>,
    detector: State<Arc<DetectorState>>,
    app: AppHandle,
) -> Result<(), String> {
    let uuid = entry_id.parse::<Uuid>().map_err(|e| e.to_string())?;

    // Hide popup immediately
    if let Some(popup) = app.get_webview_window("popup") {
        let _ = popup.hide();
    }

    // Get entry metadata and reveal password
    let meta = state.vault.entry_get_meta(&uuid).map_err(|e| e.to_string())?;
    let password = state.vault.entry_reveal_password(&uuid).map_err(|e| e.to_string())?;

    // Get target HWND
    let target_hwnd = detector
        .current_context
        .lock()
        .ok()
        .and_then(|c| c.as_ref().map(|ctx| ctx.target_hwnd))
        .unwrap_or(0);

    // Perform keystroke injection via SendInput
    filler::fill_credentials(
        target_hwnd,
        meta.username.as_deref(),
        &password,
        fill_password_only.unwrap_or(false),
    )
}

#[tauri::command]
pub fn autofill_dismiss(app: AppHandle) -> Result<(), String> {
    if let Some(popup) = app.get_webview_window("popup") {
        let _ = popup.hide();
    }
    Ok(())
}

#[tauri::command]
pub fn autofill_resize(height: f64, app: AppHandle) -> Result<(), String> {
    let clamped = height.clamp(120.0, 420.0);
    if let Some(popup) = app.get_webview_window("popup") {
        let _ = popup.set_size(tauri::LogicalSize::new(360.0, clamped));
    }
    Ok(())
}
