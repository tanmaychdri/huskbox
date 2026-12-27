// src/components/vault/VaultHeader.tsx
// Task 5 — Top bar with search, category filter, sort dropdown, and action buttons

import { Search, Plus, Lock, ChevronDown, Download, Upload } from 'lucide-react';
import type { CategoryFilter, SortOption } from './types';

interface VaultHeaderProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  category: CategoryFilter;
  onCategoryChange: (category: CategoryFilter) => void;
  sortBy: SortOption;
  onSortChange: (sort: SortOption) => void;
  onNewEntry: () => void;
  onImportCsv?: () => void;
  onExportCsv?: () => void;
  onLock: () => void;
  entriesCount: number;
}

const CATEGORY_LABELS: Record<CategoryFilter, string> = {
  all: 'All',
  favorites: 'Favorites',
  login: 'Logins',
  secure_note: 'Notes',
  card: 'Cards',
  identity: 'Identities',
};

const SORT_LABELS: Record<SortOption, string> = {
  last_used: 'Last Used',
  alphabetical: 'A → Z',
  recently_added: 'Recently Added',
};

const CATEGORIES: CategoryFilter[] = ['all', 'favorites', 'login', 'secure_note', 'card', 'identity'];
const SORTS: SortOption[] = ['last_used', 'alphabetical', 'recently_added'];

export function VaultHeader({
  searchQuery,
  onSearchChange,
  category,
  onCategoryChange,
  sortBy,
  onSortChange,
  onNewEntry,
  onImportCsv,
  onExportCsv,
  onLock,
  entriesCount,
}: VaultHeaderProps) {
  return (
    <header className="vault-header" role="banner">
      {/* ── Search ─────────────────────────────────────────────────────── */}
      <div className="vault-header__search">
        <Search size={15} className="vault-header__search-icon" aria-hidden="true" />
        <input
          id="vault-search"
          type="search"
          className="vault-header__search-input"
          placeholder="Search vault…"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label="Search vault entries"
          autoComplete="off"
          spellCheck={false}
        />
      </div>

      {/* ── Filters row ─────────────────────────────────────────────────── */}
      <div className="vault-header__filters">
        {/* Category pills */}
        <nav className="vault-header__categories" aria-label="Filter by category">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              id={`category-filter-${cat}`}
              className={`vault-header__cat-pill${category === cat ? ' vault-header__cat-pill--active' : ''}`}
              onClick={() => onCategoryChange(cat)}
              aria-pressed={category === cat}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </nav>

        <div className="vault-header__right">
          {/* Entry count */}
          <span className="vault-header__count" aria-live="polite" aria-label={`${entriesCount} entries`}>
            {entriesCount} {entriesCount === 1 ? 'entry' : 'entries'}
          </span>

          {/* Sort dropdown */}
          <div className="vault-header__select-wrap">
            <select
              id="vault-sort"
              className="vault-header__select"
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as SortOption)}
              aria-label="Sort entries"
            >
              {SORTS.map((s) => (
                <option key={s} value={s}>{SORT_LABELS[s]}</option>
              ))}
            </select>
            <ChevronDown size={13} className="vault-header__select-chevron" aria-hidden="true" />
          </div>

          {/* Action buttons */}
          {onImportCsv && (
            <button
              id="vault-import-csv"
              className="hb-btn hb-btn-secondary vault-header__action-btn"
              onClick={onImportCsv}
              aria-label="Import passwords from browser CSV"
              title="Import from browser CSV"
            >
              <Download size={15} aria-hidden="true" />
              <span>Import</span>
            </button>
          )}

          {onExportCsv && (
            <button
              id="vault-export-csv"
              className="hb-btn hb-btn-secondary vault-header__action-btn"
              onClick={onExportCsv}
              aria-label="Export passwords to CSV"
              title="Export to CSV"
            >
              <Upload size={15} aria-hidden="true" />
              <span>Export</span>
            </button>
          )}

          <button
            id="vault-new-entry"
            className="hb-btn hb-btn-primary vault-header__action-btn"
            onClick={onNewEntry}
            aria-label="Add new entry"
            title="New entry"
          >
            <Plus size={16} aria-hidden="true" />
            <span>New</span>
          </button>

          <button
            id="vault-lock"
            className="hb-btn hb-btn-ghost vault-header__action-btn vault-header__action-btn--icon"
            onClick={onLock}
            aria-label="Lock vault"
            title="Lock vault"
          >
            <Lock size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
