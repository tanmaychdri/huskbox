// src/components/vault/CapsuleFooter.tsx
// Task 11 — Footer: Edit/Delete buttons and last updated timestamp

import { Pencil, Trash2 } from 'lucide-react';

interface CapsuleFooterProps {
  updatedAt: string;
  onEdit?: () => void;
  onDelete?: () => void;
}

function formatRelativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60_000);
  const hours = Math.floor(diff / 3_600_000);
  const days = Math.floor(diff / 86_400_000);

  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function CapsuleFooter({ updatedAt, onEdit, onDelete }: CapsuleFooterProps) {
  return (
    <footer className="capsule-footer">
      <span className="capsule-footer__timestamp" title={new Date(updatedAt).toLocaleString()}>
        Updated {formatRelativeTime(updatedAt)}
      </span>
      {(onEdit || onDelete) && (
        <div className="capsule-footer__actions">
          {onEdit && (
            <button
              id="capsule-edit-btn"
              className="hb-btn hb-btn-secondary capsule-footer__btn"
              onClick={onEdit}
              aria-label="Edit entry"
            >
              <Pencil size={14} aria-hidden="true" />
              <span>Edit</span>
            </button>
          )}
          {onDelete && (
            <button
              id="capsule-delete-btn"
              className="hb-btn hb-btn-danger capsule-footer__btn"
              onClick={onDelete}
              aria-label="Delete entry"
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Delete</span>
            </button>
          )}
        </div>
      )}
    </footer>
  );
}
