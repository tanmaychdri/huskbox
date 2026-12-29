// vault/store.rs — VaultStore: the fully encrypted SQLite vault
//
// Architecture:
//   - On disk, `vault.db` is a whole-file XChaCha20-Poly1305 AEAD envelope
//     (`[8B magic "HUSKBX01"][24B random XNonce][ciphertext + 16B Poly1305 tag]`)
//     with the magic header bound as AAD — zero plaintext schema, titles,
//     usernames, URLs, tags, exclusions, or WAL/SHM files ever exist on disk.
//   - While unlocked, SQLite runs strictly in memory (`Connection::open_in_memory()`).
//   - Every mutation atomically re-encrypts and persists `vault.db` via `atomic_write`.
//   - Passwords and notes columns remain additionally per-field AEAD-encrypted
//     (defense-in-depth).
//   - Legacy plaintext SQLite `vault.db` files are automatically migrated to the
//     encrypted `HUSKBX01` format on first unlock and stale `-wal`/`-shm` files removed.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use chacha20poly1305::{
    aead::{Aead, KeyInit, Payload},
    XChaCha20Poly1305, XNonce,
};
use chrono::Utc;
use rusqlite::{backup::Backup, params, Connection, DatabaseName, OpenFlags};
use uuid::Uuid;
use zeroize::{Zeroize, Zeroizing};

use crate::error::AppError;
use crate::crypto::aead::{encrypt_str, decrypt_str};
use crate::crypto::rng::random_bytes;
use crate::settings::atomic_write;
use super::migrations::run_migrations;
use super::model::{
    Entry, EntryDraft, EntryListItem, EntryType, ExclusionRule, PasswordHistoryItem,
    TrashEntryItem,
};

const MAX_PASSWORD_HISTORY: usize = 5;
const VAULT_MAGIC: &[u8; 8] = b"HUSKBX01";
const SQLITE_MAGIC: &[u8; 16] = b"SQLite format 3\0";
const NONCE_LEN: usize = 24;
const TAG_LEN: usize = 16;

pub struct VaultStore {
    conn: Mutex<Option<Connection>>,
    db_path: PathBuf,
    /// The field-level AEAD key (same as vault key; stored in memory while unlocked)
    field_key: Mutex<Option<[u8; 32]>>,
}

impl VaultStore {
    pub fn new(db_path: PathBuf) -> Self {
        VaultStore {
            conn: Mutex::new(None),
            db_path,
            field_key: Mutex::new(None),
        }
    }

    /// Check if the vault DB file exists.
    pub fn exists(&self) -> bool {
        self.db_path.exists()
    }

    /// Open an existing vault with a 32-byte key.
    /// Supports both the encrypted `HUSKBX01` AEAD envelope and seamless one-time
    /// migration from legacy plaintext SQLite `vault.db` files.
    pub fn open(&self, vault_key: &[u8; 32]) -> Result<(), AppError> {
        let mut conn = Connection::open_in_memory().map_err(AppError::Database)?;
        let mut needs_persist = false;

        if self.db_path.exists() {
            let raw = std::fs::read(&self.db_path)?;
            if raw.starts_with(VAULT_MAGIC) {
                let mut plaintext = Zeroizing::new(decrypt_vault_bytes(vault_key, &raw)?);
                load_bytes_into_memory(&plaintext, &mut conn)?;
                plaintext.zeroize();
            } else if raw.starts_with(SQLITE_MAGIC) {
                // One-time seamless migration from legacy unencrypted SQLite DB
                let legacy = Connection::open_with_flags(
                    &self.db_path,
                    OpenFlags::SQLITE_OPEN_READ_ONLY,
                )
                .map_err(AppError::Database)?;
                {
                    let backup = Backup::new(&legacy, &mut conn).map_err(AppError::Database)?;
                    backup
                        .step(-1)
                        .map_err(AppError::Database)?;
                }
                drop(legacy);
                needs_persist = true;
                tracing::info!("Migrating legacy SQLite vault to encrypted HUSKBX01 envelope");
            } else {
                return Err(AppError::WrongCredential);
            }
        } else {
            needs_persist = true;
        }

        // Security pragmas inside the in-memory DB (secure_delete zeroes freed pages)
        conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA secure_delete = ON;",
        )
        .map_err(AppError::Database)?;

        run_migrations(&conn)?;

        if needs_persist {
            persist_conn(&conn, vault_key, &self.db_path)?;
            remove_legacy_sidecars(&self.db_path);
        }

        *self.conn.lock().unwrap() = Some(conn);
        *self.field_key.lock().unwrap() = Some(*vault_key);

