use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use lazy_static::lazy_static;
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::RwLock;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use crate::services::app_db;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct NoteStoreStatus {
    pub migrated: bool,
    pub note_count: i64,
    pub file_count: i64,
    pub image_config_count: i64,
    pub visit_count: i64,
    pub asset_protocol_enabled: bool,
}

#[derive(Serialize, Deserialize, Debug, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct TrashDedupResult {
    pub removed_count: usize,
    pub removed_ids: Vec<i64>,
    pub removed_hashes: Vec<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct NoteDto {
    #[serde(default)]
    pub id: Option<i64>,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub content_length: Option<usize>,
    #[serde(default)]
    pub content_hash: Option<String>,
    #[serde(default)]
    pub desc: Option<String>,
    #[serde(default)]
    pub hash: Option<String>,
    #[serde(default)]
    pub thumb_url: Option<String>,
    #[serde(default)]
    pub thumb_hash: Option<String>,
    #[serde(default)]
    pub unread: Option<i64>,
    #[serde(default)]
    pub is_delete: Option<bool>,
    #[serde(default)]
    pub create_date: Option<i64>,
    #[serde(default)]
    pub update_date: Option<i64>,
    #[serde(default)]
    pub last_visit_date: Option<i64>,
    #[serde(default)]
    pub yjs_state_b64: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct NotePatchDto {
    pub title: Option<String>,
    pub content: Option<String>,
    pub content_hash: Option<String>,
    pub desc: Option<String>,
    pub hash: Option<String>,
    pub thumb_url: Option<String>,
    pub thumb_hash: Option<String>,
    pub unread: Option<i64>,
    pub is_delete: Option<bool>,
    pub create_date: Option<i64>,
    pub update_date: Option<i64>,
    pub last_visit_date: Option<i64>,
    pub yjs_state_b64: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct NoteFileDto {
    #[serde(default)]
    pub id: Option<i64>,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub mime: String,
    #[serde(default)]
    pub size: i64,
    #[serde(default)]
    pub last_modified: i64,
    #[serde(default)]
    pub hash: String,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub base64: Option<String>,
    #[serde(default)]
    pub is_temp: Option<bool>,
    #[serde(default)]
    pub is_delete: Option<bool>,
    #[serde(default)]
    pub create_date: i64,
    #[serde(default)]
    pub update_date: i64,
}

#[derive(Serialize, Deserialize, Debug, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct NoteFilePatchDto {
    pub name: Option<String>,
    pub mime: Option<String>,
    pub size: Option<i64>,
    pub last_modified: Option<i64>,
    pub hash: Option<String>,
    pub url: Option<String>,
    pub base64: Option<String>,
    pub is_temp: Option<bool>,
    pub is_delete: Option<bool>,
    pub update_date: Option<i64>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ImageConfigDto {
    #[serde(default)]
    pub id: Option<i64>,
    pub note_id: i64,
    pub hash: String,
    #[serde(default)]
    pub create_date: i64,
    pub width: f64,
    pub height: f64,
}

#[derive(Serialize, Deserialize, Debug, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct ImageConfigPatchDto {
    pub note_id: Option<i64>,
    pub hash: Option<String>,
    pub create_date: Option<i64>,
    pub width: Option<f64>,
    pub height: Option<f64>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct NoteVisitDto {
    #[serde(default)]
    pub id: Option<i64>,
    #[serde(default)]
    pub node_hash: Option<String>,
    #[serde(default)]
    pub count: i64,
    #[serde(default)]
    pub update_date: Option<i64>,
}

#[derive(Serialize, Deserialize, Debug, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct NoteVisitPatchDto {
    pub node_hash: Option<String>,
    pub count: Option<i64>,
    pub update_date: Option<i64>,
}

pub fn ensure_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS note (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT DEFAULT '',
            content TEXT DEFAULT '',
            content_hash TEXT DEFAULT '',
            desc TEXT DEFAULT '',
            hash TEXT DEFAULT '',
            thumb_url TEXT DEFAULT '',
            thumb_hash TEXT DEFAULT '',
            unread INTEGER DEFAULT 0,
            is_delete INTEGER DEFAULT 0,
            create_date INTEGER DEFAULT 0,
            update_date INTEGER DEFAULT 0,
            last_visit_date INTEGER DEFAULT 0,
            yjs_state_b64 TEXT DEFAULT ''
        );
        CREATE TABLE IF NOT EXISTS note_file (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL DEFAULT '',
            mime TEXT NOT NULL DEFAULT 'application/octet-stream',
            size INTEGER NOT NULL DEFAULT 0,
            last_modified INTEGER NOT NULL DEFAULT 0,
            hash TEXT NOT NULL DEFAULT '',
            url TEXT DEFAULT '',
            asset_file TEXT NOT NULL DEFAULT '',
            is_temp INTEGER NOT NULL DEFAULT 0,
            is_delete INTEGER NOT NULL DEFAULT 0,
            create_date INTEGER NOT NULL DEFAULT 0,
            update_date INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_note_file_hash ON note_file (hash);
        CREATE TABLE IF NOT EXISTS note_image_config (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            note_id INTEGER NOT NULL DEFAULT 0,
            hash TEXT NOT NULL DEFAULT '',
            create_date INTEGER NOT NULL DEFAULT 0,
            width REAL NOT NULL DEFAULT 0,
            height REAL NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_note_img_cfg_note ON note_image_config (note_id, hash);
        CREATE TABLE IF NOT EXISTS note_visits (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            node_hash TEXT DEFAULT '',
            count INTEGER NOT NULL DEFAULT 0,
            update_date INTEGER DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_note_visits_hash ON note_visits (node_hash);
        CREATE TABLE IF NOT EXISTS note_store_meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS note_trash_purge_log (
            hash TEXT PRIMARY KEY,
            purged_at INTEGER NOT NULL DEFAULT 0
        );",
    )
    .map_err(|e| crate::tr_fmt!("初始化笔记存储表失败: {}", "初始化筆記儲存資料表失敗: {}", "Failed to initialize note storage tables: {}", e))?;

    // Legacy `note` mirror table lacked `unread` / `yjs_state_b64`; safely add if missing.
    let _ = conn.execute("ALTER TABLE note ADD COLUMN unread INTEGER DEFAULT 0", []);
    let _ = conn.execute("ALTER TABLE note ADD COLUMN yjs_state_b64 TEXT DEFAULT ''", []);

    // Enforce uniqueness on non-empty `note.hash` so concurrent WebSocket (`note:_index`)
    // and D1 (`cloud_sync`) pulls can NEVER create duplicate rows for the same note.
    let has_hash_unique_idx: bool = conn
        .query_row(
            "SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = 'idx_note_hash_unique'",
            [],
            |_| Ok(true),
        )
        .optional()
        .unwrap_or(None)
        .unwrap_or(false);

    if !has_hash_unique_idx {
        dedup_duplicate_note_hashes(conn)?;
        conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_note_hash_unique
             ON note (hash)
             WHERE hash IS NOT NULL AND trim(hash) != ''",
            [],
        )
        .map_err(|e| crate::tr_fmt!("创建笔记 hash 唯一索引失败: {}", "建立筆記 hash 唯一索引失敗: {}", "Failed to create unique note hash index: {}", e))?;
    }
    Ok(())
}

/// Safely resolves any pre-existing duplicate `note.hash` rows (caused by earlier concurrent
/// `note:_index` + `cloud_sync` inserts) before installing `idx_note_hash_unique`:
/// - Identical content or empty placeholder duplicates are merged into the richest/newest row
///   (migrating any `note_image_config` references first) and deleted.
/// - Distinct non-empty content is NEVER discarded: it is assigned a fresh UUID hash and
///   marked as a conflict copy so the user can inspect it in the 3-pane merge workbench.
fn dedup_duplicate_note_hashes(conn: &Connection) -> Result<(), String> {
    let mut dup_stmt = conn
        .prepare(
            "SELECT hash FROM note
             WHERE hash IS NOT NULL AND trim(hash) != ''
             GROUP BY hash HAVING COUNT(*) > 1",
        )
        .map_err(|e| crate::tr_fmt!("扫描重复笔记 hash 失败: {}", "掃描重複筆記 hash 失敗: {}", "Failed to scan duplicate note hashes: {}", e))?;
    let dup_hashes: Vec<String> = dup_stmt
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(|e| crate::tr_fmt!("读取重复笔记 hash 失败: {}", "讀取重複筆記 hash 失敗: {}", "Failed to read duplicate note hashes: {}", e))?
        .filter_map(|r| r.ok())
        .collect();

    if dup_hashes.is_empty() {
        return Ok(());
    }

    for dup_hash in dup_hashes {
        let mut rows_stmt = conn
            .prepare(
                "SELECT id, title, content, content_hash, desc, hash, thumb_url, thumb_hash,
                        unread, is_delete, create_date, update_date, last_visit_date, yjs_state_b64
                 FROM note WHERE hash = ?1
                 ORDER BY
                   CASE WHEN trim(COALESCE(content, '')) != '' THEN 1 ELSE 0 END DESC,
                   COALESCE(is_delete, 0) ASC,
                   COALESCE(update_date, 0) DESC,
                   length(COALESCE(yjs_state_b64, '')) DESC,
                   id DESC",
            )
            .map_err(|e| crate::tr_fmt!("查询重复笔记行失败: {}", "查詢重複筆記列失敗: {}", "Failed to query duplicate note rows: {}", e))?;
        let rows: Vec<NoteDto> = rows_stmt
            .query_map(params![dup_hash], |r| row_to_note(r, true))
            .map_err(|e| crate::tr_fmt!("遍历重复笔记行失败: {}", "遍歷重複筆記列失敗: {}", "Failed to iterate duplicate note rows: {}", e))?
            .filter_map(|r| r.ok())
            .collect();

        if rows.len() < 2 {
            continue;
        }
        let winner = &rows[0];
        let Some(winner_id) = winner.id else {
            continue;
        };

        for loser in &rows[1..] {
            let Some(loser_id) = loser.id else {
                continue;
            };
            let loser_empty = loser.content.trim().is_empty();
            let same_content = loser.content == winner.content;

            if loser_empty || same_content {
                let _ = conn.execute(
                    "UPDATE note_image_config SET note_id = ?1 WHERE note_id = ?2",
                    params![winner_id, loser_id],
                );
                let _ = conn.execute("DELETE FROM note WHERE id = ?1", params![loser_id]);
            } else {
                let fresh_hash = uuid::Uuid::new_v4().to_string();
                let old_title = loser.title.as_deref().unwrap_or("").trim();
                let new_title = if old_title.contains("冲突副本") || old_title.contains("衝突副本") || old_title.contains("Conflict Copy") {
                    old_title.to_string()
                } else if old_title.is_empty() {
                    crate::tr!("未命名笔记（冲突副本）", "未命名筆記（衝突副本）", "Untitled Note (Conflict Copy)").to_string()
                } else {
                    crate::tr_fmt!("{}（冲突副本）", "{}（衝突副本）", "{} (Conflict Copy)", old_title)
                };
                let _ = conn.execute(
                    "UPDATE note SET hash = ?1, title = ?2 WHERE id = ?3",
                    params![fresh_hash, new_title, loser_id],
                );
            }
        }
    }
    Ok(())
}

fn open_store(db_path: &Path) -> Result<Connection, String> {
    let conn = app_db::open_app_db_at(db_path)?;
    let key = db_path.to_path_buf();
    let already_verified = SCHEMA_VERIFIED_PATHS
        .read()
        .map(|s| s.contains(&key))
        .unwrap_or(false);
    if !already_verified {
        ensure_schema(&conn)?;
        if let Ok(mut s) = SCHEMA_VERIFIED_PATHS.write() {
            s.insert(key);
        }
    }
    Ok(conn)
}

fn note_asset_filename(id: i64, hash: &str) -> String {
    let clean_hash: String = hash
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .take(48)
        .collect();
    if clean_hash.is_empty() {
        format!("nf-{}.bin", id)
    } else {
        format!("nf-{}-{}.bin", id, clean_hash)
    }
}

fn row_to_note(row: &rusqlite::Row<'_>, include_content: bool) -> rusqlite::Result<NoteDto> {
    let is_del: Option<i64> = row.get("is_delete")?;
    let yjs_state_b64 = if include_content {
        row.get::<_, Option<String>>("yjs_state_b64")
            .ok()
            .flatten()
            .filter(|s| !s.is_empty())
    } else {
        None
    };
    let (content, content_length) = if include_content {
        let c = row.get::<_, Option<String>>("content")?.unwrap_or_default();
        let l = c.len();
        (c, Some(l))
    } else {
        let l = row
            .get::<_, Option<i64>>("content_length")
            .ok()
            .flatten()
            .map(|v| v.max(0) as usize);
        (String::new(), l)
    };
    Ok(NoteDto {
        id: row.get("id")?,
        title: row.get("title")?,
        content,
        content_length,
        content_hash: row.get("content_hash")?,
        desc: row.get("desc")?,
        hash: row.get("hash")?,
        thumb_url: row.get("thumb_url")?,
        thumb_hash: row.get("thumb_hash")?,
        unread: row.get("unread")?,
        is_delete: Some(is_del.unwrap_or(0) != 0),
        create_date: row.get("create_date")?,
        update_date: row.get("update_date")?,
        last_visit_date: row.get("last_visit_date")?,
        yjs_state_b64,
    })
}

fn row_to_file(row: &rusqlite::Row<'_>, assets_dir: &Path) -> rusqlite::Result<NoteFileDto> {
    let asset_file: String = row.get::<_, Option<String>>("asset_file")?.unwrap_or_default();
    let url: Option<String> = row.get("url")?;
    let is_temp: i64 = row.get::<_, Option<i64>>("is_temp")?.unwrap_or(0);
    let is_del: i64 = row.get::<_, Option<i64>>("is_delete")?.unwrap_or(0);
    let base64 = if !asset_file.is_empty() {
        app_db::read_asset_bytes(assets_dir, &asset_file)
            .ok()
            .map(|bytes| BASE64.encode(bytes))
    } else {
        None
    };

    Ok(NoteFileDto {
        id: row.get("id")?,
        name: row.get::<_, Option<String>>("name")?.unwrap_or_default(),
        mime: row
            .get::<_, Option<String>>("mime")?
            .unwrap_or_else(|| "application/octet-stream".to_string()),
        size: row.get::<_, Option<i64>>("size")?.unwrap_or(0),
        last_modified: row.get::<_, Option<i64>>("last_modified")?.unwrap_or(0),
        hash: row.get::<_, Option<String>>("hash")?.unwrap_or_default(),
        url: url.filter(|s| !s.is_empty()),
        base64,
        is_temp: Some(is_temp != 0),
        is_delete: Some(is_del != 0),
        create_date: row.get::<_, Option<i64>>("create_date")?.unwrap_or(0),
        update_date: row.get::<_, Option<i64>>("update_date")?.unwrap_or(0),
    })
}

// ==================== Status ====================

pub fn get_status_at(db_path: &Path) -> Result<NoteStoreStatus, String> {
    let conn = open_store(db_path)?;
    let migrated: bool = conn
        .query_row(
            "SELECT value FROM note_store_meta WHERE key = 'idb_migrated'",
            [],
            |r| r.get::<_, String>(0),
        )
        .optional()
        .map_err(|e| crate::tr_fmt!("读取迁移状态失败: {}", "讀取遷移狀態失敗: {}", "Failed to read migration status: {}", e))?
        .map(|v| v == "1")
        .unwrap_or(false);

    let note_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM note", [], |r| r.get(0))
        .unwrap_or(0);
    let file_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM note_file", [], |r| r.get(0))
        .unwrap_or(0);
    let image_config_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM note_image_config", [], |r| r.get(0))
        .unwrap_or(0);
    let visit_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM note_visits", [], |r| r.get(0))
        .unwrap_or(0);

    Ok(NoteStoreStatus {
        migrated,
        note_count,
        file_count,
        image_config_count,
        visit_count,
        asset_protocol_enabled: true,
    })
}

// ==================== Automatic Thumbnail Hash & Clean Desc Helpers ====================

fn slice_utf8_prefix(s: &str, max_bytes: usize) -> &str {
    if s.len() <= max_bytes {
        return s;
    }
    let mut end = max_bytes;
    while end > 0 && !s.is_char_boundary(end) {
        end -= 1;
    }
    &s[..end]
}

fn normalize_local_image_hash(raw: &str) -> Option<String> {
    let mut s = raw.trim();
    if s.starts_with('<') && s.ends_with('>') && s.len() > 2 {
        s = &s[1..s.len() - 1];
    }
    s = s.trim_matches('"').trim_matches('\'').trim();
    if s.is_empty() {
        return None;
    }
    let lower = s.to_ascii_lowercase();
    if lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("data:")
        || lower.starts_with("blob:")
        || lower.starts_with("asset://")
        || lower.starts_with("tauri://")
        || lower.starts_with("racoon-asset://")
        || lower.starts_with("file://")
    {
        return None;
    }
    // Strip leading slashes and trailing query/fragment
    let s = s.trim_start_matches('/');
    let s = s.split(|c| c == '?' || c == '#').next().unwrap_or("").trim();
    if s.is_empty() || s.len() > 256 || s.contains("..") {
        return None;
    }
    if !s
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_' || b == b'.')
    {
        return None;
    }
    Some(s.to_string())
}

/// Extracts the first local attachment image hash referenced by Markdown (`![alt](hash)`)
/// or HTML (`<img src="hash">`) within the first 64 KB of `content`.
pub fn extract_first_local_image_hash(content: &str) -> Option<String> {
    if content.is_empty() {
        return None;
    }
    let head = slice_utf8_prefix(content, 65_536);
    let bytes = head.as_bytes();
    let len = bytes.len();
    let mut i = 0usize;

    while i < len {
        // Check Markdown image: ![...](target...)
        if bytes[i] == b'!' && i + 1 < len && bytes[i + 1] == b'[' {
            if let Some(close_bracket_rel) = head[i + 2..].find("](") {
                let target_start = i + 2 + close_bracket_rel + 2;
                if let Some(close_paren_rel) = head[target_start..].find(')') {
                    let raw_inner = head[target_start..target_start + close_paren_rel].trim();
                    let raw_target = if raw_inner.starts_with('<') {
                        raw_inner
                            .find('>')
                            .map(|gt| &raw_inner[..=gt])
                            .unwrap_or(raw_inner)
                    } else {
                        raw_inner.split_whitespace().next().unwrap_or("")
                    };
                    if let Some(hash) = normalize_local_image_hash(raw_target) {
                        return Some(hash);
                    }
                    i = target_start + close_paren_rel + 1;
                    continue;
                }
            }
        }

        // Check HTML <img ... src="...">
        if bytes[i] == b'<'
            && i + 4 < len
            && bytes[i + 1..i + 4].eq_ignore_ascii_case(b"img")
            && (bytes[i + 4].is_ascii_whitespace() || bytes[i + 4] == b'/')
        {
            if let Some(close_gt_rel) = head[i..].find('>') {
                let tag = &head[i..i + close_gt_rel + 1];
                let tag_lower = tag.to_ascii_lowercase();
                if let Some(src_pos) = tag_lower.find("src=") {
                    let after_eq = tag[src_pos + 4..].trim_start();
                    let raw_target = if after_eq.starts_with('"') {
                        after_eq[1..].split('"').next().unwrap_or("")
                    } else if after_eq.starts_with('\'') {
                        after_eq[1..].split('\'').next().unwrap_or("")
                    } else {
                        after_eq
                            .split(|c: char| c.is_whitespace() || c == '>' || c == '/')
                            .next()
                            .unwrap_or("")
                    };
                    if let Some(hash) = normalize_local_image_hash(raw_target) {
                        return Some(hash);
                    }
                }
                i += close_gt_rel + 1;
                continue;
            }
        }
        i += 1;
    }
    None
}

fn strip_markdown_images_for_desc(input: &str) -> String {
    let head = slice_utf8_prefix(input, 4096);
    let mut out = String::with_capacity(head.len().min(256));
    let bytes = head.as_bytes();
    let len = bytes.len();
    let mut i = 0usize;

    while i < len {
        if bytes[i] == b'!' && i + 1 < len && bytes[i + 1] == b'[' {
            if let Some(cb) = head[i + 2..].find("](") {
                let ts = i + 2 + cb + 2;
                if let Some(cp) = head[ts..].find(')') {
                    out.push(' ');
                    i = ts + cp + 1;
                    continue;
                }
            }
        }
        if bytes[i] == b'<'
            && i + 4 < len
            && bytes[i + 1..i + 4].eq_ignore_ascii_case(b"img")
            && (bytes[i + 4].is_ascii_whitespace() || bytes[i + 4] == b'/')
        {
            if let Some(gt) = head[i..].find('>') {
                out.push(' ');
                i += gt + 1;
                continue;
            }
        }
        if let Some(ch) = head[i..].chars().next() {
            out.push(ch);
            i += ch.len_utf8();
        } else {
            break;
        }
    }

    let collapsed = out.split_whitespace().collect::<Vec<_>>().join(" ");
    let cleaned = collapsed.trim_start_matches(|c: char| c == '#' || c == '>' || c == ' ');
    cleaned.chars().take(60).collect()
}

fn resolve_effective_thumb_and_desc(
    explicit_thumb: Option<&str>,
    explicit_desc: Option<&str>,
    content: &str,
) -> (String, String) {
    let trimmed_thumb = explicit_thumb.unwrap_or("").trim();
    let thumb_hash = if !trimmed_thumb.is_empty() {
        trimmed_thumb.to_string()
    } else {
        extract_first_local_image_hash(content).unwrap_or_default()
    };

    let raw_desc = explicit_desc.unwrap_or("").trim();
    let has_raw_img_syntax = raw_desc.contains("![") || raw_desc.to_ascii_lowercase().contains("<img");
    let desc = if !raw_desc.is_empty() && !has_raw_img_syntax {
        raw_desc.to_string()
    } else if has_raw_img_syntax {
        // Strip ugly raw `![IMG_7527.jpeg](64-char-hash)` from synced/legacy desc previews
        let cleaned_from_content = if !content.trim().is_empty() {
            strip_markdown_images_for_desc(content)
        } else {
            strip_markdown_images_for_desc(raw_desc)
        };
        cleaned_from_content
    } else if !content.trim().is_empty() {
        strip_markdown_images_for_desc(content)
    } else {
        String::new()
    };

    (thumb_hash, desc)
}

/// Self-heals existing/synced notes that reference local images in `content` (or raw `desc`)
/// while having an empty `thumb_hash` or raw `![...](...)` markdown leaking into `desc`.
/// Bounded to the first 64 KB of each candidate row so 20 MB documents stay instant (<1ms).
fn backfill_missing_note_thumbnails(conn: &Connection) -> Result<(), String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, desc, thumb_hash, SUBSTR(content, 1, 65536) AS head_content
             FROM note
             WHERE (thumb_hash IS NULL OR thumb_hash = '' OR instr(desc, '![') > 0 OR instr(lower(desc), '<img') > 0)
               AND (instr(SUBSTR(content, 1, 65536), '![') > 0 OR instr(lower(SUBSTR(content, 1, 65536)), '<img') > 0 OR instr(desc, '![') > 0)",
        )
        .map_err(|e| crate::tr_fmt!("扫描缺失缩略图笔记失败: {}", "掃描缺失縮圖筆記失敗: {}", "Failed to scan notes missing thumbnails: {}", e))?;

    let candidates: Vec<(i64, String, String, String)> = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, Option<String>>(1)?.unwrap_or_default(),
                r.get::<_, Option<String>>(2)?.unwrap_or_default(),
                r.get::<_, Option<String>>(3)?.unwrap_or_default(),
            ))
        })
        .map_err(|e| crate::tr_fmt!("读取缺失缩略图笔记失败: {}", "讀取缺失縮圖筆記失敗: {}", "Failed to read notes missing thumbnails: {}", e))?
        .filter_map(|r| r.ok())
        .collect();

    if candidates.is_empty() {
        return Ok(());
    }

    for (id, cur_desc, cur_thumb, head_content) in candidates {
        let probe_src = if !head_content.trim().is_empty() {
            head_content.as_str()
        } else {
            cur_desc.as_str()
        };
        let (next_thumb, next_desc) = resolve_effective_thumb_and_desc(
            if cur_thumb.trim().is_empty() { None } else { Some(cur_thumb.as_str()) },
            Some(cur_desc.as_str()),
            probe_src,
        );
        if next_thumb != cur_thumb || next_desc != cur_desc {
            let _ = conn.execute(
                "UPDATE note SET thumb_hash = ?1, desc = ?2 WHERE id = ?3",
                params![next_thumb, next_desc, id],
            );
        }
    }
    Ok(())
}

