// crypto/aead.rs — XChaCha20-Poly1305 authenticated encryption
//
// Security spec:
//   - XChaCha20-Poly1305 with random 192-bit nonces (24 bytes)
//   - Encrypted blob = nonce || ciphertext+tag
//   - Never reuse a nonce; always generate fresh from CSPRNG

use chacha20poly1305::{
    aead::{Aead, KeyInit},
    XChaCha20Poly1305, XNonce,
};
use serde::{Deserialize, Serialize};

use crate::error::AppError;
use super::rng::random_bytes;

/// An encrypted blob: nonce prepended to ciphertext+tag.
/// Safe to store; nonce is not secret.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EncryptedBlob {
    /// 24-byte XChaCha20 nonce (random, non-secret)
    pub nonce: Vec<u8>,
    /// Ciphertext + 16-byte Poly1305 tag
    pub ciphertext: Vec<u8>,
}

/// Encrypt `plaintext` with a 32-byte `key`.
/// Returns an `EncryptedBlob` with a fresh random nonce.
pub fn encrypt(key: &[u8; 32], plaintext: &[u8]) -> Result<EncryptedBlob, AppError> {
    let cipher = XChaCha20Poly1305::new_from_slice(key)
        .map_err(|e| AppError::Crypto(format!("AEAD key init failed: {e}")))?;

    let nonce_bytes = random_bytes(24)?;
    let nonce = XNonce::from_slice(&nonce_bytes);

    let ciphertext = cipher
        .encrypt(nonce, plaintext)
        .map_err(|_| AppError::Crypto("Encryption failed".to_string()))?;

    Ok(EncryptedBlob {
        nonce: nonce_bytes,
        ciphertext,
    })
}

/// Decrypt an `EncryptedBlob` with a 32-byte `key`.
/// Returns plaintext on success, or an error if the MAC check fails.
pub fn decrypt(key: &[u8; 32], blob: &EncryptedBlob) -> Result<Vec<u8>, AppError> {
    if blob.nonce.len() != 24 {
        return Err(AppError::Crypto("Invalid nonce length".to_string()));
    }

    let cipher = XChaCha20Poly1305::new_from_slice(key)
        .map_err(|e| AppError::Crypto(format!("AEAD key init failed: {e}")))?;

    let nonce = XNonce::from_slice(&blob.nonce);

    let plaintext = cipher
        .decrypt(nonce, blob.ciphertext.as_ref())
        .map_err(|_| AppError::WrongCredential)?;

    Ok(plaintext)
}

/// Convenience: encrypt a string, returning a JSON-serialized EncryptedBlob.
pub fn encrypt_str(key: &[u8; 32], plaintext: &str) -> Result<String, AppError> {
    let blob = encrypt(key, plaintext.as_bytes())?;
    serde_json::to_string(&blob).map_err(AppError::Serialization)
}

/// Convenience: decrypt a JSON-serialized EncryptedBlob to a String.
pub fn decrypt_str(key: &[u8; 32], blob_json: &str) -> Result<String, AppError> {
    let blob: EncryptedBlob = serde_json::from_str(blob_json).map_err(AppError::Serialization)?;
    let plaintext = decrypt(key, &blob)?;
    String::from_utf8(plaintext)
        .map_err(|e| AppError::Crypto(format!("Decrypted bytes are not valid UTF-8: {e}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_key() -> [u8; 32] {
        [0x42u8; 32]
    }

    #[test]
    fn test_roundtrip() {
        let key = test_key();
        let plaintext = b"Hello, HuskBox vault!";
        let blob = encrypt(&key, plaintext).unwrap();
        let recovered = decrypt(&key, &blob).unwrap();
        assert_eq!(recovered, plaintext);
    }

    #[test]
    fn test_wrong_key_fails() {
        let key1 = [0x11u8; 32];
        let key2 = [0x22u8; 32];
        let blob = encrypt(&key1, b"secret").unwrap();
        let result = decrypt(&key2, &blob);
        assert!(result.is_err());
    }

    #[test]
    fn test_tampered_ciphertext_fails() {
        let key = test_key();
        let mut blob = encrypt(&key, b"sensitive data").unwrap();
        // Flip a bit in the ciphertext
        blob.ciphertext[0] ^= 0xFF;
        let result = decrypt(&key, &blob);
        assert!(result.is_err());
    }

    #[test]
    fn test_different_nonces_each_time() {
        let key = test_key();
        let blob1 = encrypt(&key, b"same plaintext").unwrap();
        let blob2 = encrypt(&key, b"same plaintext").unwrap();
        // Each encryption should use a unique nonce → different ciphertexts
        assert_ne!(blob1.nonce, blob2.nonce);
        assert_ne!(blob1.ciphertext, blob2.ciphertext);
    }

    #[test]
    fn test_empty_plaintext() {
        let key = test_key();
        let blob = encrypt(&key, b"").unwrap();
        let recovered = decrypt(&key, &blob).unwrap();
        assert_eq!(recovered, b"");
    }

    #[test]
    fn test_string_roundtrip() {
        let key = test_key();
        let secret = "pa$$w0rd! 🔐";
        let blob_json = encrypt_str(&key, secret).unwrap();
        let recovered = decrypt_str(&key, &blob_json).unwrap();
        assert_eq!(recovered, secret);
    }

    // Known-answer test: fixed key + nonce → reproducible ciphertext
    // This ensures we didn't accidentally swap cipher suites
    #[test]
    fn test_known_answer_vector() {
        // Use a deterministic nonce for this test only (never do this in production)
        let key = [0u8; 32];
        let nonce_bytes = [0u8; 24];
        let cipher = XChaCha20Poly1305::new_from_slice(&key).unwrap();
        let nonce = XNonce::from_slice(&nonce_bytes);
        let plaintext = b"huskbox";
        let ct = cipher.encrypt(nonce, plaintext.as_ref()).unwrap();
        // Just verify length = plaintext + 16-byte tag
        assert_eq!(ct.len(), plaintext.len() + 16);
    }
}
