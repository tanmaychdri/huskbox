// src/components/ExportCsvModal.tsx — Browser-compatible CSV export modal
// Security rules:
//   - CSV generation and file writing happen exclusively in Rust.
//   - Plaintext passwords are never sent over IPC or held in React state.
//   - Requires explicit acknowledgement that the exported file is unencrypted.

import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Upload,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Check,
  Loader2,
} from "lucide-react";
import { vaultExportCsv, type ExportSummary } from "@/lib/tauri";

interface ExportCsvModalProps {
  isOpen: boolean;
  loginCount: number;
  totalCount: number;
  onClose: () => void;
  onExported: (summary: ExportSummary) => void;
}

export function ExportCsvModal({
  isOpen,
  loginCount,
  totalCount,
  onClose,
  onExported,
}: ExportCsvModalProps) {
  const [loginsOnly, setLoginsOnly] = useState<boolean>(true);
  const [acknowledged, setAcknowledged] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ExportSummary | null>(null);
  const [copiedPath, setCopiedPath] = useState<boolean>(false);

  const resetState = useCallback(() => {
    setLoginsOnly(true);
    setAcknowledged(false);
    setExporting(false);
    setError(null);
    setSummary(null);
    setCopiedPath(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      resetState();
    }
  }, [isOpen, resetState]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !exporting) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, exporting, onClose]);

  const targetCount = loginsOnly ? loginCount : totalCount;
  const nonLoginCount = totalCount - loginCount;

  const handleExport = useCallback(async () => {
    setExporting(true);
    setError(null);
    try {
      const result = await vaultExportCsv({ logins_only: loginsOnly });
      setSummary(result);
      onExported(result);
    } catch (err: unknown) {
      const message =
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "Export failed.";
      setError(message);
    } finally {
      setExporting(false);
    }
  }, [loginsOnly, onExported]);

  const handleCopyPath = useCallback(async () => {
    if (!summary) return;
    try {
      await navigator.clipboard.writeText(summary.path);
      setCopiedPath(true);
      setTimeout(() => setCopiedPath(false), 2000);
    } catch {
      setError("Could not copy file path to clipboard.");
    }
  }, [summary]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-csv-title"
        >
          {/* Backdrop */}
          <motion.div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (!exporting) onClose();
            }}
          />

          {/* Modal Card */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="relative z-10 w-full max-w-lg glass-card rounded-2xl border border-[var(--border)] shadow-2xl bg-[var(--bg-elev)] text-[var(--text)] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[var(--accent)]/10 border border-[var(--accent)]/20 flex items-center justify-center text-[var(--accent)]">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h2 id="export-csv-title" className="text-sm font-bold">
                    Export Vault to CSV
                  </h2>
                  <p className="text-[11px] text-[var(--text-dim)]">
                    Saves a browser-compatible CSV directly to your Downloads folder
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={exporting}
                aria-label="Close export dialog"
                className="p-1.5 rounded-lg text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] transition disabled:opacity-40 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 flex flex-col gap-4">
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--bg)] border border-[var(--danger)]/40 text-xs text-[var(--danger)]"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {!summary ? (
                <>
                  {/* Scope Selection */}
                  <div className="flex flex-col gap-2">
                    <label className="flex items-start gap-3 p-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] cursor-pointer hover:border-[var(--text-dim)] transition">
                      <input
                        type="radio"
                        name="export-scope"
                        checked={loginsOnly}
                        onChange={() => setLoginsOnly(true)}
                        className="mt-0.5 accent-[var(--accent)] cursor-pointer"
                      />
                      <div className="text-xs">
                        <div className="font-medium">
                          Logins only ({loginCount})
                        </div>
                        <div className="text-[11px] text-[var(--text-dim)] mt-0.5">
                          Best for importing into Chrome, Edge, Brave, Firefox, Safari, or Bitwarden.
                        </div>
                      </div>
                    </label>

                    {nonLoginCount > 0 && (
                      <label className="flex items-start gap-3 p-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] cursor-pointer hover:border-[var(--text-dim)] transition">
                        <input
                          type="radio"
                          name="export-scope"
                          checked={!loginsOnly}
                          onChange={() => setLoginsOnly(false)}
                          className="mt-0.5 accent-[var(--accent)] cursor-pointer"
                        />
                        <div className="text-xs">
                          <div className="font-medium">
                            All vault items ({totalCount})
                          </div>
                          <div className="text-[11px] text-[var(--text-dim)] mt-0.5">
                            Includes logins plus {nonLoginCount} secure{" "}
                            {nonLoginCount === 1 ? "note, card, or identity" : "notes, cards, and identities"}.
                          </div>
                        </div>
                      </label>
                    )}
                  </div>

                  {/* Unencrypted warning */}
                  <div className="p-3.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] flex flex-col gap-3 text-[11px] text-[var(--text-dim)]">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-[var(--text)] shrink-0 mt-0.5" />
                      <span className="leading-relaxed">
                        <strong className="text-[var(--text)]">Unencrypted file warning:</strong>{" "}
                        Anyone with access to this CSV file can read your passwords. HuskBox writes
                        it directly from Rust to your Downloads folder — delete it after you finish
                        importing or backing it up safely.
                      </span>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer pt-1 border-t border-[var(--border)]/50">
                      <input
                        type="checkbox"
                        checked={acknowledged}
                        onChange={(e) => setAcknowledged(e.target.checked)}
                        className="accent-[var(--accent)] w-4 h-4 cursor-pointer"
                      />
                      <span>I understand this CSV file will contain unencrypted passwords</span>
                    </label>
                  </div>
                </>
              ) : (
                <div className="flex flex-col gap-4">
                  <div className="p-5 rounded-2xl bg-[var(--bg)] border border-[var(--border)] flex flex-col items-center text-center gap-2">
                    <CheckCircle2 className="w-10 h-10 text-[var(--accent)]" />
                    <h3 className="text-sm font-bold">
                      Exported {summary.exported_count}{" "}
                      {summary.exported_count === 1 ? "item" : "items"}
                    </h3>
                    <p className="text-[11px] text-[var(--text-dim)]">
                      Saved as a browser-compatible CSV file (`name,url,username,password,note,tags,favorite`)
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[10px] text-[var(--text-dim)] uppercase tracking-wider font-semibold">
                        Saved to
                      </div>
                      <div className="text-[11px] font-mono text-[var(--text)] truncate mt-0.5 select-all">
                        {summary.path}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyPath()}
                      className="hb-btn hb-btn-secondary px-2.5 py-1.5 text-[11px] font-medium flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {copiedPath ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedPath ? "Copied" : "Copy Path"}</span>
                    </button>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] flex items-start gap-2.5 text-[11px] text-[var(--text-dim)]">
                    <AlertTriangle className="w-4 h-4 text-[var(--text)] shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-[var(--text)]">Security reminder:</strong>{" "}
                      Delete this file (and empty your Recycle Bin) once you're done using it.
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 border-t border-[var(--border)] bg-[var(--bg)]/50 flex items-center justify-end gap-2">
              {!summary ? (
                <>
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={exporting}
                    className="hb-btn hb-btn-ghost px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-40"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExport()}
                    disabled={!acknowledged || exporting || targetCount === 0}
                    className="hb-btn hb-btn-primary px-4 py-1.5 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    {exporting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Exporting…</span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          Export {targetCount} {targetCount === 1 ? "Item" : "Items"}
                        </span>
                      </>
                    )}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="hb-btn hb-btn-primary px-4 py-1.5 text-xs font-medium cursor-pointer"
                >
                  Done
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
