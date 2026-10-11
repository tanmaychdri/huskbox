// components/EntryEditor.tsx — Slide-over or modal form to create/edit an entry
// UI_DESIGN.md: slide-over panel, inline generator button, URL/app patterns as chips, letter avatar

import { useState, useEffect, useMemo, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Save, Eye, EyeOff, Dna, Star, Plus, Globe, AppWindow, Tag, FileText, Sparkles, ChevronDown, Check, Search } from "lucide-react";
import { LetterAvatar } from "./LetterAvatar";
import { GeneratorModal } from "./GeneratorModal";
import { SERVICE_PRESETS, type ServicePreset } from "@/lib/presets";
import type { EntryDraft, Entry } from "@/lib/tauri";

interface EntryEditorProps {
  isOpen: boolean;
  initialEntry?: Entry | null;
  onClose: () => void;
  onSave: (draft: EntryDraft) => Promise<void>;
}

export function EntryEditor({ isOpen, initialEntry, onClose, onSave }: EntryEditorProps) {
  const [entryType, setEntryType] = useState<"login" | "secure_note" | "card" | "identity">("login");
  const [title, setTitle] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [urls, setUrls] = useState<string[]>([]);
  const [apps, setApps] = useState<string[]>([]);
  const [urlInput, setUrlInput] = useState("");
  const [appInput, setAppInput] = useState("");
  const [notes, setNotes] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [favorite, setFavorite] = useState(false);

  const [saving, setSaving] = useState(false);
  const [generatorOpen, setGeneratorOpen] = useState(false);

  // Company Presets state
  const [selectedPreset, setSelectedPreset] = useState<ServicePreset | null>(null);
  const [showAllPresetsModal, setShowAllPresetsModal] = useState(false);
  const [presetSearch, setPresetSearch] = useState("");
  const usernameInputRef = useRef<HTMLInputElement>(null);

  // Sync state when editing or opening
  useEffect(() => {
    if (initialEntry) {
      setEntryType(initialEntry.entry_type);
      setTitle(initialEntry.title);
      setUsername(initialEntry.username || "");
      setPassword(""); // Passwords are never pre-filled in editor unless user explicitly updates it
      setUrls(initialEntry.url_patterns || []);
      setApps(initialEntry.app_patterns || []);
      setNotes(initialEntry.notes || "");
      setTags(initialEntry.tags || []);
      setFavorite(initialEntry.favorite || false);
      setSelectedPreset(null);
    } else {
      setEntryType("login");
      setTitle("");
      setUsername("");
      setPassword("");
      setUrls([]);
      setApps([]);
      setNotes("");
      setTags([]);
      setFavorite(false);
      setSelectedPreset(null);
    }
    setUrlInput("");
    setAppInput("");
    setTagInput("");
    setShowPassword(false);
    setShowAllPresetsModal(false);
    setPresetSearch("");
  }, [initialEntry, isOpen]);

  const applyPreset = (preset: ServicePreset) => {
    setSelectedPreset(preset);
    setTitle(preset.name);
    setEntryType("login");

    // Merge URLs without duplicates
    setUrls((prev) => {
      const merged = [...preset.urls, ...prev.filter((u) => !preset.urls.includes(u))];
      return merged;
    });

    // Merge Apps without duplicates
    setApps((prev) => {
      const merged = [...preset.apps, ...prev.filter((a) => !preset.apps.includes(a))];
      return merged;
    });

    // Merge Tags without duplicates
    setTags((prev) => {
      const merged = [...preset.tags, ...prev.filter((t) => !preset.tags.includes(t))];
      return merged;
    });

    setShowAllPresetsModal(false);

    // Auto focus username field
    setTimeout(() => {
      usernameInputRef.current?.focus();
    }, 50);
  };

  const filteredPresets = useMemo(() => {
    const q = presetSearch.trim().toLowerCase();
    if (!q) return SERVICE_PRESETS;
    return SERVICE_PRESETS.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [presetSearch]);

  const handleAddUrl = () => {
    const val = urlInput.trim();
    if (val && !urls.includes(val)) {
      setUrls([...urls, val]);
      setUrlInput("");
    }
  };

  const handleAddApp = () => {
    const val = appInput.trim();
    if (val && !apps.includes(val)) {
      setApps([...apps, val]);
      setAppInput("");
    }
  };

  const handleAddTag = () => {
    const val = tagInput.trim();
    if (val && !tags.includes(val)) {
      setTags([...tags, val]);
      setTagInput("");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    setSaving(true);
    try {
      const draft: EntryDraft = {
        id: initialEntry ? initialEntry.id : undefined,
        entry_type: entryType,
        title: title.trim(),
        username: username.trim() || undefined,
        password: password ? password : undefined,
        url_patterns: urls,
        app_patterns: apps,
        notes: notes.trim() || undefined,
        tags,
        favorite,
      };

      await onSave(draft);
      onClose();
    } catch (err) {
      console.error("Save error:", err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <div className="fixed inset-0 z-40 flex items-center justify-center p-4 sm:p-6">
            {/* Backdrop */}
            <motion.div
              className="fixed inset-0 bg-black/65 backdrop-blur-md"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
            />

            {/* Centered Modal Card */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 14 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="w-full max-w-2xl max-h-[90vh] glass-card border border-[var(--border)] rounded-3xl shadow-2xl relative z-10 flex flex-col bg-[var(--bg-elev)] text-[var(--text)] overflow-hidden"
            >
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4.5 border-b border-[var(--border)] shrink-0 bg-[var(--bg)]/40">
                <div className="flex items-center gap-3">
                  <LetterAvatar title={title || "New"} size="md" />
                  <div>
                    <h2 className="text-base font-bold leading-tight">
                      {initialEntry ? "Edit Vault Item" : "New Vault Item"}
                    </h2>
                    <p className="text-xs text-[var(--text-dim)]">
                      {initialEntry ? "Update encrypted item details" : "Add credentials to your offline encrypted vault"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFavorite(!favorite)}
                    className={`p-2 rounded-xl transition cursor-pointer ${
                      favorite ? "text-[var(--warning)] bg-[var(--warning)]/15 border border-[var(--warning)]/30" : "text-[var(--text-dim)] hover:bg-[var(--bg-hover)]"
                    }`}
                    title={favorite ? "Favorited" : "Add to favorites"}
                  >
                    <Star className={`w-4 h-4 ${favorite ? "fill-current" : ""}`} />
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="p-2 rounded-xl text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
                    aria-label="Close"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Form Content */}
              <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 flex flex-col gap-5">
                {/* Type Selection */}
                <div className="flex p-1 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs">
                  {(["login", "secure_note", "card", "identity"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setEntryType(t)}
                      className={`flex-1 py-1.5 rounded-lg capitalize font-medium transition ${
                        entryType === t
                          ? "bg-[var(--bg-elev)] text-[var(--text)] shadow-sm"
                          : "text-[var(--text-dim)] hover:text-[var(--text)]"
                      }`}
                    >
                      {t.replace("_", " ")}
                    </button>
                  ))}
                </div>

                {/* Popular Company Presets */}
                {entryType === "login" && (
                  <div className="flex flex-col gap-2 p-3 rounded-2xl bg-[var(--bg)] border border-[var(--border)]">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text)]">
                        <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
                        <span>Company Presets</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowAllPresetsModal(true)}
                        className="text-[11px] text-[var(--accent)] hover:underline font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <span>All Presets ({SERVICE_PRESETS.length})</span>
                        <ChevronDown className="w-3 h-3" />
                      </button>
                    </div>

                    {/* Quick popular chips */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar pt-1">
                      {SERVICE_PRESETS.slice(0, 8).map((preset) => {
                        const isSelected = selectedPreset?.id === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => applyPreset(preset)}
                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium whitespace-nowrap transition cursor-pointer shrink-0 border ${
                              isSelected
                                ? "bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--text)] shadow-sm"
                                : "bg-[var(--bg-elev)] border-[var(--border)] hover:bg-[var(--bg-hover)] text-[var(--text-dim)] hover:text-[var(--text)]"
                            }`}
                          >
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: preset.brandColor }}
                            />
                            <span>{preset.name}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* If a preset was applied */}
                    {selectedPreset && (
                      <div className="flex items-center justify-between pt-1 border-t border-[var(--border)]/40 text-[10px] text-[var(--success)]">
                        <span className="flex items-center gap-1">
                          <Check className="w-3 h-3" />
                          <span>Auto-filled URLs & desktop apps for {selectedPreset.name}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedPreset(null)}
                          className="text-[var(--text-dim)] hover:text-[var(--text)] underline cursor-pointer"
                        >
                          Clear preset
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Title & Username (2-column grid for balanced centered modal) */}
                <div className={`grid gap-4 ${entryType !== "secure_note" ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-[var(--text-dim)]">Title *</label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. GitHub, Google, Amazon..."
                      className="px-3.5 py-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm focus:outline-none focus:border-[var(--accent)] transition"
                    />
                  </div>

                  {entryType !== "secure_note" && (
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-[var(--text-dim)]">Username / Email</label>
                      <input
                        ref={usernameInputRef}
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder={selectedPreset?.placeholderUsername || "user@example.com"}
                        className="px-3.5 py-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm focus:outline-none focus:border-[var(--accent)] transition"
                      />
                    </div>
                  )}
                </div>

                {/* Password with Generator */}
                {entryType !== "secure_note" && (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-[var(--text-dim)]">
                        {initialEntry ? "New Password (leave blank to keep current)" : "Password"}
                      </label>
                      <button
                        type="button"
                        onClick={() => setGeneratorOpen(true)}
                        className="text-xs text-[var(--accent)] hover:underline flex items-center gap-1 font-medium"
                      >
                        <Dna className="w-3.5 h-3.5" />
                        <span>Generate</span>
                      </button>
                    </div>

                    <div className="relative">
                      <input
                        type={showPassword ? "text" : "password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={initialEntry ? "••••••••••••" : "Enter password"}
                        className="w-full px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm font-mono pr-10 focus:outline-none focus:border-[var(--accent)]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-dim)] hover:text-[var(--text)] transition"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                {/* Website / URLs for autofill matching */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-[var(--text-dim)] flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5" />
                    <span>Website URLs (for autofill matching)</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAddUrl())}
                      placeholder="e.g. github.com"
                      className="flex-1 px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[var(--accent)]"
                    />
                    <button
                      type="button"
                      onClick={handleAddUrl}
                      className="px-3 py-2 rounded-xl text-xs bg-[var(--bg-hover)] border border-[var(--border)] hover:bg-[var(--bg)] transition"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                  {urls.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {urls.map((u, i) => (
                        <span
                          key={i}
                          className="px-2.5 py-1 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs flex items-center gap-1.5"
                        >
                          <span>{u}</span>
                          <button
                            type="button"
                            onClick={() => setUrls(urls.filter((_, idx) => idx !== i))}
                            className="text-[var(--text-dim)] hover:text-danger"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* App Patterns */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-[var(--text-dim)] flex items-center gap-1.5">
                    <AppWindow className="w-3.5 h-3.5" />
                    <span>Desktop App Exe (for native app autofill)</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={appInput}
                      onChange={(e) => setAppInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAddApp())}
                      placeholder="e.g. slack.exe, discord.exe"
                      className="flex-1 px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[var(--accent)]"
                    />
                    <button
                      type="button"
                      onClick={handleAddApp}
                      className="px-3 py-2 rounded-xl text-xs bg-[var(--bg-hover)] border border-[var(--border)] hover:bg-[var(--bg)] transition"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                  {apps.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {apps.map((a, i) => (
                        <span
                          key={i}
                          className="px-2.5 py-1 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs flex items-center gap-1.5"
                        >
                          <span>{a}</span>
                          <button
                            type="button"
                            onClick={() => setApps(apps.filter((_, idx) => idx !== i))}
                            className="text-[var(--text-dim)] hover:text-danger"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Notes */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-[var(--text-dim)] flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    <span>Secure Notes</span>
                  </label>
                  <textarea
                    rows={4}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Encrypted notes, recovery codes, or security questions..."
                    className="px-3.5 py-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[var(--accent)] resize-none"
                  />
                </div>

                {/* Tags */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-[var(--text-dim)] flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5" />
                    <span>Tags</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAddTag())}
                      placeholder="Add tag and press Enter"
                      className="flex-1 px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs focus:outline-none focus:border-[var(--accent)]"
                    />
                    <button
                      type="button"
                      onClick={handleAddTag}
                      className="px-3 py-2 rounded-xl text-xs bg-[var(--bg-hover)] border border-[var(--border)] hover:bg-[var(--bg)] transition"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                  {tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {tags.map((t, i) => (
                        <span
                          key={i}
                          className="px-2.5 py-1 rounded-lg bg-[var(--accent)]/10 text-[var(--accent)] border border-[var(--accent)]/20 text-xs flex items-center gap-1.5"
                        >
                          <span>#{t}</span>
                          <button
                            type="button"
                            onClick={() => setTags(tags.filter((_, idx) => idx !== i))}
                            className="opacity-70 hover:opacity-100"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Modal Footer */}
                <div className="flex items-center justify-between pt-4 border-t border-[var(--border)] mt-auto shrink-0 bg-[var(--bg)]/30 -mx-6 -mb-6 px-6 py-4">
                  <div className="text-[11px] text-[var(--text-dim)] flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[var(--success)]" />
                    <span>Zero-knowledge encrypted</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 rounded-xl text-xs font-medium text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving || !title.trim()}
                      className="px-5 py-2 rounded-xl text-xs font-semibold text-[var(--accent-fg)] bg-[var(--accent)] hover:opacity-90 active:scale-95 transition flex items-center gap-1.5 shadow-md disabled:opacity-40 cursor-pointer"
                    >
                      <Save className="w-4 h-4" />
                      <span>{saving ? "Saving..." : "Save Item"}</span>
                    </button>
                  </div>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Generator Modal for inline password generation */}
      <GeneratorModal
        isOpen={generatorOpen}
        onClose={() => setGeneratorOpen(false)}
        onApply={(gen) => setPassword(gen)}
      />

      {/* All Presets Browser Modal */}
      <AnimatePresence>
        {showAllPresetsModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-lg glass-card rounded-2xl border border-[var(--border)] shadow-2xl bg-[var(--bg-elev)] text-[var(--text)] flex flex-col max-h-[85vh] overflow-hidden"
            >
              {/* Header */}
              <div className="flex items-center justify-between p-4 border-b border-[var(--border)] shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg gradient-accent flex items-center justify-center text-white shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold">Select Company Preset</h3>
                    <p className="text-[11px] text-[var(--text-dim)]">
                      Auto-fills title, login URLs, app processes & tags
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAllPresetsModal(false)}
                  className="p-1.5 rounded-lg text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Search Bar */}
              <div className="p-3 border-b border-[var(--border)]/60 bg-[var(--bg)]">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-dim)] pointer-events-none" />
                  <input
                    type="text"
                    autoFocus
                    value={presetSearch}
                    onChange={(e) => setPresetSearch(e.target.value)}
                    placeholder="Search company (e.g. Google, Instagram, Netflix, Steam)..."
                    className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-[var(--bg-elev)] border border-[var(--border)] text-xs text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>

              {/* Presets List */}
              <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
                {filteredPresets.length === 0 ? (
                  <div className="text-center py-8 text-xs text-[var(--text-dim)]">
                    No company presets matching "{presetSearch}"
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {filteredPresets.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset)}
                        className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[var(--bg)] hover:bg-[var(--bg-hover)] border border-[var(--border)] hover:border-[var(--accent)]/50 transition text-left cursor-pointer group"
                      >
                        <div
                          className="w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs text-white shrink-0 shadow-sm"
                          style={{ backgroundColor: preset.brandColor }}
                        >
                          {preset.name.charAt(0)}
                        </div>
                        <div className="truncate min-w-0">
                          <div className="text-xs font-semibold text-[var(--text)] truncate group-hover:text-[var(--accent)] transition">
                            {preset.name}
                          </div>
                          <div className="text-[10px] text-[var(--text-dim)] truncate">
                            {preset.category}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