        tracing::info!("Vault opened (encrypted in-memory)");
        Ok(())
    }

    /// Create a fresh encrypted vault (first-run). Opens it afterward.
    pub fn create(&self, vault_key: &[u8; 32], kdf_params_json: &str) -> Result<(), AppError> {
        let conn = Connection::open_in_memory().map_err(AppError::Database)?;
        conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA secure_delete = ON;",
        )
        .map_err(AppError::Database)?;
        run_migrations(&conn)?;
        conn.execute(
            "INSERT OR REPLACE INTO meta(key, value) VALUES ('kdf_params', ?1)",
            params![kdf_params_json],
        )
        .map_err(AppError::Database)?;

        persist_conn(&conn, vault_key, &self.db_path)?;
        remove_legacy_sidecars(&self.db_path);

        *self.conn.lock().unwrap() = Some(conn);
        *self.field_key.lock().unwrap() = Some(*vault_key);

        tracing::info!("Encrypted vault created");
        Ok(())
    }

    /// Lock the vault: clear keys from memory, close the connection.
    pub fn lock(&self) {
        let mut field_key = self.field_key.lock().unwrap();
        if let Some(ref mut k) = *field_key {
            k.zeroize();
        }
        *field_key = None;
        *self.conn.lock().unwrap() = None;
        tracing::info!("Vault locked");
    }

    pub fn is_open(&self) -> bool {
        self.conn.lock().unwrap().is_some()
    }

    // ── Entries ──────────────────────────────────────────────────────────

    /// List all active (non-trashed) entries (no secrets — password/notes not decrypted).
    pub fn entries_list(&self, query: Option<&str>) -> Result<Vec<EntryListItem>, AppError> {
        self.require_open()?;
        self.with_conn(|conn| {
            let sql = if query.is_some() {
                "SELECT id, entry_type, title, username, url_patterns, app_patterns, tags,
                        favorite, updated_at, last_used_at
                 FROM entries
                 WHERE deleted_at IS NULL AND (title LIKE ?1 OR username LIKE ?1)
                 ORDER BY favorite DESC, updated_at DESC"
            } else {
                "SELECT id, entry_type, title, username, url_patterns, app_patterns, tags,
                        favorite, updated_at, last_used_at
                 FROM entries
                 WHERE deleted_at IS NULL
                 ORDER BY favorite DESC, updated_at DESC"
            };

            let pattern = query.map(|q| format!("%{q}%"));
            let mut stmt = conn.prepare(sql).map_err(AppError::Database)?;

            let rows = if let Some(ref p) = pattern {
                stmt.query_map(params![p], row_to_list_item)
                    .map_err(AppError::Database)?
                    .collect::<Result<Vec<_>, _>>()
                    .map_err(AppError::Database)?
            } else {
                stmt.query_map([], row_to_list_item)
                    .map_err(AppError::Database)?
                    .collect::<Result<Vec<_>, _>>()
                    .map_err(AppError::Database)?
            };

            Ok(rows)
        })
    }

    /// Get a single entry's metadata (no secrets).
    pub fn entry_get_meta(&self, id: &Uuid) -> Result<EntryListItem, AppError> {
        self.require_open()?;
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, entry_type, title, username, url_patterns, app_patterns, tags,
                        favorite, updated_at, last_used_at
                 FROM entries WHERE id = ?1",
                params![id.to_string()],
                row_to_list_item,
            )
            .map_err(|e| match e {
                rusqlite::Error::QueryReturnedNoRows => AppError::EntryNotFound(id.to_string()),
                other => AppError::Database(other),
            })
        })
    }

    /// Get a full entry with notes decrypted (password remains None until revealed).
    pub fn entry_get_full(&self, id: &Uuid) -> Result<Entry, AppError> {
        self.require_open()?;
        let field_key = self.get_field_key()?;
        self.with_conn(|conn| {
            let mut stmt = conn
                .prepare(
                    "SELECT id, entry_type, title, username, url_patterns, app_patterns,
                            notes_enc, tags, favorite, created_at, updated_at, last_used_at
                     FROM entries WHERE id = ?1",
                )
                .map_err(AppError::Database)?;
            stmt.query_row(params![id.to_string()], |row| {
                let id_str: String = row.get(0)?;
                let type_str: String = row.get(1)?;
                let url_patterns_json: String = row.get(4)?;
                let app_patterns_json: String = row.get(5)?;
                let notes_enc: Option<String> = row.get(6)?;
                let tags_json: String = row.get(7)?;
                let created_str: String = row.get(9)?;
                let updated_str: String = row.get(10)?;
                let last_used_str: Option<String> = row.get(11)?;

                let notes = notes_enc.and_then(|enc| decrypt_str(&field_key, &enc).ok());

                Ok(Entry {
                    id: id_str.parse().unwrap_or_default(),
                    entry_type: type_str.parse().unwrap_or(EntryType::Login),
                    title: row.get(2)?,
                    username: row.get(3)?,
                    password: None,
                    url_patterns: serde_json::from_str(&url_patterns_json).unwrap_or_default(),
                    app_patterns: serde_json::from_str(&app_patterns_json).unwrap_or_default(),
                    notes,
                    tags: serde_json::from_str(&tags_json).unwrap_or_default(),
                    favorite: row.get::<_, i32>(8)? != 0,
                    created_at: created_str.parse().unwrap_or_else(|_| Utc::now()),
                    updated_at: updated_str.parse().unwrap_or_else(|_| Utc::now()),
                    last_used_at: last_used_str.and_then(|s| s.parse().ok()),
                })
            })
            .map_err(|e| match e {
                rusqlite::Error::QueryReturnedNoRows => AppError::EntryNotFound(id.to_string()),
                other => AppError::Database(other),
            })
        })
    }

    /// Decrypt and return the password for a single entry. Requires open vault.
    /// Also updates `last_used_at` so "Last Used" sorting reflects real usage.
    pub fn entry_reveal_password(&self, id: &Uuid) -> Result<String, AppError> {
        self.require_open()?;
        let field_key = zeroize::Zeroizing::new(self.get_field_key()?);

        let password_enc: Option<String> = self.with_conn(|conn| {
            conn.query_row(
                "SELECT password_enc FROM entries WHERE id = ?1",
                params![id.to_string()],
                |row| row.get(0),
            )
            .map_err(|e| match e {
                rusqlite::Error::QueryReturnedNoRows => AppError::EntryNotFound(id.to_string()),
                other => AppError::Database(other),
            })
        })?;

        let decrypted = match password_enc {
            Some(enc) => decrypt_str(&field_key, &enc)?,
            None => String::new(),
        };

        let now = Utc::now().to_rfc3339();
        let _ = self.with_conn_write(|conn| {
            let _ = conn.execute(
                "UPDATE entries SET last_used_at = ?1 WHERE id = ?2",
                params![now, id.to_string()],
            );
            Ok(())
        });

        Ok(decrypted)
    }

    /// Save (create or update) an entry.
    pub fn entry_save(&self, draft: &EntryDraft) -> Result<Uuid, AppError> {
        self.require_open()?;
        let field_key = self.get_field_key()?;
        let now = Utc::now().to_rfc3339();

        let id = draft.id.unwrap_or_else(Uuid::new_v4);
        let url_patterns = serde_json::to_string(&draft.url_patterns)?;
        let app_patterns = serde_json::to_string(&draft.app_patterns)?;
        let tags = serde_json::to_string(&draft.tags)?;

        let password_enc = if let Some(ref pw) = draft.password {
            if !pw.is_empty() {
                Some(encrypt_str(&field_key, pw)?)
            } else {
                None
            }
        } else {
            None
        };

        let notes_enc = if let Some(ref notes) = draft.notes {
            if !notes.is_empty() {
                Some(encrypt_str(&field_key, notes)?)
            } else {
                None
            }
        } else {
            None
        };

        let is_update = draft.id.is_some();
        if is_update {
            // Save old password to history before updating
            if draft.password.is_some() {
                self.push_password_history(&id, &field_key)?;
            }
        }

        self.with_conn_write(|conn| {
            conn.execute(
                "INSERT INTO entries
                    (id, entry_type, title, username, password_enc, url_patterns, app_patterns,
                     notes_enc, tags, favorite, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)
                 ON CONFLICT(id) DO UPDATE SET
                    entry_type = excluded.entry_type,
                    title = excluded.title,
                    username = excluded.username,
                    password_enc = COALESCE(excluded.password_enc, password_enc),
                    url_patterns = excluded.url_patterns,
                    app_patterns = excluded.app_patterns,
                    notes_enc = COALESCE(excluded.notes_enc, notes_enc),
                    tags = excluded.tags,
                    favorite = excluded.favorite,
                    updated_at = excluded.updated_at",
                params![
                    id.to_string(),
                    draft.entry_type.to_string(),
                    draft.title,
                    draft.username,
                    password_enc,
                    url_patterns,
                    app_patterns,
                    notes_enc,
                    tags,
                    draft.favorite as i32,
                    now,
                ],
            )
            .map_err(AppError::Database)?;
            Ok(())
        })?;

        Ok(id)
    }

    /// Atomically encrypt and insert a batch of entries (e.g. from CSV import).
    /// Zeroizes each draft's plaintext password and notes immediately after encryption.
    pub fn entries_import_batch(&self, drafts: &mut [EntryDraft]) -> Result<usize, AppError> {
        self.require_open()?;
        let field_key = zeroize::Zeroizing::new(self.get_field_key()?);
        let now = Utc::now().to_rfc3339();

        let mut guard = self
            .conn
            .lock()
            .map_err(|_| AppError::Vault("Vault connection lock poisoned".to_string()))?;
        let conn = guard.as_mut().ok_or(AppError::VaultLocked)?;
        let tx = conn.transaction().map_err(AppError::Database)?;

        let mut inserted = 0usize;
        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO entries
                        (id, entry_type, title, username, password_enc, url_patterns, app_patterns,
                         notes_enc, tags, favorite, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)",
                )
                .map_err(AppError::Database)?;

            for draft in drafts.iter_mut() {
                let id = draft.id.unwrap_or_else(Uuid::new_v4);
                let url_patterns = serde_json::to_string(&draft.url_patterns)?;
                let app_patterns = serde_json::to_string(&draft.app_patterns)?;
                let tags = serde_json::to_string(&draft.tags)?;

                let password_enc = match draft.password.as_mut() {
                    Some(pw) => {
                        let enc = if !pw.is_empty() {
                            Some(encrypt_str(&field_key, pw)?)
                        } else {
                            None
                        };
                        pw.zeroize();
                        enc
                    }
                    None => None,
                };

                let notes_enc = match draft.notes.as_mut() {
                    Some(notes) => {
                        let enc = if !notes.is_empty() {
                            Some(encrypt_str(&field_key, notes)?)
                        } else {
                            None
                        };
                        notes.zeroize();
                        enc
                    }
                    None => None,
                };

                stmt.execute(params![
                    id.to_string(),
                    draft.entry_type.to_string(),
                    draft.title,
                    draft.username,
                    password_enc,
                    url_patterns,
                    app_patterns,
                    notes_enc,
                    tags,
                    draft.favorite as i32,
                    now,
                ])
                .map_err(AppError::Database)?;

                inserted += 1;
            }
        }

        tx.commit().map_err(AppError::Database)?;
        persist_conn(conn, &field_key, &self.db_path)?;
        Ok(inserted)
    }

    /// Move an entry to the Trash Bin (soft delete).
    pub fn entry_delete(&self, id: &Uuid) -> Result<(), AppError> {
        self.require_open()?;
        let now = Utc::now().to_rfc3339();
        self.with_conn_write(|conn| {
            let affected = conn
                .execute(
                    "UPDATE entries SET deleted_at = ?1 WHERE id = ?2 AND deleted_at IS NULL",
                    params![now, id.to_string()],
                )
                .map_err(AppError::Database)?;
            if affected == 0 {
                return Err(AppError::EntryNotFound(id.to_string()));
            }
            tracing::info!("Entry moved to trash");
            Ok(())
        })
    }

    /// List all entries currently in the Trash Bin (no secrets).
    pub fn entries_list_trash(&self) -> Result<Vec<TrashEntryItem>, AppError> {
        self.require_open()?;
        self.with_conn(|conn| {
            let mut stmt = conn
                .prepare(
                    "SELECT id, entry_type, title, username, url_patterns, app_patterns, tags,
                            favorite, deleted_at
                     FROM entries
                     WHERE deleted_at IS NOT NULL
                     ORDER BY deleted_at DESC",
                )
                .map_err(AppError::Database)?;

            let rows = stmt
                .query_map([], row_to_trash_item)
                .map_err(AppError::Database)?
                .collect::<Result<Vec<_>, _>>()
                .map_err(AppError::Database)?;
            Ok(rows)
        })
    }

    /// Restore an entry from the Trash Bin back to the active vault.
    pub fn entry_restore(&self, id: &Uuid) -> Result<(), AppError> {
        self.require_open()?;
        let now = Utc::now().to_rfc3339();
        self.with_conn_write(|conn| {
            let affected = conn
                .execute(
                    "UPDATE entries SET deleted_at = NULL, updated_at = ?1 WHERE id = ?2 AND deleted_at IS NOT NULL",
                    params![now, id.to_string()],
                )
                .map_err(AppError::Database)?;
            if affected == 0 {
                return Err(AppError::EntryNotFound(id.to_string()));
            }
            tracing::info!("Entry restored from trash");
            Ok(())
        })
    }

    /// Permanently delete a single entry from the Trash Bin (cascades password history).
    pub fn entry_delete_permanent(&self, id: &Uuid) -> Result<(), AppError> {
        self.require_open()?;
        self.with_conn_write(|conn| {
            let affected = conn
                .execute(
                    "DELETE FROM entries WHERE id = ?1 AND deleted_at IS NOT NULL",
                    params![id.to_string()],
                )
                .map_err(AppError::Database)?;
            if affected == 0 {
                return Err(AppError::EntryNotFound(id.to_string()));
            }
            tracing::info!("Entry permanently deleted from trash");
            Ok(())
        })
    }

    /// Permanently delete all entries currently in the Trash Bin.
    pub fn entries_empty_trash(&self) -> Result<usize, AppError> {
        self.require_open()?;
        self.with_conn_write(|conn| {
            let deleted = conn
                .execute("DELETE FROM entries WHERE deleted_at IS NOT NULL", [])
                .map_err(AppError::Database)?;
            tracing::info!(deleted, "Trash bin emptied");
            Ok(deleted)
        })
    }

    // ── Password history ─────────────────────────────────────────────────

    /// List password history metadata for an entry (most recent first, no secrets).
    pub fn entry_get_history(&self, id: &Uuid) -> Result<Vec<PasswordHistoryItem>, AppError> {
        self.require_open()?;
        self.with_conn(|conn| {
            let mut stmt = conn
                .prepare(
                    "SELECT id, changed_at
                     FROM password_history
                     WHERE entry_id = ?1
                     ORDER BY changed_at DESC, id DESC",
                )
                .map_err(AppError::Database)?;

            let rows = stmt
                .query_map(params![id.to_string()], |row| {
                    let hid: i64 = row.get(0)?;
                    let changed_str: String = row.get(1)?;
                    Ok(PasswordHistoryItem {
                        id: hid,
                        changed_at: changed_str.parse().unwrap_or_else(|_| Utc::now()),
                    })
                })
                .map_err(AppError::Database)?
                .collect::<Result<Vec<_>, _>>()
                .map_err(AppError::Database)?;
            Ok(rows)
        })
    }

    /// Decrypt and return a historical password for an entry.
    pub fn entry_reveal_history_password(
        &self,
        id: &Uuid,
        history_id: i64,
    ) -> Result<String, AppError> {
        self.require_open()?;
        let field_key = zeroize::Zeroizing::new(self.get_field_key()?);
        let enc: String = self.with_conn(|conn| {
            conn.query_row(
                "SELECT password_enc FROM password_history WHERE id = ?1 AND entry_id = ?2",
                params![history_id, id.to_string()],
                |row| row.get(0),
            )
            .map_err(|e| match e {
                rusqlite::Error::QueryReturnedNoRows => AppError::EntryNotFound(id.to_string()),
                other => AppError::Database(other),
            })
        })?;
        decrypt_str(&field_key, &enc)
    }

    /// Restore a historical password as the entry's current password (saving the current one to history).
    pub fn entry_restore_history_password(
        &self,
        id: &Uuid,
        history_id: i64,
    ) -> Result<(), AppError> {
        self.require_open()?;
        let field_key = zeroize::Zeroizing::new(self.get_field_key()?);
        let mut old_pw =
            zeroize::Zeroizing::new(self.entry_reveal_history_password(id, history_id)?);

        self.push_password_history(id, &field_key)?;
        let new_enc = encrypt_str(&field_key, &old_pw)?;
        old_pw.zeroize();
        let now = Utc::now().to_rfc3339();

        self.with_conn_write(|conn| {
            let affected = conn
                .execute(
                    "UPDATE entries SET password_enc = ?1, updated_at = ?2 WHERE id = ?3",
                    params![new_enc, now, id.to_string()],
                )
                .map_err(AppError::Database)?;
            if affected == 0 {
                return Err(AppError::EntryNotFound(id.to_string()));
            }
            tracing::info!("Password restored from history");
            Ok(())
        })
    }

    // ── Autofill matching & exclusions ───────────────────────────────────

    /// Match active logins against target process name & domain hint, scoring
    /// `app_patterns`, `url_patterns`, `title`, and `username`.
    pub fn entries_match_autofill(
        &self,
        process_name: &str,
        domain_hint: &str,
    ) -> Result<Vec<EntryListItem>, AppError> {
        self.entries_match_autofill_ranked(process_name, domain_hint, "", None)
    }

    /// Rank active login entries by autofill relevance (exact URL host > base domain >
    /// native app > title/keywords > username), breaking ties by favorite, most recently
    /// used, most recently updated, and title.
    pub fn entries_match_autofill_ranked(
        &self,
        process_name: &str,
        domain_hint: &str,
        window_title: &str,
        query: Option<&str>,
    ) -> Result<Vec<EntryListItem>, AppError> {
        let logins: Vec<EntryListItem> = self
            .entries_list(None)?
            .into_iter()
            .filter(|e| e.entry_type == EntryType::Login)
            .collect();

        // Explicit search mode: rank strictly by search relevance (including URLs)
        if let Some(raw_q) = query.map(str::trim).filter(|q| !q.is_empty()) {
            let q = raw_q.to_ascii_lowercase();
            let mut ranked: Vec<(i32, EntryListItem)> = Vec::new();
            for item in logins {
                let score = score_search_relevance(&item, &q);
                if score > 0 {
                    ranked.push((score, item));
                }
            }
            sort_scored_entries(&mut ranked);
            return Ok(ranked.into_iter().map(|(_, item)| item).collect());
        }

        let proc_lower = process_name.trim().to_ascii_lowercase();
        let is_browser = is_browser_process(&proc_lower);
        let hint_lower = domain_hint.trim().to_ascii_lowercase();
        let hint_is_browser = is_browser_label(&hint_lower);
        let target_host = if !hint_lower.is_empty() && !hint_is_browser {
            extract_normalized_host(&hint_lower)
        } else {
            String::new()
        };
        let target_base = base_domain(&target_host);
        let target_label = primary_domain_label(&target_base);
        let keywords = extract_title_keywords(window_title);

        let mut scored: Vec<(i32, EntryListItem)> = Vec::new();
        for item in logins {
            let mut score = 0i32;

            // Exact native app match (never match generic browser exe names)
            if !is_browser
                && !proc_lower.is_empty()
                && item
                    .app_patterns
                    .iter()
                    .any(|a| a.trim().to_ascii_lowercase() == proc_lower)
            {
                score += 140;
            }

            let title_lower = item.title.to_ascii_lowercase();
            let user_lower = item
                .username
                .as_deref()
                .unwrap_or("")
                .to_ascii_lowercase();

            // Domain / host relevance scoring
            if !target_host.is_empty() {
                let mut best_url_score = 0i32;
                for raw_url in &item.url_patterns {
                    let u_host = extract_normalized_host(raw_url);
                    if u_host.is_empty() {
                        continue;
                    }
                    let u_base = base_domain(&u_host);
                    if u_host == target_host {
                        best_url_score = best_url_score.max(200);
                    } else if !target_base.is_empty() && u_base == target_base {
                        best_url_score = best_url_score.max(160);
                    } else if !target_label.is_empty()
                        && target_label.len() >= 3
                        && u_host.contains(&target_label)
                    {
                        best_url_score = best_url_score.max(110);
                    }
                }
                score += best_url_score;

                if !target_label.is_empty() {
                    if title_lower == target_label || title_lower == target_host {
                        score += 90;
                    } else if title_lower.starts_with(&target_label) {
                        score += 70;
                    } else if target_label.len() >= 3 && title_lower.contains(&target_label) {
                        score += 55;
                    }
                    if target_label.len() >= 3 && user_lower.contains(&target_label) {
                        score += 20;
                    }
                }
            }

            // Secondary match against cleaned browser/app window title keywords
            if !keywords.is_empty() {
                let mut kw_score = 0i32;
                for kw in &keywords {
                    if title_lower == *kw {
                        kw_score += 75;
                    } else if title_lower.starts_with(kw.as_str()) {
                        kw_score += 50;
                    } else if title_lower.contains(kw.as_str()) {
                        kw_score += 35;
                    } else if item
                        .url_patterns
                        .iter()
                        .any(|u| extract_normalized_host(u).contains(kw.as_str()))
                    {
                        kw_score += 30;
                    }
                    if kw_score >= 90 {
                        break;
                    }
                }
                score += kw_score.min(90);
            }

            scored.push((score, item));
        }

        // If any real contextual matches exist, show them first sorted by relevance;
        // otherwise return all logins sorted by favorite -> most recently used -> updated -> title.
        let has_match = scored.iter().any(|(s, _)| *s > 0);
        if has_match {
            sort_scored_entries(&mut scored);
            // Put matching entries first; keep remaining entries only when there are few matches
            // so the popup stays focused on relevant saved logins.
            let matched: Vec<EntryListItem> = scored
                .into_iter()
                .filter(|(s, _)| *s > 0)
                .map(|(_, item)| item)
                .collect();
            return Ok(matched);
        }

        sort_scored_entries(&mut scored);
        Ok(scored.into_iter().map(|(_, item)| item).collect())
    }

    /// List all configured autofill exclusion rules.
    pub fn exclusions_list(&self) -> Result<Vec<ExclusionRule>, AppError> {
        self.require_open()?;
        self.with_conn(|conn| {
            let mut stmt = conn
                .prepare("SELECT id, pattern, kind FROM exclusions ORDER BY kind ASC, pattern ASC")
                .map_err(AppError::Database)?;
            let rows = stmt
                .query_map([], |row| {
                    Ok(ExclusionRule {
                        id: row.get(0)?,
                        pattern: row.get(1)?,
                        kind: row.get(2)?,
                    })
                })
                .map_err(AppError::Database)?
                .collect::<Result<Vec<_>, _>>()
                .map_err(AppError::Database)?;
            Ok(rows)
        })
    }

    /// Add an autofill exclusion rule (`kind`: `"domain"` or `"app"`).
    pub fn exclusion_add(&self, pattern: &str, kind: &str) -> Result<ExclusionRule, AppError> {
        self.require_open()?;
        let clean_pattern = pattern.trim().to_ascii_lowercase();
        if clean_pattern.is_empty() {
            return Err(AppError::Vault("Exclusion pattern cannot be empty".to_string()));
        }
        let clean_kind = match kind.trim().to_ascii_lowercase().as_str() {
            "app" => "app",
            _ => "domain",
        };
        self.with_conn_write(|conn| {
            conn.execute(
                "INSERT OR IGNORE INTO exclusions (pattern, kind) VALUES (?1, ?2)",
                params![clean_pattern, clean_kind],
            )
            .map_err(AppError::Database)?;
            conn.query_row(
                "SELECT id, pattern, kind FROM exclusions WHERE pattern = ?1",
                params![clean_pattern],
                |row| {
                    Ok(ExclusionRule {
                        id: row.get(0)?,
                        pattern: row.get(1)?,
                        kind: row.get(2)?,
                    })
                },
            )
            .map_err(AppError::Database)
        })
    }

    /// Remove an autofill exclusion rule by ID.
    pub fn exclusion_remove(&self, id: i64) -> Result<(), AppError> {
        self.require_open()?;
        self.with_conn_write(|conn| {
            conn.execute("DELETE FROM exclusions WHERE id = ?1", params![id])
                .map_err(AppError::Database)?;
            Ok(())
        })
    }

    /// Check whether a target process name or domain hint is excluded from autofill.
    pub fn is_excluded(&self, process_name: &str, domain_hint: &str) -> bool {
        let Ok(rules) = self.exclusions_list() else {
            return false;
        };
        let proc_lower = process_name.trim().to_ascii_lowercase();
        let domain_lower = domain_hint.trim().to_ascii_lowercase();
        rules.iter().any(|rule| {
            let pat = rule.pattern.to_ascii_lowercase();
            if rule.kind == "app" {
                !proc_lower.is_empty() && (proc_lower == pat || proc_lower.ends_with(&pat))
            } else {
                !domain_lower.is_empty() && domain_lower.contains(&pat)
            }
        })
    }

    /// Permanently delete all login entries (or all entries if `logins_only` is false).
    /// Vault encryption keys, PIN, Face ID, and settings remain intact.
    pub fn entries_purge(&self, logins_only: bool) -> Result<usize, AppError> {
        self.require_open()?;
        let mut guard = self
            .conn
            .lock()
            .map_err(|_| AppError::Vault("Vault connection lock poisoned".to_string()))?;
        let conn = guard.as_mut().ok_or(AppError::VaultLocked)?;
        let tx = conn.transaction().map_err(AppError::Database)?;

        let deleted = if logins_only {
            tx.execute("DELETE FROM entries WHERE entry_type = 'login'", [])
                .map_err(AppError::Database)?
        } else {
            tx.execute("DELETE FROM entries", [])
                .map_err(AppError::Database)?
        };

        tx.commit().map_err(AppError::Database)?;
        let field_key = Zeroizing::new(self.get_field_key()?);
        persist_conn(conn, &field_key, &self.db_path)?;
        tracing::info!(deleted, logins_only, "Vault entries purged");
        Ok(deleted)
    }

    // ── Internal helpers ─────────────────────────────────────────────────

    fn require_open(&self) -> Result<(), AppError> {
        if !self.is_open() {
            Err(AppError::VaultLocked)
        } else {
            Ok(())
        }
    }

    fn get_field_key(&self) -> Result<[u8; 32], AppError> {
        self.field_key
            .lock()
            .unwrap()
            .ok_or(AppError::VaultLocked)
    }

    fn with_conn<F, T>(&self, f: F) -> Result<T, AppError>
    where
        F: FnOnce(&Connection) -> Result<T, AppError>,
    {
        let guard = self.conn.lock().unwrap();
        match guard.as_ref() {
            Some(conn) => f(conn),
            None => Err(AppError::VaultLocked),
        }
    }

    fn with_conn_write<F, T>(&self, f: F) -> Result<T, AppError>
    where
        F: FnOnce(&Connection) -> Result<T, AppError>,
    {
        let key = Zeroizing::new(self.get_field_key()?);
        let guard = self
            .conn
            .lock()
            .map_err(|_| AppError::Vault("Vault connection lock poisoned".to_string()))?;
        let conn = guard.as_ref().ok_or(AppError::VaultLocked)?;
        let out = f(conn)?;
        persist_conn(conn, &key, &self.db_path)?;
        Ok(out)
    }

    fn push_password_history(&self, id: &Uuid, _field_key: &[u8; 32]) -> Result<(), AppError> {
        // Get current password_enc
        let current_enc: Option<String> = self.with_conn(|conn| {
            conn.query_row(
                "SELECT password_enc FROM entries WHERE id = ?1",
                params![id.to_string()],
                |row| row.get(0),
            )
            .map_err(AppError::Database)
        })?;

        if let Some(enc) = current_enc {
            let now = Utc::now().to_rfc3339();
            self.with_conn(|conn| {
                conn.execute(
                    "INSERT INTO password_history(entry_id, password_enc, changed_at)
                     VALUES (?1, ?2, ?3)",
                    params![id.to_string(), enc, now],
                )
                .map_err(AppError::Database)?;

                // Trim to MAX_PASSWORD_HISTORY
                conn.execute(
                    "DELETE FROM password_history
                     WHERE entry_id = ?1
                       AND id NOT IN (
                           SELECT id FROM password_history
                           WHERE entry_id = ?1
                           ORDER BY changed_at DESC
                           LIMIT ?2
                       )",
                    params![id.to_string(), MAX_PASSWORD_HISTORY as i64],
                )
                .map_err(AppError::Database)?;

                Ok(())
            })?;
        }

        Ok(())
    }
}

