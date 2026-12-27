// vault/mod.rs — vault module root
pub mod model;
pub mod store;
pub mod migrations;
pub mod import;

pub use model::{Entry, EntryType, EntryDraft, PasswordHistory, VaultMeta};
pub use store::VaultStore;
pub use import::{
    CsvImportPreview, CsvPreviewRow, ImportOptions, ImportSummary, import_csv_into_store,
    preview_csv,
};
