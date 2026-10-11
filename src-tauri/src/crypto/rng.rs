// crypto/rng.rs — CSPRNG utilities using OS entropy via getrandom

use crate::error::AppError;

/// Generate `n` cryptographically random bytes.
pub fn random_bytes(n: usize) -> Result<Vec<u8>, AppError> {
    let mut buf = vec![0u8; n];
    getrandom::getrandom(&mut buf)
        .map_err(|e| AppError::Crypto(format!("RNG failure: {e}")))?;
    Ok(buf)
}

/// Generate a random 256-bit (32-byte) key.
pub fn random_key_256() -> Result<[u8; 32], AppError> {
    let bytes = random_bytes(32)?;
    let mut key = [0u8; 32];
    key.copy_from_slice(&bytes);
    Ok(key)
}

/// Generate a random 192-bit (24-byte) nonce for XChaCha20-Poly1305.
pub fn random_nonce_192() -> Result<[u8; 24], AppError> {
    let bytes = random_bytes(24)?;
    let mut nonce = [0u8; 24];
    nonce.copy_from_slice(&bytes);
    Ok(nonce)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_random_bytes_length() {
        let b = random_bytes(32).unwrap();
        assert_eq!(b.len(), 32);
    }

    #[test]
    fn test_random_key_256_length() {
        let k = random_key_256().unwrap();
        assert_eq!(k.len(), 32);
    }

    #[test]
    fn test_randomness_differs() {
        let a = random_key_256().unwrap();
        let b = random_key_256().unwrap();
        // Astronomically unlikely to collide
        assert_ne!(a, b);
    }
}
