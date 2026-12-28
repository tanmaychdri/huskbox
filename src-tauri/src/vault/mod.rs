// vault/mod.rs — vault module root
pub mod model;
pub mod store;
pub mod migrations;
pub mod import;
pub mod export;
pub mod health;

pub use model::{
    Entry, EntryType, EntryDraft, ExclusionRule, PasswordHistory, PasswordHistoryItem,
    TrashEntryItem, VaultMeta,
};
pub use store::VaultStore;
pub use import::{
    CsvImportPreview, CsvPreviewRow, ImportOptions, ImportSummary, import_csv_into_store,
    preview_csv,
};
pub use export::{ExportOptions, ExportSummary, build_csv_from_store, export_csv_to_dir};
pub use health::{HealthAuditReport, HealthIssueItem, ReusedPasswordGroup, run_health_audit};
