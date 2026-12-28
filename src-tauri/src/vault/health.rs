// vault/health.rs — Real offline password health audit
//
// Computes health metrics entirely inside Rust:
//   - Plaintext passwords never leave Rust.
//   - Reused passwords are grouped using salted SHA-256 hashes (hashes are never returned).

use std::collections::HashMap;

use chrono::Utc;
use sha2::{Digest, Sha256};
use serde::Serialize;
use zeroize::Zeroizing;

use crate::crypto::rng::random_bytes;
use crate::error::AppError;
use super::model::EntryType;
use super::store::VaultStore;

const STALE_DAYS: i64 = 90;
const MIN_STRONG_LENGTH: usize = 10;

/// Non-secret reference to an entry flagged by the health audit.
#[derive(Debug, Clone, Serialize)]
pub struct HealthIssueItem {
    pub id: String,
    pub title: String,
    pub username: Option<String>,
    pub reason: String,
}

/// Group of entries sharing the same password (never contains the password or hash).
#[derive(Debug, Clone, Serialize)]
pub struct ReusedPasswordGroup {
    pub count: usize,
    pub items: Vec<HealthIssueItem>,
}

/// Complete non-secret password health audit report.
#[derive(Debug, Clone, Serialize)]
pub struct HealthAuditReport {
    pub score: u8,
    pub total_logins: usize,
    pub weak: Vec<HealthIssueItem>,
    pub reused_groups: Vec<ReusedPasswordGroup>,
    pub reused_count: usize,
    pub stale: Vec<HealthIssueItem>,
    pub empty: Vec<HealthIssueItem>,
    pub insecure_urls: Vec<HealthIssueItem>,
}

fn password_weak_reason(pw: &str) -> Option<String> {
    let char_count = pw.chars().count();
    if char_count < 8 {
        return Some(format!("Too short ({char_count} chars — use at least 12)"));
    }

    let has_upper = pw.chars().any(|c| c.is_ascii_uppercase());
    let has_lower = pw.chars().any(|c| c.is_ascii_lowercase());
    let has_digit = pw.chars().any(|c| c.is_ascii_digit());
    let has_symbol = pw.chars().any(|c| !c.is_ascii_alphanumeric());
    let variety = [has_upper, has_lower, has_digit, has_symbol]
        .iter()
        .filter(|&&v| v)
        .count();

    if char_count < MIN_STRONG_LENGTH && variety < 3 {
        return Some(format!(
            "Short with low variety ({char_count} chars, {variety}/4 character types)"
        ));
    }
    if char_count < 14 && variety < 2 {
        return Some("Only one character type — mix letters, numbers, or symbols".to_string());
    }

    let lower = pw.to_ascii_lowercase();
    const COMMON: &[&str] = &[
        "password", "123456", "12345678", "123456789", "qwerty", "abc123",
        "letmein", "admin", "welcome", "monkey", "iloveyou", "pass123",
    ];
    if COMMON.iter().any(|&c| lower == c) {
        return Some("Very common, easily guessed password".to_string());
    }

    None
}

fn find_insecure_url(urls: &[String]) -> Option<String> {
    for url in urls {
        let lower = url.trim().to_ascii_lowercase();
        if let Some(rest) = lower.strip_prefix("http://") {
            let is_local = rest.starts_with("localhost")
                || rest.starts_with("127.0.0.1")
                || rest.starts_with("[::1]");
            if !is_local {
                return Some(format!("Uses unencrypted HTTP: {url}"));
            }
        }
    }
    None
}