// ==================== Notes CRUD ====================

pub fn get_note_summaries_at(db_path: &Path) -> Result<Vec<NoteDto>, String> {
    let conn = open_store(db_path)?;
    let _ = backfill_missing_note_thumbnails(&conn);
    let mut existing_file_hashes: HashSet<String> = HashSet::new();
    let mut warmed_file_meta: Vec<(String, String, String)> = Vec::new();
    if let Ok(mut fstmt) = conn.prepare(
        "SELECT hash, asset_file, mime FROM note_file
         WHERE hash IS NOT NULL AND hash != '' AND COALESCE(is_delete, 0) = 0
         ORDER BY id ASC",
    ) {
        if let Ok(frows) = fstmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, Option<String>>(1)?.unwrap_or_default(),
                r.get::<_, Option<String>>(2)?
                    .unwrap_or_else(|| "application/octet-stream".to_string()),
            ))
        }) {
            for (h, af, mime) in frows.flatten() {
                existing_file_hashes.insert(h.clone());
                if !af.trim().is_empty() {
                    warmed_file_meta.push((h, af, mime));
                }
            }
        }
    }
    if let Ok(mut meta_guard) = FILE_META_CACHE.write() {
        for (h, af, mime) in warmed_file_meta {
            meta_guard.insert(h, (af, mime));
        }
    }
    let mut stmt = conn
        .prepare(
            "SELECT id, title, COALESCE(LENGTH(content), 0) AS content_length, content_hash, desc, hash, thumb_url, thumb_hash, unread, is_delete, create_date, update_date, last_visit_date
             FROM note ORDER BY id ASC",
        )
        .map_err(|e| crate::tr_fmt!("查询笔记摘要失败: {}", "查詢筆記摘要失敗: {}", "Failed to query note summaries: {}", e))?;
    let rows = stmt
        .query_map([], |r| row_to_note(r, false))
        .map_err(|e| crate::tr_fmt!("遍历笔记摘要失败: {}", "遍歷筆記摘要失敗: {}", "Failed to iterate note summaries: {}", e))?;
    let mut out = Vec::new();
    for row in rows {
        let mut dto = row.map_err(|e| crate::tr_fmt!("解析笔记摘要失败: {}", "解析筆記摘要失敗: {}", "Failed to parse note summary: {}", e))?;
        // Only advertise thumb_hash if the corresponding local file exists (avoids broken <img> icons before file sync finishes)
        if let Some(ref th) = dto.thumb_hash {
            if !th.is_empty() && !existing_file_hashes.contains(th) {
                dto.thumb_hash = Some(String::new());
            }
        }
        out.push(dto);
    }
    Ok(out)
}

/// Lightweight capped note loader for AI Audit workbench / scanning:
/// returns at most 10 KB head + 2 KB tail per note (plus exact `content_length`),
/// NEVER shipping 20 MB full document bodies or Yjs blobs into WKWebView!
pub fn get_note_audit_inputs_at(db_path: &Path) -> Result<Vec<NoteDto>, String> {
    let conn = open_store(db_path)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, title,
                    CASE
                      WHEN LENGTH(content) <= 12000 THEN content
                      ELSE SUBSTR(content, 1, 8000) || char(10) || char(10) || '...[超大文档已截断]...' || char(10) || char(10) || SUBSTR(content, -2000)
                    END AS content,
                    COALESCE(LENGTH(content), 0) AS content_length,
                    content_hash, desc, hash, thumb_url, thumb_hash, unread, is_delete, create_date, update_date, last_visit_date
             FROM note WHERE COALESCE(is_delete, 0) = 0 ORDER BY id ASC",
        )
        .map_err(|e| crate::tr_fmt!("查询笔记体检摘要失败: {}", "查詢筆記體檢摘要失敗: {}", "Failed to query note audit summaries: {}", e))?;
    let rows = stmt
        .query_map([], |r| {
            let is_del: Option<i64> = r.get("is_delete")?;
            let content_len: usize = r
                .get::<_, Option<i64>>("content_length")
                .ok()
                .flatten()
                .map(|v| v.max(0) as usize)
                .unwrap_or(0);
            Ok(NoteDto {
                id: r.get("id")?,
                title: r.get("title")?,
                content: r.get::<_, Option<String>>("content")?.unwrap_or_default(),
                content_length: Some(content_len),
                content_hash: r.get("content_hash")?,
                desc: r.get("desc")?,
                hash: r.get("hash")?,
                thumb_url: r.get("thumb_url")?,
                thumb_hash: r.get("thumb_hash")?,
                unread: r.get("unread")?,
                is_delete: Some(is_del.unwrap_or(0) != 0),
                create_date: r.get("create_date")?,
                update_date: r.get("update_date")?,
                last_visit_date: r.get("last_visit_date")?,
                yjs_state_b64: None,
            })
        })
        .map_err(|e| crate::tr_fmt!("遍历笔记体检摘要失败: {}", "遍歷筆記體檢摘要失敗: {}", "Failed to iterate note audit summaries: {}", e))?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| crate::tr_fmt!("解析笔记体检摘要失败: {}", "解析筆記體檢摘要失敗: {}", "Failed to parse note audit summary: {}", e))?);
    }
    Ok(out)
}

pub fn get_note_audit_inputs() -> Result<Vec<NoteDto>, String> {
    get_note_audit_inputs_at(&app_db::default_db_path()?)
}

pub fn get_all_notes_at(db_path: &Path) -> Result<Vec<NoteDto>, String> {
    let conn = open_store(db_path)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, title, content, content_hash, desc, hash, thumb_url, thumb_hash, unread, is_delete, create_date, update_date, last_visit_date, yjs_state_b64
             FROM note ORDER BY id ASC",
        )
        .map_err(|e| crate::tr_fmt!("查询全部笔记失败: {}", "查詢全部筆記失敗: {}", "Failed to query all notes: {}", e))?;
    let rows = stmt
        .query_map([], |r| row_to_note(r, true))
        .map_err(|e| crate::tr_fmt!("遍历全部笔记失败: {}", "遍歷全部筆記失敗: {}", "Failed to iterate all notes: {}", e))?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| crate::tr_fmt!("解析笔记失败: {}", "解析筆記失敗: {}", "Failed to parse note: {}", e))?);
    }
    Ok(out)
}

pub fn get_note_at(db_path: &Path, id: i64) -> Result<Option<NoteDto>, String> {
    let conn = open_store(db_path)?;
    conn.query_row(
        "SELECT id, title, content, content_hash, desc, hash, thumb_url, thumb_hash, unread, is_delete, create_date, update_date, last_visit_date, yjs_state_b64
         FROM note WHERE id = ?1",
        params![id],
        |r| row_to_note(r, true),
    )
    .optional()
    .map_err(|e| crate::tr_fmt!("查询单篇笔记失败: {}", "查詢單篇筆記失敗: {}", "Failed to query note: {}", e))
}

pub fn get_note_by_hash_at(db_path: &Path, hash: &str) -> Result<Option<NoteDto>, String> {
    let clean = hash.trim();
    if clean.is_empty() {
        return Ok(None);
    }
    let conn = open_store(db_path)?;
    conn.query_row(
        "SELECT id, title, content, content_hash, desc, hash, thumb_url, thumb_hash, unread, is_delete, create_date, update_date, last_visit_date, yjs_state_b64
         FROM note WHERE hash = ?1 LIMIT 1",
        params![clean],
        |r| row_to_note(r, true),
    )
    .optional()
    .map_err(|e| crate::tr_fmt!("按 hash 查询笔记失败: {}", "按 hash 查詢筆記失敗: {}", "Failed to query note by hash: {}", e))
}

pub fn add_note_at(db_path: &Path, payload: NoteDto) -> Result<NoteDto, String> {
    let mut conn = open_store(db_path)?;
    let is_del = if payload.is_delete.unwrap_or(false) { 1i64 } else { 0i64 };
    let unread = payload.unread.unwrap_or(0);
    let now = now_ms();
    let create_date = payload.create_date.unwrap_or(now);
    let update_date = payload.update_date.unwrap_or(create_date);
    let clean_hash = payload.hash.as_deref().unwrap_or("").trim().to_string();

    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| crate::tr_fmt!("开启写入笔记事务失败: {}", "開啟寫入筆記交易失敗: {}", "Failed to begin note write transaction: {}", e))?;

    let id = if let Some(explicit_id) = payload.id {
        tx.execute(
            "INSERT OR REPLACE INTO note (id, title, content, content_hash, desc, hash, thumb_url, thumb_hash, unread, is_delete, create_date, update_date, last_visit_date, yjs_state_b64)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
            params![
                explicit_id,
                payload.title.as_deref().unwrap_or(""),
                payload.content,
                payload.content_hash.as_deref().unwrap_or(""),
                payload.desc.as_deref().unwrap_or(""),
                clean_hash,
                payload.thumb_url.as_deref().unwrap_or(""),
                payload.thumb_hash.as_deref().unwrap_or(""),
                unread,
                is_del,
                create_date,
                update_date,
                payload.last_visit_date.unwrap_or(0),
                payload.yjs_state_b64.as_deref().unwrap_or(""),
            ],
        )
        .map_err(|e| crate::tr_fmt!("写入笔记失败: {}", "寫入筆記失敗: {}", "Failed to write note: {}", e))?;
        explicit_id
    } else if !clean_hash.is_empty() {
        // Atomic upsert-by-hash: prevents duplicate rows when WebSocket (`note:_index`) and
        // D1 (`cloud_sync::engine`) race to insert the same newly synced note.
        let existing_opt = tx
            .query_row(
                "SELECT id, title, content, content_hash, desc, hash, thumb_url, thumb_hash, unread, is_delete, create_date, update_date, last_visit_date, yjs_state_b64
                 FROM note WHERE hash = ?1 LIMIT 1",
                params![clean_hash],
                |r| row_to_note(r, true),
            )
            .optional()
            .map_err(|e| crate::tr_fmt!("检查重复笔记 hash 失败: {}", "檢查重複筆記 hash 失敗: {}", "Failed to check duplicate note hash: {}", e))?;

        if let Some(existing) = existing_opt {
            let existing_id = existing.id.ok_or_else(|| crate::tr!("已存在笔记缺少 id", "已存在筆記缺少 id", "Existing note is missing id").to_string())?;
            let existing_upd = existing.update_date.unwrap_or(0);
            let existing_has_body = !existing.content.trim().is_empty();
            let incoming_has_body = !payload.content.trim().is_empty();

            // Never clobber an existing non-empty body with an empty `note:_index` placeholder!
            let next_content = if existing_has_body && !incoming_has_body {
                existing.content.clone()
            } else if !existing_has_body && incoming_has_body {
                payload.content.clone()
            } else if update_date >= existing_upd {
                payload.content.clone()
            } else {
                existing.content.clone()
            };

            let incoming_title = payload.title.as_deref().unwrap_or("").trim();
            let existing_title = existing.title.as_deref().unwrap_or("").trim();
            let next_title = if incoming_title.is_empty() || (existing_has_body && !incoming_has_body && update_date < existing_upd) {
                existing_title.to_string()
            } else if existing_title.is_empty() || update_date >= existing_upd || (!existing_has_body && incoming_has_body) {
                incoming_title.to_string()
            } else {
                existing_title.to_string()
            };

            let incoming_desc = payload.desc.as_deref().unwrap_or("");
            let existing_desc = existing.desc.as_deref().unwrap_or("");
            let chosen_desc = if !incoming_desc.trim().is_empty() && (update_date >= existing_upd || existing_desc.trim().is_empty()) {
                incoming_desc
            } else {
                existing_desc
            };

            let next_content_hash = if !payload.content_hash.as_deref().unwrap_or("").is_empty() && next_content == payload.content {
                payload.content_hash.clone().unwrap_or_default()
            } else {
                existing.content_hash.clone().unwrap_or_default()
            };

            let next_thumb_url = payload
                .thumb_url
                .as_deref()
                .filter(|s| !s.is_empty())
                .or(existing.thumb_url.as_deref())
                .unwrap_or("")
                .to_string();
            let chosen_thumb_hash = payload
                .thumb_hash
                .as_deref()
                .filter(|s| !s.is_empty())
                .or(existing.thumb_hash.as_deref().filter(|s| !s.is_empty()));
            let (next_thumb_hash, next_desc) = resolve_effective_thumb_and_desc(
                chosen_thumb_hash,
                Some(chosen_desc),
                &next_content,
            );
            let next_yjs = payload
                .yjs_state_b64
                .as_deref()
                .filter(|s| !s.is_empty())
                .or(existing.yjs_state_b64.as_deref())
                .unwrap_or("")
                .to_string();
            let next_upd = existing_upd.max(update_date);
            let next_is_del = if update_date >= existing_upd {
                is_del
            } else if existing.is_delete.unwrap_or(false) {
                1i64
            } else {
                0i64
            };

            tx.execute(
                "UPDATE note
                 SET title = ?1, content = ?2, content_hash = ?3, desc = ?4,
                     thumb_url = ?5, thumb_hash = ?6, is_delete = ?7,
                     update_date = ?8, yjs_state_b64 = ?9
                 WHERE id = ?10",
                params![
                    next_title,
                    next_content,
                    next_content_hash,
                    next_desc,
                    next_thumb_url,
                    next_thumb_hash,
                    next_is_del,
                    next_upd,
                    next_yjs,
                    existing_id,
                ],
            )
            .map_err(|e| crate::tr_fmt!("合并更新重复 hash 笔记失败: {}", "合併更新重複 hash 筆記失敗: {}", "Failed to merge duplicate hash note: {}", e))?;
            existing_id
        } else {
            let (eff_thumb_hash, eff_desc) = resolve_effective_thumb_and_desc(
                payload.thumb_hash.as_deref(),
                payload.desc.as_deref(),
                &payload.content,
            );
            tx.execute(
                "INSERT INTO note (title, content, content_hash, desc, hash, thumb_url, thumb_hash, unread, is_delete, create_date, update_date, last_visit_date, yjs_state_b64)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                params![
                    payload.title.as_deref().unwrap_or(""),
                    payload.content,
                    payload.content_hash.as_deref().unwrap_or(""),
                    eff_desc,
                    clean_hash,
                    payload.thumb_url.as_deref().unwrap_or(""),
                    eff_thumb_hash,
                    unread,
                    is_del,
                    create_date,
                    update_date,
                    payload.last_visit_date.unwrap_or(0),
                    payload.yjs_state_b64.as_deref().unwrap_or(""),
                ],
            )
            .map_err(|e| crate::tr_fmt!("新建笔记失败: {}", "新建筆記失敗: {}", "Failed to create note: {}", e))?;
            tx.last_insert_rowid()
        }
    } else {
        let (eff_thumb_hash, eff_desc) = resolve_effective_thumb_and_desc(
            payload.thumb_hash.as_deref(),
            payload.desc.as_deref(),
            &payload.content,
        );
        tx.execute(
            "INSERT INTO note (title, content, content_hash, desc, hash, thumb_url, thumb_hash, unread, is_delete, create_date, update_date, last_visit_date, yjs_state_b64)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            params![
                payload.title.as_deref().unwrap_or(""),
                payload.content,
                payload.content_hash.as_deref().unwrap_or(""),
                eff_desc,
                "",
                payload.thumb_url.as_deref().unwrap_or(""),
                eff_thumb_hash,
                unread,
                is_del,
                create_date,
                update_date,
                payload.last_visit_date.unwrap_or(0),
                payload.yjs_state_b64.as_deref().unwrap_or(""),
            ],
        )
        .map_err(|e| crate::tr_fmt!("新建笔记失败: {}", "新建筆記失敗: {}", "Failed to create note: {}", e))?;
        tx.last_insert_rowid()
    };

    tx.commit().map_err(|e| crate::tr_fmt!("提交写入笔记事务失败: {}", "提交寫入筆記交易失敗: {}", "Failed to commit note write transaction: {}", e))?;

    let saved = get_note_at(db_path, id)?.ok_or_else(|| crate::tr!("新建笔记后回读失败", "新建筆記後回讀失敗", "Failed to read back created note").to_string())?;
    upsert_search_cache_note(db_path, &saved);
    Ok(saved)
}

