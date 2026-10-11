// src/popup/PopupApp.tsx — System-wide Autofill Popup window
// Connects to background detector, lists matching credentials, and triggers SendInput injection.

import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Shield, Check, X, Search, Lock, ArrowRight } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { LetterAvatar } from "@/components/LetterAvatar";
import { EntryListItem } from "@/lib/tauri";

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
  const searchInputRef = useRef<HTMLInputElement>(null);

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
    }
    init();

    // Listen to background detector events
    const unlisten = listen<AutofillContext>("autofill-context", (event) => {
      setContext(event.payload);
      setSearchQuery("");
      setFilledTitle(null);
      loadMatches();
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
        <div className="flex items-center gap-1.5 overflow-hidden">
          <div className="w-5 h-5 rounded-md gradient-accent flex items-center justify-center shrink-0">
            <Shield className="w-3 h-3 text-white" />
          </div>
          <span className="text-xs font-bold text-[var(--text)] truncate">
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
              className="flex flex-col items-center justify-center py-4 gap-1 text-[var(--success)]"
            >
              <div className="w-8 h-8 rounded-full bg-[var(--success)]/15 border border-[var(--success)]/30 flex items-center justify-center">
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
              <Lock className="w-6 h-6 text-[var(--accent)]" />
              <div className="text-xs font-medium text-[var(--text)]">Vault is locked</div>
              <span className="text-[10px] text-[var(--text-dim)]">
                Unlock HuskBox to autofill
              </span>
            </motion.div>
          ) : matches.length > 0 ? (
            <motion.div
              key="list"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex flex-col gap-1 overflow-y-auto max-h-[120px] pr-0.5"
            >
              {matches.slice(0, 3).map((item, idx) => (
                <div
                  key={item.id}
                  onClick={() => handleFill(item)}
                  className={`flex items-center justify-between p-1.5 px-2 rounded-xl cursor-pointer transition ${
                    selectedIdx === idx
                      ? "bg-[var(--accent)]/15 border border-[var(--accent)]/30"
                      : "hover:bg-[var(--bg-hover)] border border-transparent"
                  }`}
                >
                  <div className="flex items-center gap-2 overflow-hidden">
                    <LetterAvatar title={item.title} size="sm" />
                    <div className="truncate">
                      <div className="text-xs font-semibold text-[var(--text)] truncate">
                        {item.title}
                      </div>
                      <div className="text-[10px] text-[var(--text-dim)] truncate">
                        {item.username || "No username"}
                      </div>
                    </div>
                  </div>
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
                <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-dim)]" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search vault…"
                  className="w-full pl-7 pr-3 py-1 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] placeholder-[var(--text-dim)] focus:outline-none focus:border-[var(--accent)]"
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
    </motion.div>
  );
}
