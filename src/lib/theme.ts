// src/lib/theme.ts — Safe, offline custom UI theme engine for HuskBox
//
// Users can import a `.json` theme file to customize colors, fonts, buttons,
// radii, borders, shadows, and blur across the entire UI.
// Security: rejects any remote URLs, `@import`, scripts, or raw CSS injection.

export interface CustomThemeColors {
  bg?: string;
  bgElev?: string;
  bgHover?: string;
  border?: string;
  text?: string;
  textDim?: string;
  accent?: string;
  accentFg?: string;
  success?: string;
  warning?: string;
  danger?: string;
  scrollbarThumb?: string;
  scrollbarTrack?: string;
}

export interface CustomThemeTypography {
  fontFamily?: string;
  monoFontFamily?: string;
  baseFontSize?: string;
}

export interface CustomThemeButtons {
  radius?: string;
  fontWeight?: string;
  letterSpacing?: string;
  borderWidth?: string;
  paddingX?: string;
  paddingY?: string;
}

export interface CustomThemeLayout {
  cardRadius?: string;
  inputRadius?: string;
  modalRadius?: string;
  shadow?: string;
  backdropBlur?: string;
}

export interface CustomTheme {
  name: string;
  author?: string;
  base?: "dark" | "light";
  colors?: CustomThemeColors;
  typography?: CustomThemeTypography;
  buttons?: CustomThemeButtons;
  layout?: CustomThemeLayout;
}

const STYLE_TAG_ID = "huskbox-custom-theme";
const MAX_THEME_BYTES = 64 * 1024;

const COLOR_VAR_MAP: Record<keyof CustomThemeColors, string> = {
  bg: "--bg",
  bgElev: "--bg-elev",
  bgHover: "--bg-hover",
  border: "--border",
  text: "--text",
  textDim: "--text-dim",
  accent: "--accent",
  accentFg: "--accent-fg",
  success: "--success",
  warning: "--warning",
  danger: "--danger",
  scrollbarThumb: "--scrollbar-thumb",
  scrollbarTrack: "--scrollbar-track",
};

