// src/components/ImportCsvModal.tsx — Direct browser CSV password import modal
// Security rules:
//   - Only stores the File reference in a ref; plaintext CSV text is never kept in React state.
//   - Preview is generated in Rust and returns redacted metadata only (no passwords/notes).
//   - Prompts the user to delete the unencrypted browser export after importing.

import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Loader2,
  Tag,
} from "lucide-react";
import {
  vaultPreviewCsv,
  vaultImportCsv,
  type CsvImportPreview,
  type ImportSummary,
} from "@/lib/tauri";

interface ImportCsvModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (summary: ImportSummary) => void;
}

type Step = "select" | "preview" | "done";

const MAX_FILE_BYTES = 10 * 1024 * 1024;

export function ImportCsvModal({
  isOpen,
  onClose,
  onImported,
}: ImportCsvModalProps) {
  const fileRef = useRef<File | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>("select");
  const [fileName, setFileName] = useState<string>("");
  const [dragActive, setDragActive] = useState<boolean>(false);
  const [skipDuplicates, setSkipDuplicates] = useState<boolean>(true);
  const [defaultTag, setDefaultTag] = useState<string>("imported");
  const [preview, setPreview] = useState<CsvImportPreview | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [importing, setImporting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const resetState = useCallback(() => {
    fileRef.current = null;
    if (inputRef.current) {
      inputRef.current.value = "";
    }
    setStep("select");
    setFileName("");
    setDragActive(false);
    setSkipDuplicates(true);
    setDefaultTag("imported");
    setPreview(null);
    setSummary(null);
    setLoading(false);
    setImporting(false);
    setError(null);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      resetState();
    }
  }, [isOpen, resetState]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !importing) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, importing, onClose]);

  const loadPreview = useCallback(
    async (file: File, nextSkipDuplicates: boolean, nextTag: string) => {
      setError(null);
      if (file.size === 0) {
        setError("The selected CSV file is empty.");
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        setError("The selected CSV file is too large (maximum 10 MB).");
        return;
      }

      setLoading(true);
      try {
        // Read file contents only transiently and hand straight to Rust
        const text = await file.text();
        const result = await vaultPreviewCsv(text, {
          skip_duplicates: nextSkipDuplicates,
          default_tag: nextTag.trim() || null,
        });
        fileRef.current = file;
        setFileName(file.name);
        setPreview(result);
        setStep("preview");
      } catch (err: unknown) {
        const message =
          typeof err === "string"
            ? err
            : err instanceof Error
              ? err.message
              : "Could not read CSV file.";
        setError(message);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const handleFileChosen = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      void loadPreview(file, skipDuplicates, defaultTag);
    },
    [loadPreview, skipDuplicates, defaultTag]
  );

  const handleToggleSkipDuplicates = useCallback(
    (checked: boolean) => {
      setSkipDuplicates(checked);
      if (fileRef.current) {
        void loadPreview(fileRef.current, checked, defaultTag);
      }
    },
    [loadPreview, defaultTag]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(false);
      const file = e.dataTransfer.files?.[0];
      handleFileChosen(file);
    },
    [handleFileChosen]
  );

  const handleConfirmImport = useCallback(async () => {
    const file = fileRef.current;
    if (!file) return;

    setImporting(true);
    setError(null);
    try {
      const text = await file.text();
      const result = await vaultImportCsv(text, {
        skip_duplicates: skipDuplicates,
        default_tag: defaultTag.trim() || null,
      });
      // Release file reference immediately after import
      fileRef.current = null;
      setSummary(result);
      setStep("done");
      onImported(result);
    } catch (err: unknown) {
      const message =
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "Import failed.";
      setError(message);
    } finally {
      setImporting(false);
    }
  }, [skipDuplicates, defaultTag, onImported]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-csv-title"
        >
          {/* Backdrop */}
          <motion.div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (!importing) onClose();
            }}
          />

          {/* Modal Card */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="relative z-10 w-full max-w-xl glass-card rounded-2xl border border-[var(--border)] shadow-2xl bg-[var(--bg-elev)] text-[var(--text)] flex flex-col max-h-[85vh] overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[var(--accent)]/10 border border-[var(--accent)]/20 flex items-center justify-center text-[var(--accent)]">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h2 id="import-csv-title" className="text-sm font-bold">
                    Import from Browser CSV
                  </h2>
                  <p className="text-[11px] text-[var(--text-dim)]">
                    Import passwords exported from Chrome, Edge, Brave, Firefox, Safari, or Bitwarden
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={importing}
                aria-label="Close import dialog"
                className="p-1.5 rounded-lg text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] transition disabled:opacity-40 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 overflow-y-auto flex flex-col gap-4">
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--bg)] border border-[var(--danger)]/40 text-xs text-[var(--danger)]"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {step === "select" && (
                <>
                  <div
                    onDragEnter={(e) => {
                      e.preventDefault();
                      setDragActive(true);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragActive(true);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      setDragActive(false);
                    }}
                    onDrop={handleDrop}
                    className={`border-2 border-dashed rounded-2xl p-8 flex flex-col items-center justify-center text-center transition ${
                      dragActive
                        ? "border-[var(--accent)] bg-[var(--accent)]/10"
                        : "border-[var(--border)] bg-[var(--bg)]/60 hover:border-[var(--text-dim)]"
                    }`}
                  >
                    {loading ? (
                      <div className="flex flex-col items-center gap-2">
                        <Loader2 className="w-8 h-8 text-[var(--accent)] animate-spin" />
                        <span className="text-xs text-[var(--text-dim)]">
                          Analyzing CSV locally…
                        </span>
                      </div>
                    ) : (
                      <>
                        <Download className="w-9 h-9 text-[var(--accent)] mb-3 opacity-85" />
                        <p className="text-xs font-semibold">
                          Drop your exported .csv file here
                        </p>
                        <p className="text-[11px] text-[var(--text-dim)] mt-1">
                          or choose a file from your computer (max 10 MB)
                        </p>
                        <button
                          type="button"
                          onClick={() => inputRef.current?.click()}
                          className="hb-btn hb-btn-primary mt-4 px-4 py-2 text-xs font-medium cursor-pointer"
                        >
                          Choose CSV File
                        </button>
                      </>
                    )}
                    <input
                      ref={inputRef}
                      type="file"
                      accept=".csv,text/csv"
                      className="hidden"
                      aria-label="Choose browser CSV password file"
                      onChange={(e) => handleFileChosen(e.target.files?.[0])}
                    />
                  </div>

                  {/* Supported formats & offline guarantee */}
                  <div className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--border)] flex flex-col gap-2 text-[11px] text-[var(--text-dim)]">
                    <div className="flex items-center gap-2 text-[var(--text)] font-medium">
                      <ShieldCheck className="w-4 h-4 text-[var(--accent)]" />
                      <span>100% Offline &amp; Encrypted on Import</span>
                    </div>
                    <p className="leading-relaxed">
                      Your file is parsed inside the local Rust vault engine and encrypted with
                      XChaCha20-Poly1305. Passwords are never logged, sent over the network, or
                      stored in plaintext.
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {[
                        "Chrome",
                        "Edge",
                        "Brave",
                        "Opera",
                        "Firefox",
                        "Safari",
                        "Bitwarden",
                      ].map((browser) => (
                        <span
                          key={browser}
                          className="px-2 py-0.5 rounded-full bg-[var(--bg-elev)] border border-[var(--border)] text-[10px]"
                        >
                          {browser}
                        </span>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {step === "preview" && preview && (
                <>
                  {/* File & Detected Format */}
                  <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--bg)] border border-[var(--border)]">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{fileName}</div>
                      <div className="text-[11px] text-[var(--text-dim)]">
                        Detected format:{" "}
                        <span className="text-[var(--text)] font-medium">
                          {preview.format}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        resetState();
                      }}
                      className="text-[11px] text-[var(--accent)] hover:underline shrink-0 cursor-pointer"
                    >
                      Change file
                    </button>
                  </div>

                  {/* Stats */}
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)]">
                      <div className="text-[10px] text-[var(--text-dim)]">Total</div>
                      <div className="text-sm font-bold font-mono mt-0.5">
                        {preview.total_rows}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)]">
                      <div className="text-[10px] text-[var(--text-dim)]">Ready</div>
                      <div className="text-sm font-bold font-mono text-[var(--accent)] mt-0.5">
                        {preview.ready_count}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)]">
                      <div className="text-[10px] text-[var(--text-dim)]">Duplicates</div>
                      <div className="text-sm font-bold font-mono mt-0.5">
                        {preview.duplicate_count}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)]">
                      <div className="text-[10px] text-[var(--text-dim)]">Skipped</div>
                      <div className="text-sm font-bold font-mono mt-0.5">
                        {preview.skipped_count}
                      </div>
                    </div>
                  </div>

                  {/* Options */}
                  <div className="flex flex-col gap-3 p-3.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs">
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="font-medium">Skip duplicates</div>
                        <div className="text-[11px] text-[var(--text-dim)]">
                          Skip logins matching an existing website &amp; username in your vault
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={skipDuplicates}
                        onChange={(e) => handleToggleSkipDuplicates(e.target.checked)}
                        className="accent-[var(--accent)] w-4 h-4 cursor-pointer"
                      />
                    </label>

                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--border)]/50">
                      <div className="flex items-center gap-1.5 text-[var(--text-dim)]">
                        <Tag className="w-3.5 h-3.5" />
                        <span>Tag imported items</span>
                      </div>
                      <input
                        type="text"
                        value={defaultTag}
                        onChange={(e) => setDefaultTag(e.target.value)}
                        placeholder="e.g. imported (optional)"
                        className="w-44 px-2.5 py-1 rounded-lg bg-[var(--bg-elev)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                  </div>

                  {/* Redacted Sample Table */}
                  {preview.sample_rows.length > 0 && (
                    <div className="rounded-xl border border-[var(--border)] overflow-hidden">
                      <div className="px-3 py-2 bg-[var(--bg)] border-b border-[var(--border)] flex items-center justify-between text-[10px] font-semibold text-[var(--text-dim)] uppercase tracking-wider">
                        <span>
                          Preview (first {preview.sample_rows.length} of {preview.total_rows})
                        </span>
                        <span>Passwords hidden</span>
                      </div>
                      <div className="max-h-48 overflow-y-auto divide-y divide-[var(--border)]/50">
                        {preview.sample_rows.map((row, idx) => (
                          <div
                            key={`${row.title}-${idx}`}
                            className={`px-3 py-2 flex items-center justify-between gap-3 text-xs ${
                              row.skipped ? "opacity-55" : ""
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-medium truncate">{row.title}</div>
                              <div className="text-[11px] text-[var(--text-dim)] truncate">
                                {row.username || row.url || "No username"}
                              </div>
                            </div>
                            <div className="shrink-0 flex items-center gap-1.5">
                              {row.skipped ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] bg-[var(--bg-hover)] text-[var(--text-dim)] border border-[var(--border)]">
                                  {row.skip_reason || "Skipped"}
                                </span>
                              ) : row.is_duplicate ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] bg-[var(--bg-hover)] text-[var(--text)] border border-[var(--border)]">
                                  Duplicate
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/25">
                                  {row.has_password ? "Ready" : "No password"}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {step === "done" && summary && (
                <div className="flex flex-col gap-4">
                  <div className="p-5 rounded-2xl bg-[var(--bg)] border border-[var(--border)] flex flex-col items-center text-center gap-2">
                    <CheckCircle2 className="w-10 h-10 text-[var(--accent)]" />
                    <h3 className="text-sm font-bold">
                      Imported {summary.imported_count}{" "}
                      {summary.imported_count === 1 ? "login" : "logins"}
                    </h3>
                    <p className="text-[11px] text-[var(--text-dim)]">
                      Format: {summary.format} · {summary.duplicate_count} duplicates ·{" "}
                      {summary.skipped_count} skipped
                    </p>
                  </div>

                  {summary.errors.length > 0 && (
                    <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-[11px] flex flex-col gap-1">
                      <div className="font-semibold text-[var(--text)]">Skipped rows</div>
                      <ul className="list-disc pl-4 text-[var(--text-dim)] space-y-0.5">
                        {summary.errors.map((errMsg, i) => (
                          <li key={i}>{errMsg}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="p-3.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] flex items-start gap-2.5 text-[11px] text-[var(--text-dim)]">
                    <AlertTriangle className="w-4 h-4 text-[var(--text)] shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-[var(--text)]">Security reminder:</strong>{" "}
                      Permanently delete the exported CSV file from your computer (and empty the
                      Recycle Bin) since it contains unencrypted passwords.
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 border-t border-[var(--border)] bg-[var(--bg)]/50 flex items-center justify-end gap-2">
              {step === "select" && (
                <button
                  type="button"
                  onClick={onClose}
                  className="hb-btn hb-btn-ghost px-3 py-1.5 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
              )}

              {step === "preview" && preview && (
                <>
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={importing}
                    className="hb-btn hb-btn-ghost px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-40"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmImport()}
                    disabled={importing || loading || preview.ready_count === 0}
                    className="hb-btn hb-btn-primary px-4 py-1.5 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    {importing ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Encrypting &amp; Importing…</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>
                          Import {preview.ready_count}{" "}
                          {preview.ready_count === 1 ? "Login" : "Logins"}
                        </span>
                      </>
                    )}
                  </button>
                </>
              )}

              {step === "done" && (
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
