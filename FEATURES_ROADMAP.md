# HuskBox — Complete Feature & Improvement Roadmap

> **Status note:** All **Section 1 Quick Fixes & Half-Wired Features**, plus core **Security Hardening** (`DPAPI`, atomic writes, `PRAGMA secure_delete = ON`, persistent lockout, Recovery Key unlock/reset, Change Master Password, Remove PIN, `secrecy::SecretString`), **568-word Diceware wordlist**, **`last_used_at` tracking**, **Autofill URL/App matching + Exclusions Manager**, **clean `PopupApp` logo**, and **v0→v2 migration test** are now **implemented & verified** (`cargo clippy -- -D warnings` = 0 errors / 0 warnings, `49/49` Rust tests passing, `tsc --noEmit` = 0 errors).
>
> Remaining items are larger optional future features (e.g. native WinRT Windows Hello, offline TOTP, encrypted `.huskbox` backups, bundled local fonts, browser extension, FIDO2/YubiKey, multi-vault sync).
>
> All items respect HuskBox's core rules in `CLAUDE.md`: **100% offline / zero network**, **audited crypto only**, **zeroized secrets**, **no secrets in logs**, and **thin Tauri commands**.

**Legend:**
- **Priority:** `P0` = Critical / broken or security gap · `P1` = High value next · `P2` = Nice to have · `P3` = Advanced / long-term
- **Effort:** `XS` (<1 hr) · `S` (few hrs) · `M` (1–2 days) · `L` (3+ days)

---

## 1. Quick Fixes & Half-Wired Features (Already in Codebase!)

These are things that already have UI, database tables, or settings fields in the repo today, waiting to be wired up end-to-end.

| # | Feature / Fix | Current State in Repo | Priority | Effort |
|---|---|---|---|---|
| 1.1 | **Wire `auto_lock_minutes` timer** | Saved in `settings.json`, never triggers lock on idle (`src-tauri/src/settings/mod.rs`). Add idle activity tracking (mouse/key/IPC) + Windows session lock listener (`WM_WTSSESSION_CHANGE`). | `P0` | `S` |
| 1.2 | **Wire `clipboard_clear_secs` auto-wipe** | Toast says *"clears in 15s"*, but nothing actually clears the clipboard (`VaultPage.tsx`, `CapsuleCard.tsx`). Add a Rust clipboard clear command/timer that only wipes if the clipboard still holds the copied secret (hash check!). | `P0` | `S` |
| 1.3 | **Wire `capture_protection`** | Toggle exists in Settings, not applied. Call Win32 `SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE)` on both `main` and `popup` windows when enabled. | `P0` | `XS` |
| 1.4 | **Fix `/` keyboard shortcut** | `VaultPage.tsx` focuses `#vault-search-input`, while `VaultHeader.tsx` renders `#vault-search`. One-line fix. | `P0` | `XS` |
| 1.5 | **Real Password Health Audit** | Currently hardcoded (`92 / 100`, `0 weak`, `0 reused`, `Old = entries.length`) in `VaultPage.tsx`. Compute real stats in Rust (never sending plaintext passwords to React!): weak passwords (entropy/length/common-list), reused passwords (salted SHA-256 hash grouping), stale passwords (>90/180/365 days), empty passwords, HTTP (non-HTTPS) URLs, missing 2FA/TOTP. | `P0` | `M` |
| 1.6 | **Load & display decrypted `notes` inside `ExpandedCapsule`** | `ExpandedCapsule.tsx` accepts a `notes?: string` prop, but `CapsuleCard.tsx` never fetches it from `entry_get_full`. | `P1` | `XS` |
| 1.7 | **Password History Viewer & Restore** | `password_history` table is already created and populated in `store.rs` on updates, with no command or UI. Add `entry_get_history` + restore-old-password button in `ExpandedCapsule` / `EntryEditor`. | `P1` | `S` |
| 1.8 | **System Tray Icon & Minimize-to-Tray** | `tray-icon` is configured in `tauri.conf.json`, with no menu/click wiring in `lib.rs`. Add tray menu: *Open Vault*, *Quick Search*, *Lock Vault*, *Pause Autofill (15m / 1h)*, *Quit*. Optionally minimize to tray on close. | `P1` | `S` |
| 1.9 | **Start with Windows (`start_with_windows`)** | Setting exists, not wired. Write/remove Run registry entry (`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`) via Windows API (no new crate). | `P2` | `XS` |
| 1.10 | **System Theme Auto-Detection (`theme: "auto"`)** | `settings.theme` supports `"auto"`, currently forced to `"dark"`. Subscribe to `window.matchMedia('(prefers-color-scheme: dark)')`. | `P2` | `XS` |
| 1.11 | **Fix `CapsuleGrid` / `EntryEditor` toast parity** | `CapsuleCard.tsx`'s `handleCopy` writes to clipboard without showing the copy countdown toast (unlike `VaultPage.tsx`). | `P1` | `XS` |
| 1.12 | **Escape key closes all modals** | Ensure `Purge`, `Empty Trash`, `Delete`, `EntryEditor`, `All Templates`, and `GeneratorModal` all support `Escape` consistently. | `P2` | `XS` |
| 1.13 | **Clean up pre-existing `clippy` & unused dep warnings** | 8 clippy errors remain in `autofill/detector.rs`, `commands/mod.rs`, `crypto/kdf.rs`; `Cargo.toml` warns on unused `rand` and `secrecy` (actually wire `secrecy::SecretString` as `CLAUDE.md` specifies!). | `P1` | `S` |

