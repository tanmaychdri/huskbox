// vault/mod.rs — vault module root
pub mod model;
pub mod store;
pub mod migrations;

pub use model::{Entry, EntryType, EntryDraft, PasswordHistory, VaultMeta};
pub use store::VaultStore;
