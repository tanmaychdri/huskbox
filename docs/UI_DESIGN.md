# UI / UX DESIGN SPEC

Goal: feels like a premium native Windows 11 app — calm, fast, confident. Think Fluent + a bit of Linear/Raycast polish.

## 1. Principles
1. **Fast first:** every common action ≤ 2 interactions. Keyboard-first (`Ctrl+K` palette, `/` search, arrows, Enter).
2. **Calm security:** reassure, don't scare. Use motion to confirm (lock/unlock, copy, fill).
3. **Zero clutter:** generous spacing, one primary action per screen.
4. **Smooth:** 60 fps, animations 120–280 ms, ease-out; respect "reduce motion".

## 2. Visual language
- **Window:** Windows 11 Mica/acrylic backdrop (via Tauri window effects), rounded 12 px, custom title bar (draggable, snap-layout friendly).
- **Themes:** Dark (default) + Light + Auto. Accent color picker (6 presets + custom).
- **Typography:** Inter (UI), JetBrains Mono (passwords/codes). Sizes: 12 / 13 / 14 (base) / 16 / 20 / 28.
- **Radius:** 8 (controls), 12 (cards), 16 (modals). **Spacing scale:** 4 / 8 / 12 / 16 / 24 / 32.
- **Icons:** Lucide. **Illustrations:** minimal, geometric, one accent gradient.

### Design tokens (CSS variables)
```css
:root[data-theme="dark"] {
  --bg: #0E1014;          --bg-elev: #151820;      --bg-hover: #1C2029;
  --border: #262B36;      --text: #E8EAF0;         --text-dim: #9AA1B2;
  --accent: #6C8CFF;      --accent-fg: #0B0E16;
  --success: #3DD68C;     --warning: #F5B94A;      --danger: #FF6B6B;
  --shadow: 0 8px 30px rgba(0,0,0,.45);
}
:root[data-theme="light"] {
  --bg: #F6F7FB;          --bg-elev: #FFFFFF;      --bg-hover: #EEF0F6;
  --border: #E1E4EC;      --text: #12141A;         --text-dim: #5B6272;
  --accent: #4A6CF7;      --accent-fg: #FFFFFF;
  --success: #1FA971;     --warning: #C98A12;      --danger: #E04848;
  --shadow: 0 8px 30px rgba(20,24,40,.12);
}
```

## 3. Layout (main window, 1100×720 default, min 860×560)

```
┌──────────────────────────────────────────────────────────────┐
│ ● HuskBox                    🔍 Search…  Ctrl+K     ⚙  🔒    │ title/top bar
├───────────┬──────────────────────────────────────────────────┤
│ Sidebar   │ Vault Header (Search, Categories, Sort, New)    │
│ All items ├──────────────────────────────────────────────────┤
│ Favorites │ Capsule Grid (Apple-style responsive grid)       │
│ Logins    │ ┌──────────────┐ ┌──────────────┐ ┌────────────┐ │
│ Notes     │ │ [Avatar]     │ │ [Avatar]     │ │ [Avatar]   │ │
│ Cards     │ │ GitHub       │ │ Slack        │ │ AWS        │ │
│ Health    │ │ octocat      │ │ alice@…      │ │ dev-root   │ │
│ Generator │ └──────────────┘ └──────────────┘ └────────────┘ │
│ Settings  │                                                  │
└───────────┴──────────────────────────────────────────────────┘
```
- Responsive CSS Grid: 2 columns (<900px), 3 columns (900-1200px), 4 columns (1200-1600px), 5 columns (>1600px).
- In-place spring expansion: clicking a capsule expands it to span 2 columns with spring physics (`damping:20, stiffness:300, mass:0.8`), while surrounding capsules reflow dynamically.
- Accessible 2D keyboard navigation (arrows, Enter to expand, Escape to collapse, focus shifts).
- Generator / Health / Settings panels remain accessible via the left sidebar.
- Empty states are illustrated with clear CTAs.

## 4. Key screens

1. **Onboarding (4 steps):** Welcome → Master password (live strength meter, passphrase suggestion) → PIN + Windows Hello setup (animated Hello check) → Recovery kit (copy/save/print, "I saved it" checkbox). Progress dots, back/next, smooth slide transitions.
2. **Unlock:** centered card, app logo, animated lock; PIN keypad (also accepts keyboard) and "Use Windows Hello" button; "Use master password" link. Shake animation on wrong PIN.
3. **Vault grid/capsule detail:** Apple-style capsule grid. Single-item expansion, on-demand secret reveal with 15s auto-clear countdown, copy toast with timer progress.
4. **Entry editor:** slide-over panel; inline generator button; URL/app patterns as chips; favicon-free by default (offline!) → generate **letter avatars** with a color hashed from the title.
5. **Generator:** big preview with animated character reveal, sliders for length, toggles, passphrase mode, strength bar.
6. **Password Health:** donut chart + lists (Weak, Reused, Old) with "Fix" shortcuts.
7. **Settings:** grouped cards: Security, Autofill, Appearance, Backup, About. Each toggle has a one-line helper text.
8. **Command palette (`Ctrl+K`):** fuzzy actions + entries.

## 5. Autofill popup (separate window, 320×~120 px)

- Rounded 14 px, acrylic, subtle shadow, 1 px border, entry animation: fade + 6 px slide + scale .98 → 1 in 140 ms.
- Header: Kunji mark + site/app name. Rows: avatar, title, username (dim), "Fill" on hover/Enter.
- Auth step: morphs in place into a compact PIN pad or a "Look at the camera…" Hello state with a pulsing ring; success → green check (200 ms) → fades out.
- Keyboard: ↑/↓ choose, Enter = fill, Esc = dismiss. (Popup doesn't take focus; use a low-level keyboard hook only while the popup is visible, and only for these keys.)
- Never overlaps the target field; smart flip/clamp.

## 6. Micro-interactions
- Lock/unlock: icon morph + soft content blur transition.
- Reveal password: characters fade in left→right (60 ms stagger), auto-hide after 15 s with a thin progress line.
- List item hover: background lift + 1 px accent edge.
- Toasts: bottom-center, spring in, auto dismiss 3 s.
- Skeletons only for >150 ms loads (should be rare — everything is local).

## 7. Accessibility
- WCAG AA contrast, focus rings (2 px accent), full keyboard navigation, ARIA labels, screen reader announcements for toasts/errors, respects `prefers-reduced-motion` and Windows high-contrast mode.

## 8. Component list to build (Radix + Tailwind)
Button, IconButton, Input, PasswordInput (with strength), PinPad, Toggle, Select, Slider, Tabs, Dialog, SlideOver, Toast, Tooltip, DropdownMenu, CommandPalette, Chip, Avatar(letter), Card, EmptyState, Donut, Kbd, TitleBar.

## 9. Copy tone
Short, friendly, plain. "Your vault is locked." / "Wrong PIN — try again in 30 seconds." / "Nothing leaves this device."
