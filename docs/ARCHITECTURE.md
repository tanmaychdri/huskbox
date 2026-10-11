# ARCHITECTURE

## 1. High-level

```
┌─────────────────────────── Kunji (single install) ───────────────────────────┐
│                                                                              │
│  ┌──────────────┐   Tauri IPC    ┌─────────────────────────────────────────┐ │
│  │ Main window  │◄──────────────►│              Rust core                  │ │
│  │ (React UI)   │                │  vault │ crypto │ auth │ settings       │ │
│  └──────────────┘                │                                         │ │
│  ┌──────────────┐   Tauri IPC    │  detector (UIA)  →  matcher  →  filler  │ │
│  │ Popup window │◄──────────────►│  tray │ hotkey │ idle/lock watchers     │ │
│  │ (React, tiny)│                └─────────────────────────────────────────┘ │
│  └──────────────┘                                  │                         │
│                                          ┌─────────▼─────────┐               │
│                                          │ vault.kunji (file)│  encrypted    │
│                                          └───────────────────┘               │
└──────────────────────────────────────────────────────────────────────────────┘
```

- One process, two windows (main + popup), Rust core owns all secrets.
- The popup is a **separate, borderless, transparent, always-on-top Tauri window** created at startup (hidden) and shown/positioned on demand. It uses `WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_TOPMOST` so it never takes focus from the login form.

## 2. Repo layout

```
kunji/
├─ src-tauri/
│  ├─ src/
│  │  ├─ main.rs
│  │  ├─ commands/        # thin Tauri commands (vault, auth, settings, autofill)
│  │  ├─ crypto/          # kdf.rs, aead.rs, keywrap.rs, rng.rs
│  │  ├─ vault/           # model.rs, store.rs, migrations.rs, import_export.rs
│  │  ├─ auth/            # pin.rs, hello.rs, session.rs, lockout.rs
│  │  ├─ detector/        # uia_listener.rs, element_info.rs, browser_url.rs
│  │  ├─ matcher/         # domain.rs, app.rs
│  │  ├─ filler/          # uia_fill.rs, sendinput.rs, clipboard_fallback.rs
│  │  ├─ popup/           # window.rs (no-activate, positioning)
│  │  ├─ system/          # tray.rs, hotkey.rs, idle.rs, session_events.rs
│  │  └─ settings/
│  └─ tauri.conf.json     # strict CSP, no remote
├─ src/                   # React app
│  ├─ app/ (routes: onboarding, unlock, vault, entry, generator, health, settings)
│  ├─ popup/ (popup entry)
│  ├─ components/ ui/
│  ├─ stores/ lib/ styles/
├─ docs/ (the .md files)
└─ PROGRESS.md
```

## 3. Vault storage

**Option A (recommended): SQLCipher** via `rusqlite` + `bundled-sqlcipher`. Query/search is easy, atomic writes, mature. Key = 256-bit vault key (see SECURITY.md) passed as raw key.

**Option B: single encrypted JSON blob** (XChaCha20-Poly1305). Simpler, but whole-file rewrite on every change. Fine for <5k entries.

Start with A. Keep a `VaultStore` trait so B can be swapped in.

Tables (Option A):
- `meta(key, value)` — schema version, KDF params, created_at
- `entries(id UUID, type, title, username, password, url_patterns JSON, app_patterns JSON, notes, tags JSON, favorite, created_at, updated_at, last_used_at)`
- `password_history(entry_id, password, changed_at)`
- `exclusions(pattern, kind)`  — never-offer rules
- `settings(key, value)`

Even with SQLCipher, `password`, `notes` columns are additionally encrypted with a per-field AEAD key (defense in depth, and allows keeping the DB open while password fields stay sealed until needed).

## 4. Key files on disk (`%APPDATA%\Kunji\`)

- `vault.kunji` — SQLCipher DB
- `keys.json` — **wrapped** keys only: master-wrapped vault key, recovery-wrapped vault key, PIN-wrapped quick-unlock key, Hello-wrapped key (with KDF params, nonces). No plaintext keys.
- `settings.json` — non-secret UI prefs
- Backups: user-chosen location, `.kunjibak`

## 5. Tauri command surface (examples)

| Command | Needs unlocked | Needs fresh auth | Returns secrets |
|---|---|---|---|
| `vault_create(master, pin?, hello?)` | no | – | recovery key (once) |
| `vault_unlock_master(pw)` | no | – | – |
| `vault_unlock_quick(pin or hello)` | no | – | – |
| `entries_list(query)` | yes | no | metadata only |
| `entry_reveal(id)` | yes | **yes** | password |
| `entry_save(draft)` | yes | no | – |
| `autofill_perform(id)` | yes | **yes** | no (Rust fills directly) |
| `generator_generate(opts)` | no | – | generated password |
| `vault_lock()` | – | – | – |

Rule: **the frontend never receives a stored password** except via `entry_reveal` after fresh auth.

## 6. Concurrency model

- UIA event handlers run on COM MTA threads → forward lightweight events to a Tokio channel.
- Detector debounces focus events (150 ms), ignores Kunji's own windows, and ignores when vault is locked (instead shows a "Locked – unlock to fill" mini-popup).
- Filler runs on a dedicated thread to keep SendInput timing deterministic.

## 7. Error handling & observability

- `thiserror` enums per module; map to user-friendly messages at the command boundary.
- `tracing` to a local rotating log with **no secrets**; a "Copy diagnostics" button that is also secret-free.

## 8. Testing strategy

- Unit: crypto vectors, KDF params, wrap/unwrap, lockout logic, matcher rules.
- Integration: create → lock → unlock → add → search → export → import.
- Autofill: manual matrix + a small local test HTML page set (login forms of various shapes) and a tiny WinForms/WPF/Electron test app.
