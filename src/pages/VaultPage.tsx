// pages/VaultPage.tsx — Grid Vault (Apple-style capsule grid)
// Task 15: Replaces 3-pane layout with full-screen grid for vault entries.
// Generator / Settings / Health panels retained in sidebar main area.
// Strict rules: secrets never held in React state; reveal/copy fetch on-demand and auto-clear.

import { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Star, Key, FileText, CreditCard, User, Search, Plus, LayoutGrid, Command,
  Activity, Dna, Settings, Lock, Eye, EyeOff, Copy, Check, Hash, RotateCcw,
  Trash2, Edit3, Globe, AppWindow, Clock, Tag, Monitor, Palette, FileDown,
  AlertTriangle, ShieldCheck, Sun, Moon, ScanFace, RefreshCw, Download, Upload
} from "lucide-react";
import {
  entriesList, entryGetFull, entryReveal, entrySave, entryDelete,
  entriesListTrash, entryRestore, entryDeletePermanent, entriesEmptyTrash,
  vaultHealthAudit, vaultLock, settingsGet, settingsSet,
  settingsGetCustomTheme, settingsSetCustomTheme, settingsClearCustomTheme,
  vaultSetPin, vaultRemovePin, vaultHasPin,
  vaultChangeMasterPassword, exclusionsList, exclusionAdd, exclusionRemove,
  vaultHasFaceId, vaultRemoveFaceId, vaultPurgeEntries, generatorGenerate,
  type EntryListItem, type TrashEntryItem, type Entry, type EntryDraft, type AppSettings,
  type GeneratorOptions, type HealthAuditReport, type ExclusionRule
} from "@/lib/tauri";
import { copyWithAutoClear } from "@/lib/clipboard";
import {
  parseAndValidateTheme,
  applyCustomTheme,
  downloadThemeTemplate,
  type CustomTheme,
} from "@/lib/theme";
import { useVaultStore } from "@/stores/vault";
import { LetterAvatar } from "@/components/LetterAvatar";
import { EntryEditor } from "@/components/EntryEditor";
import { CommandPalette } from "@/components/CommandPalette";
import { FaceScannerModal } from "@/components/FaceScannerModal";
import { ImportCsvModal } from "@/components/ImportCsvModal";
import { ExportCsvModal } from "@/components/ExportCsvModal";
import { useToast } from "@/components/Toast";
import { VaultHeader, CapsuleGrid } from "@/components/vault";
import { useDebounce } from "@/hooks/useDebounce";
import { HuskLogo } from "@/components/HuskLogo";
import type { CategoryFilter, SortOption } from "@/components/vault";

type SidebarCategory = "all" | "favorites" | "login" | "secure_note" | "card" | "identity" | "trash" | "health" | "generator" | "settings";

const isVaultCategory = (cat: SidebarCategory): boolean => {
  return cat === "all" || cat === "favorites" || cat === "login" || cat === "secure_note" || cat === "card" || cat === "identity";
};

