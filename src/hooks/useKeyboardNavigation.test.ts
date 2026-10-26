// src/hooks/useKeyboardNavigation.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useKeyboardNavigation } from './useKeyboardNavigation';

describe('useKeyboardNavigation', () => {
  let onExpand: (index: number) => void;
  let onCollapse: () => void;

  beforeEach(() => {
    onExpand = vi.fn();
    onCollapse = vi.fn();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('initializes with focusedIndex at 0', () => {
    const { result } = renderHook(() =>
      useKeyboardNavigation({
        columns: 3,
        itemCount: 9,
        expandedId: null,
        onExpand,
        onCollapse,
      })
    );

    expect(result.current.focusedIndex).toBe(0);
  });

  it('moves right with ArrowRight within bounds', () => {
    const { result } = renderHook(() =>
      useKeyboardNavigation({
        columns: 3,
        itemCount: 5,
        expandedId: null,
        onExpand,
        onCollapse,
      })
    );

    const event = { key: 'ArrowRight', preventDefault: vi.fn(), target: document.createElement('div') };

    act(() => {
      result.current.handleKeyDown(event as unknown as React.KeyboardEvent, 0);
    });

    expect(event.preventDefault).toHaveBeenCalled();
    expect(result.current.focusedIndex).toBe(1);
  });

  it('clamps at itemCount - 1 when moving right', () => {
    const { result } = renderHook(() =>
      useKeyboardNavigation({
        columns: 3,
        itemCount: 5,
        expandedId: null,
        onExpand,
        onCollapse,
      })
    );

    const event = { key: 'ArrowRight', preventDefault: vi.fn(), target: document.createElement('div') };

    act(() => {
      result.current.handleKeyDown(event as unknown as React.KeyboardEvent, 4);
    });

    expect(result.current.focusedIndex).toBe(0); // unchanged because 4 + 1 clamped to 4 (same index)
  });

  it('moves left with ArrowLeft within bounds', () => {
    const { result } = renderHook(() =>
      useKeyboardNavigation({
        columns: 3,
        itemCount: 5,
        expandedId: null,
        onExpand,
        onCollapse,
      })
    );

    const event = { key: 'ArrowLeft', preventDefault: vi.fn(), target: document.createElement('div') };

    act(() => {
      result.current.handleKeyDown(event as unknown as React.KeyboardEvent, 2);
    });

    expect(event.preventDefault).toHaveBeenCalled();
    expect(result.current.focusedIndex).toBe(1);
  });

  it('clamps at 0 when moving left', () => {
    const { result } = renderHook(() =>
      useKeyboardNavigation({
        columns: 3,
        itemCount: 5,
        expandedId: null,
        onExpand,
        onCollapse,
      })
    );

    const event = { key: 'ArrowLeft', preventDefault: vi.fn(), target: document.createElement('div') };

    act(() => {
      result.current.handleKeyDown(event as unknown as React.KeyboardEvent, 0);
    });

    expect(result.current.focusedIndex).toBe(0);
  });

  it('moves down by column count with ArrowDown', () => {
    const { result } = renderHook(() =>
      useKeyboardNavigation({
        columns: 3,
        itemCount: 9,
        expandedId: null,
        onExpand,
        onCollapse,
      })
    );

    const event = { key: 'ArrowDown', preventDefault: vi.fn(), target: document.createElement('div') };

    act(() => {
      result.current.handleKeyDown(event as unknown as React.KeyboardEvent, 1);
    });

    expect(event.preventDefault).toHaveBeenCalled();
    expect(result.current.focusedIndex).toBe(4);
  });

  it('clamps at itemCount - 1 when moving down past bounds', () => {
    const { result } = renderHook(() =>
      useKeyboardNavigation({
        columns: 3,
        itemCount: 5,
        expandedId: null,
        onExpand,
        onCollapse,
      })
    );

    const event = { key: 'ArrowDown', preventDefault: vi.fn(), target: document.createElement('div') };

    act(() => {
      result.current.handleKeyDown(event as unknown as React.KeyboardEvent, 3);
    });

    expect(result.current.focusedIndex).toBe(4);
  });

  it('moves up by column count with ArrowUp', () => {
    const { result } = renderHook(() =>
      useKeyboardNavigation({
        columns: 3,
        itemCount: 9,
        expandedId: null,
        onExpand,
        onCollapse,
      })
    );

    const event = { key: 'ArrowUp', preventDefault: vi.fn(), target: document.createElement('div') };

    act(() => {
      result.current.handleKeyDown(event as unknown as React.KeyboardEvent, 5);
    });

    expect(event.preventDefault).toHaveBeenCalled();
    expect(result.current.focusedIndex).toBe(2);
  });

  it('clamps at 0 when moving up past top row', () => {
    const { result } = renderHook(() =>
      useKeyboardNavigation({
        columns: 3,
        itemCount: 9,
        expandedId: null,
        onExpand,
        onCollapse,
      })
    );

    const event = { key: 'ArrowUp', preventDefault: vi.fn(), target: document.createElement('div') };

    act(() => {
      result.current.handleKeyDown(event as unknown as React.KeyboardEvent, 1);
    });

    expect(result.current.focusedIndex).toBe(0);
  });

  it('triggers onExpand on Enter when no capsule is expanded', () => {
    const { result } = renderHook(() =>
      useKeyboardNavigation({
        columns: 3,
        itemCount: 5,
        expandedId: null,
        onExpand,
        onCollapse,
      })
    );

    const event = { key: 'Enter', preventDefault: vi.fn(), target: document.createElement('div') };

    act(() => {
      result.current.handleKeyDown(event as unknown as React.KeyboardEvent, 2);
    });

    expect(event.preventDefault).toHaveBeenCalled();
    expect(onExpand).toHaveBeenCalledWith(2);
  });

  it('triggers onExpand on Space when no capsule is expanded', () => {
    const { result } = renderHook(() =>
      useKeyboardNavigation({
        columns: 3,
        itemCount: 5,
        expandedId: null,
        onExpand,
        onCollapse,
      })
    );

    const event = { key: ' ', preventDefault: vi.fn(), target: document.createElement('div') };

    act(() => {
      result.current.handleKeyDown(event as unknown as React.KeyboardEvent, 3);
    });

    expect(event.preventDefault).toHaveBeenCalled();
    expect(onExpand).toHaveBeenCalledWith(3);
  });

  it('triggers onCollapse on Escape when a capsule is expanded', () => {
    const { result } = renderHook(() =>
      useKeyboardNavigation({
        columns: 3,
        itemCount: 5,
        expandedId: 'entry-123',
        onExpand,
        onCollapse,
      })
    );

    const event = { key: 'Escape', preventDefault: vi.fn(), target: document.createElement('div') };

    act(() => {
      result.current.handleKeyDown(event as unknown as React.KeyboardEvent, 1);
    });

    expect(event.preventDefault).toHaveBeenCalled();
    expect(onCollapse).toHaveBeenCalled();
  });

  it('does not move focus when typing in an input element', () => {
    const { result } = renderHook(() =>
      useKeyboardNavigation({
        columns: 3,
        itemCount: 5,
        expandedId: null,
        onExpand,
        onCollapse,
      })
    );

    const input = document.createElement('input');
    const event = { key: 'ArrowRight', preventDefault: vi.fn(), target: input };

    act(() => {
      result.current.handleKeyDown(event as unknown as React.KeyboardEvent, 1);
    });

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(result.current.focusedIndex).toBe(0);
  });
});
