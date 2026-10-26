# Requirements Document

## Introduction

This document specifies requirements for redesigning the HuskBox vault interface from a traditional 3-pane layout to a modern, full-screen grid layout with Apple-style animated capsule expansion.

### Background
The current vault interface uses a 3-pane layout (sidebar + entry list + detail panel) which is functional but feels static and dated. Users want a more visual, spatial interface that feels alive and responsive, inspired by Apple's iOS/iPadOS widget interactions and macOS spring animations.

### Goals
- Replace 3-pane layout with full-screen responsive grid of password capsules
- Implement smooth in-place expansion with surrounding capsule reflow
- Maintain security best practices (passwords never stored in React state)
- Achieve 60fps animations with Apple-quality spring physics
- Improve visual scanning and quick access to credentials

### Scope
This redesign affects only the main vault view for password entries. The Generator, Settings, and Password Health pages remain unchanged. The entry editor modal is preserved but launched from expanded capsules instead of a sidebar.

---

## Requirements

### 1. Feature Overview

Redesign the HuskBox vault interface from a traditional 3-pane layout (sidebar + list + detail) to a modern, full-screen grid layout with Apple-style animated capsule expansion, inspired by iOS/iPadOS widget interactions and macOS icon spring animations.

#### Current State (Before)
- 3-pane layout: Sidebar (240px) | Entry List (320px) | Detail Pane (flexible)
- Static layout with separate detail view
- Click entry → show details in right panel
- Sequential, non-spatial navigation

#### Target State (After)
- Full-screen responsive grid of rectangular capsules
- Click capsule → expands in-place, other capsules reflow smoothly around it
- Spatial, animated layout with fluid transitions
- No separate detail pane — details shown within the expanded capsule

---

### 2. User Stories

#### 2.1 Primary User Stories

**US-1: View all credentials in a grid**
- As a user
- I want to see all my password entries as rectangular capsules in a grid layout
- So that I can quickly scan and visually recognize my accounts at a glance

**US-2: Expand a credential capsule**
- As a user
- I want to click on any capsule to expand it and see full details
- So that I can access username, password, URLs, and actions without leaving the grid view

**US-3: Smooth animated reflow**
- As a user  
- I want other capsules to smoothly move and resize when I expand one
- So that the interface feels fluid, responsive, and polished like Apple's designs

**US-4: Collapse back to grid**
- As a user
- I want to click outside the expanded capsule or press Escape to collapse it
- So that I can return to the full grid view quickly

**US-5: Search and filter in grid**
- As a user
- I want to search/filter entries while staying in the grid view
- So that I can quickly find specific credentials without switching views

---

### 3. Functional Requirements

#### 3.1 Grid Layout

**FR-1: Responsive Grid System**
- Grid must adapt to window size with responsive column count
- Minimum window size: 860×560 (existing constraint)
- Column count based on viewport width:
  - < 900px: 2 columns
  - 900-1200px: 3 columns  
  - 1200-1600px: 4 columns
  - > 1600px: 5 columns
- Gap between capsules: 16px
- Grid padding from edges: 24px

**FR-2: Capsule Dimensions**
- Collapsed state: 
  - Width: (container width - gaps) / column count
  - Height: 140px
  - Aspect ratio: ~3:2 (landscape rectangle)
- Expanded state:
  - Width: span 2 columns horizontally (if space available)
  - Height: auto (content-driven, minimum 320px)
  - Maximum width: 600px
  - Maximum height: 80vh

**FR-3: Capsule Content (Collapsed)**
- Letter avatar (48×48px, top-left)
- Title (16px, semibold, truncated to 2 lines)
- Username (13px, dim, truncated to 1 line)
- Favorite star icon (top-right corner)
- Entry type badge (bottom-right: "Login", "Note", "Card", "Identity")
- Hover state: lift effect (translateY -2px, shadow increase)

