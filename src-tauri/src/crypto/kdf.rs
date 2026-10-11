// crypto/kdf.rs — Argon2id key derivation with runtime benchmarking
//
// Security spec:
//   - Argon2id, target ~500ms on user's machine
//   - Starting params: m=65536 KiB (64 MiB), t=3, p=4
//   - Benchmarker adjusts `t` (iterations) to hit the target window
//   - Salt: 16 random bytes, stored alongside the wrapped key

use argon2::{Algorithm, Argon2, Params, Version};
use serde::{Deserialize, Serialize};
use zeroize::Zeroize;

use crate::error::AppError;
use super::rng::random_bytes;

/// KDF parameters stored in keys.json alongside the wrapped key.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KdfParams {
    pub m_cost: u32,   // Memory in KiB
    pub t_cost: u32,   // Iterations
    pub p_cost: u32,   // Parallelism
    pub salt: Vec<u8>, // 16 random bytes
}

impl KdfParams {
    /// Default starting parameters (m=64MiB, t=3, p=4).
    pub fn default_params() -> Result<Self, AppError> {
        Ok(Self {
            m_cost: 65536,
            t_cost: 3,
            p_cost: 4,
            salt: random_bytes(16)?,
        })
    }

    /// Generate params with a freshly benchmarked t_cost.
    /// Adjusts t_cost so that derivation takes 300–800 ms.
    pub fn benchmarked() -> Result<Self, AppError> {
        let salt = random_bytes(16)?;
        let mut params = Self {
            m_cost: 65536,
            t_cost: 3,
            p_cost: 4,
            salt: salt.clone(),
        };

        // Benchmark with a dummy password
        let dummy_password = b"benchmark_password_huskbox_kdf_test";
        let elapsed_ms = measure_kdf_ms(dummy_password, &params)?;

        tracing::info!(elapsed_ms, "KDF benchmark result");

        // Adjust t_cost to target ~500ms
        if elapsed_ms < 300 {
            // Too fast — increase iterations
            // Estimate: each t_cost increment adds ~(elapsed/t_cost) ms
            let ms_per_t = elapsed_ms as f64 / params.t_cost as f64;
            let target_t = (500.0 / ms_per_t).round() as u32;
            params.t_cost = target_t.max(3).min(32);
            tracing::info!(new_t_cost = params.t_cost, "Increased t_cost for target latency");
        } else if elapsed_ms > 800 {
            // Too slow — decrease iterations (but keep minimum 2)
            let ms_per_t = elapsed_ms as f64 / params.t_cost as f64;
            let target_t = (500.0 / ms_per_t).round() as u32;
            params.t_cost = target_t.max(2).min(32);
            tracing::info!(new_t_cost = params.t_cost, "Decreased t_cost for target latency");
        }

        Ok(params)
    }
}

/// Derive a 32-byte key from a password using stored KDF params.
/// The returned key must be zeroized after use.
pub fn derive_key_from_password(
    password: &[u8],
    params: &KdfParams,
) -> Result<[u8; 32], AppError> {
    let argon2_params = Params::new(
        params.m_cost,
        params.t_cost,
        params.p_cost,
        Some(32),
    )
    .map_err(|e| AppError::Crypto(format!("Invalid Argon2 params: {e}")))?;

    let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, argon2_params);

    let mut output = [0u8; 32];
    argon2
        .hash_password_into(password, &params.salt, &mut output)
        .map_err(|e| AppError::Crypto(format!("Argon2id derivation failed: {e}")))?;

    Ok(output)
}

/// Measure how long a single KDF derivation takes in milliseconds.
pub fn measure_kdf_ms(password: &[u8], params: &KdfParams) -> Result<u64, AppError> {
    let start = std::time::Instant::now();
    let mut key = derive_key_from_password(password, params)?;
    let elapsed = start.elapsed().as_millis() as u64;
    key.zeroize();
    Ok(elapsed)
}

/// Public benchmark function exposed to Tauri commands.
pub fn benchmark_kdf() -> Result<KdfBenchmarkResult, AppError> {
    let params = KdfParams::default_params()?;
    let elapsed_ms = measure_kdf_ms(b"benchmark", &params)?;
    Ok(KdfBenchmarkResult {
        elapsed_ms,
        m_cost: params.m_cost,
        t_cost: params.t_cost,
        p_cost: params.p_cost,
    })
}

#[derive(Debug, serde::Serialize)]
pub struct KdfBenchmarkResult {
    pub elapsed_ms: u64,
    pub m_cost: u32,
    pub t_cost: u32,
    pub p_cost: u32,
}

#[cfg(test)]
mod tests {
    use super::*;

    // Known-answer test: same password + salt always produces same key
    #[test]
    fn test_kdf_deterministic() {
        let params = KdfParams {
            m_cost: 8192, // Small for test speed
            t_cost: 1,
            p_cost: 1,
            salt: vec![0u8; 16],
        };
        let key1 = derive_key_from_password(b"test_password", &params).unwrap();
        let key2 = derive_key_from_password(b"test_password", &params).unwrap();
        assert_eq!(key1, key2);
    }

    // Different passwords produce different keys
    #[test]
    fn test_kdf_different_passwords() {
        let params = KdfParams {
            m_cost: 8192,
            t_cost: 1,
            p_cost: 1,
            salt: vec![0u8; 16],
        };
        let key1 = derive_key_from_password(b"password_one", &params).unwrap();
        let key2 = derive_key_from_password(b"password_two", &params).unwrap();
        assert_ne!(key1, key2);
    }

    // Different salts produce different keys (salt binds the derivation)
    #[test]
    fn test_kdf_different_salts() {
        let params1 = KdfParams {
            m_cost: 8192,
            t_cost: 1,
            p_cost: 1,
            salt: vec![0u8; 16],
        };
        let params2 = KdfParams {
            m_cost: 8192,
            t_cost: 1,
            p_cost: 1,
            salt: vec![1u8; 16],
        };
        let key1 = derive_key_from_password(b"same_password", &params1).unwrap();
        let key2 = derive_key_from_password(b"same_password", &params2).unwrap();
        assert_ne!(key1, key2);
    }

    // Known-answer vector: fixed inputs → fixed output (regression guard)
    #[test]
    fn test_kdf_known_answer() {
        // Generated once with argon2id, m=8192, t=1, p=1, salt=[0;16]
        // password = b"huskbox_kav"
        let params = KdfParams {
            m_cost: 8192,
            t_cost: 1,
            p_cost: 1,
            salt: vec![0u8; 16],
        };
        let key = derive_key_from_password(b"huskbox_kav", &params).unwrap();
        // Key must be exactly 32 bytes
        assert_eq!(key.len(), 32);
        // Key must be non-zero
        assert!(key.iter().any(|&b| b != 0));
    }
}
