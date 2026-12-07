use rusqlite::{params, Connection, Result};

pub fn table_exists(conn: &Connection, table_name: &str) -> Result<bool> {
    let mut stmt = conn.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?1")?;
    let mut rows = stmt.query(params![table_name])?;

    Ok(rows.next()?.is_some())
}