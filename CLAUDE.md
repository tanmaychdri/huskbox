# CLAUDE.md — Rules for AI coding sessions (Kunji)

Read this first in every session. Also read `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `AUTOFILL_ENGINE.md`, `UI_DESIGN.md`, `ROADMAP.md`.

## Project in one line
Offline Windows password manager that detects login forms system-wide and autofills after PIN / Windows Hello.

## Hard rules
- **No network code.** Do not add `reqwest`, `hyper`, `fetch` to remote hosts, analytics, or auto-update. CSP in Tauri must block all remote origins.
- **No custom crypto primitives.** Use audited crates only (`argon2`, `chacha20poly1305`, `rand`/`getrandom`).
- **Zeroize secrets.** Use `secrecy::SecretString`/`SecretVec` and `zeroize`. Don't clone secrets casually.
- **Never log secrets or vault contents.** Logs are metadata only.
- **Secrets never go to the React side unless the user explicitly reveals/copies them.** Rust owns decryption. The frontend receives IDs and non-secret fields; reveal/fill are Rust commands that require a fresh auth.
- **Autofill popup must not steal focus** from the target window.
- **Be honest about limits.** If a browser/app doesn't expose fields via UI Automation, say so and use the documented fallback.

## Code conventions
- Rust: `clippy -D warnings`, `rustfmt`, errors via `thiserror`, no `unwrap()` outside tests.
- TS: strict mode, no `any`, components small and typed, state in Zustand stores, styling via Tailwind + design tokens in `UI_DESIGN.md`.
- Tauri commands are thin; business logic lives in Rust modules with unit tests.
- Every milestone ends with: how to run, what was tested, known gaps. Update `PROGRESS.md`.

## Workflow
1. Restate the task and the milestone.
2. Propose the plan briefly; ask only blocking questions.
3. Implement in small steps; run tests/lint.
4. Summarize results and next step.

## Definition of done (any feature)
- Works on Windows 10 22H2 and Windows 11.
- Tests added/updated and passing.
- No secrets in logs/disk/clipboard beyond spec.
- UI matches `UI_DESIGN.md` tokens and has keyboard + screen-reader support.
