# Design Document

## Introduction

This document provides the technical design for implementing the Apple-style grid vault interface specified in `requirements.md`. It defines the component architecture, state management strategy, animation system, and implementation details needed to transform the existing 3-pane vault layout into a responsive grid with smooth capsule expansion.

### Design Goals

1. **Maintainability**: Clear component boundaries, single responsibility
2. **Performance**: 60fps animations, efficient re-renders, virtual scrolling readiness
3. **Reusability**: Components composable for future features
4. **Type Safety**: Full TypeScript coverage with strict mode
5. **Testability**: Pure functions, mockable dependencies, clear data flow

---

## Overview

The redesign replaces the current 3-pane layout (Sidebar | List | Detail) with a single responsive grid of password "capsules" that expand in-place using Apple-style spring animations. When a capsule expands, surrounding capsules smoothly reflow to make space, creating a fluid, spatial interface.

### High-Level Architecture

```
VaultPage (orchestrator)
│
├── VaultHeader (top bar controls)
│   ├── SearchInput
│   ├── CategoryFilter
│   ├── SortDropdown
│   └── ActionButtons
│
└── CapsuleGrid (grid container)
    ├── GridLayout (CSS Grid wrapper)
    └── CapsuleCard[] (password entries)
        ├── CollapsedCapsule (default state)
        │   ├── LetterAvatar
        │   ├── TitlePreview
        │   └── QuickActions
        └── ExpandedCapsule (detail state)
            ├── CapsuleHeader
            ├── FieldRow[] (username, password, etc.)
            └── ActionFooter
```

### Key Design Principles

1. **Single Expanded Item**: Only one capsule can be expanded at a time, simplifying state management
2. **Security First**: Passwords never stored in global state; fetched on-demand and auto-cleared
3. **GPU-Accelerated**: Use CSS transforms and Framer Motion for 60fps animations
4. **Responsive Grid**: CSS Grid with auto-placement handles reflow automatically
5. **Accessibility Built-In**: ARIA labels, keyboard navigation, screen reader support from day one

---

## Architecture

### Component Hierarchy

```
src/pages/VaultPage.tsx (refactored)
  - State: entries, expandedId, searchQuery, category, sortBy
  - Responsibilities: Data fetching, filtering, routing
  ↓
src/components/vault/VaultHeader.tsx
  - Props: search, filters, counts, actions
  - Responsibilities: Top bar UI, user input
  ↓
src/components/vault/CapsuleGrid.tsx
  - Props: entries[], expandedId, callbacks
  - Responsibilities: Grid layout, reflow animations
  ↓
src/components/vault/CapsuleCard.tsx
  - Props: entry, isExpanded, callbacks
  - State: revealedPassword (local only)
  - Responsibilities: Expansion/collapse, password lifecycle
  ↓
src/components/vault/CollapsedCapsule.tsx
  - Props: entry, onToggleFavorite
  - Responsibilities: Compact preview UI
  ↓
src/components/vault/ExpandedCapsule.tsx
  - Props: entry, callbacks, revealedPassword
  - Responsibilities: Full detail UI, actions
```

### State Management Architecture

**Global State (Zustand)**:
```typescript
interface VaultState {
  // Core state
  status: VaultStatus;
  entries: EntryListItem[];
  settings: AppSettings | null;
  
  // Grid-specific state
  expandedCapsuleId: string | null;
  gridCategory: CategoryFilter;
  gridSort: SortOption;
  
  // Actions
  setExpandedCapsule: (id: string | null) => void;
  setGridCategory: (category: CategoryFilter) => void;
  setGridSort: (sort: SortOption) => void;
}
```

**Local Component State**:
- `CapsuleCard.revealedPassword` - Fetched password, cleared after 15s
- `CapsuleCard.revealCountdown` - Countdown timer
- `CapsuleCard.isRevealing` - Loading state for reveal action

