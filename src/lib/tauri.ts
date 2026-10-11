// src/lib/tauri.ts — typed wrappers around Tauri IPC commands

import { invoke } from "@tauri-apps/api/core";

export interface EntryListItem {
  id: string;
  entry_type: "login" | "secure_note" | "card" | "identity";
  title: string;
  username?: string;
  url_patterns: string[];
  app_patterns: string[];
  tags: string[];
  favorite: boolean;
  updated_at: string;
  last_used_at?: string;
}

export interface EntryDraft {
  id?: string;
  entry_type: "login" | "secure_note" | "card" | "identity";
  title: string;
  username?: string;
  password?: string;
  url_patterns: string[];
  app_patterns: string[];
  notes?: string;
  tags: string[];
  favorite: boolean;
}

export interface AppSettings {
  theme: "dark" | "light" | "auto";
  accent_color: string;
  auto_lock_minutes: number;
  clipboard_clear_secs: number;
  start_with_windows: boolean;
  capture_protection: boolean;
  hello_grace_minutes: number;
}

export interface GeneratorOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  digits: boolean;
  symbols: boolean;
  passphrase: boolean;
  word_count?: number;
}

export interface KdfBenchmarkResult {
  elapsed_ms: number;
  m_cost: number;
  t_cost: number;
  p_cost: number;
}

export interface VaultCreateResult {
  recovery_key_display: string;
}

// ── Vault ──────────────────────────────────────────────────────────────────────

export const vaultExists = () => invoke<boolean>("vault_exists");
export const vaultHasPin = () => invoke<boolean>("vault_has_pin");
export const vaultHasFaceId = () => invoke<boolean>("vault_has_face_id");
export const vaultGetFaceTemplate = () => invoke<string | null>("vault_get_face_template");
export const vaultSetFaceId = (faceToken: string, templateData: string) =>
  invoke<void>("vault_set_face_id", { faceToken, templateData });
export const vaultUnlockFaceId = (faceToken: string) =>
  invoke<void>("vault_unlock_face_id", { faceToken });
export const vaultRemoveFaceId = () => invoke<void>("vault_remove_face_id");

export const vaultCreate = (masterPassword: string, pin?: string) =>
  invoke<VaultCreateResult>("vault_create", { masterPassword, pin: pin || null });

export const vaultUnlockMaster = (masterPassword: string) =>
  invoke<void>("vault_unlock_master", { masterPassword });

export const vaultUnlockPin = (pin: string) =>
  invoke<void>("vault_unlock_pin", { pin });

export const vaultSetPin = (pin: string) =>
  invoke<void>("vault_set_pin", { pin });

export const vaultLock = () => invoke<void>("vault_lock");
export const vaultReset = () => invoke<void>("vault_reset");

// ── Auth ───────────────────────────────────────────────────────────────────────

export const authCheckHelloAvailable = () =>
  invoke<boolean>("auth_check_hello_available");

// ── Entries ────────────────────────────────────────────────────────────────────

export const entriesList = (query?: string) =>
  invoke<EntryListItem[]>("entries_list", { query });

export interface Entry {
  id: string;
  entry_type: "login" | "secure_note" | "card" | "identity";
  title: string;
  username?: string;
  password?: string;
  url_patterns: string[];
  app_patterns: string[];
  notes?: string;
  tags: string[];
  favorite: boolean;
  created_at: string;
  updated_at: string;
  last_used_at?: string;
}

export const entryGet = (id: string) =>
  invoke<EntryListItem>("entry_get", { id });

export const entryGetFull = (id: string) =>
  invoke<Entry>("entry_get_full", { id });

export const entryReveal = (id: string) =>
  invoke<string>("entry_reveal", { id });

export const entrySave = (draft: EntryDraft) =>
  invoke<string>("entry_save", { draft });

export const entryDelete = (id: string) =>
  invoke<void>("entry_delete", { id });

// ── Generator ──────────────────────────────────────────────────────────────────

export const generatorGenerate = (opts: GeneratorOptions) =>
  invoke<string>("generator_generate", { opts });

// ── Crypto ─────────────────────────────────────────────────────────────────────

export const cryptoBenchmarkKdf = () =>
  invoke<KdfBenchmarkResult>("crypto_benchmark_kdf");

// ── Settings ───────────────────────────────────────────────────────────────────

export const settingsGet = () => invoke<AppSettings>("settings_get");
export const settingsSet = (settings: AppSettings) =>
  invoke<void>("settings_set", { settings });
