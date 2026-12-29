use rusqlite::params;
use serde_derive::{Deserialize, Serialize};
use crate::services::app_db;
use crate::utils;
use crate::utils::{db, db_tools};

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct ConfigItem {
    pub(crate) key: String,
    pub(crate) value: Option<String>,
    pub(crate) update_time: u64,
    pub(crate) create_time: u64,
}

fn ensure_config_table(conn: &rusqlite::Connection) {
    if !db::table_exists(conn, "config").unwrap_or(false) {
        let sql = db_tools::orm::generate_create_table_sql("config", vec![
            ("id", db_tools::orm::FieldType::IntegerPrimary),
            ("key", db_tools::orm::FieldType::TextNotNull),
            ("value", db_tools::orm::FieldType::Text),
            ("update_time", db_tools::orm::FieldType::Int),
            ("create_time", db_tools::orm::FieldType::Int),
        ]);
        let _ = conn.execute(&sql, ());
    }
}

pub fn create_table(table_name: &str) {
    let Ok(conn) = app_db::open_app_db() else {
        return;
    };
    if table_name == "config" {
        ensure_config_table(&conn);
    }
}

pub fn exist_config_item_by_key(key: &str) -> bool {
    let Ok(conn) = app_db::open_app_db() else {
        return false;
    };
    ensure_config_table(&conn);
    conn.prepare("SELECT 1 FROM config WHERE key = ?1 LIMIT 1")
        .and_then(|mut stmt| stmt.exists([key]))
        .unwrap_or(false)
}

pub fn get_config_item_by_key(key: &str) -> Option<String> {
    let Ok(conn) = app_db::open_app_db() else {
        return None;
    };
    ensure_config_table(&conn);
    let mut stmt = conn
        .prepare("SELECT value FROM config WHERE key = ?1 LIMIT 1")
        .ok()?;
    let list_iter = stmt
        .query_map([key], |row| Ok(row.get::<_, String>(0)?))
        .ok()?;
    let result = list_iter.into_iter().next().and_then(|result| result.ok());
    result
}

pub fn update_config(key: &str, value: &str) {
    let Ok(conn) = app_db::open_app_db() else {
        return;
    };
    ensure_config_table(&conn);
    let time = utils::date::create_timestamp();
    let _ = conn.execute(
        "UPDATE config SET value = ?2, update_time = ?3 WHERE key = ?1",
        params![key, value, time],
    );
}

pub fn add_config(key: &str, value: &str) {
    let Ok(conn) = app_db::open_app_db() else {
        return;
    };
    ensure_config_table(&conn);
    let time = utils::date::create_timestamp();
    let _ = conn.execute(
        "INSERT INTO config (key, value, create_time, update_time) VALUES (?1, ?2, ?3, ?4)",
        params![key, value, time, time],
    );
}

/// Persists a config entry and propagates database lock / SQLite errors instead of silently
/// dropping the write when `database.sqlite3` is locked.
pub fn upsert_config_checked(key: &str, value: &str) -> Result<(), String> {
    let conn = app_db::open_app_db()?;
    ensure_config_table(&conn);
    let time = utils::date::create_timestamp();
    let exists = conn
        .prepare("SELECT 1 FROM config WHERE key = ?1 LIMIT 1")
        .and_then(|mut stmt| stmt.exists([key]))
        .map_err(|e| format!("Failed to query config key {key}: {e}"))?;
    if exists {
        conn.execute(
            "UPDATE config SET value = ?2, update_time = ?3 WHERE key = ?1",
            params![key, value, time],
        )
        .map_err(|e| format!("Failed to update config key {key}: {e}"))?;
    } else {
        conn.execute(
            "INSERT INTO config (key, value, create_time, update_time) VALUES (?1, ?2, ?3, ?4)",
            params![key, value, time, time],
        )
        .map_err(|e| format!("Failed to insert config key {key}: {e}"))?;
    }
    Ok(())
}

pub fn get_config_map() -> std::collections::HashMap<String, String> {
    let mut map = std::collections::HashMap::new();
    let Ok(conn) = app_db::open_app_db() else {
        return map;
    };
    ensure_config_table(&conn);
    if let Ok(mut stmt) = conn.prepare("SELECT key, value FROM config") {
        if let Ok(rows) = stmt.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?))
        }) {
            for row in rows.flatten() {
                if let (k, Some(v)) = row {
                    map.insert(k, v);
                }
            }
        }
    }
    map
}

pub fn get_config_list() -> Vec<ConfigItem> {
    let Ok(conn) = app_db::open_app_db() else {
        return vec![];
    };
    ensure_config_table(&conn);
    let Ok(mut stmt) = conn.prepare("SELECT key, value, update_time, create_time FROM config ORDER BY id ASC") else {
        return vec![];
    };
    let Ok(list_iter) = stmt.query_map([], |row| {
        Ok(ConfigItem {
            key: row.get("key")?,
            value: row.get("value")?,
            update_time: row.get("update_time")?,
            create_time: row.get("create_time")?,
        })
    }) else {
        return vec![];
    };
    list_iter.flatten().collect()
}
