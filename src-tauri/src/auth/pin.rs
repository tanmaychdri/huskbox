// auth/pin.rs — PIN authentication with persistent lockout logic
//
// Security: PIN alone cannot wrap the vault key.
// The PIN wrapping key = HKDF(Argon2id(PIN, salt) || DPAPI_device_secret).
// Attempt limiting: 3 fails -> 30s, escalating; 10 total -> master password required.
// Lockout state is persisted atomically to lockout.json so restarts cannot bypass it.

use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use zeroize::Zeroize;

use crate::crypto::aead::EncryptedBlob;
use crate::crypto::{
    kdf::{derive_key_from_password, KdfParams},
    keywrap::{derive_pin_wrapping_key, unwrap_key},
};
use crate::error::AppError;
use crate::settings::atomic_write;

const MAX_ATTEMPTS_BEFORE_LOCKOUT: u32 = 10;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct LockoutState {
    attempts: u32,
    locked_until_unix: Option<i64>,
}

impl LockoutState {
    fn new() -> Self {
        Self {
            attempts: 0,
            locked_until_unix: None,
        }
    }

    fn delay_for_attempts(attempts: u32) -> Duration {
        match attempts {
            0..=2 => Duration::ZERO,
            3..=4 => Duration::from_secs(30),
            5..=6 => Duration::from_secs(120),
            7..=9 => Duration::from_secs(600),
            _ => Duration::MAX, // require master password
        }
    }

    fn record_failure(&mut self) {
        self.attempts = self.attempts.saturating_add(1);
        let delay = Self::delay_for_attempts(self.attempts);
        if delay > Duration::ZERO && delay < Duration::MAX {
            let now = Utc::now().timestamp();
            self.locked_until_unix = Some(now + delay.as_secs() as i64);
        } else if delay == Duration::MAX {
            self.locked_until_unix = None;
        }
    }

    fn record_success(&mut self) {
        self.attempts = 0;
        self.locked_until_unix = None;
    }

    fn is_locked(&self) -> bool {
        if self.attempts >= MAX_ATTEMPTS_BEFORE_LOCKOUT {
            return true;
        }
        if let Some(until) = self.locked_until_unix {
            return Utc::now().timestamp() < until;
        }
        false
    }

    fn seconds_remaining(&self) -> u64 {
        if let Some(until) = self.locked_until_unix {
            let now = Utc::now().timestamp();
            if until > now {
                return (until - now) as u64;
            }
        }
        0
    }
}

/// PIN authentication state (optionally persisted to disk).
pub struct PinAuth {
    lockout: Mutex<LockoutState>,
    state_path: Option<PathBuf>,
}

impl PinAuth {
    pub fn new() -> Self {
        Self {
            lockout: Mutex::new(LockoutState::new()),
            state_path: None,
        }
    }

    /// Create a `PinAuth` backed by a persistent JSON file inside app data dir.
    pub fn with_path(state_path: PathBuf) -> Self {
        let loaded = std::fs::read_to_string(&state_path)
            .ok()
            .and_then(|s| serde_json::from_str::<LockoutState>(&s).ok())
            .unwrap_or_default();
        Self {
            lockout: Mutex::new(loaded),
            state_path: Some(state_path),
        }
    }

    fn persist(&self, state: &LockoutState) {
        if let Some(ref path) = self.state_path {
            if let Ok(json) = serde_json::to_vec_pretty(state) {
                if let Err(err) = atomic_write(path, &json) {
                    tracing::warn!(error = %err, "Failed to persist PIN lockout state");
                }
            }
        }
    }

    /// Clear lockout state (called after successful Master Password or Recovery Key unlock).
    pub fn reset_lockout(&self) {
        if let Ok(mut guard) = self.lockout.lock() {
            guard.record_success();
            self.persist(&guard);
        }
    }

    pub fn requires_master_password(&self) -> bool {
        self.lockout
            .lock()
            .map(|l| l.attempts >= MAX_ATTEMPTS_BEFORE_LOCKOUT)
            .unwrap_or(false)
    }

