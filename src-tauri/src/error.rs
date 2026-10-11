// error.rs — unified error type for HuskBox
// All modules map their errors to AppError at the command boundary.

use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("Crypto error: {0}")]
    Crypto(String),

    #[error("Vault error: {0}")]
    Vault(String),

    #[error("Auth error: {0}")]
    Auth(String),

    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),

    #[error("Database error: {0}")]
    Database(#[from] rusqlite::Error),

    #[error("Serialization error: {0}")]
    Serialization(#[from] serde_json::Error),

    #[error("Vault is locked")]
    VaultLocked,

    #[error("Vault not found — please create a vault first")]
    VaultNotFound,

    #[error("Wrong password or PIN")]
    WrongCredential,

    #[error("Lockout active — try again later")]
    Lockout,

    #[error("Windows Hello is not available")]
    HelloNotAvailable,

    #[error("Entry not found: {0}")]
    EntryNotFound(String),

    #[error("{0}")]
    Other(String),
}

// Tauri requires commands to return Result<T, String> or a serializable error.
// We implement From<AppError> for String so commands can use `?` cleanly.
impl From<AppError> for String {
    fn from(e: AppError) -> Self {
        e.to_string()
    }
}

impl From<anyhow::Error> for AppError {
    fn from(e: anyhow::Error) -> Self {
        AppError::Other(e.to_string())
    }
}
