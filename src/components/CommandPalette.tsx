// components/CommandPalette.tsx — Fast keyboard-driven command palette (Ctrl+K)
// Linear / Raycast style fuzzy action runner & quick entry switcher

import { useState, useEffect, useMemo, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Search, Plus, Lock, Dna, Activity, Settings, ExternalLink, Download, Upload } from "lucide-react";
import { useVaultStore } from "@/stores/vault";
import { LetterAvatar } from "./LetterAvatar";
import type { EntryListItem } from "@/lib/tauri";

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onNewEntry: () => void;
  onImportCsv?: () => void;
  onExportCsv?: () => void;
  onLock: () => void;
  onOpenGenerator: () => void;
  onOpenSettings: () => void;
  onOpenHealth: () => void;
  onSelectEntry: (entry: EntryListItem) => void;
}

export function CommandPalette({
  isOpen,
  onClose,
  onNewEntry,
  onImportCsv,
  onExportCsv,
  onLock,
  onOpenGenerator,
  onOpenSettings,
  onOpenHealth,
  onSelectEntry,
}: CommandPaletteProps) {
  const { entries } = useVaultStore();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Actions list
  const actions = useMemo(() => [
    {
      id: "new",
      title: "New Item",
      subtitle: "Add a new login, note or card",
      icon: Plus,
      run: onNewEntry,
      shortcut: "Ctrl+N",
    },
    ...(onImportCsv
      ? [
          {
            id: "import-csv",
            title: "Import Browser CSV",
            subtitle: "Import passwords from Chrome, Edge, Firefox, Safari, or Bitwarden",
            icon: Download,
            run: onImportCsv,
          },
        ]
      : []),
    ...(onExportCsv
      ? [
          {
            id: "export-csv",
            title: "Export Vault to CSV",
            subtitle: "Save a browser-compatible CSV file to Downloads",
            icon: Upload,
            run: onExportCsv,
          },
        ]
      : []),
    {
      id: "generator",
      title: "Password Generator",
      subtitle: "Generate cryptographically secure passwords",
      icon: Dna,
      run: onOpenGenerator,
    },
    {
      id: "health",
      title: "Password Health",
      subtitle: "Audit weak, reused and old credentials",
      icon: Activity,
      run: onOpenHealth,
    },
    {
      id: "settings",
      title: "Settings",
      subtitle: "Security, auto-lock and appearance options",
      icon: Settings,
      run: onOpenSettings,
    },
    {
      id: "lock",
      title: "Lock Vault",
      subtitle: "Clear all secrets from memory and lock",
      icon: Lock,
      run: onLock,
      shortcut: "Ctrl+L",
    },
  ], [onNewEntry, onImportCsv, onExportCsv, onOpenGenerator, onOpenHealth, onOpenSettings, onLock]);

  // Filter actions and entries by query
  const filteredActions = useMemo(() => {
    if (!query) return actions;
    const q = query.toLowerCase();
    return actions.filter((a) => a.title.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q));
  }, [actions, query]);

  const filteredEntries = useMemo(() => {
    if (!query) return entries.slice(0, 5);
    const q = query.toLowerCase();
    return entries.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        (e.username && e.username.toLowerCase().includes(q))
    ).slice(0, 8);
  }, [entries, query]);

  const totalItems = filteredActions.length + filteredEntries.length;

  // Keyboard navigation inside palette
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % (totalItems || 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + (totalItems || 1)) % (totalItems || 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (selectedIndex < filteredActions.length) {
        filteredActions[selectedIndex]?.run();
        onClose();
      } else {
        const entryIdx = selectedIndex - filteredActions.length;
        const entry = filteredEntries[entryIdx];
        if (entry) {
          onSelectEntry(entry);
          onClose();
        }
      }
    } else if (e.key === "Escape") {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4">
          {/* Backdrop */}
          <motion.div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />

          {/* Modal Card */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -10 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="w-full max-w-xl glass-card rounded-2xl shadow-2xl border border-[var(--border)] overflow-hidden relative z-10 flex flex-col bg-[var(--bg-elev)] text-[var(--text)]"
            onKeyDown={handleKeyDown}
          >
            {/* Input Header */}
            <div className="flex items-center px-4 py-3.5 border-b border-[var(--border)] gap-3">
              <Search className="w-5 h-5 text-[var(--text-dim)] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedIndex(0);
                }}
                placeholder="Type a command or search entries..."
                className="w-full bg-transparent text-sm focus:outline-none placeholder-[var(--text-dim)]/50"
              />
              <kbd className="px-2 py-0.5 text-[10px] font-mono text-[var(--text-dim)] bg-[var(--bg-hover)] rounded border border-[var(--border)]">
                ESC
              </kbd>
            </div>

            {/* List */}
            <div className="max-h-[380px] overflow-y-auto p-2 flex flex-col gap-1">
              {/* Actions Section */}
              {filteredActions.length > 0 && (
                <div className="mb-2">
                  <div className="px-3 py-1 text-[11px] font-semibold text-[var(--text-dim)] uppercase tracking-wider">
                    Actions
                  </div>
                  {filteredActions.map((act, idx) => {
                    const isSelected = selectedIndex === idx;
                    const Icon = act.icon;
                    return (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => {
                          act.run();
                          onClose();
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs transition ${
                          isSelected
                            ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                            : "hover:bg-[var(--bg-hover)] text-[var(--text)]"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <Icon className={`w-4 h-4 ${isSelected ? "text-current" : "text-[var(--accent)]"}`} />
                          <div>
                            <div className="font-medium">{act.title}</div>
                            <div className={`text-[10px] ${isSelected ? "opacity-80" : "text-[var(--text-dim)]"}`}>
                              {act.subtitle}
                            </div>
                          </div>
                        </div>
                        {act.shortcut && (
                          <kbd
                            className={`px-1.5 py-0.5 text-[10px] font-mono rounded border ${
                              isSelected
                                ? "bg-white/20 border-white/30 text-white"
                                : "bg-[var(--bg-hover)] border-[var(--border)] text-[var(--text-dim)]"
                            }`}
                          >
                            {act.shortcut}
                          </kbd>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Entries Section */}
              {filteredEntries.length > 0 && (
                <div>
                  <div className="px-3 py-1 text-[11px] font-semibold text-[var(--text-dim)] uppercase tracking-wider">
                    Vault Items
                  </div>
                  {filteredEntries.map((ent, i) => {
                    const itemIdx = filteredActions.length + i;
                    const isSelected = selectedIndex === itemIdx;
                    return (
                      <button
                        key={ent.id}
                        type="button"
                        onClick={() => {
                          onSelectEntry(ent);
                          onClose();
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs transition ${
                          isSelected
                            ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                            : "hover:bg-[var(--bg-hover)] text-[var(--text)]"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 overflow-hidden">
                          <LetterAvatar
                            title={ent.title}
                            urls={ent.url_patterns}
                            apps={ent.app_patterns}
                            tags={ent.tags}
                            size="sm"
                          />
                          <div className="truncate">
                            <div className="font-medium truncate">{ent.title}</div>
                            <div className={`text-[10px] truncate ${isSelected ? "opacity-80" : "text-[var(--text-dim)]"}`}>
                              {ent.username || ent.entry_type}
                            </div>
                          </div>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 opacity-60 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}

              {totalItems === 0 && (
                <div className="py-8 text-center text-xs text-[var(--text-dim)]">
                  No matching commands or entries.
                </div>
              )}
            </div>

            {/* Footer tips */}
            <div className="px-4 py-2 border-t border-[var(--border)] bg-[var(--bg)] flex items-center justify-between text-[11px] text-[var(--text-dim)]">
              <div className="flex items-center gap-3">
                <span>↑↓ Navigate</span>
                <span>↵ Choose</span>
                <span>ESC Close</span>
              </div>
              <span>HuskBox Command Engine</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
