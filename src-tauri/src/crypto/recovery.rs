// crypto/recovery.rs — recovery key generation and display
//
// A 256-bit random recovery key is generated once at vault creation.
// It is shown to the user as Base32 groups (easy to write/type) and
// used to wrap the vault key, stored in keys.json.
// If the master password is lost, this key is the only other way in.

use base32::{Alphabet, encode as b32encode, decode as b32decode};
use crate::error::AppError;
use super::rng::random_bytes;

/// Generate a 256-bit (32-byte) random recovery key.
pub fn generate_recovery_key() -> Result<[u8; 32], AppError> {
    let bytes = random_bytes(32)?;
    let mut key = [0u8; 32];
    key.copy_from_slice(&bytes);
    Ok(key)
}

/// Encode a recovery key as a Base32 string grouped in 4-char blocks
/// separated by dashes for easy reading/transcription.
/// Format: XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XX
pub fn recovery_key_display(key: &[u8; 32]) -> String {
    let encoded = b32encode(Alphabet::RFC4648 { padding: false }, key);
    // Group into 4-character chunks with dashes
    encoded
        .chars()
        .collect::<Vec<char>>()
        .chunks(4)
        .map(|c| c.iter().collect::<String>())
        .collect::<Vec<String>>()
        .join("-")
}

/// Parse a display-format recovery key string back to 32 bytes.
/// Accepts keys with or without dashes, case-insensitive.
pub fn recovery_key_to_bytes(display: &str) -> Result<[u8; 32], AppError> {
    let clean: String = display
        .chars()
        .filter(|c| c.is_alphanumeric())
        .collect::<String>()
        .to_uppercase();

    let decoded = b32decode(Alphabet::RFC4648 { padding: false }, &clean)
        .ok_or_else(|| AppError::Crypto("Invalid recovery key format".to_string()))?;

    if decoded.len() != 32 {
        return Err(AppError::Crypto(format!(
            "Recovery key wrong length: expected 32 bytes, got {}",
            decoded.len()
        )));
    }

    let mut key = [0u8; 32];
    key.copy_from_slice(&decoded);
    Ok(key)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_generate_recovery_key_length() {
        let key = generate_recovery_key().unwrap();
        assert_eq!(key.len(), 32);
    }

    #[test]
    fn test_recovery_key_display_roundtrip() {
        let key = generate_recovery_key().unwrap();
        let display = recovery_key_display(&key);
        let recovered = recovery_key_to_bytes(&display).unwrap();
        assert_eq!(key, recovered);
    }

    #[test]
    fn test_recovery_key_display_format() {
        let key = [0u8; 32];
        let display = recovery_key_display(&key);
        // Should contain dashes separating 4-char groups
        assert!(display.contains('-'));
        // All chars should be alphanumeric or dash
        assert!(display.chars().all(|c| c.is_alphanumeric() || c == '-'));
    }

    #[test]
    fn test_recovery_key_case_insensitive() {
        let key = generate_recovery_key().unwrap();
        let display = recovery_key_display(&key);
        let lower = display.to_lowercase();
        let recovered = recovery_key_to_bytes(&lower).unwrap();
        assert_eq!(key, recovered);
    }

    #[test]
    fn test_recovery_key_no_dashes() {
        let key = generate_recovery_key().unwrap();
        let display = recovery_key_display(&key);
        let no_dashes = display.replace('-', "");
        let recovered = recovery_key_to_bytes(&no_dashes).unwrap();
        assert_eq!(key, recovered);
    }

    #[test]
    fn test_invalid_recovery_key_fails() {
        let result = recovery_key_to_bytes("not-a-valid-recovery-key-at-all");
        assert!(result.is_err());
    }

    #[test]
    fn test_two_recovery_keys_differ() {
        let k1 = generate_recovery_key().unwrap();
        let k2 = generate_recovery_key().unwrap();
        assert_ne!(k1, k2);
    }
}