**FR-4: Capsule Content (Expanded)**
- Letter avatar (64×64px, top section)
- Title (20px, bold, full text)
- Username field with copy button
- Password field (masked) with reveal and copy buttons
- URL patterns list (chips)
- App patterns list (chips)
- Tags (chips)
- Notes section (if present)
- Last updated timestamp
- Action buttons: Edit, Delete, Copy All
- Close button (top-right)

#### 3.2 Header & Controls

**FR-5: Top Bar (Always Visible)**
- Search input (left, 40% width)
- Category filter dropdown (All / Favorites / Logins / Notes / Cards / Identities)
- Sort dropdown (Last Used / Alphabetical / Recently Added)
- View toggle: Grid view (active) | List view (future)
- New entry button (right, accent color)
- Lock button (far right)

**FR-6: Search Behavior**
- Real-time filtering as user types
- Fuzzy matching on title, username, URLs, tags
- Capsules fade out smoothly if filtered out
- Empty state: "No results found" with clear filters button

**FR-7: Category Filtering**
- Filter by entry type (login, secure_note, card, identity)
- Filter by favorites only
- Grid animates capsules in/out when filter changes

#### 3.3 Expansion Animation

**FR-8: Expansion Trigger**
- Click anywhere on collapsed capsule to expand
- Keyboard: Enter key on focused capsule
- Only one capsule can be expanded at a time

**FR-9: Expansion Animation Sequence**
- Duration: 320ms
- Easing: spring (damping: 20, stiffness: 300)
- Expanding capsule:
  1. Grows from current position
  2. Width increases to 2-column span
  3. Height increases to content height
  4. z-index increases to layer above grid
  5. Content fades in (opacity 0 → 1) after 120ms delay
- Surrounding capsules:
  1. Reflow to new positions using CSS Grid auto-placement
  2. Smooth transition to new positions (same duration)
  3. Grid automatically creates space by shifting capsules down

**FR-10: Collapse Animation Sequence**
- Duration: 280ms
- Easing: ease-out
- Collapsing capsule:
  1. Content fades out immediately (80ms)
  2. Height/width shrink back to original dimensions
  3. z-index returns to normal
  4. Returns to original grid position
- Surrounding capsules:
  1. Reflow back to fill the space
  2. Smooth transition to original positions

**FR-11: Collapse Triggers**
- Click outside the expanded capsule
- Click close button inside expanded capsule
- Press Escape key
- Click on another capsule (collapse first, then expand new one)

#### 3.4 Interaction States

**FR-12: Focus & Keyboard Navigation**
- Arrow keys navigate between capsules (2D grid navigation)
- Tab key cycles through interactive elements
- Enter on focused capsule expands it
- Escape collapses expanded capsule
- Focus ring: 2px accent color, 4px offset

**FR-13: Hover States**
- Collapsed capsule: lift effect + subtle shadow increase
- Expanded capsule: no hover effect (prevent confusion)
- Copy buttons: background color change + icon animation

**FR-14: Loading States**
- Initial load: skeleton capsules (shimmer effect)
- Reveal password: button shows spinner
- Delete: capsule fades out with scale-down

#### 3.5 Security & Secrets

**FR-15: Password Reveal**
- Password always masked by default in expanded view
- Click reveal icon → fetch from backend → show for 15s → auto-hide
- Countdown indicator during reveal
- Must not store password in React state after auto-hide

**FR-16: Copy Actions**
- Copy buttons for: username, password, URLs
- Toast notification: "Copied · clears in 15s"
- Clipboard auto-clears after configured time

**FR-17: Fresh Auth (Existing Behavior)**
- Password reveal requires fresh authentication if outside grace window
- Copy password requires fresh authentication if outside grace window
- Maintain existing PIN/Face ID auth flow

---

### 4. Non-Functional Requirements

#### 4.1 Performance

**NFR-1: Smooth Animations**
- All animations must run at 60fps
- Use GPU-accelerated transforms (translate, scale) not layout properties
- Implement `will-change` hints for animating elements
- Limit simultaneous animations to 50 elements max

