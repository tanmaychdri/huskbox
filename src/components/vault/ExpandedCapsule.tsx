// src/components/vault/ExpandedCapsule.tsx
// Task 12 — Full detail view composing CapsuleHeader, FieldRow, PasswordFieldRow, ChipListRow, CapsuleFooter

import { motion } from 'framer-motion';
import { User } from 'lucide-react';
import { CapsuleHeader } from './CapsuleHeader';
import { CapsuleFooter } from './CapsuleFooter';
import { FieldRow } from './FieldRow';
import { PasswordFieldRow } from './PasswordFieldRow';
import { ChipListRow } from './ChipListRow';
import type { EntryListItem } from './types';

interface ExpandedCapsuleProps {
  entry: EntryListItem;
  /** Notes field from full entry (loaded lazily) */
  notes?: string;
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
}

const contentFade = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { delay: 0.12, duration: 0.15 } },
  exit: { opacity: 0, transition: { duration: 0.08 } },
};

export function ExpandedCapsule({
  entry,
  notes,
  onClose,
  onEdit,
  onDelete,
  onToggleFavorite,
  revealedPassword,
  isRevealed,
  isRevealing,
  onReveal,
  onCopy,
}: ExpandedCapsuleProps) {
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
      </div>

      {/* ── Footer ─────────────────────────────────────────────────────── */}
      <CapsuleFooter
        updatedAt={entry.updated_at}
        onEdit={onEdit}
        onDelete={onDelete}
      />
    </motion.div>
  );
}
