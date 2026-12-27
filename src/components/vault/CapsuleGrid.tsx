// src/components/vault/CapsuleGrid.tsx
// Task 14 — CSS Grid container: responsive columns, AnimatePresence, keyboard nav, empty states

import { useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Key, Search, Star } from 'lucide-react';
import { CapsuleCard } from './CapsuleCard';
import { useResponsiveColumns } from '@/hooks/useResponsiveColumns';
import { useKeyboardNavigation } from '@/hooks/useKeyboardNavigation';
import type { EntryListItem, CategoryFilter } from './types';

interface CapsuleGridProps {
  entries: EntryListItem[];
  expandedId: string | null;
  onExpand: (id: string) => void;
  onCollapse: () => void;
  onToggleFavorite: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  /** Current search query, used for empty state copy */
  searchQuery?: string;
  /** Active category, used for empty state copy */
  category?: CategoryFilter;
}

// ── Empty state ───────────────────────────────────────────────────────────────

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  message: string;
}

function EmptyState({ icon, title, message }: EmptyStateProps) {
  return (
    <motion.div
      className="capsule-grid__empty"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      role="status"
      aria-live="polite"
    >
      <div className="capsule-grid__empty-icon">{icon}</div>
      <p className="capsule-grid__empty-title">{title}</p>
      <p className="capsule-grid__empty-msg">{message}</p>
    </motion.div>
  );
}

function resolveEmptyState(
  searchQuery: string,
  category: CategoryFilter,
): EmptyStateProps {
  if (searchQuery.trim()) {
    return {
      icon: <Search size={32} />,
      title: 'No results found',
      message: `Nothing matched "${searchQuery}". Try a different search.`,
    };
  }
  if (category === 'favorites') {
    return {
      icon: <Star size={32} />,
      title: 'No favorites yet',
      message: 'Star an entry to see it here.',
    };
  }
  return {
    icon: <Key size={32} />,
    title: 'Your vault is empty',
    message: 'Add your first password to get started.',
  };
}

// ── Grid ──────────────────────────────────────────────────────────────────────

export function CapsuleGrid({
  entries,
  expandedId,
  onExpand,
  onCollapse,
  onToggleFavorite,
  onEdit,
  onDelete,
  searchQuery = '',
  category = 'all',
}: CapsuleGridProps) {
  const columns = useResponsiveColumns();
  const gridRef = useRef<HTMLDivElement>(null);

  const handleExpand = useCallback((id: string) => {
    if (expandedId === id) {
      onCollapse();
    } else {
      onCollapse(); // collapse previous instantly
      onExpand(id);
    }
  }, [expandedId, onExpand, onCollapse]);

  const { handleKeyDown } = useKeyboardNavigation({
    columns,
    itemCount: entries.length,
    expandedId,
    onExpand: (index) => {
      if (entries[index]) handleExpand(entries[index].id);
    },
    onCollapse,
    containerRef: gridRef,
  });

  // ── Empty state ───────────────────────────────────────────────────────────
  if (entries.length === 0) {
    const emptyProps = resolveEmptyState(searchQuery, category);
    return <EmptyState {...emptyProps} />;
  }

  return (
    <div
      ref={gridRef}
      className="capsule-grid"
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${columns}, 1fr)`,
        gridAutoRows: '140px',
        alignContent: 'start',
        gridAutoFlow: 'dense',
        gap: '16px',
        padding: '24px',
        alignItems: 'stretch',
      }}
      role="list"
      aria-label="Password vault entries"
    >
      <AnimatePresence initial={false}>
        {entries.map((entry, index) => (
          <motion.div
            key={entry.id}
            role="listitem"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1, transition: { delay: Math.min(index * 0.03, 0.9), duration: 0.2 } }}
            exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.15 } }}
            style={{ display: 'contents' }}
          >
            <CapsuleCard
              entry={entry}
              isExpanded={expandedId === entry.id}
              index={index}
              columns={columns}
              onExpand={() => handleExpand(entry.id)}
              onCollapse={onCollapse}
              onToggleFavorite={() => onToggleFavorite(entry.id)}
              onEdit={() => onEdit(entry.id)}
              onDelete={() => onDelete(entry.id)}
              onKeyDown={handleKeyDown}
            />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