**NFR-2: Large Collections**
- Grid must handle 500+ entries without lag
- Implement virtual scrolling if grid exceeds viewport by 3x
- Lazy-load capsule content (load details only when expanded)

**NFR-3: Responsive Debouncing**
- Search input debounced at 150ms
- Window resize debounced at 100ms for grid recalculation

#### 4.2 Accessibility

**NFR-4: Screen Reader Support**
- Each capsule has proper ARIA labels
- Expanded state announced: "Expanded details for [Title]"
- Focus management: focus moves to close button when expanded
- All actions keyboard-accessible

**NFR-5: Reduced Motion**
- Respect `prefers-reduced-motion` media query
- When enabled: instant transitions (0ms duration), no spring effects
- Maintain spatial layout changes but skip animations

**NFR-6: Contrast & Focus**
- WCAG AA contrast ratios maintained
- Focus indicators visible at all times
- Interactive elements minimum 44×44px touch target

#### 4.3 Browser Compatibility

**NFR-7: Modern Browsers**
- Must work in Chromium-based webviews (Tauri uses WRY/WebView2)
- Target ES2020+ features
- Use CSS Grid, Flexbox, CSS transitions

---

### 5. UI/UX Specifications

#### 5.1 Visual Design

**Visual-1: Capsule Styling**
- Background: `var(--bg-elev)` 
- Border: 1px solid `var(--border)`
- Border radius: 16px
- Shadow (collapsed): `0 2px 8px rgba(0,0,0,0.08)`
- Shadow (expanded): `0 12px 40px rgba(0,0,0,0.16)`
- Hover shadow: `0 8px 24px rgba(0,0,0,0.12)`

**Visual-2: Typography**
- Title (collapsed): 16px Inter semibold, `var(--text)`
- Title (expanded): 20px Inter bold, `var(--text)`
- Username: 13px Inter regular, `var(--text-dim)`
- Labels: 12px Inter medium, `var(--text-dim)`
- Field values: 14px JetBrains Mono, `var(--text)`

**Visual-3: Spacing**
- Capsule internal padding (collapsed): 16px
- Capsule internal padding (expanded): 24px
- Field spacing: 16px vertical gap
- Button spacing: 8px gap

**Visual-4: Color Accents**
- Favorite star: `var(--warning)` (amber)
- Entry type badges: 
  - Login: `var(--accent)` (blue)
  - Note: `var(--text-dim)` (gray)
  - Card: `var(--success)` (green)
  - Identity: `var(--warning)` (amber)

#### 5.2 Animation Specifications

**Anim-1: Spring Parameters**
```typescript
const springConfig = {
  type: "spring",
  damping: 20,
  stiffness: 300,
  mass: 0.8
}
```

**Anim-2: Expansion Keyframes**
```
Collapsed → Expanded:
0ms: collapsed dimensions, content opacity 0
120ms: 60% expanded, content opacity 0
200ms: 90% expanded, content opacity 0.5
320ms: fully expanded, content opacity 1

Expanded → Collapsed:
0ms: content opacity 1
80ms: content opacity 0
280ms: fully collapsed, content removed
```

**Anim-3: Reflow Animation**
- Other capsules use CSS Grid with `transition: all 320ms ease-out`
- Grid gap animates smoothly
- Use `layout` animation in Framer Motion for position changes

#### 5.3 Interaction Patterns

**Pattern-1: Quick Actions (Collapsed)**
- Hover reveals quick-action buttons overlay:
  - Copy username (left)
  - Copy password (center) — requires auth
  - Toggle favorite (right)
- Buttons fade in after 200ms hover dwell time

**Pattern-2: Context Menu (Right-Click)**
- Right-click on collapsed or expanded capsule
- Menu options: Edit, Delete, Copy Username, Copy Password, Toggle Favorite
- Menu positioned near cursor

**Pattern-3: Bulk Actions**
- Checkbox appears on hover (top-left corner)
- Multi-select mode: Shift+click range selection
- Bulk actions bar appears at bottom: Delete Selected, Export Selected

---