fn is_browser_process(proc_lower: &str) -> bool {
    [
        "firefox", "chrome", "msedge", "brave", "opera", "vivaldi", "arc", "waterfox",
    ]
    .iter()
    .any(|b| proc_lower.contains(b))
}

fn is_browser_label(label_lower: &str) -> bool {
    matches!(
        label_lower,
        "firefox"
            | "mozilla firefox"
            | "chrome"
            | "google chrome"
            | "msedge"
            | "edge"
            | "microsoft edge"
            | "brave"
            | "opera"
            | "vivaldi"
            | "app"
    )
}

fn extract_normalized_host(raw: &str) -> String {
    let trimmed = raw.trim().to_ascii_lowercase();
    if trimmed.is_empty() {
        return String::new();
    }
    let without_scheme = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
        .unwrap_or(&trimmed);
    let authority = without_scheme
        .split(['/', '?', '#'])
        .next()
        .unwrap_or("")
        .trim();
    let host_port = authority.rsplit('@').next().unwrap_or(authority);
    let host = host_port.split(':').next().unwrap_or("").trim();
    host.strip_prefix("www.").unwrap_or(host).to_string()
}

fn base_domain(host: &str) -> String {
    if host.is_empty() {
        return String::new();
    }
    let parts: Vec<&str> = host.split('.').filter(|p| !p.is_empty()).collect();
    if parts.len() <= 2 {
        return host.to_string();
    }
    let last2 = format!("{}.{}", parts[parts.len() - 2], parts[parts.len() - 1]);
    if matches!(
        last2.as_str(),
        "co.uk" | "co.in" | "com.au" | "co.jp" | "org.uk" | "gov.uk" | "net.in" | "org.in"
    ) && parts.len() >= 3
    {
        return format!("{}.{last2}", parts[parts.len() - 3]);
    }
    last2
}

