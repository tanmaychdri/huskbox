// vault/export.rs — Offline browser-compatible CSV password exporter
//
// Format: name,url,username,password,note,tags,favorite
//   - First 5 columns match Chromium/Chrome/Edge/Brave CSV export headers for direct import.
//   - Extra `tags` and `favorite` columns preserve metadata when re-importing into HuskBox.
//
// Security rules:
//   - Export runs entirely inside Rust; plaintext passwords never cross IPC to React.
//   - Temporary secret buffers are zeroized promptly after writing.
//   - Logs contain metadata counts only.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

use chrono::Utc;
use serde::{Deserialize, Serialize};
use zeroize::{Zeroize, Zeroizing};

use crate::error::AppError;
use super::model::EntryType;
use super::store::VaultStore;

const CSV_HEADER: &str = "name,url,username,password,note,tags,favorite\n";

/// Options controlling CSV export scope.
#[derive(Debug, Clone, Deserialize)]
pub struct ExportOptions {
    #[serde(default = "default_true")]
    pub logins_only: bool,
}

impl Default for ExportOptions {
    fn default() -> Self {
        Self { logins_only: true }
    }
}

fn default_true() -> bool {
    true
}

/// Non-secret summary returned to the UI after writing the CSV export file.
#[derive(Debug, Clone, Serialize)]
pub struct ExportSummary {
    pub path: String,
    pub exported_count: usize,
}

/// Escape a single CSV field according to RFC 4180 without altering the logical value.
fn escape_csv_field(value: &str) -> String {
    if value.contains([',', '"', '\n', '\r']) {
        let mut out = String::with_capacity(value.len() + 2);
        out.push('"');
        for ch in value.chars() {
            if ch == '"' {
                out.push('"');
            }
            out.push(ch);
        }
        out.push('"');
        out
    } else {
        value.to_string()
    }
}

/// Build an RFC 4180 CSV export string directly from the unlocked `VaultStore`.
/// Returns a `Zeroizing<String>` containing the CSV plus the count of exported entries.
pub fn build_csv_from_store(
    store: &VaultStore,
    logins_only: bool,
) -> Result<(Zeroizing<String>, usize), AppError> {
    let items = store.entries_list(None)?;
    let mut csv = Zeroizing::new(String::from(CSV_HEADER));
    let mut exported_count = 0usize;

    for item in items {
        if logins_only && item.entry_type != EntryType::Login {
            continue;
        }

        let mut full = store.entry_get_full(&item.id)?;
        let mut password = Zeroizing::new(match full.entry_type {
            EntryType::SecureNote => String::new(),
            _ => store.entry_reveal_password(&item.id)?,
        });

        let url = full
            .url_patterns
            .first()
            .map(String::as_str)
            .unwrap_or("");
        let username = full.username.as_deref().unwrap_or("");
        let notes = full.notes.as_deref().unwrap_or("");
        let tags = full.tags.join(";");
        let favorite = if full.favorite { "1" } else { "0" };

        let mut esc_title = escape_csv_field(&full.title);
        let mut esc_url = escape_csv_field(url);
        let mut esc_user = escape_csv_field(username);
        let mut esc_pass = Zeroizing::new(escape_csv_field(&password));
        let mut esc_notes = Zeroizing::new(escape_csv_field(notes));
        let esc_tags = escape_csv_field(&tags);

        csv.push_str(&esc_title);
        csv.push(',');
        csv.push_str(&esc_url);
        csv.push(',');
        csv.push_str(&esc_user);
        csv.push(',');
        csv.push_str(&esc_pass);
        csv.push(',');
        csv.push_str(&esc_notes);
        csv.push(',');
        csv.push_str(&esc_tags);
        csv.push(',');
        csv.push_str(favorite);
        csv.push('\n');

        // Zeroize per-entry buffers immediately after appending.
        esc_title.zeroize();
        esc_url.zeroize();
        esc_user.zeroize();
        esc_pass.zeroize();
        esc_notes.zeroize();
        password.zeroize();
        if let Some(ref mut n) = full.notes {
            n.zeroize();
        }

        exported_count += 1;
    }

    Ok((csv, exported_count))
}

/// Choose a unique export file path inside `dir` without overwriting existing files.
fn unique_export_path(dir: &Path) -> PathBuf {
    let stamp = Utc::now().format("%Y-%m-%d-%H%M%S");
    let base = dir.join(format!("huskbox-export-{stamp}.csv"));
    if !base.exists() {
        return base;
    }

    for counter in 1..=999 {
        let candidate = dir.join(format!("huskbox-export-{stamp}-{counter}.csv"));
        if !candidate.exists() {
            return candidate;
        }
    }

    dir.join(format!("huskbox-export-{}.csv", uuid::Uuid::new_v4()))
}

