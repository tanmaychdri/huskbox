/**
 * Type definitions for the Apple-style grid vault components
 */

/**
 * Category filter options for vault entries
 */
export type CategoryFilter = 
  | "all"
  | "favorites"
  | "login"
  | "secure_note"
  | "card"
  | "identity";

/**
 * Sort options for vault entries
 */
export type SortOption = 
  | "last_used"      // Sort by last_used_at desc
  | "alphabetical"   // Sort by title asc
  | "recently_added"; // Sort by updated_at desc

/**
 * Entry type from backend
 */
export type EntryType = "login" | "secure_note" | "card" | "identity";

/**
 * Entry list item structure (from backend)
 * TODO: This should be imported from a shared types file once available
 */
export interface EntryListItem {
  id: string;
  entry_type: EntryType;
  title: string;
  username?: string;
  url_patterns: string[];
  app_patterns: string[];
  tags: string[];
  favorite: boolean;
  updated_at: string;
  last_used_at?: string;
}