fn primary_domain_label(base: &str) -> String {
    base.split('.').next().unwrap_or("").to_string()
}

fn extract_title_keywords(window_title: &str) -> Vec<String> {
    if window_title.trim().is_empty() {
        return Vec::new();
    }
    // Strip trailing browser branding first so page titles keep their real service name
    let mut cleaned = window_title.to_ascii_lowercase();
    for suffix in &[
        " — mozilla firefox",
        " - mozilla firefox",
        " - google chrome",
        " - microsoft edge",
        " - microsoft\u{200B} edge",
        " - brave",
        " - opera",
        " - vivaldi",
    ] {
        if let Some(stripped) = cleaned.strip_suffix(suffix) {
            cleaned = stripped.to_string();
            break;
        }
    }

    let stopwords = [
        "sign", "signin", "log", "login", "logout", "account", "accounts", "auth",
        "authentication", "password", "passcode", "continue", "welcome", "portal",
        "home", "page", "new", "tab", "user", "email", "username", "verify",
        "verification", "oauth", "sso", "step", "enter", "your", "the", "and",
        "for", "with", "from", "into", "now", "app", "web", "online", "secure",
        "access", "manage", "official", "site", "console", "dashboard", "create",
        "register", "forgot", "reset",
    ];

    let mut out: Vec<String> = Vec::new();
    for token in cleaned.split(|c: char| !c.is_ascii_alphanumeric()) {
        if token.len() < 3 || stopwords.contains(&token) || token.chars().all(|c| c.is_ascii_digit())
        {
            continue;
        }
        if !out.iter().any(|existing| existing == token) {
            out.push(token.to_string());
        }
        if out.len() >= 6 {
            break;
        }
    }
    out
}

