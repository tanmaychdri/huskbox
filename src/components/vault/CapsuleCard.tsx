// src/components/vault/CapsuleCard.tsx
// Task 13 — Main capsule: switches between collapsed/expanded states, manages password lifecycle

import { useState, useEffect, useCallback, useRef, memo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CollapsedCapsule } from './CollapsedCapsule';
import { ExpandedCapsule } from './ExpandedCapsule';
import type { EntryListItem } from './types';
import {
  entryReveal,
  entryGetFull,
  entryGetHistory,
  entryRevealHistory,
  entryRestoreHistory,
  type PasswordHistoryItem,
} from '@/lib/tauri';
import { copyWithAutoClear } from '@/lib/clipboard';
import { useVaultStore } from '@/stores/vault';
import { useToast } from '@/components/Toast';

// ── Animation config ──────────────────────────────────────────────────────────

const springConfig = {
  type: 'spring' as const,
  damping: 20,
  stiffness: 300,
  mass: 0.8,
};

const REVEAL_DURATION_SECS = 15;

// ── Props ─────────────────────────────────────────────────────────────────────

interface CapsuleCardProps {
  entry: EntryListItem;
  isExpanded: boolean;
  onExpand: () => void;
  onCollapse: () => void;
  onToggleFavorite: () => void;
  onEdit: () => void;
  onDelete: () => void;
  /** Index in the grid (for a11y / keyboard nav) */
  index: number;
  /** Current number of grid columns (prevents span-2 overflow on 1-col viewports) */
  columns?: number;
  onKeyDown?: (e: React.KeyboardEvent, index: number) => void;
}

// Compute how many 140px grid rows an expanded card should span so neighboring
// collapsed cards densely pack alongside it with zero dead vertical space.
function getExpandedRowSpan(entry: EntryListItem): number {
  const chipSections =
    (entry.url_patterns.length > 0 ? 1 : 0) +
    (entry.app_patterns.length > 0 ? 1 : 0) +
    (entry.tags.length > 0 ? 1 : 0);

  return chipSections >= 1 ? 3 : 2;
}

// ── Safe optional toast hook (keeps isolated unit tests rendering cleanly) ───
function useOptionalToast() {
  try {
    return useToast();
  } catch {
    return null;
  }
}

// ── Component ─────────────────────────────────────────────────────────────────

