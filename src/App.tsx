import { useEffect, useCallback } from "react";
import { Routes, Route, Navigate, useNavigate } from "react-router-dom";
import { listen } from "@tauri-apps/api/event";
import {
  vaultExists,
  vaultLock,
  authCheckHelloAvailable,
  settingsGet,
  settingsGetCustomTheme,
} from "@/lib/tauri";
import { parseAndValidateTheme, applyCustomTheme } from "@/lib/theme";
import { useVaultStore } from "@/stores/vault";
import { TitleBar } from "@/components/TitleBar";
import { ToastProvider } from "@/components/Toast";
import { OnboardingPage } from "@/pages/OnboardingPage";
import { UnlockPage } from "@/pages/UnlockPage";
import { VaultPage } from "@/pages/VaultPage";

function applyResolvedTheme(theme: "dark" | "light" | "auto") {
  const resolved =
    theme === "auto"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : theme;
  document.documentElement.setAttribute("data-theme", resolved);
}

export default function App() {
  const { status, settings, setStatus, setSettings, setHelloAvailable, lock } = useVaultStore();
  const navigate = useNavigate();

  const handleLockAndRedirect = useCallback(async () => {
    try {
      await vaultLock();
    } finally {
      lock();
      navigate("/unlock");
    }
  }, [lock, navigate]);

  useEffect(() => {
    async function init() {
      try {
        const exists = await vaultExists();
        const hello = await authCheckHelloAvailable();
        const savedSettings = await settingsGet();
        setHelloAvailable(hello);
        setSettings(savedSettings);
        applyResolvedTheme(savedSettings.theme);

        // Apply persisted custom UI theme (if any) right on boot
        try {
          const rawTheme = await settingsGetCustomTheme();
          if (rawTheme) {
            applyCustomTheme(parseAndValidateTheme(rawTheme));
          }
        } catch (themeErr) {
          console.warn("Could not apply custom theme:", themeErr);
        }

        if (!exists) {
          setStatus("no-vault");
          navigate("/onboarding");
        } else {
          setStatus("locked");
          navigate("/unlock");
        }
      } catch (e) {
        console.error("Init error:", e);
        setStatus("locked");
        navigate("/unlock");
      }
    }

    if (status === "unknown") {
      init();
    }
  }, [status, navigate, setStatus, setSettings, setHelloAvailable]);

  // Listen for system tray "Lock Vault" and live custom theme changes from Rust
  useEffect(() => {
    let unlistenLock: (() => void) | undefined;
    let unlistenTheme: (() => void) | undefined;
    void listen("huskbox://locked", () => {
      lock();
      navigate("/unlock");
    }).then((fn) => {
      unlistenLock = fn;
    });
    void listen<string | null>("huskbox://theme-changed", (event) => {
      try {
        if (event.payload) {
          applyCustomTheme(parseAndValidateTheme(event.payload));
        } else {
          applyCustomTheme(null);
          applyResolvedTheme(settings?.theme ?? "dark");
        }
      } catch (err) {
        console.warn("Ignoring invalid theme update event:", err);
      }
    }).then((fn) => {
      unlistenTheme = fn;
    });
    return () => {
      unlistenLock?.();
      unlistenTheme?.();
    };
  }, [lock, navigate, settings?.theme]);

  // Track OS color scheme when theme is set to "auto"
  useEffect(() => {
    const theme = settings?.theme ?? "dark";
    applyResolvedTheme(theme);
    if (theme !== "auto" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyResolvedTheme("auto");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [settings?.theme]);

  // Auto-lock vault after configured idle period
  useEffect(() => {
    const minutes = settings?.auto_lock_minutes ?? 15;
    if (status !== "unlocked" || minutes <= 0) {
      return;
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    const resetTimer = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void handleLockAndRedirect();
      }, minutes * 60_000);
    };

    const events: Array<keyof WindowEventMap> = [
      "mousemove",
      "mousedown",
      "keydown",
      "wheel",
      "touchstart",
    ];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      if (timer) clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [status, settings?.auto_lock_minutes, handleLockAndRedirect]);

  return (
    <ToastProvider>
      <div
        className="flex flex-col w-full h-full"
        style={{ background: "transparent" }}
      >
        <TitleBar />
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden" style={{ background: "var(--bg)" }}>
          <Routes>
            <Route path="/onboarding" element={<OnboardingPage />} />
            <Route path="/unlock" element={<UnlockPage />} />
            <Route path="/vault/*" element={<VaultPage />} />
            <Route path="*" element={<Navigate to="/unlock" replace />} />
          </Routes>
        </div>
      </div>
    </ToastProvider>
  );
}
