// src/hooks/useKeyboardNavigation.ts
// Task 16 — Custom hook for 2D grid navigation with arrow keys, Enter, and Escape

import { useState, useCallback, useEffect } from 'react';

export interface UseKeyboardNavigationProps {
  columns: number;
  itemCount: number;
  expandedId: string | null;
  onExpand: (index: number) => void;
  onCollapse: () => void;
  containerRef?: React.RefObject<HTMLElement | null>;
}

export interface UseKeyboardNavigationReturn {
  focusedIndex: number;
  setFocusedIndex: (index: number) => void;
  handleKeyDown: (e: React.KeyboardEvent | KeyboardEvent, index?: number) => void;
}

function focusCardAtIndex(index: number, container?: HTMLElement | null): boolean {
  if (typeof document === 'undefined') return false;
  const root = container || document;
  const target = root.querySelector(`[data-index="${index}"]`) as HTMLElement | null;
  if (target) {
    target.focus();
    return true;
  }
  const articles = root.querySelectorAll('[role="article"]');
  if (articles[index]) {
    (articles[index] as HTMLElement).focus();
    return true;
  }
  return false;
}

/**
 * Custom hook for 2D grid navigation with arrow keys
 *
 * Controls:
 * - ArrowRight/Left: focus next/previous item
 * - ArrowDown/Up: focus row below/above (index ± columns)
 * - Enter / Space: expand focused capsule if collapsed
 * - Escape: collapse expanded capsule
 */
export function useKeyboardNavigation({
  columns,
  itemCount,
  expandedId,
  onExpand,
  onCollapse,
  containerRef,
}: UseKeyboardNavigationProps): UseKeyboardNavigationReturn {
  const [focusedIndex, setFocusedIndex] = useState(0);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent | KeyboardEvent, explicitIndex?: number) => {
      const currentIndex = explicitIndex !== undefined ? explicitIndex : focusedIndex;

      // Do not navigate if typing inside form inputs
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        if (e.key === 'Escape' && expandedId) {
          e.preventDefault();
          onCollapse();
        }
        return;
      }

      let nextIndex = currentIndex;

      switch (e.key) {
        case 'ArrowRight':
          e.preventDefault();
          nextIndex = Math.min(itemCount - 1, currentIndex + 1);
          break;
        case 'ArrowLeft':
          e.preventDefault();
          nextIndex = Math.max(0, currentIndex - 1);
          break;
        case 'ArrowDown':
          e.preventDefault();
          nextIndex = Math.min(itemCount - 1, currentIndex + columns);
          break;
        case 'ArrowUp':
          e.preventDefault();
          nextIndex = Math.max(0, currentIndex - columns);
          break;
        case 'Enter':
        case ' ':
          if (!expandedId) {
            e.preventDefault();
            onExpand(currentIndex);
          }
          return;
        case 'Escape':
          if (expandedId) {
            e.preventDefault();
            onCollapse();
          }
          return;
        default:
          return;
      }

      if (nextIndex !== currentIndex && nextIndex >= 0 && nextIndex < itemCount) {
        setFocusedIndex(nextIndex);
        focusCardAtIndex(nextIndex, containerRef?.current);
      }
    },
    [columns, itemCount, expandedId, onExpand, onCollapse, containerRef, focusedIndex]
  );

  // Keyboard listener attached to container if provided
  useEffect(() => {
    const container = containerRef?.current;
    if (!container) return;

    const onContainerKeyDown = (e: KeyboardEvent) => {
      // Find currently focused element index
      const activeEl = document.activeElement as HTMLElement | null;
      const indexAttr = activeEl?.getAttribute('data-index');
      const idx = indexAttr !== null && indexAttr !== undefined ? parseInt(indexAttr, 10) : undefined;
      handleKeyDown(e, idx);
    };

    container.addEventListener('keydown', onContainerKeyDown);
    return () => container.removeEventListener('keydown', onContainerKeyDown);
  }, [containerRef, handleKeyDown]);

  return {
    focusedIndex,
    setFocusedIndex,
    handleKeyDown,
  };
}
