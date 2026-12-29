# SECURITY MODEL

> This is a password manager. Design decisions here override convenience.

## 1. Threat model

**Protect against**
- Someone copying `vault.kunji` / `keys.json` (stolen laptop, backup leak, malware reading files).
- Casual access to an unlocked-but-unattended PC (auto-lock, auth before every fill).
- Shoulder surfing and clipboard sniffing.
- Accidental secret leakage via logs, crash dumps, telemetry (there is none).

**Cannot fully protect against** (be honest in docs/UI)
- Malware running as the same user while the vault is unlocked (it can scrape memory or UI). Mitigation: short unlock sessions, zeroize, fresh auth per fill.
- Keyloggers capturing the master password.
- Physical attacker with the PC unlocked and Windows Hello bypassed.

## 2. Cryptography

| Purpose | Choice |
|---|---|
| Master password KDF | **Argon2id**, target ~500 ms on user's machine (start: m=64 MiB, t=3, p=4; benchmark at creation and store params) |
| Vault key | 256-bit random (CSPRNG) — never derived directly from the password |
| AEAD | **XChaCha20-Poly1305** (or AES-256-GCM); random 192-bit nonces |
| DB encryption | Whole-file **XChaCha20-Poly1305** AEAD envelope (`HUSKBX01` header bound as AAD) over in-memory SQLite (`vault.db`), plus per-field AEAD for `password_enc`/`notes_enc` |
| Key wrapping | AEAD(wrapping_key, vault_key) stored in `keys.json` |
| Recovery | Random 256-bit recovery key, shown once as Base32 groups; wraps vault key |
| RNG | `getrandom` / OS CSPRNG |

Memory hygiene: `zeroize` + `secrecy`; avoid copying; lock pages where practical (`VirtualLock`) for the vault key; clear on lock.

## 3. Unlock methods

### 3.1 Master password (root of trust)
- Required at first launch after install, after reboot (configurable), after N failed quick-unlocks, and for sensitive actions (change password, export plaintext).
- Wraps the vault key via Argon2id-derived key.

### 3.2 PIN (quick unlock)
A 6-digit PIN has only 1M possibilities; offline brute force on a stolen file would be trivial **if the PIN alone wrapped the key**. Therefore:

- `pin_wrap_key = HKDF( Argon2id(PIN, salt) ‖ device_secret )` where `device_secret` is a random 256-bit value protected by **Windows DPAPI** (user-scoped; ideally also entropy bound to the app). An attacker with only the stolen files cannot derive it.
- Attempt limiting is enforced in-app (30 s, 2 min, 10 min delays; after 10 failures the PIN wrapper is destroyed and the master password is required). State is stored in a tamper-evident counter file; acknowledge that an attacker with same-user code execution can bypass the counter — DPAPI binding is the real protection against *offline* theft.
- PIN is only accepted when the app is running as the same Windows user on the same machine.

### 3.3 Face recognition → **Windows Hello**
- Do **not** build face recognition. Cameras can be spoofed, ML models are attackable, and storing face templates is a liability.
- Use Windows Hello: `UserConsentVerifier.RequestVerificationAsync` for gating, and preferably **`KeyCredentialManager`** (TPM-backed key): create a key credential, have Hello sign a fixed challenge, and derive `hello_wrap_key = HKDF(signature)` to wrap the vault key. The key never leaves the TPM and requires biometric/PIN consent each use.
- If Hello isn't available or isn't enrolled in Windows, hide the option and explain how to enable it.
- If Hello credentials are reset in Windows, the wrapper becomes invalid → fall back to master password and offer re-enrollment.

## 4. Autofill-specific security

- Fresh auth (PIN/Hello) before every fill by default; optional grace window (1/5/15 min) in settings, off by default.
- **Origin binding:** only offer an entry when the detected domain matches the saved URL host (registrable-domain match; for exact mode require full host). For apps, match by executable name + (optional) publisher/signature.
- Beware lookalikes: punycode/IDN domains are displayed in punycode and trigger a warning; never auto-match across different registrable domains.
- Don't fill into fields that are hidden/off-screen/zero-size (clickjacking-style traps) when detectable via UIA bounds.
- Prefer UIA `ValuePattern.SetValue`; fallback to `SendInput` typing; last-resort clipboard paste with auto-clear in 15 s and `ExcludeClipboardContentFromMonitorProcessing` / `CanIncludeInClipboardHistory = false` formats.
- Never fill while a secure desktop / UAC prompt is active (it can't anyway).

## 5. Application hardening

- Tauri CSP: `default-src 'self'; connect-src 'none'`. No remote content. Disable devtools in release.
- Disable window capture of the main window when revealing secrets (`SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)`) — option in settings, on by default.
- Auto-lock on idle, Windows lock (`WTS_SESSION_LOCK`), sleep/hibernate, and optionally on minimize to tray.
- Single-instance enforcement; named-pipe/IPC only local.
- Release build: code-signed, `cargo audit`/`cargo deny` in the checklist, pinned dependencies, reproducible build notes.
- Backups (`.kunjibak`) are encrypted with a key derived from the master password (separate salt) and carry a version header + MAC.

## 6. Data lifecycle

- Delete = overwrite record and VACUUM (note: SSD wear leveling means secure erase can't be guaranteed — encryption is the real protection).
- Password history capped at 5.
- Export plaintext requires master password re-entry + explicit warning, and the file is created with a restrictive ACL.

## 7. Security checklist before any release

- [ ] Crypto tests with known vectors pass
- [ ] Wrong password/PIN paths take similar time
- [ ] No secrets in logs (grep test in CI-like script)
- [ ] CSP verified; no outbound connections (test with firewall / Wireshark)
- [ ] Crash dumps don't contain the vault key (disable WER dumps for the process or scrub)
- [ ] Fuzz import parsers (CSV)
- [ ] Third-party dependency audit
- [ ] Manual review of every command that returns secrets
