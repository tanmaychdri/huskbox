// vault/import.rs — Offline browser CSV password importer
//
// Supports exports from:
//   - Chrome / Edge / Brave / Opera / Vivaldi / Arc (name,url,username,password,note)
//   - Firefox (url,username,password,httpRealm,formActionOrigin,guid,timeCreated,...)
//   - Safari / iCloud Keychain (Title,URL,Username,Password,Notes,OTPAuth)
//   - Bitwarden / generic password managers (login_uri,login_username,login_password,folder,favorite,notes)
//
// Security rules:
//   - Pure local parsing (no network, no new dependencies).
//   - Passwords and notes are zeroized promptly after encryption.
//   - Preview responses never include raw passwords or notes.
//   - Logs contain metadata counts only.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use zeroize::Zeroize;

use crate::error::AppError;
use super::model::{EntryDraft, EntryListItem, EntryType};
use super::store::VaultStore;

/// Safety cap for imported CSV files (10 MB).
const MAX_CSV_BYTES: usize = 10 * 1024 * 1024;
/// Maximum number of sample rows returned in the redacted preview.
const MAX_PREVIEW_ROWS: usize = 8;
/// Maximum number of non-secret row errors reported back in the summary.
const MAX_REPORTED_ERRORS: usize = 10;

/// Options controlling CSV import behavior.
#[derive(Debug, Clone, Deserialize)]
pub struct ImportOptions {
    #[serde(default = "default_true")]
    pub skip_duplicates: bool,
    #[serde(default = "default_tag")]
    pub default_tag: Option<String>,
}

impl Default for ImportOptions {
    fn default() -> Self {
        Self {
            skip_duplicates: true,
            default_tag: default_tag(),
        }
    }
}

fn default_true() -> bool {
    true
}

fn default_tag() -> Option<String> {
    Some("imported".to_string())
}

/// Redacted preview row returned to the UI (never contains passwords or notes).
#[derive(Debug, Clone, Serialize)]
pub struct CsvPreviewRow {
    pub title: String,
    pub username: Option<String>,
    pub url: Option<String>,
    pub has_password: bool,
    pub is_duplicate: bool,
    pub skipped: bool,
    pub skip_reason: Option<String>,
}

/// Non-secret summary shown before confirming import.
#[derive(Debug, Clone, Serialize)]
pub struct CsvImportPreview {
    pub format: String,
    pub headers: Vec<String>,
    pub total_rows: usize,
    pub ready_count: usize,
    pub duplicate_count: usize,
    pub skipped_count: usize,
    pub sample_rows: Vec<CsvPreviewRow>,
}

/// Summary returned after importing entries into the encrypted vault.
#[derive(Debug, Clone, Serialize)]
pub struct ImportSummary {
    pub format: String,
    pub total_rows: usize,
    pub imported_count: usize,
    pub duplicate_count: usize,
    pub skipped_count: usize,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone)]
struct CsvColumnMap {
    format: String,
    title: Option<usize>,
    url: Option<usize>,
    username: Option<usize>,
    password: Option<usize>,
    notes: Option<usize>,
    tags: Option<usize>,
    favorite: Option<usize>,
}

struct ParsedRow {
    draft: EntryDraft,
    dedup_key: String,
    has_password: bool,
    url_display: Option<String>,
    skip_reason: Option<String>,
}

