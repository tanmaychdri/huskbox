// pages/OnboardingPage.tsx — 4-step vault creation flow
// Step 1: Welcome
// Step 2: Master password (strength meter, passphrase suggestion)
// Step 3: PIN setup + Windows Hello offer
// Step 4: Recovery kit (show once, confirm saved)

import { useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Eye, EyeOff, Copy, Check, Shield, Key, Lock, ChevronRight, ChevronLeft, RefreshCw } from "lucide-react";
import { vaultCreate } from "@/lib/tauri";
import { useVaultStore } from "@/stores/vault";
import { HuskLogo } from "@/components/HuskLogo";

const STEPS = ["Welcome", "Master Password", "PIN Setup", "Recovery Kit"];

// ── Password strength ────────────────────────────────────────────────────────

function measureStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: "", color: "" };
  let score = 0;
  if (pw.length >= 12) score++;
  if (pw.length >= 16) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;

  const levels = [
    { score: 0, label: "Very Weak", color: "var(--danger)" },
    { score: 2, label: "Weak", color: "var(--danger)" },
    { score: 3, label: "Fair", color: "var(--warning)" },
    { score: 4, label: "Good", color: "var(--warning)" },
    { score: 5, label: "Strong", color: "var(--success)" },
    { score: 6, label: "Very Strong", color: "var(--success)" },
  ];

  const level = levels.filter((l) => score >= l.score).pop()!;
  return { score, label: level.label, color: level.color };
}

const PASSPHRASES = [
  "correct-horse-battery-staple",
  "lunar-frost-amber-cedar",
  "swift-delta-river-echo",
  "bright-stone-vault-flame",
];

// ── Step slide animation ──────────────────────────────────────────────────────

const slideVariants = {
  enter: (dir: number) => ({
    x: dir > 0 ? 60 : -60,
    opacity: 0,
  }),
  center: { x: 0, opacity: 1 },
  exit: (dir: number) => ({
    x: dir > 0 ? -60 : 60,
    opacity: 0,
  }),
};

// ── Main component ────────────────────────────────────────────────────────────

