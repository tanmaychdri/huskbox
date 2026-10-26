# Implementation Plan: Apple-Style Grid Vault Redesign

This plan breaks down the grid vault redesign into 31 actionable tasks organized by phase.

## Tasks

- [x] 1. Create component file structure and setup hooks
  - **Description**: Set up the foundational file structure for all new grid vault components and utility hooks
  - **Dependencies**: None
  - **Acceptance Criteria**:
    - Create `src/components/vault/` directory with 10 component files
    - Create `src/hooks/` directory with 3 hook files
    - Add TypeScript interfaces file: `src/components/vault/types.ts`
    - All files have proper imports and export stubs
  - **Estimated Time**: 30 minutes

- [x] 2. Implement useResponsiveColumns hook
  - **Description**: Create a custom hook that calculates the number of grid columns based on viewport width with debounced resize handling
  - **Dependencies**: Task 1
  - **Acceptance Criteria**:
    - Returns correct column count: <900px=2, 900-1200px=3, 1200-1600px=4, >1600px=5
    - Resize events debounced at 100ms
    - Properly cleans up event listeners on unmount
    - Unit tests pass with 100% coverage
  - **Estimated Time**: 1 hour

- [x] 3. Implement useDebounce hook
  - **Description**: Create a generic debounce hook for search input and other real-time filters
  - **Dependencies**: Task 1
  - **Acceptance Criteria**:
    - Accepts value and delay parameters
    - Returns debounced value after specified delay
    - Properly cleans up timeout on unmount or value change
    - Unit tests pass with fake timers
  - **Estimated Time**: 45 minutes

- [x] 4. Extend Zustand vault store with grid state
  - **Description**: Add new state properties to support grid-specific features (expandedId, category, sort)
  - **Dependencies**: None
  - **Acceptance Criteria**:
    - Store includes expandedCapsuleId, gridCategory, gridSort
    - Actions added: setExpandedCapsule, setGridCategory, setGridSort
    - Existing state and actions remain unchanged
    - TypeScript types properly defined
  - **Estimated Time**: 30 minutes

- [x] 5. Implement VaultHeader component
  - **Description**: Create the top bar component with search input, category filter, sort dropdown, and action buttons
  - **Dependencies**: Task 1, Task 4
  - **Acceptance Criteria**:
    - Search input with debounced onChange (150ms)
    - Category filter dropdown (All, Favorites, Logins, Notes, Cards, Identities)
    - Sort dropdown (Last Used, Alphabetical, Recently Added)
    - Entry count display
    - New entry and Lock buttons
    - Sticky positioning, responsive layout
  - **Estimated Time**: 2 hours

- [x] 6. Implement CollapsedCapsule component
  - **Description**: Create the compact capsule preview showing avatar, title, username, favorite star, and entry type badge
  - **Dependencies**: Task 1
  - **Acceptance Criteria**:
    - Displays LetterAvatar (48×48px), title (2 lines), username (1 line)
    - Favorite star (top-right), entry badge (bottom-right)
    - Fixed height 140px, hover effect with shadow
    - Clicking favorite stops propagation
  - **Estimated Time**: 2 hours

- [x] 7. Implement FieldRow component
  - **Description**: Create reusable field display component with label, value, icon, and copy button
  - **Dependencies**: Task 1
  - **Acceptance Criteria**:
    - Displays label with optional icon, value or "—"
    - Copy button shows checkmark for 2s after copy
    - Supports masked prop for hiding value
    - Proper typography and spacing
  - **Estimated Time**: 1.5 hours

- [x] 8. Implement PasswordFieldRow component
  - **Description**: Create special password field with reveal/hide toggle, countdown timer, and auto-clear logic
  - **Dependencies**: Task 7
  - **Acceptance Criteria**:
    - Password masked by default, reveal button toggles
    - Countdown timer displays (15s, 14s, ...)
    - Auto-clears after 15 seconds
    - Copy button, loading state during reveal
  - **Estimated Time**: 2 hours

- [x] 9. Implement ChipListRow component
  - **Description**: Create component to display lists of URLs, apps, or tags as chips
  - **Dependencies**: Task 1
  - **Acceptance Criteria**:
    - Displays label with icon (Globe/AppWindow/Tag)
    - Renders array as wrapped chips
    - Chips are read-only with proper styling
    - 8px gap between chips
  - **Estimated Time**: 1 hour

- [x] 10. Implement CapsuleHeader component
  - **Description**: Create header section for expanded capsule with avatar, title, favorite star, and close button
  - **Dependencies**: Task 1
  - **Acceptance Criteria**:
    - LetterAvatar (64×64px), title (20px bold)
    - Favorite star toggle, close button (top-right)
    - Proper ARIA labels
  - **Estimated Time**: 1 hour