/// Run a complete offline health audit across all active login entries.
pub fn run_health_audit(store: &VaultStore) -> Result<HealthAuditReport, AppError> {
    let entries = store.entries_list(None)?;
    let now = Utc::now();
    // Ephemeral per-audit salt so hashes exist only in memory during this call.
    let salt = Zeroizing::new(random_bytes(16)?);

    let mut total_logins = 0usize;
    let mut weak: Vec<HealthIssueItem> = Vec::new();
    let mut stale: Vec<HealthIssueItem> = Vec::new();
    let mut empty: Vec<HealthIssueItem> = Vec::new();
    let mut insecure_urls: Vec<HealthIssueItem> = Vec::new();
    let mut reuse_buckets: HashMap<[u8; 32], Vec<HealthIssueItem>> = HashMap::new();

    for entry in entries {
        if entry.entry_type != EntryType::Login {
            continue;
        }
        total_logins += 1;

        let pw = Zeroizing::new(store.entry_reveal_password(&entry.id)?);
        let id_str = entry.id.to_string();

        if pw.is_empty() {
            empty.push(HealthIssueItem {
                id: id_str.clone(),
                title: entry.title.clone(),
                username: entry.username.clone(),
                reason: "No password saved".to_string(),
            });
        } else {
            if let Some(reason) = password_weak_reason(&pw) {
                weak.push(HealthIssueItem {
                    id: id_str.clone(),
                    title: entry.title.clone(),
                    username: entry.username.clone(),
                    reason,
                });
            }

            let mut hasher = Sha256::new();
            hasher.update(&*salt);
            hasher.update(pw.as_bytes());
            let digest: [u8; 32] = hasher.finalize().into();

            reuse_buckets.entry(digest).or_default().push(HealthIssueItem {
                id: id_str.clone(),
                title: entry.title.clone(),
                username: entry.username.clone(),
                reason: "Password reused across multiple logins".to_string(),
            });
        }

        let age_days = (now - entry.updated_at).num_days();
        if age_days > STALE_DAYS {
            stale.push(HealthIssueItem {
                id: id_str.clone(),
                title: entry.title.clone(),
                username: entry.username.clone(),
                reason: format!("Last updated {age_days} days ago"),
            });
        }

        if let Some(reason) = find_insecure_url(&entry.url_patterns) {
            insecure_urls.push(HealthIssueItem {
                id: id_str,
                title: entry.title,
                username: entry.username,
                reason,
            });
        }
    }

    let mut reused_groups: Vec<ReusedPasswordGroup> = reuse_buckets
        .into_values()
        .filter(|items| items.len() > 1)
        .map(|items| ReusedPasswordGroup {
            count: items.len(),
            items,
        })
        .collect();
    reused_groups.sort_by_key(|a| std::cmp::Reverse(a.count));

    let reused_count: usize = reused_groups.iter().map(|g| g.count).sum();

    let score = if total_logins == 0 {
        100
    } else {
        let total_f = total_logins as f64;
        let penalty = (empty.len() as f64 / total_f) * 40.0
            + (weak.len() as f64 / total_f) * 35.0
            + (reused_count as f64 / total_f) * 25.0
            + (stale.len() as f64 / total_f) * 10.0
            + (insecure_urls.len() as f64 / total_f) * 5.0;
        (100.0 - penalty).round().clamp(0.0, 100.0) as u8
    };

    tracing::info!(
        total_logins,
        score,
        weak = weak.len(),
        reused = reused_count,
        stale = stale.len(),
        empty = empty.len(),
        insecure_urls = insecure_urls.len(),
        "Password health audit completed"
    );

    Ok(HealthAuditReport {
        score,
        total_logins,
        weak,
        reused_groups,
        reused_count,
        stale,
        empty,
        insecure_urls,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vault::model::EntryDraft;
    use uuid::Uuid;

    fn login_draft(title: &str, pw: &str, url: &str) -> EntryDraft {
        EntryDraft {
            id: None,
            entry_type: EntryType::Login,
            title: title.to_string(),
            username: Some("user".to_string()),
            password: Some(pw.to_string()),
            url_patterns: vec![url.to_string()],
            app_patterns: Vec::new(),
            notes: None,
            tags: Vec::new(),
            favorite: false,
        }
    }

    #[test]
    fn test_health_audit_detects_issues() {
        let dir = std::env::temp_dir().join(format!("huskbox_health_test_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = VaultStore::new(dir.join("vault.db"));
        store.create(&[0x88u8; 32], "{}").unwrap();

        // Strong unique password
        store
            .entry_save(&login_draft("Strong", "V3ry!Str0ng#Pass2026", "https://strong.example"))
            .unwrap();
        // Weak + reused pair
        store
            .entry_save(&login_draft("Weak1", "123456", "http://insecure.example"))
            .unwrap();
        store
            .entry_save(&login_draft("Weak2", "123456", "https://site2.example"))
            .unwrap();
        // Empty password
        store
            .entry_save(&login_draft("Empty", "", "http://localhost:3000"))
            .unwrap();

        let report = run_health_audit(&store).unwrap();
        assert_eq!(report.total_logins, 4);
        assert_eq!(report.weak.len(), 2);
        assert_eq!(report.reused_groups.len(), 1);
        assert_eq!(report.reused_count, 2);
        assert_eq!(report.empty.len(), 1);
        // http://localhost is excluded; http://insecure.example is flagged
        assert_eq!(report.insecure_urls.len(), 1);
        assert!(report.score < 100);

        store.lock();
        let _ = std::fs::remove_dir_all(&dir);
    }
}