export function OnboardingPage() {
  const navigate = useNavigate();
  const { setStatus, helloAvailable } = useVaultStore();

  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);

  // Step 2
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  // Step 3
  const [pin, setPin] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [pinError, setPinError] = useState("");
  const [useHello, setUseHello] = useState(false);

  // Step 4
  const [recoveryKey, setRecoveryKey] = useState("");
  const [recoverySaved, setRecoverySaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const strength = measureStrength(password);

  const next = useCallback(async () => {
    setPasswordError("");
    setPinError("");
    setError("");

    if (step === 1) {
      if (password.length < 12) {
        setPasswordError("Password must be at least 12 characters.");
        return;
      }
      if (password !== passwordConfirm) {
        setPasswordError("Passwords do not match.");
        return;
      }
      if (strength.score < 3) {
        setPasswordError("Password is too weak. Try a longer passphrase.");
        return;
      }
    }

    if (step === 2) {
      if (pin.length < 6) {
        setPinError("PIN must be at least 6 digits.");
        return;
      }
      if (pin !== pinConfirm) {
        setPinError("PINs do not match.");
        return;
      }

      // Create the vault — this is the slow step (KDF benchmark)
      setLoading(true);
      try {
        const result = await vaultCreate(password, pin);
        setRecoveryKey(result.recovery_key_display);
      } catch (e) {
        setError(String(e));
        setLoading(false);
        return;
      }
      setLoading(false);
    }

    if (step === 3) {
      if (!recoverySaved) return;
      setStatus("unlocked");
      navigate("/vault");
      return;
    }

    setDir(1);
    setStep((s) => s + 1);
  }, [step, password, passwordConfirm, pin, pinConfirm, strength, recoverySaved, navigate, setStatus]);

  const back = useCallback(() => {
    if (step === 0) return;
    setDir(-1);
    setStep((s) => s - 1);
  }, [step]);

  const copyRecoveryKey = async () => {
    await navigator.clipboard.writeText(recoveryKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const usePassphrase = () => {
    const pp = PASSPHRASES[Math.floor(Math.random() * PASSPHRASES.length)];
    setPassword(pp);
    setPasswordConfirm(pp);
  };

  return (
    <div className="flex flex-col items-center justify-center h-full px-4"
      style={{ background: "var(--bg)" }}>

      {/* Progress dots */}
      <div className="flex items-center gap-2 mb-10" role="progressbar"
        aria-valuenow={step} aria-valuemax={STEPS.length - 1}
        aria-label={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}>
        {STEPS.map((_, i) => (
          <div
            key={i}
            className={`progress-dot ${i === step ? "active" : ""}`}
            style={i < step ? { background: "var(--success)" } : {}}
          />
        ))}
      </div>

      {/* Step card */}
      <div className="glass-card w-full max-w-lg flex flex-col rounded-2xl p-7 shadow-2xl border border-[var(--border)]">
        <div className="flex-1 flex flex-col min-h-[380px] justify-between">
          <AnimatePresence mode="wait" custom={dir}>
            <motion.div
              key={step}
              custom={dir}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.22, ease: [0.25, 0.46, 0.45, 0.94] }}
              className="flex flex-col flex-1"
            >

              {/* ── Step 0: Welcome ── */}
              {step === 0 && (
                <div className="flex flex-col items-center text-center gap-5 flex-1 justify-center py-2">
                  <div className="w-16 h-16 rounded-2xl gradient-accent flex items-center justify-center shadow-app overflow-hidden">
                    <HuskLogo size={36} color="white" tight />
                  </div>
                  <div>
                    <h1 className="text-xl font-bold mb-1.5" style={{ color: "var(--text)" }}>
                      Welcome to HuskBox
                    </h1>
                    <p className="text-sm" style={{ color: "var(--text-dim)", lineHeight: 1.6 }}>
                      Your passwords, stored entirely on your device.<br />
                      No cloud. No accounts. Nothing leaves this PC.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2.5 w-full mt-1">
                    {[
                      { icon: Shield, text: "Military-grade encryption (Argon2id + XChaCha20)" },
                      { icon: Key, text: "Autofill in any browser or app, via Windows Hello" },
                      { icon: Lock, text: "System-wide form detection — no browser extension needed" },
                    ].map(({ icon: Icon, text }) => (
                      <div key={text} className="flex items-center gap-3 text-sm" style={{ color: "var(--text-dim)" }}>
                        <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                          style={{ background: "color-mix(in srgb, var(--accent) 15%, transparent)" }}>
                          <Icon size={14} style={{ color: "var(--accent)" }} />
                        </div>
                        {text}
                      </div>
                    ))}
                  </div>
                </div>
              )}

            {/* ── Step 1: Master password ── */}
            {step === 1 && (
              <div className="flex flex-col gap-5 flex-1">
                <div>
                  <h2 className="text-lg font-bold mb-1" style={{ color: "var(--text)" }}>
                    Create Master Password
                  </h2>
                  <p className="text-xs" style={{ color: "var(--text-dim)" }}>
                    This is the root of your vault. Choose something long and memorable — or use a passphrase.
                  </p>
                </div>

                {/* Password input */}
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-medium" style={{ color: "var(--text-dim)" }}
                    htmlFor="master-pw">Master Password</label>
                  <div className="relative">
                    <input
                      id="master-pw"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="hb-input pr-10"
                      placeholder="At least 12 characters…"
                      autoComplete="new-password"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-dim)] hover:text-[var(--text)]"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>

                  {/* Strength meter */}
                  {password && (
                    <div className="flex flex-col gap-1">
                      <div className="flex gap-1">
                        {Array.from({ length: 6 }).map((_, i) => (
                          <div key={i} className="h-1 flex-1 rounded-full transition-all duration-300"
                            style={{
                              background: i < strength.score ? strength.color : "var(--border)",
                            }} />
                        ))}
                      </div>
                      <span className="text-xs" style={{ color: strength.color }}>
                        {strength.label}
                      </span>
                    </div>
                  )}
                </div>

                {/* Confirm */}
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-medium" style={{ color: "var(--text-dim)" }}
                    htmlFor="master-pw-confirm">Confirm Password</label>
                  <input
                    id="master-pw-confirm"
                    type={showPassword ? "text" : "password"}
                    value={passwordConfirm}
                    onChange={(e) => setPasswordConfirm(e.target.value)}
                    className="hb-input"
                    placeholder="Re-enter password…"
                    autoComplete="new-password"
                  />
                </div>

                {/* Passphrase suggestion */}
                <button
                  type="button"
                  onClick={usePassphrase}
                  className="hb-btn hb-btn-ghost text-xs gap-1.5 self-start px-3 py-2"
                  style={{ color: "var(--accent)" }}
                >
                  <RefreshCw size={12} />
                  Suggest a passphrase
                </button>

                {passwordError && (
                  <p className="text-xs" style={{ color: "var(--danger)" }} role="alert">
                    {passwordError}
                  </p>
                )}
              </div>
            )}

            {/* ── Step 2: PIN Setup ── */}
            {step === 2 && (
              <div className="flex flex-col gap-5 flex-1">
                <div>
                  <h2 className="text-lg font-bold mb-1" style={{ color: "var(--text)" }}>
                    Quick Unlock PIN
                  </h2>
                  <p className="text-xs" style={{ color: "var(--text-dim)" }}>
                    Your PIN lets you unlock quickly without retyping your master password.
                    It's protected by both Argon2id and your Windows account — so stolen files can't be brute-forced.
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <label className="text-xs font-medium" htmlFor="pin-input" style={{ color: "var(--text-dim)" }}>
                    PIN (6–10 digits)
                  </label>
                  <input
                    id="pin-input"
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={10}
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                    className="hb-input font-mono text-center text-lg tracking-[0.4em]"
                    placeholder="——————"
                    autoFocus
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <label className="text-xs font-medium" htmlFor="pin-confirm" style={{ color: "var(--text-dim)" }}>
                    Confirm PIN
                  </label>
                  <input
                    id="pin-confirm"
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={10}
                    value={pinConfirm}
                    onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ""))}
                    className="hb-input font-mono text-center text-lg tracking-[0.4em]"
                    placeholder="——————"
                  />
                </div>

                {helloAvailable && (
                  <div
                    className="flex items-center justify-between p-4 rounded-card"
                    style={{ background: "var(--bg)", border: "1px solid var(--border)" }}
                  >
                    <div>
                      <div className="text-sm font-medium" style={{ color: "var(--text)" }}>
                        Windows Hello
                      </div>
                      <div className="text-xs" style={{ color: "var(--text-dim)" }}>
                        Unlock with face or fingerprint
                      </div>
                    </div>
                    <button
                      role="switch"
                      aria-checked={useHello}
                      onClick={() => setUseHello((v) => !v)}
                      className="relative w-11 h-6 rounded-full transition-colors duration-200"
                      style={{
                        background: useHello ? "var(--accent)" : "var(--border)",
                      }}
                    >
                      <span
                        className="absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200"
                        style={{ transform: useHello ? "translateX(20px)" : "translateX(0)" }}
                      />
                    </button>
                  </div>
                )}

                {pinError && (
                  <p className="text-xs" style={{ color: "var(--danger)" }} role="alert">
                    {pinError}
                  </p>
                )}

                {error && (
                  <p className="text-xs" style={{ color: "var(--danger)" }} role="alert">
                    {error}
                  </p>
                )}
              </div>
            )}

            {/* ── Step 3: Recovery Kit ── */}
            {step === 3 && (
              <div className="flex flex-col gap-5 flex-1">
                <div>
                  <h2 className="text-lg font-bold mb-1" style={{ color: "var(--text)" }}>
                    Your Recovery Key
                  </h2>
                  <p className="text-xs" style={{ color: "var(--text-dim)", lineHeight: 1.7 }}>
                    If you forget your master password, this key is your only way back in.
                    <strong style={{ color: "var(--warning)" }}> Save it somewhere safe — it won't be shown again.</strong>
                  </p>
                </div>

                {/* Recovery key display */}
                <div
                  className="p-4 rounded-card font-mono text-sm text-center select-all break-all"
                  style={{
                    background: "var(--bg)",
                    border: "1px solid var(--border)",
                    color: "var(--text)",
                    letterSpacing: "0.05em",
                    lineHeight: 2,
                  }}
                >
                  {recoveryKey || "Generating…"}
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={copyRecoveryKey}
                    className="hb-btn hb-btn-secondary flex-1 gap-2"
                  >
                    {copied ? <Check size={15} style={{ color: "var(--success)" }} /> : <Copy size={15} />}
                    {copied ? "Copied!" : "Copy"}
                  </button>
                </div>

                {/* Confirmation checkbox */}
                <label
                  className="flex items-start gap-3 cursor-pointer p-3 rounded-card"
                  style={{ background: "var(--bg)", border: "1px solid var(--border)" }}
                >
                  <div
                    onClick={() => setRecoverySaved((v) => !v)}
                    className="w-5 h-5 rounded border-2 shrink-0 mt-0.5 flex items-center justify-center transition-all duration-150 cursor-pointer"
                    style={{
                      borderColor: recoverySaved ? "var(--accent)" : "var(--border)",
                      background: recoverySaved ? "var(--accent)" : "transparent",
                    }}
                    role="checkbox"
                    aria-checked={recoverySaved}
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") setRecoverySaved((v) => !v); }}
                  >
                    {recoverySaved && <Check size={12} color="white" strokeWidth={3} />}
                  </div>
                  <span className="text-xs" style={{ color: "var(--text-dim)", lineHeight: 1.6 }}>
                    I have saved my recovery key in a safe place. I understand that HuskBox cannot recover it for me.
                  </span>
                </label>
              </div>
            )}

          </motion.div>
        </AnimatePresence>

        {/* Navigation */}
        <div className="flex items-center justify-between pt-6 mt-6 border-t border-[var(--border)]">
          <button
            type="button"
            onClick={back}
            className="hb-btn hb-btn-ghost gap-2 cursor-pointer"
            style={{ visibility: step === 0 ? "hidden" : "visible" }}
          >
            <ChevronLeft size={16} />
            Back
          </button>

          <button
            type="button"
            onClick={next}
            disabled={loading || (step === 3 && !recoverySaved)}
            className="hb-btn hb-btn-primary gap-2 min-w-32 py-2.5 px-5 font-semibold text-sm cursor-pointer shadow-md"
          >
            {loading ? (
              <span className="flex items-center gap-2">
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Creating…
              </span>
            ) : step === STEPS.length - 1 ? (
              <>
                Open Vault
                <ChevronRight size={16} />
              </>
            ) : (
              <>
                {step === 0 ? "Get Started" : "Continue"}
                <ChevronRight size={16} />
              </>
            )}
          </button>
        </div>
      </div>
    </div>

      {/* Step label */}
      <p className="mt-6 text-xs" style={{ color: "var(--text-dim)" }}>
        Step {step + 1} of {STEPS.length} — {STEPS[step]}
      </p>
    </div>
  );
}