fn update_note_core(
    db_path: &Path,
    id: i64,
    patch: NotePatchDto,
    return_content: bool,
) -> Result<NoteDto, String> {
    let conn = open_store(db_path)?;
    let touches_body = patch.content.is_some() || patch.yjs_state_b64.is_some();
    let touches_search =
        patch.title.is_some() || patch.content.is_some() || patch.is_delete.is_some();

    if !touches_body {
        // Pure metadata update (e.g. lastVisitDate, unread, title, isDelete):
        // NEVER read or re-write multi-MB `content` / `yjs_state_b64` blobs!
        let existing = conn
            .query_row(
                "SELECT id, title, COALESCE(LENGTH(content), 0) AS content_length, content_hash, desc, hash, thumb_url, thumb_hash, unread, is_delete, create_date, update_date, last_visit_date
                 FROM note WHERE id = ?1",
                params![id],
                |r| row_to_note(r, false),
            )
            .optional()
            .map_err(|e| crate::tr_fmt!("读取待更新笔记元数据失败: {}", "讀取待更新筆記中繼資料失敗: {}", "Failed to read note metadata for update: {}", e))?
            .ok_or_else(|| crate::tr_fmt!("笔记不存在: {}", "筆記不存在: {}", "Note does not exist: {}", id))?;

        let title = patch.title.or(existing.title).unwrap_or_default();
        let content_hash = patch.content_hash.or(existing.content_hash).unwrap_or_default();
        let desc = patch.desc.or(existing.desc).unwrap_or_default();
        let existing_hash = existing.hash.as_deref().unwrap_or("").trim();
        let hash = if !existing_hash.is_empty() {
            // `note.hash` is the immutable cross-device sync / collab / tags primary key:
            // NEVER allow an update patch to overwrite or clear a non-empty hash!
            existing_hash.to_string()
        } else {
            patch
                .hash
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .unwrap_or("")
                .to_string()
        };
        let thumb_url = patch.thumb_url.or(existing.thumb_url).unwrap_or_default();
        let thumb_hash = patch.thumb_hash.or(existing.thumb_hash).unwrap_or_default();
        let unread = patch.unread.or(existing.unread).unwrap_or(0);
        let is_del = if patch.is_delete.or(existing.is_delete).unwrap_or(false) {
            1i64
        } else {
            0i64
        };
        let create_date = patch.create_date.or(existing.create_date).unwrap_or(0);
        let update_date = patch.update_date.or(existing.update_date).unwrap_or(0);
        let last_visit_date = patch.last_visit_date.or(existing.last_visit_date).unwrap_or(0);

        conn.execute(
            "UPDATE note
             SET title=?1, content_hash=?2, desc=?3, hash=?4, thumb_url=?5, thumb_hash=?6,
                 unread=?7, is_delete=?8, create_date=?9, update_date=?10, last_visit_date=?11
             WHERE id=?12",
            params![
                title,
                content_hash,
                desc,
                hash,
                thumb_url,
                thumb_hash,
                unread,
                is_del,
                create_date,
                update_date,
                last_visit_date,
                id
            ],
        )
        .map_err(|e| crate::tr_fmt!("更新笔记元数据失败: {}", "更新筆記中繼資料失敗: {}", "Failed to update note metadata: {}", e))?;

        if touches_search || return_content {
            let full = get_note_at(db_path, id)?.ok_or_else(|| crate::tr!("更新笔记后回读失败", "更新筆記後回讀失敗", "Failed to read back updated note").to_string())?;
            if touches_search {
                upsert_search_cache_note(db_path, &full);
            }
            if return_content {
                return Ok(full);
            }
        }

        return Ok(NoteDto {
            id: Some(id),
            title: Some(title),
            content: String::new(),
            content_length: existing.content_length,
            content_hash: Some(content_hash),
            desc: Some(desc),
            hash: Some(hash),
            thumb_url: Some(thumb_url),
            thumb_hash: Some(thumb_hash),
            unread: Some(unread),
            is_delete: Some(is_del != 0),
            create_date: Some(create_date),
            update_date: Some(update_date),
            last_visit_date: Some(last_visit_date),
            yjs_state_b64: None,
        });
    }

    let existing = conn
        .query_row(
            "SELECT id, title, content, content_hash, desc, hash, thumb_url, thumb_hash, unread, is_delete, create_date, update_date, last_visit_date, yjs_state_b64
             FROM note WHERE id = ?1",
            params![id],
            |r| row_to_note(r, true),
        )
        .optional()
        .map_err(|e| crate::tr_fmt!("读取待更新笔记失败: {}", "讀取待更新筆記失敗: {}", "Failed to read note for update: {}", e))?
        .ok_or_else(|| crate::tr_fmt!("笔记不存在: {}", "筆記不存在: {}", "Note does not exist: {}", id))?;

    let title = patch.title.or(existing.title).unwrap_or_default();
    let content_updated = patch.content.is_some();
    let content = patch.content.unwrap_or(existing.content);
    let content_length = Some(content.len());
    let content_hash = patch.content_hash.or(existing.content_hash).unwrap_or_default();
    let raw_desc = patch.desc.or(existing.desc).unwrap_or_default();
    let existing_hash = existing.hash.as_deref().unwrap_or("").trim();
    let hash = if !existing_hash.is_empty() {
        existing_hash.to_string()
    } else {
        patch
            .hash
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("")
            .to_string()
    };
    let thumb_url = patch.thumb_url.or(existing.thumb_url).unwrap_or_default();
    let raw_thumb_hash = if let Some(ref explicit) = patch.thumb_hash {
        let trimmed = explicit.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        }
    } else if content_updated {
        // Content changed without an explicit thumb_hash (e.g. cloud sync / PWA): re-derive from content!
        None
    } else {
        existing
            .thumb_hash
            .as_deref()
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
    };
    let (thumb_hash, desc) = resolve_effective_thumb_and_desc(
        raw_thumb_hash.as_deref(),
        Some(raw_desc.as_str()),
        &content,
    );
    let unread = patch.unread.or(existing.unread).unwrap_or(0);
    let is_del = if patch.is_delete.or(existing.is_delete).unwrap_or(false) {
        1i64
    } else {
        0i64
    };
    let create_date = patch.create_date.or(existing.create_date).unwrap_or(0);
    let update_date = patch.update_date.or(existing.update_date).unwrap_or(0);
    let last_visit_date = patch.last_visit_date.or(existing.last_visit_date).unwrap_or(0);
    let yjs_state_b64 = patch.yjs_state_b64.or(existing.yjs_state_b64).unwrap_or_default();

    conn.execute(
        "UPDATE note
         SET title=?1, content=?2, content_hash=?3, desc=?4, hash=?5, thumb_url=?6, thumb_hash=?7,
             unread=?8, is_delete=?9, create_date=?10, update_date=?11, last_visit_date=?12, yjs_state_b64=?13
         WHERE id=?14",
        params![
            title,
            content,
            content_hash,
            desc,
            hash,
            thumb_url,
            thumb_hash,
            unread,
            is_del,
            create_date,
            update_date,
            last_visit_date,
            yjs_state_b64,
            id
        ],
    )
    .map_err(|e| crate::tr_fmt!("更新笔记失败: {}", "更新筆記失敗: {}", "Failed to update note: {}", e))?;

    let saved = NoteDto {
        id: Some(id),
        title: Some(title),
        content,
        content_length,
        content_hash: Some(content_hash),
        desc: Some(desc),
        hash: Some(hash),
        thumb_url: Some(thumb_url),
        thumb_hash: Some(thumb_hash),
        unread: Some(unread),
        is_delete: Some(is_del != 0),
        create_date: Some(create_date),
        update_date: Some(update_date),
        last_visit_date: Some(last_visit_date),
        yjs_state_b64: if yjs_state_b64.is_empty() {
            None
        } else {
            Some(yjs_state_b64)
        },
    };
    if touches_search {
        upsert_search_cache_note(db_path, &saved);
    }
    if return_content {
        Ok(saved)
    } else {
        Ok(NoteDto {
            content: String::new(),
            yjs_state_b64: None,
            ..saved
        })
    }
}

pub fn update_note_at(db_path: &Path, id: i64, patch: NotePatchDto) -> Result<NoteDto, String> {
    update_note_core(db_path, id, patch, true)
}

pub fn update_note_summary(id: i64, patch: NotePatchDto) -> Result<NoteDto, String> {
    update_note_core(&app_db::default_db_path()?, id, patch, false)
}

pub fn delete_note_at(db_path: &Path, id: i64, hard: bool) -> Result<bool, String> {
    let mut conn = open_store(db_path)?;
    if hard {
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|e| crate::tr_fmt!("开启永久删除笔记事务失败: {}", "開啟永久刪除筆記交易失敗: {}", "Failed to begin permanent delete transaction: {}", e))?;
        let existing: Option<(String, i64)> = tx
            .query_row(
                "SELECT COALESCE(hash, ''), COALESCE(is_delete, 0) FROM note WHERE id = ?1",
                params![id],
                |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)),
            )
            .optional()
            .map_err(|e| crate::tr_fmt!("查询待删除笔记失败: {}", "查詢待刪除筆記失敗: {}", "Failed to query note for deletion: {}", e))?;
        if let Some((hash, is_del)) = existing {
            let clean_hash = hash.trim();
            if is_del != 0 && !clean_hash.is_empty() {
                let _ = tx.execute(
                    "INSERT OR REPLACE INTO note_trash_purge_log (hash, purged_at) VALUES (?1, ?2)",
                    params![clean_hash, now_ms()],
                );
            }
            if !clean_hash.is_empty() {
                let _ = tx.execute(
                    "DELETE FROM note_visits WHERE node_hash = ?1",
                    params![clean_hash],
                );
            }
        }
        let _ = tx.execute("DELETE FROM note_image_config WHERE note_id = ?1", params![id]);
        tx.execute("DELETE FROM note WHERE id = ?1", params![id])
            .map_err(|e| crate::tr_fmt!("永久删除笔记失败: {}", "永久刪除筆記失敗: {}", "Failed to permanently delete note: {}", e))?;
        tx.commit()
            .map_err(|e| crate::tr_fmt!("提交永久删除笔记事务失败: {}", "提交永久刪除筆記交易失敗: {}", "Failed to commit permanent delete transaction: {}", e))?;
    } else {
        let now = now_ms();
        conn.execute(
            "UPDATE note SET is_delete = 1, update_date = CASE WHEN COALESCE(update_date, 0) > ?1 THEN update_date ELSE ?1 END WHERE id = ?2",
            params![now, id],
        )
        .map_err(|e| crate::tr_fmt!("移入回收站失败: {}", "移入垃圾桶失敗: {}", "Failed to move note to Trash: {}", e))?;
    }
    remove_search_cache_note(db_path, id);
    Ok(true)
}

pub fn list_trashed_purge_hashes_at(db_path: &Path) -> Result<HashSet<String>, String> {
    let conn = open_store(db_path)?;
    let mut stmt = conn
        .prepare("SELECT hash FROM note_trash_purge_log")
        .map_err(|e| crate::tr_fmt!("查询回收站清理记录失败: {}", "查詢垃圾桶清理紀錄失敗: {}", "Failed to query trash purge records: {}", e))?;
    let rows = stmt
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(|e| crate::tr_fmt!("读取回收站清理记录失败: {}", "讀取垃圾桶清理紀錄失敗: {}", "Failed to read trash purge records: {}", e))?;
    let mut out = HashSet::new();
    for h in rows.flatten() {
        let clean = h.trim();
        if !clean.is_empty() {
            out.insert(clean.to_string());
        }
    }
    Ok(out)
}

pub fn clear_trashed_purge_hashes_at(db_path: &Path, hashes: &[String]) -> Result<(), String> {
    if hashes.is_empty() {
        return Ok(());
    }
    let mut conn = open_store(db_path)?;
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| crate::tr_fmt!("开启清理回收站日志事务失败: {}", "開啟清理垃圾桶日誌交易失敗: {}", "Failed to begin trash log cleanup transaction: {}", e))?;
    for h in hashes {
        let clean = h.trim();
        if !clean.is_empty() {
            let _ = tx.execute(
                "DELETE FROM note_trash_purge_log WHERE hash = ?1",
                params![clean],
            );
        }
    }
    tx.commit()
        .map_err(|e| crate::tr_fmt!("提交清理回收站日志事务失败: {}", "提交清理垃圾桶日誌交易失敗: {}", "Failed to commit trash log cleanup transaction: {}", e))?;
    Ok(())
}

fn normalize_trash_title(raw: &str) -> String {
    let t = raw.trim();
    if t.is_empty() || t == "无标题笔记" || t == "未命名笔记" || t == "無標題筆記" || t == "未命名筆記" || t.eq_ignore_ascii_case("untitled note") {
        String::new()
    } else {
        t.to_string()
    }
}

fn normalize_trash_body(raw: &str) -> String {
    raw.replace("\r\n", "\n").trim().to_string()
}

/// Permanently removes exact duplicate notes inside the Trash (`is_delete = 1`),
/// keeping the richest/newest copy for each normalized `(title, content)` pair.
/// Purged hashes are logged in `note_trash_purge_log` so cloud sync can propagate
/// the tombstones without tripping the active-note mass-delete safety guard.
pub fn dedup_trash_notes_at(db_path: &Path) -> Result<TrashDedupResult, String> {
    let mut conn = open_store(db_path)?;
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| crate::tr_fmt!("开启回收站去重事务失败: {}", "開啟垃圾桶去重交易失敗: {}", "Failed to begin trash deduplication transaction: {}", e))?;

    let rows: Vec<(i64, String, String, String)> = {
        let mut stmt = tx
            .prepare(
                "SELECT id, COALESCE(hash, ''), COALESCE(title, ''), COALESCE(content, '')
                 FROM note
                 WHERE COALESCE(is_delete, 0) = 1
                 ORDER BY
                   length(trim(COALESCE(content, ''))) DESC,
                   length(COALESCE(yjs_state_b64, '')) DESC,
                   COALESCE(update_date, 0) DESC,
                   COALESCE(create_date, 0) DESC,
                   id DESC",
            )
            .map_err(|e| crate::tr_fmt!("查询回收站笔记失败: {}", "查詢垃圾桶筆記失敗: {}", "Failed to query trashed notes: {}", e))?;
        let iter = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                ))
            })
            .map_err(|e| crate::tr_fmt!("读取回收站笔记失败: {}", "讀取垃圾桶筆記失敗: {}", "Failed to read trashed notes: {}", e))?;
        iter.filter_map(Result::ok).collect()
    };

    let mut seen: HashSet<(String, String)> = HashSet::new();
    let mut removed_ids: Vec<i64> = Vec::new();
    let mut removed_hashes: Vec<String> = Vec::new();
    let now = now_ms();

    for (id, hash, title, content) in rows {
        let key = (normalize_trash_title(&title), normalize_trash_body(&content));
        if seen.insert(key) {
            continue;
        }
        let clean_hash = hash.trim().to_string();
        if !clean_hash.is_empty() {
            let _ = tx.execute(
                "INSERT OR REPLACE INTO note_trash_purge_log (hash, purged_at) VALUES (?1, ?2)",
                params![clean_hash, now],
            );
            let _ = tx.execute(
                "DELETE FROM note_visits WHERE node_hash = ?1",
                params![clean_hash],
            );
            removed_hashes.push(clean_hash);
        }
        let _ = tx.execute("DELETE FROM note_image_config WHERE note_id = ?1", params![id]);
        tx.execute("DELETE FROM note WHERE id = ?1", params![id])
            .map_err(|e| crate::tr_fmt!("删除回收站重复笔记失败: {}", "刪除垃圾桶重複筆記失敗: {}", "Failed to remove duplicate trashed notes: {}", e))?;
        removed_ids.push(id);
    }

    tx.commit()
        .map_err(|e| crate::tr_fmt!("提交回收站去重事务失败: {}", "提交垃圾桶去重交易失敗: {}", "Failed to commit trash deduplication transaction: {}", e))?;

    for id in &removed_ids {
        remove_search_cache_note(db_path, *id);
    }

    Ok(TrashDedupResult {
        removed_count: removed_ids.len(),
        removed_ids,
        removed_hashes,
    })
}

/// Internal-only cloud recovery helper: restores a local note's `hash` back to its canonical
/// cloud hash when a legacy bug mutated `note.hash` in-place. Refuses to collide with an
/// already-existing canonical row so `idx_note_hash_unique` is always preserved.
pub fn restore_note_hash_for_cloud_recovery_at(
    db_path: &Path,
    id: i64,
    canonical_hash: &str,
) -> Result<bool, String> {
    let clean = canonical_hash.trim();
    if clean.is_empty() {
        return Ok(false);
    }
    let mut conn = open_store(db_path)?;
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| crate::tr_fmt!("开启笔记 hash 恢复事务失败: {}", "開啟筆記 hash 復原交易失敗: {}", "Failed to begin note hash restore transaction: {}", e))?;

    let conflict_id: Option<i64> = tx
        .query_row(
            "SELECT id FROM note WHERE hash = ?1 LIMIT 1",
            params![clean],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| crate::tr_fmt!("检查目标 hash 冲突失败: {}", "檢查目標 hash 衝突失敗: {}", "Failed to check target hash conflict: {}", e))?;
    if let Some(existing_id) = conflict_id {
        if existing_id != id {
            return Ok(false);
        }
        return Ok(true);
    }

    let changed = tx
        .execute("UPDATE note SET hash = ?1 WHERE id = ?2", params![clean, id])
        .map_err(|e| crate::tr_fmt!("恢复笔记 hash 失败: {}", "復原筆記 hash 失敗: {}", "Failed to restore note hash: {}", e))?;
    tx.commit()
        .map_err(|e| crate::tr_fmt!("提交笔记 hash 恢复事务失败: {}", "提交筆記 hash 復原交易失敗: {}", "Failed to commit note hash restore transaction: {}", e))?;

    if changed > 0 {
        invalidate_search_cache(db_path);
    }
    Ok(changed > 0)
}

/// Internal-only cloud recovery helper: migrates `note_image_config` references from an
/// exact byte-for-byte duplicate orphan note into its canonical cloud-hash sibling and deletes
/// the duplicate orphan row.
pub fn merge_duplicate_orphan_note_into_canonical_at(
    db_path: &Path,
    orphan_id: i64,
    canonical_id: i64,
) -> Result<bool, String> {
    if orphan_id == canonical_id {
        return Ok(false);
    }
    let mut conn = open_store(db_path)?;
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(|e| crate::tr_fmt!("开启去重合并事务失败: {}", "開啟去重合併交易失敗: {}", "Failed to begin dedup merge transaction: {}", e))?;

    let _ = tx.execute(
        "UPDATE note_image_config SET note_id = ?1 WHERE note_id = ?2",
        params![canonical_id, orphan_id],
    );
    let deleted = tx
        .execute("DELETE FROM note WHERE id = ?1", params![orphan_id])
        .map_err(|e| crate::tr_fmt!("清理重复副本失败: {}", "清理重複副本失敗: {}", "Failed to clean up duplicate copies: {}", e))?;
    tx.commit()
        .map_err(|e| crate::tr_fmt!("提交去重合并事务失败: {}", "提交去重合併交易失敗: {}", "Failed to commit dedup merge transaction: {}", e))?;

    if deleted > 0 {
        remove_search_cache_note(db_path, orphan_id);
    }
    Ok(deleted > 0)
}

// ==================== Files CRUD (metadata in SQLite + binary in note_assets/) ====================

pub fn get_all_file_summaries_at(db_path: &Path) -> Result<Vec<NoteFileDto>, String> {
    let conn = open_store(db_path)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, name, mime, size, last_modified, hash, url, is_temp, is_delete, create_date, update_date
             FROM note_file ORDER BY id ASC",
        )
        .map_err(|e| crate::tr_fmt!("查询笔记文件摘要失败: {}", "查詢筆記檔案摘要失敗: {}", "Failed to query note file summaries: {}", e))?;

    let rows = stmt
        .query_map([], |r| {
            let url: Option<String> = r.get("url")?;
            let is_temp: i64 = r.get::<_, Option<i64>>("is_temp")?.unwrap_or(0);
            let is_del: i64 = r.get::<_, Option<i64>>("is_delete")?.unwrap_or(0);
            Ok(NoteFileDto {
                id: r.get("id")?,
                name: r.get::<_, Option<String>>("name")?.unwrap_or_default(),
                mime: r
                    .get::<_, Option<String>>("mime")?
                    .unwrap_or_else(|| "application/octet-stream".to_string()),
                size: r.get::<_, Option<i64>>("size")?.unwrap_or(0),
                last_modified: r.get::<_, Option<i64>>("last_modified")?.unwrap_or(0),
                hash: r.get::<_, Option<String>>("hash")?.unwrap_or_default(),
                url: url.filter(|s| !s.is_empty()),
                base64: None,
                is_temp: Some(is_temp != 0),
                is_delete: Some(is_del != 0),
                create_date: r.get::<_, Option<i64>>("create_date")?.unwrap_or(0),
                update_date: r.get::<_, Option<i64>>("update_date")?.unwrap_or(0),
            })
        })
        .map_err(|e| crate::tr_fmt!("遍历笔记文件摘要失败: {}", "遍歷筆記檔案摘要失敗: {}", "Failed to iterate note file summaries: {}", e))?;

    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| crate::tr_fmt!("解析笔记文件摘要失败: {}", "解析筆記檔案摘要失敗: {}", "Failed to parse note file summary: {}", e))?);
    }
    Ok(out)
}

