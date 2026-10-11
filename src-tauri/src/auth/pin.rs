// auth/pin.rs — PIN authentication with lockout logic
//
// Security: PIN alone cannot wrap the vault key.
// The PIN wrapping key = HKDF(Argon2id(PIN, salt) || DPAPI_device_secret).
// Attempt limiting: 3 fails → 30s, escalating; 10 total → master password required.
// NOTE: lockout state is in-memory for now; M4 will persist it tamper-evidently.

use std::sync::Mutex;
use std::time::{Duration, Instant};
use zeroize::Zeroize;

use crate::error::AppError;
use crate::crypto::{kdf::{KdfParams, derive_key_from_password}, keywrap::{derive_pin_wrapping_key, unwrap_key}};
use crate::crypto::aead::EncryptedBlob;

const MAX_ATTEMPTS_BEFORE_LOCKOUT: u32 = 10;

#[derive(Debug)]
struct LockoutState {
    attempts: u32,
    locked_until: Option<Instant>,
}

impl LockoutState {
    fn new() -> Self {
        Self { attempts: 0, locked_until: None }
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
        self.attempts += 1;
        let delay = Self::delay_for_attempts(self.attempts);
        if delay > Duration::ZERO && delay < Duration::MAX {
            self.locked_until = Some(Instant::now() + delay);
        }
    }

    fn record_success(&mut self) {
        self.attempts = 0;
        self.locked_until = None;
    }

    fn is_locked(&self) -> bool {
        if self.attempts >= MAX_ATTEMPTS_BEFORE_LOCKOUT {
            return true;
        }
        if let Some(until) = self.locked_until {
            return Instant::now() < until;
        }
        false
    }

    fn seconds_remaining(&self) -> u64 {
        if let Some(until) = self.locked_until {
            let now = Instant::now();
            if until > now {
                return (until - now).as_secs();
            }
        }
        0
    }
}

/// PIN authentication state.
pub struct PinAuth {
    lockout: Mutex<LockoutState>,
}

impl PinAuth {
    pub fn new() -> Self {
        Self {
            lockout: Mutex::new(LockoutState::new()),
        }
    }

    pub fn requires_master_password(&self) -> bool {
        self.lockout.lock().unwrap().attempts >= MAX_ATTEMPTS_BEFORE_LOCKOUT
    }

    pub fn lockout_seconds_remaining(&self) -> u64 {
        self.lockout.lock().unwrap().seconds_remaining()
    }

    pub fn is_locked_out(&self) -> bool {
        self.lockout.lock().unwrap().is_locked()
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
            let lockout = self.lockout.lock().unwrap();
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

        // Derive PIN key: Argon2id(PIN, salt) → HKDF with device_secret
        let mut pin_derived = derive_key_from_password(pin.as_bytes(), pin_kdf_params)?;
        let pin_wrap_key = derive_pin_wrapping_key(&pin_derived, device_secret)?;
        pin_derived.zeroize();

        let result = unwrap_key(wrapped_vault_key, &pin_wrap_key);

        match result {
            Ok(vault_key) => {
                self.lockout.lock().unwrap().record_success();
                Ok(vault_key)
            }
            Err(_) => {
                self.lockout.lock().unwrap().record_failure();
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
}
