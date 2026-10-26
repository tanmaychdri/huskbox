import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useResponsiveColumns } from './useResponsiveColumns';

describe('useResponsiveColumns', () => {
  // Store original innerWidth
  let originalInnerWidth: number;

  beforeEach(() => {
    originalInnerWidth = window.innerWidth;
  });

  afterEach(() => {
    // Restore original innerWidth
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: originalInnerWidth,
    });
    vi.clearAllTimers();
  });

  describe('column calculation', () => {
    it('returns 2 columns for width < 900px', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 860,
      });

      const { result } = renderHook(() => useResponsiveColumns());
      expect(result.current).toBe(2);
    });

    it('returns 2 columns at exactly 899px', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 899,
      });

      const { result } = renderHook(() => useResponsiveColumns());
      expect(result.current).toBe(2);
    });

    it('returns 3 columns for width 900-1199px', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 900,
      });

      const { result } = renderHook(() => useResponsiveColumns());
      expect(result.current).toBe(3);
    });

    it('returns 3 columns at 1100px', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 1100,
      });

      const { result } = renderHook(() => useResponsiveColumns());
      expect(result.current).toBe(3);
    });

    it('returns 4 columns for width 1200-1599px', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 1200,
      });

      const { result } = renderHook(() => useResponsiveColumns());
      expect(result.current).toBe(4);
    });

    it('returns 4 columns at 1400px', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 1400,
      });

      const { result } = renderHook(() => useResponsiveColumns());
      expect(result.current).toBe(4);
    });

    it('returns 5 columns for width >= 1600px', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 1600,
      });

      const { result } = renderHook(() => useResponsiveColumns());
      expect(result.current).toBe(5);
    });

    it('returns 5 columns for very large widths', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 1920,
      });

      const { result } = renderHook(() => useResponsiveColumns());
      expect(result.current).toBe(5);
    });
  });

  describe('resize handling', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('updates columns when window is resized', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 860,
      });

      const { result } = renderHook(() => useResponsiveColumns());
      expect(result.current).toBe(2);

      // Resize window
      act(() => {
        Object.defineProperty(window, 'innerWidth', {
          writable: true,
          configurable: true,
          value: 1920,
        });
        window.dispatchEvent(new Event('resize'));
        
        // Fast-forward past debounce delay
        vi.advanceTimersByTime(100);
      });

      expect(result.current).toBe(5);
    });

    it('debounces resize events at 100ms', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 860,
      });

      const { result } = renderHook(() => useResponsiveColumns());
      expect(result.current).toBe(2);

      // Trigger multiple resize events
      act(() => {
        Object.defineProperty(window, 'innerWidth', {
          writable: true,
          configurable: true,
          value: 1920,
        });
        window.dispatchEvent(new Event('resize'));
        
        // Advance by 50ms (less than debounce delay)
        vi.advanceTimersByTime(50);
        
        // Still should be 2 columns (debounced)
      });

      expect(result.current).toBe(2);

      // Advance by another 50ms to reach 100ms total
      act(() => {
        vi.advanceTimersByTime(50);
      });

      expect(result.current).toBe(5);
    });

    it('cancels previous debounce on rapid resize events', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 860,
      });

      const { result } = renderHook(() => useResponsiveColumns());
      expect(result.current).toBe(2);

      // First resize
      act(() => {
        Object.defineProperty(window, 'innerWidth', {
          writable: true,
          configurable: true,
          value: 1100,
        });
        window.dispatchEvent(new Event('resize'));
        vi.advanceTimersByTime(50);
      });

      // Second resize before debounce completes
      act(() => {
        Object.defineProperty(window, 'innerWidth', {
          writable: true,
          configurable: true,
          value: 1920,
        });
        window.dispatchEvent(new Event('resize'));
        vi.advanceTimersByTime(50);
      });

      // Still 2 columns (debounce not complete)
      expect(result.current).toBe(2);

      // Complete debounce for second resize
      act(() => {
        vi.advanceTimersByTime(50);
      });

      // Should be 5 columns (from second resize)
      expect(result.current).toBe(5);
    });

    it('handles multiple resize events in succession', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 860,
      });

      const { result } = renderHook(() => useResponsiveColumns());
      expect(result.current).toBe(2);

      // First resize to 3 columns
      act(() => {
        Object.defineProperty(window, 'innerWidth', {
          writable: true,
          configurable: true,
          value: 1100,
        });
        window.dispatchEvent(new Event('resize'));
        vi.advanceTimersByTime(100);
      });

      expect(result.current).toBe(3);

      // Second resize to 4 columns
      act(() => {
        Object.defineProperty(window, 'innerWidth', {
          writable: true,
          configurable: true,
          value: 1400,
        });
        window.dispatchEvent(new Event('resize'));
        vi.advanceTimersByTime(100);
      });

      expect(result.current).toBe(4);

      // Third resize to 5 columns
      act(() => {
        Object.defineProperty(window, 'innerWidth', {
          writable: true,
          configurable: true,
          value: 1920,
        });
        window.dispatchEvent(new Event('resize'));
        vi.advanceTimersByTime(100);
      });

      expect(result.current).toBe(5);
    });
  });

  describe('cleanup', () => {
    it('removes resize event listener on unmount', () => {
      const removeEventListenerSpy = vi.spyOn(window, 'removeEventListener');

      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 1100,
      });

      const { unmount } = renderHook(() => useResponsiveColumns());

      unmount();

      expect(removeEventListenerSpy).toHaveBeenCalledWith(
        'resize',
        expect.any(Function)
      );

      removeEventListenerSpy.mockRestore();
    });

    it('does not update state after unmount', () => {
      vi.useFakeTimers();

      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 860,
      });

      const { result, unmount } = renderHook(() => useResponsiveColumns());
      expect(result.current).toBe(2);

      // Trigger resize but unmount before debounce completes
      act(() => {
        Object.defineProperty(window, 'innerWidth', {
          writable: true,
          configurable: true,
          value: 1920,
        });
        window.dispatchEvent(new Event('resize'));
      });

      unmount();

      // Advance timers after unmount
      act(() => {
        vi.advanceTimersByTime(100);
      });

      // Should still be 2 (no error thrown, no state update after unmount)
      expect(result.current).toBe(2);

      vi.useRealTimers();
    });

    it('properly cleans up debounce timeout on unmount', () => {
      vi.useFakeTimers();

      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 860,
      });

      const { unmount } = renderHook(() => useResponsiveColumns());

      // Trigger resize
      act(() => {
        Object.defineProperty(window, 'innerWidth', {
          writable: true,
          configurable: true,
          value: 1920,
        });
        window.dispatchEvent(new Event('resize'));
      });

      // Unmount before debounce completes
      unmount();

      // Should not throw any errors when advancing timers
      expect(() => {
        vi.advanceTimersByTime(100);
      }).not.toThrow();

      vi.useRealTimers();
    });
  });

  describe('edge cases', () => {
    it('handles boundary value at 900px', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 900,
      });

      const { result } = renderHook(() => useResponsiveColumns());
      expect(result.current).toBe(3);
    });

    it('handles boundary value at 1200px', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 1200,
      });

      const { result } = renderHook(() => useResponsiveColumns());
      expect(result.current).toBe(4);
    });

    it('handles boundary value at 1600px', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 1600,
      });

      const { result } = renderHook(() => useResponsiveColumns());
      expect(result.current).toBe(5);
    });

    it('handles very small widths', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 320,
      });

      const { result } = renderHook(() => useResponsiveColumns());
      expect(result.current).toBe(2);
    });

    it('handles very large widths', () => {
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 3840, // 4K width
      });

      const { result } = renderHook(() => useResponsiveColumns());
      expect(result.current).toBe(5);
    });
  });
});
