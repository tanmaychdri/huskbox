// src/components/vault/CapsuleCard.test.tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CapsuleCard } from './CapsuleCard';
import type { EntryListItem } from './types';

vi.mock('@/lib/tauri', () => ({
  entryReveal: vi.fn().mockResolvedValue('decrypted-password-123'),
}));

const mockEntry: EntryListItem = {
  id: 'card-entry-1',
  title: 'Slack',
  entry_type: 'login',
  username: 'alice@slack.com',
  favorite: false,
  url_patterns: ['slack.com'],
  app_patterns: [],
  tags: ['work'],
  updated_at: '2026-01-01T00:00:00Z',
};

describe('CapsuleCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders collapsed view by default with proper ARIA attributes', () => {
    const onExpand = vi.fn();
    render(
      <CapsuleCard
        entry={mockEntry}
        isExpanded={false}
        index={0}
        onExpand={onExpand}
        onCollapse={vi.fn()}
        onToggleFavorite={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    const card = screen.getByRole('article');
    expect(card.getAttribute('aria-expanded')).toBe('false');
    expect(card.getAttribute('aria-label')).toBe('Slack');
    expect(screen.getByText('Slack')).toBeDefined();
    expect(screen.getByText('alice@slack.com')).toBeDefined();
  });

  it('calls onExpand when clicked while collapsed', () => {
    const onExpand = vi.fn();
    render(
      <CapsuleCard
        entry={mockEntry}
        isExpanded={false}
        index={0}
        onExpand={onExpand}
        onCollapse={vi.fn()}
        onToggleFavorite={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('article'));
    expect(onExpand).toHaveBeenCalledTimes(1);
  });

  it('renders expanded details and screen reader announcement when isExpanded is true', async () => {
    render(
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

    const card = screen.getByRole('article');
    expect(card.getAttribute('aria-expanded')).toBe('true');

    // Screen reader announcement
    await waitFor(() => {
      const status = screen.getByRole('status');
      expect(status.textContent).toContain('Expanded details for Slack');
    });

    // Close, edit, delete buttons should be present
    expect(screen.getByLabelText('Close details')).toBeDefined();
    expect(screen.getByLabelText('Edit entry')).toBeDefined();
    expect(screen.getByLabelText('Delete entry')).toBeDefined();
  });

  it('reveals and auto-clears password locally', async () => {
    const { rerender } = render(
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

    const revealBtn = screen.getByLabelText('Reveal password');
    fireEvent.click(revealBtn);

    await waitFor(() => {
      expect(screen.getByText('decrypted-password-123')).toBeDefined();
    });

    // Collapse card: password should be cleared
    rerender(
      <CapsuleCard
        entry={mockEntry}
        isExpanded={false}
        index={0}
        onExpand={vi.fn()}
        onCollapse={vi.fn()}
        onToggleFavorite={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    // Expand again: password must not persist
    rerender(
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

    expect(screen.queryByText('decrypted-password-123')).toBeNull();
  });
});