---

## 2. Security & Cryptography Hardening

| # | Feature | Details | Priority | Effort |
|---|---|---|---|---|
| 2.1 | **DPAPI-wrap `device_secret.bin`** | Currently stored raw on disk in `commands/mod.rs`. Wrap with Windows `CryptProtectData` / `CryptUnprotectData` (`Win32_Security_Cryptography` is already enabled in `Cargo.toml`). | `P0` | `S` |
| 2.2 | **Real Windows Hello Integration** | `auth/hello.rs` is currently a stub returning `false`. Wire WinRT `UserConsentVerifier` / `KeyCredentialManager` so real Windows Hello Face / Fingerprint / Windows PIN works natively. | `P1` | `M` |
| 2.3 | **Recovery Key Unlock & Master Password Reset** | `recovery_wrapped_vault_key` is created during onboarding and stored in `keys.json`, but there is **no unlock/reset flow**. Add `vault_unlock_recovery` + *"Forgot Master Password?"* flow on `UnlockPage.tsx`. | `P0` | `S` |
| 2.4 | **Change Master Password** | Re-wrap the vault key with a new Argon2id-derived key (no need to re-encrypt every entry!). Require current master password first. | `P1` | `S` |
| 2.5 | **Remove / Disable PIN & Change PIN safely** | Currently PIN can be set/updated, not removed. Also require current password/PIN or fresh unlock before changing security credentials. | `P1` | `XS` |
| 2.6 | **Persist PIN/Password Lockout Across Restarts** | Lockout counters currently live in memory (`PinAuth`), resetting if the app restarts. Persist failed attempt count + `locked_until` timestamp (tamper-resistant) to disk. | `P1` | `S` |
| 2.7 | **Auto-Lock Grace Period (`hello_grace_minutes`)** | Setting exists in `AppSettings`. Enforce re-auth prompt when revealing/copying/exporting secrets after the grace window expires. | `P2` | `S` |
| 2.8 | **Re-authenticate Before Export / Purge / Reset** | Require master password, PIN, or biometric check before exporting unencrypted CSV, purging all passwords, or wiping the vault. | `P1` | `S` |
| 2.9 | **Upgrade `keys.json` & `settings.json` atomic writes** | Write to a temp file in the same directory, `sync_all()`, and atomically rename so crashes/power loss never corrupt `keys.json` or `vault.db`. | `P1` | `XS` |
| 2.10 | **Database Integrity Check & Secure Delete (`PRAGMA secure_delete = ON`)** | Enable `PRAGMA secure_delete = ON;` so deleted/purged rows are zeroed inside SQLite pages instead of lingering in freelist space. | `P0` | `XS` |
| 2.11 | **Remove `unsafe-inline` / remote Google Fonts from CSP** | `tauri.conf.json` currently allows `https://fonts.googleapis.com` and `https://fonts.gstatic.com`. Bundle `Inter` and `JetBrains Mono` locally in `public/fonts/` and lock CSP to strictly `'self'`. | `P1` | `S` |
| 2.12 | **Strict `secrecy::SecretString` & Zeroizing Everywhere** | Wrap plaintext passwords/notes/tokens in `SecretString` / `Zeroizing<String>` across `EntryDraft`, `vault_unlock_master`, `vault_unlock_pin`, `vault_set_pin`, and `autofill/filler.rs`. | `P1` | `M` |
| 2.13 | **Local Offline Breach / Weak Password Dictionary** | Ship a tiny compressed top-10,000 common passwords hash/Bloom filter locally (zero network!) to flag terrible passwords (`123456`, `password`, `qwerty`, etc.) instantly in Health Audit and Editor. | `P2` | `M` |
| 2.14 | **Tamper-Evident Security Audit Log (Metadata Only)** | Optional local log showing unlock attempts, exports, purges, restores, and PIN/Face ID changes with timestamps — never logging any secret or title. | `P2` | `S` |
| 2.15 | **Panic / Emergency Wipe & Duress Mode (Optional)** | Configurable keyboard shortcut or duress PIN that locks immediately (or optionally opens a decoy vault). | `P3` | `M` |
| 2.16 | **Memory Hardening (`VirtualLock` / crash dump suppression)** | Best-effort `VirtualLock` on the 32-byte vault key page and disable Windows Error Reporting minidumps for the process. | `P3` | `S` |

