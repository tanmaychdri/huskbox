// src/components/vault/ChipListRow.tsx
// Task 9 — Displays lists of URLs, apps, or tags as wrapped chips

import { Globe, AppWindow, Tag } from 'lucide-react';

interface ChipListRowProps {
  label: string;
  items: string[];
  variant?: 'url' | 'app' | 'tag';
}

const VARIANT_ICONS = {
  url: Globe,
  app: AppWindow,
  tag: Tag,
};

export function ChipListRow({ label, items, variant = 'tag' }: ChipListRowProps) {
  if (!items || items.length === 0) return null;

  const Icon = VARIANT_ICONS[variant];

  return (
    <div className="chip-list-row">
      <div className="chip-list-row__label">
        <Icon size={13} className="chip-list-row__icon" aria-hidden="true" />
        <span>{label}</span>
      </div>
      <div className="chip-list-row__chips" role="list" aria-label={label}>
        {items.map((item, i) => (
          <span
            key={i}
            className="chip-list-row__chip"
            role="listitem"
            title={item}
          >
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}
