// vault/model.rs — data models for vault entries

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Type of vault entry.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EntryType {
    Login,
    SecureNote,
    Card,
    Identity,
}

impl std::fmt::Display for EntryType {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            EntryType::Login => write!(f, "login"),
            EntryType::SecureNote => write!(f, "secure_note"),
            EntryType::Card => write!(f, "card"),
            EntryType::Identity => write!(f, "identity"),
        }
    }
}

impl std::str::FromStr for EntryType {
    type Err = String;
    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s {
            "login" => Ok(EntryType::Login),
            "secure_note" => Ok(EntryType::SecureNote),
            "card" => Ok(EntryType::Card),
            "identity" => Ok(EntryType::Identity),
            _ => Err(format!("Unknown entry type: {s}")),
        }
    }
}

/// A full entry as stored/returned (password is AEAD-encrypted JSON string in DB).
/// When returned to frontend via entries_list, `password` is always None.
/// Only populated via entry_reveal after fresh auth.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Entry {
    pub id: Uuid,
    pub entry_type: EntryType,
    pub title: String,
    pub username: Option<String>,
    /// Always None when returned from entries_list; only present after entry_reveal.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub password: Option<String>,
    /// URL patterns for browser matching (JSON array of strings)
    pub url_patterns: Vec<String>,
    /// App patterns for native app matching (JSON array of exe names)
    pub app_patterns: Vec<String>,
    pub notes: Option<String>,
    pub tags: Vec<String>,
    pub favorite: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub last_used_at: Option<DateTime<Utc>>,
}

/// Draft for creating/updating an entry (from frontend).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EntryDraft {
    pub id: Option<Uuid>,
    pub entry_type: EntryType,
    pub title: String,
    pub username: Option<String>,
    /// Raw plaintext password — encrypted by Rust before storage, never logged.
    pub password: Option<String>,
    pub url_patterns: Vec<String>,
    pub app_patterns: Vec<String>,
    pub notes: Option<String>,
    pub tags: Vec<String>,
    pub favorite: bool,
}

/// One entry in the password history for a login.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PasswordHistory {
    pub entry_id: Uuid,
    /// Encrypted (same per-field AEAD as the main password column)
    pub password_encrypted: String,
    pub changed_at: DateTime<Utc>,
}

/// Lightweight metadata for a password history entry (no secret).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PasswordHistoryItem {
    pub id: i64,
    pub changed_at: DateTime<Utc>,
}

/// Autofill exclusion rule (never offer popup/autofill on matching domain or app).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExclusionRule {
    pub id: i64,
    pub pattern: String,
    /// `"domain"` or `"app"`
    pub kind: String,
}

/// Metadata stored in the `meta` table.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VaultMeta {
    pub schema_version: u32,
    pub created_at: DateTime<Utc>,
    /// JSON-serialized KdfParams
    pub kdf_params: String,
}

/// Lightweight entry for list views (no secrets).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EntryListItem {
    pub id: Uuid,
    pub entry_type: EntryType,
    pub title: String,
    pub username: Option<String>,
    pub url_patterns: Vec<String>,
    pub app_patterns: Vec<String>,
    pub tags: Vec<String>,
    pub favorite: bool,
    pub updated_at: DateTime<Utc>,
    pub last_used_at: Option<DateTime<Utc>>,
}

impl From<Entry> for EntryListItem {
    fn from(e: Entry) -> Self {
        EntryListItem {
            id: e.id,
            entry_type: e.entry_type,
            title: e.title,
            username: e.username,
            url_patterns: e.url_patterns,
            app_patterns: e.app_patterns,
            tags: e.tags,
            favorite: e.favorite,
            updated_at: e.updated_at,
            last_used_at: e.last_used_at,
        }
    }
}

/// Lightweight entry stored in the Trash Bin (no secrets).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrashEntryItem {
    pub id: Uuid,
    pub entry_type: EntryType,
    pub title: String,
    pub username: Option<String>,
    pub url_patterns: Vec<String>,
    pub app_patterns: Vec<String>,
    pub tags: Vec<String>,
    pub favorite: bool,
    pub deleted_at: DateTime<Utc>,
}