**Why This Split?**
- **Security**: Passwords in local state ensure they're cleared on unmount
- **Performance**: Prevents entire grid re-rendering when one password is revealed
- **Lifecycle**: Password automatically cleared when capsule collapses

### Data Flow

```
1. Initial Load:
   VaultPage.fetchEntries() 
   → entriesList() (Tauri command)
   → setEntries(data)
   → CapsuleGrid receives entries
   → Renders CapsuleCard[] with React.memo

2. Expansion:
   User clicks collapsed capsule
   → CapsuleCard.onExpand(id)
   → VaultPage.setExpandedCapsuleId(id)
   → Zustand notifies CapsuleGrid
   → CapsuleCard receives isExpanded=true
   → Framer Motion triggers spring animation
   → CSS Grid reflows other capsules

3. Password Reveal:
   User clicks reveal icon
   → ExpandedCapsule.onReveal()
   → Check auth grace window
   → If needed: Show PIN/Face ID modal
   → entryReveal(id) (Tauri command)
   → Store in CapsuleCard local state
   → Start 15s countdown
   → Auto-clear after timeout

4. Search/Filter:
   User types in search
   → Debounce 150ms
   → VaultPage.setSearchQuery(query)
   → useMemo(() => filterEntries())
   → CapsuleGrid receives filtered entries
   → AnimatePresence handles fade animations
```

### Animation Architecture

**Framer Motion Layout Animations**:
- `layout` prop on CapsuleCard enables automatic position transitions
- Spring physics for expansion: damping 20, stiffness 300
- Content fade with staggered delay

**CSS Grid Auto-Placement**:
- Expanded capsule: `grid-column: span 2`
- Other capsules automatically reflow via CSS transitions
- Transition timing matches Framer Motion (320ms)

**Performance Strategy**:
- GPU-accelerated transforms: `translateY`, `scale`
- `will-change` hints on animating elements
- Limit simultaneous animations to visible capsules only
- Use `transform: translateZ(0)` to force GPU layering

---

## Components and Interfaces

### 1. VaultPage (Refactored)

**Purpose**: Top-level orchestrator managing vault state and routing.

**Interface**:
```typescript
interface VaultPageState {
  entries: EntryListItem[];
  expandedId: string | null;
  searchQuery: string;
  category: CategoryFilter;
  sortBy: SortOption;
  isLoading: boolean;
}

type CategoryFilter = "all" | "favorites" | "login" | "secure_note" | "card" | "identity";
type SortOption = "last_used" | "alphabetical" | "recently_added";
```

**Key Methods**:
```typescript
- fetchEntries(): Promise<void>
- handleExpand(id: string): void
- handleCollapse(): void
- handleSearch(query: string): void
- handleCategoryChange(category: CategoryFilter): void
- handleDelete(id: string): Promise<void>
```

**File**: `src/pages/VaultPage.tsx`

---

### 2. VaultHeader

**Purpose**: Top bar with search, filters, and action buttons.

**Interface**:
```typescript
interface VaultHeaderProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  category: CategoryFilter;
  onCategoryChange: (category: CategoryFilter) => void;
  sortBy: SortOption;
  onSortChange: (sort: SortOption) => void;
  onNewEntry: () => void;
  onLock: () => void;
  entriesCount: number;
}
```

**Styling**:
- Height: 64px
- Sticky positioning: `position: sticky; top: 0; z-index: 20;`
- Background: `var(--bg-elev)` with `border-bottom: 1px solid var(--border)`

**File**: `src/components/vault/VaultHeader.tsx`

---

### 3. CapsuleGrid

**Purpose**: CSS Grid container managing capsule layout and reflow.

**Interface**:
```typescript
interface CapsuleGridProps {
  entries: EntryListItem[];
  expandedId: string | null;
  onExpand: (id: string) => void;
  onCollapse: () => void;
  onToggleFavorite: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
}
```

