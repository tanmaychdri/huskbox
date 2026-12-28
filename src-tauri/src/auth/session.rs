// auth/session.rs — in-memory session state (unlocked vault key, auth method)

use std::sync::Mutex;
use std::time::{Duration, Instant};
use zeroize::Zeroize;

use crate::error::AppError;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum UnlockMethod {
    MasterPassword,
    Pin,
    WindowsHello,
    RecoveryKey,
}

struct SessionInner {
    vault_key: Option<[u8; 32]>,
    unlocked_at: Option<Instant>,
    unlock_method: Option<UnlockMethod>,
}

impl SessionInner {
    fn new() -> Self {
        Self {
            vault_key: None,
            unlocked_at: None,
            unlock_method: None,
        }
    }
}

/// Thread-safe session state. Holds the vault key in memory while unlocked.
pub struct SessionState {
    inner: Mutex<SessionInner>,
}

impl SessionState {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(SessionInner::new()),
        }
    }

    /// Store the vault key and record when/how it was unlocked.
    pub fn set_unlocked(&self, vault_key: [u8; 32], method: UnlockMethod) {
        let mut s = self.inner.lock().unwrap();
        s.vault_key = Some(vault_key);
        s.unlocked_at = Some(Instant::now());
        s.unlock_method = Some(method);
    }

    /// Clear the vault key from memory (lock the vault).
    pub fn lock(&self) {
        let mut s = self.inner.lock().unwrap();
        if let Some(ref mut k) = s.vault_key {
            k.zeroize();
        }
        s.vault_key = None;
        s.unlocked_at = None;
        s.unlock_method = None;
    }

    pub fn is_unlocked(&self) -> bool {
        self.inner.lock().unwrap().vault_key.is_some()
    }

    /// Get a copy of the vault key. Caller must zeroize after use.
    pub fn get_vault_key(&self) -> Result<[u8; 32], AppError> {
        self.inner
            .lock()
            .unwrap()
            .vault_key
            .ok_or(AppError::VaultLocked)
    }

    /// Check how long the vault has been unlocked.
    pub fn unlocked_duration(&self) -> Option<Duration> {
        self.inner.lock().unwrap().unlocked_at.map(|t| t.elapsed())
    }
}

impl Default for SessionState {
    fn default() -> Self {
        Self::new()
    }
}