/// Parse RFC 4180 CSV text into records.
/// Handles UTF-8 BOM, CRLF/LF/CR line endings, quoted fields with commas/newlines,
/// and doubled-quote escapes (`""`).
fn parse_csv_records(input: &str) -> Result<Vec<Vec<String>>, AppError> {
    if input.len() > MAX_CSV_BYTES {
        return Err(AppError::Vault(
            "CSV file is too large (maximum 10 MB).".to_string(),
        ));
    }

    let trimmed = input.strip_prefix('\u{feff}').unwrap_or(input);
    let mut chars = trimmed.chars().peekable();
    let mut records: Vec<Vec<String>> = Vec::new();
    let mut row: Vec<String> = Vec::new();
    let mut field = String::new();
    let mut in_quotes = false;
    let mut field_started_quoted = false;

    while let Some(ch) = chars.next() {
        if in_quotes {
            if ch == '"' {
                if chars.peek() == Some(&'"') {
                    chars.next();
                    field.push('"');
                } else {
                    in_quotes = false;
                }
            } else {
                field.push(ch);
            }
        } else {
            match ch {
                '"' if field.is_empty() && !field_started_quoted => {
                    in_quotes = true;
                    field_started_quoted = true;
                }
                ',' => {
                    row.push(std::mem::take(&mut field));
                    field_started_quoted = false;
                }
                '\r' => {
                    if chars.peek() == Some(&'\n') {
                        chars.next();
                    }
                    row.push(std::mem::take(&mut field));
                    field_started_quoted = false;
                    if !is_blank_row(&row) {
                        records.push(std::mem::take(&mut row));
                    } else {
                        row.clear();
                    }
                }
                '\n' => {
                    row.push(std::mem::take(&mut field));
                    field_started_quoted = false;
                    if !is_blank_row(&row) {
                        records.push(std::mem::take(&mut row));
                    } else {
                        row.clear();
                    }
                }
                _ => {
                    field.push(ch);
                }
            }
        }
    }

    if in_quotes {
        field.zeroize();
        for mut cell in row {
            cell.zeroize();
        }
        return Err(AppError::Vault(
            "Invalid CSV format: unclosed quoted field.".to_string(),
        ));
    }

    if !field.is_empty() || !row.is_empty() || field_started_quoted {
        row.push(field);
        if !is_blank_row(&row) {
            records.push(row);
        }
    }

    Ok(records)
}

fn is_blank_row(row: &[String]) -> bool {
    row.iter().all(|cell| cell.trim().is_empty())
}

fn detect_columns(headers: &[String]) -> Result<CsvColumnMap, AppError> {
    let normalized: Vec<String> = headers
        .iter()
        .map(|h| h.trim().to_ascii_lowercase())
        .collect();

    let find = |candidates: &[&str]| -> Option<usize> {
        candidates
            .iter()
            .find_map(|c| normalized.iter().position(|h| h == c))
    };

    let title = find(&["name", "title", "label", "website name", "site", "service"]);
    let url = find(&["url", "login_uri", "origin", "website", "uri", "hostname", "host"]);
    let username = find(&[
        "username",
        "login_username",
        "user",
        "login",
        "email",
        "account",
    ]);
    let password = find(&["password", "login_password", "pass", "passwd", "secret"]);
    let notes = find(&["note", "notes", "comment", "comments", "extra", "description"]);
    let tags = find(&["folder", "grouping", "group", "tags", "tag"]);
    let favorite = find(&["favorite", "fav"]);

    if password.is_none() && url.is_none() && username.is_none() {
        return Err(AppError::Vault(
            "Unrecognized CSV format. Expected browser password columns such as url, username, and password."
                .to_string(),
        ));
    }

    let format = if normalized.iter().any(|h| h == "login_uri" || h == "login_password") {
        "Bitwarden"
    } else if normalized
        .iter()
        .any(|h| h == "httprealm" || h == "formactionorigin" || h == "timecreated")
    {
        "Firefox"
    } else if normalized.iter().any(|h| h == "otpauth") {
        "Safari"
    } else if title.is_some() && url.is_some() && username.is_some() && password.is_some() {
        "Chrome / Edge / Chromium"
    } else {
        "Generic CSV"
    }
    .to_string();

    Ok(CsvColumnMap {
        format,
        title,
        url,
        username,
        password,
        notes,
        tags,
        favorite,
    })
}

fn get_cell<'a>(row: &'a [String], idx: Option<usize>) -> Option<&'a str> {
    idx.and_then(|i| row.get(i)).map(|s| s.trim())
}