fn score_search_relevance(item: &EntryListItem, query_lower: &str) -> i32 {
    let mut score = 0i32;
    let title = item.title.to_ascii_lowercase();
    let user = item.username.as_deref().unwrap_or("").to_ascii_lowercase();

    if title == query_lower {
        score += 200;
    } else if title.starts_with(query_lower) {
        score += 140;
    } else if title.contains(query_lower) {
        score += 80;
    }

    for url in &item.url_patterns {
        let host = extract_normalized_host(url);
        if host == query_lower || primary_domain_label(&base_domain(&host)) == query_lower {
            score = score.max(150);
            break;
        }
        if host.contains(query_lower) {
            score += 60;
            break;
        }
    }

    if user.starts_with(query_lower) {
        score += 50;
    } else if user.contains(query_lower) {
        score += 35;
    }

    score
}

fn sort_scored_entries(entries: &mut [(i32, EntryListItem)]) {
    entries.sort_by(|(sa, a), (sb, b)| {
        sb.cmp(sa)
            .then_with(|| b.favorite.cmp(&a.favorite))
            .then_with(|| b.last_used_at.cmp(&a.last_used_at))
            .then_with(|| b.updated_at.cmp(&a.updated_at))
            .then_with(|| {
                a.title
                    .to_ascii_lowercase()
                    .cmp(&b.title.to_ascii_lowercase())
            })
    });
}