pub fn read_file_raw_bytes_at(
    db_path: &Path,
    assets_dir: &Path,
    id: i64,
) -> Result<Option<Vec<u8>>, String> {
    let conn = open_store(db_path)?;
    let asset_file: Option<String> = conn
        .query_row(
            "SELECT asset_file FROM note_file WHERE id = ?1",
            params![id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| crate::tr_fmt!("查询附件文件名失败: {}", "查詢附件檔案名稱失敗: {}", "Failed to query attachment filename: {}", e))?;
    let Some(name) = asset_file.filter(|s| !s.trim().is_empty()) else {
        return Ok(None);
    };
    app_db::read_asset_bytes(assets_dir, &name).map(Some)
}

lazy_static! {
    /// Tracks DB paths whose schema has already been verified in this process so hot queries
    /// never re-execute DDL (`CREATE TABLE` / `ALTER TABLE`) and never contend on SQLite write locks.
    static ref SCHEMA_VERIFIED_PATHS: RwLock<HashSet<PathBuf>> = RwLock::new(HashSet::new());
    /// Lock-free (read-heavy) hash -> (asset_file, mime) cache so `racoon-asset://` on macOS
    /// serves images straight from `note_assets/` without opening SQLite on the Cocoa main thread.
    static ref FILE_META_CACHE: RwLock<HashMap<String, (String, String)>> =
        RwLock::new(HashMap::new());
    /// Bounded RAM cache for downscaled sidebar thumbnails (key = file hash, value = (bytes, mime)).
    /// Capped at 256 entries (~1–2 MB total) and immediately wiped on app lock via `clear_asset_caches()`.
    static ref THUMB_RAM_CACHE: RwLock<HashMap<String, (Vec<u8>, String)>> =
        RwLock::new(HashMap::new());
    /// Bounded RAM LRU cache for decrypted full note assets served via `racoon-asset://localhost/note/<hash>`.
    /// Eliminates repeat disk reads & XChaCha20-Poly1305 decryption on the Cocoa main thread when opening
    /// lightbox, switching back to recent notes, or running Vision OCR. Wiped immediately on app lock.
    static ref NOTE_ASSET_RAM_CACHE: std::sync::Mutex<NoteAssetRamLru> =
        std::sync::Mutex::new(NoteAssetRamLru::default());
    /// Deduplicates background thumbnail generation so concurrent requests never decode the same image twice.
    static ref THUMB_IN_FLIGHT: std::sync::Mutex<HashSet<String>> =
        std::sync::Mutex::new(HashSet::new());
}

const THUMB_RAM_CACHE_MAX: usize = 256;
const THUMB_MAX_DIM: u32 = 160;
const NOTE_ASSET_RAM_MAX_ENTRIES: usize = 12;
const NOTE_ASSET_RAM_MAX_BYTES: usize = 48 * 1024 * 1024;
const NOTE_ASSET_RAM_MAX_SINGLE_BYTES: usize = 24 * 1024 * 1024;

#[derive(Default)]
struct NoteAssetRamLru {
    entries: HashMap<String, (Vec<u8>, String)>,
    order: std::collections::VecDeque<String>,
    total_bytes: usize,
}

impl NoteAssetRamLru {
    fn get(&mut self, hash: &str) -> Option<(Vec<u8>, String)> {
        let hit = self.entries.get(hash).cloned()?;
        if let Some(pos) = self.order.iter().position(|k| k == hash) {
            self.order.remove(pos);
        }
        self.order.push_back(hash.to_string());
        Some(hit)
    }

    fn put(&mut self, hash: &str, bytes: Vec<u8>, mime: String) {
        let len = bytes.len();
        if len == 0 || len > NOTE_ASSET_RAM_MAX_SINGLE_BYTES {
            return;
        }
        if let Some((old, _)) = self.entries.remove(hash) {
            self.total_bytes = self.total_bytes.saturating_sub(old.len());
            if let Some(pos) = self.order.iter().position(|k| k == hash) {
                self.order.remove(pos);
            }
        }
        while (self.entries.len() >= NOTE_ASSET_RAM_MAX_ENTRIES
            || self.total_bytes.saturating_add(len) > NOTE_ASSET_RAM_MAX_BYTES)
            && !self.order.is_empty()
        {
            if let Some(oldest) = self.order.pop_front() {
                if let Some((evicted, _)) = self.entries.remove(&oldest) {
                    self.total_bytes = self.total_bytes.saturating_sub(evicted.len());
                }
            }
        }
        self.total_bytes = self.total_bytes.saturating_add(len);
        self.order.push_back(hash.to_string());
        self.entries.insert(hash.to_string(), (bytes, mime));
    }

    fn clear(&mut self) {
        self.entries.clear();
        self.order.clear();
        self.total_bytes = 0;
    }
}

pub fn clear_asset_caches() {
    if let Ok(mut guard) = SCHEMA_VERIFIED_PATHS.write() {
        guard.clear();
    }
    if let Ok(mut guard) = FILE_META_CACHE.write() {
        guard.clear();
    }
    if let Ok(mut guard) = THUMB_RAM_CACHE.write() {
        guard.clear();
    }
    if let Ok(mut guard) = NOTE_ASSET_RAM_CACHE.lock() {
        guard.clear();
    }
    if let Ok(mut inflight) = THUMB_IN_FLIGHT.lock() {
        inflight.clear();
    }
}

fn get_note_asset_ram_cache(hash: &str) -> Option<(Vec<u8>, String)> {
    NOTE_ASSET_RAM_CACHE.lock().ok()?.get(hash)
}

fn put_note_asset_ram_cache(hash: &str, bytes: Vec<u8>, mime: String) {
    if let Ok(mut guard) = NOTE_ASSET_RAM_CACHE.lock() {
        guard.put(hash, bytes, mime);
    }
}

fn put_thumb_ram_cache(hash: &str, bytes: Vec<u8>, mime: String) {
    if let Ok(mut guard) = THUMB_RAM_CACHE.write() {
        if guard.len() >= THUMB_RAM_CACHE_MAX && !guard.contains_key(hash) {
            if let Some(first_key) = guard.keys().next().cloned() {
                guard.remove(&first_key);
            }
        }
        guard.insert(hash.to_string(), (bytes, mime));
    }
}

fn is_valid_asset_hash(hash: &str) -> bool {
    !hash.is_empty()
        && hash.len() <= 256
        && !hash.contains("..")
        && hash
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_' || b == b'.')
}

fn thumb_cache_filename(hash: &str, is_png: bool) -> String {
    let safe: String = hash
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    if is_png {
        format!("th_{}.png", safe)
    } else {
        format!("th_{}.jpg", safe)
    }
}

/// Reads raw decrypted image bytes + MIME type by `note_file.hash`.
/// Fast path: hits in-memory `FILE_META_CACHE` (0 SQLite connections, 0 lock contention on Cocoa main thread).
/// Cache miss: performs a read-only indexed SELECT without DDL schema checks and populates cache.
pub fn read_file_bytes_by_hash_at(
    db_path: &Path,
    assets_dir: &Path,
    hash: &str,
) -> Result<Option<(Vec<u8>, String)>, String> {
    if !is_valid_asset_hash(hash) {
        return Ok(None);
    }

    let is_default_db = app_db::default_db_path()
        .map(|d| d == db_path)
        .unwrap_or(false);

    if is_default_db {
        if let Some(hit) = get_note_asset_ram_cache(hash) {
            return Ok(Some(hit));
        }
        if let Ok(guard) = FILE_META_CACHE.read() {
            if let Some((asset_file, mime)) = guard.get(hash) {
                if !asset_file.trim().is_empty() {
                    if let Ok(bytes) = app_db::read_asset_bytes(assets_dir, asset_file) {
                        put_note_asset_ram_cache(hash, bytes.clone(), mime.clone());
                        return Ok(Some((bytes, mime.clone())));
                    }
                }
            }
        }
    }

    let conn = app_db::open_app_db_at(db_path)?;
    let row: Option<(String, String)> = conn
        .query_row(
            "SELECT asset_file, mime FROM note_file
             WHERE hash = ?1 AND COALESCE(is_delete, 0) = 0
             ORDER BY id DESC LIMIT 1",
            params![hash],
            |r| {
                Ok((
                    r.get::<_, Option<String>>(0)?.unwrap_or_default(),
                    r.get::<_, Option<String>>(1)?
                        .unwrap_or_else(|| "application/octet-stream".to_string()),
                ))
            },
        )
        .optional()
        .map_err(|e| crate::tr_fmt!("按 hash 查询附件失败: {}", "按 hash 查詢附件失敗: {}", "Failed to query attachment by hash: {}", e))?;

    let Some((asset_file, mime)) = row else {
        return Ok(None);
    };
    if asset_file.trim().is_empty() {
        return Ok(None);
    }
    if is_default_db {
        if let Ok(mut guard) = FILE_META_CACHE.write() {
            guard.insert(hash.to_string(), (asset_file.clone(), mime.clone()));
        }
    }
    let bytes = app_db::read_asset_bytes(assets_dir, &asset_file)?;
    if is_default_db {
        put_note_asset_ram_cache(hash, bytes.clone(), mime.clone());
    }
    Ok(Some((bytes, mime)))
}

pub fn read_file_bytes_by_hash(hash: &str) -> Result<Option<(Vec<u8>, String)>, String> {
    read_file_bytes_by_hash_at(&app_db::default_db_path()?, &app_db::note_assets_dir()?, hash)
}

/// Serves a lightweight 160px downscaled thumbnail for the note sidebar:
/// 1. RAM LRU hit (<0.01ms)
/// 2. Encrypted `note_thumbs/` disk hit (<0.1ms)
/// 3. Miss: spawns a background blocking task to decode/resize/persist (never stalls the macOS UI thread)
///    and immediately returns the original bytes on that first load.
pub fn read_note_thumb_bytes_by_hash(hash: &str) -> Result<Option<(Vec<u8>, String)>, String> {
    if !is_valid_asset_hash(hash) {
        return Ok(None);
    }
    if let Ok(guard) = THUMB_RAM_CACHE.read() {
        if let Some((bytes, mime)) = guard.get(hash) {
            return Ok(Some((bytes.clone(), mime.clone())));
        }
    }

    let thumbs_dir = app_db::note_thumbs_dir()?;
    let jpg_name = thumb_cache_filename(hash, false);
    if app_db::asset_exists(&thumbs_dir, &jpg_name) {
        if let Ok(bytes) = app_db::read_asset_bytes(&thumbs_dir, &jpg_name) {
            put_thumb_ram_cache(hash, bytes.clone(), "image/jpeg".to_string());
            return Ok(Some((bytes, "image/jpeg".to_string())));
        }
    }
    let png_name = thumb_cache_filename(hash, true);
    if app_db::asset_exists(&thumbs_dir, &png_name) {
        if let Ok(bytes) = app_db::read_asset_bytes(&thumbs_dir, &png_name) {
            put_thumb_ram_cache(hash, bytes.clone(), "image/png".to_string());
            return Ok(Some((bytes, "image/png".to_string())));
        }
    }

    let Some((raw_bytes, mime)) = read_file_bytes_by_hash(hash)? else {
        return Ok(None);
    };

    // Small images (< 32 KB) or vector/animated formats (SVG/GIF) need no transcoding.
    let lower_mime = mime.to_ascii_lowercase();
    let skip_resize = raw_bytes.len() <= 32 * 1024
        || lower_mime.contains("svg")
        || lower_mime.contains("gif");
    if skip_resize {
        put_thumb_ram_cache(hash, raw_bytes.clone(), mime.clone());
        return Ok(Some((raw_bytes, mime)));
    }

    // Spawn off-main-thread thumbnail generation so subsequent loads are ~4 KB & <0.05 ms.
    let should_spawn = THUMB_IN_FLIGHT
        .lock()
        .map(|mut set| set.insert(hash.to_string()))
        .unwrap_or(false);
    if should_spawn {
        let hash_owned = hash.to_string();
        let bytes_for_bg = raw_bytes.clone();
        let keep_alpha = lower_mime.contains("png") || lower_mime.contains("webp");
        tauri::async_runtime::spawn_blocking(move || {
            if let Ok(decoded) = image::load_from_memory(&bytes_for_bg) {
                let thumb = decoded.thumbnail(THUMB_MAX_DIM, THUMB_MAX_DIM);
                let mut out = Vec::new();
                let (encoded_ok, out_mime, out_name) = if keep_alpha {
                    let ok = thumb
                        .write_to(&mut std::io::Cursor::new(&mut out), image::ImageFormat::Png)
                        .is_ok();
                    (ok, "image/png".to_string(), thumb_cache_filename(&hash_owned, true))
                } else {
                    let ok = thumb
                        .to_rgb8()
                        .write_to(&mut std::io::Cursor::new(&mut out), image::ImageFormat::Jpeg)
                        .is_ok();
                    (ok, "image/jpeg".to_string(), thumb_cache_filename(&hash_owned, false))
                };
                if encoded_ok && !out.is_empty() {
                    let _ = app_db::write_asset_bytes(&thumbs_dir, &out_name, &out);
                    put_thumb_ram_cache(&hash_owned, out, out_mime);
                }
            }
            if let Ok(mut set) = THUMB_IN_FLIGHT.lock() {
                set.remove(&hash_owned);
            }
        });
    }

    Ok(Some((raw_bytes, mime)))
}

pub fn get_all_files_at(
    db_path: &Path,
    assets_dir: &Path,
    hashes: Option<Vec<String>>,
) -> Result<Vec<NoteFileDto>, String> {
    let conn = open_store(db_path)?;
    if let Some(hash_list) = hashes {
        // Deduplicate and query directly via `idx_note_file_hash` instead of scanning all rows!
        let unique: Vec<String> = {
            let mut seen = HashSet::new();
            hash_list
                .into_iter()
                .filter(|h| !h.is_empty() && seen.insert(h.clone()))
                .collect()
        };
        if unique.is_empty() {
            return Ok(Vec::new());
        }
        let mut out = Vec::new();
        for chunk in unique.chunks(200) {
            let placeholders = (1..=chunk.len())
                .map(|i| format!("?{}", i))
                .collect::<Vec<_>>()
                .join(", ");
            let sql = format!(
                "SELECT id, name, mime, size, last_modified, hash, url, asset_file, is_temp, is_delete, create_date, update_date
                 FROM note_file WHERE hash IN ({}) ORDER BY id ASC",
                placeholders
            );
            let mut stmt = conn
                .prepare(&sql)
                .map_err(|e| crate::tr_fmt!("按 hash 批量查询笔记文件失败: {}", "按 hash 批次查詢筆記檔案失敗: {}", "Failed to batch-query note files by hash: {}", e))?;
            let params_iter = rusqlite::params_from_iter(chunk.iter());
            let rows = stmt
                .query_map(params_iter, |r| row_to_file(r, assets_dir))
                .map_err(|e| crate::tr_fmt!("遍历笔记文件失败: {}", "遍歷筆記檔案失敗: {}", "Failed to iterate note files: {}", e))?;
            for row in rows {
                out.push(row.map_err(|e| crate::tr_fmt!("解析笔记文件失败: {}", "解析筆記檔案失敗: {}", "Failed to parse note file: {}", e))?);
            }
        }
        return Ok(out);
    }

    let mut stmt = conn
        .prepare(
            "SELECT id, name, mime, size, last_modified, hash, url, asset_file, is_temp, is_delete, create_date, update_date
             FROM note_file ORDER BY id ASC",
        )
        .map_err(|e| crate::tr_fmt!("查询笔记文件失败: {}", "查詢筆記檔案失敗: {}", "Failed to query note files: {}", e))?;

    let rows = stmt
        .query_map([], |r| row_to_file(r, assets_dir))
        .map_err(|e| crate::tr_fmt!("遍历笔记文件失败: {}", "遍歷筆記檔案失敗: {}", "Failed to iterate note files: {}", e))?;

    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| crate::tr_fmt!("解析笔记文件失败: {}", "解析筆記檔案失敗: {}", "Failed to parse note file: {}", e))?);
    }
    Ok(out)
}

pub fn get_file_at(
    db_path: &Path,
    assets_dir: &Path,
    id: i64,
) -> Result<Option<NoteFileDto>, String> {
    let conn = open_store(db_path)?;
    conn.query_row(
        "SELECT id, name, mime, size, last_modified, hash, url, asset_file, is_temp, is_delete, create_date, update_date
         FROM note_file WHERE id = ?1",
        params![id],
        |r| row_to_file(r, assets_dir),
    )
    .optional()
    .map_err(|e| crate::tr_fmt!("查询单个笔记文件失败: {}", "查詢單個筆記檔案失敗: {}", "Failed to query note file: {}", e))
}

pub fn add_file_at(
    db_path: &Path,
    assets_dir: &Path,
    payload: NoteFileDto,
) -> Result<NoteFileDto, String> {
    let conn = open_store(db_path)?;
    let is_temp = if payload.is_temp.unwrap_or(false) { 1i64 } else { 0i64 };
    let is_del = if payload.is_delete.unwrap_or(false) { 1i64 } else { 0i64 };
    let now = now_ms();
    let create_date = if payload.create_date > 0 { payload.create_date } else { now };
    let update_date = if payload.update_date > 0 { payload.update_date } else { create_date };
    let mime = if payload.mime.trim().is_empty() {
        "application/octet-stream".to_string()
    } else {
        payload.mime.clone()
    };

    let decoded_bytes = match payload.base64.as_deref() {
        Some(b64) if !b64.is_empty() => {
            let clean = b64.split(',').last().unwrap_or(b64);
            Some(BASE64.decode(clean).map_err(|e| crate::tr_fmt!("解码图片 base64 失败: {}", "解碼圖片 base64 失敗: {}", "Failed to decode image base64: {}", e))?)
        }
        _ => None,
    };
    let size = decoded_bytes
        .as_ref()
        .map(|b| b.len() as i64)
        .unwrap_or(payload.size);

    let id = if let Some(explicit_id) = payload.id {
        conn.execute(
            "INSERT OR REPLACE INTO note_file (id, name, mime, size, last_modified, hash, url, asset_file, is_temp, is_delete, create_date, update_date)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, '', ?8, ?9, ?10, ?11)",
            params![
                explicit_id,
                payload.name,
                mime,
                size,
                payload.last_modified,
                payload.hash,
                payload.url.as_deref().unwrap_or(""),
                is_temp,
                is_del,
                create_date,
                update_date,
            ],
        )
        .map_err(|e| crate::tr_fmt!("写入笔记文件记录失败: {}", "寫入筆記檔案紀錄失敗: {}", "Failed to write note file record: {}", e))?;
        explicit_id
    } else {
        let clean_file_hash = payload.hash.trim();
        let existing_file_id: Option<i64> = if !clean_file_hash.is_empty() {
            conn.query_row(
                "SELECT id FROM note_file WHERE lower(hash) = lower(?1) AND is_delete = 0 ORDER BY id ASC LIMIT 1",
                params![clean_file_hash],
                |r| r.get::<_, i64>(0),
            )
            .optional()
            .unwrap_or(None)
        } else {
            None
        };

        if let Some(eid) = existing_file_id {
            eid
        } else {
            conn.execute(
                "INSERT INTO note_file (name, mime, size, last_modified, hash, url, asset_file, is_temp, is_delete, create_date, update_date)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, '', ?7, ?8, ?9, ?10)",
                params![
                    payload.name,
                    mime,
                    size,
                    payload.last_modified,
                    payload.hash,
                    payload.url.as_deref().unwrap_or(""),
                    is_temp,
                    is_del,
                    create_date,
                    update_date,
                ],
            )
            .map_err(|e| crate::tr_fmt!("新建笔记文件记录失败: {}", "新建筆記檔案紀錄失敗: {}", "Failed to create note file record: {}", e))?;
            conn.last_insert_rowid()
        }
    };

    if let Some(bytes) = decoded_bytes {
        let asset_name = note_asset_filename(id, &payload.hash);
        app_db::write_asset_bytes(assets_dir, &asset_name, &bytes)?;
        conn.execute(
            "UPDATE note_file SET asset_file = ?1 WHERE id = ?2",
            params![asset_name, id],
        )
        .map_err(|e| crate::tr_fmt!("记录附件路径失败: {}", "記錄附件路徑失敗: {}", "Failed to record attachment path: {}", e))?;
        if !payload.hash.trim().is_empty() && app_db::default_db_path().map(|d| d == db_path).unwrap_or(false) {
            if let Ok(mut guard) = FILE_META_CACHE.write() {
                guard.insert(payload.hash.clone(), (asset_name, mime.clone()));
            }
            put_note_asset_ram_cache(&payload.hash, bytes, mime);
        }
    }

    get_file_at(db_path, assets_dir, id)?.ok_or_else(|| crate::tr!("保存笔记文件后回读失败", "儲存筆記檔案後回讀失敗", "Failed to read back saved note file").to_string())
}

