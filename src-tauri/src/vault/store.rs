// vault/store.rs — VaultStore: the encrypted SQLite vault
//
// Architecture:
//   - SQLite DB opened with a raw 32-byte key (SQLCipher compatible via rusqlite bundled)
//   - Passwords and notes columns are additionally AEAD-encrypted (defense-in-depth)
//   - The DB is opened once on unlock, closed on lock
//   - All public methods take &self with interior mutability via Mutex

use std::path::PathBuf;
use std::sync::Mutex;

use chrono::Utc;
use rusqlite::{params, Connection, OpenFlags};
use uuid::Uuid;
use zeroize::Zeroize;

use crate::error::AppError;
use crate::crypto::aead::{encrypt_str, decrypt_str};
use super::migrations::run_migrations;
use super::model::{
    Entry, EntryDraft, EntryListItem, EntryType, ExclusionRule, PasswordHistoryItem,
    TrashEntryItem,
};

const MAX_PASSWORD_HISTORY: usize = 5;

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

    /// Open the vault with a 32-byte key. Runs migrations.
    pub fn open(&self, vault_key: &[u8; 32]) -> Result<(), AppError> {
        let conn = Connection::open_with_flags(
            &self.db_path,
            OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_CREATE,
        )
        .map_err(AppError::Database)?;

        // Set the SQLCipher key (hex-encoded raw key)
        // Note: rusqlite bundled uses SQLCipher 4 by default
        let key_hex = hex_encode(vault_key);
        conn.execute_batch(&format!("PRAGMA key = \"x'{key_hex}'\";"))
            .map_err(AppError::Database)?;

        // Verify the key works by running a benign query
        conn.execute_batch("SELECT count(*) FROM sqlite_master;")
            .map_err(|_| AppError::WrongCredential)?;

        // Performance & security pragmas (secure_delete zeroes freed pages on delete/purge)
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA foreign_keys = ON;
             PRAGMA secure_delete = ON;",
        )
        .map_err(AppError::Database)?;

        run_migrations(&conn)?;

        *self.conn.lock().unwrap() = Some(conn);
        *self.field_key.lock().unwrap() = Some(*vault_key);

        tracing::info!("Vault opened");
        Ok(())
    }

    /// Create a fresh vault (first-run). Opens it afterward.
    pub fn create(&self, vault_key: &[u8; 32], kdf_params_json: &str) -> Result<(), AppError> {
        self.open(vault_key)?;
        // Store KDF params in meta table
        self.with_conn(|conn| {
            conn.execute(
                "INSERT OR REPLACE INTO meta(key, value) VALUES ('kdf_params', ?1)",
                params![kdf_params_json],
            )
            .map_err(AppError::Database)?;
            Ok(())
        })?;
        tracing::info!("Vault created");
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
        let _ = self.with_conn(|conn| {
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

        self.with_conn(|conn| {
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
        Ok(inserted)
    }

    /// Move an entry to the Trash Bin (soft delete).
    pub fn entry_delete(&self, id: &Uuid) -> Result<(), AppError> {
        self.require_open()?;
        let now = Utc::now().to_rfc3339();
        self.with_conn(|conn| {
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
        self.with_conn(|conn| {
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
        self.with_conn(|conn| {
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
        self.with_conn(|conn| {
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

        self.with_conn(|conn| {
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
        let all = self.entries_list(None)?;
        let proc_lower = process_name.trim().to_ascii_lowercase();
        let hint_lower = domain_hint.trim().to_ascii_lowercase();

        if proc_lower.is_empty() && hint_lower.is_empty() {
            return Ok(all);
        }

        let mut scored: Vec<(i32, EntryListItem)> = Vec::new();
        for item in all {
            let mut score = 0i32;

            if !proc_lower.is_empty()
                && item
                    .app_patterns
                    .iter()
                    .any(|a| a.trim().to_ascii_lowercase() == proc_lower)
            {
                score += 100;
            }

            if !hint_lower.is_empty() {
                if item
                    .url_patterns
                    .iter()
                    .any(|u| u.to_ascii_lowercase().contains(&hint_lower))
                {
                    score += 80;
                }
                if item.title.to_ascii_lowercase().contains(&hint_lower) {
                    score += 50;
                }
                if item
                    .username
                    .as_deref()
                    .is_some_and(|u| u.to_ascii_lowercase().contains(&hint_lower))
                {
                    score += 20;
                }
            }

            if score > 0 {
                scored.push((score, item));
            }
        }

        scored.sort_by_key(|(s, _)| std::cmp::Reverse(*s));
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
        self.with_conn(|conn| {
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
        self.with_conn(|conn| {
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

fn hex_encode(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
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
}
