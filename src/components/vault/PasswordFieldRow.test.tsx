// src/components/vault/PasswordFieldRow.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PasswordFieldRow } from './PasswordFieldRow';

describe('PasswordFieldRow', () => {
  it('renders masked bullets when not revealed', () => {
    render(
      <PasswordFieldRow
        value={null}
        revealed={false}
        onReveal={vi.fn()}
        onCopy={vi.fn()}
      />
    );

    expect(screen.getByText('••••••••••')).toBeDefined();
    expect(screen.getByLabelText('Reveal password')).toBeDefined();
  });

  it('calls onReveal when the reveal toggle button is clicked', () => {
    const onReveal = vi.fn().mockResolvedValue(undefined);
    render(
      <PasswordFieldRow
        value={null}
        revealed={false}
        onReveal={onReveal}
        onCopy={vi.fn()}
      />
    );

    fireEvent.click(screen.getByLabelText('Reveal password'));
    expect(onReveal).toHaveBeenCalledTimes(1);
  });

  it('renders plaintext password and countdown ring when revealed', () => {
    render(
      <PasswordFieldRow
        value="supersecret123"
        revealed={true}
        onReveal={vi.fn()}
        onCopy={vi.fn()}
        revealDuration={15}
      />
    );

    expect(screen.getByText('supersecret123')).toBeDefined();
    expect(screen.getByLabelText('Hide password')).toBeDefined();
    expect(screen.getByText('15')).toBeDefined();
  });

  it('copies password when copy button clicked in revealed state', async () => {
    const onCopy = vi.fn().mockResolvedValue(undefined);
    render(
      <PasswordFieldRow
        value="secretPass"
        revealed={true}
        onReveal={vi.fn()}
        onCopy={onCopy}
      />
    );

    const copyBtn = screen.getByLabelText('Copy password');
    fireEvent.click(copyBtn);

    expect(onCopy).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(screen.getByLabelText('Copied!')).toBeDefined();
    });
  });

  it('disables reveal toggle while isRevealing is true', () => {
    render(
      <PasswordFieldRow
        value={null}
        revealed={false}
        isRevealing={true}
        onReveal={vi.fn()}
        onCopy={vi.fn()}
      />
    );

    const btn = screen.getByRole('button', { name: /reveal password/i });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
  });
});
