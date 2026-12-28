import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, X, Search, Lock, ArrowRight, ScanFace } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { LetterAvatar } from "@/components/LetterAvatar";
import { EntryListItem, vaultHasFaceId, settingsGetCustomTheme } from "@/lib/tauri";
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

  // Apply custom UI theme to the autofill popup window and track live changes
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    settingsGetCustomTheme()
      .then((raw) => {
        if (raw) {
          applyCustomTheme(parseAndValidateTheme(raw));
        }
      })
      .catch(() => {});

    void listen<string | null>("huskbox://theme-changed", (event) => {
      try {
        if (event.payload) {
          applyCustomTheme(parseAndValidateTheme(event.payload));
        } else {
          applyCustomTheme(null);
        }
      } catch {
        // Ignore invalid theme event
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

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

  // Initial context load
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
    init();

    // Listen to background detector events
    const unlisten = listen<AutofillContext>("autofill-context", (event) => {
      setContext(event.payload);
      setSearchQuery("");
      setFilledTitle(null);
      loadMatches();
      vaultHasFaceId().then(setHasFaceId).catch(() => setHasFaceId(false));
    });

    return () => {
      unlisten.then((f) => f());
    };
  }, [loadMatches]);

  // Handle live search
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchQuery.trim()) {
        loadMatches(searchQuery);
      } else {
        loadMatches();
      }
    }, 150);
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
        }, 1200);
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
      if (e.key === "Escape") {
        e.preventDefault();
        handleDismiss();
        return;
      }

      if (matches.length > 0) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setSelectedIdx((i) => (i + 1) % matches.length);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          setSelectedIdx((i) => (i - 1 + matches.length) % matches.length);
        } else if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          if (matches[selectedIdx]) {
            handleFill(matches[selectedIdx]);
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [matches, selectedIdx, handleDismiss, handleFill]);

  const targetLabel = context?.domain_hint
    ? context.domain_hint.toUpperCase()
    : context?.process_name
      ? context.process_name.replace(".exe", "")
      : "Login Form";

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      className="w-full h-full min-h-[220px] p-3 rounded-2xl glass-card border border-[var(--border)] shadow-2xl flex flex-col justify-between bg-[var(--bg-elev)] text-[var(--text)] select-none overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]/60">
        <div className="flex items-center gap-2 overflow-hidden">
          <HuskLogo size={14} color="var(--text)" tight />
          <span className="text-xs font-bold text-[var(--text)] truncate leading-none">
            {targetLabel}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-[var(--text-dim)] font-mono">
            Ctrl+Alt+K
          </span>
          <button
            type="button"
            onClick={handleDismiss}
            className="w-5 h-5 rounded flex items-center justify-center text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
            aria-label="Dismiss"
          >
            <X size={12} />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col justify-center my-1.5 min-h-0 overflow-hidden">
        <AnimatePresence mode="wait">
          {filledTitle ? (
            <motion.div
              key="filled"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center justify-center py-4 gap-1 text-[var(--text)]"
            >
              <div className="w-8 h-8 rounded-full bg-[var(--bg-hover)] border border-[var(--border)] flex items-center justify-center">
                <Check className="w-4 h-4" />
              </div>
              <span className="text-xs font-semibold">Filled into {targetLabel}</span>
            </motion.div>
          ) : locked ? (
            <motion.div
              key="locked"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex flex-col items-center justify-center py-3 gap-2 text-center"
            >
              <div className="w-8 h-8 rounded-full bg-[var(--accent)]/15 border border-[var(--accent)]/30 flex items-center justify-center text-[var(--accent)]">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-[var(--text)]">Vault is Locked</div>
                <div className="text-[10px] text-[var(--text-dim)] mt-0.5">
                  {hasFaceId ? "Glance at webcam to quick-unlock & fill" : "Unlock HuskBox main app to autofill"}
                </div>
              </div>
              {hasFaceId && (
                <button
                  type="button"
                  onClick={() => {
                    setPendingFillEntry(null);
                    setFaceModalOpen(true);
                  }}
                  className="mt-1 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90 active:scale-95 transition flex items-center gap-1.5 shadow-md cursor-pointer"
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
              className="flex flex-col gap-1 overflow-y-auto max-h-[140px] pr-0.5"
            >
              {matches.slice(0, 3).map((item, idx) => (
                <div
                  key={item.id}
                  onClick={() => handleFill(item)}
                  className={`flex items-center justify-between p-1.5 px-2 rounded-xl cursor-pointer transition ${selectedIdx === idx
                      ? "bg-[var(--accent)]/15 border border-[var(--accent)]/30"
                      : "hover:bg-[var(--bg-hover)] border border-transparent"
                    }`}
                >
                  <div className="flex items-center gap-2 overflow-hidden">
                    <LetterAvatar
                      title={item.title}
                      urls={item.url_patterns}
                      apps={item.app_patterns}
                      tags={item.tags}
                      size="sm"
                    />
                    <div className="truncate">
                      <div className="text-xs font-semibold text-[var(--text)] truncate">
                        {item.title}
                      </div>
                      <div className="text-[10px] text-[var(--text-dim)] truncate">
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
                        className="p-1 rounded-lg text-[var(--text-dim)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 transition cursor-pointer"
                      >
                        <ScanFace className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleFill(item);
                      }}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90 active:scale-95 transition flex items-center gap-1 shadow-sm shrink-0 cursor-pointer"
                    >
                      <span>Fill</span>
                      <ArrowRight size={10} />
                    </button>
                  </div>
                </div>
              ))}
            </motion.div>
          ) : (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex flex-col items-center justify-center py-2 gap-2"
            >
              <div className="text-[11px] text-[var(--text-dim)] text-center">
                No saved login found for {targetLabel}
              </div>
              <div className="relative w-full">
                <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-dim)] pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search"
                  className="w-full pl-8 pr-3 py-1 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] placeholder-[var(--text-dim)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Footer navigation cues */}
      <div className="pt-1.5 border-t border-[var(--border)]/40 flex justify-between text-[9px] text-[var(--text-dim)]">
        <span>↑↓ Navigate · Enter Fill</span>
        <span>Esc Close</span>
      </div>

      {/* Face ID Biometric Autofill / Quick Unlock Modal */}
      <FaceScannerModal
        isOpen={faceModalOpen}
        mode="verify"
        compact={true}
        title={pendingFillEntry ? "Face ID Autofill" : "Face ID Quick Unlock"}
        description={
          pendingFillEntry
            ? `Glance at camera to authorize autofill into ${targetLabel}`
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
            handleFill(entryToFill);
          } else {
            loadMatches();
          }
        }}
      />
    </motion.div>
  );
}
