// src/components/vault/FieldRow.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { FieldRow } from './FieldRow';

describe('FieldRow', () => {
  it('renders label and value', () => {
    render(<FieldRow label="Username" value="alice@example.com" onCopy={vi.fn()} />);

    expect(screen.getByText('Username')).toBeDefined();
    expect(screen.getByText('alice@example.com')).toBeDefined();
  });

  it('renders masked bullets when masked is true', () => {
    render(<FieldRow label="PIN" value="1234" masked={true} onCopy={vi.fn()} />);

    expect(screen.getByText('••••••••••')).toBeDefined();
  });

  it('renders dash placeholder when value is empty', () => {
    render(<FieldRow label="Notes" value={undefined} onCopy={vi.fn()} />);

    expect(screen.getByText('—')).toBeDefined();
  });

  it('triggers onCopy and displays copied state on click', async () => {
    const onCopy = vi.fn().mockResolvedValue(undefined);
    render(<FieldRow label="Username" value="alice" onCopy={onCopy} />);

    const copyBtn = screen.getByLabelText('Copy Username');
    fireEvent.click(copyBtn);

    expect(onCopy).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(screen.getByLabelText('Copied!')).toBeDefined();
    });
  });
});
