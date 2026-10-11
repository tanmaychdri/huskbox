// crypto/keywrap.rs — vault key wrapping/unwrapping
//
// The vault key (256-bit random) is never stored plaintext.
// It is wrapped with a derived or DPAPI-protected key using AEAD.
//
// Wrapping key sources:
//   - Master password: Argon2id-derived key
//   - PIN: HKDF(Argon2id(PIN, salt) || device_secret)  [device_secret = DPAPI blob]
//   - Recovery: random 256-bit key shown once as Base32

use zeroize::Zeroize;
use crate::error::AppError;
use super::aead::{encrypt, decrypt, EncryptedBlob};

/// Wrap (encrypt) a vault key with a wrapping key.
/// Returns an EncryptedBlob safe to store on disk.
pub fn wrap_key(
    vault_key: &[u8; 32],
    wrapping_key: &[u8; 32],
) -> Result<EncryptedBlob, AppError> {
    encrypt(wrapping_key, vault_key)
}

/// Unwrap (decrypt) a vault key using a wrapping key.
/// Returns the 32-byte vault key; caller must zeroize after use.
pub fn unwrap_key(
    blob: &EncryptedBlob,
    wrapping_key: &[u8; 32],
) -> Result<[u8; 32], AppError> {
    let plaintext = decrypt(wrapping_key, blob)?;
    if plaintext.len() != 32 {
        return Err(AppError::Crypto(
            format!("Unwrapped key has wrong length: {}", plaintext.len())
        ));
    }
    let mut key = [0u8; 32];
    key.copy_from_slice(&plaintext);
    Ok(key)
}

/// Derive a PIN wrapping key by mixing Argon2id(PIN) with a device secret via HKDF.
/// This means an attacker with only the vault files cannot brute-force the PIN —
/// they also need the DPAPI-protected device secret, which is user/machine-bound.
pub fn derive_pin_wrapping_key(
    pin_derived: &[u8; 32],
    device_secret: &[u8],
) -> Result<[u8; 32], AppError> {
    use hkdf::Hkdf;
    use sha2::Sha256;

    // IKM = pin_derived || device_secret
    let mut ikm = Vec::with_capacity(32 + device_secret.len());
    ikm.extend_from_slice(pin_derived);
    ikm.extend_from_slice(device_secret);

    let hk = Hkdf::<Sha256>::new(None, &ikm);
    let mut okm = [0u8; 32];
    hk.expand(b"huskbox-pin-wrap-v1", &mut okm)
        .map_err(|e| AppError::Crypto(format!("HKDF expand failed: {e}")))?;

    // Zero the IKM buffer
    ikm.zeroize();

    Ok(okm)
}

/// Derive a Face ID wrapping key from a face token and device secret via HKDF.
pub fn derive_face_wrapping_key(
    face_token: &[u8],
    device_secret: &[u8],
) -> Result<[u8; 32], AppError> {
    use hkdf::Hkdf;
    use sha2::Sha256;

    let mut ikm = Vec::with_capacity(face_token.len() + device_secret.len());
    ikm.extend_from_slice(face_token);
    ikm.extend_from_slice(device_secret);

    let hk = Hkdf::<Sha256>::new(None, &ikm);
    let mut okm = [0u8; 32];
    hk.expand(b"huskbox-face-wrap-v1", &mut okm)
        .map_err(|e| AppError::Crypto(format!("HKDF expand failed: {e}")))?;

    ikm.zeroize();
    Ok(okm)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::crypto::rng::random_key_256;

    #[test]
    fn test_wrap_unwrap_roundtrip() {
        let vault_key = random_key_256().unwrap();
        let wrapping_key = random_key_256().unwrap();

        let blob = wrap_key(&vault_key, &wrapping_key).unwrap();
        let recovered = unwrap_key(&blob, &wrapping_key).unwrap();
        assert_eq!(vault_key, recovered);
    }

    #[test]
    fn test_unwrap_wrong_key_fails() {
        let vault_key = random_key_256().unwrap();
        let wrapping_key = random_key_256().unwrap();
        let wrong_key = random_key_256().unwrap();

        let blob = wrap_key(&vault_key, &wrapping_key).unwrap();
        let result = unwrap_key(&blob, &wrong_key);
        assert!(result.is_err());
    }

    #[test]
    fn test_pin_wrapping_key_deterministic() {
        let pin_derived = [0x11u8; 32];
        let device_secret = b"device_secret_test_value_32bytes";

        let key1 = derive_pin_wrapping_key(&pin_derived, device_secret).unwrap();
        let key2 = derive_pin_wrapping_key(&pin_derived, device_secret).unwrap();
        assert_eq!(key1, key2);
    }

    #[test]
    fn test_pin_wrapping_key_differs_by_device_secret() {
        let pin_derived = [0x11u8; 32];
        let key1 = derive_pin_wrapping_key(&pin_derived, b"device_a").unwrap();
        let key2 = derive_pin_wrapping_key(&pin_derived, b"device_b").unwrap();
        assert_ne!(key1, key2);
    }

    #[test]
    fn test_pin_wrapping_full_roundtrip() {
        let vault_key = random_key_256().unwrap();
        let pin_derived = [0xABu8; 32];
        let device_secret = b"dpapi_protected_secret";

        let pin_wrap_key = derive_pin_wrapping_key(&pin_derived, device_secret).unwrap();
        let blob = wrap_key(&vault_key, &pin_wrap_key).unwrap();
        let recovered = unwrap_key(&blob, &pin_wrap_key).unwrap();
        assert_eq!(vault_key, recovered);
    }

    #[test]
    fn test_face_wrapping_key_deterministic() {
        let face_token = b"test_face_token_high_entropy_secret";
        let device_secret = b"device_secret_dpapi_protected";

        let key1 = derive_face_wrapping_key(face_token, device_secret).unwrap();
        let key2 = derive_face_wrapping_key(face_token, device_secret).unwrap();
        assert_eq!(key1, key2);

        let key3 = derive_face_wrapping_key(b"different_face_token", device_secret).unwrap();
        assert_ne!(key1, key3);
    }

    #[test]
    fn test_face_wrapping_full_roundtrip() {
        let vault_key = random_key_256().unwrap();
        let face_token = b"test_biometric_token_32_bytes_len";
        let device_secret = b"device_hardware_bound_secret_key";

        let face_wrap_key = derive_face_wrapping_key(face_token, device_secret).unwrap();
        let blob = wrap_key(&vault_key, &face_wrap_key).unwrap();
        let recovered = unwrap_key(&blob, &face_wrap_key).unwrap();
        assert_eq!(vault_key, recovered);
    }
}
