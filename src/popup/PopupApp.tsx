// src/popup/PopupApp.tsx — Autofill popup window (320x160 px)
// Spec from UI_DESIGN.md:
//   - Rounded 14px, acrylic, subtle shadow, 1px border
//   - Header: HuskBox mark + site/app name
//   - Rows: avatar, title, username (dim), "Fill" button
//   - PIN auth step morphing in-place
//   - Non-stealing focus, keyboard navigable

import { useState } from "react";
import { motion } from "framer-motion";
import { Shield, Lock, Check } from "lucide-react";
import { LetterAvatar } from "@/components/LetterAvatar";

interface MatchItem {
  id: string;
  title: string;
  username: string;
}

export function PopupApp() {
  const [siteName] = useState("Login Detected");
  const [matches] = useState<MatchItem[]>([
    { id: "1", title: "Personal Account", username: "user@example.com" },
  ]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [step, setStep] = useState<"choose" | "pin" | "filled">("choose");
  const [pin, setPin] = useState("");

  const handleFill = () => {
    setStep("pin");
  };

  const handlePinSubmit = () => {
    setStep("filled");
    setTimeout(() => {
      // Auto-close/hide popup
      try {
        window.close();
      } catch {
        // window close
      }
    }, 600);
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98, y: 6 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.14, ease: "easeOut" }}
      className="w-full h-full min-h-[140px] p-3 rounded-2xl glass-card border border-[var(--border)] shadow-2xl flex flex-col justify-between bg-[var(--bg-elev)] text-[var(--text)] select-none overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]/60">
        <div className="flex items-center gap-1.5">
          <Shield className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span className="text-[11px] font-semibold text-[var(--text)]">{siteName}</span>
        </div>
        <span className="text-[10px] text-[var(--text-dim)] font-mono">HuskBox</span>
      </div>

      {/* Content by step */}
      {step === "choose" ? (
        <div className="flex flex-col gap-1 py-1">
          {matches.map((m, i) => (
            <div
              key={m.id}
              onClick={() => {
                setSelectedIdx(i);
                handleFill();
              }}
              className={`flex items-center justify-between p-2 rounded-xl cursor-pointer transition ${
                selectedIdx === i ? "bg-[var(--bg-hover)]" : "hover:bg-[var(--bg-hover)]/50"
              }`}
            >
              <div className="flex items-center gap-2.5 overflow-hidden">
                <LetterAvatar title={m.title} size="sm" />
                <div className="truncate">
                  <div className="text-xs font-medium truncate">{m.title}</div>
                  <div className="text-[10px] text-[var(--text-dim)] truncate">{m.username}</div>
                </div>
              </div>
              <button
                type="button"
                className="px-2.5 py-1 rounded-lg text-[10px] font-medium bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90 transition shadow-sm"
              >
                Fill
              </button>
            </div>
          ))}
        </div>
      ) : step === "pin" ? (
        <div className="flex flex-col items-center justify-center py-2 gap-2">
          <div className="text-[11px] font-medium text-[var(--text-dim)] flex items-center gap-1">
            <Lock className="w-3 h-3 text-[var(--accent)]" />
            <span>Enter PIN to Autofill</span>
          </div>
          <div className="flex gap-2 my-1">
            {[0, 1, 2, 3, 4, 5].map((idx) => (
              <div
                key={idx}
                className={`w-2.5 h-2.5 rounded-full border border-[var(--border)] ${
                  pin.length > idx ? "bg-[var(--accent)]" : "bg-[var(--border)]"
                }`}
              />
            ))}
          </div>
          <input
            type="password"
            autoFocus
            maxLength={6}
            value={pin}
            onChange={(e) => {
              const val = e.target.value.replace(/\D/g, "");
              setPin(val);
              if (val.length === 6) {
                handlePinSubmit();
              }
            }}
            placeholder="Type 6 digits..."
            className="w-28 text-center tracking-widest text-xs py-1 rounded-lg bg-[var(--bg)] border border-[var(--border)] font-mono focus:outline-none focus:border-[var(--accent)]"
          />
        </div>
      ) : (
        <div className="flex items-center justify-center py-4 gap-2 text-[var(--success)]">
          <Check className="w-5 h-5" />
          <span className="text-xs font-semibold">Credentials Filled</span>
        </div>
      )}

      {/* Footer hint */}
      <div className="pt-1.5 border-t border-[var(--border)]/40 flex justify-between text-[9px] text-[var(--text-dim)]">
        <span>↑↓ Select · Enter Fill</span>
        <span>ESC Dismiss</span>
      </div>
    </motion.div>
  );
}
