use std::collections::{BTreeSet, HashMap};

use super::super::utils::{db, db_tools};
use rusqlite::params;

use serde::{Deserialize, Serialize};
use crate::services::app_db;
use crate::utils;

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct NoteTagsItem {
    pub(crate) id: Option<u64>,
    pub(crate) hash: Option<String>,
    pub(crate) note_hash: Option<String>,
    pub(crate) tag: Option<String>,
    pub(crate) create_time: Option<u64>,
}

fn ensure_note_tags_table(conn: &rusqlite::Connection) {
    if !db::table_exists(conn, "note_tags").unwrap_or(false) {
        let sql = db_tools::orm::generate_create_table_sql("note_tags", vec![
            ("id", db_tools::orm::FieldType::IntegerPrimary),
            ("hash", db_tools::orm::FieldType::TextNotNull),
            ("note_hash", db_tools::orm::FieldType::TextNotNull),
            ("tag", db_tools::orm::FieldType::TextNotNull),
            ("create_time", db_tools::orm::FieldType::Int),
        ]);
        let _ = conn.execute(&sql, ());
    }
}

pub fn create_table(table_name: &str) {
    let Ok(conn) = app_db::open_app_db() else {
        return;
    };
    if table_name == "note_tags" {
        ensure_note_tags_table(&conn);
    }
}

pub fn add(note_hash: &str, tag: &str) -> u64 {
    let Ok(mut conn) = app_db::open_app_db() else {
        return 0;
    };
    ensure_note_tags_table(&conn);
    let Ok(tx) = conn.transaction() else {
        return 0;
    };
    let time = utils::date::create_timestamp();
    let hash_id = utils::random::get_random_id(None);

    let _ = tx.execute(
        "INSERT INTO note_tags (hash, note_hash, tag, create_time) VALUES (?1, ?2, ?3, ?4)",
        params![hash_id, note_hash, tag, time as i64],
    );
    let insert_id = tx.last_insert_rowid() as u64;
    let _ = tx.commit();
    insert_id
}

pub fn batch_add(note_hash: &str, tags: Vec<String>) {
    let Ok(mut conn) = app_db::open_app_db() else {
        return;
    };
    ensure_note_tags_table(&conn);
    let time = utils::date::create_timestamp() as i64;
    let Ok(tx) = conn.transaction() else {
        return;
    };
    {
        if let Ok(mut stmt) = tx.prepare(
            "INSERT INTO note_tags (hash, note_hash, tag, create_time) VALUES (?1, ?2, ?3, ?4)",
        ) {
            for tag in tags {
                let hash_id = utils::random::get_random_id(None);
                let _ = stmt.execute(params![hash_id, note_hash, tag, time]);
            }
        }
    }
    let _ = tx.commit();
}

pub fn get_list() -> Vec<NoteTagsItem> {
    let Ok(conn) = app_db::open_app_db() else {
        return vec![];
    };
    ensure_note_tags_table(&conn);
    let Ok(mut stmt) = conn.prepare("SELECT id, hash, note_hash, tag, create_time FROM note_tags ORDER BY id ASC") else {
        return vec![];
    };
    let Ok(list_iter) = stmt.query_map([], |row| {
        Ok(NoteTagsItem {
            id: row.get("id")?,
            hash: row.get("hash")?,
            note_hash: row.get("note_hash")?,
            tag: row.get("tag")?,
            create_time: row.get("create_time")?,
        })
    }) else {
        return vec![];
    };
    list_iter.flatten().collect()
}

pub fn get_list_by_note_hash(note_hash: &str) -> Vec<NoteTagsItem> {
    let Ok(conn) = app_db::open_app_db() else {
        return vec![];
    };
    ensure_note_tags_table(&conn);
    let Ok(mut stmt) = conn.prepare("SELECT id, hash, note_hash, tag, create_time FROM note_tags WHERE note_hash = ?1 ORDER BY id ASC") else {
        return vec![];
    };
    let Ok(list_iter) = stmt.query_map([note_hash], |row| {
        Ok(NoteTagsItem {
            id: row.get("id")?,
            hash: row.get("hash")?,
            note_hash: row.get("note_hash")?,
            tag: row.get("tag")?,
            create_time: row.get("create_time")?,
        })
    }) else {
        return vec![];
    };
    list_iter.flatten().collect()
}

pub fn delete_by_note_hash(note_hash: &str) -> u64 {
    let Ok(conn) = app_db::open_app_db() else {
        return 0;
    };
    ensure_note_tags_table(&conn);
    let _ = conn.execute(
        "DELETE FROM note_tags WHERE note_hash = ?1",
        params![note_hash],
    );
    conn.last_insert_rowid() as u64
}

