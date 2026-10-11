# ROADMAP — build order for vibe coding

Do **one milestone per session**. Each ends with a demo + `PROGRESS.md` update. Don't skip ahead: the risky parts (M5, M6) come after a solid core.

## M0 — Scaffold (½ day)
- Tauri 2 + React + TS + Vite + Tailwind + Zustand + Framer Motion + Radix.
- Strict CSP, lint/format, custom title bar, theme tokens from `UI_DESIGN.md`.
- **Done when:** window opens with Mica backdrop, dark/light toggle works.

## M1 — Crypto + vault core (1–2 days)
- Argon2id KDF w/ benchmarked params, XChaCha20-Poly1305, key wrapping, recovery key.
- SQLCipher store, migrations, CRUD for entries, password history.
- Full unit tests + known-answer vectors.
- **Done when:** CLI/test harness can create, lock, unlock, add, search, and re-open a vault.

## M2 — Onboarding + unlock UI (1–2 days)
- 4-step onboarding, master password strength meter, recovery kit screen.
- Unlock screen with master password; auto-lock timers.
- **Done when:** fresh install → set up → lock → unlock works end to end.

## M3 — Vault UI (2–3 days)
- 3-pane layout, list virtualization, search, tags/favorites, entry editor, copy with auto-clear, reveal.
- Generator screen, command palette, letter avatars.
- **Done when:** daily-usable offline vault manager.

## M4 — PIN + Windows Hello (1–2 days)
- PIN wrap with DPAPI device secret, lockout logic, PIN pad UI.
- Windows Hello via `KeyCredentialManager`/`UserConsentVerifier`, enrollment + reset handling.
- Settings for PIN/Hello/either, grace window.
- **Done when:** quick unlock works; wrong-PIN lockout verified; Hello fallback paths handled.

## M5 — Detector + popup (3–5 days) ⚠ risky
- UIA focus listener, password-field detection, context (process + browser URL), matcher.
- No-activate popup window with positioning, states, and animations.
- Test on Chrome, Edge, Firefox, one Electron app, one native app. Fill in the matrix in `AUTOFILL_ENGINE.md`.
- **Done when:** popup appears on password fields in major browsers and at least one native app.

## M6 — Filler + auth-gated autofill (2–3 days) ⚠ risky
- UIA SetValue, SendInput, clipboard fallback; fresh-auth gating; hotkey fallback flow.
- Origin binding, HTTP warning, hidden-field checks.
- **Done when:** end-to-end: focus password field → popup → PIN/Hello → fields filled and (optionally) submitted.

## M7 — Save-new-login + exclusions (1–2 days)
- Detect submit, "Save login?" popup, never-for-this-site rules.

## M8 — Import/export, health, backup (2 days)
- CSV import (Chrome/Edge/Firefox/Bitwarden), encrypted backup/restore, health dashboard.

## M9 — Hardening & polish (3–5 days)
- Security checklist from `SECURITY.md`, capture protection, tray/start-with-Windows, single instance, crash-safe saves, accessibility pass, performance pass.
- Installer (MSI/NSIS), code signing, icon set, About page.

## M10 (optional) — Browser extension + native messaging
- Reliable DOM-level detection/fill; still fully offline.

## Later ideas
- Offline TOTP (2FA codes) stored in vault
- Passkey storage
- Encrypted LAN/USB sync between your own devices
- Android companion
- Emergency access kit
- Portable mode (USB)

## Prompts to reuse each session
- **Start:** "Read CLAUDE.md and ROADMAP.md. We're on Milestone N. Restate the scope, list blocking questions only, then implement."
- **End:** "Run tests and lint, update PROGRESS.md with what's done, what's tested, known gaps, and the next milestone."
- **Debug autofill:** "For target app X, dump the UIA tree around the focused element (control types, IsPassword, names, rects) and propose a detection/fill fix."
- **Security review:** "Review the diff against SECURITY.md. List any place a secret could leak (logs, IPC, clipboard, disk, UI state)."
