// commands/mod.rs — thin Tauri command handlers
//
// Rule: commands are thin wrappers. All business logic lives in Rust modules.
// Rule: commands never return raw passwords except entry_reveal after fresh auth.
// Rule: secrets are never logged.

use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};
use uuid::Uuid;

use crate::error::AppError;
use crate::crypto::{
    kdf::{KdfParams, derive_key_from_password, benchmark_kdf, KdfBenchmarkResult},
    keywrap::{wrap_key, unwrap_key},
    recovery::{generate_recovery_key, recovery_key_display},
    rng::random_key_256,
};
use crate::vault::{
    CsvImportPreview, EntryDraft, ExportOptions, ExportSummary, HealthAuditReport, ImportOptions,
    ImportSummary, VaultStore, export_csv_to_dir, import_csv_into_store, preview_csv,
    run_health_audit,
};
use crate::vault::model::{EntryListItem, ExclusionRule, PasswordHistoryItem, TrashEntryItem};
use crate::auth::{HelloAuth, SessionState};
use crate::auth::session::UnlockMethod;
use crate::settings::{AppSettings, SettingsStore, atomic_write};
use crate::crypto::aead::EncryptedBlob;
use secrecy::{ExposeSecret, SecretString};

use crate::auth::PinAuth;

// ── App state ────────────────────────────────────────────────────────────────

/// Managed state injected into all commands via Tauri's State system.
pub struct AppState {
    pub vault: VaultStore,
    pub session: SessionState,
    pub hello: HelloAuth,
    pub pin_auth: PinAuth,
    pub settings: SettingsStore,
    /// Wrapped vault key for master-password unlock (stored in keys.json in production)
    pub master_wrapped_key: Mutex<Option<EncryptedBlob>>,
    pub master_kdf_params: Mutex<Option<KdfParams>>,
    pub data_dir: PathBuf,
}

impl AppState {
    pub fn new(data_dir: PathBuf) -> Self {
        let vault_path = data_dir.join("vault.db");
        let settings_path = data_dir.join("settings.json");
        let lockout_path = data_dir.join("lockout.json");
        Self {
            vault: VaultStore::new(vault_path),
            session: SessionState::new(),
            hello: HelloAuth::new(),
            pin_auth: PinAuth::with_path(lockout_path),
            settings: SettingsStore::new(settings_path),
            master_wrapped_key: Mutex::new(None),
            master_kdf_params: Mutex::new(None),
            data_dir,
        }
    }

    fn keys_path(&self) -> PathBuf {
        self.data_dir.join("keys.json")
    }

    fn save_keys(&self, keys: &KeysFile) -> Result<(), AppError> {
        let json = serde_json::to_string_pretty(keys)?;
        atomic_write(&self.keys_path(), json.as_bytes())
    }

    fn load_keys(&self) -> Result<KeysFile, AppError> {
        let content = std::fs::read_to_string(self.keys_path())
            .map_err(|_| AppError::VaultNotFound)?;
        serde_json::from_str(&content).map_err(AppError::Serialization)
    }

    pub fn get_or_create_device_secret(&self) -> Result<[u8; 32], AppError> {
        let path = self.data_dir.join("device_secret.bin");
        if path.exists() {
            let bytes = std::fs::read(&path)?;
            if let Ok(plain) = dpapi_unprotect(&bytes) {
                if plain.len() == 32 {
                    let mut secret = [0u8; 32];
                    secret.copy_from_slice(&plain);
                    return Ok(secret);
                }
            }
            // Seamless one-time migration for legacy raw 32-byte device_secret.bin
            if bytes.len() == 32 {
                let mut secret = [0u8; 32];
                secret.copy_from_slice(&bytes);
                if let Ok(protected) = dpapi_protect(&secret) {
                    let _ = atomic_write(&path, &protected);
                    tracing::info!("Migrated device secret to Windows DPAPI protection");
                }
                return Ok(secret);
            }
        }
        let secret = crate::crypto::rng::random_key_256()?;
        let protected = dpapi_protect(&secret)?;
        atomic_write(&path, &protected)?;
        Ok(secret)
    }
}