/// Normalizes a tag list by trimming whitespace, dropping empty strings,
/// deduplicating, and sorting deterministically for stable cross-device sync fingerprints.
pub fn normalize_tags(tags: &[String]) -> Vec<String> {
    let set: BTreeSet<String> = tags
        .iter()
        .map(|t| t.trim())
        .filter(|t| !t.is_empty())
        .map(str::to_string)
        .collect();
    set.into_iter().collect()
}

fn list_all_note_tags_grouped_in(
    conn: &rusqlite::Connection,
) -> Result<HashMap<String, (Vec<String>, i64)>, String> {
    ensure_note_tags_table(conn);
    let mut stmt = conn
        .prepare("SELECT note_hash, tag, create_time FROM note_tags ORDER BY id ASC")
        .map_err(|e| crate::tr_fmt!("查询 note_tags 失败: {}", "查詢 note_tags 失敗: {}", "Failed to query note tags: {}", e))?;
    let rows = stmt
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, Option<i64>>(2)?,
            ))
        })
        .map_err(|e| crate::tr_fmt!("读取 note_tags 失败: {}", "讀取 note_tags 失敗: {}", "Failed to read note tags: {}", e))?;

    let mut grouped: HashMap<String, (BTreeSet<String>, i64)> = HashMap::new();
    for row in rows.flatten() {
        let note_hash = row.0.trim().to_string();
        let tag = row.1.trim().to_string();
        let create_time = row.2.unwrap_or(0);
        if note_hash.is_empty() || tag.is_empty() {
            continue;
        }
        let entry = grouped.entry(note_hash).or_insert_with(|| (BTreeSet::new(), 0));
        entry.0.insert(tag);
        if create_time > entry.1 {
            entry.1 = create_time;
        }
    }

    let mut out = HashMap::with_capacity(grouped.len());
    for (note_hash, (tag_set, updated_at)) in grouped {
        if !tag_set.is_empty() {
            out.insert(note_hash, (tag_set.into_iter().collect(), updated_at));
        }
    }
    Ok(out)
}

pub fn list_all_note_tags_grouped() -> Result<HashMap<String, (Vec<String>, i64)>, String> {
    let conn = app_db::open_app_db()?;
    list_all_note_tags_grouped_in(&conn)
}

fn replace_note_tags_synced_in(
    conn: &mut rusqlite::Connection,
    note_hash: &str,
    tags: &[String],
    updated_at: i64,
) -> Result<bool, String> {
    let clean_hash = note_hash.trim();
    if clean_hash.is_empty() {
        return Ok(false);
    }
    ensure_note_tags_table(conn);
    let target = normalize_tags(tags);

    let current: Vec<String> = {
        let mut stmt = conn
            .prepare("SELECT tag FROM note_tags WHERE note_hash = ?1 ORDER BY id ASC")
            .map_err(|e| crate::tr_fmt!("查询 note_tags 失败: {}", "查詢 note_tags 失敗: {}", "Failed to query note tags: {}", e))?;
        let raw: Vec<String> = stmt
            .query_map(params![clean_hash], |row| row.get::<_, String>(0))
            .map_err(|e| crate::tr_fmt!("读取 note_tags 失败: {}", "讀取 note_tags 失敗: {}", "Failed to read note tags: {}", e))?
            .flatten()
            .collect();
        normalize_tags(&raw)
    };

    if current == target {
        return Ok(false);
    }

    let ts = if updated_at > 0 {
        updated_at
    } else {
        utils::date::create_timestamp() as i64
    };

    let tx = conn
        .transaction()
        .map_err(|e| crate::tr_fmt!("开启 note_tags 事务失败: {}", "開啟 note_tags 交易失敗: {}", "Failed to begin note tags transaction: {}", e))?;
    tx.execute(
        "DELETE FROM note_tags WHERE note_hash = ?1",
        params![clean_hash],
    )
    .map_err(|e| crate::tr_fmt!("清理旧 note_tags 失败: {}", "清理舊 note_tags 失敗: {}", "Failed to clear old note tags: {}", e))?;
    if !target.is_empty() {
        let mut insert = tx
            .prepare(
                "INSERT INTO note_tags (hash, note_hash, tag, create_time) VALUES (?1, ?2, ?3, ?4)",
            )
            .map_err(|e| crate::tr_fmt!("准备写入 note_tags 失败: {}", "準備寫入 note_tags 失敗: {}", "Failed to prepare note tags insert: {}", e))?;
        for tag in &target {
            let hash_id = utils::random::get_random_id(None);
            insert
                .execute(params![hash_id, clean_hash, tag, ts])
                .map_err(|e| crate::tr_fmt!("写入 note_tags 失败: {}", "寫入 note_tags 失敗: {}", "Failed to write note tags: {}", e))?;
        }
    }
    tx.commit()
        .map_err(|e| crate::tr_fmt!("提交 note_tags 事务失败: {}", "提交 note_tags 交易失敗: {}", "Failed to commit note tags transaction: {}", e))?;
    Ok(true)
}

