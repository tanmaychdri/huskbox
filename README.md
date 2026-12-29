<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/favicon.svg" />
    <source media="(prefers-color-scheme: light)" srcset="public/logo-dark.svg" />
    <img src="public/logo-dark.svg" width="96" height="96" alt="HuskBox Logo" />
  </picture>
</p>

<h1 align="center">HuskBox</h1>

<p align="center">
  <strong>A fast, 100% offline password manager for Windows.</strong><br />
  No cloud. No accounts. No telemetry. Encrypted locally with XChaCha20-Poly1305 and Argon2id.
</p>

<p align="center">
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0078D4?style=flat-square" />
  <img alt="Version" src="https://img.shields.io/badge/version-1.0.0-111111?style=flat-square" />
  <img alt="Built with Tauri" src="https://img.shields.io/badge/Tauri-2.x-24C8DB?style=flat-square" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-22C55E?style=flat-square" />
  <img alt="Tests" src="https://img.shields.io/badge/rust%20tests-53%20passing-16A34A?style=flat-square" />
</p>

<p align="center">
  <img src="assets/Screenshot.png" alt="HuskBox main vault view with capsule grid, real brand icons, sidebar navigation, and live vault status" width="900" />
</p>

---

## Overview

**HuskBox** is a desktop password manager built with **Tauri 2**, **Rust**, and **React + TypeScript**. It keeps your entire vault strictly on your machine with zero outbound network requests (`connect-src 'none'`). It detects login forms across browsers and native desktop apps via Windows UI Automation, ranks matching logins by relevance, and lets you fill credentials in a single click or keystroke.

---

## Features

### Security & Encryption
- **Whole-vault encryption at rest:** On disk, `vault.db` is stored as a single **XChaCha20-Poly1305** AEAD-encrypted binary envelope (`HUSKBX01` header bound as AAD + 192-bit random nonce + ciphertext + 128-bit Poly1305 tag). While unlocked, SQLite runs strictly in memory — zero plaintext titles, usernames, URLs, tags, exclusions, or `-wal`/`-shm` sidecar files ever touch disk.
- **Defense-in-depth:** `password_enc` and `notes_enc` columns are additionally encrypted with per-field XChaCha20-Poly1305 keys.
- **Modern key hierarchy:** A random 256-bit vault key (OS CSPRNG) is wrapped separately for each unlock method:
  - **Master Password** via **Argon2id** (`m = 64 MiB`, `t = 3`, `p = 4`)
  - **Quick-Unlock PIN** bound to a **Windows DPAPI**-protected device secret with persistent escalating lockout (`lockout.json`)
  - **Base32 Recovery Key** (shown once during setup; unlocks & lets you reset your master password)
  - **Optional Face ID** webcam quick-unlock & autofill verification (fully local, encrypted template)