// Reject any CSS/XSS/network injection tokens inside theme values.
const FORBIDDEN_TOKEN_RE = /url\s*\(|@import|expression\s*\(|javascript:|https?:|;|[{}<>\\]/i;

function isSafeCssValue(val: unknown): val is string {
  if (typeof val !== "string") return false;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 200) return false;
  return !FORBIDDEN_TOKEN_RE.test(trimmed);
}

function asRecord(val: unknown): Record<string, unknown> | null {
  if (typeof val !== "object" || val === null || Array.isArray(val)) return null;
  return val as Record<string, unknown>;
}

function sanitizeSection<T extends object>(
  raw: unknown,
  allowedKeys: ReadonlyArray<keyof T>,
  sectionName: string
): T | undefined {
  if (raw === undefined) return undefined;
  const rec = asRecord(raw);
  if (!rec) {
    throw new Error(`Theme section "${sectionName}" must be an object.`);
  }
  const out: Record<string, string> = {};
  for (const key of allowedKeys) {
    const val = rec[key as string];
    if (val === undefined) continue;
    if (!isSafeCssValue(val)) {
      throw new Error(
        `Invalid or unsafe CSS value for "${sectionName}.${String(key)}".`
      );
    }
    out[key as string] = val.trim();
  }
  return Object.keys(out).length > 0 ? (out as T) : undefined;
}

/**
 * Parse and strictly validate a custom theme JSON string.
 */
export function parseAndValidateTheme(rawJson: string): CustomTheme {
  if (rawJson.length > MAX_THEME_BYTES) {
    throw new Error("Theme file is too large (maximum 64 KB).");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    throw new Error(
      err instanceof Error ? `Invalid JSON: ${err.message}` : "Invalid JSON theme file."
    );
  }

  const root = asRecord(parsed);
  if (!root) {
    throw new Error("Theme file must be a JSON object.");
  }

  const name =
    typeof root.name === "string" && root.name.trim().length > 0
      ? root.name.trim().slice(0, 60)
      : "";
  if (!name) {
    throw new Error('Theme file must include a non-empty "name" field.');
  }

  const author =
    typeof root.author === "string" && root.author.trim().length > 0
      ? root.author.trim().slice(0, 60)
      : undefined;

  let base: "dark" | "light" | undefined;
  if (root.base !== undefined) {
    if (root.base !== "dark" && root.base !== "light") {
      throw new Error('Theme "base" must be either "dark" or "light".');
    }
    base = root.base;
  }

  const colors = sanitizeSection<CustomThemeColors>(
    root.colors,
    Object.keys(COLOR_VAR_MAP) as Array<keyof CustomThemeColors>,
    "colors"
  );

  const typography = sanitizeSection<CustomThemeTypography>(
    root.typography,
    ["fontFamily", "monoFontFamily", "baseFontSize"],
    "typography"
  );

  const buttons = sanitizeSection<CustomThemeButtons>(
    root.buttons,
    ["radius", "fontWeight", "letterSpacing", "borderWidth", "paddingX", "paddingY"],
    "buttons"
  );

  const layout = sanitizeSection<CustomThemeLayout>(
    root.layout,
    ["cardRadius", "inputRadius", "modalRadius", "shadow", "backdropBlur"],
    "layout"
  );

  return { name, author, base, colors, typography, buttons, layout };
}

/**
 * Remove all custom theme overrides and restore built-in theme tokens.
 */
export function clearCustomThemeOverrides(): void {
  const rootStyle = document.documentElement.style;
  for (const cssVar of Object.values(COLOR_VAR_MAP)) {
    rootStyle.removeProperty(cssVar);
  }
  rootStyle.removeProperty("--shadow");
  document.getElementById(STYLE_TAG_ID)?.remove();
}

/**
 * Apply a validated `CustomTheme` across the entire app (or clear if `null`).
 */
export function applyCustomTheme(theme: CustomTheme | null): void {
  clearCustomThemeOverrides();
  if (!theme) return;

  const root = document.documentElement;
  if (theme.base) {
    root.setAttribute("data-theme", theme.base);
  }

  if (theme.colors) {
    for (const [key, cssVar] of Object.entries(COLOR_VAR_MAP)) {
      const value = theme.colors[key as keyof CustomThemeColors];
      if (value) {
        root.style.setProperty(cssVar, value);
      }
    }
  }

  if (theme.layout?.shadow) {
    root.style.setProperty("--shadow", theme.layout.shadow);
  }

  const cssRules: string[] = [];

  if (theme.typography) {
    const bodyProps: string[] = [];
    if (theme.typography.fontFamily) {
      bodyProps.push(`font-family: ${theme.typography.fontFamily} !important;`);
    }
    if (theme.typography.baseFontSize) {
      bodyProps.push(`font-size: ${theme.typography.baseFontSize} !important;`);
    }
    if (bodyProps.length > 0) {
      cssRules.push(`html, body { ${bodyProps.join(" ")} }`);
    }
    if (theme.typography.monoFontFamily) {
      cssRules.push(`.font-mono, code, kbd { font-family: ${theme.typography.monoFontFamily} !important; }`);
    }
  }

  if (theme.buttons) {
    const btnProps: string[] = [];
    if (theme.buttons.radius) btnProps.push(`border-radius: ${theme.buttons.radius} !important;`);
    if (theme.buttons.fontWeight) btnProps.push(`font-weight: ${theme.buttons.fontWeight} !important;`);
    if (theme.buttons.letterSpacing) btnProps.push(`letter-spacing: ${theme.buttons.letterSpacing} !important;`);
    if (theme.buttons.paddingX && theme.buttons.paddingY) {
      btnProps.push(`padding: ${theme.buttons.paddingY} ${theme.buttons.paddingX} !important;`);
    }
    if (btnProps.length > 0) {
      cssRules.push(`.hb-btn { ${btnProps.join(" ")} }`);
    }
    if (theme.buttons.borderWidth) {
      cssRules.push(`.hb-btn-secondary, .hb-btn-danger { border-width: ${theme.buttons.borderWidth} !important; }`);
    }
  }

  if (theme.layout) {
    if (theme.layout.cardRadius) {
      cssRules.push(`.capsule-card { border-radius: ${theme.layout.cardRadius} !important; }`);
    }
    if (theme.layout.modalRadius) {
      cssRules.push(`.glass-card { border-radius: ${theme.layout.modalRadius} !important; }`);
    }
    if (theme.layout.inputRadius) {
      cssRules.push(`.hb-input, .vault-header__search-input, .vault-header__select { border-radius: ${theme.layout.inputRadius} !important; }`);
    }
    if (theme.layout.backdropBlur) {
      cssRules.push(`.glass-card { backdrop-filter: blur(${theme.layout.backdropBlur}); }`);
    }
  }

  if (cssRules.length > 0) {
    const style = document.createElement("style");
    style.id = STYLE_TAG_ID;
    style.textContent = cssRules.join("\n");
    document.head.appendChild(style);
  }
}

/**
 * Build an editable starter template containing every supported UI token.
 */
export function buildThemeTemplate(base: "dark" | "light" = "dark"): CustomTheme {
  if (base === "light") {
    return {
      name: "Custom Light",
      author: "You",
      base: "light",
      colors: {
        bg: "#F8FAFC",
        bgElev: "#FFFFFF",
        bgHover: "#EEF2F7",
        border: "#DCE3EC",
        text: "#0F172A",
        textDim: "#64748B",
        accent: "#2563EB",
        accentFg: "#FFFFFF",
        success: "#059669",
        warning: "#D97706",
        danger: "#DC2626",
        scrollbarThumb: "#CBD5E1",
        scrollbarTrack: "transparent",
      },
      typography: {
        fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
        monoFontFamily: "'JetBrains Mono', 'Cascadia Code', monospace",
        baseFontSize: "14px",
      },
      buttons: {
        radius: "10px",
        fontWeight: "600",
        letterSpacing: "0.01em",
        borderWidth: "1px",
        paddingX: "16px",
        paddingY: "8px",
      },
      layout: {
        cardRadius: "16px",
        inputRadius: "10px",
        modalRadius: "20px",
        shadow: "0 10px 30px rgba(15, 23, 42, 0.08)",
        backdropBlur: "12px",
      },
    };
  }

  return {
    name: "Custom Indigo",
    author: "You",
    base: "dark",
    colors: {
      bg: "#0B1020",
      bgElev: "#11182D",
      bgHover: "#1A2340",
      border: "#283354",
      text: "#F4F7FF",
      textDim: "#8F9BB8",
      accent: "#6C8CFF",
      accentFg: "#FFFFFF",
      success: "#34D399",
      warning: "#FBBF24",
      danger: "#F87171",
      scrollbarThumb: "#324066",
      scrollbarTrack: "transparent",
    },
    typography: {
      fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
      monoFontFamily: "'JetBrains Mono', 'Cascadia Code', monospace",
      baseFontSize: "14px",
    },
    buttons: {
      radius: "10px",
      fontWeight: "600",
      letterSpacing: "0.01em",
      borderWidth: "1px",
      paddingX: "16px",
      paddingY: "8px",
    },
    layout: {
      cardRadius: "16px",
      inputRadius: "10px",
      modalRadius: "20px",
      shadow: "0 12px 36px rgba(0, 0, 0, 0.55)",
      backdropBlur: "16px",
    },
  };
}

/**
 * Trigger download of an editable `.json` starter theme file.
 */
export function downloadThemeTemplate(base: "dark" | "light" = "dark"): void {
  const json = JSON.stringify(buildThemeTemplate(base), null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `huskbox-theme-${base}-template.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
