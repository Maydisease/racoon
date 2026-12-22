use super::super::utils::{db, db_tools};
use crate::services::app_db;
use rusqlite::{params, types::Null, ToSql};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct NoteItem {
    pub(crate) id: Option<u64>,
    pub(crate) title: Option<String>,
    pub(crate) content: Option<String>,
    pub(crate) content_hash: Option<String>,
    pub(crate) desc: Option<String>,
    pub(crate) hash: Option<String>,
    pub(crate) thumb_url: Option<String>,
    pub(crate) thumb_hash: Option<String>,
    pub(crate) is_delete: Option<u64>,
    pub(crate) create_date: Option<u64>,
    pub(crate) update_date: Option<u64>,
    pub(crate) last_visit_date: Option<u64>,
}

fn ensure_note_table(conn: &rusqlite::Connection) {
    if !db::table_exists(conn, "note").unwrap_or(false) {
        let sql = db_tools::orm::generate_create_table_sql("note", vec![
            ("id", db_tools::orm::FieldType::IntegerPrimary),
            ("title", db_tools::orm::FieldType::Text),
            ("content", db_tools::orm::FieldType::Text),
            ("content_hash", db_tools::orm::FieldType::Text),
            ("desc", db_tools::orm::FieldType::Text),
            ("hash", db_tools::orm::FieldType::Text),
            ("thumb_url", db_tools::orm::FieldType::Text),
            ("thumb_hash", db_tools::orm::FieldType::Text),
            ("is_delete", db_tools::orm::FieldType::Int),
            ("create_date", db_tools::orm::FieldType::Int),
            ("update_date", db_tools::orm::FieldType::Int),
            ("last_visit_date", db_tools::orm::FieldType::Int),
        ]);
        let _ = conn.execute(&sql, ());
    }
}

pub fn create_table(table_name: &str) {
    let Ok(conn) = app_db::open_app_db() else {
        return;
    };
    if table_name == "note" {
        ensure_note_table(&conn);
    }
}

fn create_sql_col_val<T: Serialize>(note_item: &T) -> (Vec<String>, Vec<Box<dyn ToSql>>) {
    let mut columns = Vec::new();
    let mut values: Vec<Box<dyn ToSql>> = Vec::new();

    let note_value = serde_json::to_value(note_item).unwrap();
    if let Some(obj) = note_value.as_object() {
        for (key, value) in obj {
            columns.push(key.clone());
            match value {
                serde_json::Value::String(s) => values.push(Box::new(s.clone())),
                serde_json::Value::Number(n) => {
                    if let Some(i) = n.as_i64() {
                        values.push(Box::new(i));
                    } else if let Some(f) = n.as_f64() {
                        values.push(Box::new(f));
                    } else {
                        values.push(Box::new(n.to_string()));
                    }
                }
                serde_json::Value::Bool(b) => values.push(Box::new(*b)),
                serde_json::Value::Null => values.push(Box::new(Null)),
                _ => values.push(Box::new(Null)),
            }
        }
    }

    (columns, values)
}

pub fn add(note_item: NoteItem) {
    let Ok(conn) = app_db::open_app_db() else {
        return;
    };
    ensure_note_table(&conn);
    let (columns, values) = create_sql_col_val::<NoteItem>(&note_item);
    let placeholders = columns.iter().map(|_| "?").collect::<Vec<_>>().join(", ");
    let sql = format!(
        "INSERT INTO note ({}) VALUES ({});",
        columns.join(", "),
        placeholders
    );
    let values_refs: Vec<&dyn ToSql> = values.iter().map(|v| v.as_ref() as &dyn ToSql).collect();
    let _ = conn.execute(&sql, &values_refs[..]);
}

pub fn update(note_item: NoteItem) -> u64 {
    let Ok(conn) = app_db::open_app_db() else {
        return 0;
    };
    ensure_note_table(&conn);
    let _ = conn.execute(
        "UPDATE note SET content = ?1, content_hash = ?2, desc = ?3, thumb_hash = ?4 WHERE hash = ?5",
        params![
            note_item.content.as_deref(),
            note_item.content_hash.as_deref(),
            note_item.desc.as_deref(),
            note_item.thumb_hash.as_deref(),
            note_item.hash.as_deref(),
        ],
    );
    conn.last_insert_rowid() as u64
}

