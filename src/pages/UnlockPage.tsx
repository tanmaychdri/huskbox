// pages/UnlockPage.tsx — Quick unlock via PIN, Windows Hello, or Master Password
// Spec from UI_DESIGN.md:
//   - Centered card, app logo, animated lock icon
//   - PIN keypad (also accepts keyboard input)
//   - "Use Windows Hello" button (if available)
//   - "Use master password" option
//   - Shake animation on wrong PIN / error
//   - Graceful lockout countdown display

import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Shield, KeyRound, Eye, EyeOff, Fingerprint, Delete, ArrowRight, AlertCircle, ShieldAlert, ScanFace } from "lucide-react";
import { vaultUnlockMaster, vaultUnlockRecovery, vaultUnlockPin, vaultHasPin, vaultReset, vaultHasFaceId } from "@/lib/tauri";
import { useVaultStore } from "@/stores/vault";
import { FaceScannerModal } from "@/components/FaceScannerModal";
import { HuskLogo } from "@/components/HuskLogo";

export function UnlockPage() {
  const navigate = useNavigate();
  const { setStatus, helloAvailable } = useVaultStore();

  const [mode, setMode] = useState<"pin" | "master" | "recovery">("pin");
  const [hasPin, setHasPin] = useState<boolean | null>(null);
  const [hasFaceId, setHasFaceId] = useState<boolean>(false);
  const [faceModalOpen, setFaceModalOpen] = useState(false);
  const [pin, setPin] = useState<string>("");
  const [masterPassword, setMasterPassword] = useState("");
  const [recoveryKeyInput, setRecoveryKeyInput] = useState("");
  const [newMasterAfterRecovery, setNewMasterAfterRecovery] = useState("");
  const [showMaster, setShowMaster] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>("");
  const [shake, setShake] = useState(false);
  const [lockoutSecs, setLockoutSecs] = useState<number>(0);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetting, setResetting] = useState(false);

  const masterInputRef = useRef<HTMLInputElement>(null);

  // Check if PIN & Face ID are configured for this vault on mount
  useEffect(() => {
    vaultHasPin()
      .then((configured) => {
        setHasPin(configured);
        if (!configured) {
          setMode("master");
        }
      })
      .catch(() => {
        setHasPin(false);
        setMode("master");
      });

    vaultHasFaceId()
      .then(setHasFaceId)
      .catch(() => setHasFaceId(false));
  }, []);

  // Trigger shake animation
  const triggerShake = useCallback((msg: string) => {
    setError(msg);
    setShake(true);
    setTimeout(() => setShake(false), 500);
  }, []);

  // Lockout countdown timer
  useEffect(() => {
    if (lockoutSecs <= 0) return;
    const timer = setInterval(() => {
      setLockoutSecs((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSecs]);

  // Master password unlock handler
  const handleMasterUnlock = useCallback(async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!masterPassword) {
      triggerShake("Enter your master password");
      return;
    }

    setLoading(true);
    setError("");

    try {
      await vaultUnlockMaster(masterPassword);
      setStatus("unlocked");
      navigate("/vault");
    } catch (err: unknown) {
      const msg = typeof err === "string" ? err : (err as Error)?.message || "Failed to unlock vault";
      triggerShake(msg);
      setMasterPassword("");
      if (masterInputRef.current) masterInputRef.current.focus();
    } finally {
      setLoading(false);
    }
  }, [masterPassword, setStatus, navigate, triggerShake]);

  // Recovery key unlock & master password reset handler
  const handleRecoveryUnlock = useCallback(async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!recoveryKeyInput.trim()) {
      triggerShake("Enter your recovery key");
      return;
    }
    if (newMasterAfterRecovery.length < 8) {
      triggerShake("New master password must be at least 8 characters");
      return;
    }

    setLoading(true);
    setError("");
    try {
      await vaultUnlockRecovery(recoveryKeyInput.trim(), newMasterAfterRecovery);
      setRecoveryKeyInput("");
      setNewMasterAfterRecovery("");
      setStatus("unlocked");
      navigate("/vault");
    } catch (err: unknown) {
      const msg = typeof err === "string" ? err : (err as Error)?.message || "Invalid recovery key";
      triggerShake(msg);
    } finally {
      setLoading(false);
    }
  }, [recoveryKeyInput, newMasterAfterRecovery, setStatus, navigate, triggerShake]);

  // Reset vault handler
  const handleResetVault = useCallback(async () => {
    setResetting(true);
    try {
      await vaultReset();
      setStatus("no-vault");
      navigate("/onboarding");
    } catch (err: unknown) {
      const msg = typeof err === "string" ? err : (err as Error)?.message || "Failed to reset vault";
      triggerShake(msg);
      setShowResetModal(false);
    } finally {
      setResetting(false);
    }
  }, [setStatus, navigate, triggerShake]);

  // PIN digit press
  const handleDigit = useCallback((d: string) => {
    if (lockoutSecs > 0) return;
    setError("");
    setPin((prev) => {
      if (prev.length >= 6) return prev;
      const next = prev + d;
      return next;
    });
  }, [lockoutSecs]);

  const handleBackspace = useCallback(() => {
    setError("");
    setPin((prev) => prev.slice(0, -1));
  }, []);

  const handleClear = useCallback(() => {
    setError("");
    setPin("");
  }, []);

  // Keyboard navigation for PIN & Master
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (mode !== "pin") return;
      if (lockoutSecs > 0) return;

      if (e.key >= "0" && e.key <= "9") {
        handleDigit(e.key);
      } else if (e.key === "Backspace") {
        handleBackspace();
      } else if (e.key === "Escape") {
        handleClear();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mode, lockoutSecs, handleDigit, handleBackspace, handleClear]);

  // Auto-submit PIN when 6 digits are reached
  useEffect(() => {
    if (pin.length === 6 && mode === "pin") {
      let cancelled = false;
      const submitPin = async () => {
        setLoading(true);
        setError("");
        try {
          await vaultUnlockPin(pin);
          if (!cancelled) {
            setStatus("unlocked");
            navigate("/vault");
          }
        } catch (err: unknown) {
          if (!cancelled) {
            const msg = typeof err === "string" ? err : (err as Error)?.message || "Incorrect PIN";
            const match = msg.match(/(\d+)\s+seconds/);
            if (match) {
              setLockoutSecs(parseInt(match[1], 10));
            }
            if (msg.includes("master password") || msg.includes("Master Password")) {
              triggerShake("Too many attempts. Unlock with Master Password.");
              setMode("master");
            } else if (msg.includes("not configured")) {
              triggerShake("No PIN configured. Unlock with Master Password.");
              setMode("master");
            } else {
              triggerShake(msg);
            }
            setPin("");
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
      };
      submitPin();
      return () => {
        cancelled = true;
      };
    }
  }, [pin, mode, triggerShake, setStatus, navigate]);

  // Hello unlock handler (M4 preview stub)
  const handleHelloUnlock = async () => {
    setLoading(true);
    setError("");
    try {
      triggerShake("Windows Hello verification is pending M4 setup. Please unlock with master password.");
      setMode("master");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-[calc(100vh-42px)] p-6 select-none bg-[var(--bg)]">
      {/* Background ambient radial glow */}
      <div
        className="fixed inset-0 pointer-events-none opacity-40"
        style={{
          background: "radial-gradient(ellipse 60% 40% at 50% 30%, rgba(108,140,255,0.08), transparent 70%)",
        }}
      />

      <motion.div
        className={`w-full max-w-[400px] glass-card p-8 rounded-2xl shadow-2xl relative z-10 border border-[var(--border)] ${
          shake ? "animate-shake" : ""
        }`}
        initial={{ opacity: 0, scale: 0.96, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
      >
        {/* App Logo & Lock Header */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="mb-3">
            <HuskLogo size={48} color="var(--text)" tight />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text)]">
            HuskBox
          </h1>
          <p className="text-sm text-[var(--text-dim)] mt-1">
            Your vault is locked
          </p>
        </div>

        {/* Lockout Warning */}
        {lockoutSecs > 0 && (
          <div className="mb-4 p-3 rounded-xl bg-[var(--bg-hover)] border border-[var(--border)] flex items-center gap-2 text-xs text-[var(--text)]">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>Too many attempts. Locked out for {lockoutSecs}s.</span>
          </div>
        )}

        {/* Error notification */}
        <AnimatePresence>
          {error && lockoutSecs === 0 && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-4 p-3 rounded-xl bg-[var(--bg-hover)] border border-[var(--border)] flex items-center gap-2 text-xs text-[var(--text)] overflow-hidden"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Mode 3: Recovery Key Unlock & Password Reset */}
        {mode === "recovery" ? (
          <form onSubmit={handleRecoveryUnlock} className="flex flex-col gap-3.5">
            <p className="text-xs text-[var(--text-dim)] leading-relaxed">
              Enter your 256-bit recovery key and choose a new master password to regain access to your vault.
            </p>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="recovery-key-input" className="text-[11px] font-medium text-[var(--text-dim)]">
                Recovery Key
              </label>
              <textarea
                id="recovery-key-input"
                rows={2}
                value={recoveryKeyInput}
                onChange={(e) => setRecoveryKeyInput(e.target.value)}
                placeholder="XXXX-XXXX-XXXX-XXXX-..."
                spellCheck={false}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs font-mono text-[var(--text)] focus:outline-none focus:border-[var(--accent)] resize-none"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="recovery-new-master" className="text-[11px] font-medium text-[var(--text-dim)]">
                New Master Password (min 8 chars)
              </label>
              <input
                id="recovery-new-master"
                type="password"
                value={newMasterAfterRecovery}
                onChange={(e) => setNewMasterAfterRecovery(e.target.value)}
                placeholder="Choose a strong new password"
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !recoveryKeyInput.trim() || newMasterAfterRecovery.length < 8}
              className="hb-btn hb-btn-primary w-full py-2.5 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
            >
              <span>{loading ? "Recovering…" : "Unlock & Reset Password"}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <div className="flex justify-between items-center mt-1">
              <button
                type="button"
                onClick={() => {
                  setMode("master");
                  setError("");
                }}
                className="text-xs text-[var(--text-dim)] hover:text-[var(--text)] transition cursor-pointer"
              >
                ← Back to Master Password
              </button>
              <button
                type="button"
                onClick={() => setShowResetModal(true)}
                className="text-xs text-[var(--text-dim)] hover:text-[var(--text)] transition cursor-pointer"
              >
                Reset vault
              </button>
            </div>
          </form>
        ) : mode === "pin" ? (
          <div className="flex flex-col items-center">
            {/* 6 PIN Dots */}
            <div className="flex items-center justify-center gap-3 my-4">
              {[0, 1, 2, 3, 4, 5].map((idx) => {
                const filled = pin.length > idx;
                return (
                  <motion.div
                    key={idx}
                    animate={{
                      scale: filled ? [1, 1.25, 1] : 1,
                      backgroundColor: filled ? "var(--accent)" : "var(--border)",
                    }}
                    transition={{ duration: 0.15 }}
                    className="w-3.5 h-3.5 rounded-full border border-[var(--border)]"
                  />
                );
              })}
            </div>

            {/* Keypad Grid */}
            <div className="grid grid-cols-3 gap-3 w-full max-w-[280px] my-4">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={loading || lockoutSecs > 0}
                  onClick={() => handleDigit(digit)}
                  className="h-14 rounded-xl text-lg font-medium text-[var(--text)] bg-[var(--bg-elev)] hover:bg-[var(--bg-hover)] active:scale-95 transition border border-[var(--border)] flex items-center justify-center shadow-sm disabled:opacity-40"
                >
                  {digit}
                </button>
              ))}

              {/* Bottom Row: Clear, 0, Backspace */}
              <button
                type="button"
                onClick={handleClear}
                disabled={loading || pin.length === 0}
                className="h-14 rounded-xl text-xs font-medium text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] active:scale-95 transition border border-transparent disabled:opacity-30"
              >
                Clear
              </button>

              <button
                type="button"
                disabled={loading || lockoutSecs > 0}
                onClick={() => handleDigit("0")}
                className="h-14 rounded-xl text-lg font-medium text-[var(--text)] bg-[var(--bg-elev)] hover:bg-[var(--bg-hover)] active:scale-95 transition border border-[var(--border)] flex items-center justify-center shadow-sm disabled:opacity-40"
              >
                0
              </button>

              <button
                type="button"
                onClick={handleBackspace}
                disabled={loading || pin.length === 0}
                className="h-14 rounded-xl text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] active:scale-95 transition border border-transparent flex items-center justify-center disabled:opacity-30"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>

            {/* Face ID Quick Unlock Button */}
            {hasFaceId && (
              <button
                type="button"
                onClick={() => setFaceModalOpen(true)}
                className="mt-2 w-full py-2.5 px-4 rounded-xl text-sm font-medium text-[var(--accent)] bg-[var(--accent)]/10 hover:bg-[var(--accent)]/20 active:scale-[0.98] transition flex items-center justify-center gap-2 border border-[var(--accent)]/30 cursor-pointer shadow-sm"
              >
                <ScanFace className="w-4 h-4" />
                <span>Unlock with Face ID</span>
              </button>
            )}

            {/* Windows Hello Shortcut Button */}
            {helloAvailable && (
              <button
                type="button"
                onClick={handleHelloUnlock}
                className="mt-2 w-full py-2.5 px-4 rounded-xl text-sm font-medium text-[var(--accent)] bg-[var(--accent)]/10 hover:bg-[var(--accent)]/20 transition flex items-center justify-center gap-2 border border-[var(--accent)]/30"
              >
                <Fingerprint className="w-4 h-4" />
                <span>Use Windows Hello</span>
              </button>
            )}

            {/* Switch to Master Password / Reset */}
            <div className="flex items-center justify-between w-full mt-4 px-1">
              <button
                type="button"
                onClick={() => {
                  setMode("master");
                  setError("");
                  setTimeout(() => masterInputRef.current?.focus(), 50);
                }}
                className="text-xs text-[var(--text-dim)] hover:text-[var(--accent)] transition underline underline-offset-4 flex items-center gap-1.5 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Master Password</span>
              </button>

              <button
                type="button"
                onClick={() => setShowResetModal(true)}
                className="text-xs text-[var(--text-dim)] hover:text-[var(--danger)] transition cursor-pointer"
              >
                Forgot PIN?
              </button>
            </div>
          </div>
        ) : (
          /* Mode 2: Master Password Form */
          <form onSubmit={handleMasterUnlock} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="master-pwd"
                className="text-xs font-medium text-[var(--text-dim)]"
              >
                Master Password
              </label>
              <div className="relative">
                <input
                  id="master-pwd"
                  ref={masterInputRef}
                  type={showMaster ? "text" : "password"}
                  value={masterPassword}
                  onChange={(e) => setMasterPassword(e.target.value)}
                  placeholder="Enter your master password"
                  autoFocus
                  disabled={loading}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elev)] border border-[var(--border)] text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition text-sm pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowMaster(!showMaster)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-dim)] hover:text-[var(--text)] transition cursor-pointer"
                  aria-label={showMaster ? "Hide password" : "Show password"}
                >
                  {showMaster ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !masterPassword}
              className="w-full py-2.5 px-4 rounded-xl font-medium text-sm text-[var(--accent-fg)] bg-[var(--accent)] hover:opacity-90 active:scale-[0.98] transition flex items-center justify-center gap-2 shadow-md disabled:opacity-40 cursor-pointer"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>Unlock Vault</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            {/* Face ID Quick Unlock Button in Master Mode */}
            {hasFaceId && (
              <button
                type="button"
                onClick={() => setFaceModalOpen(true)}
                className="w-full py-2 px-4 rounded-xl text-xs font-medium text-[var(--accent)] bg-[var(--accent)]/10 hover:bg-[var(--accent)]/20 active:scale-[0.98] transition flex items-center justify-center gap-2 border border-[var(--accent)]/30 cursor-pointer shadow-sm"
              >
                <ScanFace className="w-3.5 h-3.5" />
                <span>Quick Unlock with Face ID</span>
              </button>
            )}

            {/* Back to PIN / Forgot */}
            <div className="flex justify-between items-center mt-2">
              {hasPin !== false ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode("pin");
                    setError("");
                    setPin("");
                  }}
                  className="text-xs text-[var(--text-dim)] hover:text-[var(--text)] transition flex items-center gap-1 cursor-pointer"
                >
                  <span>← Use PIN</span>
                </button>
              ) : (
                <span className="text-[11px] text-[var(--text-dim)]/70">
                  PIN not set
                </span>
              )}

              <button
                type="button"
                onClick={() => {
                  setError("");
                  setMode("recovery");
                }}
                className="text-xs text-[var(--text-dim)] hover:text-[var(--text)] transition cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
          </form>
        )}

        {/* Security badge at bottom */}
        <div className="mt-8 pt-4 border-t border-[var(--border)]/50 text-center">
          <p className="text-[11px] text-[var(--text-dim)] flex items-center justify-center gap-1.5">
            <Shield className="w-3 h-3 text-[var(--text)]" />
            <span>Zero-knowledge · Offline encrypted vault</span>
          </p>
        </div>

        {/* Reset Confirmation Modal */}
        <AnimatePresence>
          {showResetModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            >
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="glass-card max-w-sm w-full p-6 rounded-2xl border border-[var(--border)] shadow-2xl flex flex-col gap-4 text-center"
              >
                <div className="w-12 h-12 rounded-full bg-[var(--bg-hover)] border border-[var(--border)] text-[var(--text)] flex items-center justify-center mx-auto">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[var(--text)]">Reset Local Vault?</h3>
                  <p className="text-xs text-[var(--text-dim)] mt-2 leading-relaxed">
                    Because HuskBox uses zero-knowledge encryption, forgotten passwords cannot be recovered without your Recovery Key. Resetting will permanently erase the current local vault and return you to setup.
                  </p>
                </div>
                <div className="flex gap-2.5 mt-2">
                  <button
                    type="button"
                    onClick={() => setShowResetModal(false)}
                    disabled={resetting}
                    className="hb-btn hb-btn-secondary flex-1 py-2 text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleResetVault}
                    disabled={resetting}
                    className="hb-btn hb-btn-danger flex-1 py-2 text-xs font-semibold cursor-pointer"
                  >
                    {resetting ? "Resetting…" : "Reset & Start Over"}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Face ID Biometric Unlock Modal */}
      <FaceScannerModal
        isOpen={faceModalOpen}
        mode="verify"
        onClose={() => setFaceModalOpen(false)}
        onSuccess={() => {
          setFaceModalOpen(false);
          setStatus("unlocked");
          navigate("/vault");
        }}
      />
    </div>
  );
}
