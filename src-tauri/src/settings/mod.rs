// settings/mod.rs — application settings (non-secret UI prefs)

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use crate::error::AppError;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    pub theme: String,           // "dark" | "light" | "auto"
    pub accent_color: String,    // hex color
    pub auto_lock_minutes: u32,  // 0 = never
    pub clipboard_clear_secs: u32,
    pub start_with_windows: bool,
    pub capture_protection: bool,
    pub hello_grace_minutes: u32, // 0 = ask every time
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "dark".to_string(),
            accent_color: "#6C8CFF".to_string(),
            auto_lock_minutes: 15,
            clipboard_clear_secs: 15,
            start_with_windows: false,
            capture_protection: true,
            hello_grace_minutes: 0,
        }
    }
}

pub struct SettingsStore {
    path: PathBuf,
}

impl SettingsStore {
    pub fn new(path: PathBuf) -> Self {
        Self { path }
    }

    pub fn load(&self) -> AppSettings {
        match std::fs::read_to_string(&self.path) {
            Ok(content) => serde_json::from_str(&content).unwrap_or_default(),
            Err(_) => AppSettings::default(),
        }
    }

    pub fn save(&self, settings: &AppSettings) -> Result<(), AppError> {
        let json = serde_json::to_string_pretty(settings)?;
        atomic_write(&self.path, json.as_bytes())
    }
}

/// Write bytes atomically (temp sibling + fsync + rename) so crashes or power
/// loss never leave behind truncated/corrupt JSON or secret files.
pub fn atomic_write(path: &std::path::Path, bytes: &[u8]) -> Result<(), AppError> {
    use std::io::Write;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let tmp_name = format!(
        ".{}.tmp",
        path.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("huskbox")
    );
    let tmp_path = path.with_file_name(tmp_name);
    {
        let mut file = std::fs::File::create(&tmp_path)?;
        file.write_all(bytes)?;
        file.sync_all()?;
    }
    std::fs::rename(&tmp_path, path)?;
    Ok(())
}

/// Apply screen-capture protection to HuskBox windows using Tauri's native
/// Windows `SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)` wrapper.
/// Skips the hidden `popup` window to avoid Windows rendering a blank framed window
/// while it is supposed to stay hidden; `show_popup` applies it when shown.
pub fn apply_capture_protection(app: &tauri::AppHandle, enabled: bool) {
    use tauri::Manager;
    if let Some(main_win) = app.get_webview_window("main") {
        if let Err(err) = main_win.set_content_protected(enabled) {
            tracing::warn!(window = "main", error = %err, "Failed to update capture protection");
        }
    }
    if let Some(popup) = app.get_webview_window("popup") {
        if popup.is_visible().unwrap_or(false) {
            if let Err(err) = popup.set_content_protected(enabled) {
                tracing::warn!(window = "popup", error = %err, "Failed to update capture protection");
            }
        }
    }
}

/// Add or remove HuskBox from the current user's Windows startup Run registry key.
pub fn apply_start_with_windows(enabled: bool) -> Result<(), AppError> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        const RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
        const VALUE_NAME: &str = "HuskBox";

        let status = if enabled {
            let exe_path = std::env::current_exe().map_err(AppError::Io)?;
            let exe_quoted = format!("\"{}\"", exe_path.to_string_lossy());
            std::process::Command::new("reg")
                .args(["add", RUN_KEY, "/v", VALUE_NAME, "/t", "REG_SZ", "/d", &exe_quoted, "/f"])
                .creation_flags(CREATE_NO_WINDOW)
                .status()
                .map_err(AppError::Io)?
        } else {
            let st = std::process::Command::new("reg")
                .args(["delete", RUN_KEY, "/v", VALUE_NAME, "/f"])
                .creation_flags(CREATE_NO_WINDOW)
                .status()
                .map_err(AppError::Io)?;
            // `reg delete` returns exit code 1 if the value was already absent — treat as success.
            if st.success() || st.code() == Some(1) {
                return Ok(());
            }
            st
        };

        if !status.success() {
            return Err(AppError::Other(
                "Failed to update Windows startup setting".to_string(),
            ));
        }
    }

    #[cfg(not(windows))]
    {
        let _ = enabled;
    }

    Ok(())
}