pub fn delete(hash: &str) -> u64 {
    let Ok(conn) = app_db::open_app_db() else {
        return 0;
    };
    ensure_note_table(&conn);
    let _ = conn.execute("DELETE FROM note WHERE hash = ?1", params![hash]);
    conn.last_insert_rowid() as u64
}

pub fn has_by_id(hash: &str) -> bool {
    let Ok(conn) = app_db::open_app_db() else {
        return false;
    };
    ensure_note_table(&conn);
    conn.prepare("SELECT 1 FROM note WHERE hash = ?1 LIMIT 1")
        .and_then(|mut stmt| stmt.exists([hash]))
        .unwrap_or(false)
}

pub fn clear_data() {
    let Ok(conn) = app_db::open_app_db() else {
        return;
    };
    ensure_note_table(&conn);
    let _ = conn.execute("DELETE FROM note", params![]);
}

pub fn replace_all_batch(notes: Vec<NoteItem>) -> Result<(), String> {
    let mut conn = app_db::open_app_db()?;
    ensure_note_table(&conn);

    let _ = conn.execute_batch("PRAGMA synchronous = NORMAL;");
    let tx = conn.transaction().map_err(|e| crate::tr_fmt!("开启事务失败: {}", "開啟交易失敗: {}", "Failed to begin transaction: {}", e))?;
    tx.execute("DELETE FROM note", []).map_err(|e| crate::tr_fmt!("清空 note 表失败: {}", "清空 note 表失敗: {}", "Failed to clear note table: {}", e))?;
    {
        let mut stmt = tx
            .prepare(
                "INSERT INTO note (title, content, content_hash, desc, hash, thumb_url, thumb_hash, is_delete, create_date, update_date, last_visit_date) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            )
            .map_err(|e| crate::tr_fmt!("预编译 SQL 失败: {}", "預編譯 SQL 失敗: {}", "Failed to prepare SQL: {}", e))?;

        for note in notes {
            stmt.execute(params![
                note.title.as_deref(),
                note.content.as_deref(),
                note.content_hash.as_deref(),
                note.desc.as_deref(),
                note.hash.as_deref(),
                note.thumb_url.as_deref(),
                note.thumb_hash.as_deref(),
                note.is_delete.map(|v| v as i64),
                note.create_date.map(|v| v as i64),
                note.update_date.map(|v| v as i64),
                note.last_visit_date.map(|v| v as i64),
            ])
            .map_err(|e| crate::tr_fmt!("批量写入 note 失败: {}", "批次寫入 note 失敗: {}", "Failed to batch-write notes: {}", e))?;
        }
    }
    tx.commit().map_err(|e| crate::tr_fmt!("提交事务失败: {}", "提交交易失敗: {}", "Failed to commit transaction: {}", e))?;
    Ok(())
}

pub fn get_content_list() -> Vec<String> {
    let Ok(conn) = app_db::open_app_db() else {
        return vec![];
    };
    ensure_note_table(&conn);
    let Ok(mut stmt) = conn.prepare("SELECT content FROM note ORDER BY id ASC") else {
        return vec![];
    };
    let Ok(list_iter) = stmt.query_map([], |row| row.get::<_, Option<String>>("content")) else {
        return vec![];
    };
    list_iter.flatten().flatten().collect()
}

pub fn get_note_list() -> Vec<NoteItem> {
    let Ok(conn) = app_db::open_app_db() else {
        return vec![];
    };
    ensure_note_table(&conn);
    let Ok(mut stmt) = conn.prepare("SELECT content, id, title FROM note ORDER BY id ASC") else {
        return vec![];
    };
    let Ok(list_iter) = stmt.query_map([], |row| {
        Ok(NoteItem {
            id: row.get("id")?,
            title: row.get("title")?,
            thumb_url: None,
            thumb_hash: None,
            content_hash: None,
            update_date: None,
            content: row.get("content")?,
            create_date: None,
            is_delete: None,
            last_visit_date: None,
            desc: None,
            hash: None,
        })
    }) else {
        return vec![];
    };
    list_iter.flatten().collect()
}
