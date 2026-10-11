# AUTOFILL ENGINE — system-wide login detection & fill

This is the hardest, riskiest part of the project. Build it as an isolated module and test it a lot.

## 1. Approach: Windows UI Automation (UIA)

Use `IUIAutomation` (via the `windows` crate) to:
1. Subscribe to **focus changed** events (`AddFocusChangedEventHandler`).
2. For the focused element, read: `ControlType`, `IsPassword`, `Name`, `AutomationId`, `BoundingRectangle`, `IsOffscreen`, `ProcessId`, `NativeWindowHandle`/top-level window.
3. If `IsPassword == true` → we are on a password field. Then locate the **username field**: walk siblings/ancestors in the control view for the nearest preceding editable `Edit` element (`IsPassword == false`) in the same container/form region.
4. Determine **context**:
   - Process image name (e.g., `chrome.exe`, `Spotify.exe`) via `QueryFullProcessImageName`.
   - **Browser URL:** find the address bar element (`Edit` named "Address and search bar" in Chromium; URL bar in Firefox) in the same top-level window and read its `ValuePattern`. Maintain a per-browser locator with fallbacks. Normalize → registrable domain via the Public Suffix List (bundle the list offline).
   - Window title as secondary signal.
5. Query the matcher → show the popup.

### Browser accessibility caveat (important)
- **Chromium (Chrome/Edge/Brave):** web content accessibility tree is **off by default** until an assistive tech is detected. Options: (a) detect via `UiaClientsAreListening`/`SPI_SETSCREENREADER` side-effects — registering a UIA client usually triggers Chromium to enable accessibility, (b) show a one-time hint to enable `chrome://accessibility` → "Native accessibility API support", (c) as a later milestone, ship a tiny **optional browser extension** + native messaging host for rock-solid field detection (still offline). Test and document what works.
- **Firefox:** accessibility service starts when a UIA client connects; behavior has improved but verify on current versions.
- **Electron apps:** usually expose the same Chromium tree when accessibility is enabled (`--force-renderer-accessibility` for stubborn cases).
- **Some apps (games, custom-drawn UIs, remote desktop, password-protected Java apps)** won't expose fields → fall back to the **hotkey flow** (below).

## 2. Hotkey fallback flow (always available)

Global hotkey `Ctrl+Alt+K` → popup appears at cursor/foreground window with matches for the foreground app/URL (or a search box). On choose + auth → fill into whatever has focus using `SendInput` (username, Tab, password, optional Enter). This guarantees the product works even where detection fails.

## 3. Popup behavior

- Appears ≤150 ms after focus on a password field; anchored below the field's bounding rectangle, flipped above if no room, clamped to monitor work area, DPI-aware (per-monitor v2).
- Never takes focus (`WS_EX_NOACTIVATE`), click-through shadow area, closes on: focus leaves field, Esc, click elsewhere, 15 s timeout, or successful fill.
- States:
  1. **Locked** → "Kunji is locked" + Unlock button (PIN pad / Hello).
  2. **Matches found** → list of up to 3 accounts (avatar, title, username) + "Show all".
  3. **No match** → "No saved login for this site" + "Search vault" + (after submit) "Save login".
  4. **Authenticating** → inline PIN pad (keyboard digits supported) / Hello prompt status.
  5. **Success** → quick check animation, closes.
- Rate-limit popups: don't re-show for the same field within 5 s after "Not now"; "Never for this site" writes an exclusion.

## 4. Fill strategies (in order)

1. **UIA `ValuePattern.SetValue`** on username + password elements. Fast, no keystrokes visible. Works for many native apps; in browsers, often sets the DOM value without firing input events → some sites ignore it.
2. **Focus element + `SendInput` Unicode keystrokes** (`KEYEVENTF_UNICODE`). Works nearly everywhere and triggers real input events. Add tiny randomized delay (5–15 ms/char) for finicky apps. This is the default for browsers.
3. **Clipboard paste fallback** (only if 1–2 fail and user allows): put value on clipboard with history/cloud-clipboard excluded flags → `Ctrl+V` → restore previous clipboard content and clear within 15 s.

After fill: optionally press Enter (per-entry setting "auto-submit"). Default off.

## 5. Matching rules

1. Browser: registrable domain of the page URL == registrable domain of any saved URL (default). Per-entry option: "exact host" or "starts with path".
2. Native apps: executable name equality (case-insensitive) + optional window-title regex.
3. Multiple matches → sort by `last_used_at` then favorite.
4. Block on: HTTP (non-HTTPS) pages → show warning badge "Not secure"; require extra click.
5. Ignore Kunji's own process.

## 6. Capturing new logins ("Save login?")

- On Enter / click of a submit-like button right after a password field had text, read the username/password values via UIA (`ValuePattern.Value`; password field values are exposed as bullets by some apps — if so, fall back to optional "I typed it" capture using a keystroke-free approach: ask the user to use the generator or add manually).
- Never log or persist captured values outside the encrypted vault; show "Save" prompt popup with editable title.

## 7. Performance & stability

- Debounce focus events 150 ms; cache element lookups per window; cap tree walks (depth ≤ 8, nodes ≤ 400) to avoid freezing on huge pages.
- Run UIA calls with timeouts (`IUIAutomation::ConnectionTimeout`/`TransactionTimeout` set to ~2 s).
- Idle CPU target: < 1%; memory < 150 MB with both windows created.

## 8. Test matrix (fill in as you go)

| Target | Detect | Match | Fill (UIA) | Fill (keys) | Notes |
|---|---|---|---|---|---|
| Chrome (latest) | | | | | accessibility flag |
| Edge (latest) | | | | | |
| Firefox (latest) | | | | | |
| Brave | | | | | |
| Windows login dialogs (Credential UI) | n/a | n/a | n/a | n/a | secure desktop — unsupported |
| Discord (Electron) | | | | | |
| Steam client | | | | | |
| Spotify | | | | | |
| Notepad++/WinForms test app | | | | | |
| WPF test app | | | | | |
| Java Swing app | | | | | |
| Remote Desktop client | | | | | likely unsupported |

## 9. Optional later: browser extension (Milestone 9)

A minimal MV3 extension that only (a) reports `{url, field rects, form structure}` to a **native messaging host** (Kunji exe) and (b) performs the DOM-level fill when told. No storage of secrets in the extension, no network permission. This makes browser detection far more reliable than UIA alone.