pub fn update_file_at(
    db_path: &Path,
    assets_dir: &Path,
    id: i64,
    patch: NoteFilePatchDto,
) -> Result<NoteFileDto, String> {
    let conn = open_store(db_path)?;
    let existing_row: Option<(String, String, i64, i64, String, String, String, i64, i64, i64)> =
        conn.query_row(
            "SELECT name, mime, size, last_modified, hash, url, asset_file, is_temp, is_delete, update_date
             FROM note_file WHERE id = ?1",
            params![id],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                    r.get(6)?,
                    r.get(7)?,
                    r.get(8)?,
                    r.get(9)?,
                ))
            },
        )
        .optional()
        .map_err(|e| crate::tr_fmt!("读取待更新文件失败: {}", "讀取待更新檔案失敗: {}", "Failed to read file for update: {}", e))?;

    let (old_name, old_mime, old_size, old_lm, old_hash, old_url, mut asset_file, old_temp, old_del, old_upd) =
        existing_row.ok_or_else(|| crate::tr_fmt!("文件记录不存在: {}", "檔案紀錄不存在: {}", "File record does not exist: {}", id))?;

    let name = patch.name.unwrap_or(old_name);
    let mime = patch.mime.unwrap_or(old_mime);
    let last_modified = patch.last_modified.unwrap_or(old_lm);
    let hash = patch.hash.unwrap_or(old_hash);
    let url = patch.url.unwrap_or(old_url);
    let is_temp = patch.is_temp.map(|b| if b { 1 } else { 0 }).unwrap_or(old_temp);
    let is_del = patch.is_delete.map(|b| if b { 1 } else { 0 }).unwrap_or(old_del);
    let update_date = patch.update_date.unwrap_or(old_upd);
    let mut size = patch.size.unwrap_or(old_size);

    if let Some(b64) = patch.base64.as_deref() {
        if !b64.is_empty() {
            let clean = b64.split(',').last().unwrap_or(b64);
            let bytes = BASE64.decode(clean).map_err(|e| crate::tr_fmt!("解码图片失败: {}", "解碼圖片失敗: {}", "Failed to decode image: {}", e))?;
            size = bytes.len() as i64;
            if asset_file.is_empty() {
                asset_file = note_asset_filename(id, &hash);
            }
            app_db::write_asset_bytes(assets_dir, &asset_file, &bytes)?;
        }
    }

    conn.execute(
        "UPDATE note_file
         SET name=?1, mime=?2, size=?3, last_modified=?4, hash=?5, url=?6, asset_file=?7, is_temp=?8, is_delete=?9, update_date=?10
         WHERE id=?11",
        params![name, mime, size, last_modified, hash, url, asset_file, is_temp, is_del, update_date, id],
    )
    .map_err(|e| crate::tr_fmt!("更新笔记文件失败: {}", "更新筆記檔案失敗: {}", "Failed to update note file: {}", e))?;

    get_file_at(db_path, assets_dir, id)?.ok_or_else(|| crate::tr!("更新文件后回读失败", "更新檔案後回讀失敗", "Failed to read back updated file").to_string())
}

pub fn delete_file_at(
    db_path: &Path,
    assets_dir: &Path,
    id: i64,
    hard: bool,
) -> Result<bool, String> {
    let conn = open_store(db_path)?;
    if hard {
        let asset_file: Option<String> = conn
            .query_row(
                "SELECT asset_file FROM note_file WHERE id = ?1",
                params![id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| crate::tr_fmt!("查询待删文件失败: {}", "查詢待刪檔案失敗: {}", "Failed to query file for deletion: {}", e))?;
        conn.execute("DELETE FROM note_file WHERE id = ?1", params![id])
            .map_err(|e| crate::tr_fmt!("删除文件记录失败: {}", "刪除檔案紀錄失敗: {}", "Failed to delete file record: {}", e))?;
        if let Some(af) = asset_file {
            if !af.is_empty() {
                app_db::delete_asset_file(assets_dir, &af);
            }
        }
    } else {
        conn.execute(
            "UPDATE note_file SET is_delete = 1 WHERE id = ?1",
            params![id],
        )
        .map_err(|e| crate::tr_fmt!("标记删除文件失败: {}", "標記刪除檔案失敗: {}", "Failed to mark file as deleted: {}", e))?;
    }
    Ok(true)
}

// ==================== Image Configs CRUD ====================

pub fn get_all_image_configs_at(db_path: &Path) -> Result<Vec<ImageConfigDto>, String> {
    let conn = open_store(db_path)?;
    let mut stmt = conn
        .prepare("SELECT id, note_id, hash, create_date, width, height FROM note_image_config ORDER BY id ASC")
        .map_err(|e| crate::tr_fmt!("查询图片配置失败: {}", "查詢圖片設定失敗: {}", "Failed to query image configs: {}", e))?;
    let rows = stmt
        .query_map([], |r| {
            Ok(ImageConfigDto {
                id: r.get(0)?,
                note_id: r.get(1)?,
                hash: r.get(2)?,
                create_date: r.get(3)?,
                width: r.get(4)?,
                height: r.get(5)?,
            })
        })
        .map_err(|e| crate::tr_fmt!("遍历图片配置失败: {}", "遍歷圖片設定失敗: {}", "Failed to iterate image configs: {}", e))?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| crate::tr_fmt!("解析图片配置失败: {}", "解析圖片設定失敗: {}", "Failed to parse image config: {}", e))?);
    }
    Ok(out)
}

pub fn get_image_config_at(db_path: &Path, id: i64) -> Result<Option<ImageConfigDto>, String> {
    let conn = open_store(db_path)?;
    conn.query_row(
        "SELECT id, note_id, hash, create_date, width, height FROM note_image_config WHERE id = ?1",
        params![id],
        |r| {
            Ok(ImageConfigDto {
                id: r.get(0)?,
                note_id: r.get(1)?,
                hash: r.get(2)?,
                create_date: r.get(3)?,
                width: r.get(4)?,
                height: r.get(5)?,
            })
        },
    )
    .optional()
    .map_err(|e| crate::tr_fmt!("查询单个图片配置失败: {}", "查詢單個圖片設定失敗: {}", "Failed to query image config: {}", e))
}

pub fn add_image_config_at(db_path: &Path, payload: ImageConfigDto) -> Result<ImageConfigDto, String> {
    let conn = open_store(db_path)?;
    let cd = if payload.create_date > 0 { payload.create_date } else { now_ms() };
    let id = if let Some(explicit_id) = payload.id {
        conn.execute(
            "INSERT OR REPLACE INTO note_image_config (id, note_id, hash, create_date, width, height)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![explicit_id, payload.note_id, payload.hash, cd, payload.width, payload.height],
        )
        .map_err(|e| crate::tr_fmt!("写入图片配置失败: {}", "寫入圖片設定失敗: {}", "Failed to write image config: {}", e))?;
        explicit_id
    } else {
        conn.execute(
            "INSERT INTO note_image_config (note_id, hash, create_date, width, height)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![payload.note_id, payload.hash, cd, payload.width, payload.height],
        )
        .map_err(|e| crate::tr_fmt!("新增图片配置失败: {}", "新增圖片設定失敗: {}", "Failed to create image config: {}", e))?;
        conn.last_insert_rowid()
    };
    get_image_config_at(db_path, id)?.ok_or_else(|| crate::tr!("写入图片配置后回读失败", "寫入圖片設定後回讀失敗", "Failed to read back saved image config").to_string())
}

pub fn update_image_config_at(
    db_path: &Path,
    id: i64,
    patch: ImageConfigPatchDto,
) -> Result<ImageConfigDto, String> {
    let conn = open_store(db_path)?;
    let existing = get_image_config_at(db_path, id)?
        .ok_or_else(|| crate::tr_fmt!("图片配置不存在: {}", "圖片設定不存在: {}", "Image config does not exist: {}", id))?;
    conn.execute(
        "UPDATE note_image_config SET note_id=?1, hash=?2, create_date=?3, width=?4, height=?5 WHERE id=?6",
        params![
            patch.note_id.unwrap_or(existing.note_id),
            patch.hash.unwrap_or(existing.hash),
            patch.create_date.unwrap_or(existing.create_date),
            patch.width.unwrap_or(existing.width),
            patch.height.unwrap_or(existing.height),
            id
        ],
    )
    .map_err(|e| crate::tr_fmt!("更新图片配置失败: {}", "更新圖片設定失敗: {}", "Failed to update image config: {}", e))?;
    get_image_config_at(db_path, id)?.ok_or_else(|| crate::tr!("更新图片配置后回读失败", "更新圖片設定後回讀失敗", "Failed to read back updated image config").to_string())
}

pub fn delete_image_config_at(db_path: &Path, id: i64) -> Result<bool, String> {
    let conn = open_store(db_path)?;
    conn.execute("DELETE FROM note_image_config WHERE id = ?1", params![id])
        .map_err(|e| crate::tr_fmt!("删除图片配置失败: {}", "刪除圖片設定失敗: {}", "Failed to delete image config: {}", e))?;
    Ok(true)
}

// ==================== Visits CRUD ====================

pub fn get_all_visits_at(db_path: &Path) -> Result<Vec<NoteVisitDto>, String> {
    let conn = open_store(db_path)?;
    let mut stmt = conn
        .prepare("SELECT id, node_hash, count, update_date FROM note_visits ORDER BY id ASC")
        .map_err(|e| crate::tr_fmt!("查询访问记录失败: {}", "查詢造訪紀錄失敗: {}", "Failed to query visit records: {}", e))?;
    let rows = stmt
        .query_map([], |r| {
            Ok(NoteVisitDto {
                id: r.get(0)?,
                node_hash: r.get(1)?,
                count: r.get(2)?,
                update_date: r.get(3)?,
            })
        })
        .map_err(|e| crate::tr_fmt!("遍历访问记录失败: {}", "遍歷造訪紀錄失敗: {}", "Failed to iterate visit records: {}", e))?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| crate::tr_fmt!("解析访问记录失败: {}", "解析造訪紀錄失敗: {}", "Failed to parse visit record: {}", e))?);
    }
    Ok(out)
}

pub fn get_visit_at(db_path: &Path, id: i64) -> Result<Option<NoteVisitDto>, String> {
    let conn = open_store(db_path)?;
    conn.query_row(
        "SELECT id, node_hash, count, update_date FROM note_visits WHERE id = ?1",
        params![id],
        |r| {
            Ok(NoteVisitDto {
                id: r.get(0)?,
                node_hash: r.get(1)?,
                count: r.get(2)?,
                update_date: r.get(3)?,
            })
        },
    )
    .optional()
    .map_err(|e| crate::tr_fmt!("查询单条访问记录失败: {}", "查詢單條造訪紀錄失敗: {}", "Failed to query visit record: {}", e))
}

pub fn add_visit_at(db_path: &Path, payload: NoteVisitDto) -> Result<NoteVisitDto, String> {
    let conn = open_store(db_path)?;
    let upd = payload.update_date.unwrap_or_else(now_ms);
    let id = if let Some(explicit_id) = payload.id {
        conn.execute(
            "INSERT OR REPLACE INTO note_visits (id, node_hash, count, update_date) VALUES (?1, ?2, ?3, ?4)",
            params![explicit_id, payload.node_hash.as_deref().unwrap_or(""), payload.count, upd],
        )
        .map_err(|e| crate::tr_fmt!("写入访问记录失败: {}", "寫入造訪紀錄失敗: {}", "Failed to write visit record: {}", e))?;
        explicit_id
    } else {
        conn.execute(
            "INSERT INTO note_visits (node_hash, count, update_date) VALUES (?1, ?2, ?3)",
            params![payload.node_hash.as_deref().unwrap_or(""), payload.count, upd],
        )
        .map_err(|e| crate::tr_fmt!("新增访问记录失败: {}", "新增造訪紀錄失敗: {}", "Failed to create visit record: {}", e))?;
        conn.last_insert_rowid()
    };
    get_visit_at(db_path, id)?.ok_or_else(|| crate::tr!("写入访问记录后回读失败", "寫入造訪紀錄後回讀失敗", "Failed to read back saved visit record").to_string())
}

pub fn update_visit_at(
    db_path: &Path,
    id: i64,
    patch: NoteVisitPatchDto,
) -> Result<NoteVisitDto, String> {
    let conn = open_store(db_path)?;
    let existing = get_visit_at(db_path, id)?
        .ok_or_else(|| crate::tr_fmt!("访问记录不存在: {}", "造訪紀錄不存在: {}", "Visit record does not exist: {}", id))?;
    conn.execute(
        "UPDATE note_visits SET node_hash=?1, count=?2, update_date=?3 WHERE id=?4",
        params![
            patch.node_hash.or(existing.node_hash).unwrap_or_default(),
            patch.count.unwrap_or(existing.count),
            patch.update_date.or(existing.update_date).unwrap_or(0),
            id
        ],
    )
    .map_err(|e| crate::tr_fmt!("更新访问记录失败: {}", "更新造訪紀錄失敗: {}", "Failed to update visit record: {}", e))?;
    get_visit_at(db_path, id)?.ok_or_else(|| crate::tr!("更新访问记录后回读失败", "更新造訪紀錄後回讀失敗", "Failed to read back updated visit record").to_string())
}

pub fn delete_visit_at(db_path: &Path, id: i64) -> Result<bool, String> {
    let conn = open_store(db_path)?;
    conn.execute("DELETE FROM note_visits WHERE id = ?1", params![id])
        .map_err(|e| crate::tr_fmt!("删除访问记录失败: {}", "刪除造訪紀錄失敗: {}", "Failed to delete visit record: {}", e))?;
    Ok(true)
}

// ==================== Chunked Verified IDB -> SQLite Migration ====================

pub fn migrate_begin_at(db_path: &Path, assets_dir: &Path) -> Result<(), String> {
    // Backup current SQLite before replacing legacy mirror rows (restrict permissions + encrypt when key unlocked)
    if db_path.exists() {
        if let Some(parent) = db_path.parent() {
            let backup_dir = parent.join("migrations_backup");
            #[cfg(unix)]
            {
                use std::os::unix::fs::DirBuilderExt;
                let _ = fs::DirBuilder::new().recursive(true).mode(0o700).create(&backup_dir);
            }
            #[cfg(not(unix))]
            let _ = fs::create_dir_all(&backup_dir);

            let ts = now_ms();
            if let Some(asset_key) = app_db::current_asset_key() {
                if let Ok(raw) = fs::read(db_path) {
                    if let Ok(enc) = app_db::encrypt_asset_bytes_with_key(&asset_key, &raw) {
                        let dst = backup_dir.join(format!("pre_note_idb_migration_{ts}.sqlite3.rcne"));
                        let _ = fs::write(&dst, enc);
                        #[cfg(unix)]
                        {
                            use std::os::unix::fs::PermissionsExt;
                            let _ = fs::set_permissions(&dst, fs::Permissions::from_mode(0o600));
                        }
                    }
                }
            } else {
                let dst = backup_dir.join(format!("pre_note_idb_migration_{ts}.sqlite3"));
                if fs::copy(db_path, &dst).is_ok() {
                    #[cfg(unix)]
                    {
                        use std::os::unix::fs::PermissionsExt;
                        let _ = fs::set_permissions(&dst, fs::Permissions::from_mode(0o600));
                    }
                }
            }
        }
    }

    let conn = open_store(db_path)?;
    let already_migrated: bool = conn
        .query_row(
            "SELECT value FROM note_store_meta WHERE key = 'idb_migrated'",
            [],
            |r| r.get::<_, String>(0),
        )
        .optional()
        .map_err(|e| crate::tr_fmt!("检查迁移标志失败: {}", "檢查遷移標記失敗: {}", "Failed to check migration flag: {}", e))?
        .map(|v| v == "1")
        .unwrap_or(false);
    if already_migrated {
        return Err(crate::tr!("笔记数据已完成迁移，无需重复执行", "筆記資料已完成遷移，無需重複執行", "Note data has already been migrated").to_string());
    }

    // Clear old mirror rows / any prior aborted migration attempt
    conn.execute_batch(
        "DELETE FROM note;
         DELETE FROM note_file;
         DELETE FROM note_image_config;
         DELETE FROM note_visits;",
    )
    .map_err(|e| crate::tr_fmt!("准备迁移表失败: {}", "準備遷移資料表失敗: {}", "Failed to prepare migration tables: {}", e))?;
    let _ = fs::create_dir_all(assets_dir);
    invalidate_search_cache(db_path);
    Ok(())
}