- [x] 11. Implement CapsuleFooter component
  - **Description**: Create footer section for expanded capsule with Edit/Delete buttons and last updated timestamp
  - **Dependencies**: Task 1
  - **Acceptance Criteria**:
    - Edit button with icon, Delete button (danger)
    - Last updated timestamp (relative time)
    - Proper button styling and ARIA labels
  - **Estimated Time**: 1 hour

- [x] 12. Implement ExpandedCapsule component
  - **Description**: Compose all field components into the full expanded capsule view
  - **Dependencies**: Task 7, Task 8, Task 9, Task 10, Task 11
  - **Acceptance Criteria**:
    - Displays CapsuleHeader, FieldRow, PasswordFieldRow
    - Conditionally shows ChipListRow for URLs/apps/tags, notes
    - Displays CapsuleFooter
    - Min-height 320px, max-height 80vh, scrollable
    - Padding 24px, content fades in with Framer Motion
  - **Estimated Time**: 2 hours

- [x] 13. Implement CapsuleCard component with expansion logic
  - **Description**: Create the main capsule component that switches between collapsed and expanded states with local password management
  - **Dependencies**: Task 6, Task 12
  - **Acceptance Criteria**:
    - Renders CollapsedCapsule or ExpandedCapsule based on isExpanded
    - Manages local state for revealedPassword, countdown, isRevealing
    - Clicking collapsed calls onExpand
    - Password cleared on collapse and unmount
    - Framer Motion layout animation, spring config
    - GridColumn: 'span 1' collapsed, 'span 2' expanded
    - Z-index: 1 collapsed, 10 expanded
  - **Estimated Time**: 3 hours

- [x] 14. Implement CapsuleGrid component
  - **Description**: Create the CSS Grid container that manages responsive columns and renders all CapsuleCard components
  - **Dependencies**: Task 2, Task 13
  - **Acceptance Criteria**:
    - Uses useResponsiveColumns hook
    - CSS Grid with dynamic columns, 16px gap, 24px padding
    - gridAutoFlow: 'dense' for reflow
    - CapsuleCard wrapped with React.memo
    - AnimatePresence for filtering animations
    - CSS transition: all 320ms ease-out
  - **Estimated Time**: 2 hours

- [x] 15. Refactor VaultPage to use grid layout
  - **Description**: Replace the existing 3-pane layout in VaultPage with the new CapsuleGrid system
  - **Dependencies**: Task 4, Task 5, Task 14
  - **Acceptance Criteria**:
    - Remove sidebar, entry list, detail panel
    - Add VaultHeader and CapsuleGrid
    - Implement filtering logic (search + category + sort)
    - useDebounce for search (150ms)
    - handleExpand ensures only one expanded
    - Filter/sort logic with useMemo
    - Still routes to Generator/Settings/Health
  - **Estimated Time**: 3 hours

- [x] 16. Implement keyboard navigation hook
  - **Description**: Create useKeyboardNavigation hook for 2D grid navigation with arrow keys
  - **Dependencies**: Task 1
  - **Acceptance Criteria**:
    - ArrowRight/Left: focus next/previous
    - ArrowDown/Up: focus row below/above (index ± columns)
    - Enter: expand focused capsule if collapsed
    - Escape: collapse expanded capsule
    - Handles edge cases (boundaries)
  - **Estimated Time**: 2 hours

- [x] 17. Add keyboard navigation to CapsuleGrid
  - **Description**: Integrate keyboard navigation hook into CapsuleGrid for full keyboard accessibility
  - **Dependencies**: Task 14, Task 16
  - **Acceptance Criteria**:
    - useKeyboardNavigation hook integrated
    - Each CapsuleCard has tabIndex={0} and onKeyDown
    - Focus ring visible (2px accent, 4px offset)
    - Arrow keys navigate in 2D, Enter expands, Escape collapses
    - Focus moves to close button on expansion
  - **Estimated Time**: 2 hours

- [x] 18. Add ARIA labels and screen reader support
  - **Description**: Implement full accessibility with ARIA attributes and live announcements
  - **Dependencies**: Task 13, Task 17
  - **Acceptance Criteria**:
    - CapsuleCard has role="article", aria-label, aria-expanded
    - Screen reader announces "Expanded details for {title}"
    - All buttons have proper aria-label attributes
    - Reveal, copy, close, favorite buttons labeled
  - **Estimated Time**: 2 hours

- [x] 19. Implement scroll-into-view for expanded capsules
  - **Description**: Ensure expanded capsules are fully visible by smoothly scrolling them into view
  - **Dependencies**: Task 13
  - **Acceptance Criteria**:
    - Check if fully visible on expansion
    - If partially off-screen, use scrollIntoView smooth
    - Doesn't scroll if already visible
    - Works with keyboard and mouse expansion
  - **Estimated Time**: 1 hour

