// src/stores/vault.ts — Zustand vault store

import { create } from "zustand";
import type { EntryListItem, AppSettings } from "@/lib/tauri";

type VaultStatus = "unknown" | "no-vault" | "locked" | "unlocked";

interface VaultState {
  status: VaultStatus;
  entries: EntryListItem[];
  selectedEntryId: string | null;
  searchQuery: string;
  settings: AppSettings | null;
  helloAvailable: boolean;

  setStatus: (s: VaultStatus) => void;
  setEntries: (entries: EntryListItem[]) => void;
  setSelectedEntry: (id: string | null) => void;
  setSearchQuery: (q: string) => void;
  setSettings: (s: AppSettings) => void;
  setHelloAvailable: (v: boolean) => void;
  lock: () => void;
}

export const useVaultStore = create<VaultState>((set) => ({
  status: "unknown",
  entries: [],
  selectedEntryId: null,
  searchQuery: "",
  settings: null,
  helloAvailable: false,

  setStatus: (status) => set({ status }),
  setEntries: (entries) => set({ entries }),
  setSelectedEntry: (selectedEntryId) => set({ selectedEntryId }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSettings: (settings) => set({ settings }),
  setHelloAvailable: (helloAvailable) => set({ helloAvailable }),
  lock: () => set({ status: "locked", entries: [], selectedEntryId: null }),
}));