/// Export vault entries directly to a browser-compatible CSV file inside `dir`.
pub fn export_csv_to_dir(
    store: &VaultStore,
    dir: &Path,
    logins_only: bool,
) -> Result<ExportSummary, AppError> {
    fs::create_dir_all(dir)?;
    let (csv, exported_count) = build_csv_from_store(store, logins_only)?;
    let target_path = unique_export_path(dir);

    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&target_path)?;
    file.write_all(csv.as_bytes())?;
    file.sync_all()?;

    tracing::info!(exported_count, logins_only, "Vault CSV export completed");

    Ok(ExportSummary {
        path: target_path.to_string_lossy().to_string(),
        exported_count,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vault::import::{import_csv_into_store, ImportOptions};
    use crate::vault::model::EntryDraft;
    use uuid::Uuid;

    #[test]
    fn test_escape_csv_field() {
        assert_eq!(escape_csv_field("simple"), "simple");
        assert_eq!(escape_csv_field("a,b"), "\"a,b\"");
        assert_eq!(escape_csv_field("a\"b"), "\"a\"\"b\"");
        assert_eq!(escape_csv_field("line1\nline2"), "\"line1\nline2\"");
        assert_eq!(escape_csv_field("=SUM(A1)+pw"), "=SUM(A1)+pw");
    }

    #[test]
    fn test_export_logins_only_and_all() {
        let dir = std::env::temp_dir().join(format!("huskbox_export_test_{}", Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let store = VaultStore::new(dir.join("vault.db"));
        store.create(&[0x44u8; 32], "{}").unwrap();

        store
            .entry_save(&EntryDraft {
                id: None,
                entry_type: EntryType::Login,
                title: "GitHub".to_string(),
                username: Some("alice@example.com".to_string()),
                password: Some("s3cr3t,p@ss\"word".to_string()),
                url_patterns: vec!["https://github.com/login".to_string()],
                app_patterns: Vec::new(),
                notes: Some("Line 1\nLine 2".to_string()),
                tags: vec!["dev".to_string(), "work".to_string()],
                favorite: true,
            })
            .unwrap();

        store
            .entry_save(&EntryDraft {
                id: None,
                entry_type: EntryType::SecureNote,
                title: "Recovery".to_string(),
                username: None,
                password: None,
                url_patterns: Vec::new(),
                app_patterns: Vec::new(),
                notes: Some("secret note".to_string()),
                tags: Vec::new(),
                favorite: false,
            })
            .unwrap();

        let logins_summary = export_csv_to_dir(&store, &dir, true).unwrap();
        assert_eq!(logins_summary.exported_count, 1);
        let logins_csv = fs::read_to_string(&logins_summary.path).unwrap();
        assert!(logins_csv.starts_with(CSV_HEADER));
        assert!(logins_csv.contains("GitHub"));
        assert!(!logins_csv.contains("Recovery"));

        let all_summary = export_csv_to_dir(&store, &dir, false).unwrap();
        assert_eq!(all_summary.exported_count, 2);
        assert_ne!(logins_summary.path, all_summary.path);

        // Full round-trip into a brand-new vault verifies exact secret preservation.
        let store2 = VaultStore::new(dir.join("vault2.db"));
        store2.create(&[0x55u8; 32], "{}").unwrap();
        let import_summary = import_csv_into_store(
            &store2,
            &logins_csv,
            &ImportOptions {
                skip_duplicates: true,
                default_tag: None,
            },
        )
        .unwrap();
        assert_eq!(import_summary.imported_count, 1);

        let items = store2.entries_list(None).unwrap();
        let gh = &items[0];
        assert_eq!(gh.title, "GitHub");
        assert!(gh.favorite);
        assert_eq!(gh.tags, vec!["dev", "work"]);
        assert_eq!(
            store2.entry_reveal_password(&gh.id).unwrap(),
            "s3cr3t,p@ss\"word"
        );
        assert_eq!(
            store2.entry_get_full(&gh.id).unwrap().notes.as_deref(),
            Some("Line 1\nLine 2")
        );

        store.lock();
        store2.lock();
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_export_empty_vault() {
        let dir = std::env::temp_dir().join(format!("huskbox_export_empty_{}", Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let store = VaultStore::new(dir.join("vault.db"));
        store.create(&[0x66u8; 32], "{}").unwrap();

        let (csv, count) = build_csv_from_store(&store, true).unwrap();
        assert_eq!(count, 0);
        assert_eq!(&*csv, CSV_HEADER);

        store.lock();
        let _ = fs::remove_dir_all(&dir);
    }
}