- [x] 20. Add reduced motion support
  - **Description**: Respect prefers-reduced-motion preference by disabling animations
  - **Dependencies**: Task 13, Task 14
  - **Acceptance Criteria**:
    - Detect prefers-reduced-motion media query
    - When enabled, set animation duration to 0ms
    - Expansion/collapse instant, no spring
    - Grid reflow instant, content fade disabled
    - Spatial layout changes still happen
  - **Estimated Time**: 1 hour

- [x] 21. Handle edge cases (window too small, last item, single item)
  - **Description**: Implement special handling for edge cases in grid layout
  - **Dependencies**: Task 14
  - **Acceptance Criteria**:
    - Window <860px: force 2 columns
    - Expanded doesn't fit: use 1 column fallback
    - Last item in row: check 2-column span fits
    - Single item: center, expand to max-width (600px)
    - Rapid expansion: cancel first, collapse instantly
  - **Estimated Time**: 2 hours

- [x] 22. Add empty states
  - **Description**: Implement empty state components for no entries, no search results, and no favorites
  - **Dependencies**: Task 14, Task 15
  - **Acceptance Criteria**:
    - No entries: illustration + "Add your first password" + button
    - No search results: "No results found" + clear button
    - No favorites: "Star an entry to see it here"
    - Proper icons (Key, Search, Star), centered
  - **Estimated Time**: 1.5 hours

- [x] 23. Style capsules with design tokens and animations
  - **Description**: Apply all visual design specifications including colors, shadows, borders, and hover effects
  - **Dependencies**: Task 6, Task 12, Task 13
  - **Acceptance Criteria**:
    - Collapsed: bg-elev, 1px border, 16px radius, proper shadows
    - Expanded: same styling, larger shadow, no hover
    - Typography: correct font sizes and families
    - Spacing: 16px collapsed, 24px expanded padding
    - Colors: favorite star, entry badges with correct colors
    - GPU acceleration: will-change, translateZ(0)
  - **Estimated Time**: 2 hours

- [x] 24. Implement toast notifications for copy actions
  - **Description**: Show toast notifications when copying username/password with countdown timer
  - **Dependencies**: Task 7, Task 8
  - **Acceptance Criteria**:
    - Copy username → "Copied username · clears in 15s"
    - Copy password → "Copied password · clears in 15s"
    - Toast shows countdown ring/progress
    - Clipboard cleared after configured time
  - **Estimated Time**: 1 hour

- [x] 25. Write unit tests for hooks
  - **Description**: Write comprehensive unit tests for all custom hooks
  - **Dependencies**: Task 2, Task 3, Task 16
  - **Acceptance Criteria**:
    - useResponsiveColumns: column count, resize, debounce, cleanup
    - useDebounce: delay, cancel, cleanup
    - useKeyboardNavigation: arrows, enter, escape, boundaries
    - All tests pass, coverage >90%
  - **Estimated Time**: 3 hours

- [x] 26. Write unit tests for components
  - **Description**: Write unit tests for all new vault components
  - **Dependencies**: Task 6, Task 7, Task 8, Task 12, Task 13
  - **Acceptance Criteria**:
    - CollapsedCapsule: renders content, favorite, badge
    - FieldRow: renders, copy works, checkmark
    - PasswordFieldRow: masked, reveal, countdown, auto-clear
    - CapsuleCard: expand click, password clear on collapse
    - All tests pass, coverage >80%
  - **Estimated Time**: 4 hours

- [x] 27. Write integration tests for grid behavior
  - **Description**: Write integration tests for the complete grid interaction flow
  - **Dependencies**: Task 14, Task 15
  - **Acceptance Criteria**:
    - Expand → others reflow
    - Collapse → grid returns normal
    - Expand new → previous collapses
    - Search/category/sort filters work
    - Delete removes capsule
    - Keyboard navigation end-to-end
  - **Estimated Time**: 3 hours

- [x] 28. Accessibility audit with axe-core
  - **Description**: Run automated accessibility tests and fix all violations
  - **Dependencies**: Task 18
  - **Acceptance Criteria**:
    - Install @axe-core/react
    - Run audit on CapsuleGrid and expanded CapsuleCard
    - Fix all critical and serious violations
    - Document minor violations if unfixable
    - Test with keyboard-only and screen reader
  - **Estimated Time**: 2 hours

- [x] 29. Performance optimization and testing
  - **Description**: Optimize performance and verify 60fps animations with large datasets
  - **Dependencies**: Task 14, Task 23
  - **Acceptance Criteria**:
    - CapsuleCard wrapped with React.memo
    - Memoization for filtering/sorting
    - Performance test: 200 entries <100ms render
    - Performance test: 60fps expansion animation
    - Chrome DevTools profile shows no jank
    - Memory usage <200MB with 500 entries
  - **Estimated Time**: 2 hours