pub fn replace_note_tags_synced(
    note_hash: &str,
    tags: &[String],
    updated_at: i64,
) -> Result<bool, String> {
    let mut conn = app_db::open_app_db()?;
    replace_note_tags_synced_in(&mut conn, note_hash, tags, updated_at)
}

fn delete_note_tags_synced_in(
    conn: &rusqlite::Connection,
    note_hash: &str,
) -> Result<bool, String> {
    let clean_hash = note_hash.trim();
    if clean_hash.is_empty() {
        return Ok(false);
    }
    ensure_note_tags_table(conn);
    let deleted = conn
        .execute(
            "DELETE FROM note_tags WHERE note_hash = ?1",
            params![clean_hash],
        )
        .map_err(|e| crate::tr_fmt!("删除 note_tags 失败: {}", "刪除 note_tags 失敗: {}", "Failed to delete note tags: {}", e))?;
    Ok(deleted > 0)
}

pub fn delete_note_tags_synced(note_hash: &str) -> Result<bool, String> {
    let conn = app_db::open_app_db()?;
    delete_note_tags_synced_in(&conn, note_hash)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_tags_trims_dedups_and_sorts_deterministically() {
        let raw = vec![
            " rust ".to_string(),
            "".to_string(),
            "   ".to_string(),
            "alpha".to_string(),
            "rust".to_string(),
            "Beta".to_string(),
            "alpha ".to_string(),
        ];
        assert_eq!(
            normalize_tags(&raw),
            vec!["Beta".to_string(), "alpha".to_string(), "rust".to_string()]
        );
    }

    #[test]
    fn grouped_listing_and_synced_replace_delete_behave_deterministically() {
        let mut conn = rusqlite::Connection::open_in_memory().expect("open in-memory db");
        ensure_note_tags_table(&conn);

        // Insert unsorted, duplicated, whitespace-padded tags across two notes
        conn.execute(
            "INSERT INTO note_tags (hash, note_hash, tag, create_time) VALUES ('h1', 'note-a', ' zebra ', 100)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO note_tags (hash, note_hash, tag, create_time) VALUES ('h2', 'note-a', 'apple', 250)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO note_tags (hash, note_hash, tag, create_time) VALUES ('h3', 'note-a', 'zebra', 150)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO note_tags (hash, note_hash, tag, create_time) VALUES ('h4', 'note-b', '   ', 300)",
            [],
        )
        .unwrap();

        let grouped = list_all_note_tags_grouped_in(&conn).unwrap();
        assert_eq!(grouped.len(), 1);
        assert_eq!(
            grouped.get("note-a"),
            Some(&(vec!["apple".to_string(), "zebra".to_string()], 250))
        );

        // Replacing with the same tag set in different order / whitespace returns false (no-op)
        let changed_same = replace_note_tags_synced_in(
            &mut conn,
            "note-a",
            &["zebra".to_string(), " apple ".to_string(), "apple".to_string()],
            999,
        )
        .unwrap();
        assert!(!changed_same);

        // Replacing with an updated tag set returns true and persists normalized rows
        let changed_diff = replace_note_tags_synced_in(
            &mut conn,
            "note-a",
            &["sync".to_string(), "apple".to_string()],
            500,
        )
        .unwrap();
        assert!(changed_diff);

        let grouped_after = list_all_note_tags_grouped_in(&conn).unwrap();
        assert_eq!(
            grouped_after.get("note-a"),
            Some(&(vec!["apple".to_string(), "sync".to_string()], 500))
        );

        // Replacing with empty tags deletes the note's tags and returns true once
        let changed_clear = replace_note_tags_synced_in(&mut conn, "note-a", &[], 600).unwrap();
        assert!(changed_clear);
        assert!(list_all_note_tags_grouped_in(&conn).unwrap().is_empty());

        let changed_clear_again =
            replace_note_tags_synced_in(&mut conn, "note-a", &[], 700).unwrap();
        assert!(!changed_clear_again);

        // Delete synced returns true only when rows actually existed
        assert!(replace_note_tags_synced_in(
            &mut conn,
            "note-c",
            &["tag1".to_string()],
            800
        )
        .unwrap());
        assert!(delete_note_tags_synced_in(&conn, "note-c").unwrap());
        assert!(!delete_note_tags_synced_in(&conn, "note-c").unwrap());
    }
}
