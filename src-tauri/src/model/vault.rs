use std::path::Path;

use rusqlite::{params, Connection, OptionalExtension, Row};

use crate::services::vault::crypto::KdfParams;
use crate::services::vault::error::{VaultError, VaultResult};
use crate::services::vault::types::{CanvasPosition, LayoutEntry};

pub const SLOT_PASSWORD: &str = "password";
pub const SLOT_RECOVERY: &str = "recovery";
pub const SLOT_TOUCH_ID: &str = "touch_id";

const KDF_NAME: &str = "argon2id";

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS vault_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS vault_keyslot (
  kind TEXT PRIMARY KEY,
  kdf TEXT NOT NULL,
  kdf_params TEXT NOT NULL,
  salt BLOB NOT NULL,
  nonce BLOB NOT NULL,
  wrapped_key BLOB NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS vault_item (
  id TEXT PRIMARY KEY,
  nonce BLOB NOT NULL,
  ciphertext BLOB NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE TABLE IF NOT EXISTS vault_layout (
  item_id TEXT PRIMARY KEY,
  cell_col INTEGER NOT NULL,
  cell_row INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS vault_canvas_position (
  item_id TEXT PRIMARY KEY,
  x REAL NOT NULL,
  y REAL NOT NULL,
  z INTEGER NOT NULL
);
";

pub struct KeySlot {
    pub kind: String,
    pub kdf_params: KdfParams,
    pub salt: Vec<u8>,
    pub nonce: Vec<u8>,
    pub wrapped_key: Vec<u8>,
}

pub struct ItemRow {
    pub id: String,
    pub nonce: Vec<u8>,
    pub ciphertext: Vec<u8>,
    pub created_at: u64,
    pub updated_at: u64,
    pub deleted_at: Option<u64>,
}

pub fn open(path: &Path) -> VaultResult<Connection> {
    let conn = Connection::open(path)?;
    let _ = conn.busy_timeout(std::time::Duration::from_secs(5));
    conn.execute_batch(SCHEMA)?;
    restrict_permissions(path);
    Ok(conn)
}

#[cfg(unix)]
pub fn restrict_permissions(path: &Path) {
    use std::os::unix::fs::PermissionsExt;
    let mode = if path.is_dir() { 0o700 } else { 0o600 };
    let _ = std::fs::set_permissions(path, std::fs::Permissions::from_mode(mode));
}

#[cfg(not(unix))]
pub fn restrict_permissions(_path: &Path) {}

pub fn meta_get(conn: &Connection, key: &str) -> VaultResult<Option<String>> {
    Ok(conn.query_row("SELECT value FROM vault_meta WHERE key = ?1", params![key], |row| row.get(0)).optional()?)
}

pub fn meta_delete(conn: &Connection, key: &str) -> VaultResult<()> {
    conn.execute("DELETE FROM vault_meta WHERE key = ?1", params![key])?;
    Ok(())
}

pub fn keyslot_delete(conn: &Connection, kind: &str) -> VaultResult<()> {
    conn.execute("DELETE FROM vault_keyslot WHERE kind = ?1", params![kind])?;
    Ok(())
}

pub fn meta_set(conn: &Connection, key: &str, value: &str) -> VaultResult<()> {
    conn.execute(
        "INSERT INTO vault_meta (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

pub fn keyslot_get(conn: &Connection, kind: &str) -> VaultResult<Option<KeySlot>> {
    let row = conn
        .query_row(
            "SELECT kind, kdf, kdf_params, salt, nonce, wrapped_key FROM vault_keyslot WHERE kind = ?1",
            params![kind],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, Vec<u8>>(3)?,
                    row.get::<_, Vec<u8>>(4)?,
                    row.get::<_, Vec<u8>>(5)?,
                ))
            },
        )
        .optional()?;
    let Some((kind, kdf, kdf_params, salt, nonce, wrapped_key)) = row else {
        return Ok(None);
    };
    if kdf != KDF_NAME {
        return Err(VaultError::Corrupted);
    }
    let kdf_params = serde_json::from_str(&kdf_params).map_err(|_| VaultError::Corrupted)?;
    Ok(Some(KeySlot { kind, kdf_params, salt, nonce, wrapped_key }))
}

pub fn has_data(conn: &Connection) -> VaultResult<bool> {
    let rows: i64 = conn.query_row("SELECT (SELECT COUNT(*) FROM vault_keyslot) + (SELECT COUNT(*) FROM vault_item)", [], |row| row.get(0))?;
    Ok(rows > 0)
}

pub fn keyslot_put(conn: &Connection, slot: &KeySlot, now: u64) -> VaultResult<()> {
    let kdf_params = serde_json::to_string(&slot.kdf_params).map_err(VaultError::internal)?;
    conn.execute(
        "INSERT INTO vault_keyslot (kind, kdf, kdf_params, salt, nonce, wrapped_key, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
         ON CONFLICT(kind) DO UPDATE SET kdf = excluded.kdf, kdf_params = excluded.kdf_params, salt = excluded.salt,
           nonce = excluded.nonce, wrapped_key = excluded.wrapped_key, updated_at = excluded.updated_at",
        params![slot.kind, KDF_NAME, kdf_params, slot.salt, slot.nonce, slot.wrapped_key, now],
    )?;
    Ok(())
}

const ITEM_COLUMNS: &str = "id, nonce, ciphertext, created_at, updated_at, deleted_at";

fn item_from_row(row: &Row) -> rusqlite::Result<ItemRow> {
    Ok(ItemRow {
        id: row.get(0)?,
        nonce: row.get(1)?,
        ciphertext: row.get(2)?,
        created_at: row.get(3)?,
        updated_at: row.get(4)?,
        deleted_at: row.get(5)?,
    })
}

pub fn items_all(conn: &Connection) -> VaultResult<Vec<ItemRow>> {
    let mut stmt = conn.prepare(&format!("SELECT {ITEM_COLUMNS} FROM vault_item"))?;
    let rows = stmt.query_map([], item_from_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

pub fn item_get(conn: &Connection, id: &str) -> VaultResult<ItemRow> {
    conn.query_row(&format!("SELECT {ITEM_COLUMNS} FROM vault_item WHERE id = ?1"), params![id], item_from_row)
        .optional()?
        .ok_or(VaultError::NotFound)
}

pub fn item_put(conn: &Connection, item: &ItemRow) -> VaultResult<()> {
    conn.execute(
        "INSERT INTO vault_item (id, nonce, ciphertext, created_at, updated_at, deleted_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(id) DO UPDATE SET nonce = excluded.nonce, ciphertext = excluded.ciphertext,
           updated_at = excluded.updated_at, deleted_at = excluded.deleted_at",
        params![item.id, item.nonce, item.ciphertext, item.created_at, item.updated_at, item.deleted_at],
    )?;
    Ok(())
}

pub fn item_set_deleted(conn: &Connection, id: &str, deleted_at: Option<u64>) -> VaultResult<()> {
    let changed = conn.execute("UPDATE vault_item SET deleted_at = ?2 WHERE id = ?1", params![id, deleted_at])?;
    if changed == 0 { Err(VaultError::NotFound) } else { Ok(()) }
}

pub fn item_delete_trashed(conn: &Connection, id: &str) -> VaultResult<()> {
    let changed = conn.execute("DELETE FROM vault_item WHERE id = ?1 AND deleted_at IS NOT NULL", params![id])?;
    if changed == 0 { Err(VaultError::NotFound) } else { Ok(()) }
}

pub fn items_set_deleted(conn: &Connection, ids: &[String], deleted_at: Option<u64>) -> VaultResult<usize> {
    if ids.is_empty() {
        return Ok(0);
    }
    let tx = conn.unchecked_transaction()?;
    let mut changed = 0usize;
    {
        let sql = if deleted_at.is_some() {
            "UPDATE vault_item SET deleted_at = ?2 WHERE id = ?1 AND deleted_at IS NULL"
        } else {
            "UPDATE vault_item SET deleted_at = ?2 WHERE id = ?1 AND deleted_at IS NOT NULL"
        };
        let mut stmt = tx.prepare(sql)?;
        for id in ids {
            changed += stmt.execute(params![id, deleted_at])?;
        }
    }
    tx.commit()?;
    Ok(changed)
}

pub fn items_delete_trashed(conn: &Connection, ids: &[String]) -> VaultResult<usize> {
    if ids.is_empty() {
        return Ok(0);
    }
    let tx = conn.unchecked_transaction()?;
    let mut changed = 0usize;
    {
        let mut del_item = tx.prepare("DELETE FROM vault_item WHERE id = ?1 AND deleted_at IS NOT NULL")?;
        let mut del_layout = tx.prepare("DELETE FROM vault_layout WHERE item_id = ?1")?;
        let mut del_pos = tx.prepare("DELETE FROM vault_canvas_position WHERE item_id = ?1")?;
        for id in ids {
            let n = del_item.execute(params![id])?;
            if n > 0 {
                del_layout.execute(params![id])?;
                del_pos.execute(params![id])?;
                changed += n;
            }
        }
    }
    tx.commit()?;
    Ok(changed)
}

pub fn trash_empty(conn: &Connection) -> VaultResult<usize> {
    Ok(conn.execute("DELETE FROM vault_item WHERE deleted_at IS NOT NULL", [])?)
}

pub fn items_count_with_prefix(conn: &Connection, prefix: &str) -> VaultResult<usize> {
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM vault_item WHERE substr(id, 1, length(?1)) = ?1", params![prefix], |row| row.get(0))?;
    Ok(count as usize)
}

pub fn items_delete_with_prefix(conn: &Connection, prefix: &str) -> VaultResult<usize> {
    conn.execute("DELETE FROM vault_layout WHERE substr(item_id, 1, length(?1)) = ?1", params![prefix])?;
    conn.execute("DELETE FROM vault_canvas_position WHERE substr(item_id, 1, length(?1)) = ?1", params![prefix])?;
    Ok(conn.execute("DELETE FROM vault_item WHERE substr(id, 1, length(?1)) = ?1", params![prefix])?)
}

pub fn layout_all(conn: &Connection) -> VaultResult<Vec<LayoutEntry>> {
    let mut stmt = conn.prepare(
        "SELECT item_id, cell_col, cell_row, NULL, NULL, NULL FROM vault_layout
         UNION ALL SELECT item_id, 0, 0, x, y, z FROM vault_canvas_position",
    )?;
    let entries = stmt
        .query_map([], |row| {
            let position = match row.get::<_, Option<f64>>(3)? {
                Some(x) => Some(CanvasPosition { x, y: row.get(4)?, z: row.get(5)? }),
                None => None,
            };
            Ok(LayoutEntry { id: row.get(0)?, col: row.get(1)?, row: row.get(2)?, position })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(entries)
}

pub fn layout_apply(conn: &Connection, entries: &[LayoutEntry], removed: &[String]) -> VaultResult<()> {
    let tx = conn.unchecked_transaction()?;
    {
        let mut delete = tx.prepare("DELETE FROM vault_layout WHERE item_id = ?1")?;
        let mut delete_position = tx.prepare("DELETE FROM vault_canvas_position WHERE item_id = ?1")?;
        for id in removed {
            delete.execute(params![id])?;
            delete_position.execute(params![id])?;
        }
        let mut upsert = tx.prepare(
            "INSERT INTO vault_layout (item_id, cell_col, cell_row) VALUES (?1, ?2, ?3)
             ON CONFLICT(item_id) DO UPDATE SET cell_col = excluded.cell_col, cell_row = excluded.cell_row",
        )?;
        let mut upsert_position = tx.prepare(
            "INSERT INTO vault_canvas_position (item_id, x, y, z) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(item_id) DO UPDATE SET x = excluded.x, y = excluded.y, z = excluded.z",
        )?;
        for entry in entries {
            if let Some(position) = &entry.position {
                delete.execute(params![entry.id])?;
                upsert_position.execute(params![entry.id, position.x, position.y, position.z])?;
            } else {
                delete_position.execute(params![entry.id])?;
                upsert.execute(params![entry.id, entry.col, entry.row])?;
            }
        }
    }
    tx.commit()?;
    Ok(())
}

pub fn snapshot_into(conn: &Connection, dest: &Path) -> VaultResult<()> {
    let dest = dest.to_str().ok_or_else(|| VaultError::internal("backup path is not valid UTF-8"))?;
    conn.execute("VACUUM INTO ?1", params![dest])?;
    Ok(())
}
