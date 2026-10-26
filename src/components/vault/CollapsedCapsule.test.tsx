// src/components/vault/CollapsedCapsule.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CollapsedCapsule } from './CollapsedCapsule';
import type { EntryListItem } from './types';

const mockEntry: EntryListItem = {
  id: 'test-1',
  title: 'GitHub',
  entry_type: 'login',
  username: 'octocat',
  favorite: false,
  url_patterns: ['github.com'],
  app_patterns: [],
  tags: ['work', 'dev'],
  updated_at: '2026-01-01T00:00:00Z',
};

describe('CollapsedCapsule', () => {
  it('renders entry title and username', () => {
    const onToggleFavorite = vi.fn();
    render(<CollapsedCapsule entry={mockEntry} onToggleFavorite={onToggleFavorite} />);

    expect(screen.getByText('GitHub')).toBeDefined();
    expect(screen.getByText('octocat')).toBeDefined();
  });

  it('renders entry type badge', () => {
    const onToggleFavorite = vi.fn();
    render(<CollapsedCapsule entry={mockEntry} onToggleFavorite={onToggleFavorite} />);

    expect(screen.getByText('Login')).toBeDefined();
  });

  it('calls onToggleFavorite when favorite star is clicked', () => {
    const onToggleFavorite = vi.fn();
    render(<CollapsedCapsule entry={mockEntry} onToggleFavorite={onToggleFavorite} />);

    const starBtn = screen.getByLabelText('Add to favorites');
    fireEvent.click(starBtn);

    expect(onToggleFavorite).toHaveBeenCalledTimes(1);
  });

  it('renders active star label when entry is favorited', () => {
    const favEntry = { ...mockEntry, favorite: true };
    render(<CollapsedCapsule entry={favEntry} onToggleFavorite={vi.fn()} />);

    expect(screen.getByLabelText('Remove from favorites')).toBeDefined();
  });
});