pub fn migrate_notes_batch_at(db_path: &Path, notes: Vec<NoteDto>) -> Result<usize, String> {
    let mut conn = open_store(db_path)?;
    let tx = conn.transaction().map_err(|e| crate::tr_fmt!("开启笔记迁移事务失败: {}", "開啟筆記遷移交易失敗: {}", "Failed to begin note migration transaction: {}", e))?;
    let count = notes.len();
    {
        let mut stmt = tx
            .prepare(
                "INSERT OR REPLACE INTO note (id, title, content, content_hash, desc, hash, thumb_url, thumb_hash, unread, is_delete, create_date, update_date, last_visit_date)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            )
            .map_err(|e| crate::tr_fmt!("预编译笔记迁移 SQL 失败: {}", "預編譯筆記遷移 SQL 失敗: {}", "Failed to prepare note migration SQL: {}", e))?;
        for n in notes {
            let is_del = if n.is_delete.unwrap_or(false) { 1i64 } else { 0i64 };
            stmt.execute(params![
                n.id,
                n.title.as_deref().unwrap_or(""),
                n.content,
                n.content_hash.as_deref().unwrap_or(""),
                n.desc.as_deref().unwrap_or(""),
                n.hash.as_deref().unwrap_or(""),
                n.thumb_url.as_deref().unwrap_or(""),
                n.thumb_hash.as_deref().unwrap_or(""),
                n.unread.unwrap_or(0),
                is_del,
                n.create_date.unwrap_or(0),
                n.update_date.unwrap_or(0),
                n.last_visit_date.unwrap_or(0),
            ])
            .map_err(|e| crate::tr_fmt!("批量迁移笔记失败: {}", "批次遷移筆記失敗: {}", "Failed to batch-migrate notes: {}", e))?;
        }
    }
    tx.commit().map_err(|e| crate::tr_fmt!("提交笔记迁移事务失败: {}", "提交筆記遷移交易失敗: {}", "Failed to commit note migration transaction: {}", e))?;
    invalidate_search_cache(db_path);
    Ok(count)
}

pub fn migrate_file_one_at(
    db_path: &Path,
    assets_dir: &Path,
    file: NoteFileDto,
) -> Result<String, String> {
    let sha_hex = match file.base64.as_deref() {
        Some(b64) if !b64.is_empty() => {
            let clean = b64.split(',').last().unwrap_or(b64);
            let bytes = BASE64
                .decode(clean)
                .map_err(|e| crate::tr_fmt!("迁移文件 base64 解码失败: {}", "遷移檔案 base64 解碼失敗: {}", "Failed to decode migrated file base64: {}", e))?;
            let mut hasher = Sha256::new();
            hasher.update(&bytes);
            hex::encode(hasher.finalize())
        }
        _ => String::new(),
    };
    let _saved = add_file_at(db_path, assets_dir, file)?;
    Ok(sha_hex)
}

pub fn migrate_image_configs_batch_at(
    db_path: &Path,
    configs: Vec<ImageConfigDto>,
) -> Result<usize, String> {
    let mut conn = open_store(db_path)?;
    let tx = conn
        .transaction()
        .map_err(|e| crate::tr_fmt!("开启图片配置迁移事务失败: {}", "開啟圖片設定遷移交易失敗: {}", "Failed to begin image config migration transaction: {}", e))?;
    let count = configs.len();
    {
        let mut stmt = tx
            .prepare(
                "INSERT OR REPLACE INTO note_image_config (id, note_id, hash, create_date, width, height)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            )
            .map_err(|e| crate::tr_fmt!("预编译图片配置 SQL 失败: {}", "預編譯圖片設定 SQL 失敗: {}", "Failed to prepare image config SQL: {}", e))?;
        for c in configs {
            stmt.execute(params![
                c.id,
                c.note_id,
                c.hash,
                c.create_date,
                c.width,
                c.height
            ])
            .map_err(|e| crate::tr_fmt!("迁移图片配置失败: {}", "遷移圖片設定失敗: {}", "Failed to migrate image configs: {}", e))?;
        }
    }
    tx.commit().map_err(|e| crate::tr_fmt!("提交图片配置迁移失败: {}", "提交圖片設定遷移失敗: {}", "Failed to commit image config migration: {}", e))?;
    Ok(count)
}

pub fn migrate_visits_batch_at(
    db_path: &Path,
    visits: Vec<NoteVisitDto>,
) -> Result<usize, String> {
    let mut conn = open_store(db_path)?;
    let tx = conn
        .transaction()
        .map_err(|e| crate::tr_fmt!("开启访问记录迁移事务失败: {}", "開啟造訪紀錄遷移交易失敗: {}", "Failed to begin visit migration transaction: {}", e))?;
    let count = visits.len();
    {
        let mut stmt = tx
            .prepare(
                "INSERT OR REPLACE INTO note_visits (id, node_hash, count, update_date)
                 VALUES (?1, ?2, ?3, ?4)",
            )
            .map_err(|e| crate::tr_fmt!("预编译访问记录 SQL 失败: {}", "預編譯造訪紀錄 SQL 失敗: {}", "Failed to prepare visit migration SQL: {}", e))?;
        for v in visits {
            stmt.execute(params![
                v.id,
                v.node_hash.as_deref().unwrap_or(""),
                v.count,
                v.update_date.unwrap_or(0)
            ])
            .map_err(|e| crate::tr_fmt!("迁移访问记录失败: {}", "遷移造訪紀錄失敗: {}", "Failed to migrate visit records: {}", e))?;
        }
    }
    tx.commit().map_err(|e| crate::tr_fmt!("提交访问记录迁移失败: {}", "提交造訪紀錄遷移失敗: {}", "Failed to commit visit migration: {}", e))?;
    Ok(count)
}

pub fn migrate_commit_at(
    db_path: &Path,
    assets_dir: &Path,
    expected_notes: i64,
    expected_files: i64,
    expected_configs: i64,
    expected_visits: i64,
) -> Result<NoteStoreStatus, String> {
    let conn = open_store(db_path)?;
    let actual_notes: i64 = conn
        .query_row("SELECT COUNT(*) FROM note", [], |r| r.get(0))
        .map_err(|e| crate::tr_fmt!("校验笔记数量失败: {}", "校驗筆記數量失敗: {}", "Failed to verify note count: {}", e))?;
    let actual_files: i64 = conn
        .query_row("SELECT COUNT(*) FROM note_file", [], |r| r.get(0))
        .map_err(|e| crate::tr_fmt!("校验文件数量失败: {}", "校驗檔案數量失敗: {}", "Failed to verify file count: {}", e))?;
    let actual_configs: i64 = conn
        .query_row("SELECT COUNT(*) FROM note_image_config", [], |r| r.get(0))
        .map_err(|e| crate::tr_fmt!("校验图片配置数量失败: {}", "校驗圖片設定數量失敗: {}", "Failed to verify image config count: {}", e))?;
    let actual_visits: i64 = conn
        .query_row("SELECT COUNT(*) FROM note_visits", [], |r| r.get(0))
        .map_err(|e| crate::tr_fmt!("校验访问记录数量失败: {}", "校驗造訪紀錄數量失敗: {}", "Failed to verify visit count: {}", e))?;

    if actual_notes != expected_notes
        || actual_files != expected_files
        || actual_configs != expected_configs
        || actual_visits != expected_visits
    {
        return Err(crate::tr_fmt!(
            "迁移校验数量不一致: note({}/{}), file({}/{}), image_config({}/{}), visits({}/{})",
            "遷移校驗數量不一致: note({}/{}), file({}/{}), image_config({}/{}), visits({}/{})",
            "Migration count mismatch: note({}/{}), file({}/{}), image_config({}/{}), visits({}/{})",
            actual_notes,
            expected_notes,
            actual_files,
            expected_files,
            actual_configs,
            expected_configs,
            actual_visits,
            expected_visits
        ));
    }

    // Verify every non-empty asset file actually exists on disk
    let mut stmt = conn
        .prepare("SELECT asset_file FROM note_file WHERE asset_file != ''")
        .map_err(|e| crate::tr_fmt!("校验附件文件失败: {}", "校驗附件檔案失敗: {}", "Failed to verify attachment files: {}", e))?;
    let files = stmt
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(|e| crate::tr_fmt!("遍历附件校验失败: {}", "遍歷附件校驗失敗: {}", "Failed to iterate attachment verification: {}", e))?;
    for f in files {
        let name = f.map_err(|e| crate::tr_fmt!("读取附件名失败: {}", "讀取附件名稱失敗: {}", "Failed to read attachment filename: {}", e))?;
        if !app_db::asset_exists(assets_dir, &name) {
            return Err(crate::tr_fmt!("迁移校验失败：缺少附件文件 {}", "遷移校驗失敗：缺少附件檔案 {}", "Migration verification failed: missing attachment file {}", name));
        }
    }

    conn.execute(
        "INSERT OR REPLACE INTO note_store_meta (key, value) VALUES ('idb_migrated', '1')",
        [],
    )
    .map_err(|e| crate::tr_fmt!("写入迁移完成标志失败: {}", "寫入遷移完成標記失敗: {}", "Failed to write migration complete flag: {}", e))?;
    let _ = conn.execute(
        "INSERT OR REPLACE INTO note_store_meta (key, value) VALUES ('idb_migrated_at', ?1)",
        params![now_ms().to_string()],
    );

    invalidate_search_cache(db_path);
    get_status_at(db_path)
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct NoteSearchHit {
    pub id: i64,
    pub title: String,
    pub snippet: String,
    pub match_count: usize,
    pub title_matched: bool,
    pub update_date: i64,
    pub create_date: i64,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct NoteSearchResponse {
    pub total_notes: usize,
    pub total_matches: usize,
    pub hits: Vec<NoteSearchHit>,
}

const SEARCH_CACHE_IDLE_TTL_MS: i64 = 180_000; // 3 分钟无搜索自动释放内存

struct IndexedNote {
    id: i64,
    title: String,
    /// 仅当包含大写字母时才分配小写副本；纯中文/数字/小写文本复用 `title` 省一半内存
    title_lower: Option<String>,
    plain_content: String,
    /// 仅当包含大写字母时才分配小写副本；纯中文/数字/小写文本复用 `plain_content` 省一半内存
    plain_lower: Option<String>,
    update_date: i64,
    create_date: i64,
}

impl IndexedNote {
    #[inline]
    fn title_search(&self) -> &str {
        self.title_lower.as_deref().unwrap_or(&self.title)
    }

    #[inline]
    fn plain_search(&self) -> &str {
        self.plain_lower.as_deref().unwrap_or(&self.plain_content)
    }

    #[cfg(test)]
    fn approx_heap_bytes(&self) -> usize {
        self.title.capacity()
            + self.title_lower.as_ref().map_or(0, |s| s.capacity())
            + self.plain_content.capacity()
            + self.plain_lower.as_ref().map_or(0, |s| s.capacity())
    }
}

struct CachedSearchIndex {
    notes: Vec<IndexedNote>,
    last_used_ms: AtomicI64,
}

lazy_static! {
    static ref NOTE_SEARCH_CACHE: RwLock<HashMap<PathBuf, CachedSearchIndex>> =
        RwLock::new(HashMap::new());
}

static SEARCH_CACHE_REAPER_RUNNING: AtomicBool = AtomicBool::new(false);

fn lowercase_if_needed(s: &str) -> Option<String> {
    if !s.chars().any(|c| c.is_uppercase()) {
        return None;
    }
    let lowered = s.to_lowercase();
    if lowered == s {
        None
    } else {
        Some(lowered)
    }
}

fn evict_expired_search_cache_with_ttl(ttl_ms: i64) -> usize {
    let Ok(mut map) = NOTE_SEARCH_CACHE.write() else {
        return 0;
    };
    let before = map.len();
    let now = now_ms();
    map.retain(|_, entry| {
        now.saturating_sub(entry.last_used_ms.load(Ordering::Relaxed)) < ttl_ms
    });
    before.saturating_sub(map.len())
}

fn maybe_spawn_idle_reaper() {
    if SEARCH_CACHE_REAPER_RUNNING
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return;
    }
    let _ = std::thread::Builder::new()
        .name("note-search-cache-reaper".to_string())
        .spawn(|| loop {
            let sleep_ms = {
                let Ok(mut map) = NOTE_SEARCH_CACHE.write() else {
                    SEARCH_CACHE_REAPER_RUNNING.store(false, Ordering::Release);
                    return;
                };
                let now = now_ms();
                map.retain(|_, entry| {
                    now.saturating_sub(entry.last_used_ms.load(Ordering::Relaxed))
                        < SEARCH_CACHE_IDLE_TTL_MS
                });
                if map.is_empty() {
                    // 在持有写锁期间清零标志，确保并发新写入者必定能重新拉起回收线程
                    SEARCH_CACHE_REAPER_RUNNING.store(false, Ordering::Release);
                    return;
                }
                let mut min_rem = SEARCH_CACHE_IDLE_TTL_MS;
                for entry in map.values() {
                    let elapsed = now.saturating_sub(entry.last_used_ms.load(Ordering::Relaxed));
                    let rem = (SEARCH_CACHE_IDLE_TTL_MS - elapsed).max(50);
                    if rem < min_rem {
                        min_rem = rem;
                    }
                }
                min_rem as u64
            };
            std::thread::sleep(Duration::from_millis(sleep_ms));
        });
}

fn strip_markdown_fast(input: &str) -> String {
    let bytes = input.as_bytes();
    let len = bytes.len();
    let mut out = String::with_capacity(len.min(64 * 1024));
    let mut i = 0;
    let mut last_space = true;

    let push_space = |out: &mut String, last_space: &mut bool| {
        if !*last_space {
            out.push(' ');
            *last_space = true;
        }
    };

    while i < len {
        let b = bytes[i];

        // Markdown image: ![alt](url) -> omit completely (also skips huge inline data: URIs)
        if b == b'!' && i + 1 < len && bytes[i + 1] == b'[' {
            let bracket_end = (i + 2 + 256).min(len);
            if let Some(close_bracket_rel) =
                bytes[i + 2..bracket_end].iter().position(|&c| c == b']' || c == b'\n')
            {
                let close_bracket = i + 2 + close_bracket_rel;
                if bytes[close_bracket] == b']'
                    && close_bracket + 1 < len
                    && bytes[close_bracket + 1] == b'('
                {
                    if let Some(close_paren_rel) =
                        bytes[close_bracket + 2..].iter().position(|&c| c == b')' || c == b'\n')
                    {
                        let close_paren = close_bracket + 2 + close_paren_rel;
                        if bytes[close_paren] == b')' {
                            push_space(&mut out, &mut last_space);
                            i = close_paren + 1;
                            continue;
                        }
                    }
                }
            }
        }

        // Markdown link closing: ](url) -> drop the URL target while keeping link label
        if b == b']' && i + 1 < len && bytes[i + 1] == b'(' {
            let is_data_uri = bytes[i + 2..].starts_with(b"data:");
            let search_end = if is_data_uri { len } else { (i + 2 + 1024).min(len) };
            if let Some(close_paren_rel) =
                bytes[i + 2..search_end].iter().position(|&c| c == b')' || c == b'\n')
            {
                let close_paren = i + 2 + close_paren_rel;
                if bytes[close_paren] == b')' {
                    push_space(&mut out, &mut last_space);
                    i = close_paren + 1;
                    continue;
                }
            }
        }

        // HTML tag: <tag ...> / </tag> / <!-- ... -->
        if b == b'<' && i + 1 < len {
            let next = bytes[i + 1];
            if next.is_ascii_alphabetic() || next == b'/' || next == b'!' {
                let search_end = (i + 2 + 200).min(len);
                if let Some(close_gt_rel) =
                    bytes[i + 2..search_end].iter().position(|&c| c == b'>' || c == b'\n')
                {
                    let close_gt = i + 2 + close_gt_rel;
                    if bytes[close_gt] == b'>' {
                        push_space(&mut out, &mut last_space);
                        i = close_gt + 1;
                        continue;
                    }
                }
            }
        }

        // Blockquote marker `> ` after whitespace/line-break
        if b == b'>' && last_space && (i + 1 >= len || bytes[i + 1] == b' ' || bytes[i + 1] == b'\n') {
            i += 1;
            continue;
        }

        // Markdown formatting tokens
        if b == b'`' || b == b'#' || b == b'*' || b == b'~' {
            i += 1;
            continue;
        }

        // Opening '[' of a markdown link [label](url)
        if b == b'[' {
            let search_end = (i + 1 + 256).min(len);
            if let Some(close_bracket_rel) =
                bytes[i + 1..search_end].iter().position(|&c| c == b']' || c == b'\n')
            {
                let close_bracket = i + 1 + close_bracket_rel;
                if bytes[close_bracket] == b']'
                    && close_bracket + 1 < len
                    && bytes[close_bracket + 1] == b'('
                {
                    i += 1;
                    continue;
                }
            }
        }

        // Collapse ASCII whitespace
        if b == b' ' || b == b'\t' || b == b'\r' || b == b'\n' {
            push_space(&mut out, &mut last_space);
            i += 1;
            continue;
        }

        // Non-ASCII UTF-8 character
        if b >= 0x80 {
            if let Some(ch) = input[i..].chars().next() {
                if ch.is_whitespace() {
                    push_space(&mut out, &mut last_space);
                } else {
                    out.push(ch);
                    last_space = false;
                }
                i += ch.len_utf8();
            } else {
                break;
            }
            continue;
        }

        out.push(b as char);
        last_space = false;
        i += 1;
    }

    if out.ends_with(' ') {
        out.pop();
    }
    out
}

fn build_indexed_note(
    id: i64,
    title: String,
    content: &str,
    update_date: i64,
    create_date: i64,
) -> IndexedNote {
    let title_lower = lowercase_if_needed(&title);
    let plain_content = strip_markdown_fast(content);
    let plain_lower = lowercase_if_needed(&plain_content);
    IndexedNote {
        id,
        title,
        title_lower,
        plain_content,
        plain_lower,
        update_date,
        create_date,
    }
}

fn upsert_search_cache_note(db_path: &Path, note: &NoteDto) {
    let Some(id) = note.id else {
        return;
    };
    let Ok(mut map) = NOTE_SEARCH_CACHE.write() else {
        return;
    };
    let Some(cache) = map.get_mut(db_path) else {
        return;
    };
    let entries = &mut cache.notes;
    if note.is_delete.unwrap_or(false) {
        entries.retain(|e| e.id != id);
        return;
    }
    let indexed = build_indexed_note(
        id,
        note.title.clone().unwrap_or_default(),
        &note.content,
        note.update_date.unwrap_or(0),
        note.create_date.unwrap_or(0),
    );
    if let Some(slot) = entries.iter_mut().find(|e| e.id == id) {
        *slot = indexed;
    } else {
        entries.push(indexed);
    }
}

fn remove_search_cache_note(db_path: &Path, id: i64) {
    let Ok(mut map) = NOTE_SEARCH_CACHE.write() else {
        return;
    };
    if let Some(cache) = map.get_mut(db_path) {
        cache.notes.retain(|e| e.id != id);
    }
}

pub fn invalidate_search_cache(db_path: &Path) {
    if let Ok(mut map) = NOTE_SEARCH_CACHE.write() {
        map.remove(db_path);
    }
}

fn load_search_index_from_db(db_path: &Path) -> Result<Vec<IndexedNote>, String> {
    let conn = open_store(db_path)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, title, content, create_date, update_date
             FROM note
             WHERE COALESCE(is_delete, 0) = 0",
        )
        .map_err(|e| format!("加载笔记搜索索引失败: {}", e))?;

    let rows = stmt
        .query_map([], |r| {
            let id: i64 = r.get(0)?;
            let title: String = r.get::<_, Option<String>>(1)?.unwrap_or_default();
            let content: String = r.get::<_, Option<String>>(2)?.unwrap_or_default();
            let create_date: i64 = r.get::<_, Option<i64>>(3)?.unwrap_or(0);
            let update_date: i64 = r.get::<_, Option<i64>>(4)?.unwrap_or(0);
            Ok((id, title, content, create_date, update_date))
        })
        .map_err(|e| format!("遍历笔记搜索索引失败: {}", e))?;

    let mut out = Vec::new();
    for row in rows {
        let (id, title, content, create_date, update_date) =
            row.map_err(|e| format!("解析笔记搜索索引失败: {}", e))?;
        out.push(build_indexed_note(id, title, &content, update_date, create_date));
    }
    Ok(out)
}

fn ensure_search_cache(db_path: &Path) -> Result<(), String> {
    {
        let map = NOTE_SEARCH_CACHE
            .read()
            .map_err(|_| "读取笔记搜索缓存锁失败".to_string())?;
        if let Some(cache) = map.get(db_path) {
            cache.last_used_ms.store(now_ms(), Ordering::Relaxed);
            return Ok(());
        }
    }
    let loaded = load_search_index_from_db(db_path)?;
    {
        let mut map = NOTE_SEARCH_CACHE
            .write()
            .map_err(|_| "写入笔记搜索缓存锁失败".to_string())?;
        let now = now_ms();
        map.entry(db_path.to_path_buf())
            .and_modify(|e| e.last_used_ms.store(now, Ordering::Relaxed))
            .or_insert_with(|| CachedSearchIndex {
                notes: loaded,
                last_used_ms: AtomicI64::new(now),
            });
    }
    maybe_spawn_idle_reaper();
    Ok(())
}

fn build_snippet(plain: &str, plain_lower: &str, terms: &[String]) -> String {
    if plain.is_empty() {
        return String::new();
    }

    let first_match_byte = terms.iter().filter_map(|t| plain_lower.find(t.as_str())).min();

    let Some(match_lower_byte) = first_match_byte else {
        // Title matched, content did not: return clean leading preview
        let end = plain
            .char_indices()
            .nth(180)
            .map(|(idx, _)| idx)
            .unwrap_or(plain.len());
        let mut s = plain[..end].to_string();
        if end < plain.len() {
            s.push('…');
        }
        return s;
    };

    // Map byte offset safely from `plain_lower` into `plain`
    let match_byte = if plain.len() == plain_lower.len() && plain.is_char_boundary(match_lower_byte)
    {
        match_lower_byte
    } else {
        let char_idx = plain_lower[..match_lower_byte].chars().count();
        plain
            .char_indices()
            .nth(char_idx)
            .map(|(idx, _)| idx)
            .unwrap_or(0)
    };

    let start_byte = plain[..match_byte]
        .char_indices()
        .rev()
        .nth(24)
        .map(|(idx, _)| idx)
        .unwrap_or(0);

    let end_byte = plain[match_byte..]
        .char_indices()
        .nth(180)
        .map(|(idx, _)| match_byte + idx)
        .unwrap_or(plain.len());

    let mut snippet = String::with_capacity((end_byte - start_byte) + 8);
    if start_byte > 0 {
        snippet.push('…');
    }
    snippet.push_str(&plain[start_byte..end_byte]);
    if end_byte < plain.len() {
        snippet.push('…');
    }
    snippet
}

pub fn search_notes_at(
    db_path: &Path,
    query: &str,
    limit: usize,
) -> Result<NoteSearchResponse, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(NoteSearchResponse {
            total_notes: 0,
            total_matches: 0,
            hits: Vec::new(),
        });
    }

    let query_lower = trimmed.to_lowercase();
    let mut terms: Vec<String> = Vec::new();
    for raw in query_lower.split_whitespace() {
        if !raw.is_empty() && !terms.iter().any(|t| t == raw) {
            terms.push(raw.to_string());
        }
    }
    if terms.is_empty() {
        return Ok(NoteSearchResponse {
            total_notes: 0,
            total_matches: 0,
            hits: Vec::new(),
        });
    }

    let cap = limit.clamp(1, 200);
    ensure_search_cache(db_path)?;

    let map = NOTE_SEARCH_CACHE
        .read()
        .map_err(|_| "读取笔记搜索缓存锁失败".to_string())?;
    let Some(cache) = map.get(db_path) else {
        return Ok(NoteSearchResponse {
            total_notes: 0,
            total_matches: 0,
            hits: Vec::new(),
        });
    };
    cache.last_used_ms.store(now_ms(), Ordering::Relaxed);
    let entries = &cache.notes;

    struct Candidate {
        idx: usize,
        exact_in_title: bool,
        all_in_title: bool,
        title_matched: bool,
        match_count: usize,
        update_date: i64,
    }

    let mut total_notes = 0usize;
    let mut total_matches = 0usize;
    let mut candidates: Vec<Candidate> = Vec::new();

    for (idx, note) in entries.iter().enumerate() {
        let title_haystack = note.title_search();
        let plain_haystack = note.plain_search();
        let mut all_matched = true;
        let mut any_in_title = false;
        let mut all_in_title = true;
        let mut match_count = 0usize;

        for term in &terms {
            let in_title = title_haystack.contains(term.as_str());
            let in_content = plain_haystack.contains(term.as_str());
            if !in_title && !in_content {
                all_matched = false;
                break;
            }
            if in_title {
                any_in_title = true;
                match_count += title_haystack.matches(term.as_str()).count();
            } else {
                all_in_title = false;
            }
            if in_content {
                match_count += plain_haystack.matches(term.as_str()).count();
            }
        }

        if !all_matched {
            continue;
        }

        total_notes += 1;
        total_matches += match_count;
        let exact_in_title = any_in_title && title_haystack.contains(query_lower.as_str());
        candidates.push(Candidate {
            idx,
            exact_in_title,
            all_in_title,
            title_matched: any_in_title,
            match_count,
            update_date: note.update_date,
        });
    }

    candidates.sort_by(|a, b| {
        b.exact_in_title
            .cmp(&a.exact_in_title)
            .then_with(|| b.all_in_title.cmp(&a.all_in_title))
            .then_with(|| b.title_matched.cmp(&a.title_matched))
            .then_with(|| b.match_count.cmp(&a.match_count))
            .then_with(|| b.update_date.cmp(&a.update_date))
    });

    candidates.truncate(cap);

    let hits = candidates
        .into_iter()
        .map(|c| {
            let note = &entries[c.idx];
            NoteSearchHit {
                id: note.id,
                title: note.title.clone(),
                snippet: build_snippet(&note.plain_content, note.plain_search(), &terms),
                match_count: c.match_count,
                title_matched: c.title_matched,
                update_date: note.update_date,
                create_date: note.create_date,
            }
        })
        .collect();

    Ok(NoteSearchResponse {
        total_notes,
        total_matches,
        hits,
    })
}

