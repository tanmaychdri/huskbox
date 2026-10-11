// components/Toast.tsx — Global toast notifications with countdown progress
// UI_DESIGN.md: bottom-center, spring in, auto dismiss 3s / 15s with countdown

import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, AlertCircle, Info, Copy } from "lucide-react";

export interface ToastMessage {
  id: string;
  type?: "success" | "error" | "info" | "copy";
  title: string;
  duration?: number;
}

interface ToastContextType {
  showToast: (msg: Omit<ToastMessage, "id">) => void;
  copyToast: (fieldName: string, clearSecs?: number) => void;
}

const ToastContext = createContext<ToastContextType | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = useCallback((msg: Omit<ToastMessage, "id">) => {
    const id = Math.random().toString(36).substring(2, 9);
    const newToast: ToastMessage = { ...msg, id, duration: msg.duration ?? 3500 };
    setToasts((prev) => [...prev.slice(-2), newToast]);
  }, []);

  const copyToast = useCallback((fieldName: string, clearSecs = 15) => {
    showToast({
      type: "copy",
      title: `${fieldName} copied · clears in ${clearSecs}s`,
      duration: clearSecs * 1000,
    });
  }, [showToast]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ showToast, copyToast }}>
      {children}
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 items-center pointer-events-none">
        <AnimatePresence>
          {toasts.map((t) => (
            <ToastItem key={t.id} toast={t} onClose={() => removeToast(t.id)} />
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onClose }: { toast: ToastMessage; onClose: () => void }) {
  const duration = toast.duration ?? 3500;

  useEffect(() => {
    const timer = setTimeout(onClose, duration);
    return () => clearTimeout(timer);
  }, [duration, onClose]);

  const icon = {
    success: <Check className="w-4 h-4 text-[var(--success)]" />,
    error: <AlertCircle className="w-4 h-4 text-[var(--danger)]" />,
    info: <Info className="w-4 h-4 text-[var(--accent)]" />,
    copy: <Copy className="w-4 h-4 text-[var(--accent)]" />,
  }[toast.type ?? "info"];

  return (
    <motion.div
      initial={{ opacity: 0, y: 24, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 16, scale: 0.95 }}
      transition={{ type: "spring", damping: 25, stiffness: 350 }}
      className="pointer-events-auto flex flex-col overflow-hidden glass-card rounded-xl shadow-xl border border-[var(--border)] min-w-[280px] max-w-sm bg-[var(--bg-elev)] text-[var(--text)] text-xs"
    >
      <div className="flex items-center gap-2.5 px-4 py-2.5">
        <div className="shrink-0">{icon}</div>
        <span className="font-medium flex-1">{toast.title}</span>
      </div>
      {/* Progress countdown bar */}
      <motion.div
        className="h-0.5 bg-[var(--accent)] w-full origin-left"
        initial={{ scaleX: 1 }}
        animate={{ scaleX: 0 }}
        transition={{ duration: duration / 1000, ease: "linear" }}
      />
    </motion.div>
  );
}
