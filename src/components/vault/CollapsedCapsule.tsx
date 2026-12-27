// src/components/vault/CollapsedCapsule.tsx
// Task 6 — Compact capsule preview: avatar, title, username, favorite star, type badge

import { Star } from 'lucide-react';
import { LetterAvatar } from '@/components/LetterAvatar';
import type { EntryListItem } from './types';

interface CollapsedCapsuleProps {
  entry: EntryListItem;
  onToggleFavorite: (e: React.MouseEvent) => void;
}

const BADGE_COLORS: Record<EntryListItem['entry_type'], string> = {
  login: 'var(--text)',
  secure_note: 'var(--text-dim)',
  card: 'var(--text)',
  identity: 'var(--text-dim)',
};

const BADGE_LABELS: Record<EntryListItem['entry_type'], string> = {
  login: 'Login',
  secure_note: 'Note',
  card: 'Card',
  identity: 'Identity',
};

export function CollapsedCapsule({ entry, onToggleFavorite }: CollapsedCapsuleProps) {
  return (
    <div className="collapsed-capsule">
      {/* ── Favorite star (top-right) ──────────────────────────────────── */}
      <button
        className={`collapsed-capsule__star${entry.favorite ? ' collapsed-capsule__star--active' : ''}`}
        onClick={onToggleFavorite}
        aria-label={entry.favorite ? 'Remove from favorites' : 'Add to favorites'}
        title={entry.favorite ? 'Remove from favorites' : 'Add to favorites'}
      >
        <Star
          size={14}
          fill={entry.favorite ? 'var(--text)' : 'none'}
          stroke={entry.favorite ? 'var(--text)' : 'var(--text-dim)'}
          aria-hidden="true"
        />
      </button>

      {/* ── Main content ──────────────────────────────────────────────── */}
      <div className="collapsed-capsule__body">
        <LetterAvatar
          title={entry.title}
          urls={entry.url_patterns}
          apps={entry.app_patterns}
          tags={entry.tags}
          size="lg"
        />
        <div className="collapsed-capsule__text">
          <p className="collapsed-capsule__title">{entry.title}</p>
          {entry.username && (
            <p className="collapsed-capsule__username">{entry.username}</p>
          )}
        </div>
      </div>

      {/* ── Entry type badge (bottom-right) ───────────────────────────── */}
      <span
        className="collapsed-capsule__badge"
        style={{ color: BADGE_COLORS[entry.entry_type] }}
        aria-label={`Type: ${BADGE_LABELS[entry.entry_type]}`}
      >
        {BADGE_LABELS[entry.entry_type]}
      </span>
    </div>
  );
}