// ==================== Default Path Wrappers ====================

pub fn search_notes(query: &str, limit: usize) -> Result<NoteSearchResponse, String> {
    search_notes_at(&app_db::default_db_path()?, query, limit)
}

pub fn get_status() -> Result<NoteStoreStatus, String> {
    get_status_at(&app_db::default_db_path()?)
}

pub fn get_note_summaries() -> Result<Vec<NoteDto>, String> {
    get_note_summaries_at(&app_db::default_db_path()?)
}

pub fn get_all_notes() -> Result<Vec<NoteDto>, String> {
    get_all_notes_at(&app_db::default_db_path()?)
}

pub fn get_note(id: i64) -> Result<Option<NoteDto>, String> {
    get_note_at(&app_db::default_db_path()?, id)
}

pub fn get_note_by_hash(hash: &str) -> Result<Option<NoteDto>, String> {
    get_note_by_hash_at(&app_db::default_db_path()?, hash)
}

pub fn add_note(payload: NoteDto) -> Result<NoteDto, String> {
    add_note_at(&app_db::default_db_path()?, payload)
}

pub fn update_note(id: i64, patch: NotePatchDto) -> Result<NoteDto, String> {
    update_note_at(&app_db::default_db_path()?, id, patch)
}

pub fn delete_note(id: i64, hard: bool) -> Result<bool, String> {
    delete_note_at(&app_db::default_db_path()?, id, hard)
}

pub fn list_trashed_purge_hashes() -> Result<HashSet<String>, String> {
    list_trashed_purge_hashes_at(&app_db::default_db_path()?)
}

pub fn clear_trashed_purge_hashes(hashes: &[String]) -> Result<(), String> {
    clear_trashed_purge_hashes_at(&app_db::default_db_path()?, hashes)
}

pub fn dedup_trash_notes() -> Result<TrashDedupResult, String> {
    dedup_trash_notes_at(&app_db::default_db_path()?)
}

pub fn restore_note_hash_for_cloud_recovery(id: i64, canonical_hash: &str) -> Result<bool, String> {
    restore_note_hash_for_cloud_recovery_at(&app_db::default_db_path()?, id, canonical_hash)
}

pub fn merge_duplicate_orphan_note_into_canonical(
    orphan_id: i64,
    canonical_id: i64,
) -> Result<bool, String> {
    merge_duplicate_orphan_note_into_canonical_at(
        &app_db::default_db_path()?,
        orphan_id,
        canonical_id,
    )
}

pub fn get_all_file_summaries() -> Result<Vec<NoteFileDto>, String> {
    get_all_file_summaries_at(&app_db::default_db_path()?)
}

pub fn read_file_raw_bytes(id: i64) -> Result<Option<Vec<u8>>, String> {
    read_file_raw_bytes_at(&app_db::default_db_path()?, &app_db::note_assets_dir()?, id)
}

pub fn get_all_files(hashes: Option<Vec<String>>) -> Result<Vec<NoteFileDto>, String> {
    get_all_files_at(&app_db::default_db_path()?, &app_db::note_assets_dir()?, hashes)
}

pub fn get_file(id: i64) -> Result<Option<NoteFileDto>, String> {
    get_file_at(&app_db::default_db_path()?, &app_db::note_assets_dir()?, id)
}

pub fn add_file(payload: NoteFileDto) -> Result<NoteFileDto, String> {
    add_file_at(&app_db::default_db_path()?, &app_db::note_assets_dir()?, payload)
}

pub fn update_file(id: i64, patch: NoteFilePatchDto) -> Result<NoteFileDto, String> {
    update_file_at(&app_db::default_db_path()?, &app_db::note_assets_dir()?, id, patch)
}

pub fn delete_file(id: i64, hard: bool) -> Result<bool, String> {
    delete_file_at(&app_db::default_db_path()?, &app_db::note_assets_dir()?, id, hard)
}

pub fn get_all_image_configs() -> Result<Vec<ImageConfigDto>, String> {
    get_all_image_configs_at(&app_db::default_db_path()?)
}

pub fn get_image_config(id: i64) -> Result<Option<ImageConfigDto>, String> {
    get_image_config_at(&app_db::default_db_path()?, id)
}

pub fn add_image_config(payload: ImageConfigDto) -> Result<ImageConfigDto, String> {
    add_image_config_at(&app_db::default_db_path()?, payload)
}

pub fn update_image_config(id: i64, patch: ImageConfigPatchDto) -> Result<ImageConfigDto, String> {
    update_image_config_at(&app_db::default_db_path()?, id, patch)
}

pub fn delete_image_config(id: i64) -> Result<bool, String> {
    delete_image_config_at(&app_db::default_db_path()?, id)
}

pub fn get_all_visits() -> Result<Vec<NoteVisitDto>, String> {
    get_all_visits_at(&app_db::default_db_path()?)
}

pub fn get_visit(id: i64) -> Result<Option<NoteVisitDto>, String> {
    get_visit_at(&app_db::default_db_path()?, id)
}

pub fn add_visit(payload: NoteVisitDto) -> Result<NoteVisitDto, String> {
    add_visit_at(&app_db::default_db_path()?, payload)
}

pub fn update_visit(id: i64, patch: NoteVisitPatchDto) -> Result<NoteVisitDto, String> {
    update_visit_at(&app_db::default_db_path()?, id, patch)
}

pub fn delete_visit(id: i64) -> Result<bool, String> {
    delete_visit_at(&app_db::default_db_path()?, id)
}

pub fn migrate_begin() -> Result<(), String> {
    migrate_begin_at(&app_db::default_db_path()?, &app_db::note_assets_dir()?)
}

pub fn migrate_notes_batch(notes: Vec<NoteDto>) -> Result<usize, String> {
    migrate_notes_batch_at(&app_db::default_db_path()?, notes)
}

pub fn migrate_file_one(file: NoteFileDto) -> Result<String, String> {
    migrate_file_one_at(&app_db::default_db_path()?, &app_db::note_assets_dir()?, file)
}

pub fn migrate_image_configs_batch(configs: Vec<ImageConfigDto>) -> Result<usize, String> {
    migrate_image_configs_batch_at(&app_db::default_db_path()?, configs)
}

pub fn migrate_visits_batch(visits: Vec<NoteVisitDto>) -> Result<usize, String> {
    migrate_visits_batch_at(&app_db::default_db_path()?, visits)
}