**Grid Calculation**:
```typescript
const useGridColumns = (containerWidth: number): number => {
  if (containerWidth < 900) return 2;
  if (containerWidth < 1200) return 3;
  if (containerWidth < 1600) return 4;
  return 5;
};
```

**File**: `src/components/vault/CapsuleGrid.tsx`

---

### 4. CapsuleCard

**Purpose**: Individual capsule with expansion logic and password management.

**Interface**:
```typescript
interface CapsuleCardProps {
  entry: EntryListItem;
  isExpanded: boolean;
  onExpand: () => void;
  onCollapse: () => void;
  onToggleFavorite: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

interface CapsuleCardState {
  revealedPassword: string | null;
  revealCountdown: number;
  isRevealing: boolean;
}
```

**Animation Config**:
```typescript
const springConfig = {
  type: "spring",
  damping: 20,
  stiffness: 300,
  mass: 0.8,
};

const contentFadeIn = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { delay: 0.12 } },
  exit: { opacity: 0, transition: { duration: 0.08 } },
};
```

**File**: `src/components/vault/CapsuleCard.tsx`

---

### 5. CollapsedCapsule

**Purpose**: Compact capsule preview (140px height).

**Interface**:
```typescript
interface CollapsedCapsuleProps {
  entry: EntryListItem;
  onToggleFavorite: () => void;
}
```

**Layout**:
- Avatar: 48×48px (top-left)
- Title: 2 lines max, truncated
- Username: 1 line, dim color
- Favorite star: top-right corner
- Entry badge: bottom-right

**File**: `src/components/vault/CollapsedCapsule.tsx`

---

### 6. ExpandedCapsule

**Purpose**: Full detail view with all fields and actions.

**Interface**:
```typescript
interface ExpandedCapsuleProps {
  entry: EntryListItem;
  onCollapse: () => void;
  onEdit: () => void;
  onDelete: () => void;
  revealedPassword: string | null;
  onReveal: () => Promise<void>;
  onCopy: (field: string, value: string) => Promise<void>;
}
```

**Layout**:
- Header: Avatar (64×64px) + Title + Close button
- Fields: Username, Password, URLs, Apps, Tags, Notes
- Footer: Edit/Delete buttons + Last updated timestamp

**File**: `src/components/vault/ExpandedCapsule.tsx`

---

### 7. FieldRow

**Purpose**: Reusable field display with label, value, and copy button.

**Interface**:
```typescript
interface FieldRowProps {
  label: string;
  value: string | undefined;
  onCopy: () => Promise<void>;
  icon?: React.ReactNode;
  masked?: boolean;
  className?: string;
}
```

**File**: `src/components/vault/FieldRow.tsx`

---

### 8. PasswordFieldRow

**Purpose**: Special field for password with reveal/hide and countdown.

**Interface**:
```typescript
interface PasswordFieldRowProps {
  value: string | null;
  onReveal: () => Promise<void>;
  onCopy: () => Promise<void>;
  revealed: boolean;
}
```

**Auto-Hide Logic**:
```typescript
useEffect(() => {
  if (revealed && value) {
    setCountdown(15);
    const interval = setInterval(() => {
      setCountdown(prev => prev <= 1 ? 0 : prev - 1);
    }, 1000);
    return () => clearInterval(interval);
  }
}, [revealed, value]);
```

**File**: `src/components/vault/PasswordFieldRow.tsx`

---

## Data Models

### EntryListItem (Existing)

```typescript
interface EntryListItem {
  id: string;
  entry_type: "login" | "secure_note" | "card" | "identity";
  title: string;
  username?: string;
  url_patterns: string[];
  app_patterns: string[];
  tags: string[];
  favorite: boolean;
  updated_at: string;
  last_used_at?: string;
}
```

**Source**: Backend via `entriesList()` Tauri command

---

### VaultState (Extended)

