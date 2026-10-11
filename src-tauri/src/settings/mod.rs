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
        std::fs::write(&self.path, json)?;
        Ok(())
    }
}