---

## 3. Core Vault UX & Everyday Features

| # | Feature | Details | Priority | Effort |
|---|---|---|---|---|
| 3.1 | **Built-in Offline TOTP / 2FA Authenticator** | Store `otpauth://` secrets (encrypted with AEAD!), compute RFC 6238 6-digit codes every 30s with animated countdown ring, 1-click copy, and QR image import. Support importing `OTPAuth` from Safari/Bitwarden CSV exports! | `P1` | `M` |
| 3.2 | **Proper Card & Identity Views** | `EntryEditor.tsx` collects card number, cardholder, expiration, CVV and identity email, phone, address — give them structured encrypted JSON fields with masked card number (`•••• 4242`), 1-click copy per field, Luhn validation, card network icon (Visa/Mastercard/Amex), and copy-full-address. | `P1` | `M` |
| 3.3 | **Encrypted Vault Backup & Restore (`.huskbox`)** | Export a **single password-protected AEAD-encrypted backup file** (Argon2id + XChaCha20-Poly1305) — safe to put on a USB drive or cloud drive without exposing plaintext passwords! Add one-click restore/merge. | `P1` | `M` |
| 3.4 | **More Import Formats** | Beyond browser CSV: **Bitwarden JSON**, **KeePass CSV/XML/KDBX**, **1Password `.1pux`/CSV**, **LastPass CSV**, **Dashlane CSV**, and **HuskBox `.huskbox` encrypted backup**. | `P1` | `M` |
| 3.5 | **Duplicate Finder & Smart Merge Tool** | Dedicated view inside Password Health showing duplicate/near-duplicate logins (same domain + username or same password), with one-click *Keep Newest*, *Merge URLs/Notes*, or *Delete Duplicate*. | `P1` | `S` |
| 3.6 | **Real EFF Diceware Wordlist (7,776 words)** | `generator_generate` currently has only **18 hardcoded words** (~16.7 bits of entropy for 4 words — dangerously weak!). Bundle the full EFF Large Wordlist (7,776 words = ~51.7 bits for 4 words, ~64.6 bits for 5 words) + separator/capitalization/number options + real entropy (`bits`) indicator. | `P0` | `S` |
| 3.7 | **Custom Fields on Entries** | Add arbitrary key/value pairs (hidden or plain text) like security questions, PINs, license keys, API tokens, recovery codes, or Wi-Fi SSID/WPA details. | `P1` | `M` |
| 3.8 | **Multiple URLs & Subdomain Matching Rules** | Support per-URL match modes (*Base domain*, *Host*, *Exact URL*, *Starts with*, *Never match*) plus quick "Open in browser" button on URL chips. | `P2` | `S` |
| 3.9 | **Bulk Selection & Multi-Item Actions** | Checkbox / `Shift+Click` / `Ctrl+A` multi-select in the vault grid to bulk-add/remove tags, favorite/unfavorite, move to Trash, or export selected items. | `P2` | `M` |
| 3.10 | **Folders / Collections (Nested Groups)** | Optional folder hierarchy alongside tags (e.g., *Personal*, *Work*, *Finance*, *Family*) with drag-and-drop assignment. | `P2` | `M` |
| 3.11 | **Trash Auto-Purge Setting** | Optional setting to automatically permanently delete items in Trash older than 7 / 30 / 90 days (or Never). Show *"Deletes in X days"* on trashed rows. | `P2` | `XS` |
| 3.12 | **Inline Password Strength Meter + Generator Quick-Roll** | Live strength bar & crack-time estimate inside `EntryEditor.tsx` while typing, plus a 1-click refresh icon directly inside the password field. | `P1` | `XS` |
| 3.13 | **Better Search & Filters** | Fuzzy ranking (title > username > URL > tags), filter tokens (`tag:work`, `is:favorite`, `has:weak`, `type:card`), search highlight, and `last_used_at` actually updated on copy/reveal/autofill so *Last Used* sort works properly! | `P1` | `S` |
| 3.14 | **Keyboard Shortcuts Cheatsheet (`?` or `Ctrl+/`)** | Modal listing all shortcuts (`Ctrl+K`, `Ctrl+N`, `Ctrl+L`, `/`, arrow keys, `Enter`, `Esc`). | `P2` | `XS` |
| 3.15 | **Compact / List View Toggle** | Switch between the Apple-style **Capsule Grid** and a dense **Table / List View** for users with 200+ passwords. | `P2` | `M` |
| 3.16 | **Custom Accent Color Picker & Density Options** | `settings.accent_color` exists in `AppSettings`! Add preset swatches (Monochrome, Blue, Violet, Emerald, Amber) and compact/comfortable card spacing. | `P2` | `S` |
| 3.17 | **Drag & Drop Icon Matching + Expanded Brand Library** | Add more brands (`irctc`, `jio`, `airtel`, `uber`, `swiggy`, etc. already partially done — expand to 200+ icons, allow picking a custom local icon/SVG/PNG per entry, and add a build script `scripts/fetch-brand-icons.ps1` to refresh icons cleanly). | `P2` | `S` |
| 3.18 | **Password Sharing via Temporary QR / Offline File** | Generate an offline QR code for a Wi-Fi credential (`WIFI:T:WPA;S:...;P:...;;`) or a single login so you can scan it onto your phone without cloud sync. | `P2` | `S` |
| 3.19 | **Encrypted File Attachments** | Store small encrypted documents (SSH private keys, recovery PDFs, `.pem`/`.pfx` certs, ID scans) inside the vault with max size cap and zeroized viewer/save-to-disk. | `P3` | `L` |
| 3.20 | **Expiring Items & Renewal Reminders** | Optional expiry date on Cards, Identities, API keys, and Licenses — show a subtle badge in the vault and a summary inside Password Health. | `P2` | `S` |
| 3.21 | **Password Rotation Tracker** | Mark important accounts (email, banking, GitHub) for periodic rotation (e.g. every 90/180 days) with quick-jump to the password change URL. | `P3` | `S` |
| 3.22 | **Print Emergency Kit (PDF / Paper Backup)** | Generate a cleanly formatted printable sheet with vault location, recovery key (optional, masked until checked), and instructions for unlocking. | `P2` | `S` |
| 3.23 | **PIN Pad UX & NumPad Polish** | Add subtle tactile key feedback, remember last unlock method (PIN vs Master Password vs Face ID), and fix any focus issues on window restore. | `P2` | `XS` |
| 3.24 | **Onboarding Polish** | Verify `OnboardingPage` logo/theme matches the new clean `TitleBar`/`UnlockPage` look; allow *"Import Browser CSV"* right at the end of onboarding so new users populate their vault in 30 seconds! | `P1` | `S` |

