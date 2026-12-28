// components/TitleBar.tsx — custom draggable title bar
// Uses Tauri window management; no focus steal; snap-layout friendly

import { getCurrentWindow } from "@tauri-apps/api/window";
import { useNavigate } from "react-router-dom";
import { Minus, Square, X } from "lucide-react";
import { useVaultStore } from "@/stores/vault";
import { vaultLock } from "@/lib/tauri";
import { HuskLogo } from "@/components/HuskLogo";

export function TitleBar() {
  const { status, lock } = useVaultStore();
  const navigate = useNavigate();
  const appWindow = getCurrentWindow();

  const handleMinimize = () => appWindow.minimize();
  const handleMaximize = () => appWindow.toggleMaximize();
  const handleClose = () => appWindow.close();

  const handleLock = async () => {
    try {
      await vaultLock();
    } finally {
      lock();
      navigate("/unlock");
    }
  };

  return (
    <div
      data-tauri-drag-region
      className="flex items-center justify-between h-10 px-4 select-none shrink-0"
      style={{
        background: "color-mix(in srgb, var(--bg) 70%, transparent)",
        borderBottom: "1px solid var(--border)",
      }}
    >
      {/* App identity */}
      <div data-tauri-drag-region className="flex items-center gap-2 pointer-events-none">
        <HuskLogo size={14} color="var(--text)" tight />
        <span
          className="font-semibold text-sm leading-none"
          style={{ color: "var(--text)" }}
        >
          HuskBox
        </span>
      </div>

      {/* Window controls */}
      <div className="flex items-center gap-1 z-10">
        {status === "unlocked" && (
          <button
            type="button"
            onClick={() => void handleLock()}
            className="hb-btn-ghost flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs mr-2 cursor-pointer"
            title="Lock vault"
            aria-label="Lock vault"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
              <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
            </svg>
            Lock
          </button>
        )}

        <button
          onClick={handleMinimize}
          className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          aria-label="Minimize"
        >
          <Minus size={14} style={{ color: "var(--text-dim)" }} />
        </button>
        <button
          onClick={handleMaximize}
          className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          aria-label="Maximize"
        >
          <Square size={12} style={{ color: "var(--text-dim)" }} />
        </button>
        <button
          onClick={handleClose}
          className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-[var(--bg-hover)] transition-colors group cursor-pointer"
          aria-label="Close"
        >
          <X size={14} className="group-hover:text-[var(--text)]" style={{ color: "var(--text-dim)" }} />
        </button>
      </div>
    </div>
  );
}
