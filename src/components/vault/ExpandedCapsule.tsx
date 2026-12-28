// src/components/vault/ExpandedCapsule.tsx
// Task 12 — Full detail view composing CapsuleHeader, FieldRow, PasswordFieldRow, ChipListRow, History, CapsuleFooter

import { useState } from 'react';
import { motion } from 'framer-motion';
import { User, History, Eye, EyeOff, RotateCcw, ChevronDown, ChevronUp } from 'lucide-react';
import { CapsuleHeader } from './CapsuleHeader';
import { CapsuleFooter } from './CapsuleFooter';
import { FieldRow } from './FieldRow';
import { PasswordFieldRow } from './PasswordFieldRow';
import { ChipListRow } from './ChipListRow';
import type { EntryListItem } from './types';
import type { PasswordHistoryItem } from '@/lib/tauri';

interface ExpandedCapsuleProps {
  entry: EntryListItem;
  /** Notes field from full entry (loaded lazily) */
  notes?: string;
  /** Password history metadata (loaded lazily for logins) */
  history?: PasswordHistoryItem[];
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onToggleFavorite: () => void;
  /** Revealed password string or null */
  revealedPassword: string | null;
  /** Whether password is currently shown */
  isRevealed: boolean;
  /** Whether reveal is loading */
  isRevealing: boolean;
  /** Toggle reveal (will call Tauri entryReveal or clear) */
  onReveal: () => Promise<void>;
  /** Copy a specific field value to clipboard */
  onCopy: (field: string, value: string) => Promise<void>;
  /** Reveal a historical password on demand */
  onRevealHistory?: (historyId: number) => Promise<string>;
  /** Restore a historical password */
  onRestoreHistory?: (historyId: number) => Promise<void>;
}

const contentFade = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { delay: 0.12, duration: 0.15 } },
  exit: { opacity: 0, transition: { duration: 0.08 } },
};

export function ExpandedCapsule({
  entry,
  notes,
  history = [],
  onClose,
  onEdit,
  onDelete,
  onToggleFavorite,
  revealedPassword,
  isRevealed,
  isRevealing,
  onReveal,
  onCopy,
  onRevealHistory,
  onRestoreHistory,
}: ExpandedCapsuleProps) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [revealedHistoryId, setRevealedHistoryId] = useState<number | null>(null);
  const [revealedHistoryValue, setRevealedHistoryValue] = useState<string | null>(null);

  const handleToggleHistoryReveal = async (historyId: number) => {
    if (revealedHistoryId === historyId) {
      setRevealedHistoryId(null);
      setRevealedHistoryValue(null);
      return;
    }
    if (!onRevealHistory) return;
    try {
      const pw = await onRevealHistory(historyId);
      setRevealedHistoryId(historyId);
      setRevealedHistoryValue(pw);
    } catch {
      // Non-fatal
    }
  };

  return (
    <motion.div
      className="expanded-capsule"
      {...contentFade}
      role="region"
      aria-label={`Details for ${entry.title}`}
    >
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <CapsuleHeader
        entry={entry}
        onClose={onClose}
        onToggleFavorite={onToggleFavorite}
        onEdit={onEdit}
        onDelete={onDelete}
      />

      {/* ── Fields ─────────────────────────────────────────────────────── */}
      <div className="expanded-capsule__fields">
        {/* Username */}
        {entry.entry_type !== 'secure_note' && (
          <FieldRow
            label="Username"
            value={entry.username}
            icon={<User size={13} />}
            onCopy={() => onCopy('username', entry.username ?? '')}
          />
        )}

        {/* Password */}
        {entry.entry_type === 'login' && (
          <PasswordFieldRow
            value={revealedPassword}
            revealed={isRevealed}
            isRevealing={isRevealing}
            onReveal={onReveal}
            onCopy={() => onCopy('password', revealedPassword ?? '')}
          />
        )}

        {/* Notes */}
        {notes && (
          <FieldRow
            label="Notes"
            value={notes}
            onCopy={() => onCopy('notes', notes)}
          />
        )}

        {/* URL patterns */}
        {entry.url_patterns.length > 0 && (
          <ChipListRow label="URLs" items={entry.url_patterns} variant="url" />
        )}

        {/* App patterns */}
        {entry.app_patterns.length > 0 && (
          <ChipListRow label="Apps" items={entry.app_patterns} variant="app" />
        )}

        {/* Tags */}
        {entry.tags.length > 0 && (
          <ChipListRow label="Tags" items={entry.tags} variant="tag" />
        )}

        {/* Password History */}
        {history.length > 0 && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 overflow-hidden">
            <button
              type="button"
              onClick={() => {
                setHistoryOpen((prev) => !prev);
                setRevealedHistoryId(null);
                setRevealedHistoryValue(null);
              }}
              className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-medium text-[var(--text-dim)] hover:text-[var(--text)] transition cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <History size={13} aria-hidden="true" />
                <span>Password History ({history.length})</span>
              </span>
              {historyOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
            {historyOpen && (
              <div className="border-t border-[var(--border)]/60 divide-y divide-[var(--border)]/40">
                {history.map((item) => {
                  const isItemRevealed = revealedHistoryId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-mono text-[var(--text)] truncate">
                          {isItemRevealed ? revealedHistoryValue : '••••••••••••'}
                        </div>
                        <div className="text-[10px] text-[var(--text-dim)]">
                          {new Date(item.changed_at).toLocaleString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {onRevealHistory && (
                          <button
                            type="button"
                            onClick={() => void handleToggleHistoryReveal(item.id)}
                            className="p-1.5 rounded-md text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] cursor-pointer"
                            aria-label={isItemRevealed ? 'Hide previous password' : 'Reveal previous password'}
                            title={isItemRevealed ? 'Hide' : 'Reveal'}
                          >
                            {isItemRevealed ? <EyeOff size={13} /> : <Eye size={13} />}
                          </button>
                        )}
                        {onRestoreHistory && (
                          <button
                            type="button"
                            onClick={() => {
                              setRevealedHistoryId(null);
                              setRevealedHistoryValue(null);
                              void onRestoreHistory(item.id);
                            }}
                            className="p-1.5 rounded-md text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] cursor-pointer"
                            aria-label="Restore previous password"
                            title="Restore this password"
                          >
                            <RotateCcw size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Footer ─────────────────────────────────────────────────────── */}
      <CapsuleFooter updatedAt={entry.updated_at} />
    </motion.div>
  );
}
