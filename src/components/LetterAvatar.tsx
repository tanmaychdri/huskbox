// components/LetterAvatar.tsx — Offline account avatar with authentic company logos & letter fallback
// Strict zero-network rule: never fetch remote favicons.

import { CompanyLogo, findPresetForEntry } from "./CompanyLogo";

const PALETTES = [
  { bg: "#3B82F6", fg: "#FFFFFF" }, // Blue
  { bg: "#8B5CF6", fg: "#FFFFFF" }, // Purple
  { bg: "#EC4899", fg: "#FFFFFF" }, // Pink
  { bg: "#10B981", fg: "#FFFFFF" }, // Emerald
  { bg: "#F59E0B", fg: "#FFFFFF" }, // Amber
  { bg: "#06B6D4", fg: "#FFFFFF" }, // Cyan
  { bg: "#6366F1", fg: "#FFFFFF" }, // Indigo
  { bg: "#14B8A6", fg: "#FFFFFF" }, // Teal
  { bg: "#F97316", fg: "#FFFFFF" }, // Orange
  { bg: "#84CC16", fg: "#FFFFFF" }, // Lime
];

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

export interface LetterAvatarProps {
  title: string;
  urls?: string[];
  apps?: string[];
  tags?: string[];
  presetId?: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}

export function LetterAvatar({
  title,
  urls,
  apps,
  tags,
  presetId,
  size = "md",
  className = "",
}: LetterAvatarProps) {
  // Check if this account corresponds to any of our preset companies
  const preset = findPresetForEntry({
    presetId,
    title,
    urls,
    apps,
    tags,
  });

  if (preset) {
    return (
      <CompanyLogo
        presetId={preset.id}
        size={size}
        className={className}
      />
    );
  }

  // Fallback: Deterministic offline letter avatar
  const cleanTitle = (title || "U").trim();
  const letter = cleanTitle.charAt(0).toUpperCase();
  const palette = PALETTES[hashString(cleanTitle) % PALETTES.length];

  const sizeClasses = {
    xs: "w-5 h-5 text-[10px] rounded-md",
    sm: "w-7 h-7 text-xs rounded-lg",
    md: "w-9 h-9 text-sm rounded-xl",
    lg: "w-12 h-12 text-lg rounded-2xl",
    xl: "w-16 h-16 text-2xl rounded-2xl",
  }[size];

  return (
    <div
      className={`flex items-center justify-center font-bold font-mono select-none shadow-sm shrink-0 ${sizeClasses} ${className}`}
      style={{
        backgroundColor: palette.bg,
        color: palette.fg,
      }}
      aria-hidden="true"
    >
      {letter}
    </div>
  );
}

