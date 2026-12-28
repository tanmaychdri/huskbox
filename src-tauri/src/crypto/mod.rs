// crypto/mod.rs — crypto module root
pub mod aead;
pub mod kdf;
pub mod keywrap;
pub mod rng;
pub mod recovery;
pub mod wordlist;

pub use aead::{encrypt, decrypt, EncryptedBlob};
pub use kdf::{derive_key_from_password, KdfParams, benchmark_kdf};
pub use keywrap::{wrap_key, unwrap_key};
pub use rng::{random_bytes, random_key_256};
pub use recovery::{generate_recovery_key, recovery_key_to_bytes, recovery_key_display};
