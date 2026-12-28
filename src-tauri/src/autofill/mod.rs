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
    // If a query is provided, search with it
    if let Some(ref q) = query {
        if !q.is_empty() {
            return state.vault.entries_list(Some(q)).map_err(|e| e.to_string());
        }
    }

    // Otherwise, score matches across app_patterns, url_patterns, title, and username
    let (proc_name, hint) = detector
        .current_context
        .lock()
        .ok()
        .and_then(|c| {
            c.as_ref()
                .map(|ctx| (ctx.process_name.clone(), ctx.domain_hint.clone()))
        })
        .unwrap_or_default();

    if !proc_name.is_empty() || !hint.is_empty() {
        if let Ok(matches) = state.vault.entries_match_autofill(&proc_name, &hint) {
            if !matches.is_empty() {
                return Ok(matches);
            }
        }
    }

    // Fall back to all entries
    state.vault.entries_list(None).map_err(|e| e.to_string())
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
