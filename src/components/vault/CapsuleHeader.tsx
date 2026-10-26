// src/components/vault/CapsuleHeader.tsx
// Task 10 — Header section for expanded capsule: avatar, title, favorite star, close button

import { Star, X } from 'lucide-react';
import { LetterAvatar } from '@/components/LetterAvatar';
import type { EntryListItem } from './types';

interface CapsuleHeaderProps {
  entry: EntryListItem;
  onClose: () => void;
  onToggleFavorite: () => void;
}

export function CapsuleHeader({ entry, onClose, onToggleFavorite }: CapsuleHeaderProps) {
  return (
    <div className="capsule-header">
      {/* ── Close button (top-right) ───────────────────────────────────── */}
      <button
        className="capsule-header__close"
        onClick={onClose}
        aria-label="Close details"
        title="Close"
      >
        <X size={16} aria-hidden="true" />
      </button>

      {/* ── Avatar + title ────────────────────────────────────────────── */}
      <div className="capsule-header__identity">
        <LetterAvatar title={entry.title} size="xl" />
        <div className="capsule-header__title-wrap">
          <h2 className="capsule-header__title">{entry.title}</h2>
          <button
            className={`capsule-header__fav${entry.favorite ? ' capsule-header__fav--active' : ''}`}
            onClick={onToggleFavorite}
            aria-label={entry.favorite ? 'Remove from favorites' : 'Add to favorites'}
            aria-pressed={entry.favorite}
          >
            <Star
              size={16}
              fill={entry.favorite ? 'var(--text)' : 'none'}
              stroke={entry.favorite ? 'var(--text)' : 'var(--text-dim)'}
              aria-hidden="true"
            />
            <span>{entry.favorite ? 'Favorited' : 'Favorite'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