#[cfg(windows)]
fn dpapi_protect(data: &[u8]) -> Result<Vec<u8>, AppError> {
    use windows::Win32::Foundation::LocalFree;
    use windows::Win32::Foundation::HLOCAL;
    use windows::Win32::Security::Cryptography::{CryptProtectData, CRYPT_INTEGER_BLOB};

    let input = CRYPT_INTEGER_BLOB {
        cbData: data.len() as u32,
        pbData: data.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB::default();
    unsafe {
        CryptProtectData(&input, None, None, None, None, 0, &mut output)
            .map_err(|e| AppError::Crypto(format!("DPAPI protect failed: {e}")))?;
        let slice = std::slice::from_raw_parts(output.pbData, output.cbData as usize);
        let result = slice.to_vec();
        let _ = LocalFree(HLOCAL(output.pbData as *mut core::ffi::c_void));
        Ok(result)
    }
}

#[cfg(windows)]
fn dpapi_unprotect(data: &[u8]) -> Result<Vec<u8>, AppError> {
    use windows::Win32::Foundation::LocalFree;
    use windows::Win32::Foundation::HLOCAL;
    use windows::Win32::Security::Cryptography::{CryptUnprotectData, CRYPT_INTEGER_BLOB};

    let input = CRYPT_INTEGER_BLOB {
        cbData: data.len() as u32,
        pbData: data.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB::default();
    unsafe {
        CryptUnprotectData(&input, None, None, None, None, 0, &mut output)
            .map_err(|e| AppError::Crypto(format!("DPAPI unprotect failed: {e}")))?;
        let slice = std::slice::from_raw_parts(output.pbData, output.cbData as usize);
        let result = slice.to_vec();
        let _ = LocalFree(HLOCAL(output.pbData as *mut core::ffi::c_void));
        Ok(result)
    }
}

#[cfg(not(windows))]
fn dpapi_protect(data: &[u8]) -> Result<Vec<u8>, AppError> {
    Ok(data.to_vec())
}

#[cfg(not(windows))]
fn dpapi_unprotect(data: &[u8]) -> Result<Vec<u8>, AppError> {
    Ok(data.to_vec())
}

#[derive(serde::Serialize, serde::Deserialize)]
pub struct KeysFile {
    pub master_kdf_params: KdfParams,
    pub master_wrapped_vault_key: EncryptedBlob,
    pub recovery_wrapped_vault_key: EncryptedBlob,
    #[serde(default)]
    pub pin_kdf_params: Option<KdfParams>,
    #[serde(default)]
    pub pin_wrapped_vault_key: Option<EncryptedBlob>,
    #[serde(default)]
    pub face_wrapped_vault_key: Option<EncryptedBlob>,
    #[serde(default)]
    pub face_template_data: Option<String>,
}

// ── Vault lifecycle commands ─────────────────────────────────────────────────

/// Check if a vault already exists on disk.
#[tauri::command]
pub fn vault_exists(state: State<AppState>) -> bool {
    state.vault.exists()
}

/// Check if vault has a PIN configured.
#[tauri::command]
pub fn vault_has_pin(state: State<AppState>) -> bool {
    if let Ok(keys) = state.load_keys() {
        keys.pin_wrapped_vault_key.is_some()
    } else {
        false
    }
}

#[derive(serde::Serialize)]
pub struct VaultCreateResult {
    /// Recovery key as display string (Base32 groups). Shown once, never stored.
    pub recovery_key_display: String,
}

/// Create a new vault with master password and optional PIN.
/// Returns the recovery key display string — show it once, then discard.
#[tauri::command]
pub async fn vault_create(
    master_password: String,
    pin: Option<String>,
    state: State<'_, AppState>,
) -> Result<VaultCreateResult, String> {
    use zeroize::Zeroize;
    use crate::crypto::keywrap::derive_pin_wrapping_key;

    // Benchmark and create KDF params
    let kdf_params = KdfParams::benchmarked().map_err(|e| e.to_string())?;

    // Derive master key
    let mut master_key = derive_key_from_password(master_password.as_bytes(), &kdf_params)
        .map_err(|e| e.to_string())?;

    // Generate random vault key
    let vault_key = random_key_256().map_err(|e| e.to_string())?;

    // Wrap vault key with master key
    let master_wrapped = wrap_key(&vault_key, &master_key)
        .map_err(|e| e.to_string())?;
    master_key.zeroize();

    // Generate recovery key and wrap vault key with it
    let recovery_key = generate_recovery_key().map_err(|e| e.to_string())?;
    let recovery_wrapped = wrap_key(&vault_key, &recovery_key)
        .map_err(|e| e.to_string())?;
    let recovery_display = recovery_key_display(&recovery_key);

    // If PIN is provided, wrap vault key with PIN + device secret
    let (pin_kdf, pin_wrapped) = if let Some(ref p) = pin {
        if p.len() >= 4 {
            let pin_params = KdfParams {
                m_cost: 32 * 1024,
                t_cost: 2,
                p_cost: 2,
                salt: crate::crypto::rng::random_bytes(16).map_err(|e| e.to_string())?,
            };
            let mut pin_derived = derive_key_from_password(p.as_bytes(), &pin_params)
                .map_err(|e| e.to_string())?;
            let mut device_secret = state.get_or_create_device_secret().map_err(|e| e.to_string())?;
            let pin_wrap_key = derive_pin_wrapping_key(&pin_derived, &device_secret)
                .map_err(|e| e.to_string())?;
            pin_derived.zeroize();
            device_secret.zeroize();

            let wrapped = wrap_key(&vault_key, &pin_wrap_key).map_err(|e| e.to_string())?;
            (Some(pin_params), Some(wrapped))
        } else {
            (None, None)
        }
    } else {
        (None, None)
    };

    // Save keys.json
    let keys_file = KeysFile {
        master_kdf_params: kdf_params.clone(),
        master_wrapped_vault_key: master_wrapped,
        recovery_wrapped_vault_key: recovery_wrapped,
        pin_kdf_params: pin_kdf,
        pin_wrapped_vault_key: pin_wrapped,
        face_wrapped_vault_key: None,
        face_template_data: None,
    };
    state.save_keys(&keys_file).map_err(|e| e.to_string())?;

    // Create and open the vault DB
    let kdf_json = serde_json::to_string(&kdf_params).map_err(|e| e.to_string())?;
    state.vault.create(&vault_key, &kdf_json).map_err(|e| e.to_string())?;
    state.session.set_unlocked(vault_key, UnlockMethod::MasterPassword);

    tracing::info!("Vault created successfully");

    Ok(VaultCreateResult {
        recovery_key_display: recovery_display,
    })
}

/// Unlock vault with master password.
#[tauri::command]
pub async fn vault_unlock_master(
    master_password: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    use zeroize::Zeroize;

    let master_pw = SecretString::new(master_password);
    let keys = state.load_keys().map_err(|e| e.to_string())?;

    let mut master_key = derive_key_from_password(
        master_pw.expose_secret().as_bytes(),
        &keys.master_kdf_params,
    )
    .map_err(|e| e.to_string())?;

    let vault_key = unwrap_key(&keys.master_wrapped_vault_key, &master_key)
        .map_err(|e| e.to_string())?;
    master_key.zeroize();

    state.vault.open(&vault_key).map_err(|e| e.to_string())?;
    state.pin_auth.reset_lockout();
    state.session.set_unlocked(vault_key, UnlockMethod::MasterPassword);

    tracing::info!("Vault unlocked with master password");
    Ok(())
}

/// Unlock vault using the 256-bit recovery key and set a new master password.
#[tauri::command]
pub async fn vault_unlock_recovery(
    recovery_key: String,
    new_master_password: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    use zeroize::Zeroize;
    use crate::crypto::recovery::recovery_key_to_bytes;

    if new_master_password.len() < 8 {
        return Err("New master password must be at least 8 characters".to_string());
    }

    let recovery_secret = SecretString::new(recovery_key);
    let new_pw = SecretString::new(new_master_password);
    let mut keys = state.load_keys().map_err(|e| e.to_string())?;

    let mut rec_bytes = recovery_key_to_bytes(recovery_secret.expose_secret())
        .map_err(|e| e.to_string())?;
    let vault_key = unwrap_key(&keys.recovery_wrapped_vault_key, &rec_bytes)
        .map_err(|_| "Recovery key does not match this vault".to_string())?;
    rec_bytes.zeroize();

    // Re-wrap vault key with the new master password (no entry re-encryption needed).
    let new_kdf = KdfParams::benchmarked().map_err(|e| e.to_string())?;
    let mut new_master_key = derive_key_from_password(new_pw.expose_secret().as_bytes(), &new_kdf)
        .map_err(|e| e.to_string())?;
    let new_wrapped = wrap_key(&vault_key, &new_master_key).map_err(|e| e.to_string())?;
    new_master_key.zeroize();

    keys.master_kdf_params = new_kdf;
    keys.master_wrapped_vault_key = new_wrapped;
    state.save_keys(&keys).map_err(|e| e.to_string())?;

    state.vault.open(&vault_key).map_err(|e| e.to_string())?;
    state.pin_auth.reset_lockout();
    state.session.set_unlocked(vault_key, UnlockMethod::RecoveryKey);

    tracing::info!("Vault unlocked and master password reset via recovery key");
    Ok(())
}

/// Change the master password for an unlocked vault (re-wraps vault key only).
#[tauri::command]
pub async fn vault_change_master_password(
    current_password: String,
    new_password: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    use zeroize::Zeroize;

    if new_password.len() < 8 {
        return Err("New master password must be at least 8 characters".to_string());
    }

    let cur_pw = SecretString::new(current_password);
    let nxt_pw = SecretString::new(new_password);
    let mut keys = state.load_keys().map_err(|e| e.to_string())?;

    let mut cur_key =
        derive_key_from_password(cur_pw.expose_secret().as_bytes(), &keys.master_kdf_params)
            .map_err(|e| e.to_string())?;
    let mut vault_key = unwrap_key(&keys.master_wrapped_vault_key, &cur_key)
        .map_err(|_| "Current master password is incorrect".to_string())?;
    cur_key.zeroize();

    let new_kdf = KdfParams::benchmarked().map_err(|e| e.to_string())?;
    let mut new_key = derive_key_from_password(nxt_pw.expose_secret().as_bytes(), &new_kdf)
        .map_err(|e| e.to_string())?;
    let new_wrapped = wrap_key(&vault_key, &new_key).map_err(|e| e.to_string())?;
    new_key.zeroize();
    vault_key.zeroize();

    keys.master_kdf_params = new_kdf;
    keys.master_wrapped_vault_key = new_wrapped;
    state.save_keys(&keys).map_err(|e| e.to_string())?;

    tracing::info!("Master password updated successfully");
    Ok(())
}

/// Remove/disable PIN unlock for the currently unlocked vault.
#[tauri::command]
pub fn vault_remove_pin(state: State<AppState>) -> Result<(), String> {
    let _vault_key = state.session.get_vault_key().map_err(|e| e.to_string())?;
    let mut keys = state.load_keys().map_err(|e| e.to_string())?;
    keys.pin_kdf_params = None;
    keys.pin_wrapped_vault_key = None;
    state.save_keys(&keys).map_err(|e| e.to_string())?;
    state.pin_auth.reset_lockout();
    tracing::info!("PIN unlock removed from vault");
    Ok(())
}

/// Unlock vault with PIN + device secret.
#[tauri::command]
pub async fn vault_unlock_pin(
    pin: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    use zeroize::Zeroize;

    let keys = state.load_keys().map_err(|e| e.to_string())?;

    let pin_kdf_params = keys
        .pin_kdf_params
        .as_ref()
        .ok_or_else(|| "PIN unlock is not configured for this vault. Please unlock with your Master Password.".to_string())?;

    let pin_wrapped_vault_key = keys
        .pin_wrapped_vault_key
        .as_ref()
        .ok_or_else(|| "PIN unlock is not configured for this vault. Please unlock with your Master Password.".to_string())?;

    let mut device_secret = state.get_or_create_device_secret().map_err(|e| e.to_string())?;

    let vault_key = state
        .pin_auth
        .verify(
            &pin,
            pin_kdf_params,
            &device_secret,
            pin_wrapped_vault_key,
        )
        .map_err(|e| e.to_string())?;

    device_secret.zeroize();

    state.vault.open(&vault_key).map_err(|e| e.to_string())?;
    state.session.set_unlocked(vault_key, UnlockMethod::Pin);

    tracing::info!("Vault unlocked with PIN");
    Ok(())
}

/// Set or update the PIN for the currently unlocked vault.
#[tauri::command]
pub fn vault_set_pin(pin: String, state: State<AppState>) -> Result<(), String> {
    use zeroize::Zeroize;
    use crate::crypto::keywrap::{derive_pin_wrapping_key, wrap_key};

    if pin.len() < 4 {
        return Err("PIN must be at least 4 digits".to_string());
    }

    let mut vault_key = state.session.get_vault_key().map_err(|e| e.to_string())?;

    let pin_params = KdfParams {
        m_cost: 32 * 1024,
        t_cost: 2,
        p_cost: 2,
        salt: crate::crypto::rng::random_bytes(16).map_err(|e| e.to_string())?,
    };
    let mut pin_derived = derive_key_from_password(pin.as_bytes(), &pin_params)
        .map_err(|e| e.to_string())?;
    let mut device_secret = state.get_or_create_device_secret().map_err(|e| e.to_string())?;
    let pin_wrap_key = derive_pin_wrapping_key(&pin_derived, &device_secret)
        .map_err(|e| e.to_string())?;
    pin_derived.zeroize();
    device_secret.zeroize();

    let wrapped = wrap_key(&vault_key, &pin_wrap_key).map_err(|e| e.to_string())?;
    vault_key.zeroize();

    let mut keys = state.load_keys().map_err(|e| e.to_string())?;
    keys.pin_kdf_params = Some(pin_params);
    keys.pin_wrapped_vault_key = Some(wrapped);
    state.save_keys(&keys).map_err(|e| e.to_string())?;

    tracing::info!("PIN updated successfully for vault");
    Ok(())
}

/// Check if vault has Face ID configured.
#[tauri::command]
pub fn vault_has_face_id(state: State<AppState>) -> bool {
    if let Ok(keys) = state.load_keys() {
        keys.face_wrapped_vault_key.is_some() && keys.face_template_data.is_some()
    } else {
        false
    }
}

/// Retrieve the enrolled facial biometric template vector data for client-side matching.
#[tauri::command]
pub fn vault_get_face_template(state: State<AppState>) -> Result<Option<String>, String> {
    let keys = state.load_keys().map_err(|e| e.to_string())?;
    Ok(keys.face_template_data)
}

/// Enroll or update Face ID for the currently unlocked vault.
#[tauri::command]
pub fn vault_set_face_id(
    face_token: String,
    template_data: String,
    state: State<AppState>,
) -> Result<(), String> {
    use zeroize::Zeroize;
    use crate::crypto::keywrap::{derive_face_wrapping_key, wrap_key};

    let mut vault_key = state.session.get_vault_key().map_err(|e| e.to_string())?;
    let mut device_secret = state.get_or_create_device_secret().map_err(|e| e.to_string())?;

    let face_wrap_key = derive_face_wrapping_key(face_token.as_bytes(), &device_secret)
        .map_err(|e| e.to_string())?;
    device_secret.zeroize();

    let wrapped = wrap_key(&vault_key, &face_wrap_key).map_err(|e| e.to_string())?;
    vault_key.zeroize();

    let mut keys = state.load_keys().map_err(|e| e.to_string())?;
    keys.face_wrapped_vault_key = Some(wrapped);
    keys.face_template_data = Some(template_data);
    state.save_keys(&keys).map_err(|e| e.to_string())?;

    tracing::info!("Face ID configured successfully for vault");
    Ok(())
}

/// Unlock vault with verified Face ID token.
#[tauri::command]
pub async fn vault_unlock_face_id(
    face_token: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    use zeroize::Zeroize;
    use crate::crypto::keywrap::{derive_face_wrapping_key, unwrap_key};

    let keys = state.load_keys().map_err(|e| e.to_string())?;

    let face_wrapped_vault_key = keys
        .face_wrapped_vault_key
        .as_ref()
        .ok_or_else(|| "Face ID is not configured for this vault.".to_string())?;

    let mut device_secret = state.get_or_create_device_secret().map_err(|e| e.to_string())?;

    let face_wrap_key = derive_face_wrapping_key(face_token.as_bytes(), &device_secret)
        .map_err(|e| e.to_string())?;
    device_secret.zeroize();

    let vault_key = unwrap_key(face_wrapped_vault_key, &face_wrap_key)
        .map_err(|_| "Face ID verification failed. Biometric token mismatch.".to_string())?;

    state.vault.open(&vault_key).map_err(|e| e.to_string())?;
    state.session.set_unlocked(vault_key, UnlockMethod::WindowsHello);

    tracing::info!("Vault unlocked with Face ID");
    Ok(())
}

/// Remove Face ID enrollment from vault.
#[tauri::command]
pub fn vault_remove_face_id(state: State<AppState>) -> Result<(), String> {
    let mut keys = state.load_keys().map_err(|e| e.to_string())?;
    keys.face_wrapped_vault_key = None;
    keys.face_template_data = None;
    state.save_keys(&keys).map_err(|e| e.to_string())?;
    tracing::info!("Face ID removed from vault");
    Ok(())
}

/// Lock the vault and clear all secrets from memory.
#[tauri::command]
pub fn vault_lock(state: State<AppState>) {
    state.vault.lock();
    state.session.lock();
    tracing::info!("Vault locked");
}

/// Reset and wipe vault from disk (returns app to onboarding state).
#[tauri::command]
pub fn vault_reset(state: State<AppState>) -> Result<(), String> {
    state.vault.lock();
    state.session.lock();
    let _ = std::fs::remove_file(state.data_dir.join("vault.db"));
    let _ = std::fs::remove_file(state.data_dir.join("keys.json"));
    let _ = std::fs::remove_file(state.data_dir.join("settings.json"));
    tracing::info!("Vault reset and wiped from disk");
    Ok(())
}

// ── Auth commands ─────────────────────────────────────────────────────────────

/// Check if Windows Hello is available on this machine.
#[tauri::command]
pub async fn auth_check_hello_available(state: State<'_, AppState>) -> Result<bool, String> {
    Ok(state.hello.is_available().await)
}

// ── Entry commands ────────────────────────────────────────────────────────────

/// List entries (no secrets). Optional query string for fuzzy search.
#[tauri::command]
pub fn entries_list(
    query: Option<String>,
    state: State<AppState>,
) -> Result<Vec<EntryListItem>, String> {
    state
        .vault
        .entries_list(query.as_deref())
        .map_err(|e| e.to_string())
}

/// Get a single entry metadata (no secrets).
#[tauri::command]
pub fn entry_get(id: String, state: State<AppState>) -> Result<EntryListItem, String> {
    let uuid = id.parse::<Uuid>().map_err(|e| e.to_string())?;
    state.vault.entry_get_meta(&uuid).map_err(|e| e.to_string())
}

/// Save (create or update) an entry.
#[tauri::command]
pub fn entry_save(draft: EntryDraft, state: State<AppState>) -> Result<String, String> {
    let id = state.vault.entry_save(&draft).map_err(|e| e.to_string())?;
    Ok(id.to_string())
}

/// Move an entry to the Trash Bin (soft delete).
#[tauri::command]
pub fn entry_delete(id: String, state: State<AppState>) -> Result<(), String> {
    let uuid = id.parse::<Uuid>().map_err(|e| e.to_string())?;
    state.vault.entry_delete(&uuid).map_err(|e| e.to_string())
}

/// List all entries currently in the Trash Bin (no secrets).
#[tauri::command]
pub fn entries_list_trash(state: State<AppState>) -> Result<Vec<TrashEntryItem>, String> {
    state.vault.entries_list_trash().map_err(|e| e.to_string())
}

/// Restore an entry from the Trash Bin back to the vault.
#[tauri::command]
pub fn entry_restore(id: String, state: State<AppState>) -> Result<(), String> {
    let uuid = id.parse::<Uuid>().map_err(|e| e.to_string())?;
    state.vault.entry_restore(&uuid).map_err(|e| e.to_string())
}

/// Permanently delete a single entry from the Trash Bin.
#[tauri::command]
pub fn entry_delete_permanent(id: String, state: State<AppState>) -> Result<(), String> {
    let uuid = id.parse::<Uuid>().map_err(|e| e.to_string())?;
    state.vault.entry_delete_permanent(&uuid).map_err(|e| e.to_string())
}

/// Permanently delete all entries in the Trash Bin.
#[tauri::command]
pub fn entries_empty_trash(state: State<AppState>) -> Result<usize, String> {
    state.vault.entries_empty_trash().map_err(|e| e.to_string())
}

/// Run a real offline password health audit (no plaintext passwords leave Rust).
#[tauri::command]
pub fn vault_health_audit(state: State<AppState>) -> Result<HealthAuditReport, String> {
    run_health_audit(&state.vault).map_err(|e| e.to_string())
}

/// List password history metadata for an entry (most recent first, no secrets).
#[tauri::command]
pub fn entry_get_history(
    id: String,
    state: State<AppState>,
) -> Result<Vec<PasswordHistoryItem>, String> {
    let uuid = id.parse::<Uuid>().map_err(|e| e.to_string())?;
    state.vault.entry_get_history(&uuid).map_err(|e| e.to_string())
}

/// Reveal a single historical password on demand.
#[tauri::command]
pub fn entry_reveal_history(
    id: String,
    history_id: i64,
    state: State<AppState>,
) -> Result<String, String> {
    let uuid = id.parse::<Uuid>().map_err(|e| e.to_string())?;
    state
        .vault
        .entry_reveal_history_password(&uuid, history_id)
        .map_err(|e| e.to_string())
}

/// Restore a historical password as the entry's current password.
#[tauri::command]
pub fn entry_restore_history(
    id: String,
    history_id: i64,
    state: State<AppState>,
) -> Result<(), String> {
    let uuid = id.parse::<Uuid>().map_err(|e| e.to_string())?;
    state
        .vault
        .entry_restore_history_password(&uuid, history_id)
        .map_err(|e| e.to_string())
}

// ── Autofill exclusion commands ──────────────────────────────────────────────

#[tauri::command]
pub fn exclusions_list(state: State<AppState>) -> Result<Vec<ExclusionRule>, String> {
    state.vault.exclusions_list().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn exclusion_add(
    pattern: String,
    kind: String,
    state: State<AppState>,
) -> Result<ExclusionRule, String> {
    state
        .vault
        .exclusion_add(&pattern, &kind)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn exclusion_remove(id: i64, state: State<AppState>) -> Result<(), String> {
    state.vault.exclusion_remove(id).map_err(|e| e.to_string())
}

/// Preview a browser-exported CSV file without returning plaintext passwords.
#[tauri::command]
pub fn vault_preview_csv(
    csv_content: String,
    options: Option<ImportOptions>,
    state: State<AppState>,
) -> Result<CsvImportPreview, String> {
    let content = zeroize::Zeroizing::new(csv_content);
    let opts = options.unwrap_or_default();
    let existing = state.vault.entries_list(None).map_err(|e| e.to_string())?;
    preview_csv(&content, &existing, &opts).map_err(|e| e.to_string())
}

/// Import credentials from a browser-exported CSV file directly into the encrypted vault.
#[tauri::command]
pub fn vault_import_csv(
    csv_content: String,
    options: Option<ImportOptions>,
    state: State<AppState>,
) -> Result<ImportSummary, String> {
    let content = zeroize::Zeroizing::new(csv_content);
    let opts = options.unwrap_or_default();
    import_csv_into_store(&state.vault, &content, &opts).map_err(|e| e.to_string())
}

/// Permanently purge all login entries (or all entries if `logins_only` is false).
#[tauri::command]
pub fn vault_purge_entries(
    logins_only: bool,
    state: State<AppState>,
) -> Result<usize, String> {
    state.vault.entries_purge(logins_only).map_err(|e| e.to_string())
}

/// Export vault entries directly to a browser-compatible CSV file in Downloads.
/// Plaintext passwords are written directly by Rust and never returned to the frontend.
#[tauri::command]
pub fn vault_export_csv(
    options: Option<ExportOptions>,
    app: AppHandle,
    state: State<AppState>,
) -> Result<ExportSummary, String> {
    let opts = options.unwrap_or_default();
    let target_dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().document_dir())
        .or_else(|_| app.path().home_dir())
        .map_err(|e| format!("Could not locate Downloads folder: {e}"))?;

    export_csv_to_dir(&state.vault, &target_dir, opts.logins_only).map_err(|e| e.to_string())
}

// ── Generator command ─────────────────────────────────────────────────────────

#[derive(serde::Deserialize)]
pub struct GeneratorOptions {
    pub length: usize,
    pub uppercase: bool,
    pub lowercase: bool,
    pub digits: bool,
    pub symbols: bool,
    pub passphrase: bool,
    pub word_count: Option<usize>,
}

/// Generate a random password or passphrase.
#[tauri::command]
pub fn generator_generate(opts: GeneratorOptions) -> Result<String, String> {
    use crate::crypto::rng::random_bytes;

    if opts.passphrase {
        use crate::crypto::wordlist::PASSPHRASE_WORDS;
        let count = opts.word_count.unwrap_or(4).clamp(3, 8);
        let word_len = PASSPHRASE_WORDS.len() as u16;
        let limit = u16::MAX - (u16::MAX % word_len);
        let mut passphrase: Vec<&str> = Vec::with_capacity(count);
        while passphrase.len() < count {
            let random = random_bytes((count - passphrase.len()) * 4).map_err(|e| e.to_string())?;
            for pair in random.as_chunks::<2>().0 {
                let val = u16::from_le_bytes(*pair);
                if val < limit {
                    passphrase.push(PASSPHRASE_WORDS[(val % word_len) as usize]);
                    if passphrase.len() == count {
                        break;
                    }
                }
            }
        }
        return Ok(passphrase.join("-"));
    }

    let mut charset = String::new();
    if opts.uppercase { charset.push_str("ABCDEFGHIJKLMNOPQRSTUVWXYZ"); }
    if opts.lowercase { charset.push_str("abcdefghijklmnopqrstuvwxyz"); }
    if opts.digits    { charset.push_str("0123456789"); }
    if opts.symbols   { charset.push_str("!@#$%^&*()-_=+[]{}|;:,.<>?"); }

    if charset.is_empty() {
        return Err("At least one character set must be selected".to_string());
    }

    let length = opts.length.clamp(8, 128);
    let random = random_bytes(length * 2).map_err(|e| e.to_string())?;
    let chars: Vec<char> = charset.chars().collect();
    let password: String = random
        .iter()
        .filter_map(|&b| {
            let idx = b as usize;
            if idx < 256 - (256 % chars.len()) {
                Some(chars[idx % chars.len()])
            } else {
                None // rejection sampling to avoid modulo bias
            }
        })
        .take(length)
        .collect();

    Ok(password)
}

// ── KDF benchmark command ─────────────────────────────────────────────────────

/// Run the Argon2id KDF benchmark. Called from the onboarding UI to show
/// approximate unlock latency.
#[tauri::command]
pub fn crypto_benchmark_kdf() -> Result<KdfBenchmarkResult, String> {
    benchmark_kdf().map_err(|e| e.to_string())
}

// ── Settings commands ─────────────────────────────────────────────────────────

#[tauri::command]
pub fn settings_get(state: State<AppState>) -> AppSettings {
    state.settings.load()
}

#[tauri::command]
pub fn settings_set(
    settings: AppSettings,
    app: AppHandle,
    state: State<AppState>,
) -> Result<(), String> {
    let prev = state.settings.load();
    state.settings.save(&settings).map_err(|e| e.to_string())?;

    crate::settings::apply_capture_protection(&app, settings.capture_protection);

    {
        use tauri::Emitter;
        let _ = app.emit("huskbox://settings-changed", settings.theme.clone());
    }

    if settings.start_with_windows != prev.start_with_windows {
        if let Err(err) = crate::settings::apply_start_with_windows(settings.start_with_windows) {
            tracing::warn!(error = %err, "Failed to update Windows startup setting");
        }
    }

    Ok(())
}

#[tauri::command]
pub fn settings_get_custom_theme(state: State<AppState>) -> Option<String> {
    crate::settings::load_custom_theme(&state.data_dir)
}

#[tauri::command]
pub fn settings_set_custom_theme(
    theme_json: String,
    app: AppHandle,
    state: State<AppState>,
) -> Result<(), String> {
    use tauri::Emitter;
    crate::settings::save_custom_theme(&state.data_dir, &theme_json).map_err(|e| e.to_string())?;
    let _ = app.emit("huskbox://theme-changed", Some(theme_json));
    Ok(())
}

#[tauri::command]
pub fn settings_clear_custom_theme(app: AppHandle, state: State<AppState>) -> Result<(), String> {
    use tauri::Emitter;
    crate::settings::clear_custom_theme(&state.data_dir).map_err(|e| e.to_string())?;
    let _ = app.emit("huskbox://theme-changed", Option::<String>::None);
    Ok(())
}

#[tauri::command]
pub fn entry_get_full(id: String, state: State<AppState>) -> Result<crate::vault::model::Entry, String> {
    let uuid = id.parse::<Uuid>().map_err(|e| e.to_string())?;
    state.vault.entry_get_full(&uuid).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn entry_reveal(id: String, state: State<AppState>) -> Result<String, String> {
    let uuid = id.parse::<Uuid>().map_err(|e| e.to_string())?;
    state.vault.entry_reveal_password(&uuid).map_err(|e| e.to_string())
}
