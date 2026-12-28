// components/GeneratorModal.tsx — Password & Passphrase Generator
// UI_DESIGN.md: big preview with animated reveal, length slider, toggles, passphrase mode, strength bar

import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { RefreshCw, Copy, Check, X, Sparkles } from "lucide-react";
import { generatorGenerate, type GeneratorOptions } from "@/lib/tauri";
import { useToast } from "./Toast";

interface GeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApply?: (password: string) => void;
}

export function GeneratorModal({ isOpen, onClose, onApply }: GeneratorModalProps) {
  const { copyToast } = useToast();
  const [password, setPassword] = useState("");
  const [copied, setCopied] = useState(false);
  const [generating, setGenerating] = useState(false);

  // Options
  const [mode, setMode] = useState<"password" | "passphrase">("password");
  const [length, setLength] = useState(20);
  const [uppercase, setUppercase] = useState(true);
  const [lowercase, setLowercase] = useState(true);
  const [digits, setDigits] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [wordCount, setWordCount] = useState(4);

  const generate = useCallback(async () => {
    setGenerating(true);
    try {
      const opts: GeneratorOptions = {
        length,
        uppercase,
        lowercase,
        digits,
        symbols,
        passphrase: mode === "passphrase",
        word_count: wordCount,
      };
      const res = await generatorGenerate(opts);
      setPassword(res);
    } catch (e) {
      console.error("Generator error:", e);
    } finally {
      setGenerating(false);
    }
  }, [length, uppercase, lowercase, digits, symbols, mode, wordCount]);

  useEffect(() => {
    if (isOpen) {
      generate();
    }
  }, [isOpen, generate]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const handleCopy = async () => {
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      copyToast("Password", 15);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  // Strength score
  const strengthScore = mode === "passphrase" ? Math.min(100, wordCount * 25) : Math.min(100, Math.round((length / 32) * 100));

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            className="w-full max-w-md glass-card rounded-2xl shadow-2xl border border-[var(--border)] overflow-hidden relative z-10 flex flex-col bg-[var(--bg-elev)] text-[var(--text)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[var(--accent)]" />
                <h2 className="text-sm font-semibold">Password Generator</h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-lg text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex flex-col gap-5">
              {/* Mode switch */}
              <div className="flex p-1 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs">
                <button
                  type="button"
                  onClick={() => setMode("password")}
                  className={`flex-1 py-1.5 rounded-lg font-medium transition ${
                    mode === "password"
                      ? "bg-[var(--bg-elev)] text-[var(--text)] shadow-sm"
                      : "text-[var(--text-dim)] hover:text-[var(--text)]"
                  }`}
                >
                  Random Password
                </button>
                <button
                  type="button"
                  onClick={() => setMode("passphrase")}
                  className={`flex-1 py-1.5 rounded-lg font-medium transition ${
                    mode === "passphrase"
                      ? "bg-[var(--bg-elev)] text-[var(--text)] shadow-sm"
                      : "text-[var(--text-dim)] hover:text-[var(--text)]"
                  }`}
                >
                  Memorable Passphrase
                </button>
              </div>

              {/* Password Preview Box */}
              <div className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--border)] flex flex-col gap-2 relative group">
                <div className="font-mono text-sm tracking-wide break-all select-all text-[var(--text)] min-h-[44px] flex items-center">
                  {password}
                </div>

                {/* Strength meter bar */}
                <div className="w-full h-1 bg-[var(--bg-hover)] rounded-full overflow-hidden mt-1">
                  <motion.div
                    className={`h-full ${
                      strengthScore > 75
                        ? "bg-[var(--success)]"
                        : strengthScore > 50
                        ? "bg-[var(--warning)]"
                        : "bg-[var(--danger)]"
                    }`}
                    initial={{ width: 0 }}
                    animate={{ width: `${strengthScore}%` }}
                    transition={{ duration: 0.3 }}
                  />
                </div>

                <div className="flex items-center justify-between mt-2 pt-2 border-t border-[var(--border)]/50">
                  <span className="text-[11px] text-[var(--text-dim)]">
                    {mode === "password" ? `${length} characters` : `${wordCount} words`}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={generate}
                      disabled={generating}
                      className="p-1.5 rounded-lg text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] transition"
                      title="Generate new"
                    >
                      <RefreshCw className={`w-4 h-4 ${generating ? "animate-spin" : ""}`} />
                    </button>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="p-1.5 rounded-lg text-[var(--accent)] hover:bg-[var(--bg-hover)] transition flex items-center gap-1 text-xs font-medium"
                      title="Copy"
                    >
                      {copied ? <Check className="w-4 h-4 text-[var(--success)]" /> : <Copy className="w-4 h-4" />}
                      <span>{copied ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Controls */}
              {mode === "password" ? (
                <div className="flex flex-col gap-4">
                  {/* Length Slider */}
                  <div className="flex flex-col gap-2">
                    <div className="flex justify-between text-xs">
                      <span className="text-[var(--text-dim)]">Length</span>
                      <span className="font-mono font-medium">{length}</span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={64}
                      value={length}
                      onChange={(e) => setLength(Number(e.target.value))}
                      className="w-full accent-[var(--accent)] cursor-pointer"
                    />
                  </div>

                  {/* Character toggles */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {[
                      { label: "Uppercase (A-Z)", val: uppercase, set: setUppercase },
                      { label: "Lowercase (a-z)", val: lowercase, set: setLowercase },
                      { label: "Numbers (0-9)", val: digits, set: setDigits },
                      { label: "Symbols (!@#$)", val: symbols, set: setSymbols },
                    ].map((item, idx) => (
                      <label
                        key={idx}
                        className="flex items-center gap-2 p-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] cursor-pointer hover:bg-[var(--bg-hover)] transition"
                      >
                        <input
                          type="checkbox"
                          checked={item.val}
                          onChange={(e) => item.set(e.target.checked)}
                          className="rounded accent-[var(--accent)]"
                        />
                        <span className="select-none">{item.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ) : (
                /* Passphrase Controls */
                <div className="flex flex-col gap-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--text-dim)]">Word Count</span>
                    <span className="font-mono font-medium">{wordCount} words</span>
                  </div>
                  <input
                    type="range"
                    min={3}
                    max={8}
                    value={wordCount}
                    onChange={(e) => setWordCount(Number(e.target.value))}
                    className="w-full accent-[var(--accent)] cursor-pointer"
                  />
                  <p className="text-[11px] text-[var(--text-dim)] mt-1">
                    Passphrases use memorable hyphen-separated dictionary words that resist brute-force attacks.
                  </p>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-[var(--border)] bg-[var(--bg)] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-xl text-xs font-medium text-[var(--text-dim)] hover:text-[var(--text)] transition"
              >
                Close
              </button>
              {onApply && (
                <button
                  type="button"
                  onClick={() => {
                    onApply(password);
                    onClose();
                  }}
                  className="px-4 py-1.5 rounded-xl text-xs font-medium text-[var(--accent-fg)] bg-[var(--accent)] hover:opacity-90 active:scale-95 transition"
                >
                  Use Password
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