fn extract_host(url: &str) -> String {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return String::new();
    }

    let without_scheme = if let Some(pos) = trimmed.find("://") {
        &trimmed[pos + 3..]
    } else {
        trimmed
    };

    let authority = without_scheme
        .split(['/', '?', '#'])
        .next()
        .unwrap_or("")
        .trim();

    // Strip userinfo@ if present
    let host_port = authority
        .rsplit('@')
        .next()
        .unwrap_or(authority)
        .trim();

    // Handle IPv6 literals loosely; otherwise strip port
    let host = if host_port.starts_with('[') {
        host_port
    } else {
        host_port.split(':').next().unwrap_or(host_port)
    };

    let lower = host.to_ascii_lowercase();
    lower
        .strip_prefix("www.")
        .unwrap_or(&lower)
        .to_string()
}

fn build_dedup_key(url: Option<&str>, title: &str, username: Option<&str>) -> String {
    let primary = url
        .map(extract_host)
        .filter(|h| !h.is_empty())
        .unwrap_or_else(|| title.trim().to_ascii_lowercase());
    let user = username
        .map(|u| u.trim().to_ascii_lowercase())
        .unwrap_or_default();
    format!("{primary}\0{user}")
}

fn build_existing_keys(existing: &[EntryListItem]) -> HashSet<String> {
    let mut keys = HashSet::new();
    for item in existing {
        if item.entry_type != EntryType::Login {
            continue;
        }
        if item.url_patterns.is_empty() {
            keys.insert(build_dedup_key(None, &item.title, item.username.as_deref()));
        } else {
            for u in &item.url_patterns {
                keys.insert(build_dedup_key(
                    Some(u.as_str()),
                    &item.title,
                    item.username.as_deref(),
                ));
            }
        }
    }
    keys
}

fn parse_favorite(val: Option<&str>) -> bool {
    matches!(
        val.map(|s| s.to_ascii_lowercase()).as_deref(),
        Some("1") | Some("true") | Some("yes")
    )
}

fn normalize_default_tag(options: &ImportOptions) -> Option<String> {
    options
        .default_tag
        .as_deref()
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .map(str::to_string)
}

fn parse_row(
    row: &[String],
    cols: &CsvColumnMap,
    default_tag: Option<&str>,
) -> ParsedRow {
    let raw_title = get_cell(row, cols.title).unwrap_or("");
    let raw_url = get_cell(row, cols.url).unwrap_or("");
    let raw_username = get_cell(row, cols.username).unwrap_or("");
    let raw_password = cols
        .password
        .and_then(|i| row.get(i))
        .map(|s| s.as_str())
        .unwrap_or("");
    let raw_notes = cols
        .notes
        .and_then(|i| row.get(i))
        .map(|s| s.trim())
        .unwrap_or("");
    let raw_tags = get_cell(row, cols.tags).unwrap_or("");
    let favorite = parse_favorite(get_cell(row, cols.favorite));

    let url_opt = if !raw_url.is_empty() {
        Some(raw_url.to_string())
    } else {
        None
    };

    let username_opt = if !raw_username.is_empty() {
        Some(raw_username.to_string())
    } else {
        None
    };

    let has_password = !raw_password.is_empty();
    let password_opt = if has_password {
        Some(raw_password.to_string())
    } else {
        None
    };

    let notes_opt = if !raw_notes.is_empty() {
        Some(raw_notes.to_string())
    } else {
        None
    };

    let title = if !raw_title.is_empty() {
        raw_title.to_string()
    } else {
        let host = extract_host(raw_url);
        if !host.is_empty() {
            host
        } else if !raw_username.is_empty() {
            raw_username.to_string()
        } else {
            "Imported Login".to_string()
        }
    };

    let mut tags: Vec<String> = Vec::new();
    if let Some(tag) = default_tag {
        tags.push(tag.to_string());
    }
    for part in raw_tags.split([',', ';']) {
        let t = part.trim();
        if !t.is_empty() && !tags.iter().any(|existing| existing.eq_ignore_ascii_case(t)) {
            tags.push(t.to_string());
        }
    }

    let url_patterns = url_opt.clone().into_iter().collect::<Vec<_>>();
    let dedup_key = build_dedup_key(url_opt.as_deref(), &title, username_opt.as_deref());

    let skip_reason = if !has_password && username_opt.is_none() {
        Some("Missing username and password".to_string())
    } else {
        None
    };

    let draft = EntryDraft {
        id: None,
        entry_type: EntryType::Login,
        title,
        username: username_opt,
        password: password_opt,
        url_patterns,
        app_patterns: Vec::new(),
        notes: notes_opt,
        tags,
        favorite,
    };

    ParsedRow {
        draft,
        dedup_key,
        has_password,
        url_display: url_opt,
        skip_reason,
    }
}