- [x] 30. Manual testing and polish
  - **Description**: Comprehensive manual testing and final polish of animations and interactions
  - **Dependencies**: All previous tasks
  - **Acceptance Criteria**:
    - Test at various window sizes (860-1920px)
    - Test expansion feels smooth and spring-like
    - Test password reveal/hide/countdown
    - Test all keyboard shortcuts
    - Test search/filter/sort combinations
    - Test with 1, 10, 100, 500 entries
    - Test reduced motion, screen reader
    - Verify all acceptance criteria from requirements.md
  - **Estimated Time**: 3 hours

- [x] 31. Update documentation and cleanup
  - **Description**: Update docs, remove old code, and clean up any temporary files
  - **Dependencies**: Task 30
  - **Acceptance Criteria**:
    - Update README with screenshots
    - Update UI_DESIGN.md
    - Remove old 3-pane components if unused
    - Remove unused CSS, debug logs
    - Add JSDoc comments
    - Update CHANGELOG.md
    - Verify TypeScript and ESLint clean
  - **Estimated Time**: 2 hours

## Task Dependency Graph

```mermaid
graph TD
    T1[Task 1: File Structure] --> T2[Task 2: useResponsiveColumns]
    T1 --> T3[Task 3: useDebounce]
    T1 --> T4[Task 4: Zustand Store]
    T1 --> T5[Task 5: VaultHeader]
    T1 --> T6[Task 6: CollapsedCapsule]
    T1 --> T7[Task 7: FieldRow]
    T1 --> T9[Task 9: ChipListRow]
    T1 --> T10[Task 10: CapsuleHeader]
    T1 --> T11[Task 11: CapsuleFooter]
    T1 --> T16[Task 16: useKeyboardNavigation]
    
    T4 --> T5
    T7 --> T8[Task 8: PasswordFieldRow]
    T7 --> T8
    T9 --> T12[Task 12: ExpandedCapsule]
    T10 --> T12
    T11 --> T12
    
    T6 --> T13[Task 13: CapsuleCard]
    T12 --> T13
    
    T2 --> T14[Task 14: CapsuleGrid]
    T13 --> T14
    
    T4 --> T15[Task 15: VaultPage Refactor]
    T5 --> T15
    T14 --> T15
    
    T14 --> T17[Task 17: Keyboard Nav Integration]
    T16 --> T17
    
    T13 --> T18[Task 18: ARIA Labels]
    T17 --> T18
    
    T13 --> T19[Task 19: Scroll Into View]
    
    T13 --> T20[Task 20: Reduced Motion]
    T14 --> T20
    
    T14 --> T21[Task 21: Edge Cases]
    
    T14 --> T22[Task 22: Empty States]
    T15 --> T22
    
    T6 --> T23[Task 23: Styling]
    T12 --> T23
    T13 --> T23
    
    T7 --> T24[Task 24: Toast Notifications]
    T8 --> T24
    
    T2 --> T25[Task 25: Hook Tests]
    T3 --> T25
    T16 --> T25
    
    T6 --> T26[Task 26: Component Tests]
    T7 --> T26
    T8 --> T26
    T12 --> T26
    T13 --> T26
    
    T14 --> T27[Task 27: Integration Tests]
    T15 --> T27
    
    T18 --> T28[Task 28: Accessibility Audit]
    
    T14 --> T29[Task 29: Performance]
    T23 --> T29
    
    T19 --> T30[Task 30: Manual Testing]
    T20 --> T30
    T21 --> T30
    T22 --> T30
    T23 --> T30
    T24 --> T30
    T25 --> T30
    T26 --> T30
    T27 --> T30
    T28 --> T30
    T29 --> T30
    
    T30 --> T31[Task 31: Documentation]
```

## Notes

**Critical Path**: Tasks 1 → 4 → 6 → 7 → 8 → 12 → 13 → 14 → 15 → 23 → 30 → 31

**Parallel Work Opportunities**:
- Phase 1: Tasks 2, 3, 4 can be done in parallel after Task 1
- Phase 2: Tasks 6-11 can be done in parallel after Task 1
- Phase 6: Tasks 25-28 can be done in parallel during polish

**Total Estimated Time**: 60-70 hours (1.5-2 weeks for one developer)

**Phase Breakdown**:
- Phase 1 (Foundation): Tasks 1-5 → ~5 hours
- Phase 2 (Components): Tasks 6-14 → ~18 hours
- Phase 3 (Integration): Tasks 15-17 → ~7 hours
- Phase 4 (Accessibility): Tasks 18-20 → ~5 hours
- Phase 5 (Polish): Tasks 21-24 → ~7.5 hours
- Phase 6 (Testing): Tasks 25-31 → ~19 hours

---

*Ready to begin implementation*
