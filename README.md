<p align="center">
  <img src="public/logo.png" width="128" height="128" alt="HuskBox Logo" />
</p>

# HuskBox — Offline Password Manager for Windows

A fully offline, beautifully designed password manager for Windows. It spots login forms anywhere on your PC — in any browser or app — and offers to fill them after you confirm with a **PIN** or **Windows Hello** (face / fingerprint). No cloud. No accounts. No browser-stored passwords.

## Status
Planning. Use the docs below to start building with an AI coding tool.

## Docs in this repo
| File | Purpose |
|---|---|
| `PROMPT.md` | Master prompt to paste into your AI coding tool first |
| `CLAUDE.md` | Standing rules for every AI session (drop in repo root) |
| `ARCHITECTURE.md` | Components, folders, storage, command surface |
| `SECURITY.md` | Threat model, crypto choices, PIN/Hello design, hardening |
| `AUTOFILL_ENGINE.md` | UI Automation detection, popup, fill strategies, test matrix |
| `UI_DESIGN.md` | Design tokens, screens, animations, accessibility |
| `ROADMAP.md` | Milestones M0–M10 and reusable prompts |
| `NAMES.md` | Name suggestions |

## Quick start (vibe coding)
1. Create a folder, put all these `.md` files in the root.
2. Open it in Claude Code (or your AI IDE).
3. Paste the contents of `PROMPT.md`.
4. Let it read the docs, answer its questions, then say: *"Start Milestone 0."*
5. Finish each milestone, run it yourself, then move on.

## Prerequisites on your PC
- Windows 10 22H2 / Windows 11
- Rust (stable) + MSVC build tools (Visual Studio Build Tools, "Desktop development with C++")
- Node.js 20+ and pnpm
- WebView2 runtime (preinstalled on Win 11)
- Windows Hello set up in Settings → Accounts → Sign-in options (for face unlock)

## Honest notes
- Detecting login forms system-wide uses Windows UI Automation. It works well in many apps, but some (notably Chromium browsers by default, games, remote desktops) need accessibility enabled or a fallback hotkey. An optional offline browser extension is planned for rock-solid browser support.
- "Face recognition" = Windows Hello. Building your own face unlock would be less secure.
- Master password is the root of trust; PIN/Hello are convenience layers.