fn zeroize_records(mut records: Vec<Vec<String>>) {
    for row in &mut records {
        for cell in row {
            cell.zeroize();
        }
    }
}

/// Produce a non-secret preview of a browser CSV export before importing.
pub fn preview_csv(
    csv_content: &str,
    existing_entries: &[EntryListItem],
    options: &ImportOptions,
) -> Result<CsvImportPreview, AppError> {
    let records = parse_csv_records(csv_content)?;
    if records.is_empty() {
        return Err(AppError::Vault("CSV file is empty.".to_string()));
    }

    let headers = records[0].clone();
    let cols = detect_columns(&headers)?;
    let default_tag = normalize_default_tag(options);
    let mut seen_keys = build_existing_keys(existing_entries);

    let data_rows = &records[1..];
    let mut ready_count = 0usize;
    let mut duplicate_count = 0usize;
    let mut skipped_count = 0usize;
    let mut sample_rows = Vec::with_capacity(MAX_PREVIEW_ROWS.min(data_rows.len()));

    for row in data_rows {
        let mut parsed = parse_row(row, &cols, default_tag.as_deref());
        let is_duplicate = if parsed.skip_reason.is_none() {
            seen_keys.contains(&parsed.dedup_key)
        } else {
            false
        };

        let skipped = parsed.skip_reason.is_some() || (options.skip_duplicates && is_duplicate);
        let skip_reason = if parsed.skip_reason.is_some() {
            skipped_count += 1;
            parsed.skip_reason.take()
        } else if is_duplicate {
            duplicate_count += 1;
            if options.skip_duplicates {
                Some("Already in vault".to_string())
            } else {
                ready_count += 1;
                None
            }
        } else {
            ready_count += 1;
            seen_keys.insert(parsed.dedup_key.clone());
            None
        };

        if sample_rows.len() < MAX_PREVIEW_ROWS {
            sample_rows.push(CsvPreviewRow {
                title: parsed.draft.title.clone(),
                username: parsed.draft.username.clone(),
                url: parsed.url_display,
                has_password: parsed.has_password,
                is_duplicate,
                skipped,
                skip_reason,
            });
        }

        // Promptly wipe parsed secrets even during preview
        if let Some(ref mut pw) = parsed.draft.password {
            pw.zeroize();
        }
        if let Some(ref mut notes) = parsed.draft.notes {
            notes.zeroize();
        }
    }

    zeroize_records(records);

    Ok(CsvImportPreview {
        format: cols.format,
        headers,
        total_rows: data_rows.len(),
        ready_count,
        duplicate_count,
        skipped_count,
        sample_rows,
    })
}