fn row_to_list_item(row: &rusqlite::Row<'_>) -> rusqlite::Result<EntryListItem> {
    let id_str: String = row.get(0)?;
    let type_str: String = row.get(1)?;
    let updated_str: String = row.get(8)?;
    let last_used_str: Option<String> = row.get(9)?;
    let url_patterns_json: String = row.get(4)?;
    let app_patterns_json: String = row.get(5)?;
    let tags_json: String = row.get(6)?;

    Ok(EntryListItem {
        id: id_str.parse().unwrap_or_default(),
        entry_type: type_str.parse().unwrap_or(EntryType::Login),
        title: row.get(2)?,
        username: row.get(3)?,
        url_patterns: serde_json::from_str(&url_patterns_json).unwrap_or_default(),
        app_patterns: serde_json::from_str(&app_patterns_json).unwrap_or_default(),
        tags: serde_json::from_str(&tags_json).unwrap_or_default(),
        favorite: row.get::<_, i32>(7)? != 0,
        updated_at: updated_str.parse().unwrap_or_else(|_| Utc::now()),
        last_used_at: last_used_str.and_then(|s| s.parse().ok()),
    })
}

fn row_to_trash_item(row: &rusqlite::Row<'_>) -> rusqlite::Result<TrashEntryItem> {
    let id_str: String = row.get(0)?;
    let type_str: String = row.get(1)?;
    let url_patterns_json: String = row.get(4)?;
    let app_patterns_json: String = row.get(5)?;
    let tags_json: String = row.get(6)?;
    let deleted_str: String = row.get(8)?;

    Ok(TrashEntryItem {
        id: id_str.parse().unwrap_or_default(),
        entry_type: type_str.parse().unwrap_or(EntryType::Login),
        title: row.get(2)?,
        username: row.get(3)?,
        url_patterns: serde_json::from_str(&url_patterns_json).unwrap_or_default(),
        app_patterns: serde_json::from_str(&app_patterns_json).unwrap_or_default(),
        tags: serde_json::from_str(&tags_json).unwrap_or_default(),
        favorite: row.get::<_, i32>(7)? != 0,
        deleted_at: deleted_str.parse().unwrap_or_else(|_| Utc::now()),
    })
}

