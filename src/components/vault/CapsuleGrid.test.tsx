// src/components/vault/CapsuleGrid.test.tsx
// Task 27 — Integration tests for grid behavior: expansion, reflow, empty states, keyboard navigation

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CapsuleGrid } from './CapsuleGrid';
import type { EntryListItem } from './types';

vi.mock('@/lib/tauri', () => ({
  entryReveal: vi.fn().mockResolvedValue('pwd'),
}));

const mockEntries: EntryListItem[] = [
  {
    id: 'entry-1',
    title: 'Apple',
    entry_type: 'login',
    username: 'apple@example.com',
    favorite: true,
    url_patterns: ['apple.com'],
    app_patterns: [],
    tags: ['work'],
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'entry-2',
    title: 'GitHub',
    entry_type: 'login',
    username: 'octocat',
    favorite: false,
    url_patterns: ['github.com'],
    app_patterns: [],
    tags: ['dev'],
    updated_at: '2026-01-02T00:00:00Z',
  },
  {
    id: 'entry-3',
    title: 'Google',
    entry_type: 'login',
    username: 'googleuser',
    favorite: false,
    url_patterns: ['google.com'],
    app_patterns: [],
    tags: [],
    updated_at: '2026-01-03T00:00:00Z',
  },
];

describe('CapsuleGrid Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders empty state when entries is empty', () => {
    render(
      <CapsuleGrid
        entries={[]}
        expandedId={null}
        onExpand={vi.fn()}
        onCollapse={vi.fn()}
        onToggleFavorite={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    expect(screen.getByText('Your vault is empty')).toBeDefined();
    expect(screen.getByText('Add your first password to get started.')).toBeDefined();
  });

  it('renders search empty state when no search matches found', () => {
    render(
      <CapsuleGrid
        entries={[]}
        expandedId={null}
        onExpand={vi.fn()}
        onCollapse={vi.fn()}
        onToggleFavorite={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        searchQuery="nonexistent"
      />
    );

    expect(screen.getByText('No results found')).toBeDefined();
    expect(screen.getByText(/Nothing matched "nonexistent"/)).toBeDefined();
  });

  it('renders favorites empty state when favorites category is empty', () => {
    render(
      <CapsuleGrid
        entries={[]}
        expandedId={null}
        onExpand={vi.fn()}
        onCollapse={vi.fn()}
        onToggleFavorite={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        category="favorites"
      />
    );

    expect(screen.getByText('No favorites yet')).toBeDefined();
    expect(screen.getByText('Star an entry to see it here.')).toBeDefined();
  });

  it('renders all entries as articles', () => {
    render(
      <CapsuleGrid
        entries={mockEntries}
        expandedId={null}
        onExpand={vi.fn()}
        onCollapse={vi.fn()}
        onToggleFavorite={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    const articles = screen.getAllByRole('article');
    expect(articles.length).toBe(3);
    expect(screen.getByText('Apple')).toBeDefined();
    expect(screen.getByText('GitHub')).toBeDefined();
    expect(screen.getByText('Google')).toBeDefined();
  });

  it('calls onExpand when a capsule is clicked', () => {
    const onExpand = vi.fn();
    render(
      <CapsuleGrid
        entries={mockEntries}
        expandedId={null}
        onExpand={onExpand}
        onCollapse={vi.fn()}
        onToggleFavorite={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    const articles = screen.getAllByRole('article');
    fireEvent.click(articles[0]);

    expect(onExpand).toHaveBeenCalledWith('entry-1');
  });

  it('collapses when clicking the currently expanded capsule', () => {
    const onCollapse = vi.fn();
    render(
      <CapsuleGrid
        entries={mockEntries}
        expandedId="entry-1"
        onExpand={vi.fn()}
        onCollapse={onCollapse}
        onToggleFavorite={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    const closeBtn = screen.getByLabelText('Close details');
    fireEvent.click(closeBtn);

    expect(onCollapse).toHaveBeenCalled();
  });

  it('navigates with arrow keys between capsules', () => {
    render(
      <CapsuleGrid
        entries={mockEntries}
        expandedId={null}
        onExpand={vi.fn()}
        onCollapse={vi.fn()}
        onToggleFavorite={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    const articles = screen.getAllByRole('article');
    articles[0].focus();
    expect(document.activeElement).toBe(articles[0]);

    // Navigate right
    fireEvent.keyDown(articles[0], { key: 'ArrowRight' });
    expect(document.activeElement).toBe(articles[1]);

    // Navigate right again
    fireEvent.keyDown(articles[1], { key: 'ArrowRight' });
    expect(document.activeElement).toBe(articles[2]);

    // Navigate left back to 1
    fireEvent.keyDown(articles[2], { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(articles[1]);
  });
});
