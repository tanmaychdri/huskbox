// src/lib/clipboard.ts — Safe clipboard copy with hash-checked auto-clear
// Offline-only (uses Web Crypto SHA-256). Only clears the clipboard if it still
// contains the exact secret copied by HuskBox so newer user copies are never lost.

let clearTimer: ReturnType<typeof setTimeout> | null = null;
let lastCopiedHashHex: string | null = null;

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function copyWithAutoClear(text: string, clearSecs = 15): Promise<void> {
  await navigator.clipboard.writeText(text);

  if (clearTimer) {
    clearTimeout(clearTimer);
    clearTimer = null;
  }

  if (clearSecs <= 0) {
    lastCopiedHashHex = null;
    return;
  }

  try {
    lastCopiedHashHex = await sha256Hex(text);
  } catch {
    lastCopiedHashHex = null;
    return;
  }

  const expectedHash = lastCopiedHashHex;
  clearTimer = setTimeout(() => {
    void (async () => {
      try {
        const current = await navigator.clipboard.readText();
        const currentHash = await sha256Hex(current);
        if (currentHash === expectedHash) {
          await navigator.clipboard.writeText("");
        }
      } catch {
        // Clipboard read may be unavailable when window is unfocused/locked.
      } finally {
        if (lastCopiedHashHex === expectedHash) {
          lastCopiedHashHex = null;
        }
        clearTimer = null;
      }
    })();
  }, clearSecs * 1000);
}
