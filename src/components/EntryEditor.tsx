// components/EntryEditor.tsx — Slide-over or modal form to create/edit an entry
// UI_DESIGN.md: slide-over panel, inline generator button, URL/app patterns as chips, letter avatar

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Save, Eye, EyeOff, Dna, Star, Plus, Globe, AppWindow, Tag, FileText } from "lucide-react";
import { LetterAvatar } from "./LetterAvatar";
import { GeneratorModal } from "./GeneratorModal";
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
    }
    setUrlInput("");
    setAppInput("");
    setTagInput("");
    setShowPassword(false);
  }, [initialEntry, isOpen]);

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
          <div className="fixed inset-0 z-40 flex justify-end">
            {/* Backdrop */}
            <motion.div
              className="fixed inset-0 bg-black/50 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
            />

            {/* Slide-over panel */}
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
              className="w-full max-w-lg h-full glass-card border-l border-[var(--border)] shadow-2xl relative z-10 flex flex-col bg-[var(--bg-elev)] text-[var(--text)] overflow-hidden"
            >
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)] shrink-0">
                <div className="flex items-center gap-3">
                  <LetterAvatar title={title || "New"} size="md" />
                  <div>
                    <h2 className="text-base font-semibold leading-tight">
                      {initialEntry ? "Edit Item" : "New Item"}
                    </h2>
                    <p className="text-xs text-[var(--text-dim)]">
                      {initialEntry ? "Update vault item details" : "Add credentials to your vault"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFavorite(!favorite)}
                    className={`p-2 rounded-xl transition ${
                      favorite ? "text-[var(--warning)] bg-[var(--warning)]/10" : "text-[var(--text-dim)] hover:bg-[var(--bg-hover)]"
                    }`}
                    title={favorite ? "Favorited" : "Add to favorites"}
                  >
                    <Star className={`w-4 h-4 ${favorite ? "fill-current" : ""}`} />
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="p-2 rounded-xl text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] transition"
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

                {/* Title */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-[var(--text-dim)]">Title *</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. GitHub, Google, Amazon..."
                    className="px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                {/* Username */}
                {entryType !== "secure_note" && (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-[var(--text-dim)]">Username / Email</label>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="user@example.com"
                      className="px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                )}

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

                {/* Action Buttons */}
                <div className="flex items-center justify-end gap-3 pt-4 border-t border-[var(--border)] mt-auto">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl text-xs font-medium text-[var(--text-dim)] hover:text-[var(--text)] transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || !title.trim()}
                    className="px-5 py-2 rounded-xl text-xs font-medium text-[var(--accent-fg)] bg-[var(--accent)] hover:opacity-90 active:scale-95 transition flex items-center gap-1.5 shadow-md disabled:opacity-40"
                  >
                    <Save className="w-4 h-4" />
                    <span>{saving ? "Saving..." : "Save Item"}</span>
                  </button>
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
    </>
  );
}
