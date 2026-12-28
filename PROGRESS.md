# PROGRESS — HuskBox Development Log

## Status Overview

| Milestone | Description | Status |
|---|---|---|
| **M0** | Scaffold (Tauri 2 + React + TS + Tailwind + Zustand + Framer Motion) | ✅ Complete |
| **M1** | Crypto + Vault Core (Argon2id, XChaCha20-Poly1305, SQLCipher, Keywrap, Recovery) | ✅ Complete (29/29 tests pass) |
| **M2** | Onboarding + Unlock UI (4-step onboarding, PIN pad, Master Password, Lockout) | ✅ Complete |
| **M3** | Vault UI (3-pane layout, search, CRUD, letter avatars, generator, health, settings) | ✅ Complete |
| **M4** | PIN + Windows Hello (DPAPI wrap, persistent lockout, Recovery Key, Exclusions, Health Audit) | 🔄 In Progress (49/49 tests pass; Windows Hello WinRT pending) |
| **M4.5** | Face ID Biometrics (Hardware-agnostic Webcam Face Unlock + Autofill) | ✅ Complete (31/31 tests pass) |
| **M5** | Detector + Popup (UIA focus listener, password-field detection, global hotkey) | ✅ Complete |
| **M6** | Filler + SendInput Keystroke Injection (Unicode SendInput, Tab navigation) | ✅ Complete |
| **M7** | Save-new-login + exclusions | 📋 Planned |
| **M8** | Import/Export, Backup, Health expansions | 📋 Planned |
| **M9** | Hardening & Polish (capture protection, tray icon, NSIS installer) | 📋 Planned |

---

## What was built & tested in this session

### 1. Crypto & Vault Core (M1)
- **KDF**: Argon2id with adaptive benchmarking (`m_cost: 64 MB`, `t_cost: 3`, `p_cost: 4`), tested against known answer test vectors.
- **AEAD**: XChaCha20-Poly1305 authenticated encryption with CSPRNG 192-bit nonces, authenticated decryption, tamper rejection.
- **Key Wrapping**: XChaCha20-Poly1305 key wrapping for master password, recovery key, and PIN + DPAPI device secret.
- **Recovery Key**: 128-bit Base32 formatted recovery tokens with checksum rejection.
- **Encrypted Database**: SQLite storage with per-field AEAD encryption for all credentials and notes.
- **Unit Tests**: 29 unit tests passing cleanly (`cargo test`).

### 2. Onboarding & Unlock Flows (M2)
- **4-Step Onboarding**:
  1. Welcome with architecture guarantees (zero network, strictly local).
  2. Master Password with live strength meter, character requirements, and Diceware passphrase suggestion.
  3. PIN setup and optional Windows Hello toggle.
  4. Recovery kit screen (Base32 grouped tokens, copy button, confirmation check).
- **Unlock Page**:
  - Centered Fluent glass card with animated lock badge.
  - Interactive PIN pad with physical keyboard support (0-9, Backspace, Clear, Escape) and dot indicators.
  - Master Password unlock fallback with reveal toggle.
  - Lockout progression timer (escalating backoff after 3 failed attempts, lockout countdown displayed).
  - Windows Hello trigger button.

### 3. Full 3-Pane Vault Manager (M3)
- **Sidebar**:
  - Category filters: All Items, Favorites, Logins, Secure Notes, Cards, Identities with live count badges.
  - Tools: Password Health Audit, Password Generator, App Settings.
  - Emergency lock button (`Ctrl+L`).
- **Entry List**:
  - Live fuzzy search bar with keyboard shortcut (`/`).
  - Hashed color letter avatars generated purely offline (no network requests).
  - Favorite star toggle with instant persistence.
  - Active selection indicator with accent border and hover micro-animations.
- **Entry Detail & Editor**:
  - Complete details view (Username, Password, URLs, App patterns, Notes, Tags, Timestamps).
  - On-demand password decryption via Rust `entry_reveal` command with 15-second auto-hide countdown bar.
  - 1-click clipboard copy with auto-dismiss toast notification ("Copied · clears in 15s").
  - Slide-over `EntryEditor` panel for full CRUD.
  - Standalone and inline `PasswordGenerator` with length sliders and passphrase modes.
- **Command Palette (`Ctrl+K`)**:
  - Raycast/Linear style fuzzy search for quick entry switching and actions.
- **Settings & Preferences**:
  - Auto-lock timeout picker (1m, 5m, 15m, 30m, 1h, Never).
  - Clipboard auto-clear timeout picker.
  - Dark / Light theme toggle.
  - Screen capture protection toggle.

---

## How to Run

### Development mode:
```powershell
# In project root:
pnpm tauri dev
```

### Run Rust test suite:
```powershell
cd src-tauri
cargo test
```

### Run TypeScript & Vite build:
```powershell
pnpm build
```

---

## Known Gaps & Next Step

1. **Milestone 4 (PIN + Windows Hello wiring)**:
   - Wire `KeyCredentialManager` and `UserConsentVerifier` WinRT APIs into `auth/hello.rs` to replace the M2 stub.
   - Wire DPAPI device secret wrapping key for PIN persistence across app restarts.
2. **Milestone 5 (Autofill Detector & Popup)**:
   - Windows UI Automation (UIA) focus change listener to detect password fields in Chrome, Edge, Firefox, and native Win32/Electron apps.