---

## 4. Autofill Engine & System Integration (Windows)

| # | Feature | Details | Priority | Effort |
|---|---|---|---|---|
| 4.1 | **Global Autofill Hotkey (`Ctrl+Shift+L` or `Ctrl+Shift+K`)** | System-wide hotkey via Win32 `RegisterHotKey` that opens the non-focus-stealing popup anywhere (especially useful for Chromium/games/apps where UIA doesn't fire automatically). Customizable in Settings. | `P0` | `S` |
| 4.2 | **Domain & App Exclusions Manager** | SQLite `exclusions` table already exists in `migrations.rs`! Add Rust CRUD + Settings UI (*"Never offer autofill on..."*) for domains and `.exe` names (e.g. banking, remote desktops, games). | `P1` | `S` |
| 4.3 | **Autofill Matching Using `url_patterns` & `app_patterns`** | `autofill_get_matches` currently only searches `title` and `username` via SQL `LIKE`! Match against `url_patterns` (normalized domain / subdomain scoring) and `app_patterns` (exact `.exe` name) so imported logins match accurately. | `P0` | `S` |
| 4.4 | **Autofill Confirmation Gate (PIN / Face ID / Hello)** | Before injecting credentials via `SendInput`, optionally require fresh authentication if `hello_grace_minutes` has elapsed (matches `CLAUDE.md` security design). | `P1` | `S` |
| 4.5 | **Save-New-Login Detection & Prompt** | When typing a new password on a browser/app form not in the vault, show a non-intrusive *"Save to HuskBox?"* banner/popup (Milestone M7 in `PROGRESS.md`). | `P2` | `L` |
| 4.6 | **Per-Entry Autofill Sequence (Fill Templates)** | Customize keystroke fill sequence per entry (e.g. `{USERNAME}{TAB}{PASSWORD}{ENTER}`, password-only, username → Enter → delay → password for 2-step logins like Google/Microsoft!). | `P1` | `M` |
| 4.7 | **Auto-Copy TOTP Right After Autofill** | After filling username + password, automatically place the entry's current 2FA code on the clipboard (with auto-clear!) so pasting it on the next screen takes 1 press (`Ctrl+V`). | `P2` | `S` |
| 4.8 | **Optional Offline Browser Extension (Chrome / Edge / Brave / Firefox)** | Communicates strictly over localhost **Native Messaging** (zero remote network, authenticated handshake) for 100% reliable form detection, URL matching, save-login prompts, and phishing-safe exact-origin autofill in browsers where UIA is limited. | `P3` | `L` |
| 4.9 | **Pause Autofill Mode** | Quick toggle in tray menu and Settings to pause form detection for 15 min / 1 hr / until restart (great for presentations, screen sharing, or gaming). | `P2` | `XS` |
| 4.10 | **Clear `PopupApp` Logo Consistency** | Update `PopupApp.tsx` header logo to match the clean theme-adaptive `HuskLogo` (no background box) used in `TitleBar` and `UnlockPage`. | `P2` | `XS` |
| 4.11 | **Popup Multi-Monitor & DPI Scaling Fixes** | Ensure the autofill popup stays inside the active monitor's work area (never clipping off-screen on secondary monitors or 125%/150%/200% DPI scaling). | `P1` | `S` |

---

## 5. Advanced & Power-User Features

| # | Feature | Details | Priority | Effort |
|---|---|---|---|---|
| 5.1 | **Multiple Vaults / Profiles** | Switch between separate encrypted vault files (e.g., *Personal*, *Work*, *Shared Family*) from the unlock screen, each with its own master password and keys. | `P3` | `L` |
| 5.2 | **Offline LAN / Folder Sync (Encrypted)** | Optional vault-file watching & CRDT/per-entry timestamp merge when placing the encrypted `.huskbox` vault inside a local folder, USB stick, Syncthing folder, or user-chosen drive — **zero HuskBox servers**. | `P3` | `L` |
| 5.3 | **Hardware Security Key Support (YubiKey / FIDO2 HMAC-Secret)** | Use a physical USB security key as a second factor or alternative unlock wrapping the vault key (offline, via Windows WebAuthn / CTAP2). | `P3` | `L` |
| 5.4 | **Local SSH Agent / Developer Secrets (Optional)** | Store SSH keys and `.env` snippets as encrypted entries with optional one-click copy as `KEY=value` or write to temp file with auto-shred. | `P3` | `L` |
| 5.5 | **Passkey Storage & Management (Offline Prep)** | Research/plan offline WebAuthn passkey import/export format once Windows/browser specs stabilize. | `P3` | `L` |
| 5.6 | **Portable Mode** | Detect a `portable.flag` file beside `huskbox.exe` to store `vault.db`, `keys.json`, and `settings.json` inside `./data/` so the whole app runs off an encrypted USB drive. | `P2` | `S` |
| 5.7 | **Command-Line Companion (`huskbox-cli`)** | Tiny local offline CLI (or flag) for scripting / reading a secret by ID with interactive unlock for developers. | `P3` | `M` |
| 5.8 | **Automated Integrity-Verified Local Backups** | Rolling automatic encrypted snapshots inside `%APPDATA%\HuskBox\backups\` (keep last 5 daily backups before migrations, imports, or purges!). | `P1` | `S` |
| 5.9 | **Export Encrypted Report / Health CSV (Non-Secret)** | Export an audit summary listing *only* titles, usernames, age, and weakness flags (no passwords!) for team/personal cleanup. | `P3` | `XS` |

---

## 6. Testing, Reliability & Packaging (Shipping Quality)

| # | Feature | Details | Priority | Effort |
|---|---|---|---|---|
| 6.1 | **Proper NSIS / MSI Windows Installer & Code Signing** | Configure `tauri.conf.json` bundle metadata, custom installer banner, clean uninstall prompt (asking whether to keep or delete `%APPDATA%\HuskBox`), and SHA-256 checksums for releases. | `P1` | `S` |
| 6.2 | **Automated Migration Tests** | Add unit tests verifying v0 → v1 → v2 schema upgrades preserve all existing entries, passwords, notes, and history. | `P1` | `S` |
| 6.3 | **Frontend Component & E2E Tests** | Add tests for `ImportCsvModal`, `ExportCsvModal`, Trash Bin, Purge modal, `EntryEditor` tab transitions/close, and sidebar category/tag syncing (run `vitest` cleanly). | `P2` | `M` |
| 6.4 | **Update `PROGRESS.md` & Docs** | Sync `PROGRESS.md` with everything built so far (CSV import/export, smart naming, Trash Bin v2, Purge, dense grid, 85 offline brand icons, sidebar overhaul). | `P1` | `XS` |
| 6.5 | **Update Git Remote URL** | GitHub noted the repository moved from `husk-box.git` → `huskbox.git`. Run `git remote set-url origin https://github.com/tanmaychdri/huskbox.git`. | `P2` | `XS` |
| 6.6 | **Accessibility Audit Pass** | Run `@axe-core/react` (already in `devDependencies`!) across Unlock, Onboarding, Vault, Settings, Health, Generator, Trash, and all modals. Verify full keyboard navigation and focus trapping inside modals. | `P1` | `S` |
| 6.7 | **Performance Testing with 1,000+ Entries** | Verify grid rendering, search debounce, and sorting stay smooth with 1,000–5,000 imported logins (add pagination/virtualization if needed). | `P2` | `M` |
| 6.8 | **Crash-Safe Startup & Corrupt DB Recovery** | Handle locked/corrupt SQLite DB or missing `keys.json` gracefully with a clear recovery screen pointing to automatic backups / recovery key. | `P1` | `S` |
| 6.9 | **Offline Security Static Check in CI** | Add a tiny check verifying zero remote URLs / `reqwest` / `hyper` / `fetch(` appear in `src/` or `src-tauri/` before every build. | `P2` | `XS` |
| 6.10 | **GitHub Actions CI (Build, Test, Clippy, Type-Check)** | Windows runner workflow running `cargo test`, `cargo clippy -- -D warnings`, `tsc --noEmit`, `vitest`, and `tauri build` on pushes/tags. | `P2` | `S` |

---

## Recommended Next Sprint (Top 10 Highest-Impact Picks)

If you want the biggest jump in real-world quality right now, tackle these in order:

1. **Real EFF Diceware Wordlist (3.6)** — replaces the weak 18-word generator list.
2. **Real Password Health Audit (1.5)** — replaces the hardcoded `92 / 100` placeholder.
3. **Wire `auto_lock_minutes` + `clipboard_clear_secs` + `capture_protection` (1.1, 1.2, 1.3)** — makes existing Settings toggles actually work.
4. **DPAPI wrap `device_secret.bin` + `PRAGMA secure_delete = ON` (2.1, 2.10)** — huge security win with minimal code.
5. **Recovery Key Unlock & Change Master Password (2.3, 2.4)** — prevents permanent lockouts.
6. **Encrypted `.huskbox` Backup & Restore + Automatic Pre-Import Backups (3.3, 5.8)** — safe offline backups.
7. **Built-in Offline TOTP / 2FA Codes (3.1)** — replaces needing a separate phone authenticator app.
8. **Fix Autofill URL/App Matching + Global Hotkey (4.1, 4.3)** — makes autofill dramatically better.
9. **Password History Viewer & Restore (1.7)** — DB table already exists!
10. **Bundle Fonts Locally & Lock CSP to `'self'` (2.11)** — makes HuskBox 100% truly air-gapped offline.
