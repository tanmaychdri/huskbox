// src/stores/vault.ts — Zustand vault store

import { create } from "zustand";
import type { EntryListItem, AppSettings } from "@/lib/tauri";
import type { CategoryFilter, SortOption } from "@/components/vault/types";

type VaultStatus = "unknown" | "no-vault" | "locked" | "unlocked";

interface VaultState {
  // ── Core state ────────────────────────────────────────────────────────────
  status: VaultStatus;
  entries: EntryListItem[];
  selectedEntryId: string | null;
  searchQuery: string;
  settings: AppSettings | null;
  helloAvailable: boolean;

  // ── Grid-specific state (Task 4) ──────────────────────────────────────────
  expandedCapsuleId: string | null;
  gridCategory: CategoryFilter;
  gridSort: SortOption;

  // ── Core actions ──────────────────────────────────────────────────────────
  setStatus: (s: VaultStatus) => void;
  setEntries: (entries: EntryListItem[]) => void;
  setSelectedEntry: (id: string | null) => void;
  setSearchQuery: (q: string) => void;
  setSettings: (s: AppSettings) => void;
  setHelloAvailable: (v: boolean) => void;
  lock: () => void;

  // ── Grid actions (Task 4) ─────────────────────────────────────────────────
  setExpandedCapsule: (id: string | null) => void;
  setGridCategory: (category: CategoryFilter) => void;
  setGridSort: (sort: SortOption) => void;
}

export const useVaultStore = create<VaultState>((set) => ({
  // ── Core defaults ─────────────────────────────────────────────────────────
  status: "unknown",
  entries: [],
  selectedEntryId: null,
  searchQuery: "",
  settings: null,
  helloAvailable: false,

  // ── Grid defaults ─────────────────────────────────────────────────────────
  expandedCapsuleId: null,
  gridCategory: "all",
  gridSort: "last_used",

  // ── Core actions ──────────────────────────────────────────────────────────
  setStatus: (status) => set({ status }),
  setEntries: (entries) => set({ entries }),
  setSelectedEntry: (selectedEntryId) => set({ selectedEntryId }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSettings: (settings) => set({ settings }),
  setHelloAvailable: (helloAvailable) => set({ helloAvailable }),
  lock: () => set({ status: "locked", entries: [], selectedEntryId: null, expandedCapsuleId: null }),

  // ── Grid actions ──────────────────────────────────────────────────────────
  setExpandedCapsule: (expandedCapsuleId) => set({ expandedCapsuleId }),
  setGridCategory: (gridCategory) => set({ gridCategory }),
  setGridSort: (gridSort) => set({ gridSort }),
}));