function CapsuleCardInner({
  entry,
  isExpanded,
  onExpand,
  onCollapse,
  onToggleFavorite,
  onEdit,
  onDelete,
  index,
  columns = 2,
  onKeyDown,
}: CapsuleCardProps) {
  const toast = useOptionalToast();
  const clearSecs = useVaultStore((s) => s.settings?.clipboard_clear_secs ?? 15);

  // ── Security-critical local state: passwords NEVER in global store ─────────
  const [revealedPassword, setRevealedPassword] = useState<string | null>(null);
  const [isRevealing, setIsRevealing] = useState(false);
  const [notes, setNotes] = useState<string | undefined>(undefined);
  const [history, setHistory] = useState<PasswordHistoryItem[]>([]);
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  // ── Load decrypted notes & password history lazily when expanded ──────────
  useEffect(() => {
    if (!isExpanded) {
      clearRevealedPassword();
      setNotes(undefined);
      setHistory([]);
      return;
    }

    let cancelled = false;
    entryGetFull?.(entry.id)
      ?.then((full) => {
        if (!cancelled && full?.notes) {
          setNotes(full.notes);
        }
      })
      .catch(() => {
        // Non-fatal if full entry lookup fails
      });

    if (entry.entry_type === 'login') {
      entryGetHistory?.(entry.id)
        ?.then((items) => {
          if (!cancelled && Array.isArray(items)) {
            setHistory(items);
          }
        })
        .catch(() => {
          // Non-fatal
        });
    }

    return () => {
      cancelled = true;
    };
  }, [isExpanded, entry.id, entry.entry_type]);

  useEffect(() => {
    return () => clearRevealedPassword();
  }, []);

  // ── Scroll into view and focus close button when expanded ─────────────────
  useEffect(() => {
    if (isExpanded && cardRef.current) {
      cardRef.current.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      const timer = setTimeout(() => {
        const closeBtn = cardRef.current?.querySelector('.capsule-header__close') as HTMLElement | null;
        closeBtn?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isExpanded]);

  // ── Helpers ───────────────────────────────────────────────────────────────

  function clearRevealedPassword() {
    if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    setRevealedPassword(null);
    setIsRevealing(false);
  }

  const handleReveal = useCallback(async () => {
    if (revealedPassword !== null) {
      clearRevealedPassword();
      return;
    }

    setIsRevealing(true);
    try {
      const pwd = await entryReveal(entry.id);
      setRevealedPassword(pwd);
      if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
      revealTimerRef.current = setTimeout(() => {
        setRevealedPassword(null);
      }, REVEAL_DURATION_SECS * 1000);
    } catch (err) {
      console.error('Failed to reveal password:', err);
      toast?.showToast({ type: 'error', title: 'Failed to reveal password' });
    } finally {
      setIsRevealing(false);
    }
  }, [entry.id, revealedPassword, toast]);

  const handleCopy = useCallback(async (field: string, value: string) => {
    try {
      let textToCopy = value;
      if (field === 'password' && !textToCopy) {
        textToCopy = await entryReveal(entry.id);
      }
      if (!textToCopy) return;
      await copyWithAutoClear(textToCopy, clearSecs);
      const label = field.charAt(0).toUpperCase() + field.slice(1);
      if (clearSecs > 0) {
        toast?.copyToast(label, clearSecs);
      } else {
        toast?.showToast({ type: 'success', title: `${label} copied` });
      }
    } catch (err) {
      console.error('Clipboard write failed:', err);
      toast?.showToast({ type: 'error', title: 'Clipboard write failed' });
    }
  }, [entry.id, clearSecs, toast]);

  const handleRevealHistory = useCallback(async (historyId: number): Promise<string> => {
    return entryRevealHistory(entry.id, historyId);
  }, [entry.id]);

  const handleRestoreHistory = useCallback(async (historyId: number) => {
    try {
      await entryRestoreHistory(entry.id, historyId);
      setRevealedPassword(null);
      const updated = await entryGetHistory(entry.id);
      setHistory(updated);
      toast?.showToast({ type: 'success', title: 'Previous password restored' });
    } catch {
      toast?.showToast({ type: 'error', title: 'Failed to restore password' });
    }
  }, [entry.id, toast]);

  const handleFavStar = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    onToggleFavorite();
  }, [onToggleFavorite]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (onKeyDown) {
      onKeyDown(e, index);
    }
    if ((e.key === 'Enter' || e.key === ' ') && !isExpanded) {
      e.preventDefault();
      onExpand();
    } else if (e.key === 'Escape' && isExpanded) {
      e.preventDefault();
      onCollapse();
    }
  }, [onKeyDown, index, isExpanded, onExpand, onCollapse]);

  // ── Render ────────────────────────────────────────────────────────────────

  const colSpan = isExpanded ? (columns >= 2 ? 2 : 1) : 1;
  const rowSpan = isExpanded ? getExpandedRowSpan(entry) : 1;

  return (
    <motion.div
      ref={cardRef}
      className={`capsule-card${isExpanded ? ' capsule-card--expanded' : ''}`}
      layout
      transition={springConfig}
      style={{
        gridColumn: `span ${colSpan}`,
        gridRow: `span ${rowSpan}`,
        height: '100%',
        zIndex: isExpanded ? 10 : 1,
        willChange: 'transform',
        transform: 'translateZ(0)',
      }}
      role="article"
      aria-label={entry.title}
      aria-expanded={isExpanded}
      tabIndex={0}
      data-index={index}
      onKeyDown={handleKeyDown}
      onClick={!isExpanded ? onExpand : undefined}
    >
      {/* Screen reader live announcement */}
      {isExpanded && (
        <div role="status" aria-live="polite" className="sr-only">
          Expanded details for {entry.title}
        </div>
      )}

      <AnimatePresence mode="wait" initial={false}>
        {isExpanded ? (
          <ExpandedCapsule
            key="expanded"
            entry={entry}
            notes={notes}
            history={history}
            revealedPassword={revealedPassword}
            isRevealed={revealedPassword !== null}
            isRevealing={isRevealing}
            onReveal={handleReveal}
            onCopy={handleCopy}
            onRevealHistory={handleRevealHistory}
            onRestoreHistory={handleRestoreHistory}
            onClose={onCollapse}
            onEdit={onEdit}
            onDelete={onDelete}
            onToggleFavorite={onToggleFavorite}
          />
        ) : (
          <CollapsedCapsule
            key="collapsed"
            entry={entry}
            onToggleFavorite={handleFavStar}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// Memoized to avoid re-renders when other capsules change
export const CapsuleCard = memo(CapsuleCardInner);