fn persist_conn(conn: &Connection, vault_key: &[u8; 32], db_path: &Path) -> Result<(), AppError> {
    let data = conn
        .serialize(DatabaseName::Main)
        .map_err(AppError::Database)?;
    let cipher = XChaCha20Poly1305::new_from_slice(vault_key)
        .map_err(|e| AppError::Crypto(format!("Vault AEAD init failed: {e}")))?;
    let nonce_bytes = random_bytes(NONCE_LEN)?;
    let nonce = XNonce::from_slice(&nonce_bytes);
    let ciphertext = cipher
        .encrypt(
            nonce,
            Payload {
                msg: data.as_ref(),
                aad: VAULT_MAGIC,
            },
        )
        .map_err(|_| AppError::Crypto("Vault encryption failed".to_string()))?;

    let mut envelope = Vec::with_capacity(VAULT_MAGIC.len() + NONCE_LEN + ciphertext.len());
    envelope.extend_from_slice(VAULT_MAGIC);
    envelope.extend_from_slice(&nonce_bytes);
    envelope.extend_from_slice(&ciphertext);

    atomic_write(db_path, &envelope)
}

fn decrypt_vault_bytes(vault_key: &[u8; 32], raw: &[u8]) -> Result<Vec<u8>, AppError> {
    let header_len = VAULT_MAGIC.len() + NONCE_LEN;
    if raw.len() < header_len + TAG_LEN || !raw.starts_with(VAULT_MAGIC) {
        return Err(AppError::WrongCredential);
    }
    let nonce = XNonce::from_slice(&raw[VAULT_MAGIC.len()..header_len]);
    let ciphertext = &raw[header_len..];
    let cipher = XChaCha20Poly1305::new_from_slice(vault_key)
        .map_err(|e| AppError::Crypto(format!("Vault AEAD init failed: {e}")))?;
    cipher
        .decrypt(
            nonce,
            Payload {
                msg: ciphertext,
                aad: VAULT_MAGIC,
            },
        )
        .map_err(|_| AppError::WrongCredential)
}

fn load_bytes_into_memory(bytes: &[u8], dst: &mut Connection) -> Result<(), AppError> {
    if bytes.is_empty() {
        return Err(AppError::WrongCredential);
    }
    let len = bytes.len();
    let ptr = unsafe { rusqlite::ffi::sqlite3_malloc64(len as u64) }.cast::<u8>();
    let Some(non_null) = std::ptr::NonNull::new(ptr) else {
        return Err(AppError::Vault("Out of memory loading vault".to_string()));
    };
    unsafe {
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), non_null.as_ptr(), len);
    }
    let owned = unsafe { rusqlite::serialize::OwnedData::from_raw_nonnull(non_null, len) };
    dst.deserialize(DatabaseName::Main, owned, false)
        .map_err(AppError::Database)
}