### 6. Edge Cases & Error Handling

#### 6.1 Edge Cases

**Edge-1: Window Too Small**
- If window width < 860px, force 2-column grid
- If expanded capsule doesn't fit, reduce max-width to fit

**Edge-2: Last Item in Row**
- If expanding last item in row, check if 2-column span fits
- If not, expand to 1-column width only

**Edge-3: Single Item**
- If only one entry, center the capsule
- Expand to max-width (600px)

**Edge-4: Scroll Position**
- If expanded capsule is partially off-screen, smooth-scroll to bring it into view
- Use `scrollIntoView({ behavior: "smooth", block: "nearest" })`

**Edge-5: Rapid Expansion**
- If user clicks new capsule while another is expanding:
  - Cancel first animation
  - Collapse first instantly (no animation)
  - Expand new capsule normally

#### 6.2 Error States

**Error-1: Password Reveal Failure**
- Show toast: "Could not reveal password. Try again."
- Keep capsule expanded
- Retry button in password field

**Error-2: Delete Failure**
- Show toast: "Failed to delete entry."
- Capsule remains in grid
- Re-enable delete button

**Error-3: Empty States**
- No entries: show centered illustration + "Add your first password" CTA
- No search results: show "No matches" + clear search button
- No favorites: show "Star an entry to see it here"

---

### 7. Implementation Phases

**Phase 1: Grid Layout Foundation**
- Replace 3-pane layout with full-screen grid container
- Render capsules with collapsed state
- Implement responsive column calculation
- Add search/filter in top bar

**Phase 2: Expansion Mechanics**
- Implement expand/collapse state management
- Add expanded capsule content layout
- Implement close triggers
- Test single expansion constraint

**Phase 3: Animation & Reflow**
- Add spring animations for expand/collapse
- Implement grid reflow with smooth transitions
- Add content fade-in/fade-out
- Test performance with 100+ items

**Phase 4: Interactions & Polish**
- Add hover states and quick actions
- Implement keyboard navigation
- Add context menu
- Implement scroll-into-view behavior

**Phase 5: Accessibility & Edge Cases**
- Add ARIA labels and announcements
- Implement reduced-motion support
- Handle all edge cases
- Performance optimization

---

### 8. Out of Scope (For This Feature)

**Removed Features:**
- Sidebar navigation (replaced by top bar filters)
- Separate detail pane (merged into expanded capsule)
- List view (may be added later as toggle)

**Deferred Features:**
- Drag-and-drop reordering
- Custom grid layouts
- Pinned/featured section
- Grid view customization settings

**Kept Unchanged:**
- Generator page (still separate full-screen view)
- Settings page (still separate full-screen view)
- Password Health page (still separate full-screen view)
- Entry editor modal (still overlay)
- Command palette (Ctrl+K still works)

---

### 9. Success Criteria

**Measurable Goals**
1. Grid renders 200 entries with < 100ms initial render time
2. Expansion animation completes in 320ms ± 20ms
3. 60fps maintained during animations (measured via Chrome DevTools)
4. Zero layout shifts after initial grid render
5. All interactions keyboard-accessible

**User Experience Goals**
1. Interface feels "fluid and alive" like Apple's designs
2. Users can find and access credentials faster than 3-pane layout
3. Expansion animation is delightful, not distracting
4. Visual scanning is easier with grid overview

---

### 10. Dependencies

**Technical Dependencies**
- Framer Motion (already installed): layout animations, spring physics
- React hooks: useState, useEffect, useMemo, useCallback
- CSS Grid: responsive column layout
- Existing components: LetterAvatar, Toast, ConfirmDialog

**Design Dependencies**
- Existing design tokens (colors, shadows, spacing)
- Inter and JetBrains Mono fonts (already loaded)
- Lucide icons (already installed)

**Backend Dependencies**
- No backend changes required
- Use existing Tauri commands: entriesList, entryReveal, entryDelete, etc.

---

### 11. Acceptance Criteria

