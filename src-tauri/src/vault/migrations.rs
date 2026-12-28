// vault/migrations.rs — SQLite schema migrations

use rusqlite::Connection;
use crate::error::AppError;

pub const CURRENT_SCHEMA_VERSION: u32 = 2;

/// Apply all pending migrations to bring the DB to the current schema version.
pub fn run_migrations(conn: &Connection) -> Result<(), AppError> {
    let version = get_schema_version(conn)?;
    if version < 1 {
        migrate_v0_to_v1(conn)?;
        set_schema_version(conn, 1)?;
    }
    if version < 2 {
        migrate_v1_to_v2(conn)?;
        set_schema_version(conn, 2)?;
    }
    Ok(())
}

fn get_schema_version(conn: &Connection) -> Result<u32, AppError> {
    // user_version is a built-in SQLite pragma
    let version: u32 = conn
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .unwrap_or(0);
    Ok(version)
}

fn set_schema_version(conn: &Connection, version: u32) -> Result<(), AppError> {
    conn.execute_batch(&format!("PRAGMA user_version = {version};"))
        .map_err(AppError::Database)
}

/// Initial schema (v1).
fn migrate_v0_to_v1(conn: &Connection) -> Result<(), AppError> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS meta (
            key   TEXT PRIMARY KEY NOT NULL,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS entries (
            id               TEXT PRIMARY KEY NOT NULL,  -- UUID v4
            entry_type       TEXT NOT NULL,
            title            TEXT NOT NULL,
            username         TEXT,
            -- password column stores an AEAD-encrypted JSON blob (EncryptedBlob)
            password_enc     TEXT,
            url_patterns     TEXT NOT NULL DEFAULT '[]',  -- JSON array
            app_patterns     TEXT NOT NULL DEFAULT '[]',  -- JSON array
            -- notes column also encrypted
            notes_enc        TEXT,
            tags             TEXT NOT NULL DEFAULT '[]',  -- JSON array
            favorite         INTEGER NOT NULL DEFAULT 0,
            created_at       TEXT NOT NULL,
            updated_at       TEXT NOT NULL,
            last_used_at     TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_entries_title ON entries(title);
        CREATE INDEX IF NOT EXISTS idx_entries_favorite ON entries(favorite);
        CREATE INDEX IF NOT EXISTS idx_entries_type ON entries(entry_type);
        CREATE INDEX IF NOT EXISTS idx_entries_updated ON entries(updated_at);

        CREATE TABLE IF NOT EXISTS password_history (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            entry_id         TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
            password_enc     TEXT NOT NULL,  -- encrypted, same AEAD key
            changed_at       TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_pw_history_entry ON password_history(entry_id);

        CREATE TABLE IF NOT EXISTS exclusions (
            id       INTEGER PRIMARY KEY AUTOINCREMENT,
            pattern  TEXT NOT NULL UNIQUE,
            kind     TEXT NOT NULL  -- 'domain' | 'app'
        );

        CREATE TABLE IF NOT EXISTS settings (
            key   TEXT PRIMARY KEY NOT NULL,
            value TEXT NOT NULL
        );
        "#,
    )
    .map_err(AppError::Database)
}

/// Schema v2: add `deleted_at` column for soft-delete Trash Bin support.
fn migrate_v1_to_v2(conn: &Connection) -> Result<(), AppError> {
    // Ignore duplicate-column errors if a DB already had the column added.
    let has_col: bool = conn
        .prepare("PRAGMA table_info(entries)")
        .map_err(AppError::Database)?
        .query_map([], |row| row.get::<_, String>(1))
        .map_err(AppError::Database)?
        .filter_map(Result::ok)
        .any(|name| name == "deleted_at");

    if !has_col {
        conn.execute_batch("ALTER TABLE entries ADD COLUMN deleted_at TEXT;")
            .map_err(AppError::Database)?;
    }

    conn.execute_batch("CREATE INDEX IF NOT EXISTS idx_entries_deleted ON entries(deleted_at);")
        .map_err(AppError::Database)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_migrations_v0_to_v2_preserve_entries() {
        let conn = Connection::open_in_memory().unwrap();
        // Create v1 schema and seed an entry, then run migrations to v2.
        migrate_v0_to_v1(&conn).unwrap();
        set_schema_version(&conn, 1).unwrap();
        conn.execute(
            "INSERT INTO entries
                (id, entry_type, title, username, password_enc, url_patterns, app_patterns,
                 notes_enc, tags, favorite, created_at, updated_at)
             VALUES ('e1', 'login', 'GitHub', 'alice', 'enc-pw', '[\"https://github.com\"]', '[]',
                     'enc-note', '[\"dev\"]', 1, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')",
            [],
        )
        .unwrap();

        run_migrations(&conn).unwrap();
        assert_eq!(get_schema_version(&conn).unwrap(), CURRENT_SCHEMA_VERSION);

        let (title, deleted_at): (String, Option<String>) = conn
            .query_row(
                "SELECT title, deleted_at FROM entries WHERE id = 'e1'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(title, "GitHub");
        assert!(deleted_at.is_none());

        // Re-running migrations is idempotent.
        run_migrations(&conn).unwrap();
    }
}
