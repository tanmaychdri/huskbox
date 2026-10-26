import { useState, useEffect } from 'react';

/**
 * Debounce function that delays execution until after wait milliseconds have elapsed
 * since the last invocation
 */
function debounce<T extends (...args: any[]) => void>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  return function debounced(...args: Parameters<T>) {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
    timeoutId = setTimeout(() => {
      func(...args);
    }, wait);
  };
}

/**
 * Calculate the number of columns based on viewport width
 */
function calculateColumns(width: number): number {
  if (width < 900) return 2;
  if (width < 1200) return 3;
  if (width < 1600) return 4;
  return 5;
}

/**
 * Custom hook that calculates the number of grid columns based on viewport width
 * with debounced resize handling
 * 
 * Column breakpoints:
 * - < 900px: 2 columns
 * - 900-1200px: 3 columns
 * - 1200-1600px: 4 columns
 * - > 1600px: 5 columns
 * 
 * Resize events are debounced at 100ms
 * 
 * @returns The number of columns to display in the grid
 */
export function useResponsiveColumns(): number {
  const [columns, setColumns] = useState(() => calculateColumns(window.innerWidth));

  useEffect(() => {
    const handleResize = debounce(() => {
      const width = window.innerWidth;
      setColumns(calculateColumns(width));
    }, 100);

    // Calculate initial value
    handleResize();

    // Add event listener
    window.addEventListener('resize', handleResize);

    // Cleanup event listener on unmount
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  return columns;
}
