# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in **HuskBox**, please **do not** open a public GitHub issue.

Instead, please report it privately using one of the following methods:
- **GitHub Private Vulnerability Reporting:** Open a private security advisory under the repository's **Security → Advisories** tab.

Please include:
- A clear description of the issue and its potential impact.
- Steps to reproduce or a proof-of-concept (without any real personal credentials).
- Your HuskBox version and Windows version.

## Security Architecture Summary

- **100% offline:** Strict Tauri CSP (`connect-src 'none'`); no telemetry, analytics, or cloud sync.
- **Whole-vault encryption at rest:** `vault.db` is stored on disk as an **XChaCha20-Poly1305** AEAD-encrypted binary envelope (`HUSKBX01` header bound as AAD + 192-bit random nonce + ciphertext + 128-bit Poly1305 tag). While unlocked, SQLite runs strictly in memory with zero plaintext WAL/SHM sidecar files written to disk.
- **Defense-in-depth:** `password_enc` and `notes_enc` columns are additionally encrypted with per-field XChaCha20-Poly1305 AEAD keys.
- **Key derivation & wrapping:** Random 256-bit vault key wrapped via **Argon2id** (master password), Base32 recovery key, and **Windows DPAPI**-bound device secret (quick-unlock PIN).
- **Memory hygiene:** Sensitive keys and plaintext buffers are cleared with `zeroize` on lock and after persistence.
- **Legacy migration:** Existing unencrypted SQLite `vault.db` files are automatically migrated to the encrypted `HUSKBX01` envelope on first unlock.

## Known Limitations

HuskBox cannot fully protect against:
- Malware running with the same Windows user privileges while the vault is unlocked.
- OS-level keyloggers capturing the master password as it is typed.
- Unpatched vulnerabilities in Windows or WebView2.

For the full threat model, see [docs/SECURITY.md](docs/SECURITY.md).
