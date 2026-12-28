import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, X, Search, Lock, ArrowRight, ScanFace } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { LetterAvatar } from "@/components/LetterAvatar";
import {
  EntryListItem,
  vaultHasFaceId,
  settingsGet,
  settingsGetCustomTheme,
} from "@/lib/tauri";
import { parseAndValidateTheme, applyCustomTheme } from "@/lib/theme";
import { FaceScannerModal } from "@/components/FaceScannerModal";
import { HuskLogo } from "@/components/HuskLogo";

interface AutofillContext {
  target_hwnd: number;
  process_name: string;
  window_title: string;
  is_browser: boolean;
  domain_hint: string;
  timestamp_ms: number;
}

function resolveBaseTheme(theme: "dark" | "light" | "auto"): "dark" | "light" {
  if (theme === "auto") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return theme;
}

function formatTargetLabel(context: AutofillContext | null): string {
  const raw = context?.domain_hint?.trim() || context?.process_name?.replace(/\.exe$/i, "").trim();
  if (!raw || raw === "app") return "Autofill";
  // Keep domains lowercase (e.g. github.com); title-case bare app/service names
  if (raw.includes(".")) return raw.toLowerCase();
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function PopupApp() {
  const [context, setContext] = useState<AutofillContext | null>(null);
  const [matches, setMatches] = useState<EntryListItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [filling, setFilling] = useState(false);
  const [filledTitle, setFilledTitle] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [hasFaceId, setHasFaceId] = useState(false);
  const [faceModalOpen, setFaceModalOpen] = useState(false);
  const [pendingFillEntry, setPendingFillEntry] = useState<EntryListItem | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLDivElement | null>>([]);
  const lastHeightRef = useRef<number>(0);
  const baseThemeRef = useRef<"dark" | "light" | "auto">("dark");
  const hasCustomThemeRef = useRef<boolean>(false);

  // Sync built-in theme (dark / light / auto) and custom UI theme
  const syncTheme = useCallback(async () => {
    try {
      const saved = await settingsGet();
      baseThemeRef.current = saved.theme;
      document.documentElement.setAttribute("data-theme", resolveBaseTheme(saved.theme));
    } catch {
      // Keep current theme if settings unavailable
    }

    try {
      const raw = await settingsGetCustomTheme();
      if (raw) {
        hasCustomThemeRef.current = true;
        applyCustomTheme(parseAndValidateTheme(raw));
      } else {
        hasCustomThemeRef.current = false;
        applyCustomTheme(null);
        document.documentElement.setAttribute(
          "data-theme",
          resolveBaseTheme(baseThemeRef.current)
        );
      }
    } catch {
      hasCustomThemeRef.current = false;
    }
  }, []);

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    void syncTheme();

    let unlistenCustom: (() => void) | undefined;
    let unlistenSettings: (() => void) | undefined;

    void listen<string | null>("huskbox://theme-changed", (event) => {
      try {
        if (event.payload) {
          hasCustomThemeRef.current = true;
          applyCustomTheme(parseAndValidateTheme(event.payload));
        } else {
          hasCustomThemeRef.current = false;
          applyCustomTheme(null);
          document.documentElement.setAttribute(
            "data-theme",
            resolveBaseTheme(baseThemeRef.current)
          );
        }
      } catch {
        // Ignore invalid theme event
      }
    }).then((fn) => {
      unlistenCustom = fn;
    });

    void listen<"dark" | "light" | "auto">("huskbox://settings-changed", (event) => {
      baseThemeRef.current = event.payload;
      if (!hasCustomThemeRef.current) {
        document.documentElement.setAttribute("data-theme", resolveBaseTheme(event.payload));
      }
    }).then((fn) => {
      unlistenSettings = fn;
    });

    return () => {
      unlistenCustom?.();
      unlistenSettings?.();
    };
  }, [syncTheme]);

  // Dynamically fit the frameless popup height to its content (no dead empty space)
  useEffect(() => {
    let targetHeight: number;
    if (faceModalOpen) {
      targetHeight = 368;
    } else if (filledTitle) {
      targetHeight = 164;
    } else if (locked) {
      targetHeight = hasFaceId ? 236 : 192;
    } else if (matches.length === 0) {
      targetHeight = 214;
    } else {
      const visibleRows = Math.min(matches.length, 4);
      targetHeight = Math.min(358, 128 + visibleRows * 54);
    }

    if (lastHeightRef.current !== targetHeight) {
      lastHeightRef.current = targetHeight;
      void invoke("autofill_resize", { height: targetHeight }).catch(() => {});
    }
  }, [faceModalOpen, filledTitle, locked, hasFaceId, matches.length]);

  // Keep keyboard-selected row visible inside the scrollable list
  useEffect(() => {
    const el = itemRefs.current[selectedIdx];
    if (el) {
      el.scrollIntoView({ block: "nearest" });
    }
  }, [selectedIdx]);

  // Load matches from vault
  const loadMatches = useCallback(async (query?: string) => {
    try {
      const items = await invoke<EntryListItem[]>("autofill_get_matches", {
        query: query && query.trim() ? query.trim() : null,
      });
      setMatches(items);
      setSelectedIdx(0);
      setLocked(false);
    } catch (err: unknown) {
      const msg = String(err);
      if (msg.includes("locked") || msg.includes("VaultLocked")) {
        setLocked(true);
      }
      setMatches([]);
    }
  }, []);

  // Initial context load and live detector events
  useEffect(() => {
    async function init() {
      try {
        const ctx = await invoke<AutofillContext | null>("autofill_get_context");
        if (ctx) {
          setContext(ctx);
        }
      } catch (e) {
        console.error("Failed to get context:", e);
      }
      await loadMatches();
      vaultHasFaceId().then(setHasFaceId).catch(() => setHasFaceId(false));
    }
    void init();

    let unlistenCtx: (() => void) | undefined;
    void listen<AutofillContext>("autofill-context", (event) => {
      setContext(event.payload);
      setSearchQuery("");
      setFilledTitle(null);
      setFaceModalOpen(false);
      setPendingFillEntry(null);
      void syncTheme();
      void loadMatches();
      vaultHasFaceId().then(setHasFaceId).catch(() => setHasFaceId(false));
    }).then((fn) => {
      unlistenCtx = fn;
    });

    return () => {
      unlistenCtx?.();
    };
  }, [loadMatches, syncTheme]);

  // Live debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      void loadMatches(searchQuery.trim() || undefined);
    }, 120);
    return () => clearTimeout(timer);
  }, [searchQuery, loadMatches]);

  // Dismiss popup
  const handleDismiss = useCallback(async () => {
    try {
      await invoke("autofill_dismiss");
    } catch {
      // dismiss
    }
  }, []);

  // Fill credentials into target window
  const handleFill = useCallback(
    async (entry: EntryListItem) => {
      if (filling) return;
      setFilling(true);
      try {
        await invoke("autofill_fill", {
          entryId: entry.id,
          fillPasswordOnly: false,
        });
        setFilledTitle(entry.title);
        setTimeout(() => {
          setFilling(false);
          setFilledTitle(null);
        }, 900);
      } catch (err) {
        console.error("Fill failed:", err);
        setFilling(false);
      }
    },
    [filling]
  );

  // Keyboard navigation (Arrow keys, Enter, Escape)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (faceModalOpen) return;

      if (e.key === "Escape") {
        e.preventDefault();
        if (searchQuery) {
          setSearchQuery("");
        } else {
          void handleDismiss();
        }
        return;
      }

      if (matches.length > 0 && !locked && !filledTitle) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setSelectedIdx((i) => (i + 1) % matches.length);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          setSelectedIdx((i) => (i - 1 + matches.length) % matches.length);
        } else if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          const entry = matches[selectedIdx];
          if (entry) {
            void handleFill(entry);
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [matches, selectedIdx, locked, filledTitle, faceModalOpen, searchQuery, handleDismiss, handleFill]);

  const targetLabel = formatTargetLabel(context);

  return (
    <div className="w-full h-full p-2 bg-transparent select-none">
      <motion.div
        initial={{ opacity: 0, y: -4, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.14, ease: "easeOut" }}
        className="w-full h-full glass-card flex flex-col overflow-hidden text-[var(--text)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border)] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <HuskLogo size={14} color="var(--text)" tight />
            <span className="text-xs font-semibold text-[var(--text)] truncate leading-none">
              {targetLabel}
            </span>
            {!locked && !filledTitle && matches.length > 0 && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-[var(--bg-hover)] text-[var(--text-dim)] shrink-0 leading-none">
                {matches.length}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleDismiss()}
            className="w-6 h-6 rounded-md flex items-center justify-center text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] transition cursor-pointer shrink-0"
            aria-label="Close autofill popup"
          >
            <X size={13} />
          </button>
        </div>

        {/* Always-accessible search input when unlocked */}
        {!locked && !filledTitle && (
          <div className="px-2.5 pt-2 pb-1.5 shrink-0">
            <div className="relative flex items-center">
              <Search
                size={13}
                className="absolute left-2.5 text-[var(--text-dim)] pointer-events-none"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search logins…"
                style={{
                  paddingLeft: "30px",
                  paddingRight: searchQuery ? "28px" : "10px",
                  outline: "none",
                  boxShadow: "none",
                }}
                className="w-full h-8 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--accent)] transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    searchInputRef.current?.focus();
                  }}
                  className="absolute right-1.5 w-5 h-5 rounded flex items-center justify-center text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] cursor-pointer"
                  aria-label="Clear search"
                >
                  <X size={11} />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Main Content */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <AnimatePresence mode="wait">
            {filledTitle ? (
              <motion.div
                key="filled"
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                className="flex-1 flex flex-col items-center justify-center gap-2 px-4 py-3 text-center"
              >
                <div className="w-9 h-9 rounded-full bg-[var(--bg-hover)] border border-[var(--border)] flex items-center justify-center text-[var(--success)]">
                  <Check className="w-4 h-4" />
                </div>
                <div className="text-xs font-semibold text-[var(--text)] truncate max-w-full">
                  Filled {filledTitle}
                </div>
              </motion.div>
            ) : locked ? (
              <motion.div
                key="locked"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex-1 flex flex-col items-center justify-center gap-2 px-4 py-3 text-center"
              >
                <div className="w-9 h-9 rounded-full bg-[var(--bg-hover)] border border-[var(--border)] flex items-center justify-center text-[var(--accent)]">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-[var(--text)]">Vault is locked</div>
                  <div className="text-[11px] text-[var(--text-dim)] mt-0.5">
                    {hasFaceId
                      ? "Use Face ID to quick-unlock and autofill"
                      : "Unlock HuskBox to autofill passwords"}
                  </div>
                </div>
                {hasFaceId && (
                  <button
                    type="button"
                    onClick={() => {
                      setPendingFillEntry(null);
                      setFaceModalOpen(true);
                    }}
                    className="hb-btn hb-btn-primary !px-3.5 !py-1.5 !text-xs mt-1"
                  >
                    <ScanFace className="w-3.5 h-3.5" />
                    <span>Unlock with Face ID</span>
                  </button>
                )}
              </motion.div>
            ) : matches.length > 0 ? (
              <motion.div
                key="list"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex-1 min-h-0 overflow-y-auto px-2 py-1 flex flex-col gap-1"
              >
                {matches.map((item, idx) => {
                  const isSelected = selectedIdx === idx;
                  return (
                    <div
                      key={item.id}
                      ref={(el) => {
                        itemRefs.current[idx] = el;
                      }}
                      onMouseEnter={() => setSelectedIdx(idx)}
                      onClick={() => void handleFill(item)}
                      className={`h-[48px] shrink-0 flex items-center justify-between gap-2 px-2 rounded-xl cursor-pointer transition border ${
                        isSelected
                          ? "bg-[var(--bg-hover)] border-[var(--border)]"
                          : "border-transparent hover:bg-[var(--bg-hover)]"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <LetterAvatar
                          title={item.title}
                          urls={item.url_patterns}
                          apps={item.app_patterns}
                          tags={item.tags}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-semibold text-[var(--text)] leading-tight truncate">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-[var(--text-dim)] leading-tight truncate mt-0.5">
                            {item.username || "No username"}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {hasFaceId && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPendingFillEntry(item);
                              setFaceModalOpen(true);
                            }}
                            title="Verify Face & Fill"
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg)] transition cursor-pointer"
                          >
                            <ScanFace className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleFill(item);
                          }}
                          className={`hb-btn !px-2.5 !py-1 !text-[11px] !gap-1 shrink-0 ${
                            isSelected ? "hb-btn-primary" : "hb-btn-secondary"
                          }`}
                        >
                          <span>Fill</span>
                          <ArrowRight size={10} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            ) : (
              <motion.div
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex-1 flex flex-col items-center justify-center px-4 py-3 text-center"
              >
                <div className="text-xs font-medium text-[var(--text)]">
                  {searchQuery.trim()
                    ? `No matches for "${searchQuery.trim()}"`
                    : `No saved login for ${targetLabel}`}
                </div>
                <div className="text-[11px] text-[var(--text-dim)] mt-1">
                  Try searching by site name or email above.
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer */}
        <div className="px-3 py-1.5 border-t border-[var(--border)] flex items-center justify-between text-[10px] text-[var(--text-dim)] shrink-0">
          <span>↑↓ Move · Enter Fill · Esc Close</span>
          <span className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-[var(--bg-hover)] text-[var(--text-dim)]">
            Ctrl+Alt+K
          </span>
        </div>
      </motion.div>

      {/* Face ID Biometric Autofill / Quick Unlock Modal */}
      <FaceScannerModal
        isOpen={faceModalOpen}
        mode="verify"
        compact={true}
        title={pendingFillEntry ? "Face ID Autofill" : "Face ID Quick Unlock"}
        description={
          pendingFillEntry
            ? `Glance at camera to fill into ${targetLabel}`
            : "Glance at camera to unlock vault."
        }
        onClose={() => {
          setFaceModalOpen(false);
          setPendingFillEntry(null);
        }}
        onSuccess={() => {
          setFaceModalOpen(false);
          setLocked(false);
          if (pendingFillEntry) {
            const entryToFill = pendingFillEntry;
            setPendingFillEntry(null);
            void handleFill(entryToFill);
          } else {
            void loadMatches();
          }
        }}
      />
    </div>
  );
}