    pub fn lockout_seconds_remaining(&self) -> u64 {
        self.lockout
            .lock()
            .map(|l| l.seconds_remaining())
            .unwrap_or(0)
    }

    pub fn is_locked_out(&self) -> bool {
        self.lockout
            .lock()
            .map(|l| l.is_locked())
            .unwrap_or(false)
    }

    /// Attempt to unwrap the vault key using the provided PIN.
    /// Returns the vault key on success; caller must zeroize after use.
    pub fn verify(
        &self,
        pin: &str,
        pin_kdf_params: &KdfParams,
        device_secret: &[u8],
        wrapped_vault_key: &EncryptedBlob,
    ) -> Result<[u8; 32], AppError> {
        {
            let lockout = self
                .lockout
                .lock()
                .map_err(|_| AppError::Auth("PIN state lock poisoned".to_string()))?;
            if lockout.attempts >= MAX_ATTEMPTS_BEFORE_LOCKOUT {
                return Err(AppError::Auth(
                    "Too many failed attempts. Use your master password.".to_string(),
                ));
            }
            if lockout.is_locked() {
                let secs = lockout.seconds_remaining();
                return Err(AppError::Auth(format!(
                    "Too many failed attempts. Try again in {secs} seconds."
                )));
            }
        }

        // Derive PIN key: Argon2id(PIN, salt) -> HKDF with device_secret
        let mut pin_derived = derive_key_from_password(pin.as_bytes(), pin_kdf_params)?;
        let pin_wrap_key = derive_pin_wrapping_key(&pin_derived, device_secret)?;
        pin_derived.zeroize();

        let result = unwrap_key(wrapped_vault_key, &pin_wrap_key);

        let mut lockout = self
            .lockout
            .lock()
            .map_err(|_| AppError::Auth("PIN state lock poisoned".to_string()))?;
        match result {
            Ok(vault_key) => {
                lockout.record_success();
                self.persist(&lockout);
                Ok(vault_key)
            }
            Err(_) => {
                lockout.record_failure();
                self.persist(&lockout);
                Err(AppError::WrongCredential)
            }
        }
    }
}

impl Default for PinAuth {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_lockout_delay_progression() {
        assert_eq!(LockoutState::delay_for_attempts(0), Duration::ZERO);
        assert_eq!(LockoutState::delay_for_attempts(2), Duration::ZERO);
        assert_eq!(LockoutState::delay_for_attempts(3), Duration::from_secs(30));
        assert_eq!(LockoutState::delay_for_attempts(5), Duration::from_secs(120));
        assert_eq!(LockoutState::delay_for_attempts(7), Duration::from_secs(600));
        assert_eq!(LockoutState::delay_for_attempts(10), Duration::MAX);
    }

    #[test]
    fn test_lockout_after_max_attempts() {
        let mut state = LockoutState::new();
        for _ in 0..MAX_ATTEMPTS_BEFORE_LOCKOUT {
            state.record_failure();
        }
        assert!(state.is_locked());
    }

    #[test]
    fn test_success_resets_lockout() {
        let mut state = LockoutState::new();
        state.record_failure();
        state.record_failure();
        state.record_success();
        assert!(!state.is_locked());
        assert_eq!(state.attempts, 0);
    }

    #[test]
    fn test_lockout_persists_across_restart() {
        let dir = std::env::temp_dir().join(format!("huskbox_pin_persist_{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("lockout.json");

        let auth1 = PinAuth::with_path(path.clone());
        {
            let mut st = auth1.lockout.lock().unwrap();
            st.record_failure();
            st.record_failure();
            st.record_failure();
            auth1.persist(&st);
        }

        let auth2 = PinAuth::with_path(path);
        assert!(auth2.is_locked_out());
        assert!(auth2.lockout_seconds_remaining() > 0);
        auth2.reset_lockout();
        assert!(!auth2.is_locked_out());

        let _ = std::fs::remove_dir_all(&dir);
    }
}