/// Parse, deduplicate, encrypt, and atomically insert browser CSV credentials into the vault.
pub fn import_csv_into_store(
    store: &VaultStore,
    csv_content: &str,
    options: &ImportOptions,
) -> Result<ImportSummary, AppError> {
    let existing = store.entries_list(None)?;
    let records = parse_csv_records(csv_content)?;
    if records.is_empty() {
        return Err(AppError::Vault("CSV file is empty.".to_string()));
    }

    let headers = &records[0];
    let cols = detect_columns(headers)?;
    let default_tag = normalize_default_tag(options);
    let mut seen_keys = build_existing_keys(&existing);

    let data_rows = &records[1..];
    let total_rows = data_rows.len();
    let mut drafts_to_insert: Vec<EntryDraft> = Vec::new();
    let mut duplicate_count = 0usize;
    let mut skipped_count = 0usize;
    let mut errors: Vec<String> = Vec::new();

    for (idx, row) in data_rows.iter().enumerate() {
        let mut parsed = parse_row(row, &cols, default_tag.as_deref());
        if let Some(reason) = parsed.skip_reason.take() {
            skipped_count += 1;
            if errors.len() < MAX_REPORTED_ERRORS {
                errors.push(format!("Row {}: {reason}", idx + 2));
            }
            if let Some(ref mut pw) = parsed.draft.password {
                pw.zeroize();
            }
            if let Some(ref mut notes) = parsed.draft.notes {
                notes.zeroize();
            }
            continue;
        }

        let is_duplicate = seen_keys.contains(&parsed.dedup_key);
        if is_duplicate {
            duplicate_count += 1;
            if options.skip_duplicates {
                if let Some(ref mut pw) = parsed.draft.password {
                    pw.zeroize();
                }
                if let Some(ref mut notes) = parsed.draft.notes {
                    notes.zeroize();
                }
                continue;
            }
        } else {
            seen_keys.insert(parsed.dedup_key);
        }

        drafts_to_insert.push(parsed.draft);
    }

    zeroize_records(records);

    let imported_count = if drafts_to_insert.is_empty() {
        0
    } else {
        let result = store.entries_import_batch(&mut drafts_to_insert);
        for draft in &mut drafts_to_insert {
            if let Some(ref mut pw) = draft.password {
                pw.zeroize();
            }
            if let Some(ref mut notes) = draft.notes {
                notes.zeroize();
            }
        }
        result?
    };

    tracing::info!(
        format = %cols.format,
        total_rows,
        imported_count,
        duplicate_count,
        skipped_count,
        "Browser CSV import completed"
    );

    Ok(ImportSummary {
        format: cols.format,
        total_rows,
        imported_count,
        duplicate_count,
        skipped_count,
        errors,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Utc;
    use uuid::Uuid;

    fn sample_existing(title: &str, url: &str, username: &str) -> EntryListItem {
        EntryListItem {
            id: Uuid::new_v4(),
            entry_type: EntryType::Login,
            title: title.to_string(),
            username: Some(username.to_string()),
            url_patterns: vec![url.to_string()],
            app_patterns: Vec::new(),
            tags: Vec::new(),
            favorite: false,
            updated_at: Utc::now(),
            last_used_at: None,
        }
    }

    #[test]
    fn test_chrome_csv_with_bom_crlf_and_multiline_notes() {
        let csv = "\u{feff}name,url,username,password,note\r\n\
GitHub,https://github.com/login,alice@example.com,\"s3cr3t,p@ss\"\"word\",\"Line 1\nLine 2\"\r\n\
,https://www.reddit.com/login,bob,hunter2,\r\n";

        let preview = preview_csv(csv, &[], &ImportOptions::default()).unwrap();
        assert_eq!(preview.format, "Chrome / Edge / Chromium");
        assert_eq!(preview.total_rows, 2);
        assert_eq!(preview.ready_count, 2);
        assert_eq!(preview.duplicate_count, 0);
        assert_eq!(preview.skipped_count, 0);
        assert_eq!(preview.sample_rows[0].title, "GitHub");
        assert!(preview.sample_rows[0].has_password);
        assert_eq!(preview.sample_rows[1].title, "reddit.com");
    }

    #[test]
    fn test_firefox_csv_detection() {
        let csv = "\"url\",\"username\",\"password\",\"httpRealm\",\"formActionOrigin\",\"guid\",\"timeCreated\",\"timeLastUsed\",\"timePasswordChanged\"\n\
\"https://accounts.google.com\",\"me@gmail.com\",\"pass123\",\"\",\"https://accounts.google.com\",\"abc\",\"1\",\"2\",\"3\"\n";

        let preview = preview_csv(csv, &[], &ImportOptions::default()).unwrap();
        assert_eq!(preview.format, "Firefox");
        assert_eq!(preview.total_rows, 1);
        assert_eq!(preview.ready_count, 1);
        assert_eq!(preview.sample_rows[0].title, "accounts.google.com");
    }

    #[test]
    fn test_safari_csv_detection() {
        let csv = "Title,URL,Username,Password,Notes,OTPAuth\n\
Apple,https://appleid.apple.com,user@icloud.com,secret,,\n";

        let preview = preview_csv(csv, &[], &ImportOptions::default()).unwrap();
        assert_eq!(preview.format, "Safari");
        assert_eq!(preview.ready_count, 1);
    }

    #[test]
    fn test_bitwarden_csv_detection() {
        let csv = "folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n\
Work,1,login,GitLab,dev notes,,0,https://gitlab.com/users/sign_in,dev@co.com,pw!123,\n";

        let preview = preview_csv(csv, &[], &ImportOptions::default()).unwrap();
        assert_eq!(preview.format, "Bitwarden");
        assert_eq!(preview.ready_count, 1);
        assert_eq!(preview.sample_rows[0].title, "GitLab");
    }

    #[test]
    fn test_duplicate_detection_against_existing_and_self() {
        let csv = "name,url,username,password,note\n\
GitHub,https://github.com/login,alice@example.com,pw1,\n\
Example,https://example.com,bob,pw2,\n\
Example Dup,https://www.example.com/auth,BOB,pw3,\n\
Empty Row,https://empty.test,,,\n";

        let existing = vec![sample_existing(
            "GitHub",
            "https://www.github.com/",
            "ALICE@example.com",
        )];

        let preview = preview_csv(csv, &existing, &ImportOptions::default()).unwrap();
        assert_eq!(preview.total_rows, 4);
        assert_eq!(preview.ready_count, 1);
        assert_eq!(preview.duplicate_count, 2);
        assert_eq!(preview.skipped_count, 1);
        assert!(preview.sample_rows[0].is_duplicate);
        assert!(preview.sample_rows[0].skipped);
        assert!(preview.sample_rows[2].is_duplicate);
        assert!(preview.sample_rows[3].skipped);

        let allow_dups = ImportOptions {
            skip_duplicates: false,
            default_tag: Some("browser".to_string()),
        };
        let preview2 = preview_csv(csv, &existing, &allow_dups).unwrap();
        assert_eq!(preview2.ready_count, 3);
        assert_eq!(preview2.duplicate_count, 2);
        assert_eq!(preview2.skipped_count, 1);
    }

    #[test]
    fn test_unclosed_quote_returns_error() {
        let csv = "name,url,username,password\nBroken,https://a.com,user,\"unterminated\n";
        assert!(parse_csv_records(csv).is_err());
    }

    #[test]
    fn test_end_to_end_import_into_vault_store() {
        let dir = std::env::temp_dir().join(format!("huskbox_csv_test_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let db_path = dir.join("vault.db");

        let store = VaultStore::new(db_path);
        let key = [0x5Au8; 32];
        store.create(&key, "{}").unwrap();

        let csv = "name,url,username,password,note\n\
GitHub,https://github.com/login,alice@example.com,\"s3cr3t,p@ss\"\"word\",\"Work account\"\n\
,https://www.example.com,bob,pw2,\n";

        let summary = import_csv_into_store(&store, csv, &ImportOptions::default()).unwrap();
        assert_eq!(summary.imported_count, 2);
        assert_eq!(summary.duplicate_count, 0);
        assert_eq!(summary.skipped_count, 0);

        let items = store.entries_list(None).unwrap();
        assert_eq!(items.len(), 2);

        let gh = items.iter().find(|e| e.title == "GitHub").unwrap();
        let revealed = store.entry_reveal_password(&gh.id).unwrap();
        assert_eq!(revealed, "s3cr3t,p@ss\"word");
        let full = store.entry_get_full(&gh.id).unwrap();
        assert_eq!(full.notes.as_deref(), Some("Work account"));
        assert!(full.tags.contains(&"imported".to_string()));

        // Re-importing should skip both as duplicates
        let summary2 = import_csv_into_store(&store, csv, &ImportOptions::default()).unwrap();
        assert_eq!(summary2.imported_count, 0);
        assert_eq!(summary2.duplicate_count, 2);

        store.lock();
        let _ = std::fs::remove_dir_all(&dir);
    }
}