```typescript
interface VaultState {
  // Existing
  status: VaultStatus;
  entries: EntryListItem[];
  settings: AppSettings | null;
  
  // New for grid
  expandedCapsuleId: string | null;
  gridCategory: CategoryFilter;
  gridSort: SortOption;
  
  // Actions
  setExpandedCapsule: (id: string | null) => void;
  setGridCategory: (category: CategoryFilter) => void;
  setGridSort: (sort: SortOption) => void;
}
```

---

### CategoryFilter (New)

```typescript
type CategoryFilter = 
  | "all"
  | "favorites"
  | "login"
  | "secure_note"
  | "card"
  | "identity";
```

---

### SortOption (New)

```typescript
type SortOption = 
  | "last_used"      // Sort by last_used_at desc
  | "alphabetical"   // Sort by title asc
  | "recently_added"; // Sort by updated_at desc
```

---

### GridDimensions (Internal)

```typescript
interface GridDimensions {
  columns: number;
  capsuleWidth: number;
  capsuleHeight: number;
  gap: number;
  padding: number;
}
```

---

## Correctness Properties

### Security Invariants

1. **Password Lifecycle**:
   - Passwords MUST NOT be stored in Zustand global state
   - Passwords MUST be cleared from component state on unmount
   - Passwords MUST auto-clear after 15 seconds
   - Passwords MUST be cleared immediately on capsule collapse

2. **Authentication**:
   - Password reveal MUST require fresh auth if outside grace window
   - Copy password MUST require fresh auth if outside grace window
   - Auth state MUST be checked before every sensitive operation

3. **State Isolation**:
   - Each CapsuleCard manages its own password state independently
   - Password state MUST NOT leak between capsules

### UI Invariants

1. **Single Expansion**:
   - At most ONE capsule can be expanded at any time
   - Clicking new capsule MUST collapse previous before expanding

2. **Animation Completion**:
   - Expansion animation MUST complete before content is fully visible
   - Collapse animation MUST hide content before capsule shrinks
   - Grid reflow MUST animate smoothly without layout shifts

3. **Keyboard Navigation**:
   - Focus MUST always be visible with 2px accent ring
   - Arrow keys MUST navigate in 2D grid pattern
   - Escape MUST collapse expanded capsule
   - Enter MUST expand focused capsule

4. **Responsive Behavior**:
   - Grid MUST adapt column count on window resize
   - Expanded capsule MUST span 2 columns if space available
   - Grid MUST remain usable at minimum width (860px)

### Data Consistency

1. **Entry List Synchronization**:
   - Deleting entry MUST remove it from both backend and UI state
   - Creating entry MUST refresh the entry list
   - Toggling favorite MUST update both UI and backend

2. **Search/Filter Consistency**:
   - Filtered entries MUST match search query and category
   - Sort order MUST be preserved after filtering
   - Empty results MUST display appropriate empty state

---

## Error Handling

### Password Reveal Errors

**Error**: Backend returns error on `entryReveal(id)`

**Handling**:
```typescript
try {
  const password = await entryReveal(entry.id);
  setRevealedPassword(password);
} catch (error) {
  showToast({
    type: 'error',
    title: 'Could not reveal password',
    message: 'Try unlocking with your master password',
  });
  // Keep capsule expanded, allow retry
}
```

---

### Delete Errors

**Error**: Backend returns error on `entryDelete(id)`

**Handling**:
```typescript
try {
  await entryDelete(entryId);
  setExpandedCapsuleId(null);
  fetchEntries(); // Refresh list
  showToast({ type: 'success', title: 'Password deleted' });
} catch (error) {
  showToast({ 
    type: 'error', 
    title: 'Failed to delete password',
    message: 'Try again or check vault permissions',
  });
  // Capsule remains in grid, user can retry
}
```

---

### Copy Errors

**Error**: Clipboard API throws exception

**Handling**:
```typescript
try {
  await navigator.clipboard.writeText(value);
  copyToast(field, 15);
} catch (error) {
  showToast({
    type: 'error',
    title: 'Clipboard access denied',
    message: 'Check browser permissions',
  });
}
```

