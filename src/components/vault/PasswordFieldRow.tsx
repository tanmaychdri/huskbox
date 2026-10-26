// src/components/vault/PasswordFieldRow.tsx
// Task 8 — Password field with reveal/hide toggle, countdown timer, auto-clear, copy button

import { useState, useEffect } from 'react';
import { Eye, EyeOff, Copy, Check, Loader2, Lock } from 'lucide-react';

interface PasswordFieldRowProps {
  /** The revealed password value, or null if not yet revealed */
  value: string | null;
  /** Called when the user requests to reveal the password */
  onReveal: () => Promise<void>;
  /** Called when the user clicks copy */
  onCopy: () => Promise<void>;
  /** Whether the password is currently revealed */
  revealed: boolean;
  /** Whether a reveal request is in-flight */
  isRevealing?: boolean;
  /** Countdown duration in seconds (default 15) */
  revealDuration?: number;
}

export function PasswordFieldRow({
  value,
  onReveal,
  onCopy,
  revealed,
  isRevealing = false,
  revealDuration = 15,
}: PasswordFieldRowProps) {
  const [countdown, setCountdown] = useState(0);
  const [copied, setCopied] = useState(false);

  // Start / reset the countdown whenever the password becomes revealed
  useEffect(() => {
    if (revealed && value) {
      setCountdown(revealDuration);
      const interval = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(interval);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return () => clearInterval(interval);
    } else {
      setCountdown(0);
    }
  }, [revealed, value, revealDuration]);

  const handleCopy = async () => {
    if (!value) return;
    await onCopy();
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Countdown ring progress (0–1)
  const progress = revealDuration > 0 ? countdown / revealDuration : 0;
  const circleLen = 2 * Math.PI * 9; // r=9
  const dashOffset = circleLen * (1 - progress);

  return (
    <div className="field-row password-field-row">
      <div className="field-row__label">
        <Lock size={13} className="field-row__icon" aria-hidden="true" />
        <span>Password</span>
      </div>

      <div className="field-row__value-wrap password-field-row__value-wrap">
        {/* Password value */}
        <span className={`field-row__value font-mono${revealed && value ? '' : ' field-row__value--masked'}`}>
          {revealed && value ? value : '••••••••••'}
        </span>

        {/* Countdown ring (shown while revealed) */}
        {revealed && countdown > 0 && (
          <span
            className="password-field-row__countdown"
            aria-label={`Password hides in ${countdown} seconds`}
            title={`Hides in ${countdown}s`}
          >
            <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
              <circle cx="11" cy="11" r="9" fill="none" stroke="var(--border)" strokeWidth="2" />
              <circle
                cx="11" cy="11" r="9"
                fill="none"
                stroke="var(--accent)"
                strokeWidth="2"
                strokeDasharray={circleLen}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
                style={{ transform: 'rotate(-90deg)', transformOrigin: '11px 11px', transition: 'stroke-dashoffset 1s linear' }}
              />
            </svg>
            <span className="password-field-row__countdown-num">{countdown}</span>
          </span>
        )}

        {/* Reveal / hide toggle */}
        <button
          className="field-row__copy-btn"
          onClick={onReveal}
          disabled={isRevealing}
          aria-label={revealed ? 'Hide password' : 'Reveal password'}
          title={revealed ? 'Hide' : 'Reveal'}
        >
          {isRevealing
            ? <Loader2 size={14} className="password-field-row__spinner" aria-hidden="true" />
            : revealed
              ? <EyeOff size={14} aria-hidden="true" />
              : <Eye size={14} aria-hidden="true" />
          }
        </button>

        {/* Copy button */}
        <button
          className="field-row__copy-btn"
          onClick={handleCopy}
          disabled={!revealed || !value || copied}
          aria-label={copied ? 'Copied!' : 'Copy password'}
          title={copied ? 'Copied!' : 'Copy password'}
        >
          {copied
            ? <Check size={14} className="field-row__copy-check" aria-hidden="true" />
            : <Copy size={14} aria-hidden="true" />
          }
        </button>
      </div>
    </div>
  );
}