fn remove_legacy_sidecars(db_path: &Path) {
    let base = db_path.to_string_lossy();
    let _ = std::fs::remove_file(format!("{base}-wal"));
    let _ = std::fs::remove_file(format!("{base}-shm"));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_draft(entry_type: EntryType, title: &str) -> EntryDraft {
        EntryDraft {
            id: None,
            entry_type,
            title: title.to_string(),
            username: Some("user".to_string()),
            password: Some("secret".to_string()),
            url_patterns: Vec::new(),
            app_patterns: Vec::new(),
            notes: None,
            tags: Vec::new(),
            favorite: false,
        }
    }

    #[test]
    fn test_entries_purge_logins_only_and_all() {
        let dir = std::env::temp_dir().join(format!("huskbox_purge_test_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = VaultStore::new(dir.join("vault.db"));
        store.create(&[0x33u8; 32], "{}").unwrap();

        store.entry_save(&make_draft(EntryType::Login, "GitHub")).unwrap();
        store.entry_save(&make_draft(EntryType::Login, "Google")).unwrap();
        store
            .entry_save(&make_draft(EntryType::SecureNote, "Recovery Note"))
            .unwrap();

        // Purging logins only keeps the secure note intact
        let deleted_logins = store.entries_purge(true).unwrap();
        assert_eq!(deleted_logins, 2);
        let remaining = store.entries_list(None).unwrap();
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].entry_type, EntryType::SecureNote);

        // Purging all removes the remaining secure note
        let deleted_all = store.entries_purge(false).unwrap();
        assert_eq!(deleted_all, 1);
        assert!(store.entries_list(None).unwrap().is_empty());

        store.lock();
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_trash_bin_soft_delete_restore_and_empty() {
        let dir = std::env::temp_dir().join(format!("huskbox_trash_test_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = VaultStore::new(dir.join("vault.db"));
        store.create(&[0x77u8; 32], "{}").unwrap();

        let id1 = store.entry_save(&make_draft(EntryType::Login, "GitHub")).unwrap();
        let id2 = store.entry_save(&make_draft(EntryType::Login, "Google")).unwrap();

        // Soft delete moves to Trash and hides from active entries_list
        store.entry_delete(&id1).unwrap();
        store.entry_delete(&id2).unwrap();
        assert!(store.entries_list(None).unwrap().is_empty());
        assert_eq!(store.entries_list_trash().unwrap().len(), 2);

        // Restore brings entry back to active vault
        store.entry_restore(&id1).unwrap();
        assert_eq!(store.entries_list(None).unwrap().len(), 1);
        assert_eq!(store.entries_list_trash().unwrap().len(), 1);

        // Empty trash permanently deletes remaining trashed items only
        let emptied = store.entries_empty_trash().unwrap();
        assert_eq!(emptied, 1);
        assert!(store.entries_list_trash().unwrap().is_empty());
        assert_eq!(store.entries_list(None).unwrap().len(), 1);

        // Permanent single delete from trash
        store.entry_delete(&id1).unwrap();
        store.entry_delete_permanent(&id1).unwrap();
        assert!(store.entries_list_trash().unwrap().is_empty());
        assert!(store.entries_list(None).unwrap().is_empty());

        store.lock();
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_password_history_list_reveal_and_restore() {
        let dir = std::env::temp_dir().join(format!("huskbox_history_test_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = VaultStore::new(dir.join("vault.db"));
        store.create(&[0x99u8; 32], "{}").unwrap();

        let id = store.entry_save(&make_draft(EntryType::Login, "GitHub")).unwrap();
        let mut updated = make_draft(EntryType::Login, "GitHub");
        updated.id = Some(id);
        updated.password = Some("new-secret-2".to_string());
        store.entry_save(&updated).unwrap();

        let history = store.entry_get_history(&id).unwrap();
        assert_eq!(history.len(), 1);
        assert_eq!(
            store
                .entry_reveal_history_password(&id, history[0].id)
                .unwrap(),
            "secret"
        );

        store
            .entry_restore_history_password(&id, history[0].id)
            .unwrap();
        assert_eq!(store.entry_reveal_password(&id).unwrap(), "secret");
        let history_after = store.entry_get_history(&id).unwrap();
        assert_eq!(history_after.len(), 2);

        store.lock();
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_exclusions_autofill_matching_and_last_used() {
        let dir = std::env::temp_dir().join(format!("huskbox_autofill_test_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = VaultStore::new(dir.join("vault.db"));
        store.create(&[0xAAu8; 32], "{}").unwrap();

        let mut draft = make_draft(EntryType::Login, "Code Hosting");
        draft.url_patterns = vec!["https://github.com/login".to_string()];
        draft.app_patterns = vec!["githubdesktop.exe".to_string()];
        let id = store.entry_save(&draft).unwrap();

        // URL & app matching finds entry even though title doesn't say "github"
        let url_matches = store.entries_match_autofill("chrome.exe", "github.com").unwrap();
        assert_eq!(url_matches.len(), 1);
        assert_eq!(url_matches[0].id, id);

        let app_matches = store.entries_match_autofill("githubdesktop.exe", "").unwrap();
        assert_eq!(app_matches.len(), 1);

        // Revealing password updates last_used_at
        let _ = store.entry_reveal_password(&id).unwrap();
        assert!(store.entry_get_meta(&id).unwrap().last_used_at.is_some());

        // Exclusions CRUD + matching
        let r1 = store.exclusion_add("bank.example", "domain").unwrap();
        let r2 = store.exclusion_add("mstsc.exe", "app").unwrap();
        assert_eq!(store.exclusions_list().unwrap().len(), 2);
        assert!(store.is_excluded("chrome.exe", "my.bank.example"));
        assert!(store.is_excluded("mstsc.exe", "anything"));
        assert!(!store.is_excluded("chrome.exe", "github.com"));

        store.exclusion_remove(r1.id).unwrap();
        store.exclusion_remove(r2.id).unwrap();
        assert!(store.exclusions_list().unwrap().is_empty());

        store.lock();
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_autofill_relevance_sorting() {
        let dir = std::env::temp_dir().join(format!("huskbox_rank_test_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = VaultStore::new(dir.join("vault.db"));
        store.create(&[0xBBu8; 32], "{}").unwrap();

        let mut note = make_draft(EntryType::SecureNote, "Google Recovery Note");
        note.url_patterns = vec!["https://accounts.google.com".to_string()];
        let _note_id = store.entry_save(&note).unwrap();

        let mut exact = make_draft(EntryType::Login, "Google Accounts");
        exact.url_patterns = vec!["https://accounts.google.com/signin".to_string()];
        let exact_id = store.entry_save(&exact).unwrap();

        let mut sub = make_draft(EntryType::Login, "Gmail");
        sub.url_patterns = vec!["https://mail.google.com".to_string()];
        let sub_id = store.entry_save(&sub).unwrap();

        let mut other = make_draft(EntryType::Login, "Spotify");
        other.url_patterns = vec!["https://open.spotify.com".to_string()];
        other.favorite = true;
        let other_id = store.entry_save(&other).unwrap();

        // Exact host match ranks above subdomain match, and SecureNotes are excluded
        let ranked = store
            .entries_match_autofill_ranked(
                "firefox.exe",
                "accounts.google.com",
                "Sign in - Google Accounts — Mozilla Firefox",
                None,
            )
            .unwrap();
        assert_eq!(ranked.len(), 2);
        assert_eq!(ranked[0].id, exact_id);
        assert_eq!(ranked[1].id, sub_id);

        // Generic browser name without URL falls back to favorite / recently-used logins first
        let fallback = store
            .entries_match_autofill_ranked("firefox.exe", "firefox", "New Tab — Mozilla Firefox", None)
            .unwrap();
        assert_eq!(fallback.len(), 3);
        assert_eq!(fallback[0].id, other_id);

        // Search query ranks URL/title relevance and ignores SecureNote
        let search = store
            .entries_match_autofill_ranked("firefox.exe", "firefox", "", Some("gmail"))
            .unwrap();
        assert_eq!(search.len(), 1);
        assert_eq!(search[0].id, sub_id);

        store.lock();
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_whole_vault_encrypted_and_legacy_migration() {
        let dir = std::env::temp_dir().join(format!("huskbox_enc_test_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let db_path = dir.join("vault.db");
        let key = [0x5Au8; 32];

        // 1. Fresh vault is encrypted end-to-end on disk (zero plaintext metadata)
        let store = VaultStore::new(db_path.clone());
        store.create(&key, "{}").unwrap();
        let mut draft = make_draft(EntryType::Login, "MySecretBank");
        draft.username = Some("alice@secret.test".to_string());
        draft.url_patterns = vec!["https://superbank.example".to_string()];
        draft.tags = vec!["finance-vip".to_string()];
        let id = store.entry_save(&draft).unwrap();
        store.lock();

        let disk_bytes = std::fs::read(&db_path).unwrap();
        assert!(disk_bytes.starts_with(VAULT_MAGIC));
        assert!(!disk_bytes.starts_with(SQLITE_MAGIC));
        let as_lossy = String::from_utf8_lossy(&disk_bytes);
        assert!(!as_lossy.contains("MySecretBank"));
        assert!(!as_lossy.contains("alice@secret.test"));
        assert!(!as_lossy.contains("superbank.example"));
        assert!(!as_lossy.contains("finance-vip"));

        // Wrong key rejected
        let wrong_key = [0x99u8; 32];
        assert!(store.open(&wrong_key).is_err());

        // Tampered byte rejected
        let mut tampered = disk_bytes.clone();
        let last = tampered.len() - 1;
        tampered[last] ^= 0x01;
        std::fs::write(&db_path, &tampered).unwrap();
        assert!(store.open(&key).is_err());

        // Restore valid file & verify roundtrip
        std::fs::write(&db_path, &disk_bytes).unwrap();
        store.open(&key).unwrap();
        assert_eq!(store.entry_get_meta(&id).unwrap().title, "MySecretBank");
        store.lock();

        // 2. Legacy plaintext SQLite DB auto-migrates seamlessly to HUSKBX01
        let legacy_path = dir.join("legacy.db");
        {
            let legacy_conn = Connection::open(&legacy_path).unwrap();
            run_migrations(&legacy_conn).unwrap();
            legacy_conn
                .execute(
                    "INSERT INTO entries (id, entry_type, title, username, url_patterns, app_patterns, tags, favorite, created_at, updated_at)
                     VALUES (?1, 'login', 'LegacySite', 'bob@old.test', '[]', '[]', '[]', 0, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')",
                    params![Uuid::new_v4().to_string()],
                )
                .unwrap();
        }
        assert!(std::fs::read(&legacy_path).unwrap().starts_with(SQLITE_MAGIC));
        let legacy_store = VaultStore::new(legacy_path.clone());
        legacy_store.open(&key).unwrap();
        assert_eq!(legacy_store.entries_list(None).unwrap()[0].title, "LegacySite");
        legacy_store.lock();

        let migrated_bytes = std::fs::read(&legacy_path).unwrap();
        assert!(migrated_bytes.starts_with(VAULT_MAGIC));
        assert!(!String::from_utf8_lossy(&migrated_bytes).contains("LegacySite"));

        let _ = std::fs::remove_dir_all(&dir);
    }
}