**AC-1: Grid Layout**
- [ ] All password entries render as rectangular capsules in responsive grid
- [ ] Grid adapts column count based on window width
- [ ] Search and category filters work in top bar
- [ ] Empty states display correctly

**AC-2: Expansion**
- [ ] Clicking capsule expands it to show full details
- [ ] Only one capsule can be expanded at a time
- [ ] Expanded capsule shows all fields: username, password, URLs, tags, notes
- [ ] Close button and Escape key collapse the capsule

**AC-3: Animation**
- [ ] Expansion animates smoothly with spring physics (320ms)
- [ ] Surrounding capsules reflow around expanded capsule
- [ ] Collapse animates smoothly (280ms)
- [ ] Animations maintain 60fps
- [ ] Reduced-motion preference disables animations

**AC-4: Interactions**
- [ ] Copy username/password buttons work with toast notifications
- [ ] Reveal password button fetches and shows password for 15s
- [ ] Edit and delete actions work from expanded capsule
- [ ] Favorite star toggles correctly
- [ ] Keyboard navigation works (arrows, Enter, Escape)

**AC-5: Security**
- [ ] Passwords never stored in React state (fetched on-demand)
- [ ] Fresh auth required for password reveal if outside grace window
- [ ] Clipboard auto-clears after configured time
- [ ] No passwords visible in DevTools React state

**AC-6: Accessibility**
- [ ] All capsules have proper ARIA labels
- [ ] Screen reader announces expansion state
- [ ] Keyboard navigation works completely
- [ ] Focus indicators visible
- [ ] WCAG AA contrast maintained

---

### 12. Open Questions & Decisions

**Open Questions**
1. **Quick actions on hover**: Should collapsed capsules show copy buttons on hover, or only in expanded state?
   - **Recommendation**: Show in expanded state only to avoid clutter. Hover shows subtle highlight only.

2. **Multi-select**: Should we support selecting multiple capsules for bulk delete/export?
   - **Recommendation**: Defer to later iteration. Single-item actions are sufficient for MVP.

3. **Animation on initial load**: Should capsules animate in when first loaded?
   - **Recommendation**: Yes. Stagger fade-in by 30ms per capsule (max 1s total duration).

4. **Expanded capsule width**: Should it always span 2 columns or adapt to content?
   - **Recommendation**: Always 2 columns if space available. Provides consistent expansion experience.

5. **Mobile responsiveness**: This is a desktop app, but should we optimize for portrait orientation?
   - **Recommendation**: No. HuskBox is Windows-only. Maintain minimum 860px width requirement.

**Design Decisions Made**
1. **No sidebar**: Filters moved to top bar. Cleaner, more space for grid.
2. **In-place expansion**: Apple-style spatial expansion feels more fluid than separate detail pane.
3. **Spring physics**: Provides organic, lively feel. Matches Apple's animation language.
4. **One expanded at a time**: Simplifies state management and keeps focus clear.
5. **No drag-and-drop**: Complexity doesn't justify value. Manual sorting via dropdown is sufficient.

---

### 13. References & Inspiration

**Apple Design References**
- iOS Home Screen: App icons, folder expansion
- iPadOS Widgets: Widget expansion pushing other widgets
- macOS Dock: Icon magnification and spring animations
- Apple Music: Album grid with detail expansion

**Technical References**
- [Framer Motion Layout Animations](https://www.framer.com/motion/layout-animations/)
- [CSS Grid Auto-placement](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_Grid_Layout/Auto-placement_in_CSS_Grid_Layout)
- [Web Animation Performance](https://web.dev/animations-guide/)

---

## Glossary

- **Capsule**: A rectangular card representing a single password entry
- **Grid**: The responsive CSS Grid layout containing all capsules
- **Expansion**: The animation and state where a capsule grows to show full details
- **Reflow**: The automatic rearrangement of capsules when one expands or collapses
- **Spring animation**: Physics-based animation with damping and stiffness
- **Fresh auth**: Re-authentication required before accessing sensitive data

---

*End of Requirements Document*
