// auth/hello.rs — Windows Hello stub (M2: UI only; wired in M4)
//
// M4 will replace this stub with real KeyCredentialManager / UserConsentVerifier calls.
// For now this module provides the interface the command layer uses, returning
// HelloNotAvailable so the UI can gracefully degrade.

use crate::error::AppError;

pub struct HelloAuth;

impl HelloAuth {
    pub fn new() -> Self {
        HelloAuth
    }

    /// Check if Windows Hello is available on this machine.
    /// M4: replace with WinRT KeyCredentialManager::IsSupportedAsync
    pub async fn is_available(&self) -> bool {
        // Stub: always false until M4
        // Real implementation: check KeyCredentialManager.IsSupportedAsync()
        false
    }

    /// Prompt Windows Hello and return the vault key on success.
    /// M4: replace with real UserConsentVerifier + KeyCredentialManager
    pub async fn verify(&self) -> Result<[u8; 32], AppError> {
        Err(AppError::HelloNotAvailable)
    }
}

impl Default for HelloAuth {
    fn default() -> Self {
        Self::new()
    }
}