---

### Animation Errors

**Error**: Browser doesn't support `prefers-reduced-motion`

**Handling**:
```typescript
const prefersReducedMotion = 
  window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;

const springConfig = prefersReducedMotion
  ? { duration: 0 } // Instant transitions
  : { type: 'spring', damping: 20, stiffness: 300 };
```

---

### Empty States

**State**: No entries match current filter

**Handling**:
```tsx
{filteredEntries.length === 0 && (
  <EmptyState
    icon={getEmptyIcon(category, searchQuery)}
    title={getEmptyTitle(category, searchQuery)}
    message={getEmptyMessage(category, searchQuery)}
    action={getEmptyAction(category, searchQuery)}
  />
)}
```

**Examples**:
- Search with no results → "No results found" + Clear search button
- Favorites with no items → "Star an entry to see it here"
- All with no items → "Add your first password" + Add button

---

## Testing Strategy

### Unit Tests

**Component Tests** (Vitest + React Testing Library):

```typescript
// CapsuleCard.test.tsx
describe('CapsuleCard', () => {
  it('expands on click when collapsed', () => {
    const onExpand = vi.fn();
    render(<CapsuleCard isExpanded={false} onExpand={onExpand} />);
    fireEvent.click(screen.getByRole('article'));
    expect(onExpand).toHaveBeenCalled();
  });
  
  it('clears password on collapse', async () => {
    const { rerender } = render(
      <CapsuleCard isExpanded={true} />
    );
    // Reveal password
    fireEvent.click(screen.getByLabelText('Reveal password'));
    await waitFor(() => expect(screen.getByText('secret123')).toBeInTheDocument());
    
    // Collapse
    rerender(<CapsuleCard isExpanded={false} />);
    expect(screen.queryByText('secret123')).not.toBeInTheDocument();
  });
  
  it('auto-clears password after 15 seconds', async () => {
    vi.useFakeTimers();
    render(<CapsuleCard isExpanded={true} />);
    
    // Reveal
    fireEvent.click(screen.getByLabelText('Reveal password'));
    expect(screen.getByText('secret123')).toBeInTheDocument();
    
    // Fast-forward 15 seconds
    vi.advanceTimersByTime(15000);
    await waitFor(() => {
      expect(screen.queryByText('secret123')).not.toBeInTheDocument();
    });
    
    vi.useRealTimers();
  });
});
```

**Hook Tests**:
```typescript
// useResponsiveColumns.test.ts
describe('useResponsiveColumns', () => {
  it('returns 2 columns for width < 900', () => {
    window.innerWidth = 860;
    const { result } = renderHook(() => useResponsiveColumns());
    expect(result.current).toBe(2);
  });
  
  it('returns 5 columns for width > 1600', () => {
    window.innerWidth = 1920;
    const { result } = renderHook(() => useResponsiveColumns());
    expect(result.current).toBe(5);
  });
});
```

---

### Integration Tests

**Grid Behavior**:
```typescript
describe('CapsuleGrid Integration', () => {
  it('expands capsule and reflows others', async () => {
    const entries = generateMockEntries(10);
    render(<CapsuleGrid entries={entries} />);
    
    // Click first capsule
    const firstCapsule = screen.getAllByRole('article')[0];
    fireEvent.click(firstCapsule);
    
    // Check expansion
    await waitFor(() => {
      expect(firstCapsule).toHaveStyle({ gridColumn: 'span 2' });
    });
    
    // Check others reflowed
    const otherCapsules = screen.getAllByRole('article').slice(1);
    otherCapsules.forEach(capsule => {
      expect(capsule).toHaveStyle({ gridColumn: 'span 1' });
    });
  });
  
  it('collapses previous when expanding new', async () => {
    const entries = generateMockEntries(10);
    render(<CapsuleGrid entries={entries} />);
    
    // Expand first
    fireEvent.click(screen.getAllByRole('article')[0]);
    await waitFor(() => {
      expect(screen.getAllByRole('article')[0]).toHaveAttribute('aria-expanded', 'true');
    });
    
    // Expand second
    fireEvent.click(screen.getAllByRole('article')[1]);
    await waitFor(() => {
      expect(screen.getAllByRole('article')[0]).toHaveAttribute('aria-expanded', 'false');
      expect(screen.getAllByRole('article')[1]).toHaveAttribute('aria-expanded', 'true');
    });
  });
});
```

