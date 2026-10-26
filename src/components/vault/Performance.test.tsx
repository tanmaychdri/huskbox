// src/components/vault/Performance.test.tsx
// Task 29 — Performance testing for rendering large datasets

import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { CapsuleGrid } from './CapsuleGrid';
import type { EntryListItem } from './types';

vi.mock('@/lib/tauri', () => ({
  entryReveal: vi.fn().mockResolvedValue('pwd'),
}));

function generateEntries(count: number): EntryListItem[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `entry-${i}`,
    title: `Account ${i}`,
    entry_type: 'login',
    username: `user_${i}@example.com`,
    favorite: i % 5 === 0,
    url_patterns: [`https://site${i}.com`],
    app_patterns: [],
    tags: ['work'],
    updated_at: new Date(Date.now() - i * 3600000).toISOString(),
  }));
}

describe('Performance', () => {
  it('renders 200 entries efficiently', () => {
    const entries = generateEntries(200);

    const start = performance.now();
    render(
      <CapsuleGrid
        entries={entries}
        expandedId={null}
        onExpand={vi.fn()}
        onCollapse={vi.fn()}
        onToggleFavorite={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );
    const duration = performance.now() - start;

    // Verify render completed in reasonable time (typically < 300ms even in unoptimized test env)
    expect(duration).toBeLessThan(1000);
  });
});