- **Memory & clipboard hygiene:** Keys and plaintext buffers are wiped with `zeroize` on lock; copied passwords auto-clear after your configured timeout (with hash check so unrelated clipboard content isn't overwritten).
- **Screen-capture protection:** Toggleable `WDA_EXCLUDEFROMCAPTURE` protection (`SetWindowDisplayAffinity`) to block screenshots and screen recording of HuskBox windows.
- **Seamless migration:** Legacy unencrypted SQLite `vault.db` files are automatically migrated to the encrypted `HUSKBX01` format on first unlock.

### Autofill Engine
- **Smart detection:** Monitors login/password fields across browsers (Chrome, Firefox, Edge, Brave, Opera) and native Windows apps via UI Automation.
- **Real browser URL matching:** Reads the active browser address bar host (`accounts.google.com`, `github.com`, etc.) instead of guessing from generic window titles.
- **Relevance-ranked popup:** Ranks logins strictly by exact URL host → base domain/subdomain → native app pattern → title/keywords → username, breaking ties by favorites and most recently used.
- **Auto-hide:** Automatically dismisses when you close/minimize the login window, switch apps, navigate to a different site, or complete sign-in.
- **Global hotkeys:** Summon the autofill popup anytime with `Ctrl+Alt+K` or `Ctrl+Shift+L`.
- **Autofill exclusions:** Block specific domains or apps from ever triggering the popup.

### Vault Experience
- **Dense capsule grid:** Click any card to expand it inline while neighboring cards reflow smoothly with zero dead space.
- **85+ offline brand logos:** Real bundled company icons in `public/icons/brands/` — zero remote favicon requests.
- **All item types:** Logins, Secure Notes, Cards, and Identities with favorites, dynamic tags, and password history (view & restore up to 5 previous passwords).
- **Trash Bin:** Soft-delete entries with restore, permanent delete, and empty trash.
- **Password Health Audit:** Offline checks for reused, weak, old, or missing passwords.
- **Password Generator:** Configurable random passwords and a 568-word Diceware passphrase mode.
- **Browser CSV Import & Export:** Directly import/export Chrome, Edge, Firefox, Bitwarden, and Safari CSV files with smart title naming from URLs and duplicate detection.
- **Command Palette & System Tray:** Quick search (`Ctrl+K`), search shortcut (`/`), close-to-tray, Open/Lock/Quit tray menu, and optional Start with Windows.
- **Custom UI Theme Files:** Built-in **Dark**, **Light**, and **Auto** themes, plus a validated, injection-safe `.json` **Custom UI Theme** importer in **Settings → Appearance** (colors, fonts, buttons, radii, shadows, blur) with live sync across main and autofill popup windows.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+Alt+K` / `Ctrl+Shift+L` | Open autofill popup globally |
| `Ctrl+K` | Open Command Palette |
| `/` | Focus vault search bar |
| `↑` / `↓` | Navigate autofill popup matches |
| `Enter` | Fill selected login from popup |
| `Esc` | Close popup, modal, or clear popup search |

---

## Local Data Storage

All user data is stored in the standard Windows per-user app data directory (safe for non-admin users, updates, and Microsoft Store):

```text
%APPDATA%\com.huskbox.app\
```

| File | Description |
| --- | --- |
| `vault.db` | Whole-file **XChaCha20-Poly1305** encrypted SQLite envelope (`HUSKBX01`) |
| `keys.json` | Wrapped vault key slots (Argon2id / DPAPI+PIN / Recovery / Face ID) — no plaintext key |
| `device_secret.bin` | Windows DPAPI-protected per-device secret |
| `settings.json` | Non-secret UI preferences (theme, auto-lock, capture protection, startup) |
| `lockout.json` | Persistent PIN failed-attempt lockout counter |
| `custom_theme.json` | Optional imported custom UI theme JSON |

---

## Custom UI Themes

Go to **Settings → Appearance → Custom UI Theme File** to import a `.json` theme file (or click **Download Template** for a starter file). The theme engine rejects remote URLs, `@import`, scripts, and raw CSS injection tokens.

```json
{
  "name": "Custom Indigo",
  "author": "You",
  "base": "dark",
  "colors": {
    "bg": "#0B1020",
    "bgElev": "#11182D",
    "bgHover": "#1A2340",
    "border": "#283354",
    "text": "#F4F7FF",
    "textDim": "#8F9BB8",
    "accent": "#6C8CFF",
    "accentFg": "#FFFFFF"
  },
  "typography": {
    "fontFamily": "'Inter', 'Segoe UI', system-ui, sans-serif",
    "monoFontFamily": "'JetBrains Mono', 'Cascadia Code', monospace",
    "baseFontSize": "14px"
  },
  "buttons": {
    "radius": "10px",
    "fontWeight": "600",
    "borderWidth": "1px"
  },
  "layout": {
    "cardRadius": "16px",
    "inputRadius": "10px",
    "modalRadius": "20px",
    "shadow": "0 12px 36px rgba(0, 0, 0, 0.55)",
    "backdropBlur": "16px"
  }
}
```

---

## Development & Building

### Prerequisites
- **Windows 10 (22H2+)** or **Windows 11**
- **Rust** (stable) + **Visual Studio Build Tools** (*Desktop development with C++* / MSVC `link.exe`)
- **Node.js 20+** and **pnpm**
- **Microsoft Edge WebView2 Runtime** (preinstalled on Windows 11)

### Run in Development
```powershell
pnpm install
pnpm tauri dev
```

### Run Checks & Tests
```powershell
# TypeScript type-check
pnpm type-check

# Frontend production build
pnpm build

# Rust lints (warnings denied) & unit tests
cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml
```

### Build Windows Release Installers
```powershell
pnpm tauri build
```
Outputs are written to:
- `src-tauri/target/release/huskbox.exe` *(standalone binary)*
- `src-tauri/target/release/bundle/nsis/HuskBox_1.0.0_x64-setup.exe` *(NSIS installer)*
- `src-tauri/target/release/bundle/msi/HuskBox_1.0.0_x64_en-US.msi` *(MSI installer)*

---

## Project Structure

```text
husk-box/
├─ public/
│  ├─ favicon.svg / logo-dark.svg   # Transparent theme-adaptive brand logo
│  └─ icons/brands/                 # 85 bundled offline company icons
├─ src/
│  ├─ components/                   # TitleBar, CapsuleCard, EntryEditor, Modals
│  ├─ lib/                          # tauri.ts IPC, theme.ts, faceId.ts, clipboard.ts
│  ├─ pages/                        # OnboardingPage, UnlockPage, VaultPage
│  ├─ popup/                        # Frameless autofill popup window (PopupApp.tsx)
│  └─ stores/                       # Zustand state store
├─ src-tauri/
│  ├─ src/auth/                     # Session, PIN lockout, Windows Hello module
│  ├─ src/autofill/                 # UIA detector, browser URL reader, SendInput filler
│  ├─ src/commands/                 # Tauri IPC handlers
│  ├─ src/crypto/                   # Argon2id, XChaCha20-Poly1305, keywrap, recovery
│  ├─ src/settings/                 # Atomic writes, custom themes, capture protection
│  └─ src/vault/                    # Encrypted HUSKBX01 store, migrations, CSV I/O, health
├─ docs/                            # Detailed architecture & security documentation
├─ SECURITY.md                      # Vulnerability disclosure policy
└─ LICENSE                          # MIT License
```

---

## Security & Honest Limitations

- **Zero network access:** Strictly local desktop app; no cloud backup or sync. Back up `%APPDATA%\com.huskbox.app\` or keep your encrypted CSV exports safe (and permanently delete unencrypted CSVs after importing).
- **Threat model:** Like any local password manager, HuskBox cannot fully protect against malware running with your Windows user privileges while the vault is unlocked, OS-level keyloggers, or compromised Windows binaries.
- **Biometrics note:** Webcam Face ID is a convenience quick-unlock layer; the **Master Password** remains the root of trust. Native Windows Hello TPM-backed integration is planned.
- **Code signing:** Locally built binaries are unsigned unless you configure a Windows code-signing certificate.
- See [SECURITY.md](SECURITY.md) and [docs/SECURITY.md](docs/SECURITY.md) for full details and vulnerability reporting.

---

## License

Released under the [MIT License](LICENSE).
