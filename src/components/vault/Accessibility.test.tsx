// src/components/vault/Accessibility.test.tsx
// Task 28 — Automated accessibility audit with axe-core

import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import axe from 'axe-core';
import { CapsuleGrid } from './CapsuleGrid';
import { CapsuleCard } from './CapsuleCard';
import type { EntryListItem } from './types';

vi.mock('@/lib/tauri', () => ({
  entryReveal: vi.fn().mockResolvedValue('pwd'),
}));

const mockEntry: EntryListItem = {
  id: 'a11y-entry-1',
  title: 'GitHub Work',
  entry_type: 'login',
  username: 'octocat',
  favorite: false,
  url_patterns: ['github.com'],
  app_patterns: [],
  tags: ['dev'],
  updated_at: '2026-01-01T00:00:00Z',
};

describe('Accessibility Audit (axe-core)', () => {
  it('CapsuleGrid has no critical or serious accessibility violations', async () => {
    const { container } = render(
      <CapsuleGrid
        entries={[mockEntry]}
        expandedId={null}
        onExpand={vi.fn()}
        onCollapse={vi.fn()}
        onToggleFavorite={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    const results = await axe.run(container, {
      rules: {
        // In JSDOM, color-contrast cannot compute computed styles reliably
        'color-contrast': { enabled: false },
      },
    });

    const severeViolations = results.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious'
    );
    expect(severeViolations).toEqual([]);
  });

  it('Expanded CapsuleCard has no critical or serious accessibility violations', async () => {
    const { container } = render(
      <CapsuleCard
        entry={mockEntry}
        isExpanded={true}
        index={0}
        onExpand={vi.fn()}
        onCollapse={vi.fn()}
        onToggleFavorite={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    const results = await axe.run(container, {
      rules: {
        'color-contrast': { enabled: false },
      },
    });

    const severeViolations = results.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious'
    );
    expect(severeViolations).toEqual([]);
  });
});