pub fn migrate_commit(
    expected_notes: i64,
    expected_files: i64,
    expected_configs: i64,
    expected_visits: i64,
) -> Result<NoteStoreStatus, String> {
    migrate_commit_at(
        &app_db::default_db_path()?,
        &app_db::note_assets_dir()?,
        expected_notes,
        expected_files,
        expected_configs,
        expected_visits,
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn temp_workspace(name: &str) -> (PathBuf, PathBuf) {
        let root = std::env::temp_dir().join(format!(
            "racoon_note_store_test_{}_{}",
            name,
            uuid::Uuid::new_v4()
        ));
        let _ = fs::create_dir_all(&root);
        (root.join("database.sqlite3"), root.join("note_assets"))
    }

    #[test]
    fn note_store_crud_and_summaries_round_trip() {
        let (db, assets) = temp_workspace("crud");
        let created = add_note_at(
            &db,
            NoteDto {
                id: None,
                title: Some("第一篇".into()),
                content: "超长正文内容".repeat(500),
                content_hash: Some("ch1".into()),
                desc: Some("摘要".into()),
                hash: Some("h1".into()),
                thumb_url: None,
                thumb_hash: Some("fh1".into()),
                unread: Some(1),
                is_delete: Some(false),
                create_date: Some(1000),
                update_date: Some(1000),
                last_visit_date: Some(0),
                ..Default::default()
            },
        )
        .unwrap();
        let id = created.id.unwrap();
        assert_eq!(created.unread, Some(1));

        let summaries = get_note_summaries_at(&db).unwrap();
        assert_eq!(summaries.len(), 1);
        assert!(summaries[0].content.is_empty());
        assert_eq!(summaries[0].title.as_deref(), Some("第一篇"));

        let updated = update_note_at(
            &db,
            id,
            NotePatchDto {
                title: Some("修改后".into()),
                unread: Some(0),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(updated.title.as_deref(), Some("修改后"));
        assert_eq!(updated.unread, Some(0));
        assert!(updated.content.starts_with("超长正文内容"));

        delete_note_at(&db, id, false).unwrap();
        assert_eq!(get_note_at(&db, id).unwrap().unwrap().is_delete, Some(true));
        delete_note_at(&db, id, true).unwrap();
        assert!(get_note_at(&db, id).unwrap().is_none());

        let _ = fs::remove_dir_all(db.parent().unwrap());
        let _ = assets;
    }

    #[test]
    fn note_store_file_assets_and_migration_verify() {
        let (db, assets) = temp_workspace("migrate");
        let png_bytes = vec![137u8, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4];
        let b64 = BASE64.encode(&png_bytes);

        migrate_begin_at(&db, &assets).unwrap();
        migrate_notes_batch_at(
            &db,
            vec![NoteDto {
                id: Some(42),
                title: Some("保留旧ID".into()),
                content: "hello".into(),
                content_hash: None,
                desc: None,
                hash: Some("nh-42".into()),
                thumb_url: None,
                thumb_hash: Some("fh-9".into()),
                unread: Some(0),
                is_delete: Some(false),
                create_date: Some(100),
                update_date: Some(200),
                last_visit_date: Some(300),
                ..Default::default()
            }],
        )
        .unwrap();

        let sha = migrate_file_one_at(
            &db,
            &assets,
            NoteFileDto {
                id: Some(9),
                name: "pic.png".into(),
                mime: "image/png".into(),
                size: png_bytes.len() as i64,
                last_modified: 123,
                hash: "fh-9".into(),
                url: None,
                base64: Some(b64.clone()),
                is_temp: Some(false),
                is_delete: Some(false),
                create_date: 100,
                update_date: 100,
            },
        )
        .unwrap();
        assert!(!sha.is_empty());

        migrate_image_configs_batch_at(
            &db,
            vec![ImageConfigDto {
                id: Some(7),
                note_id: 42,
                hash: "fh-9".into(),
                create_date: 100,
                width: 640.0,
                height: 480.0,
            }],
        )
        .unwrap();

        migrate_visits_batch_at(
            &db,
            vec![NoteVisitDto {
                id: Some(3),
                node_hash: Some("nh-42".into()),
                count: 5,
                update_date: Some(500),
            }],
        )
        .unwrap();

        // Wrong expected count must fail without flipping migrated flag
        assert!(migrate_commit_at(&db, &assets, 2, 1, 1, 1).is_err());
        assert!(!get_status_at(&db).unwrap().migrated);

        // Exact expected count commits and marks migrated
        let st = migrate_commit_at(&db, &assets, 1, 1, 1, 1).unwrap();
        assert!(st.migrated);
        assert_eq!(st.note_count, 1);
        assert_eq!(st.file_count, 1);
        assert_eq!(st.image_config_count, 1);
        assert_eq!(st.visit_count, 1);

        // Verify file round-trip from disk asset
        let files = get_all_files_at(&db, &assets, Some(vec!["fh-9".into()])).unwrap();
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].id, Some(9));
        assert_eq!(files[0].base64.as_deref(), Some(b64.as_str()));

        // Deleting file hard removes disk asset
        delete_file_at(&db, &assets, 9, true).unwrap();
        assert!(get_all_files_at(&db, &assets, None).unwrap().is_empty());

        let _ = fs::remove_dir_all(db.parent().unwrap());
    }

    #[test]
    fn note_store_search_cached_incremental_and_utf8_safe() {
        let (db, _assets) = temp_workspace("search_cache");

        let n1 = add_note_at(
            &db,
            NoteDto {
                id: None,
                title: Some("Docker Compose 部署指南".into()),
                content: "# 概述\n![示意图](data:image/png;base64,AAAAABBBBBCCCCC)\n使用 [官方文档](https://docs.docker.com) 配置 **docker_compose** 编排服务，支持中文检索与 Rust 后端加速。".into(),
                content_hash: None,
                desc: None,
                hash: Some("s1".into()),
                thumb_url: None,
                thumb_hash: None,
                unread: Some(0),
                is_delete: Some(false),
                create_date: Some(100),
                update_date: Some(500),
                last_visit_date: Some(0),
                ..Default::default()
            },
        )
        .unwrap();

        let n2 = add_note_at(
            &db,
            NoteDto {
                id: None,
                title: Some("日常记录".into()),
                content: "今天研究了 docker 网络与容器编排，体验很好。".into(),
                content_hash: None,
                desc: None,
                hash: Some("s2".into()),
                thumb_url: None,
                thumb_hash: None,
                unread: Some(0),
                is_delete: Some(false),
                create_date: Some(100),
                update_date: Some(900),
                last_visit_date: Some(0),
                ..Default::default()
            },
        )
        .unwrap();

        // Deleted note must not appear in search results
        let _n3 = add_note_at(
            &db,
            NoteDto {
                id: None,
                title: Some("已删除的 Docker 笔记".into()),
                content: "docker compose trash item".into(),
                content_hash: None,
                desc: None,
                hash: Some("s3".into()),
                thumb_url: None,
                thumb_hash: None,
                unread: Some(0),
                is_delete: Some(true),
                create_date: Some(100),
                update_date: Some(999),
                last_visit_date: Some(0),
                ..Default::default()
            },
        )
        .unwrap();

        // Cold search builds cache & ranks title match above body-only match
        let res = search_notes_at(&db, "docker", 80).unwrap();
        assert_eq!(res.total_notes, 2);
        assert_eq!(res.hits[0].id, n1.id.unwrap());
        assert!(res.hits[0].title_matched);
        assert!(!res.hits[0].snippet.contains("base64"));
        assert!(!res.hits[0].snippet.contains("docs.docker.com"));
        assert!(res.hits[0].snippet.contains("官方文档"));
        assert_eq!(res.hits[1].id, n2.id.unwrap());

        // Multi-term search across title + content
        let multi = search_notes_at(&db, "docker 后端加速", 80).unwrap();
        assert_eq!(multi.total_notes, 1);
        assert_eq!(multi.hits[0].id, n1.id.unwrap());

        // Incremental cache update on update_note_at
        update_note_at(
            &db,
            n2.id.unwrap(),
            NotePatchDto {
                content: Some("新增关键词 Kubernetes 与 İstanbul 特殊大小写字符测试".into()),
                ..Default::default()
            },
        )
        .unwrap();
        let k8s = search_notes_at(&db, "kubernetes", 80).unwrap();
        assert_eq!(k8s.total_notes, 1);
        assert_eq!(k8s.hits[0].id, n2.id.unwrap());
        // Unicode Turkish İ -> i\u{307} length mismatch must never panic snippet extraction
        let uni = search_notes_at(&db, "特殊大小写", 80).unwrap();
        assert_eq!(uni.total_notes, 1);
        assert!(uni.hits[0].snippet.contains("特殊大小写"));

        // Soft delete immediately removes from search cache
        delete_note_at(&db, n1.id.unwrap(), false).unwrap();
        let after_trash = search_notes_at(&db, "docker", 80).unwrap();
        assert_eq!(after_trash.total_notes, 0);

        // Restore via update_note_at immediately brings it back into search cache
        update_note_at(
            &db,
            n1.id.unwrap(),
            NotePatchDto {
                is_delete: Some(false),
                ..Default::default()
            },
        )
        .unwrap();
        let after_restore = search_notes_at(&db, "docker", 80).unwrap();
        assert_eq!(after_restore.total_notes, 1);

        // Clean up cache & temp files
        invalidate_search_cache(&db);
        let _ = fs::remove_dir_all(db.parent().unwrap());
    }

    #[test]
    fn note_store_search_1000_notes_latency() {
        let (db, _assets) = temp_workspace("search_bench");
        let batch: Vec<NoteDto> = (0..1000)
            .map(|i| NoteDto {
                id: Some(i + 1),
                title: Some(format!("架构笔记 #{}: 系统性能优化", i)),
                content: format!(
                    "## 第 {} 篇\n这是一篇包含 **Markdown**、代码块 `let x = {};` 和链接 [Racoon](https://example.com/{}) 的较长测试文档。{}",
                    i,
                    i,
                    i,
                    "这里是正文填充内容用于模拟真实两千字左右的笔记段落。".repeat(30)
                ),
                content_hash: None,
                desc: None,
                hash: Some(format!("bench-{}", i)),
                thumb_url: None,
                thumb_hash: None,
                unread: Some(0),
                is_delete: Some(false),
                create_date: Some(1000 + i),
                update_date: Some(1000 + i),
                last_visit_date: Some(0),
                ..Default::default()
            })
            .collect();
        migrate_notes_batch_at(&db, batch).unwrap();

        let t0 = std::time::Instant::now();
        let cold = search_notes_at(&db, "性能优化", 80).unwrap();
        let cold_ms = t0.elapsed().as_secs_f64() * 1000.0;
        assert_eq!(cold.total_notes, 1000);
        assert_eq!(cold.hits.len(), 80);

        let t1 = std::time::Instant::now();
        let warm = search_notes_at(&db, "性能优化 512", 80).unwrap();
        let warm_ms = t1.elapsed().as_secs_f64() * 1000.0;
        assert_eq!(warm.total_notes, 1);

        let heap_bytes: usize = {
            let map = NOTE_SEARCH_CACHE.read().unwrap();
            map.get(&db)
                .map(|c| c.notes.iter().map(|n| n.approx_heap_bytes()).sum())
                .unwrap_or(0)
        };

        eprintln!(
            "[note_store_search_1000_notes_latency] cold={:.2}ms warm={:.2}ms heap={:.2}MB",
            cold_ms,
            warm_ms,
            heap_bytes as f64 / (1024.0 * 1024.0)
        );
        assert!(warm_ms < 100.0, "warm search took too long: {:.2}ms", warm_ms);

        invalidate_search_cache(&db);
        let _ = fs::remove_dir_all(db.parent().unwrap());
    }

    #[test]
    fn note_store_search_dedup_and_idle_eviction() {
        let (db, _assets) = temp_workspace("search_evict");

        // Pure Chinese / lowercase note -> no duplicate lowercase allocation
        add_note_at(
            &db,
            NoteDto {
                id: None,
                title: Some("纯中文标题与lowercase".into()),
                content: "这里全都是中文和小写英文内容，不需要分配第二份字符串。".into(),
                content_hash: None,
                desc: None,
                hash: Some("ev1".into()),
                thumb_url: None,
                thumb_hash: None,
                unread: Some(0),
                is_delete: Some(false),
                create_date: Some(100),
                update_date: Some(100),
                last_visit_date: Some(0),
                ..Default::default()
            },
        )
        .unwrap();

        // Mixed-case note -> allocates lowercase copy for case-insensitive matching
        add_note_at(
            &db,
            NoteDto {
                id: None,
                title: Some("MixedCase 标题".into()),
                content: "包含 UPPERCASE 关键字。".into(),
                content_hash: None,
                desc: None,
                hash: Some("ev2".into()),
                thumb_url: None,
                thumb_hash: None,
                unread: Some(0),
                is_delete: Some(false),
                create_date: Some(100),
                update_date: Some(200),
                last_visit_date: Some(0),
                ..Default::default()
            },
        )
        .unwrap();

        let r1 = search_notes_at(&db, "uppercase", 20).unwrap();
        assert_eq!(r1.total_notes, 1);

        {
            let map = NOTE_SEARCH_CACHE.read().unwrap();
            let cache = map.get(&db).expect("cache should be populated");
            let pure = cache.notes.iter().find(|n| n.title.contains("纯中文")).unwrap();
            assert!(pure.title_lower.is_none());
            assert!(pure.plain_lower.is_none());

            let mixed = cache.notes.iter().find(|n| n.title.contains("MixedCase")).unwrap();
            assert!(mixed.title_lower.is_some());
            assert!(mixed.plain_lower.is_some());

            // Simulate 4 minutes of idle time
            cache
                .last_used_ms
                .store(now_ms() - 240_000, Ordering::Relaxed);
        }

        // Idle TTL eviction removes the expired cache entry
        let evicted = evict_expired_search_cache_with_ttl(SEARCH_CACHE_IDLE_TTL_MS);
        assert!(evicted >= 1);
        assert!(!NOTE_SEARCH_CACHE.read().unwrap().contains_key(&db));

        // Searching again seamlessly reloads from SQLite
        let r2 = search_notes_at(&db, "纯中文", 20).unwrap();
        assert_eq!(r2.total_notes, 1);
        assert!(NOTE_SEARCH_CACHE.read().unwrap().contains_key(&db));

        invalidate_search_cache(&db);
        let _ = fs::remove_dir_all(db.parent().unwrap());
    }

    #[test]
    fn add_note_atomic_hash_upsert_prevents_dual_channel_duplicates() {
        let dir = std::env::temp_dir().join(format!("racoon-note-dedup-race-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let db = dir.join("app.sqlite3");

        // Order A: WebSocket `note:_index` inserts empty-body placeholder first,
        // then D1 `cloud_sync` calls add_note with full content for the exact same hash.
        let h1 = "7398f557-72ad-4a51-a728-9a86460b578c";
        let first = add_note_at(
            &db,
            NoteDto {
                title: Some("今日照片".into()),
                content: "".into(),
                desc: Some("![image.jpg](5a344d0c)".into()),
                hash: Some(h1.into()),
                create_date: Some(1000),
                update_date: Some(2000),
                ..Default::default()
            },
        )
        .unwrap();

        let second = add_note_at(
            &db,
            NoteDto {
                title: Some("今日照片".into()),
                content: "![image.jpg](5a344d0c)".into(),
                desc: Some("![image.jpg](5a344d0c)".into()),
                hash: Some(h1.into()),
                create_date: Some(1000),
                update_date: Some(2000),
                ..Default::default()
            },
        )
        .unwrap();

        assert_eq!(first.id, second.id, "same hash must upsert into the exact same row");
        assert_eq!(second.content, "![image.jpg](5a344d0c)");

        // Order B: empty placeholder arrives AFTER full content with a slightly newer timestamp -> NEVER clobber content!
        let third = add_note_at(
            &db,
            NoteDto {
                title: Some("今日照片".into()),
                content: "".into(),
                desc: Some("![image.jpg](5a344d0c)".into()),
                hash: Some(h1.into()),
                create_date: Some(1000),
                update_date: Some(2500),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(third.id, first.id);
        assert_eq!(third.content, "![image.jpg](5a344d0c)");

        let all = get_all_notes_at(&db).unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(get_note_by_hash_at(&db, h1).unwrap().unwrap().id, first.id);

        invalidate_search_cache(&db);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn ensure_schema_auto_dedups_existing_duplicate_hashes_safely() {
        let dir = std::env::temp_dir().join(format!("racoon-note-legacy-dedup-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let db = dir.join("app.sqlite3");

        // Simulate a legacy DB BEFORE `idx_note_hash_unique` existed, containing:
        // 1) Two identical `今日照片` rows with the same hash (plus an image_config on the duplicate row)
        // 2) Two divergent non-empty rows sharing a hash (must preserve BOTH without data loss!)
        {
            let conn = app_db::open_app_db_at(&db).unwrap();
            conn.execute_batch(
                "CREATE TABLE note (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT DEFAULT '',
                    content TEXT DEFAULT '',
                    content_hash TEXT DEFAULT '',
                    desc TEXT DEFAULT '',
                    hash TEXT DEFAULT '',
                    thumb_url TEXT DEFAULT '',
                    thumb_hash TEXT DEFAULT '',
                    unread INTEGER DEFAULT 0,
                    is_delete INTEGER DEFAULT 0,
                    create_date INTEGER DEFAULT 0,
                    update_date INTEGER DEFAULT 0,
                    last_visit_date INTEGER DEFAULT 0,
                    yjs_state_b64 TEXT DEFAULT ''
                );
                CREATE TABLE note_image_config (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    note_id INTEGER NOT NULL DEFAULT 0,
                    hash TEXT NOT NULL DEFAULT '',
                    create_date INTEGER NOT NULL DEFAULT 0,
                    width REAL NOT NULL DEFAULT 0,
                    height REAL NOT NULL DEFAULT 0
                );
                INSERT INTO note (id, title, content, hash, update_date) VALUES
                    (1, '今日照片', '![image.jpg](5a344d0c)', 'dup-photo-hash', 1000),
                    (2, '今日照片', '![image.jpg](5a344d0c)', 'dup-photo-hash', 2000),
                    (3, '重要记录', '版本A内容', 'dup-divergent', 1000),
                    (4, '重要记录', '版本B内容', 'dup-divergent', 2000);
                INSERT INTO note_image_config (note_id, hash, width, height) VALUES
                    (1, '5a344d0c', 400, 300);",
            )
            .unwrap();
        }

        // Opening store runs ensure_schema -> auto-dedups + installs unique index
        let notes = get_all_notes_at(&db).unwrap();
        let photo_notes: Vec<_> = notes.iter().filter(|n| n.title.as_deref() == Some("今日照片")).collect();
        assert_eq!(photo_notes.len(), 1, "identical duplicate hash rows must collapse into 1");
        assert_eq!(photo_notes[0].id, Some(2));

        // Check note_image_config was migrated from deleted duplicate id=1 -> winner id=2
        let conn = app_db::open_app_db_at(&db).unwrap();
        let migrated_note_id: i64 = conn
            .query_row("SELECT note_id FROM note_image_config WHERE hash = '5a344d0c'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(migrated_note_id, 2);

        // Divergent non-empty rows MUST both survive, with loser promoted to a fresh UUID conflict copy
        let div_notes: Vec<_> = notes
            .iter()
            .filter(|n| n.title.as_deref().unwrap_or("").starts_with("重要记录"))
            .collect();
        assert_eq!(div_notes.len(), 2, "divergent non-empty duplicates must never lose data");
        assert_ne!(div_notes[0].hash, div_notes[1].hash);
        assert!(div_notes.iter().any(|n| n.title.as_deref().unwrap_or("").contains("冲突副本")));

        // Raw SQL duplicate hash insert must now be blocked by SQLite unique index
        let dup_err = conn.execute(
            "INSERT INTO note (title, content, hash) VALUES ('x', 'y', 'dup-photo-hash')",
            [],
        );
        assert!(dup_err.is_err(), "idx_note_hash_unique must block duplicate hashes");

        invalidate_search_cache(&db);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn extracts_and_backfills_missing_sidebar_thumbnails_and_cleans_raw_desc() {
        let dir = std::env::temp_dir().join(format!("racoon-note-thumb-backfill-{}", uuid::Uuid::new_v4()));
        let assets = dir.join("assets");
        fs::create_dir_all(&assets).unwrap();
        let db = dir.join("app.sqlite3");

        let sha_a = "bed70105629ffb2eb2858988314893beb94141a6146d67c92b5102b251a528bf";
        let sha_b = "5a344d0c8fc2167f6a7b91112789293c91243d276aef30d322fc67eee30175a5";

        // 1. Unit checks on extract_first_local_image_hash
        assert_eq!(
            extract_first_local_image_hash(&format!("![IMG_7527.jpeg]({})", sha_a)).as_deref(),
            Some(sha_a)
        );
        assert_eq!(
            extract_first_local_image_hash(&format!("![ext](https://example.com/a.png)\n<img src=\"/{}?w=100\"/>", sha_b)).as_deref(),
            Some(sha_b)
        );
        assert_eq!(extract_first_local_image_hash("![ext](https://example.com/a.png)"), None);

        // 2. Simulate legacy/synced SQLite rows with empty thumb_hash & raw markdown desc
        {
            let conn = open_store(&db).unwrap();
            conn.execute(
                "INSERT INTO note (title, content, desc, hash, thumb_hash) VALUES (?1, ?2, ?3, ?4, '')",
                params![
                    "无标题笔记",
                    format!("![IMG_7527.jpeg]({})", sha_a),
                    format!("![IMG_7527.jpeg]({})", sha_a),
                    "legacy-note-1"
                ],
            ).unwrap();
            conn.execute(
                "INSERT INTO note (title, content, desc, hash, thumb_hash) VALUES (?1, ?2, ?3, ?4, '')",
                params![
                    "今日照片",
                    format!("![image.jpg]({})\n随手拍了一张照片", sha_b),
                    format!("![image.jpg]({})", sha_b),
                    "legacy-note-2"
                ],
            ).unwrap();
        }

        // Insert file record for sha_a only first
        let _ = add_file_at(
            &db,
            &assets,
            NoteFileDto {
                id: None,
                name: "IMG_7527.jpeg".into(),
                mime: "image/jpeg".into(),
                size: 4,
                last_modified: 1000,
                hash: sha_a.into(),
                url: None,
                base64: Some(BASE64.encode(b"\xff\xd8\xff\xd9")),
                is_temp: Some(false),
                is_delete: Some(false),
                create_date: 1000,
                update_date: 1000,
            },
        )
        .unwrap();

        let summaries = get_note_summaries_at(&db).unwrap();
        let n1 = summaries.iter().find(|n| n.hash.as_deref() == Some("legacy-note-1")).unwrap();
        let n2 = summaries.iter().find(|n| n.hash.as_deref() == Some("legacy-note-2")).unwrap();

        assert_eq!(n1.thumb_hash.as_deref(), Some(sha_a), "note with local file must advertise backfilled thumb_hash");
        assert_eq!(n1.desc.as_deref(), Some(""), "raw image markdown must be stripped from desc");
        assert_eq!(n2.thumb_hash.as_deref(), Some(""), "note whose file has not synced yet must not advertise broken thumb_hash");
        assert_eq!(n2.desc.as_deref(), Some("随手拍了一张照片"), "clean text after image must be preserved in desc");

        // Now sync file for sha_b -> next summary query immediately advertises sha_b without re-saving note!
        let _ = add_file_at(
            &db,
            &assets,
            NoteFileDto {
                id: None,
                name: "image.jpg".into(),
                mime: "image/jpeg".into(),
                size: 4,
                last_modified: 1000,
                hash: sha_b.into(),
                url: None,
                base64: Some(BASE64.encode(b"\xff\xd8\xff\xd9")),
                is_temp: Some(false),
                is_delete: Some(false),
                create_date: 1000,
                update_date: 1000,
            },
        )
        .unwrap();
        let summaries2 = get_note_summaries_at(&db).unwrap();
        let n2_after = summaries2.iter().find(|n| n.hash.as_deref() == Some("legacy-note-2")).unwrap();
        assert_eq!(n2_after.thumb_hash.as_deref(), Some(sha_b));

        // 3. Direct indexed byte read for racoon-asset:// protocol & indexed batch query
        let (raw, mime) = read_file_bytes_by_hash_at(&db, &assets, sha_a).unwrap().unwrap();
        assert_eq!(raw, b"\xff\xd8\xff\xd9");
        assert_eq!(mime, "image/jpeg");
        let batch = get_all_files_at(&db, &assets, Some(vec![sha_b.into()])).unwrap();
        assert_eq!(batch.len(), 1);
        assert_eq!(batch[0].hash, sha_b);

        // 4. Audit inputs must cap huge note bodies while preserving exact content_length & zero yjs_state_b64
        let huge_body = format!("HEAD_MARKER_{}_TAIL_MARKER", "a".repeat(200_000));
        {
            let conn = open_store(&db).unwrap();
            conn.execute(
                "INSERT INTO note (title, content, desc, hash, yjs_state_b64) VALUES (?1, ?2, ?3, ?4, ?5)",
                params!["huge-stress", huge_body, "desc", "huge-hash-1", "QUFBQQ=="],
            ).unwrap();
        }
        let audit_inputs = get_note_audit_inputs_at(&db).unwrap();
        let huge_row = audit_inputs.iter().find(|n| n.hash.as_deref() == Some("huge-hash-1")).unwrap();
        let snippet = huge_row.content.as_str();
        assert!(snippet.len() <= 11_000, "audit snippet must be capped, got {} bytes", snippet.len());
        assert!(snippet.starts_with("HEAD_MARKER_"), "audit snippet must keep head");
        assert!(snippet.ends_with("_TAIL_MARKER"), "audit snippet must keep tail");
        assert_eq!(huge_row.content_length, Some(huge_body.chars().count()));
        assert!(huge_row.yjs_state_b64.is_none(), "audit inputs must not include yjs_state_b64");

        invalidate_search_cache(&db);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn update_note_preserves_existing_non_empty_hash() {
        let dir = std::env::temp_dir().join(format!(
            "racoon-note-immutable-hash-{}",
            uuid::Uuid::new_v4()
        ));
        let _ = fs::create_dir_all(&dir);
        let db = dir.join("app.db");

        // 1. Existing non-empty hash MUST survive both metadata-only and body update attempts
        let original_hash = "3b968276-6778-4fa0-b396-aafc1f843586";
        let created = add_note_at(
            &db,
            NoteDto {
                title: Some("原始笔记".into()),
                content: "正文 A".into(),
                hash: Some(original_hash.into()),
                create_date: Some(1000),
                update_date: Some(1000),
                ..Default::default()
            },
        )
        .unwrap();
        let id = created.id.unwrap();

        // Metadata-only patch trying to replace hash with a short random hash
        let after_meta_replace = update_note_at(
            &db,
            id,
            NotePatchDto {
                hash: Some("deadbeef".into()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(after_meta_replace.hash.as_deref(), Some(original_hash));

        // Metadata-only patch trying to clear hash to empty string
        let after_meta_clear = update_note_at(
            &db,
            id,
            NotePatchDto {
                hash: Some("".into()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(after_meta_clear.hash.as_deref(), Some(original_hash));

        // Body update patch trying to overwrite hash
        let after_body = update_note_at(
            &db,
            id,
            NotePatchDto {
                content: Some("正文 B".into()),
                hash: Some("12345678".into()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(after_body.hash.as_deref(), Some(original_hash));
        assert_eq!(after_body.content, "正文 B");

        // 2. Truly empty hash CAN still be backfilled once, then becomes immutable
        let empty_note = add_note_at(
            &db,
            NoteDto {
                title: Some("旧无hash笔记".into()),
                content: "旧正文".into(),
                hash: Some("".into()),
                create_date: Some(1000),
                update_date: Some(1000),
                ..Default::default()
            },
        )
        .unwrap();
        let empty_id = empty_note.id.unwrap();
        let backfilled = update_note_at(
            &db,
            empty_id,
            NotePatchDto {
                hash: Some("first-stable-uuid".into()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(backfilled.hash.as_deref(), Some("first-stable-uuid"));
        let locked = update_note_at(
            &db,
            empty_id,
            NotePatchDto {
                hash: Some("second-should-be-ignored".into()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(locked.hash.as_deref(), Some("first-stable-uuid"));

        invalidate_search_cache(&db);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn delete_note_soft_updates_timestamp_and_hard_logs_only_trashed_purge() {
        let dir = std::env::temp_dir().join(format!(
            "racoon_note_trash_purge_test_{}",
            uuid::Uuid::new_v4()
        ));
        fs::create_dir_all(&dir).unwrap();
        let db = dir.join("database.sqlite3");

        let active = add_note_at(
            &db,
            NoteDto {
                title: Some("正常笔记".into()),
                content: "重要正文".into(),
                hash: Some("hash-active-1".into()),
                create_date: Some(1_000),
                update_date: Some(1_000),
                is_delete: Some(false),
                ..Default::default()
            },
        )
        .unwrap();
        let trashed = add_note_at(
            &db,
            NoteDto {
                title: Some("准备删掉的笔记".into()),
                content: "待删正文".into(),
                hash: Some("hash-trash-1".into()),
                create_date: Some(2_000),
                update_date: Some(2_000),
                is_delete: Some(false),
                ..Default::default()
            },
        )
        .unwrap();
        let trashed_id = trashed.id.unwrap();

        // Soft delete must bump update_date beyond the stale 2_000 timestamp
        assert!(delete_note_at(&db, trashed_id, false).unwrap());
        let after_soft = get_note_at(&db, trashed_id).unwrap().unwrap();
        assert_eq!(after_soft.is_delete, Some(true));
        assert!(after_soft.update_date.unwrap_or(0) > 2_000);

        // Hard-deleting an ACTIVE note must NOT enter note_trash_purge_log
        assert!(delete_note_at(&db, active.id.unwrap(), true).unwrap());
        let logged_after_active = list_trashed_purge_hashes_at(&db).unwrap();
        assert!(!logged_after_active.contains("hash-active-1"));

        // Hard-deleting a TRASHED note MUST record its hash in note_trash_purge_log
        assert!(delete_note_at(&db, trashed_id, true).unwrap());
        assert!(get_note_at(&db, trashed_id).unwrap().is_none());
        let logged = list_trashed_purge_hashes_at(&db).unwrap();
        assert!(logged.contains("hash-trash-1"));

        clear_trashed_purge_hashes_at(&db, &["hash-trash-1".to_string()]).unwrap();
        assert!(list_trashed_purge_hashes_at(&db).unwrap().is_empty());

        invalidate_search_cache(&db);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn dedup_trash_notes_removes_exact_duplicates_and_preserves_distinct_and_active() {
        let dir = std::env::temp_dir().join(format!(
            "racoon_note_trash_dedup_test_{}",
            uuid::Uuid::new_v4()
        ));
        fs::create_dir_all(&dir).unwrap();
        let db = dir.join("database.sqlite3");

        // Active note with same content as trashed note must NEVER be touched
        let active_photo = add_note_at(
            &db,
            NoteDto {
                title: Some("今日照片".into()),
                content: "![](aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa)".into(),
                hash: Some("hash-active-photo".into()),
                is_delete: Some(false),
                create_date: Some(1_000),
                update_date: Some(1_000),
                ..Default::default()
            },
        )
        .unwrap();

        // Two identical trashed photo notes with different UUIDs
        let t_photo_old = add_note_at(
            &db,
            NoteDto {
                title: Some("今日照片".into()),
                content: "![](aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa)".into(),
                hash: Some("hash-trash-photo-old".into()),
                is_delete: Some(true),
                create_date: Some(2_000),
                update_date: Some(2_000),
                ..Default::default()
            },
        )
        .unwrap();
        let t_photo_new = add_note_at(
            &db,
            NoteDto {
                title: Some("今日照片".into()),
                content: "![](aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa)".into(),
                hash: Some("hash-trash-photo-new".into()),
                is_delete: Some(true),
                create_date: Some(3_000),
                update_date: Some(5_000),
                ..Default::default()
            },
        )
        .unwrap();

        // Three empty untitled trashed notes (different default placeholder titles)
        for (idx, title) in ["无标题笔记", "未命名笔记", ""].iter().enumerate() {
            add_note_at(
                &db,
                NoteDto {
                    title: Some((*title).into()),
                    content: "   \n ".into(),
                    hash: Some(format!("hash-empty-{idx}")),
                    is_delete: Some(true),
                    create_date: Some(1_000 + idx as i64),
                    update_date: Some(1_000 + idx as i64),
                    ..Default::default()
                },
            )
            .unwrap();
        }

        // Two distinct trashed notes must BOTH survive
        let t_fa_1 = add_note_at(
            &db,
            NoteDto {
                title: Some("无标题笔记".into()),
                content: "发发发 111".into(),
                hash: Some("hash-fa-111".into()),
                is_delete: Some(true),
                create_date: Some(4_000),
                update_date: Some(4_000),
                ..Default::default()
            },
        )
        .unwrap();
        let t_fa_2 = add_note_at(
            &db,
            NoteDto {
                title: Some("无标题笔记".into()),
                content: "发发发".into(),
                hash: Some("hash-fa-plain".into()),
                is_delete: Some(true),
                create_date: Some(4_100),
                update_date: Some(4_100),
                ..Default::default()
            },
        )
        .unwrap();

        let res = dedup_trash_notes_at(&db).unwrap();
        // Should remove 1 duplicate photo + 2 duplicate empty untitled = 3
        assert_eq!(res.removed_count, 3);
        assert!(res.removed_ids.contains(&t_photo_old.id.unwrap()));
        assert!(res.removed_hashes.contains(&"hash-trash-photo-old".to_string()));

        // Newest photo, active photo, both distinct notes, and 1 empty note remain
        assert!(get_note_at(&db, active_photo.id.unwrap()).unwrap().is_some());
        assert!(get_note_at(&db, t_photo_new.id.unwrap()).unwrap().is_some());
        assert!(get_note_at(&db, t_photo_old.id.unwrap()).unwrap().is_none());
        assert!(get_note_at(&db, t_fa_1.id.unwrap()).unwrap().is_some());
        assert!(get_note_at(&db, t_fa_2.id.unwrap()).unwrap().is_some());

        // Purged hashes must be logged for Push Guard exemption
        let purged_log = list_trashed_purge_hashes_at(&db).unwrap();
        assert!(purged_log.contains("hash-trash-photo-old"));
        assert_eq!(purged_log.len(), 3);

        invalidate_search_cache(&db);
        let _ = fs::remove_dir_all(&dir);
    }
}
