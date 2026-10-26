import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDebounce } from './useDebounce';

describe('useDebounce', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllTimers();
  });

  describe('initial value', () => {
    it('returns initial value immediately', () => {
      const { result } = renderHook(() => useDebounce('initial', 150));
      expect(result.current).toBe('initial');
    });

    it('returns initial number value immediately', () => {
      const { result } = renderHook(() => useDebounce(42, 150));
      expect(result.current).toBe(42);
    });

    it('returns initial object value immediately', () => {
      const initialObj = { name: 'test', value: 123 };
      const { result } = renderHook(() => useDebounce(initialObj, 150));
      expect(result.current).toBe(initialObj);
    });

    it('returns initial array value immediately', () => {
      const initialArray = [1, 2, 3];
      const { result } = renderHook(() => useDebounce(initialArray, 150));
      expect(result.current).toEqual(initialArray);
    });

    it('returns initial null value immediately', () => {
      const { result } = renderHook(() => useDebounce(null, 150));
      expect(result.current).toBe(null);
    });

    it('returns initial undefined value immediately', () => {
      const { result } = renderHook(() => useDebounce(undefined, 150));
      expect(result.current).toBe(undefined);
    });
  });

  describe('value updates after delay', () => {
    it('updates value after specified delay', () => {
      const { result, rerender } = renderHook(
        ({ value, delay }) => useDebounce(value, delay),
        { initialProps: { value: 'initial', delay: 150 } }
      );

      expect(result.current).toBe('initial');

      // Change value
      act(() => {
        rerender({ value: 'updated', delay: 150 });
      });

      // Value should not update immediately
      expect(result.current).toBe('initial');

      // Advance time by delay
      act(() => {
        vi.advanceTimersByTime(150);
      });

      // Value should now be updated
      expect(result.current).toBe('updated');
    });

    it('updates string value after 150ms delay', () => {
      const { result, rerender } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: 'first' } }
      );

      rerender({ value: 'second' });

      act(() => {
        vi.advanceTimersByTime(149);
      });
      expect(result.current).toBe('first');

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(result.current).toBe('second');
    });

    it('updates number value after custom delay', () => {
      const { result, rerender } = renderHook(
        ({ value, delay }) => useDebounce(value, delay),
        { initialProps: { value: 100, delay: 500 } }
      );

      rerender({ value: 200, delay: 500 });

      act(() => {
        vi.advanceTimersByTime(499);
      });
      expect(result.current).toBe(100);

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(result.current).toBe(200);
    });

    it('handles rapid value changes', () => {
      const { result, rerender } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: 'a' } }
      );

      // Change value multiple times rapidly
      act(() => {
        rerender({ value: 'b' });
      });
      act(() => {
        vi.advanceTimersByTime(50);
      });

      act(() => {
        rerender({ value: 'c' });
      });
      act(() => {
        vi.advanceTimersByTime(50);
      });

      act(() => {
        rerender({ value: 'd' });
      });

      // Should still have original value
      expect(result.current).toBe('a');

      // Complete the debounce for the last value
      act(() => {
        vi.advanceTimersByTime(150);
      });

      // Should now have the last value
      expect(result.current).toBe('d');
    });

    it('updates object value correctly', () => {
      const obj1 = { id: 1, name: 'first' };
      const obj2 = { id: 2, name: 'second' };
      
      const { result, rerender } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: obj1 } }
      );

      expect(result.current).toBe(obj1);

      rerender({ value: obj2 });

      act(() => {
        vi.advanceTimersByTime(150);
      });

      expect(result.current).toBe(obj2);
      expect(result.current).toEqual({ id: 2, name: 'second' });
    });
  });

  describe('timeout cleanup on value change', () => {
    it('clears previous timeout when value changes', () => {
      const { result, rerender } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: 'first' } }
      );

      // First change
      rerender({ value: 'second' });

      act(() => {
        vi.advanceTimersByTime(100);
      });

      // Second change before first timeout completes
      rerender({ value: 'third' });

      act(() => {
        vi.advanceTimersByTime(100);
      });

      // Should still have original value
      expect(result.current).toBe('first');

      // Complete the second timeout
      act(() => {
        vi.advanceTimersByTime(50);
      });

      // Should have the latest value, not 'second'
      expect(result.current).toBe('third');
    });

    it('restarts timer on each value change', () => {
      const { result, rerender } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: 1 } }
      );

      // Change 1
      act(() => {
        rerender({ value: 2 });
      });
      act(() => {
        vi.advanceTimersByTime(100);
      });

      // Change 2 (before first completes)
      act(() => {
        rerender({ value: 3 });
      });
      act(() => {
        vi.advanceTimersByTime(100);
      });

      // Change 3 (before second completes)
      act(() => {
        rerender({ value: 4 });
      });
      act(() => {
        vi.advanceTimersByTime(150);
      });

      // Should have the last value
      expect(result.current).toBe(4);
    });

    it('handles many rapid changes correctly', () => {
      const { result, rerender } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: 'a' } }
      );

      // Simulate typing rapidly
      const values = ['ab', 'abc', 'abcd', 'abcde', 'abcdef'];
      
      act(() => {
        values.forEach((val, _index) => {
          rerender({ value: val });
          vi.advanceTimersByTime(30); // Less than delay
        });
      });

      // Should still have original value
      expect(result.current).toBe('a');

      // Complete the final debounce
      act(() => {
        vi.advanceTimersByTime(150);
      });

      // Should have the last value
      expect(result.current).toBe('abcdef');
    });
  });

  describe('timeout cleanup on unmount', () => {
    it('clears timeout when unmounted', () => {
      const clearTimeoutSpy = vi.spyOn(global, 'clearTimeout');

      const { rerender, unmount } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: 'initial' } }
      );

      rerender({ value: 'updated' });

      const callsBefore = clearTimeoutSpy.mock.calls.length;

      unmount();

      // Should have called clearTimeout (at least once more after unmount)
      expect(clearTimeoutSpy.mock.calls.length).toBeGreaterThan(callsBefore);

      clearTimeoutSpy.mockRestore();
    });

    it('does not update value after unmount', () => {
      const { result, rerender, unmount } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: 'initial' } }
      );

      rerender({ value: 'updated' });

      unmount();

      // Advance time after unmount
      act(() => {
        vi.advanceTimersByTime(150);
      });

      // Should still have the initial value (no state update after unmount)
      expect(result.current).toBe('initial');
    });

    it('does not throw error when advancing timers after unmount', () => {
      const { rerender, unmount } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: 'test' } }
      );

      rerender({ value: 'updated' });

      unmount();

      // Should not throw any errors
      expect(() => {
        act(() => {
          vi.advanceTimersByTime(150);
        });
      }).not.toThrow();
    });

    it('cleans up multiple pending timeouts on unmount', () => {
      const { rerender, unmount } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: 1 } }
      );

      // Create multiple pending timeouts
      act(() => {
        rerender({ value: 2 });
        vi.advanceTimersByTime(50);
        rerender({ value: 3 });
        vi.advanceTimersByTime(50);
        rerender({ value: 4 });
      });

      // Should not throw on unmount
      expect(() => {
        unmount();
      }).not.toThrow();

      // Should not throw when advancing timers
      expect(() => {
        act(() => {
          vi.advanceTimersByTime(150);
        });
      }).not.toThrow();
    });
  });

  describe('delay parameter changes', () => {
    it('uses new delay when delay parameter changes', () => {
      const { result, rerender } = renderHook(
        ({ value, delay }) => useDebounce(value, delay),
        { initialProps: { value: 'test', delay: 150 } }
      );

      // Change both value and delay
      rerender({ value: 'updated', delay: 300 });

      act(() => {
        vi.advanceTimersByTime(150);
      });

      // Should not update yet (new delay is 300ms)
      expect(result.current).toBe('test');

      act(() => {
        vi.advanceTimersByTime(150);
      });

      // Should now be updated
      expect(result.current).toBe('updated');
    });

    it('resets timeout when delay changes', () => {
      const { result, rerender } = renderHook(
        ({ value, delay }) => useDebounce(value, delay),
        { initialProps: { value: 'initial', delay: 150 } }
      );

      rerender({ value: 'updated', delay: 150 });

      act(() => {
        vi.advanceTimersByTime(100);
      });

      // Change delay before timeout completes
      rerender({ value: 'updated', delay: 200 });

      act(() => {
        vi.advanceTimersByTime(100);
      });

      // Should still have original value (timeout was reset)
      expect(result.current).toBe('initial');

      act(() => {
        vi.advanceTimersByTime(100);
      });

      // Should now be updated
      expect(result.current).toBe('updated');
    });

    it('handles zero delay', () => {
      const { result, rerender } = renderHook(
        ({ value, delay }) => useDebounce(value, delay),
        { initialProps: { value: 'initial', delay: 0 } }
      );

      rerender({ value: 'updated', delay: 0 });

      act(() => {
        vi.advanceTimersByTime(0);
      });

      // Should update immediately with zero delay
      expect(result.current).toBe('updated');
    });
  });

  describe('works with different types', () => {
    it('works with string values', () => {
      const { result, rerender } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: 'hello' } }
      );

      rerender({ value: 'world' });

      act(() => {
        vi.advanceTimersByTime(150);
      });

      expect(result.current).toBe('world');
    });

    it('works with number values', () => {
      const { result, rerender } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: 0 } }
      );

      rerender({ value: 42 });

      act(() => {
        vi.advanceTimersByTime(150);
      });

      expect(result.current).toBe(42);
    });

    it('works with boolean values', () => {
      const { result, rerender } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: false } }
      );

      rerender({ value: true });

      act(() => {
        vi.advanceTimersByTime(150);
      });

      expect(result.current).toBe(true);
    });

    it('works with object values', () => {
      const obj1 = { id: 1, data: { nested: 'value1' } };
      const obj2 = { id: 2, data: { nested: 'value2' } };

      const { result, rerender } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: obj1 } }
      );

      rerender({ value: obj2 });

      act(() => {
        vi.advanceTimersByTime(150);
      });

      expect(result.current).toEqual(obj2);
    });

    it('works with array values', () => {
      const { result, rerender } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: [1, 2, 3] } }
      );

      rerender({ value: [4, 5, 6] });

      act(() => {
        vi.advanceTimersByTime(150);
      });

      expect(result.current).toEqual([4, 5, 6]);
    });

    it('works with null and undefined', () => {
      const { result, rerender } = renderHook(
        ({ value }) => useDebounce<string | null | undefined>(value, 150),
        { initialProps: { value: 'initial' } }
      );

      rerender({ value: null as unknown as string });

      act(() => {
        vi.advanceTimersByTime(150);
      });

      expect(result.current).toBe(null);

      rerender({ value: undefined as unknown as string });

      act(() => {
        vi.advanceTimersByTime(150);
      });

      expect(result.current).toBe(undefined);
    });

    it('works with Date objects', () => {
      const date1 = new Date('2024-01-01');
      const date2 = new Date('2024-12-31');

      const { result, rerender } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: date1 } }
      );

      rerender({ value: date2 });

      act(() => {
        vi.advanceTimersByTime(150);
      });

      expect(result.current).toBe(date2);
    });

    it('works with complex nested objects', () => {
      const complex1 = {
        user: { name: 'Alice', age: 30, tags: ['admin', 'user'] },
        settings: { theme: 'dark', notifications: true }
      };

      const complex2 = {
        user: { name: 'Bob', age: 25, tags: ['user'] },
        settings: { theme: 'light', notifications: false }
      };

      const { result, rerender } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: complex1 } }
      );

      rerender({ value: complex2 });

      act(() => {
        vi.advanceTimersByTime(150);
      });

      expect(result.current).toEqual(complex2);
    });
  });

  describe('real-world use cases', () => {
    it('simulates search input typing', () => {
      const { result, rerender } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: '' } }
      );

      // User types "search query"
      const typing = ['s', 'se', 'sea', 'sear', 'searc', 'search', 'search ', 'search q', 'search qu', 'search que', 'search quer', 'search query'];
      
      act(() => {
        typing.forEach(text => {
          rerender({ value: text });
          vi.advanceTimersByTime(50); // 50ms between keystrokes
        });
      });

      // Should still have empty string
      expect(result.current).toBe('');

      // Wait for debounce to complete
      act(() => {
        vi.advanceTimersByTime(150);
      });

      // Should have final search query
      expect(result.current).toBe('search query');
    });

    it('simulates filter dropdown changes', () => {
      type Filter = 'all' | 'active' | 'completed';

      const { result, rerender } = renderHook(
        ({ value }) => useDebounce<Filter>(value, 150),
        { initialProps: { value: 'all' as Filter } }
      );

      rerender({ value: 'active' });

      act(() => {
        vi.advanceTimersByTime(150);
      });

      expect(result.current).toBe('active');
    });

    it('simulates slider value changes', () => {
      const { result, rerender } = renderHook(
        ({ value }) => useDebounce(value, 150),
        { initialProps: { value: 50 } }
      );

      // Simulate dragging slider
      act(() => {
        [55, 60, 65, 70, 75].forEach(val => {
          rerender({ value: val });
          vi.advanceTimersByTime(20);
        });
      });

      // Should still be at 50
      expect(result.current).toBe(50);

      // Complete debounce
      act(() => {
        vi.advanceTimersByTime(150);
      });

      // Should have final value
      expect(result.current).toBe(75);
    });
  });
});