---

### Performance Tests

**Render Performance**:
```typescript
describe('Performance', () => {
  it('renders 200 entries in < 100ms', () => {
    const entries = generateMockEntries(200);
    const start = performance.now();
    render(<CapsuleGrid entries={entries} />);
    const end = performance.now();
    expect(end - start).toBeLessThan(100);
  });
  
  it('maintains 60fps during expansion', async () => {
    const entries = generateMockEntries(50);
    render(<CapsuleGrid entries={entries} />);
    
    let fps = 0;
    const measureFPS = () => {
      let lastTime = performance.now();
      let frames = 0;
      
      const loop = () => {
        const now = performance.now();
        frames++;
        if (now - lastTime >= 1000) {
          fps = frames;
          frames = 0;
          lastTime = now;
        }
        requestAnimationFrame(loop);
      };
      loop();
    };
    
    measureFPS();
    fireEvent.click(screen.getAllByRole('article')[0]);
    
    await waitFor(() => {
      expect(fps).toBeGreaterThanOrEqual(58); // Allow 2fps margin
    });
  });
});
```

---

### Accessibility Tests

**Keyboard Navigation**:
```typescript
describe('Accessibility', () => {
  it('navigates with arrow keys', () => {
    const entries = generateMockEntries(10);
    render(<CapsuleGrid entries={entries} />);
    
    const capsules = screen.getAllByRole('article');
    capsules[0].focus();
    
    // Arrow right
    fireEvent.keyDown(capsules[0], { key: 'ArrowRight' });
    expect(capsules[1]).toHaveFocus();
    
    // Arrow down (move to next row)
    fireEvent.keyDown(capsules[1], { key: 'ArrowDown' });
    expect(capsules[4]).toHaveFocus(); // Assuming 3 columns
  });
  
  it('announces expansion to screen reader', async () => {
    render(<CapsuleCard entry={mockEntry} />);
    
    fireEvent.click(screen.getByRole('article'));
    
    await waitFor(() => {
      const announcement = screen.getByRole('status');
      expect(announcement).toHaveTextContent('Expanded details for GitHub');
    });
  });
  
  it('passes axe accessibility audit', async () => {
    const { container } = render(<CapsuleGrid entries={mockEntries} />);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });
});
```

---

### Manual Testing Checklist

- [ ] Grid adapts to window resize smoothly
- [ ] Expansion animation feels spring-like (not linear)
- [ ] Only one capsule expanded at a time
- [ ] Password auto-hides after 15 seconds with countdown
- [ ] Arrow keys navigate in 2D grid pattern
- [ ] Enter expands focused capsule
- [ ] Escape collapses expanded capsule
- [ ] Screen reader announces "Expanded details for [Title]"
- [ ] Copy actions show toast with "Copied · clears in 15s"
- [ ] Delete requires confirmation dialog
- [ ] Search filters in real-time with smooth fade
- [ ] Empty states display correct message and CTA
- [ ] Reduced motion disables animations
- [ ] Focus ring visible at all times (2px accent)
- [ ] Works at minimum width (860px)
- [ ] Handles 200+ entries without lag

---

## Implementation Plan

### Phase 1: Foundation (2-3 days)
1. Create new component files in `src/components/vault/`
2. Implement VaultHeader with search/filter/sort
3. Build CapsuleGrid with responsive column logic
4. Implement basic CapsuleCard with collapsed state only
5. Wire up data flow from VaultPage

