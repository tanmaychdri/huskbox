// src/components/vault/FieldRow.tsx
// Task 7 — Reusable field display: label, value, icon, copy button

import { useState } from 'react';
import { Copy, Check } from 'lucide-react';

interface FieldRowProps {
  label: string;
  value: string | undefined;
  onCopy: () => Promise<void>;
  icon?: React.ReactNode;
  masked?: boolean;
  className?: string;
}

export function FieldRow({ label, value, onCopy, icon, masked = false, className = '' }: FieldRowProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!value) return;
    await onCopy();
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={`field-row ${className}`}>
      <div className="field-row__label">
        {icon && <span className="field-row__icon" aria-hidden="true">{icon}</span>}
        <span>{label}</span>
      </div>
      <div className="field-row__value-wrap">
        <span className={`field-row__value${masked ? ' field-row__value--masked' : ''}`}>
          {value ? (masked ? '••••••••••' : value) : <span className="field-row__empty">—</span>}
        </span>
        {value && (
          <button
            className="field-row__copy-btn"
            onClick={handleCopy}
            aria-label={copied ? 'Copied!' : `Copy ${label}`}
            title={copied ? 'Copied!' : `Copy ${label}`}
            disabled={copied}
          >
            {copied
              ? <Check size={14} className="field-row__copy-check" aria-hidden="true" />
              : <Copy size={14} aria-hidden="true" />
            }
          </button>
        )}
      </div>
    </div>
  );
}
