// src/components/HuskLogo.test.tsx
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { HuskLogo } from './HuskLogo';

describe('HuskLogo', () => {
  it('renders SVG with default size and color', () => {
    const { container } = render(<HuskLogo />);
    const svg = container.querySelector('svg');

    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('width')).toBe('24');
    expect(svg?.getAttribute('height')).toBe('24');
    expect(svg?.getAttribute('viewBox')).toBe('0 0 400 400');
  });

  it('renders tight viewBox when tight is true', () => {
    const { container } = render(<HuskLogo size={32} tight={true} />);
    const svg = container.querySelector('svg');

    expect(svg?.getAttribute('viewBox')).toBe('65 64 271 272');
    expect(svg?.getAttribute('width')).toBe('32');
  });

  it('contains all 9 geometric rectangles forming the H + Key mark', () => {
    const { container } = render(<HuskLogo />);
    const rects = container.querySelectorAll('rect');

    expect(rects.length).toBe(9);
  });
});