**Deliverable**: Grid displays all entries in collapsed state with working filters

---

### Phase 2: Expansion Mechanics (2-3 days)
1. Implement expansion state management in VaultPage
2. Add ExpandedCapsule component with all fields
3. Implement single-expansion constraint
4. Add close triggers (click outside, Escape, close button)
5. Test expansion/collapse flow

**Deliverable**: Capsules expand/collapse without animation

---

### Phase 3: Animation & Polish (2-3 days)
1. Integrate Framer Motion layout animations
2. Implement spring physics for expansion
3. Add content fade-in/fade-out with delays
4. Test grid reflow with CSS transitions
5. Optimize performance (memoization, will-change)

**Deliverable**: Smooth 60fps animations with Apple-quality feel

---

### Phase 4: Security & Interactions (2 days)
1. Implement PasswordFieldRow with reveal/hide
2. Add auto-clear countdown logic
3. Integrate existing auth flow (PIN/Face ID)
4. Implement copy actions with toast notifications
5. Test password lifecycle (reveal → countdown → auto-clear)

**Deliverable**: Secure password handling matching existing security model

---

### Phase 5: Accessibility & Edge Cases (1-2 days)
1. Add ARIA labels and roles
2. Implement keyboard navigation (arrows, Enter, Escape)
3. Add screen reader announcements
4. Implement scroll-into-view for expanded capsules
5. Handle edge cases (last item, single item, window too small)
6. Test with screen reader (NVDA/JAWS)

**Deliverable**: WCAG AA compliant, fully keyboard-accessible

---

### Phase 6: Testing & Refinement (1-2 days)
1. Write unit tests for all components
2. Write integration tests for grid behavior
3. Performance testing with 200+ entries
4. Accessibility audit with axe-core
5. Fix bugs and polish animations
6. User testing and feedback

**Deliverable**: Production-ready grid vault with > 80% test coverage

---

## Migration Strategy

### Approach: Feature Flag

Add environment variable to toggle between layouts:

```typescript
const USE_GRID_LAYOUT = import.meta.env.VITE_ENABLE_GRID_VAULT === 'true';

export function VaultPage() {
  return USE_GRID_LAYOUT ? <GridVault /> : <ThreePaneVault />;
}
```

### Steps

1. **Development**: Build grid vault with flag disabled
2. **Testing**: Enable flag in development for testing
3. **Beta**: Enable flag for internal testing
4. **Release**: Enable flag by default, keep old code as fallback
5. **Cleanup**: After 2 weeks, remove old code if no issues

### Rollback Plan

If critical issues found:
1. Set `VITE_ENABLE_GRID_VAULT=false` in environment
2. Redeploy with old layout
3. Fix issues in grid vault
4. Re-enable feature flag

---

## Open Questions

1. **Virtual scrolling threshold**: Enable at 300+ entries? (Recommend: Yes)
2. **Context menu**: Radix DropdownMenu or custom? (Recommend: Radix)
3. **Bulk selection**: Include in MVP or defer? (Recommend: Defer to v2)
4. **Expanded capsule width**: Fixed 600px or adaptive? (Recommend: Fixed 600px)
5. **Stagger animation on load**: Fade in capsules progressively? (Recommend: Yes, 30ms stagger)

---

## Success Criteria

**Performance**:
- [ ] Render 200 entries in < 100ms
- [ ] Expansion animation 320ms ± 20ms
- [ ] 60fps during animations
- [ ] Zero layout shifts after initial render

**User Experience**:
- [ ] Time to access password < 2 clicks
- [ ] Animations feel delightful, not distracting
- [ ] Visual scanning faster than 3-pane layout

**Code Quality**:
- [ ] TypeScript strict mode with 0 errors
- [ ] Test coverage > 80%
- [ ] Accessibility audit passes (axe-core)
- [ ] Zero console errors or warnings

---

*End of Design Document*
