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

export interface TrashEntryItem {
  id: string;
  entry_type: "login" | "secure_note" | "card" | "identity";
  title: string;
  username?: string;
  url_patterns: string[];
  app_patterns: string[];
  tags: string[];
  favorite: boolean;
  deleted_at: string;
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

export interface ImportOptions {
  skip_duplicates: boolean;
  default_tag?: string | null;
}

export interface CsvPreviewRow {
  title: string;
  username?: string;
  url?: string;
  has_password: boolean;
  is_duplicate: boolean;
  skipped: boolean;
  skip_reason?: string;
}

export interface CsvImportPreview {
  format: string;
  headers: string[];
  total_rows: number;
  ready_count: number;
  duplicate_count: number;
  skipped_count: number;
  sample_rows: CsvPreviewRow[];
}

export interface ImportSummary {
  format: string;
  total_rows: number;
  imported_count: number;
  duplicate_count: number;
  skipped_count: number;
  errors: string[];
}

export interface ExportOptions {
  logins_only: boolean;
}

export interface ExportSummary {
  path: string;
  exported_count: number;
}

export interface HealthIssueItem {
  id: string;
  title: string;
  username?: string;
  reason: string;
}

export interface ReusedPasswordGroup {
  count: number;
  items: HealthIssueItem[];
}

export interface HealthAuditReport {
  score: number;
  total_logins: number;
  weak: HealthIssueItem[];
  reused_groups: ReusedPasswordGroup[];
  reused_count: number;
  stale: HealthIssueItem[];
  empty: HealthIssueItem[];
  insecure_urls: HealthIssueItem[];
}

export interface PasswordHistoryItem {
  id: number;
  changed_at: string;
}

export interface ExclusionRule {
  id: number;
  pattern: string;
  kind: "domain" | "app";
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

export const vaultUnlockRecovery = (recoveryKey: string, newMasterPassword: string) =>
  invoke<void>("vault_unlock_recovery", { recoveryKey, newMasterPassword });

export const vaultChangeMasterPassword = (currentPassword: string, newPassword: string) =>
  invoke<void>("vault_change_master_password", { currentPassword, newPassword });

export const vaultUnlockPin = (pin: string) =>
  invoke<void>("vault_unlock_pin", { pin });

export const vaultSetPin = (pin: string) =>
  invoke<void>("vault_set_pin", { pin });

export const vaultRemovePin = () =>
  invoke<void>("vault_remove_pin");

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

// ── Trash Bin ──────────────────────────────────────────────────────────────────

export const entriesListTrash = () =>
  invoke<TrashEntryItem[]>("entries_list_trash");

export const entryRestore = (id: string) =>
  invoke<void>("entry_restore", { id });

export const entryDeletePermanent = (id: string) =>
  invoke<void>("entry_delete_permanent", { id });

export const entriesEmptyTrash = () =>
  invoke<number>("entries_empty_trash");

// ── Health & Password History ──────────────────────────────────────────────────

export const vaultHealthAudit = () =>
  invoke<HealthAuditReport>("vault_health_audit");

export const entryGetHistory = (id: string) =>
  invoke<PasswordHistoryItem[]>("entry_get_history", { id });

export const entryRevealHistory = (id: string, historyId: number) =>
  invoke<string>("entry_reveal_history", { id, historyId });

export const entryRestoreHistory = (id: string, historyId: number) =>
  invoke<void>("entry_restore_history", { id, historyId });

// ── Autofill Exclusions ────────────────────────────────────────────────────────

export const exclusionsList = () =>
  invoke<ExclusionRule[]>("exclusions_list");

export const exclusionAdd = (pattern: string, kind: "domain" | "app") =>
  invoke<ExclusionRule>("exclusion_add", { pattern, kind });

export const exclusionRemove = (id: number) =>
  invoke<void>("exclusion_remove", { id });

// ── CSV Import ─────────────────────────────────────────────────────────────────

export const vaultPreviewCsv = (csvContent: string, options?: ImportOptions) =>
  invoke<CsvImportPreview>("vault_preview_csv", {
    csvContent,
    options: options ?? null,
  });

export const vaultImportCsv = (csvContent: string, options?: ImportOptions) =>
  invoke<ImportSummary>("vault_import_csv", {
    csvContent,
    options: options ?? null,
  });

export const vaultExportCsv = (options?: ExportOptions) =>
  invoke<ExportSummary>("vault_export_csv", {
    options: options ?? null,
  });

export const vaultPurgeEntries = (loginsOnly: boolean) =>
  invoke<number>("vault_purge_entries", { loginsOnly });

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

export const settingsGetCustomTheme = () =>
  invoke<string | null>("settings_get_custom_theme");

export const settingsSetCustomTheme = (themeJson: string) =>
  invoke<void>("settings_set_custom_theme", { themeJson });

export const settingsClearCustomTheme = () =>
  invoke<void>("settings_clear_custom_theme");
