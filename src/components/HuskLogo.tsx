// src/components/HuskLogo.tsx
// Official geometric "H + Key" brand logo for HuskBox

export interface HuskLogoProps {
  /** Size in pixels (applies to width & height) */
  size?: number | string;
  /** Fill color of the glyph (defaults to "currentColor") */
  color?: string;
  /** Additional CSS class names */
  className?: string;
  /** If true, zooms directly into the glyph without surrounding whitespace */
  tight?: boolean;
}

export function HuskLogo({
  size = 24,
  color = 'currentColor',
  className = '',
  tight = false,
}: HuskLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={tight ? '65 64 271 272' : '0 0 400 400'}
      fill={color}
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Top-left square */}
      <rect x="65" y="64" width="91" height="91" />
      {/* Top-right square */}
      <rect x="245" y="64" width="91" height="91" />
      {/* Bottom-left square */}
      <rect x="65" y="245" width="91" height="91" />
      {/* Bottom-right square */}
      <rect x="245" y="245" width="91" height="91" />

      {/* Key upper horizontal bar */}
      <rect x="65" y="155" width="180" height="24" />
      {/* Key right vertical connector */}
      <rect x="219" y="179" width="26" height="42" />
      {/* Key lower horizontal bar */}
      <rect x="156" y="221" width="89" height="24" />
      {/* Key tooth */}
      <rect x="97" y="221" width="28" height="24" />

      {/* Key head/hole inner square */}
      <rect x="270" y="179" width="40" height="42" />
    </svg>
  );
}
