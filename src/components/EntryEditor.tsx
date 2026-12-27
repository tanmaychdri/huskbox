// components/EntryEditor.tsx — Modern, centered modal dialog to create/edit vault entries
// UI_DESIGN.md: balanced centered popup, sticky header/footer, inline generator, offline company presets

import { useState, useEffect, useMemo, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Save,
  Eye,
  EyeOff,
  Dna,
  Star,
  Plus,
  Globe,
  AppWindow,
  Tag,
  FileText,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Check,
  Search,
  KeyRound,
  CreditCard,
  User,
  Shield,
} from "lucide-react";
import { LetterAvatar } from "./LetterAvatar";
import { CompanyLogo } from "./CompanyLogo";
import { GeneratorModal } from "./GeneratorModal";
import { SERVICE_PRESETS, type ServicePreset } from "@/lib/presets";
import type { EntryDraft, Entry } from "@/lib/tauri";

interface EntryEditorProps {
  isOpen: boolean;
  initialEntry?: Entry | null;
  defaultType?: "login" | "secure_note" | "card" | "identity";
  defaultPassword?: string;
  onClose: () => void;
  onSave: (draft: EntryDraft) => Promise<void>;
}

export function EntryEditor({
  isOpen,
  initialEntry,
  defaultType,
  defaultPassword,
  onClose,
  onSave,
}: EntryEditorProps) {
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

  // Card specific helper state
  const [cardNumber, setCardNumber] = useState("");
  const [cardholder, setCardholder] = useState("");
  const [cardExp, setCardExp] = useState("");
  const [cardCvv, setCardCvv] = useState("");

  // Identity specific helper state
  const [identityEmail, setIdentityEmail] = useState("");
  const [identityPhone, setIdentityPhone] = useState("");
  const [identityAddress, setIdentityAddress] = useState("");

  const [saving, setSaving] = useState(false);
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [showMoreDetails, setShowMoreDetails] = useState(false);

  // Company Presets state
  const [selectedPreset, setSelectedPreset] = useState<ServicePreset | null>(null);
  const [showAllPresetsModal, setShowAllPresetsModal] = useState(false);
  const [presetSearch, setPresetSearch] = useState("");
  const usernameInputRef = useRef<HTMLInputElement>(null);
  const tabContentRef = useRef<HTMLDivElement>(null);
  const [tabContentHeight, setTabContentHeight] = useState<number | undefined>(undefined);

  // Track the active tab panel's height so the modal resizes smoothly on tab change.
  // Uses pure CSS transitions instead of nested Framer Motion AnimatePresence/layoutId
  // so closing the modal never stalls or leaves an invisible overlay behind.
  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const el = tabContentRef.current;
    if (!el || typeof ResizeObserver === "undefined") {
      return;
    }
    const updateHeight = () => {
      const next = el.offsetHeight;
      if (next > 0) {
        setTabContentHeight(next);
      }
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isOpen, entryType, selectedPreset, urls.length]);

  // Synchronize state when opening or editing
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

      // Parse card or identity fields if stored in notes/structured format
      if (initialEntry.entry_type === "card") {
        setCardholder(initialEntry.username || "");
      }

      // If existing entry has notes, tags, or desktop apps, expand additional details by default
      if (
        (initialEntry.notes && initialEntry.notes.trim().length > 0) ||
        (initialEntry.tags && initialEntry.tags.length > 0) ||
        (initialEntry.app_patterns && initialEntry.app_patterns.length > 0)
      ) {
        setShowMoreDetails(true);
      } else {
        setShowMoreDetails(false);
      }
    } else {
      setEntryType(defaultType || "login");
      setTitle("");
      setUsername("");
      setPassword(defaultPassword || "");
      setUrls([]);
      setApps([]);
      setNotes("");
      setTags([]);
      setFavorite(false);
      setSelectedPreset(null);
      setCardNumber("");
      setCardholder("");
      setCardExp("");
      setCardCvv("");
      setIdentityEmail("");
      setIdentityPhone("");
      setIdentityAddress("");
      setShowMoreDetails(false);
    }

    setUrlInput("");
    setAppInput("");
    setTagInput("");
    setShowPassword(!!defaultPassword);
    setShowAllPresetsModal(false);
    setPresetSearch("");
  }, [initialEntry, isOpen, defaultType, defaultPassword]);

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

  const removePreset = () => {
    setSelectedPreset(null);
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
      let finalUsername = username.trim() || undefined;
      let finalNotes = notes.trim() || undefined;

      // Handle card fields format
      if (entryType === "card") {
        finalUsername = cardholder.trim() || undefined;
        const cardMeta: string[] = [];
        if (cardNumber) cardMeta.push(`Card Number: ${cardNumber}`);
        if (cardExp) cardMeta.push(`Expires: ${cardExp}`);
        if (cardCvv) cardMeta.push(`CVV: ${cardCvv}`);
        if (notes.trim()) cardMeta.push(`\nNotes:\n${notes.trim()}`);
        if (cardMeta.length > 0) {
          finalNotes = cardMeta.join("\n");
        }
      } else if (entryType === "identity") {
        const idMeta: string[] = [];
        if (identityEmail) idMeta.push(`Email: ${identityEmail}`);
        if (identityPhone) idMeta.push(`Phone: ${identityPhone}`);
        if (identityAddress) idMeta.push(`Address: ${identityAddress}`);
        if (notes.trim()) idMeta.push(`\nNotes:\n${notes.trim()}`);
        if (idMeta.length > 0) {
          finalNotes = idMeta.join("\n");
        }
      }

      const draft: EntryDraft = {
        id: initialEntry ? initialEntry.id : undefined,
        entry_type: entryType,
        title: title.trim(),
        username: finalUsername,
        password: password ? password : undefined,
        url_patterns: urls,
        app_patterns: apps,
        notes: finalNotes,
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

  // Header Avatar renderer: displays company logo if preset chosen, or letter avatar if title typed,
  // or a crisp category icon badge if brand new (NO ugly random "N" avatar)
  const renderHeaderIcon = () => {
    if (selectedPreset) {
      return <CompanyLogo presetId={selectedPreset.id} size="md" />;
    }
    if (title.trim()) {
      return (
        <LetterAvatar
          title={title}
          urls={urls}
          apps={apps}
          tags={tags}
          size="md"
        />
      );
    }
    const iconMap = {
      login: KeyRound,
      secure_note: FileText,
      card: CreditCard,
      identity: User,
    };
    const IconComponent = iconMap[entryType] || KeyRound;

    return (
      <div className="w-9 h-9 rounded-xl bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30 flex items-center justify-center shrink-0 shadow-sm">
        <IconComponent className="w-5 h-5" />
      </div>
    );
  };

  const popularPresets = useMemo(() => {
    return SERVICE_PRESETS.slice(0, 6);
  }, []);

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="entry-editor-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, pointerEvents: "none" }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="fixed inset-0 z-40 flex items-center justify-center p-4 sm:p-6"
          >
            {/* Elegant, balanced backdrop */}
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-sm"
              onClick={onClose}
            />

            {/* Centered Modal Card: Fixed Header, Scrollable Body, Fixed Sticky Footer */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="w-full max-w-[600px] max-h-[92vh] glass-card border border-[var(--border)] rounded-2xl shadow-2xl relative z-10 flex flex-col bg-[var(--bg-elev)] text-[var(--text)] overflow-hidden"
            >
              {/* ── Fixed Header (Always visible) ─────────────────────────────────── */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)] shrink-0 bg-[var(--bg)]/40">
                <div className="flex items-center gap-3 min-w-0">
                  {renderHeaderIcon()}
                  <div className="truncate">
                    <h2 className="text-sm sm:text-base font-bold leading-tight truncate">
                      {initialEntry ? "Edit Vault Item" : "New Vault Item"}
                    </h2>
                    <p className="text-[11px] text-[var(--text-dim)] truncate mt-0.5">
                      {selectedPreset
                        ? `Auto-configured for ${selectedPreset.name}`
                        : "Encrypted offline with ChaCha20-Poly1305"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 ml-3">
                  <button
                    type="button"
                    onClick={() => setFavorite(!favorite)}
                    className={`p-2 rounded-xl transition cursor-pointer ${favorite
                      ? "text-[var(--warning)] bg-[var(--warning)]/15 border border-[var(--warning)]/30"
                      : "text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)]"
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

              {/* ── Form wrapper with scrollable fields & fixed footer ─────────── */}
              <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                {/* ── Scrollable Body Area ────────────────────────────────────────── */}
                <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5 space-y-5">
                  {/* Segmented Type Selector (CSS sliding pill — zero Framer layoutId exit stall) */}
                  {(() => {
                    const tabs = [
                      { id: "login", label: "Login", icon: KeyRound },
                      { id: "secure_note", label: "Note", icon: FileText },
                      { id: "card", label: "Card", icon: CreditCard },
                      { id: "identity", label: "Identity", icon: User },
                    ] as const;
                    const activeIdx = Math.max(0, tabs.findIndex((t) => t.id === entryType));

                    return (
                      <div className="relative flex p-1 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs">
                        <span
                          aria-hidden="true"
                          className="absolute top-1 bottom-1 left-1 rounded-lg bg-[var(--bg-elev)] shadow-sm border border-[var(--border)]/60 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none"
                          style={{
                            width: "calc((100% - 8px) / 4)",
                            transform: `translateX(${activeIdx * 100}%)`,
                          }}
                        />
                        {tabs.map((t) => {
                          const Icon = t.icon;
                          const isActive = entryType === t.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => setEntryType(t.id)}
                              className={`relative z-10 flex-1 py-2 rounded-lg flex items-center justify-center gap-1.5 font-medium transition-colors cursor-pointer ${
                                isActive
                                  ? "text-[var(--text)] font-semibold"
                                  : "text-[var(--text-dim)] hover:text-[var(--text)]"
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                              <span>{t.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}

                  {/* ── Animated Tab Content Wrapper (smooth CSS height resize) ─── */}
                  <div
                    style={{
                      height: tabContentHeight !== undefined ? `${tabContentHeight}px` : "auto",
                      transition: "height 240ms cubic-bezier(0.22, 1, 0.36, 1)",
                    }}
                    className="overflow-hidden"
                  >
                    <div ref={tabContentRef}>
                      <div key={entryType} className="space-y-5 animate-fade-in">
                          {/* ── Quick Company Presets (Login Only) ───────────────────────── */}
                          {entryType === "login" && (
                            <div className="rounded-xl p-3.5 bg-[var(--bg)]/70 border border-[var(--border)] flex flex-col gap-2.5">
                              <div className="flex items-center justify-between text-xs">
                                <div className="flex items-center gap-1.5 font-semibold text-[var(--text)]">
                                  <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
                                  <span>Quick Templates</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setShowAllPresetsModal(true)}
                                  className="text-[11px] text-[var(--accent)] hover:underline font-medium flex items-center gap-1 cursor-pointer"
                                >
                                  <span>All 31 Templates</span>
                                  <ChevronDown className="w-3 h-3" />
                                </button>
                              </div>

                              {/* 6 Clean popular presets in a balanced 2x3 grid */}
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-0.5">
                                {popularPresets.map((preset) => {
                                  const isSelected = selectedPreset?.id === preset.id;
                                  return (
                                    <button
                                      key={preset.id}
                                      type="button"
                                      onClick={() => applyPreset(preset)}
                                      className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer border min-w-0 ${isSelected
                                        ? "bg-[var(--accent)]/20 border-[var(--accent)] text-[var(--text)] shadow-sm"
                                        : "bg-[var(--bg-elev)] border-[var(--border)] hover:bg-[var(--bg-hover)] text-[var(--text-dim)] hover:text-[var(--text)]"
                                        }`}
                                    >
                                      <CompanyLogo presetId={preset.id} size="xs" />
                                      <span className="truncate">{preset.name}</span>
                                    </button>
                                  );
                                })}
                              </div>

                              {/* Active Preset Notification Banner */}
                              {selectedPreset && (
                                <div className="flex items-center justify-between pt-1.5 mt-0.5 border-t border-[var(--border)]/50 text-[11px] text-[var(--success)]">
                                  <span className="flex items-center gap-1.5 truncate">
                                    <Check className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate">
                                      Auto-filled URLs & processes for {selectedPreset.name}
                                    </span>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={removePreset}
                                    className="text-[var(--text-dim)] hover:text-[var(--text)] underline text-[10px] shrink-0 ml-2 cursor-pointer"
                                  >
                                    Clear
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          {/* ── TYPE: LOGIN FIELDS ───────────────────────────────────────── */}
                          {entryType === "login" && (
                            <>
                              {/* Title & Username */}
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="flex flex-col gap-2">
                                  <label className="text-xs font-semibold text-[var(--text-dim)]">
                                    Title <span className="text-[var(--accent)]">*</span>
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    placeholder="e.g. GitHub, Google, Amazon..."
                                    className="px-3.5 py-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)] transition"
                                  />
                                </div>

                                <div className="flex flex-col gap-2">
                                  <label className="text-xs font-semibold text-[var(--text-dim)]">
                                    Username / Email
                                  </label>
                                  <input
                                    ref={usernameInputRef}
                                    type="text"
                                    value={username}
                                    onChange={(e) => setUsername(e.target.value)}
                                    placeholder={selectedPreset?.placeholderUsername || "user@example.com"}
                                    className="px-3.5 py-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)] transition"
                                  />
                                </div>
                              </div>

                              {/* Password with generator button */}
                              <div className="flex flex-col gap-2">
                                <div className="flex items-center justify-between gap-2">
                                  <label className="text-xs font-semibold text-[var(--text-dim)]">
                                    {initialEntry ? "Password (leave blank to keep current)" : "Password"}
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => setGeneratorOpen(true)}
                                    className="text-xs text-[var(--accent)] hover:underline flex items-center gap-1 font-medium cursor-pointer shrink-0"
                                  >
                                    <Dna className="w-3.5 h-3.5" />
                                    <span>Generate Password</span>
                                  </button>
                                </div>

                                <div className="relative">
                                  <input
                                    type={showPassword ? "text" : "password"}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder={initialEntry ? "••••••••••••" : "Enter or generate password"}
                                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm font-mono pr-10 text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-dim)] hover:text-[var(--text)] transition cursor-pointer"
                                    aria-label={showPassword ? "Hide password" : "Show password"}
                                  >
                                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                  </button>
                                </div>
                              </div>

                              {/* Website URLs */}
                              <div className="flex flex-col gap-2">
                                <label className="text-xs font-semibold text-[var(--text-dim)] flex items-center gap-1.5">
                                  <Globe className="w-3.5 h-3.5" />
                                  <span>Website URL (for browser autofill matching)</span>
                                </label>
                                <div className="flex gap-2">
                                  <input
                                    type="text"
                                    value={urlInput}
                                    onChange={(e) => setUrlInput(e.target.value)}
                                    onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAddUrl())}
                                    placeholder="e.g. https://github.com/login"
                                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)]"
                                  />
                                  <button
                                    type="button"
                                    onClick={handleAddUrl}
                                    className="px-3.5 py-2.5 rounded-xl text-xs bg-[var(--bg)] border border-[var(--border)] hover:bg-[var(--bg-hover)] text-[var(--text)] transition cursor-pointer shrink-0"
                                    title="Add URL pattern"
                                  >
                                    <Plus className="w-4 h-4" />
                                  </button>
                                </div>
                                {urls.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5 mt-1">
                                    {urls.map((u, i) => (
                                      <span
                                        key={i}
                                        className="px-2.5 py-1 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs flex items-center gap-1.5 text-[var(--text)]"
                                      >
                                        <span className="truncate max-w-[320px]">{u}</span>
                                        <button
                                          type="button"
                                          onClick={() => setUrls(urls.filter((_, idx) => idx !== i))}
                                          className="text-[var(--text-dim)] hover:text-[var(--text)] cursor-pointer ml-1"
                                        >
                                          ×
                                        </button>
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </>
                          )}

                          {/* ── TYPE: SECURE NOTE FIELDS ─────────────────────────────────── */}
                          {entryType === "secure_note" && (
                            <div className="space-y-3.5">
                              <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-semibold text-[var(--text-dim)]">
                                  Note Title <span className="text-[var(--accent)]">*</span>
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={title}
                                  onChange={(e) => setTitle(e.target.value)}
                                  placeholder="e.g. WiFi Password, Server SSH Key, Recovery Phrases..."
                                  className="px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)]"
                                />
                              </div>

                              <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-semibold text-[var(--text-dim)] flex items-center gap-1.5">
                                  <FileText className="w-3.5 h-3.5" />
                                  <span>Encrypted Note Content</span>
                                </label>
                                <textarea
                                  rows={6}
                                  value={notes}
                                  onChange={(e) => setNotes(e.target.value)}
                                  placeholder="Type or paste your sensitive secure notes here..."
                                  className="px-3.5 py-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs font-mono text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)] resize-none"
                                />
                              </div>
                            </div>
                          )}

                          {/* ── TYPE: CARD FIELDS ────────────────────────────────────────── */}
                          {entryType === "card" && (
                            <div className="space-y-3.5">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                <div className="flex flex-col gap-1.5">
                                  <label className="text-xs font-semibold text-[var(--text-dim)]">
                                    Card Name <span className="text-[var(--accent)]">*</span>
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    placeholder="e.g. Personal Chase Sapphire"
                                    className="px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)]"
                                  />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                  <label className="text-xs font-semibold text-[var(--text-dim)]">
                                    Cardholder Name
                                  </label>
                                  <input
                                    type="text"
                                    value={cardholder}
                                    onChange={(e) => setCardholder(e.target.value)}
                                    placeholder="Name on card"
                                    className="px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)]"
                                  />
                                </div>
                              </div>

                              <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-semibold text-[var(--text-dim)] flex items-center gap-1.5">
                                  <CreditCard className="w-3.5 h-3.5" />
                                  <span>Card Number</span>
                                </label>
                                <input
                                  type="text"
                                  value={cardNumber}
                                  onChange={(e) => setCardNumber(e.target.value)}
                                  placeholder="•••• •••• •••• ••••"
                                  className="px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm font-mono text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)]"
                                />
                              </div>

                              <div className="grid grid-cols-2 gap-3.5">
                                <div className="flex flex-col gap-1.5">
                                  <label className="text-xs font-semibold text-[var(--text-dim)]">
                                    Expiration (MM/YY)
                                  </label>
                                  <input
                                    type="text"
                                    value={cardExp}
                                    onChange={(e) => setCardExp(e.target.value)}
                                    placeholder="12/28"
                                    className="px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)]"
                                  />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                  <label className="text-xs font-semibold text-[var(--text-dim)]">
                                    Security Code (CVV)
                                  </label>
                                  <input
                                    type="password"
                                    maxLength={4}
                                    value={cardCvv}
                                    onChange={(e) => setCardCvv(e.target.value)}
                                    placeholder="•••"
                                    className="px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm font-mono text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)]"
                                  />
                                </div>
                              </div>
                            </div>
                          )}

                          {/* ── TYPE: IDENTITY FIELDS ────────────────────────────────────── */}
                          {entryType === "identity" && (
                            <div className="space-y-3.5">
                              <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-semibold text-[var(--text-dim)]">
                                  Profile / Identity Name <span className="text-[var(--accent)]">*</span>
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={title}
                                  onChange={(e) => setTitle(e.target.value)}
                                  placeholder="e.g. Primary Personal Identity"
                                  className="px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)]"
                                />
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                <div className="flex flex-col gap-1.5">
                                  <label className="text-xs font-semibold text-[var(--text-dim)]">
                                    Email
                                  </label>
                                  <input
                                    type="email"
                                    value={identityEmail}
                                    onChange={(e) => setIdentityEmail(e.target.value)}
                                    placeholder="user@example.com"
                                    className="px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)]"
                                  />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                  <label className="text-xs font-semibold text-[var(--text-dim)]">
                                    Phone Number
                                  </label>
                                  <input
                                    type="text"
                                    value={identityPhone}
                                    onChange={(e) => setIdentityPhone(e.target.value)}
                                    placeholder="+1 (555) 000-0000"
                                    className="px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)]"
                                  />
                                </div>
                              </div>

                              <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-semibold text-[var(--text-dim)]">
                                  Address
                                </label>
                                <input
                                  type="text"
                                  value={identityAddress}
                                  onChange={(e) => setIdentityAddress(e.target.value)}
                                  placeholder="Street, City, State, ZIP"
                                  className="px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)]"
                                />
                              </div>
                            </div>
                          )}
                      </div>
                    </div>
                  </div>

                  {/* ── Collapsible "Additional Details" Section ─────────────────── */}
                  {/* Keeps the modal compact and clean, but allows notes, tags, and apps easily */}
                  <div className="pt-1 pb-1">
                    <button
                      type="button"
                      onClick={() => setShowMoreDetails(!showMoreDetails)}
                      className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[var(--bg)]/50 border border-[var(--border)]/70 hover:bg-[var(--bg)] transition text-xs font-medium text-[var(--text-dim)] hover:text-[var(--text)] cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
                        <span>Additional Details (Notes, Tags, Desktop Apps)</span>
                        {(notes.trim().length > 0 || tags.length > 0 || apps.length > 0) && (
                          <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
                        )}
                      </span>
                      {showMoreDetails ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>

                    <AnimatePresence>
                      {showMoreDetails && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          className="space-y-3.5 pt-3 overflow-hidden"
                        >
                          {/* Desktop App Patterns */}
                          {entryType === "login" && (
                            <div className="flex flex-col gap-1.5">
                              <label className="text-xs font-semibold text-[var(--text-dim)] flex items-center gap-1.5">
                                <AppWindow className="w-3.5 h-3.5" />
                                <span>Desktop App Executable (for Windows app autofill)</span>
                              </label>
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  value={appInput}
                                  onChange={(e) => setAppInput(e.target.value)}
                                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAddApp())}
                                  placeholder="e.g. slack.exe, discord.exe, spotify.exe"
                                  className="flex-1 px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)]"
                                />
                                <button
                                  type="button"
                                  onClick={handleAddApp}
                                  className="px-3 py-2 rounded-xl text-xs bg-[var(--bg)] border border-[var(--border)] hover:bg-[var(--bg-hover)] text-[var(--text)] transition cursor-pointer"
                                >
                                  <Plus className="w-4 h-4" />
                                </button>
                              </div>
                              {apps.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 mt-1">
                                  {apps.map((a, i) => (
                                    <span
                                      key={i}
                                      className="px-2.5 py-1 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-xs flex items-center gap-1.5 text-[var(--text)]"
                                    >
                                      <span>{a}</span>
                                      <button
                                        type="button"
                                        onClick={() => setApps(apps.filter((_, idx) => idx !== i))}
                                        className="text-[var(--text-dim)] hover:text-[var(--text)] cursor-pointer ml-1"
                                      >
                                        ×
                                      </button>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Notes (if not in note mode) */}
                          {entryType !== "secure_note" && (
                            <div className="flex flex-col gap-1.5">
                              <label className="text-xs font-semibold text-[var(--text-dim)] flex items-center gap-1.5">
                                <FileText className="w-3.5 h-3.5" />
                                <span>Secure Notes</span>
                              </label>
                              <textarea
                                rows={3}
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder="Encrypted recovery codes, backup emails, security answers..."
                                className="px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)] resize-none"
                              />
                            </div>
                          )}

                          {/* Tags */}
                          <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-semibold text-[var(--text-dim)] flex items-center gap-1.5">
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
                                className="flex-1 px-3.5 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs text-[var(--text)] placeholder-[var(--text-dim)]/50 focus:outline-none focus:border-[var(--accent)]"
                              />
                              <button
                                type="button"
                                onClick={handleAddTag}
                                className="px-3 py-2 rounded-xl text-xs bg-[var(--bg)] border border-[var(--border)] hover:bg-[var(--bg-hover)] text-[var(--text)] transition cursor-pointer"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                            {tags.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 mt-1">
                                {tags.map((t, i) => (
                                  <span
                                    key={i}
                                    className="px-2.5 py-1 rounded-lg bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30 text-xs flex items-center gap-1.5 font-medium"
                                  >
                                    <span>#{t}</span>
                                    <button
                                      type="button"
                                      onClick={() => setTags(tags.filter((_, idx) => idx !== i))}
                                      className="opacity-70 hover:opacity-100 cursor-pointer ml-0.5"
                                    >
                                      ×
                                    </button>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>

                {/* ── Fixed Footer (ALWAYS visible, pinned outside scroll area) ──── */}
                <div className="flex items-center justify-between px-6 py-4 border-t border-[var(--border)] bg-[var(--bg)]/60 backdrop-blur-md shrink-0">
                  <div className="text-[11px] text-[var(--text-dim)] flex items-center gap-1.5 select-none">
                    <Shield className="w-3.5 h-3.5 text-[var(--success)]" />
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
          </motion.div>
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
                  <div className="w-7 h-7 rounded-lg gradient-accent flex items-center justify-center text-[var(--accent-fg)] shrink-0">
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
                        <CompanyLogo presetId={preset.id} size="sm" />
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