export function VaultPage() {
  const navigate = useNavigate();
  const { setStatus, setEntries: setStoreEntries, setSettings: setStoreSettings } = useVaultStore();
  const { showToast, copyToast } = useToast();

  // Navigation state
  const [category, setCategory] = useState<SidebarCategory>("all");
  const [entries, setEntries] = useState<EntryListItem[]>([]);
  const [trashEntries, setTrashEntries] = useState<TrashEntryItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<Entry | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  // ── Grid-specific state (Task 15) ───────────────────────────────────────
  const [expandedCapsuleId, setExpandedCapsuleId] = useState<string | null>(null);
  const [gridCategory, setGridCategory] = useState<CategoryFilter>("all");
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [gridSort, setGridSort] = useState<SortOption>("last_used");
  const [gridSearch, setGridSearch] = useState("");
  const debouncedGridSearch = useDebounce(gridSearch, 150);

  // Secret reveal state (kept for 3-pane compat — password health / editor)
  const [revealedPassword, setRevealedPassword] = useState<string | null>(null);
  const [revealCountdown, setRevealCountdown] = useState<number>(0);
  const [revealing, setRevealing] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Modals
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [purgeModalOpen, setPurgeModalOpen] = useState(false);
  const [purgeAllTypes, setPurgeAllTypes] = useState(false);
  const [purgeConfirmText, setPurgeConfirmText] = useState("");
  const [purging, setPurging] = useState(false);
  const [emptyTrashModalOpen, setEmptyTrashModalOpen] = useState(false);
  const [emptyingTrash, setEmptyingTrash] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [healthReport, setHealthReport] = useState<HealthAuditReport | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);

  // Settings
  const [settings, setSettings] = useState<AppSettings>({
    theme: "dark",
    accent_color: "#6C8CFF",
    auto_lock_minutes: 15,
    clipboard_clear_secs: 15,
    start_with_windows: false,
    capture_protection: true,
    hello_grace_minutes: 5,
  });

  const [hasPinConfigured, setHasPinConfigured] = useState<boolean>(false);
  const [newPin, setNewPin] = useState<string>("");
  const [savingPin, setSavingPin] = useState<boolean>(false);
  const [removingPin, setRemovingPin] = useState<boolean>(false);

  const [currentMasterPw, setCurrentMasterPw] = useState<string>("");
  const [newMasterPw, setNewMasterPw] = useState<string>("");
  const [changingMasterPw, setChangingMasterPw] = useState<boolean>(false);

  const [exclusions, setExclusions] = useState<ExclusionRule[]>([]);
  const [newExclusionPattern, setNewExclusionPattern] = useState<string>("");
  const [newExclusionKind, setNewExclusionKind] = useState<"domain" | "app">("domain");

  const [customTheme, setCustomTheme] = useState<CustomTheme | null>(null);
  const [themeError, setThemeError] = useState<string | null>(null);

  const [hasFaceId, setHasFaceId] = useState<boolean>(false);
  const [faceModalMode, setFaceModalMode] = useState<"enroll" | "verify" | null>(null);
  const [removingFaceId, setRemovingFaceId] = useState<boolean>(false);

  // Generator state for the standalone Generator page & new item creation
  const [genMode, setGenMode] = useState<"password" | "passphrase">("password");
  const [genLength, setGenLength] = useState<number>(20);
  const [genUppercase, setGenUppercase] = useState<boolean>(true);
  const [genLowercase, setGenLowercase] = useState<boolean>(true);
  const [genDigits, setGenDigits] = useState<boolean>(true);
  const [genSymbols, setGenSymbols] = useState<boolean>(true);
  const [genWordCount, setGenWordCount] = useState<number>(4);
  const [generatedPassword, setGeneratedPassword] = useState<string>("");
  const [generatingPassword, setGeneratingPassword] = useState<boolean>(false);
  const [copiedGenPassword, setCopiedGenPassword] = useState<boolean>(false);
  const [generatorPasswordForNewItem, setGeneratorPasswordForNewItem] = useState<string | undefined>(undefined);

  const generatePassword = useCallback(async () => {
    setGeneratingPassword(true);
    try {
      const opts: GeneratorOptions = {
        length: genLength,
        uppercase: genUppercase,
        lowercase: genLowercase,
        digits: genDigits,
        symbols: genSymbols,
        passphrase: genMode === "passphrase",
        word_count: genWordCount,
      };
      const res = await generatorGenerate(opts);
      setGeneratedPassword(res);
    } catch (e) {
      console.error("Generator error:", e);
    } finally {
      setGeneratingPassword(false);
    }
  }, [genLength, genUppercase, genLowercase, genDigits, genSymbols, genMode, genWordCount]);

  useEffect(() => {
    if (category === "generator") {
      generatePassword();
    }
  }, [category, generatePassword]);

  const handleCopyGenPassword = async () => {
    if (!generatedPassword) return;
    try {
      await copyWithAutoClear(generatedPassword, settings.clipboard_clear_secs);
      setCopiedGenPassword(true);
      if (settings.clipboard_clear_secs > 0) {
        copyToast("Password", settings.clipboard_clear_secs);
      } else {
        showToast({ type: "success", title: "Password copied" });
      }
      setTimeout(() => setCopiedGenPassword(false), 2000);
    } catch {
      showToast({ type: "error", title: "Clipboard write failed" });
    }
  };

  const genStrengthScore = genMode === "passphrase"
    ? Math.min(100, genWordCount * 25)
    : Math.min(100, Math.round((genLength / 32) * 100));

  // Category change handler — keeps left sidebar and VaultHeader grid filter in sync
  const handleSelectCategory = useCallback((cat: SidebarCategory) => {
    setCategory(cat);
    setSearchQuery("");
    if (isVaultCategory(cat)) {
      setGridCategory(cat as CategoryFilter);
      setActiveTag(null);
      setExpandedCapsuleId(null);
    }
  }, []);

  // Tag filter handler — jumps straight to vault grid filtered by tag
  const handleSelectTag = useCallback((tag: string) => {
    setCategory("all");
    setGridCategory("all");
    setExpandedCapsuleId(null);
    setActiveTag((prev) => (prev === tag ? null : tag));
  }, []);

  // Load entries (and keep global store in sync for CommandPalette)
  const fetchEntries = useCallback(async () => {
    try {
      const [list, trashed] = await Promise.all([entriesList(), entriesListTrash()]);
      setEntries(list);
      setStoreEntries(list);
      setTrashEntries(trashed);
    } catch (e) {
      console.error("Failed to fetch entries:", e);
    }
  }, [setStoreEntries]);

  useEffect(() => {
    fetchEntries();
    // Load app settings
    settingsGet().then((s) => {
      setSettings(s);
      document.documentElement.setAttribute("data-theme", s.theme === "auto" ? "dark" : s.theme);
    }).catch(console.error);

    // Check if PIN is configured
    vaultHasPin().then(setHasPinConfigured).catch(() => { });
    // Check if Face ID is configured
    vaultHasFaceId().then(setHasFaceId).catch(() => { });
    // Load autofill exclusions
    exclusionsList().then(setExclusions).catch(() => { });
    // Load active custom UI theme metadata
    settingsGetCustomTheme()
      .then((raw) => {
        if (raw) {
          const parsed = parseAndValidateTheme(raw);
          setCustomTheme(parsed);
        }
      })
      .catch(() => { });
  }, [fetchEntries]);

  // Filter entries (legacy — used for sidebar counts)
  const filteredEntries = useMemo(() => {
    if (!isVaultCategory(category)) {
      return [];
    }

    return entries.filter((item) => {
      // Category filter
      if (category === "favorites" && !item.favorite) return false;
      if (category === "login" && item.entry_type !== "login") return false;
      if (category === "secure_note" && item.entry_type !== "secure_note") return false;
      if (category === "card" && item.entry_type !== "card") return false;
      if (category === "identity" && item.entry_type !== "identity") return false;

      // Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = item.title.toLowerCase().includes(q);
        const matchesUser = item.username?.toLowerCase().includes(q);
        const matchesTag = item.tags?.some((t) => t.toLowerCase().includes(q));
        if (!matchesTitle && !matchesUser && !matchesTag) return false;
      }

      return true;
    });
  }, [entries, category, searchQuery]);

  // ── Grid filtered + sorted entries (Task 15) ────────────────────────────
  const gridEntries = useMemo(() => {
    let result = entries.filter((item) => {
      // Category filter
      if (gridCategory === "favorites" && !item.favorite) return false;
      if (gridCategory === "login" && item.entry_type !== "login") return false;
      if (gridCategory === "secure_note" && item.entry_type !== "secure_note") return false;
      if (gridCategory === "card" && item.entry_type !== "card") return false;
      if (gridCategory === "identity" && item.entry_type !== "identity") return false;

      // Sidebar tag filter
      if (activeTag) {
        const hasTag = item.tags?.some((t) => t.toLowerCase() === activeTag.toLowerCase());
        if (!hasTag) return false;
      }

      // Search filter (debounced)
      if (debouncedGridSearch.trim()) {
        const q = debouncedGridSearch.toLowerCase();
        const matchesTitle = item.title.toLowerCase().includes(q);
        const matchesUser = item.username?.toLowerCase().includes(q);
        const matchesUrl = item.url_patterns?.some((u) => u.toLowerCase().includes(q));
        const matchesTag = item.tags?.some((t) => t.toLowerCase().includes(q));
        if (!matchesTitle && !matchesUser && !matchesUrl && !matchesTag) return false;
      }

      return true;
    });

    // Sort
    result = [...result].sort((a, b) => {
      if (gridSort === "alphabetical") {
        return a.title.localeCompare(b.title);
      }
      if (gridSort === "recently_added") {
        return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
      }
      // last_used (default)
      const aTime = a.last_used_at ? new Date(a.last_used_at).getTime() : 0;
      const bTime = b.last_used_at ? new Date(b.last_used_at).getTime() : 0;
      return bTime - aTime;
    });

    return result;
  }, [entries, gridCategory, activeTag, gridSort, debouncedGridSearch]);

  // Unique tags with live counts for the sidebar Tags section
  const tagCounts = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    for (const item of entries) {
      for (const raw of item.tags || []) {
        const trimmed = raw.trim();
        if (!trimmed) continue;
        const key = trimmed.toLowerCase();
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(key, { label: trimmed, count: 1 });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [entries]);

  // Synchronize selectedId with current filtered entries and category
  useEffect(() => {
    if (!isVaultCategory(category)) {
      if (selectedId !== null) {
        setSelectedId(null);
      }
      return;
    }

    if (filteredEntries.length === 0) {
      if (selectedId !== null) {
        setSelectedId(null);
      }
      return;
    }

    const currentExists = filteredEntries.some((e) => e.id === selectedId);
    if (!currentExists) {
      setSelectedId(filteredEntries[0].id);
    }
  }, [category, filteredEntries, selectedId]);

  const handleSavePin = async () => {
    if (newPin.length < 4) {
      showToast({ title: "PIN must be at least 4 digits", type: "error" });
      return;
    }
    setSavingPin(true);
    try {
      await vaultSetPin(newPin);
      setHasPinConfigured(true);
      setNewPin("");
      showToast({ title: "PIN updated successfully! You can now unlock with PIN.", type: "success" });
    } catch (err: unknown) {
      showToast({ title: typeof err === "string" ? err : "Failed to set PIN", type: "error" });
    } finally {
      setSavingPin(false);
    }
  };

  const handleRemovePin = async () => {
    setRemovingPin(true);
    try {
      await vaultRemovePin();
      setHasPinConfigured(false);
      setNewPin("");
      showToast({ title: "PIN unlock removed", type: "info" });
    } catch (err: unknown) {
      showToast({ title: typeof err === "string" ? err : "Failed to remove PIN", type: "error" });
    } finally {
      setRemovingPin(false);
    }
  };

  const handleChangeMasterPassword = async () => {
    if (!currentMasterPw || newMasterPw.length < 8) {
      showToast({
        title: "Enter current password and a new password (min 8 characters)",
        type: "error",
      });
      return;
    }
    setChangingMasterPw(true);
    try {
      await vaultChangeMasterPassword(currentMasterPw, newMasterPw);
      setCurrentMasterPw("");
      setNewMasterPw("");
      showToast({ title: "Master password updated successfully", type: "success" });
    } catch (err: unknown) {
      showToast({
        title: typeof err === "string" ? err : "Failed to change master password",
        type: "error",
      });
    } finally {
      setChangingMasterPw(false);
    }
  };

  const handleAddExclusion = async () => {
    const pattern = newExclusionPattern.trim();
    if (!pattern) return;
    try {
      await exclusionAdd(pattern, newExclusionKind);
      setNewExclusionPattern("");
      const updated = await exclusionsList();
      setExclusions(updated);
      showToast({ title: `Added ${newExclusionKind} exclusion`, type: "success" });
    } catch (err: unknown) {
      showToast({
        title: typeof err === "string" ? err : "Failed to add exclusion",
        type: "error",
      });
    }
  };

  const handleRemoveExclusion = async (id: number) => {
    try {
      await exclusionRemove(id);
      setExclusions((prev) => prev.filter((r) => r.id !== id));
    } catch {
      showToast({ title: "Failed to remove exclusion", type: "error" });
    }
  };

  const handleImportThemeFile = async (file: File | undefined) => {
    if (!file) return;
    setThemeError(null);
    try {
      const raw = await file.text();
      const validated = parseAndValidateTheme(raw);
      await settingsSetCustomTheme(JSON.stringify(validated, null, 2));
      applyCustomTheme(validated);
      setCustomTheme(validated);
      showToast({
        title: `Applied custom theme: ${validated.name}`,
        type: "success",
      });
    } catch (err: unknown) {
      const msg =
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "Could not import theme file.";
      setThemeError(msg);
      showToast({ title: msg, type: "error" });
    }
  };

  const handleResetCustomTheme = async () => {
    setThemeError(null);
    try {
      await settingsClearCustomTheme();
      applyCustomTheme(null);
      setCustomTheme(null);
      const resolved =
        settings.theme === "auto"
          ? window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light"
          : settings.theme;
      document.documentElement.setAttribute("data-theme", resolved);
      showToast({ title: "Reverted to built-in theme", type: "info" });
    } catch {
      showToast({ title: "Failed to reset theme", type: "error" });
    }
  };

  const handleRemoveFaceId = async () => {
    setRemovingFaceId(true);
    try {
      await vaultRemoveFaceId();
      setHasFaceId(false);
      showToast({ title: "Face ID profile removed", type: "success" });
    } catch (err: unknown) {
      showToast({ title: typeof err === "string" ? err : "Failed to remove Face ID", type: "error" });
    } finally {
      setRemovingFaceId(false);
    }
  };

  // Load full details for selected entry
  useEffect(() => {
    if (!selectedId) {
      setSelectedEntry(null);
      setRevealedPassword(null);
      return;
    }

    setRevealedPassword(null);
    setRevealCountdown(0);

    entryGetFull(selectedId)
      .then((full) => setSelectedEntry(full))
      .catch((e) => {
        console.error("Failed to get full entry:", e);
        setSelectedEntry(null);
      });
  }, [selectedId]);

  // Countdown timer for revealed password auto-hide (15s)
  useEffect(() => {
    if (revealCountdown <= 0) {
      setRevealedPassword(null);
      return;
    }
    const timer = setInterval(() => {
      setRevealCountdown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [revealCountdown]);

  // Lock vault action
  const handleLock = useCallback(async () => {
    await vaultLock();
    setStatus("locked");
    navigate("/unlock");
  }, [setStatus, navigate]);

  // Reveal password
  const handleRevealPassword = async () => {
    if (revealedPassword) {
      setRevealedPassword(null);
      setRevealCountdown(0);
      return;
    }

    if (!selectedId) return;
    setRevealing(true);
    try {
      const pw = await entryReveal(selectedId);
      setRevealedPassword(pw);
      setRevealCountdown(15);
    } catch (e) {
      showToast({ type: "error", title: "Failed to reveal secret" });
    } finally {
      setRevealing(false);
    }
  };

  // Copy field with real hash-checked clipboard auto-clear
  const handleCopy = async (fieldName: string, textToCopy?: string) => {
    if (!textToCopy) return;
    try {
      await copyWithAutoClear(textToCopy, settings.clipboard_clear_secs);
      setCopiedField(fieldName);
      if (settings.clipboard_clear_secs > 0) {
        copyToast(fieldName, settings.clipboard_clear_secs);
      } else {
        showToast({ type: "success", title: `${fieldName} copied` });
      }
      setTimeout(() => setCopiedField(null), 2000);
    } catch (e) {
      showToast({ type: "error", title: "Clipboard write failed" });
    }
  };

  // Copy password securely
  const handleCopyPassword = async () => {
    if (!selectedId) return;
    try {
      const pw = await entryReveal(selectedId);
      await copyWithAutoClear(pw, settings.clipboard_clear_secs);
      setCopiedField("password");
      if (settings.clipboard_clear_secs > 0) {
        copyToast("Password", settings.clipboard_clear_secs);
      } else {
        showToast({ type: "success", title: "Password copied" });
      }
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      showToast({ type: "error", title: "Could not copy password" });
    }
  };

  // Toggle favorite
  const handleToggleFavorite = async (entryItem: EntryListItem) => {
    try {
      const draft: EntryDraft = {
        id: entryItem.id,
        entry_type: entryItem.entry_type,
        title: entryItem.title,
        username: entryItem.username,
        url_patterns: entryItem.url_patterns,
        app_patterns: entryItem.app_patterns,
        tags: entryItem.tags,
        favorite: !entryItem.favorite,
      };
      await entrySave(draft);
      await fetchEntries();
      if (selectedEntry && selectedEntry.id === entryItem.id) {
        setSelectedEntry({ ...selectedEntry, favorite: !entryItem.favorite });
      }
    } catch (e) {
      console.error("Favorite toggle error:", e);
    }
  };

  // ── Grid handlers (Task 15) ────────────────────────────────────────────
  const handleGridExpand = useCallback((id: string) => {
    setExpandedCapsuleId(id);
  }, []);

  const handleGridCollapse = useCallback(() => {
    setExpandedCapsuleId(null);
  }, []);

  const handleGridToggleFavorite = useCallback(async (id: string) => {
    const item = entries.find((e) => e.id === id);
    if (item) await handleToggleFavorite(item);
  }, [entries]);

  const handleGridEdit = useCallback((id: string) => {
    // Reuse existing full-entry editor modal
    entryGetFull(id).then((full) => {
      setEditingEntry(full);
      setEditorOpen(true);
    }).catch(console.error);
  }, []);

  const handleGridDelete = useCallback(async (id: string) => {
    setExpandedCapsuleId(null);
    await handleDelete(id);
  }, []);

  const handleGridNewEntry = useCallback(() => {
    setEditingEntry(null);
    setGeneratorPasswordForNewItem(undefined);
    setEditorOpen(true);
  }, []);

  // Save entry handler
  const handleSaveDraft = async (draft: EntryDraft) => {
    const id = await entrySave(draft);
    await fetchEntries();
    setSelectedId(id);
    showToast({ type: "success", title: "Item saved to vault" });
  };

  // Move entry to Trash Bin handler
  const handleDelete = async (id: string) => {
    try {
      await entryDelete(id);
      setDeleteConfirmId(null);
      if (selectedId === id) setSelectedId(null);
      await fetchEntries();
      showToast({ type: "info", title: "Moved to Trash" });
    } catch (e) {
      showToast({ type: "error", title: "Failed to move item to Trash" });
    }
  };

  // Restore entry from Trash Bin
  const handleRestoreFromTrash = async (id: string) => {
    try {
      await entryRestore(id);
      await fetchEntries();
      showToast({ type: "success", title: "Item restored to vault" });
    } catch {
      showToast({ type: "error", title: "Failed to restore item" });
    }
  };

  // Permanently delete a single item from Trash Bin
  const handleDeletePermanent = async (id: string) => {
    try {
      await entryDeletePermanent(id);
      await fetchEntries();
      showToast({ type: "info", title: "Item permanently deleted" });
    } catch {
      showToast({ type: "error", title: "Failed to permanently delete item" });
    }
  };

  // Empty entire Trash Bin
  const handleEmptyTrash = async () => {
    setEmptyingTrash(true);
    try {
      const count = await entriesEmptyTrash();
      setEmptyTrashModalOpen(false);
      await fetchEntries();
      showToast({
        type: "info",
        title: `Emptied Trash (${count} ${count === 1 ? "item" : "items"} deleted)`,
      });
    } catch {
      showToast({ type: "error", title: "Failed to empty Trash" });
    } finally {
      setEmptyingTrash(false);
    }
  };

  // Purge all passwords (or all vault entries) handler
  const handlePurge = async () => {
    setPurging(true);
    try {
      const loginsOnly = !purgeAllTypes;
      const deletedCount = await vaultPurgeEntries(loginsOnly);
      setPurgeModalOpen(false);
      setPurgeAllTypes(false);
      setPurgeConfirmText("");
      setSelectedId(null);
      setExpandedCapsuleId(null);
      setRevealedPassword(null);
      await fetchEntries();
      showToast({
        type: "info",
        title: `Purged ${deletedCount} ${loginsOnly ? (deletedCount === 1 ? "password" : "passwords") : (deletedCount === 1 ? "item" : "items")} from vault`,
      });
    } catch (err: unknown) {
      showToast({
        type: "error",
        title: typeof err === "string" ? err : "Failed to purge vault items",
      });
    } finally {
      setPurging(false);
    }
  };

  // Load real password health audit when opening the Health view
  const runHealthAudit = useCallback(async () => {
    setLoadingHealth(true);
    try {
      const report = await vaultHealthAudit();
      setHealthReport(report);
    } catch (e) {
      console.error("Health audit failed:", e);
      showToast({ type: "error", title: "Failed to run password health audit" });
    } finally {
      setLoadingHealth(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (category === "health") {
      void runHealthAudit();
    }
  }, [category, runHealthAudit]);

  // Update setting (and sync global store so auto-lock / theme:auto update immediately)
  const updateSetting = async <K extends keyof AppSettings>(key: K, val: AppSettings[K]) => {
    const next = { ...settings, [key]: val };
    setSettings(next);
    setStoreSettings(next);
    if (key === "theme") {
      const resolved =
        val === "auto"
          ? window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light"
          : (val as string);
      document.documentElement.setAttribute("data-theme", resolved);
    }
    try {
      await settingsSet(next);
    } catch {
      showToast({ type: "error", title: "Failed to save setting" });
    }
  };

  // Global Keyboard Shortcuts & Escape handling for confirmation modals
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (deleteConfirmId) {
          setDeleteConfirmId(null);
          return;
        }
        if (emptyTrashModalOpen && !emptyingTrash) {
          setEmptyTrashModalOpen(false);
          return;
        }
        if (purgeModalOpen && !purging) {
          setPurgeModalOpen(false);
          return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setEditingEntry(null);
        setEditorOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") {
        e.preventDefault();
        handleLock();
      } else if (e.key === "/" && document.activeElement?.tagName !== "INPUT" && document.activeElement?.tagName !== "TEXTAREA") {
        e.preventDefault();
        document.getElementById("vault-search")?.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleLock, deleteConfirmId, emptyTrashModalOpen, emptyingTrash, purgeModalOpen, purging]);

  // Counts for sidebar badges
  const counts = useMemo(() => {
    return {
      all: entries.length,
      favorites: entries.filter((e) => e.favorite).length,
      login: entries.filter((e) => e.entry_type === "login").length,
      secure_note: entries.filter((e) => e.entry_type === "secure_note").length,
      card: entries.filter((e) => e.entry_type === "card").length,
      identity: entries.filter((e) => e.entry_type === "identity").length,
    };
  }, [entries]);

  return (
    <div className="flex w-full h-[calc(100vh-42px)] overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      {/* ── Pane 1: Sidebar ──────────────────────────────────────────────── */}
      <aside className="w-60 shrink-0 border-r border-[var(--border)] bg-[var(--bg-elev)]/50 flex flex-col justify-between select-none">
        <div className="p-3 flex flex-col gap-5 overflow-y-auto flex-1 min-h-0">
          {/* Categories */}
          <div className="flex flex-col gap-0.5">
            <div className="px-3 py-1 text-[10px] font-semibold text-[var(--text-dim)] uppercase tracking-wider">
              Vault Items
            </div>

            {[
              { id: "all", label: "All Items", icon: LayoutGrid, count: counts.all },
              { id: "favorites", label: "Favorites", icon: Star, count: counts.favorites },
              { id: "login", label: "Logins", icon: Key, count: counts.login },
              { id: "secure_note", label: "Secure Notes", icon: FileText, count: counts.secure_note },
              { id: "card", label: "Cards", icon: CreditCard, count: counts.card },
              { id: "identity", label: "Identities", icon: User, count: counts.identity },
              { id: "trash", label: "Trash", icon: Trash2, count: trashEntries.length },
            ].map((item) => {
              const active = category === item.id && !activeTag;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectCategory(item.id as SidebarCategory)}
                  className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${active
                    ? "bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm"
                    : "text-[var(--text)] hover:bg-[var(--bg-hover)]"
                    }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className={`w-4 h-4 ${active ? "text-current" : "text-[var(--text-dim)]"}`} />
                    <span>{item.label}</span>
                  </div>
                  {item.count > 0 && (
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono ${active ? "bg-[var(--accent-fg)]/20 text-[var(--accent-fg)]" : "bg-[var(--bg-hover)] text-[var(--text-dim)]"
                        }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Dynamic Tags Section */}
          <div className="flex flex-col gap-0.5">
            <div className="px-3 py-1 flex items-center justify-between">
              <span className="text-[10px] font-semibold text-[var(--text-dim)] uppercase tracking-wider">
                Tags
              </span>
              {activeTag && (
                <button
                  type="button"
                  onClick={() => setActiveTag(null)}
                  className="text-[10px] text-[var(--text-dim)] hover:text-[var(--text)] underline cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>

            {tagCounts.length === 0 ? (
              <div className="px-3 py-1.5 text-[11px] text-[var(--text-dim)]/80 leading-relaxed">
                Add tags to items to filter them here.
              </div>
            ) : (
              <div className="flex flex-col gap-0.5 max-h-40 overflow-y-auto">
                {tagCounts.slice(0, 12).map((tagItem) => {
                  const isActive =
                    isVaultCategory(category) &&
                    activeTag?.toLowerCase() === tagItem.label.toLowerCase();
                  return (
                    <button
                      key={tagItem.label.toLowerCase()}
                      type="button"
                      onClick={() => handleSelectTag(tagItem.label)}
                      className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${isActive
                        ? "bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm"
                        : "text-[var(--text)] hover:bg-[var(--bg-hover)]"
                        }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Hash className={`w-3.5 h-3.5 shrink-0 ${isActive ? "text-current" : "text-[var(--text-dim)]"}`} />
                        <span className="truncate">{tagItem.label}</span>
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono shrink-0 ml-2 ${isActive ? "bg-[var(--accent-fg)]/20 text-[var(--accent-fg)]" : "bg-[var(--bg-hover)] text-[var(--text-dim)]"
                          }`}
                      >
                        {tagItem.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Tools & Security */}
          <div className="flex flex-col gap-0.5">
            <div className="px-3 py-1 text-[10px] font-semibold text-[var(--text-dim)] uppercase tracking-wider">
              Tools &amp; Security
            </div>

            {[
              { id: "health", label: "Password Health", icon: Activity },
              { id: "generator", label: "Generator", icon: Dna },
              { id: "settings", label: "Settings", icon: Settings },
            ].map((item) => {
              const active = category === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectCategory(item.id as SidebarCategory)}
                  className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${active
                    ? "bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm"
                    : "text-[var(--text)] hover:bg-[var(--bg-hover)]"
                    }`}
                >
                  <Icon className={`w-4 h-4 ${active ? "text-current" : "text-[var(--text-dim)]"}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium text-[var(--text)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Command className="w-4 h-4 text-[var(--text-dim)]" />
                <span>Quick Search</span>
              </span>
              <kbd className="px-1.5 py-0.5 text-[9px] font-mono bg-[var(--bg-hover)] text-[var(--text-dim)] border border-[var(--border)] rounded">
                Ctrl+K
              </kbd>
            </button>
          </div>

          {/* Vault Security Status Card */}
          <button
            type="button"
            onClick={() => handleSelectCategory("settings")}
            className="mt-auto w-full text-left p-3 rounded-xl bg-[var(--bg)]/70 border border-[var(--border)] hover:border-[var(--text-dim)] transition flex flex-col gap-2 cursor-pointer shrink-0"
          >
            <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--text-dim)]">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--text)]" />
                <span>Vault Status</span>
              </span>
              <span>Offline</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-[10px]">
              <div className="flex flex-col">
                <span className="text-[var(--text-dim)]">PIN</span>
                <span className="font-semibold text-[var(--text)]">
                  {hasPinConfigured ? "On" : "Off"}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[var(--text-dim)]">Face ID</span>
                <span className="font-semibold text-[var(--text)]">
                  {hasFaceId ? "On" : "Off"}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[var(--text-dim)]">Lock</span>
                <span className="font-semibold text-[var(--text)]">
                  {settings.auto_lock_minutes > 0 ? `${settings.auto_lock_minutes}m` : "Off"}
                </span>
              </div>
            </div>
          </button>
        </div>

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-[var(--border)] flex flex-col gap-2 shrink-0">
          <button
            type="button"
            onClick={handleLock}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium text-[var(--text)] hover:bg-[var(--bg-hover)] transition border border-[var(--border)] cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[var(--text-dim)]" />
              <span>Lock Vault</span>
            </div>
            <kbd className="px-1.5 py-0.5 text-[9px] font-mono bg-[var(--bg-hover)] text-[var(--text-dim)] border border-[var(--border)] rounded">Ctrl+L</kbd>
          </button>
          <div className="px-3 text-[10px] text-[var(--text-dim)] flex justify-between items-center">
            <span className="flex items-center gap-1.5">
              <HuskLogo size={12} color="var(--accent)" tight />
              <span>HuskBox v0.2.0</span>
            </span>
            <span className="flex items-center gap-1 text-[var(--text-dim)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--text)] inline-block" />
              Encrypted
            </span>
          </div>
        </div>
      </aside>

      {/* ── Vault Grid (replaces Pane 2 + Pane 3 entry detail) ─────────── */}
      {isVaultCategory(category) && (
        <section className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* VaultHeader: search, category, sort, new, lock */}
          <VaultHeader
            searchQuery={gridSearch}
            onSearchChange={setGridSearch}
            category={gridCategory}
            onCategoryChange={(cat) => {
              setCategory(cat as SidebarCategory);
              setGridCategory(cat);
              setActiveTag(null);
              setExpandedCapsuleId(null);
            }}
            sortBy={gridSort}
            onSortChange={setGridSort}
            onNewEntry={handleGridNewEntry}
            onLock={handleLock}
            entriesCount={gridEntries.length}
          />
          {activeTag && (
            <div className="px-6 py-2 border-b border-[var(--border)]/60 bg-[var(--bg-elev)]/40 flex items-center justify-between text-xs shrink-0">
              <span className="flex items-center gap-1.5 text-[var(--text-dim)]">
                <Tag className="w-3.5 h-3.5" />
                <span>Filtering by tag:</span>
                <span className="px-2 py-0.5 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-[11px] font-medium">
                  #{activeTag}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setActiveTag(null)}
                className="text-[11px] text-[var(--text-dim)] hover:text-[var(--text)] underline cursor-pointer"
              >
                Clear filter
              </button>
            </div>
          )}
          {/* CapsuleGrid: responsive animated grid */}
          <div className="flex-1 overflow-y-auto">
            <CapsuleGrid
              entries={gridEntries}
              expandedId={expandedCapsuleId}
              onExpand={handleGridExpand}
              onCollapse={handleGridCollapse}
              onToggleFavorite={handleGridToggleFavorite}
              onEdit={handleGridEdit}
              onDelete={handleGridDelete}
              searchQuery={debouncedGridSearch}
              category={gridCategory}
            />
          </div>
        </section>
      )}

      {/* ── Pane 3: Health / Generator / Settings (not vault grid) ───────── */}
      {!isVaultCategory(category) && (
        <main className="flex-1 overflow-y-auto bg-[var(--bg-elev)]/30 flex flex-col min-w-0">
          {category === "trash" ? (
          /* Trash Bin View */
          <div className="p-8 max-w-3xl mx-auto w-full flex flex-col gap-6">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Trash2 className="w-6 h-6 text-[var(--accent)]" />
                <div>
                  <h1 className="text-lg font-bold">Trash Bin</h1>
                  <p className="text-xs text-[var(--text-dim)]">
                    Deleted items stay here until you restore or permanently remove them ({trashEntries.length}{" "}
                    {trashEntries.length === 1 ? "item" : "items"})
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={trashEntries.length === 0}
                onClick={() => setEmptyTrashModalOpen(true)}
                className="hb-btn hb-btn-danger px-3.5 py-2 text-xs font-medium flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Empty Trash</span>
              </button>
            </div>

            {trashEntries.length === 0 ? (
              <div className="glass-card rounded-2xl border border-[var(--border)] p-12 flex flex-col items-center justify-center text-center text-[var(--text-dim)]">
                <Trash2 className="w-10 h-10 opacity-25 mb-3" />
                <h2 className="text-sm font-semibold text-[var(--text)]">Trash is empty</h2>
                <p className="text-xs mt-1 max-w-xs leading-relaxed">
                  Items you delete from your vault are moved here so you can restore them anytime.
                </p>
              </div>
            ) : (
              <div className="glass-card rounded-2xl border border-[var(--border)] divide-y divide-[var(--border)]/60 overflow-hidden">
                {trashEntries.map((item) => (
                  <div
                    key={item.id}
                    className="px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-[var(--bg-hover)]/50 transition"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <LetterAvatar
                        title={item.title}
                        urls={item.url_patterns}
                        apps={item.app_patterns}
                        tags={item.tags}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{item.title}</div>
                        <div className="text-[11px] text-[var(--text-dim)] truncate flex items-center gap-2 mt-0.5">
                          <span>{item.username || item.entry_type.replace("_", " ")}</span>
                          <span>·</span>
                          <span>
                            Deleted {new Date(item.deleted_at).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleRestoreFromTrash(item.id)}
                        className="hb-btn hb-btn-secondary px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                        title="Restore to vault"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restore</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeletePermanent(item.id)}
                        className="p-2 rounded-lg text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] transition border border-[var(--border)] cursor-pointer"
                        aria-label={`Permanently delete ${item.title}`}
                        title="Delete permanently"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : category === "health" ? (
          /* Real Offline Password Health Dashboard */
          <div className="p-8 max-w-3xl mx-auto w-full flex flex-col gap-6">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Activity className="w-6 h-6 text-[var(--accent)]" />
                <div>
                  <h1 className="text-lg font-bold">Password Health Audit</h1>
                  <p className="text-xs text-[var(--text-dim)]">
                    Computed locally inside Rust — plaintext passwords never leave the vault engine
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={loadingHealth}
                onClick={() => void runHealthAudit()}
                className="hb-btn hb-btn-secondary px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-40"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingHealth ? "animate-spin" : ""}`} />
                <span>Rescan</span>
              </button>
            </div>

            {/* Score card */}
            <div className="glass-card p-6 rounded-2xl border border-[var(--border)] flex items-center justify-between">
              <div>
                <div className="text-3xl font-extrabold text-[var(--text)] font-mono">
                  {healthReport && healthReport.total_logins > 0
                    ? `${healthReport.score} / 100`
                    : loadingHealth
                      ? "…"
                      : "N/A"}
                </div>
                <div className="text-xs font-medium mt-1">
                  {!healthReport || healthReport.total_logins === 0
                    ? "No logins to analyze yet"
                    : healthReport.score >= 85
                      ? "Strong Security Score"
                      : healthReport.score >= 60
                        ? "Fair — Some Passwords Need Attention"
                        : "At Risk — Action Recommended"}
                </div>
                <div className="text-[11px] text-[var(--text-dim)] mt-0.5">
                  {healthReport ? `${healthReport.total_logins} logins analyzed` : "Running audit…"}
                </div>
              </div>
              <ShieldCheck className="w-12 h-12 text-[var(--text)] opacity-80" />
            </div>

            {/* Breakdown tiles */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div className="p-4 rounded-xl bg-[var(--bg-elev)] border border-[var(--border)]">
                <div className="text-[var(--text-dim)]">Empty</div>
                <div className="text-lg font-bold text-[var(--text)] mt-1 font-mono">
                  {healthReport?.empty.length ?? 0}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[var(--bg-elev)] border border-[var(--border)]">
                <div className="text-[var(--text-dim)]">Weak</div>
                <div className="text-lg font-bold text-[var(--text)] mt-1 font-mono">
                  {healthReport?.weak.length ?? 0}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[var(--bg-elev)] border border-[var(--border)]">
                <div className="text-[var(--text-dim)]">Reused</div>
                <div className="text-lg font-bold text-[var(--text)] mt-1 font-mono">
                  {healthReport?.reused_count ?? 0}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[var(--bg-elev)] border border-[var(--border)]">
                <div className="text-[var(--text-dim)]">Old (&gt;90d)</div>
                <div className="text-lg font-bold text-[var(--text)] mt-1 font-mono">
                  {healthReport?.stale.length ?? 0}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[var(--bg-elev)] border border-[var(--border)]">
                <div className="text-[var(--text-dim)]">HTTP URLs</div>
                <div className="text-lg font-bold text-[var(--text)] mt-1 font-mono">
                  {healthReport?.insecure_urls.length ?? 0}
                </div>
              </div>
            </div>

            {/* Actionable Issue Lists */}
            {healthReport &&
              [
                { label: "Missing Passwords", items: healthReport.empty },
                { label: "Weak Passwords", items: healthReport.weak },
                {
                  label: "Reused Passwords",
                  items: healthReport.reused_groups.flatMap((g) => g.items),
                },
                { label: "Unencrypted HTTP URLs", items: healthReport.insecure_urls },
                { label: "Old Passwords (>90 days)", items: healthReport.stale },
              ]
                .filter((section) => section.items.length > 0)
                .map((section) => (
                  <div
                    key={section.label}
                    className="glass-card rounded-2xl border border-[var(--border)] overflow-hidden"
                  >
                    <div className="px-4 py-2.5 border-b border-[var(--border)] bg-[var(--bg)]/50 text-xs font-semibold flex items-center justify-between">
                      <span>{section.label}</span>
                      <span className="font-mono text-[11px] text-[var(--text-dim)]">
                        {section.items.length}
                      </span>
                    </div>
                    <div className="divide-y divide-[var(--border)]/50 max-h-60 overflow-y-auto">
                      {section.items.map((issue, idx) => (
                        <button
                          key={`${section.label}-${issue.id}-${idx}`}
                          type="button"
                          onClick={() => {
                            setCategory("all");
                            setGridCategory("all");
                            setActiveTag(null);
                            setExpandedCapsuleId(issue.id);
                          }}
                          className="w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)]/60 transition cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{issue.title}</div>
                            <div className="text-[11px] text-[var(--text-dim)] truncate">
                              {issue.username ? `${issue.username} · ` : ""}
                              {issue.reason}
                            </div>
                          </div>
                          <span className="text-[11px] text-[var(--accent)] shrink-0">Open</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
          </div>
        ) : category === "generator" ? (
          /* Embedded Full Generator View */
          <div className="p-8 max-w-2xl mx-auto w-full flex flex-col gap-6">
            <div className="flex items-center gap-3">
              <Dna className="w-6 h-6 text-[var(--accent)]" />
              <div>
                <h1 className="text-lg font-bold">Password & Passphrase Generator</h1>
                <p className="text-xs text-[var(--text-dim)]">
                  Cryptographically secure offline password generator
                </p>
              </div>
            </div>

            {/* Generator Card */}
            <div className="glass-card p-6 rounded-2xl border border-[var(--border)] flex flex-col gap-5">
              {/* Mode switch */}
              <div className="flex p-1 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs">
                <button
                  type="button"
                  onClick={() => setGenMode("password")}
                  className={`flex-1 py-1.5 rounded-lg font-medium transition cursor-pointer ${genMode === "password"
                    ? "bg-[var(--bg-elev)] text-[var(--text)] shadow-sm"
                    : "text-[var(--text-dim)] hover:text-[var(--text)]"
                    }`}
                >
                  Random Password
                </button>
                <button
                  type="button"
                  onClick={() => setGenMode("passphrase")}
                  className={`flex-1 py-1.5 rounded-lg font-medium transition cursor-pointer ${genMode === "passphrase"
                    ? "bg-[var(--bg-elev)] text-[var(--text)] shadow-sm"
                    : "text-[var(--text-dim)] hover:text-[var(--text)]"
                    }`}
                >
                  Memorable Passphrase
                </button>
              </div>

              {/* Password Display Box */}
              <div className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--border)] flex flex-col gap-2 relative">
                <div className="font-mono text-base tracking-wider break-all select-all text-[var(--text)] min-h-[44px] flex items-center justify-between gap-3">
                  <span className="flex-1">{generatedPassword || "••••••••••••••••"}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={generatePassword}
                      disabled={generatingPassword}
                      className="p-2 rounded-lg text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
                      title="Generate new"
                    >
                      <RefreshCw className={`w-4 h-4 ${generatingPassword ? "animate-spin" : ""}`} />
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyGenPassword}
                      className="p-2 rounded-lg text-[var(--accent)] hover:bg-[var(--bg-hover)] transition flex items-center gap-1.5 text-xs font-medium cursor-pointer"
                      title="Copy"
                    >
                      {copiedGenPassword ? <Check className="w-4 h-4 text-[var(--success)]" /> : <Copy className="w-4 h-4" />}
                      <span>{copiedGenPassword ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                </div>

                {/* Strength Meter Bar */}
                <div className="w-full h-1 bg-[var(--bg-hover)] rounded-full overflow-hidden mt-1">
                  <motion.div
                    className="h-full bg-[var(--text)]"
                    initial={{ width: 0 }}
                    animate={{ width: `${genStrengthScore}%` }}
                    transition={{ duration: 0.3 }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-[var(--text-dim)] mt-1">
                  <span>{genMode === "password" ? `${genLength} characters` : `${genWordCount} words`}</span>
                  <span className="text-[var(--text)] font-medium">
                    {genStrengthScore > 75 ? "Strong" : genStrengthScore > 50 ? "Moderate" : "Weak"}
                  </span>
                </div>
              </div>

              {/* Controls */}
              {genMode === "password" ? (
                <div className="flex flex-col gap-4">
                  {/* Length Slider */}
                  <div className="flex flex-col gap-2">
                    <div className="flex justify-between text-xs">
                      <span className="text-[var(--text-dim)]">Length</span>
                      <span className="font-mono font-medium">{genLength}</span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={64}
                      value={genLength}
                      onChange={(e) => setGenLength(Number(e.target.value))}
                      className="w-full accent-[var(--accent)] cursor-pointer"
                    />
                  </div>

                  {/* Character toggles */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {[
                      { label: "Uppercase (A-Z)", val: genUppercase, set: setGenUppercase },
                      { label: "Lowercase (a-z)", val: genLowercase, set: setGenLowercase },
                      { label: "Numbers (0-9)", val: genDigits, set: setGenDigits },
                      { label: "Symbols (!@#$)", val: genSymbols, set: setGenSymbols },
                    ].map((item, idx) => (
                      <label
                        key={idx}
                        className="flex items-center gap-2 p-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] cursor-pointer hover:bg-[var(--bg-hover)] transition"
                      >
                        <input
                          type="checkbox"
                          checked={item.val}
                          onChange={(e) => item.set(e.target.checked)}
                          className="rounded accent-[var(--accent)]"
                        />
                        <span className="select-none">{item.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ) : (
                /* Passphrase Controls */
                <div className="flex flex-col gap-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--text-dim)]">Word Count</span>
                    <span className="font-mono font-medium">{genWordCount} words</span>
                  </div>
                  <input
                    type="range"
                    min={3}
                    max={8}
                    value={genWordCount}
                    onChange={(e) => setGenWordCount(Number(e.target.value))}
                    className="w-full accent-[var(--accent)] cursor-pointer"
                  />
                  <p className="text-[11px] text-[var(--text-dim)] mt-1">
                    Passphrases use memorable hyphen-separated dictionary words that resist brute-force attacks.
                  </p>
                </div>
              )}

              {/* Action: Create Item with this password */}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingEntry(null);
                    setGeneratorPasswordForNewItem(generatedPassword);
                    setEditorOpen(true);
                  }}
                  className="py-2.5 px-4 rounded-xl text-xs font-medium text-[var(--accent-fg)] bg-[var(--accent)] hover:opacity-90 active:scale-95 transition flex items-center gap-2 cursor-pointer shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ Create New Item With This Password</span>
                </button>
              </div>
            </div>
          </div>
        ) : category === "settings" ? (
          /* Settings View */
          <div className="p-8 max-w-2xl mx-auto w-full flex flex-col gap-6">
            <div className="flex items-center gap-3">
              <Settings className="w-6 h-6 text-[var(--accent)]" />
              <div>
                <h1 className="text-lg font-bold">Preferences & Settings</h1>
                <p className="text-xs text-[var(--text-dim)]">
                  Configure security, appearance, and auto-lock timings
                </p>
              </div>
            </div>

            {/* Security Settings Card */}
            <div className="glass-card p-5 rounded-2xl border border-[var(--border)] flex flex-col gap-4">
              <h2 className="text-xs font-semibold text-[var(--text-dim)] uppercase tracking-wider">
                Security & Auto-Lock
              </h2>

              <div className="flex items-center justify-between py-2 border-b border-[var(--border)]/50">
                <div>
                  <div className="text-xs font-medium">Auto-lock Vault</div>
                  <div className="text-[11px] text-[var(--text-dim)]">
                    Automatically lock vault when idle
                  </div>
                </div>
                <select
                  value={settings.auto_lock_minutes}
                  onChange={(e) => updateSetting("auto_lock_minutes", Number(e.target.value))}
                  className="px-3 py-1.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none"
                >
                  <option value={1}>1 Minute</option>
                  <option value={5}>5 Minutes</option>
                  <option value={15}>15 Minutes</option>
                  <option value={30}>30 Minutes</option>
                  <option value={60}>1 Hour</option>
                  <option value={0}>Never</option>
                </select>
              </div>

              <div className="flex items-center justify-between py-2 border-b border-[var(--border)]/50">
                <div>
                  <div className="text-xs font-medium">Clipboard Auto-Clear</div>
                  <div className="text-[11px] text-[var(--text-dim)]">
                    Wipe copied secrets from clipboard
                  </div>
                </div>
                <select
                  value={settings.clipboard_clear_secs}
                  onChange={(e) => updateSetting("clipboard_clear_secs", Number(e.target.value))}
                  className="px-3 py-1.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none"
                >
                  <option value={15}>15 Seconds</option>
                  <option value={30}>30 Seconds</option>
                  <option value={60}>60 Seconds</option>
                  <option value={0}>Never</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-4 py-2 border-b border-[var(--border)]/50">
                <div>
                  <div className="text-xs font-medium flex items-center gap-2">
                    <span>Screenshots &amp; Screen Capture</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        settings.capture_protection
                          ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                          : "bg-[var(--bg-hover)] text-[var(--text-dim)] border border-[var(--border)]"
                      }`}
                    >
                      {settings.capture_protection ? "Blocked" : "Allowed"}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-dim)] mt-0.5">
                    {settings.capture_protection
                      ? "Hidden from screenshots, Snipping Tool, and screen recording"
                      : "Visible in screenshots and screen recording"}
                  </div>
                </div>
                <div className="flex items-center p-1 rounded-xl bg-[var(--bg)] border border-[var(--border)] gap-1 shrink-0">
                  <button
                    type="button"
                    aria-pressed={settings.capture_protection}
                    onClick={() => {
                      void updateSetting("capture_protection", true);
                      showToast({
                        type: "info",
                        title: "Screenshots & screen capture blocked",
                      });
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                      settings.capture_protection
                        ? "bg-[var(--bg-elev)] text-[var(--text)] shadow-sm"
                        : "text-[var(--text-dim)] hover:text-[var(--text)]"
                    }`}
                  >
                    Block
                  </button>
                  <button
                    type="button"
                    aria-pressed={!settings.capture_protection}
                    onClick={() => {
                      void updateSetting("capture_protection", false);
                      showToast({
                        type: "info",
                        title: "Screenshots & screen capture allowed",
                      });
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                      !settings.capture_protection
                        ? "bg-[var(--bg-elev)] text-[var(--text)] shadow-sm"
                        : "text-[var(--text-dim)] hover:text-[var(--text)]"
                    }`}
                  >
                    Allow
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between py-2 border-b border-[var(--border)]/50">
                <div>
                  <div className="text-xs font-medium">Start with Windows</div>
                  <div className="text-[11px] text-[var(--text-dim)]">
                    Launch HuskBox automatically when you sign in to Windows
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.start_with_windows}
                  onChange={(e) => updateSetting("start_with_windows", e.target.checked)}
                  className="accent-[var(--accent)] w-4 h-4 cursor-pointer"
                />
              </div>

              {/* PIN Configuration Section */}
              <div className="flex flex-col gap-2 pt-1">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-medium">Quick Unlock PIN</div>
                    <div className="text-[11px] text-[var(--text-dim)]">
                      {hasPinConfigured
                        ? "6-digit PIN is active for quick vault unlocking."
                        : "No PIN configured. Set a 6-digit PIN to enable quick unlocking."}
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${hasPinConfigured
                    ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                    : "bg-[var(--bg-hover)] text-[var(--text-dim)] border border-[var(--border)]"
                    }`}>
                    {hasPinConfigured ? "Configured" : "Not Set"}
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <input
                    type="password"
                    maxLength={8}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
                    placeholder={hasPinConfigured ? "New PIN (4-8 digits)" : "Enter 6-digit PIN"}
                    className="flex-1 px-3 py-1.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)] font-mono tracking-widest"
                  />
                  <button
                    type="button"
                    onClick={handleSavePin}
                    disabled={savingPin || newPin.length < 4}
                    className="hb-btn hb-btn-primary px-3 py-1.5 text-xs font-medium shrink-0 disabled:opacity-40 cursor-pointer"
                  >
                    {savingPin ? "Saving…" : hasPinConfigured ? "Update PIN" : "Enable PIN"}
                  </button>
                  {hasPinConfigured && (
                    <button
                      type="button"
                      onClick={() => void handleRemovePin()}
                      disabled={removingPin}
                      className="hb-btn hb-btn-danger px-3 py-1.5 text-xs font-medium shrink-0 disabled:opacity-40 cursor-pointer"
                    >
                      {removingPin ? "Removing…" : "Remove"}
                    </button>
                  )}
                </div>
              </div>

              {/* Change Master Password Section */}
              <div className="flex flex-col gap-2 pt-3 border-t border-[var(--border)]/50">
                <div>
                  <div className="text-xs font-medium">Change Master Password</div>
                  <div className="text-[11px] text-[var(--text-dim)]">
                    Re-wraps your vault key with a new Argon2id-derived master password.
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1">
                  <input
                    type="password"
                    value={currentMasterPw}
                    onChange={(e) => setCurrentMasterPw(e.target.value)}
                    placeholder="Current master password"
                    className="px-3 py-1.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                  />
                  <input
                    type="password"
                    value={newMasterPw}
                    onChange={(e) => setNewMasterPw(e.target.value)}
                    placeholder="New password (min 8 chars)"
                    className="px-3 py-1.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={changingMasterPw || !currentMasterPw || newMasterPw.length < 8}
                    onClick={() => void handleChangeMasterPassword()}
                    className="hb-btn hb-btn-secondary px-3.5 py-1.5 text-xs font-medium disabled:opacity-40 cursor-pointer"
                  >
                    {changingMasterPw ? "Updating…" : "Update Master Password"}
                  </button>
                </div>
              </div>

              {/* Face ID Biometric Unlock Section */}
              <div className="flex flex-col gap-2.5 pt-3 border-t border-[var(--border)]/50">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-[var(--accent)]/10 border border-[var(--accent)]/20 flex items-center justify-center shrink-0 text-[var(--accent)] mt-0.5">
                      <ScanFace className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold flex items-center gap-2">
                        <span>Face ID Biometric Unlock</span>
                        <span className="text-[10px] font-normal px-2 py-0.5 rounded-full bg-[var(--accent)]/10 text-[var(--accent)] border border-[var(--accent)]/20">
                          Works with any webcam
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-dim)] mt-0.5 leading-relaxed">
                        Unlock your vault and authenticate autofill using your laptop or USB webcam.
                        Does not require Windows Hello infrared hardware; biometric vectors are stored 100% offline and encrypted.
                      </div>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                      hasFaceId
                        ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                        : "bg-[var(--bg-hover)] text-[var(--text-dim)] border border-[var(--border)]"
                    }`}
                  >
                    {hasFaceId ? "Configured" : "Not Set"}
                  </span>
                </div>

                <div className="flex items-center gap-2 pl-10 mt-1">
                  {hasFaceId ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setFaceModalMode("verify")}
                        className="hb-btn hb-btn-secondary px-3 py-1.5 text-xs font-medium cursor-pointer"
                      >
                        Test Face ID
                      </button>
                      <button
                        type="button"
                        onClick={() => setFaceModalMode("enroll")}
                        className="hb-btn hb-btn-secondary px-3 py-1.5 text-xs font-medium cursor-pointer"
                      >
                        Re-enroll Face
                      </button>
                      <button
                        type="button"
                        disabled={removingFaceId}
                        onClick={handleRemoveFaceId}
                        className="hb-btn hb-btn-danger px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-40"
                      >
                        {removingFaceId ? "Removing…" : "Remove Face ID"}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setFaceModalMode("enroll")}
                      className="hb-btn hb-btn-primary px-3.5 py-1.5 text-xs font-medium flex items-center gap-1.5 cursor-pointer shadow-sm"
                    >
                      <ScanFace className="w-3.5 h-3.5" />
                      <span>Setup Face ID</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Appearance Card */}
            <div className="glass-card p-5 rounded-2xl border border-[var(--border)] flex flex-col gap-4">
              <h2 className="text-xs font-semibold text-[var(--text-dim)] uppercase tracking-wider">
                Appearance
              </h2>

              <div className="flex items-center justify-between py-2">
                <div>
                  <div className="text-xs font-medium">Theme</div>
                  <div className="text-[11px] text-[var(--text-dim)]">
                    Select your preferred visual style
                  </div>
                </div>
                <div className="flex items-center p-1 rounded-xl bg-[var(--bg)] border border-[var(--border)] gap-1">
                  <button
                    type="button"
                    onClick={() => updateSetting("theme", "dark")}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${settings.theme === "dark" ? "bg-[var(--bg-elev)] text-[var(--text)] shadow-sm" : "text-[var(--text-dim)]"
                      }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    <span>Dark</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSetting("theme", "light")}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${settings.theme === "light" ? "bg-[var(--bg-elev)] text-[var(--text)] shadow-sm" : "text-[var(--text-dim)]"
                      }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    <span>Light</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSetting("theme", "auto")}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${settings.theme === "auto" ? "bg-[var(--bg-elev)] text-[var(--text)] shadow-sm" : "text-[var(--text-dim)]"
                      }`}
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    <span>Auto</span>
                  </button>
                </div>
              </div>

              {/* Custom UI Theme File Importer */}
              <div className="pt-3 border-t border-[var(--border)]/50 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-[var(--accent)]/10 border border-[var(--accent)]/20 flex items-center justify-center shrink-0 text-[var(--accent)] mt-0.5">
                      <Palette className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold flex items-center gap-2 flex-wrap">
                        <span>Custom UI Theme File</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            customTheme
                              ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                              : "bg-[var(--bg-hover)] text-[var(--text-dim)] border border-[var(--border)]"
                          }`}
                        >
                          {customTheme ? customTheme.name : "Built-in"}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-dim)] mt-0.5 leading-relaxed">
                        {customTheme
                          ? `Active custom theme${customTheme.author ? ` by ${customTheme.author}` : ""}. Customize colors, fonts, buttons, radii, shadows, and blur.`
                          : "Import a .json theme file to customize colors, fonts, buttons, cards, radii, shadows, and blur across the entire app."}
                      </div>
                    </div>
                  </div>
                </div>

                {themeError && (
                  <div
                    role="alert"
                    className="p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--danger)]/40 text-[11px] text-[var(--danger)] flex items-start gap-2"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{themeError}</span>
                  </div>
                )}

                <div className="flex items-center flex-wrap gap-2 pl-10">
                  <label className="hb-btn hb-btn-primary px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 cursor-pointer">
                    <Download className="w-3.5 h-3.5" />
                    <span>Import Theme (.json)</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      aria-label="Import custom UI theme JSON file"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        void handleImportThemeFile(file);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      downloadThemeTemplate(
                        settings.theme === "light" ? "light" : "dark"
                      );
                      showToast({
                        title: "Starter theme template downloaded",
                        type: "info",
                      });
                    }}
                    className="hb-btn hb-btn-secondary px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    <span>Download Template</span>
                  </button>
                  {customTheme && (
                    <button
                      type="button"
                      onClick={() => void handleResetCustomTheme()}
                      className="hb-btn hb-btn-danger px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset Theme</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Autofill Exclusions Card */}
            <div className="glass-card p-5 rounded-2xl border border-[var(--border)] flex flex-col gap-4">
              <div>
                <h2 className="text-xs font-semibold text-[var(--text-dim)] uppercase tracking-wider">
                  Autofill Exclusions
                </h2>
                <p className="text-[11px] text-[var(--text-dim)] mt-1">
                  Never show the autofill popup on these domains or desktop applications.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={newExclusionKind}
                  onChange={(e) => setNewExclusionKind(e.target.value as "domain" | "app")}
                  className="px-2.5 py-1.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none"
                >
                  <option value="domain">Domain</option>
                  <option value="app">App (.exe)</option>
                </select>
                <input
                  type="text"
                  value={newExclusionPattern}
                  onChange={(e) => setNewExclusionPattern(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleAddExclusion();
                    }
                  }}
                  placeholder={newExclusionKind === "domain" ? "e.g. bank.example.com" : "e.g. mstsc.exe"}
                  className="flex-1 px-3 py-1.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="button"
                  disabled={!newExclusionPattern.trim()}
                  onClick={() => void handleAddExclusion()}
                  className="hb-btn hb-btn-secondary px-3 py-1.5 text-xs font-medium shrink-0 disabled:opacity-40 cursor-pointer"
                >
                  Add
                </button>
              </div>

              {exclusions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {exclusions.map((rule) => (
                    <span
                      key={rule.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs"
                    >
                      <span className="text-[10px] uppercase text-[var(--text-dim)] font-semibold">
                        {rule.kind}
                      </span>
                      <span className="font-mono">{rule.pattern}</span>
                      <button
                        type="button"
                        onClick={() => void handleRemoveExclusion(rule.id)}
                        className="text-[var(--text-dim)] hover:text-[var(--text)] cursor-pointer ml-0.5"
                        aria-label={`Remove exclusion ${rule.pattern}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Data & Import Card */}
            <div className="glass-card p-5 rounded-2xl border border-[var(--border)] flex flex-col gap-4">
              <h2 className="text-xs font-semibold text-[var(--text-dim)] uppercase tracking-wider">
                Data &amp; Import
              </h2>

              <div className="flex items-center justify-between gap-4 py-1">
                <div>
                  <div className="text-xs font-medium">Import from Browser CSV</div>
                  <div className="text-[11px] text-[var(--text-dim)] mt-0.5 leading-relaxed">
                    Import saved logins directly from CSV files exported by Chrome, Edge, Brave,
                    Firefox, Safari, or Bitwarden. Encrypted locally with zero network access.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="hb-btn hb-btn-secondary px-3.5 py-2 text-xs font-medium flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Import CSV</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-4 pt-3 border-t border-[var(--border)]/50">
                <div>
                  <div className="text-xs font-medium">Export Vault to CSV</div>
                  <div className="text-[11px] text-[var(--text-dim)] mt-0.5 leading-relaxed">
                    Save a browser-compatible CSV backup ({entries.length}{" "}
                    {entries.length === 1 ? "item" : "items"}) directly to your Downloads folder.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={entries.length === 0}
                  onClick={() => setExportModalOpen(true)}
                  className="hb-btn hb-btn-secondary px-3.5 py-2 text-xs font-medium flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-40"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-4 pt-3 border-t border-[var(--border)]/50">
                <div>
                  <div className="text-xs font-medium">Purge All Passwords</div>
                  <div className="text-[11px] text-[var(--text-dim)] mt-0.5 leading-relaxed">
                    Permanently delete all saved logins ({counts.login}) from your vault while
                    keeping your master password, PIN, Face ID, and settings.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={entries.length === 0}
                  onClick={() => {
                    setPurgeAllTypes(false);
                    setPurgeConfirmText("");
                    setPurgeModalOpen(true);
                  }}
                  className="hb-btn hb-btn-danger px-3.5 py-2 text-xs font-medium flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Purge All</span>
                </button>
              </div>
            </div>
          </div>
        ) : (selectedEntry && filteredEntries.some((e) => e.id === selectedEntry.id)) ? (
          /* Single Entry Detail View */
          <div className="p-8 max-w-2xl mx-auto w-full flex flex-col gap-6">
            {/* Header: Avatar, Title, Actions */}
            <div className="flex items-start justify-between pb-6 border-b border-[var(--border)]">
              <div className="flex items-center gap-4">
                <LetterAvatar
                  title={selectedEntry.title}
                  urls={selectedEntry.url_patterns}
                  apps={selectedEntry.app_patterns}
                  tags={selectedEntry.tags}
                  size="xl"
                />
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-xl font-bold tracking-tight text-[var(--text)]">
                      {selectedEntry.title}
                    </h1>
                    <button
                      type="button"
                      onClick={() => {
                        const it = entries.find((e) => e.id === selectedEntry.id);
                        if (it) handleToggleFavorite(it);
                      }}
                      className="text-[var(--text)] hover:scale-110 transition"
                    >
                      <Star className={`w-4 h-4 ${selectedEntry.favorite ? "fill-current" : ""}`} />
                    </button>
                  </div>
                  <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-[var(--bg-hover)] text-[var(--text-dim)] capitalize">
                    {selectedEntry.entry_type.replace("_", " ")}
                  </span>
                </div>
              </div>

              {/* Action Buttons: Edit, Delete */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingEntry(selectedEntry);
                    setEditorOpen(true);
                  }}
                  className="p-2 rounded-xl text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] transition border border-[var(--border)]"
                  title="Edit"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteConfirmId(selectedEntry.id)}
                  className="p-2 rounded-xl text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] transition border border-[var(--border)]"
                  title="Delete"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Fields List */}
            <div className="flex flex-col gap-4">
              {/* Username Field */}
              {selectedEntry.username && (
                <div className="glass-card p-4 rounded-xl border border-[var(--border)] flex items-center justify-between">
                  <div>
                    <div className="text-[11px] text-[var(--text-dim)] font-medium">Username</div>
                    <div className="text-sm font-mono mt-0.5 select-all">{selectedEntry.username}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy("Username", selectedEntry.username)}
                    className="p-2 rounded-lg text-[var(--accent)] hover:bg-[var(--bg-hover)] transition flex items-center gap-1.5 text-xs font-medium"
                  >
                    {copiedField === "Username" ? (
                      <Check className="w-4 h-4 text-[var(--success)]" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                    <span>{copiedField === "Username" ? "Copied" : "Copy"}</span>
                  </button>
                </div>
              )}

              {/* Password Field */}
              {selectedEntry.entry_type !== "secure_note" && (
                <div className="glass-card p-4 rounded-xl border border-[var(--border)] flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[11px] text-[var(--text-dim)] font-medium">Password</div>
                      <div className="text-sm font-mono mt-0.5 tracking-wider select-all">
                        {revealedPassword ? revealedPassword : "••••••••••••••••"}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRevealPassword}
                        disabled={revealing}
                        className="p-2 rounded-lg text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] transition"
                        title={revealedPassword ? "Hide password" : "Reveal password (15s)"}
                      >
                        {revealedPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>

                      <button
                        type="button"
                        onClick={handleCopyPassword}
                        className="p-2 rounded-lg text-[var(--accent)] hover:bg-[var(--bg-hover)] transition flex items-center gap-1.5 text-xs font-medium"
                      >
                        {copiedField === "password" ? (
                          <Check className="w-4 h-4 text-[var(--success)]" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                        <span>{copiedField === "password" ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                  </div>

                  {/* Auto-hide countdown indicator */}
                  {revealedPassword && (
                    <div className="flex flex-col gap-1 mt-1 pt-2 border-t border-[var(--border)]/40">
                      <div className="flex justify-between text-[10px] text-[var(--text-dim)]">
                        <span>Auto-hiding in {revealCountdown}s</span>
                        <span>Decrypted</span>
                      </div>
                      <div className="w-full h-1 bg-[var(--bg-hover)] rounded-full overflow-hidden">
                        <motion.div
                          className="h-full bg-[var(--accent)] origin-left"
                          initial={{ scaleX: 1 }}
                          animate={{ scaleX: 0 }}
                          transition={{ duration: 15, ease: "linear" }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* URL Patterns */}
              {selectedEntry.url_patterns?.length > 0 && (
                <div className="glass-card p-4 rounded-xl border border-[var(--border)] flex flex-col gap-2">
                  <div className="text-[11px] text-[var(--text-dim)] font-medium flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5" />
                    <span>Autofill Websites</span>
                  </div>
                  <div className="flex flex-col gap-1.5 mt-1">
                    {selectedEntry.url_patterns.map((url, i) => (
                      <div key={i} className="flex items-center justify-between text-xs font-mono">
                        <span className="select-all text-[var(--accent)]">{url}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy("URL", url)}
                          className="text-[var(--text-dim)] hover:text-[var(--text)] text-[11px]"
                        >
                          Copy
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* App Patterns */}
              {selectedEntry.app_patterns?.length > 0 && (
                <div className="glass-card p-4 rounded-xl border border-[var(--border)] flex flex-col gap-2">
                  <div className="text-[11px] text-[var(--text-dim)] font-medium flex items-center gap-1.5">
                    <AppWindow className="w-3.5 h-3.5" />
                    <span>Autofill Desktop Applications</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {selectedEntry.app_patterns.map((app, i) => (
                      <span key={i} className="px-2.5 py-1 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs font-mono">
                        {app}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Secure Notes */}
              {selectedEntry.notes && (
                <div className="glass-card p-4 rounded-xl border border-[var(--border)] flex flex-col gap-2">
                  <div className="text-[11px] text-[var(--text-dim)] font-medium flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    <span>Notes</span>
                  </div>
                  <div className="text-xs whitespace-pre-wrap select-all text-[var(--text)] mt-1 font-sans leading-relaxed">
                    {selectedEntry.notes}
                  </div>
                </div>
              )}

              {/* Tags */}
              {selectedEntry.tags?.length > 0 && (
                <div className="flex items-center gap-2 pt-2">
                  <Tag className="w-3.5 h-3.5 text-[var(--text-dim)]" />
                  <div className="flex flex-wrap gap-1.5">
                    {selectedEntry.tags.map((t, i) => (
                      <span
                        key={i}
                        className="px-2.5 py-0.5 rounded-full bg-[var(--accent)]/10 text-[var(--accent)] border border-[var(--accent)]/20 text-[11px]"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Metadata timestamps */}
              <div className="flex items-center justify-between text-[11px] text-[var(--text-dim)] pt-4 border-t border-[var(--border)]/50">
                <div className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    Updated: {new Date(selectedEntry.updated_at).toLocaleDateString()}
                  </span>
                </div>
                <span>Zero-Knowledge Stored</span>
              </div>
            </div>
          </div>
        ) : (
          /* Empty detail state */
          <div className="h-full flex flex-col items-center justify-center p-8 text-center text-[var(--text-dim)] select-none">
            {searchQuery ? (
              <div className="max-w-sm flex flex-col items-center">
                <Search className="w-12 h-12 opacity-25 mb-3" />
                <h3 className="text-sm font-semibold text-[var(--text)]">No matches found</h3>
                <p className="text-xs mt-1 leading-relaxed">
                  No items matched your search query "{searchQuery}".
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="mt-4 px-3.5 py-1.5 rounded-xl text-xs font-medium text-[var(--text)] bg-[var(--bg-elev)] border border-[var(--border)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
                >
                  Clear Search
                </button>
              </div>
            ) : filteredEntries.length === 0 ? (
              <div className="max-w-sm flex flex-col items-center">
                {category === "card" ? (
                  <CreditCard className="w-12 h-12 opacity-25 mb-3 text-[var(--accent)]" />
                ) : category === "secure_note" ? (
                  <FileText className="w-12 h-12 opacity-25 mb-3 text-[var(--accent)]" />
                ) : category === "identity" ? (
                  <User className="w-12 h-12 opacity-25 mb-3 text-[var(--accent)]" />
                ) : category === "favorites" ? (
                  <Star className="w-12 h-12 opacity-25 mb-3 text-[var(--text)]" />
                ) : (
                  <Key className="w-12 h-12 opacity-25 mb-3 text-[var(--accent)]" />
                )}
                <h3 className="text-sm font-semibold text-[var(--text)]">
                  {category === "favorites"
                    ? "No favorites yet"
                    : category === "card"
                    ? "No cards in vault"
                    : category === "secure_note"
                    ? "No secure notes in vault"
                    : category === "identity"
                    ? "No identities in vault"
                    : category === "login"
                    ? "No logins in vault"
                    : "Your vault is empty"}
                </h3>
                <p className="text-xs mt-1 leading-relaxed">
                  {category === "favorites"
                    ? "Star any entry in your vault to have it show up in your favorites list."
                    : category === "card"
                    ? "Securely store credit and debit card numbers, PINs, and expiration dates."
                    : category === "secure_note"
                    ? "Encrypt recovery keys, confidential snippets, and sensitive notes."
                    : category === "identity"
                    ? "Keep your passport numbers, national IDs, and profiles organized."
                    : "Add credentials to HuskBox with zero-knowledge encryption."}
                </p>
                {category !== "favorites" && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingEntry(null);
                      setGeneratorPasswordForNewItem(undefined);
                      setEditorOpen(true);
                    }}
                    className="mt-4 px-4 py-2 rounded-xl text-xs font-medium text-[var(--accent-fg)] bg-[var(--accent)] hover:opacity-90 active:scale-95 transition shadow-sm flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {category === "card"
                        ? "Add Credit Card"
                        : category === "secure_note"
                        ? "Add Secure Note"
                        : category === "identity"
                        ? "Add Identity"
                        : "Add Login"}
                    </span>
                  </button>
                )}
              </div>
            ) : (
              <div className="max-w-sm flex flex-col items-center">
                <Key className="w-12 h-12 opacity-25 mb-3" />
                <h3 className="text-sm font-semibold text-[var(--text)]">Select an item</h3>
                <p className="text-xs mt-1 max-w-xs leading-relaxed">
                  Choose credentials from the list or press <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-[var(--bg-hover)] rounded border border-[var(--border)]">Ctrl+N</kbd> to add a new item.
                </p>
              </div>
            )}
          </div>
        )}
      </main>
      )}

      {/* ── Slide-over Entry Editor ──────────────────────────────────────── */}
      <EntryEditor
        isOpen={editorOpen}
        initialEntry={editingEntry}
        defaultType={
          category === "secure_note" || category === "card" || category === "identity"
            ? category
            : "login"
        }
        defaultPassword={generatorPasswordForNewItem}
        onClose={() => {
          setEditorOpen(false);
          setGeneratorPasswordForNewItem(undefined);
        }}
        onSave={handleSaveDraft}
      />

      {/* ── Command Palette (Ctrl+K) ─────────────────────────────────────── */}
      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onNewEntry={() => {
          setEditingEntry(null);
          setGeneratorPasswordForNewItem(undefined);
          setEditorOpen(true);
        }}
        onImportCsv={() => setImportModalOpen(true)}
        onExportCsv={() => setExportModalOpen(true)}
        onLock={handleLock}
        onOpenGenerator={() => handleSelectCategory("generator")}
        onOpenSettings={() => handleSelectCategory("settings")}
        onOpenHealth={() => handleSelectCategory("health")}
        onSelectEntry={(item) => {
          setCategory("all");
          setGridCategory("all");
          setActiveTag(null);
          setSelectedId(item.id);
          setExpandedCapsuleId(item.id);
        }}
      />

      {/* ── Delete Confirmation Dialog (Move to Trash) ───────────────────── */}
      <AnimatePresence>
        {deleteConfirmId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              className="fixed inset-0 bg-black/60 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDeleteConfirmId(null)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-sm glass-card rounded-2xl p-6 border border-[var(--border)] shadow-2xl relative z-10 bg-[var(--bg-elev)] text-[var(--text)] flex flex-col gap-4"
            >
              <div className="flex items-center gap-3 text-[var(--text)]">
                <Trash2 className="w-6 h-6 shrink-0" />
                <h3 className="text-sm font-bold">Move to Trash?</h3>
              </div>
              <p className="text-xs text-[var(--text-dim)]">
                This item will be moved to the Trash Bin. You can restore it or permanently delete it anytime.
              </p>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteConfirmId(null)}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium text-[var(--text-dim)] hover:text-[var(--text)] transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(deleteConfirmId)}
                  className="hb-btn hb-btn-danger px-4 py-1.5 text-xs font-medium cursor-pointer"
                >
                  Move to Trash
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Empty Trash Confirmation Dialog ──────────────────────────────── */}
      <AnimatePresence>
        {emptyTrashModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="empty-trash-title"
          >
            <motion.div
              className="fixed inset-0 bg-black/60 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                if (!emptyingTrash) setEmptyTrashModalOpen(false);
              }}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-sm glass-card rounded-2xl p-6 border border-[var(--border)] shadow-2xl relative z-10 bg-[var(--bg-elev)] text-[var(--text)] flex flex-col gap-4"
            >
              <div className="flex items-center gap-3 text-[var(--text)]">
                <AlertTriangle className="w-6 h-6 shrink-0" />
                <h3 id="empty-trash-title" className="text-sm font-bold">
                  Empty Trash Bin?
                </h3>
              </div>
              <p className="text-xs text-[var(--text-dim)]">
                All <strong className="text-[var(--text)]">{trashEntries.length}</strong>{" "}
                {trashEntries.length === 1 ? "item" : "items"} in Trash and their password history
                will be permanently erased. This action cannot be undone.
              </p>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={emptyingTrash}
                  onClick={() => setEmptyTrashModalOpen(false)}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium text-[var(--text-dim)] hover:text-[var(--text)] transition cursor-pointer disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={emptyingTrash}
                  onClick={() => void handleEmptyTrash()}
                  className="hb-btn hb-btn-danger px-4 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-40"
                >
                  {emptyingTrash ? "Emptying…" : "Empty Permanently"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Face ID Scanner / Enrollment Modal */}
      <FaceScannerModal
        isOpen={faceModalMode !== null}
        mode={faceModalMode || "enroll"}
        onClose={() => setFaceModalMode(null)}
        onSuccess={() => {
          const isEnrolling = faceModalMode === "enroll";
          setFaceModalMode(null);
          vaultHasFaceId().then(setHasFaceId);
          showToast({
            title: isEnrolling
              ? "Face ID successfully configured! You can now quick-unlock with your face."
              : "Face ID verified successfully!",
            type: "success",
          });
        }}
      />

      {/* Purge All Passwords Confirmation Dialog */}
      <AnimatePresence>
        {purgeModalOpen && (() => {
          const nonLoginCount = entries.length - counts.login;
          const targetCount = purgeAllTypes ? entries.length : counts.login;
          const canPurge = purgeConfirmText.trim().toUpperCase() === "DELETE" && targetCount > 0 && !purging;

          return (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="purge-modal-title"
            >
              <motion.div
                className="fixed inset-0 bg-black/60 backdrop-blur-sm"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => {
                  if (!purging) setPurgeModalOpen(false);
                }}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="w-full max-w-md glass-card rounded-2xl p-6 border border-[var(--border)] shadow-2xl relative z-10 bg-[var(--bg-elev)] text-[var(--text)] flex flex-col gap-4"
              >
                <div className="flex items-center gap-3">
                  <AlertTriangle className="w-6 h-6 shrink-0 text-[var(--danger)]" />
                  <h3 id="purge-modal-title" className="text-sm font-bold">
                    Purge All Passwords?
                  </h3>
                </div>

                <p className="text-xs text-[var(--text-dim)] leading-relaxed">
                  This will permanently erase{" "}
                  <strong className="text-[var(--text)]">{targetCount}</strong>{" "}
                  {purgeAllTypes
                    ? targetCount === 1 ? "vault item" : "vault items"
                    : targetCount === 1 ? "saved login" : "saved logins"}{" "}
                  and their password history. Your master password, PIN, Face ID, and settings
                  will remain intact. This action cannot be undone.
                </p>

                {nonLoginCount > 0 && (
                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={purgeAllTypes}
                      onChange={(e) => setPurgeAllTypes(e.target.checked)}
                      className="accent-[var(--accent)] w-4 h-4 cursor-pointer"
                    />
                    <span>
                      Also delete secure notes, cards &amp; identities ({nonLoginCount})
                    </span>
                  </label>
                )}

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="purge-confirm-input"
                    className="text-[11px] text-[var(--text-dim)]"
                  >
                    Type <span className="font-mono font-semibold text-[var(--text)]">DELETE</span> to confirm
                  </label>
                  <input
                    id="purge-confirm-input"
                    type="text"
                    value={purgeConfirmText}
                    onChange={(e) => setPurgeConfirmText(e.target.value)}
                    placeholder="DELETE"
                    autoComplete="off"
                    spellCheck={false}
                    className="px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] font-mono focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={purging}
                    onClick={() => setPurgeModalOpen(false)}
                    className="px-3 py-1.5 rounded-xl text-xs font-medium text-[var(--text-dim)] hover:text-[var(--text)] transition cursor-pointer disabled:opacity-40"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!canPurge}
                    onClick={() => void handlePurge()}
                    className="hb-btn hb-btn-danger px-4 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-40"
                  >
                    {purging ? "Purging…" : `Purge ${targetCount} ${targetCount === 1 ? "Item" : "Items"}`}
                  </button>
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* Browser CSV Import Modal */}
      <ImportCsvModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImported={(summary) => {
          void fetchEntries();
          showToast({
            type: "success",
            title: `Imported ${summary.imported_count} ${summary.imported_count === 1 ? "login" : "logins"} from ${summary.format}`,
          });
        }}
      />

      {/* Browser CSV Export Modal */}
      <ExportCsvModal
        isOpen={exportModalOpen}
        loginCount={counts.login}
        totalCount={entries.length}
        onClose={() => setExportModalOpen(false)}
        onExported={(summary) => {
          showToast({
            type: "success",
            title: `Exported ${summary.exported_count} ${summary.exported_count === 1 ? "item" : "items"} to Downloads`,
          });
        }}
      />
    </div>
  );
}
