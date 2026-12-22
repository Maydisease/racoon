use regex::Regex;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use url::Url;
use uuid::Uuid;

use crate::config::global_variable;

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkSpace {
    pub id: String,
    pub name: String,
    pub color: String,
    pub sort_order: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkCategory {
    pub id: String,
    pub space_id: String,
    pub name: String,
    pub color: String,
    pub icon: String,
    pub collapsed: bool,
    pub pinned: bool,
    pub is_inbox: bool,
    pub sort_order: i64,
    pub source: String,
    pub source_key: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkItem {
    pub id: String,
    pub category_id: String,
    pub url: String,
    pub normalized_url: String,
    pub title: String,
    pub description: String,
    pub note: String,
    pub favicon: String,
    pub pinned: bool,
    pub sort_order: i64,
    pub visit_count: i64,
    pub last_visited_at: i64,
    pub source: String,
    pub source_key: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkBoard {
    pub spaces: Vec<BookmarkSpace>,
    pub categories: Vec<BookmarkCategory>,
    pub items: Vec<BookmarkItem>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ChromeProfileInfo {
    pub profile_dir: String,
    pub display_name: String,
    pub email: String,
    pub bookmark_count: usize,
    pub bookmarks_path: String,
}

#[derive(Serialize, Deserialize, Debug, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkImportReport {
    pub added_categories: usize,
    pub updated_categories: usize,
    pub added_items: usize,
    pub updated_items: usize,
    pub skipped_items: usize,
}

const PALETTE: &[&str] = &[
    "sky", "violet", "emerald", "orange", "rose", "amber", "cyan", "slate",
];

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn default_db_path() -> Result<PathBuf, String> {
    global_variable::get("PATH_DB_SAVE_PATH")
        .map(PathBuf::from)
        .ok_or_else(|| crate::tr!("PATH_DB_SAVE_PATH 未初始化", "PATH_DB_SAVE_PATH 尚未初始化", "PATH_DB_SAVE_PATH is not initialized").to_string())
}

pub fn sanitize_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(crate::tr!("链接地址不能为空", "連結位址不能為空", "URL cannot be empty").to_string());
    }
    let candidate = if trimmed.contains("://") {
        trimmed.to_string()
    } else {
        format!("https://{}", trimmed)
    };
    let parsed = Url::parse(&candidate).map_err(|_| crate::tr!("链接格式无效，请输入有效的网址", "連結格式無效，請輸入有效的網址", "Invalid URL format. Please enter a valid URL.").to_string())?;
    match parsed.scheme() {
        "http" | "https" => Ok(parsed.to_string()),
        _ => Err(crate::tr!("仅支持 http / https 网址", "僅支援 http / https 網址", "Only http / https URLs are supported").to_string()),
    }
}

pub fn normalize_url(raw: &str) -> String {
    let trimmed = raw.trim();
    let Ok(mut parsed) = Url::parse(trimmed) else {
        return trimmed.to_lowercase();
    };
    // Drop common tracking parameters while preserving meaningful query keys
    let filtered_pairs: Vec<(String, String)> = parsed
        .query_pairs()
        .filter(|(k, _)| {
            let kl = k.to_lowercase();
            !(kl.starts_with("utm_")
                || kl == "fbclid"
                || kl == "gclid"
                || kl == "spm"
                || kl == "from")
        })
        .map(|(k, v)| (k.into_owned(), v.into_owned()))
        .collect();
    if filtered_pairs.is_empty() {
        parsed.set_query(None);
    } else {
        let mut ser = parsed.query_pairs_mut();
        ser.clear();
        for (k, v) in filtered_pairs {
            ser.append_pair(&k, &v);
        }
    }
    let mut s = parsed.to_string();
    if parsed.path() == "/" && parsed.query().is_none() && parsed.fragment().is_none() {
        while s.ends_with('/') {
            s.pop();
        }
    }
    s
}

pub fn default_title_from_url(url_str: &str) -> String {
    if let Ok(parsed) = Url::parse(url_str) {
        if let Some(host) = parsed.host_str() {
            let clean_host = host.strip_prefix("www.").unwrap_or(host);
            let path = parsed.path().trim_matches('/');
            if path.is_empty() {
                return clean_host.to_string();
            }
            if let Some(seg) = path.split('/').last() {
                if !seg.is_empty() && seg.len() <= 48 {
                    return format!("{} · {}", clean_host, seg);
                }
            }
            return clean_host.to_string();
        }
    }
    url_str.to_string()
}

fn open_db(db_path: &Path) -> Result<Connection, String> {
    let conn = crate::services::app_db::open_app_db_at(db_path)
        .map_err(|e| crate::tr_fmt!("打开书签数据库失败: {}", "開啟書籤資料庫失敗: {}", "Failed to open bookmark database: {}", e))?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
        PRAGMA busy_timeout = 5000;
        CREATE TABLE IF NOT EXISTS bookmark_meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS bookmark_spaces (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            color TEXT NOT NULL DEFAULT 'sky',
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS bookmark_categories (
            id TEXT PRIMARY KEY,
            space_id TEXT NOT NULL DEFAULT '',
            name TEXT NOT NULL,
            color TEXT NOT NULL DEFAULT 'sky',
            icon TEXT NOT NULL DEFAULT 'bookmark',
            collapsed INTEGER NOT NULL DEFAULT 0,
            pinned INTEGER NOT NULL DEFAULT 0,
            is_inbox INTEGER NOT NULL DEFAULT 0,
            sort_order INTEGER NOT NULL DEFAULT 0,
            source TEXT NOT NULL DEFAULT 'local',
            source_key TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_bm_cat_sort ON bookmark_categories (pinned DESC, sort_order ASC, created_at ASC);
        CREATE INDEX IF NOT EXISTS idx_bm_cat_source_key ON bookmark_categories (source_key);
        CREATE TABLE IF NOT EXISTS bookmark_items (
            id TEXT PRIMARY KEY,
            category_id TEXT NOT NULL,
            url TEXT NOT NULL,
            normalized_url TEXT NOT NULL DEFAULT '',
            title TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            note TEXT NOT NULL DEFAULT '',
            favicon TEXT NOT NULL DEFAULT '',
            pinned INTEGER NOT NULL DEFAULT 0,
            sort_order INTEGER NOT NULL DEFAULT 0,
            visit_count INTEGER NOT NULL DEFAULT 0,
            last_visited_at INTEGER NOT NULL DEFAULT 0,
            source TEXT NOT NULL DEFAULT 'local',
            source_key TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_bm_item_cat ON bookmark_items (category_id, pinned DESC, sort_order ASC, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_bm_item_source_key ON bookmark_items (source_key);
        CREATE TABLE IF NOT EXISTS bookmark_favicon_cache (
            origin TEXT PRIMARY KEY,
            favicon TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'miss',
            updated_at INTEGER NOT NULL
        );",
    )
    .map_err(|e| crate::tr_fmt!("初始化书签数据表失败: {}", "初始化書籤資料表失敗: {}", "Failed to initialize bookmark tables: {}", e))?;
    seed_defaults_if_needed(&conn)?;
    Ok(conn)
}

fn seed_defaults_if_needed(conn: &Connection) -> Result<(), String> {
    let seeded: Option<String> = conn
        .query_row(
            "SELECT value FROM bookmark_meta WHERE key = 'seeded_v1'",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| crate::tr_fmt!("读取书签初始化状态失败: {}", "讀取書籤初始化狀態失敗: {}", "Failed to read bookmark initialization status: {}", e))?;
    if seeded.is_some() {
        return Ok(());
    }

    let cat_count: i64 = conn
        .query_row("SELECT COUNT(1) FROM bookmark_categories", [], |r| r.get(0))
        .unwrap_or(0);
    if cat_count == 0 {
        let ts = now_ms();
        let defaults = [
            (crate::tr!("待整理", "待整理", "Inbox"), "slate", "inbox", true, 0_i64),
            (crate::tr!("常用工具", "常用工具", "Tools"), "sky", "bolt", false, 1_i64),
            (crate::tr!("技术文档", "技術文件", "Docs"), "violet", "code", false, 2_i64),
            (crate::tr!("灵感收藏", "靈感收藏", "Inspiration"), "emerald", "spark", false, 3_i64),
        ];
        for (name, color, icon, is_inbox, sort_order) in defaults {
            conn.execute(
                "INSERT INTO bookmark_categories
                 (id, space_id, name, color, icon, collapsed, pinned, is_inbox, sort_order, source, source_key, created_at, updated_at)
                 VALUES (?1, '', ?2, ?3, ?4, 0, 0, ?5, ?6, 'local', '', ?7, ?7)",
                params![
                    Uuid::new_v4().to_string(),
                    name,
                    color,
                    icon,
                    if is_inbox { 1 } else { 0 },
                    sort_order,
                    ts
                ],
            )
            .map_err(|e| crate::tr_fmt!("初始化默认分类失败: {}", "初始化預設分類失敗: {}", "Failed to initialize default categories: {}", e))?;
        }
    }

    conn.execute(
        "INSERT OR REPLACE INTO bookmark_meta (key, value) VALUES ('seeded_v1', '1')",
        [],
    )
    .map_err(|e| crate::tr_fmt!("保存书签初始化标记失败: {}", "儲存書籤初始化標記失敗: {}", "Failed to save bookmark init flag: {}", e))?;
    Ok(())
}

fn row_to_space(row: &rusqlite::Row) -> rusqlite::Result<BookmarkSpace> {
    Ok(BookmarkSpace {
        id: row.get(0)?,
        name: row.get(1)?,
        color: row.get(2)?,
        sort_order: row.get(3)?,
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
    })
}

fn row_to_category(row: &rusqlite::Row) -> rusqlite::Result<BookmarkCategory> {
    Ok(BookmarkCategory {
        id: row.get(0)?,
        space_id: row.get(1)?,
        name: row.get(2)?,
        color: row.get(3)?,
        icon: row.get(4)?,
        collapsed: row.get::<_, i64>(5)? != 0,
        pinned: row.get::<_, i64>(6)? != 0,
        is_inbox: row.get::<_, i64>(7)? != 0,
        sort_order: row.get(8)?,
        source: row.get(9)?,
        source_key: row.get(10)?,
        created_at: row.get(11)?,
        updated_at: row.get(12)?,
    })
}

fn row_to_item(row: &rusqlite::Row) -> rusqlite::Result<BookmarkItem> {
    Ok(BookmarkItem {
        id: row.get(0)?,
        category_id: row.get(1)?,
        url: row.get(2)?,
        normalized_url: row.get(3)?,
        title: row.get(4)?,
        description: row.get(5)?,
        note: row.get(6)?,
        favicon: row.get(7)?,
        pinned: row.get::<_, i64>(8)? != 0,
        sort_order: row.get(9)?,
        visit_count: row.get(10)?,
        last_visited_at: row.get(11)?,
        source: row.get(12)?,
        source_key: row.get(13)?,
        created_at: row.get(14)?,
        updated_at: row.get(15)?,
    })
}

pub fn get_board() -> Result<BookmarkBoard, String> {
    get_board_at(&default_db_path()?)
}

pub fn get_board_at(db_path: &Path) -> Result<BookmarkBoard, String> {
    let conn = open_db(db_path)?;

    let mut sp_stmt = conn
        .prepare("SELECT id, name, color, sort_order, created_at, updated_at FROM bookmark_spaces ORDER BY sort_order ASC, created_at ASC")
        .map_err(|e| crate::tr_fmt!("查询书签空间失败: {}", "查詢書籤空間失敗: {}", "Failed to query bookmark spaces: {}", e))?;
    let spaces = sp_stmt
        .query_map([], row_to_space)
        .map_err(|e| crate::tr_fmt!("读取书签空间失败: {}", "讀取書籤空間失敗: {}", "Failed to read bookmark spaces: {}", e))?
        .filter_map(|r| r.ok())
        .collect();

    let mut cat_stmt = conn
        .prepare(
            "SELECT id, space_id, name, color, icon, collapsed, pinned, is_inbox, sort_order, source, source_key, created_at, updated_at
             FROM bookmark_categories
             ORDER BY pinned DESC, sort_order ASC, created_at ASC",
        )
        .map_err(|e| crate::tr_fmt!("查询书签分类失败: {}", "查詢書籤分類失敗: {}", "Failed to query bookmark categories: {}", e))?;
    let categories = cat_stmt
        .query_map([], row_to_category)
        .map_err(|e| crate::tr_fmt!("读取书签分类失败: {}", "讀取書籤分類失敗: {}", "Failed to read bookmark categories: {}", e))?
        .filter_map(|r| r.ok())
        .collect();

    let mut item_stmt = conn
        .prepare(
            "SELECT id, category_id, url, normalized_url, title, description, note, favicon, pinned, sort_order, visit_count, last_visited_at, source, source_key, created_at, updated_at
             FROM bookmark_items
             ORDER BY pinned DESC, sort_order ASC, created_at DESC",
        )
        .map_err(|e| crate::tr_fmt!("查询书签条目失败: {}", "查詢書籤項目失敗: {}", "Failed to query bookmark items: {}", e))?;
    let items = item_stmt
        .query_map([], row_to_item)
        .map_err(|e| crate::tr_fmt!("读取书签条目失败: {}", "讀取書籤項目失敗: {}", "Failed to read bookmark items: {}", e))?
        .filter_map(|r| r.ok())
        .collect();

    Ok(BookmarkBoard {
        spaces,
        categories,
        items,
    })
}

pub fn upsert_synced_space(space: &BookmarkSpace) -> Result<bool, String> {
    upsert_synced_space_at(&default_db_path()?, space)
}

pub fn upsert_synced_space_at(db_path: &Path, space: &BookmarkSpace) -> Result<bool, String> {
    let conn = open_db(db_path)?;
    let changed = conn
        .execute(
            "INSERT INTO bookmark_spaces (id, name, color, sort_order, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(id) DO UPDATE SET
               name = excluded.name,
               color = excluded.color,
               sort_order = excluded.sort_order,
               updated_at = excluded.updated_at
             WHERE excluded.updated_at >= bookmark_spaces.updated_at",
            params![
                space.id,
                space.name,
                space.color,
                space.sort_order,
                space.created_at,
                space.updated_at,
            ],
        )
        .map_err(|e| crate::tr_fmt!("同步写入书签空间失败: {}", "同步寫入書籤空間失敗: {}", "Failed to sync bookmark space: {}", e))?;
    Ok(changed > 0)
}

pub fn upsert_synced_category(cat: &BookmarkCategory) -> Result<bool, String> {
    upsert_synced_category_at(&default_db_path()?, cat)
}

pub fn upsert_synced_category_at(db_path: &Path, cat: &BookmarkCategory) -> Result<bool, String> {
    let conn = open_db(db_path)?;
    let changed = conn
        .execute(
            "INSERT INTO bookmark_categories
             (id, space_id, name, color, icon, collapsed, pinned, is_inbox, sort_order, source, source_key, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
             ON CONFLICT(id) DO UPDATE SET
               space_id = excluded.space_id,
               name = excluded.name,
               color = excluded.color,
               icon = excluded.icon,
               collapsed = excluded.collapsed,
               pinned = excluded.pinned,
               is_inbox = excluded.is_inbox,
               sort_order = excluded.sort_order,
               source = excluded.source,
               source_key = excluded.source_key,
               updated_at = excluded.updated_at
             WHERE excluded.updated_at >= bookmark_categories.updated_at",
            params![
                cat.id,
                cat.space_id,
                cat.name,
                cat.color,
                cat.icon,
                if cat.collapsed { 1 } else { 0 },
                if cat.pinned { 1 } else { 0 },
                if cat.is_inbox { 1 } else { 0 },
                cat.sort_order,
                cat.source,
                cat.source_key,
                cat.created_at,
                cat.updated_at,
            ],
        )
        .map_err(|e| crate::tr_fmt!("同步写入书签分类失败: {}", "同步寫入書籤分類失敗: {}", "Failed to sync bookmark category: {}", e))?;
    Ok(changed > 0)
}

pub fn upsert_synced_item(item: &BookmarkItem) -> Result<bool, String> {
    upsert_synced_item_at(&default_db_path()?, item)
}

/// Fine-grained timestamp-guarded bookmark upsert:
/// - Never lets an older remote record overwrite newer local fields.
/// - Performs field-level merges for monotonic counters (`visit_count`, `last_visited_at`) and
///   preserves non-empty `favicon` when the incoming record has an empty icon.
/// - Returns `Ok(true)` if remote won (inserted or updated), `Ok(false)` if local was newer.
pub fn upsert_synced_item_at(db_path: &Path, item: &BookmarkItem) -> Result<bool, String> {
    let conn = open_db(db_path)?;
    let existing_updated: Option<i64> = conn
        .query_row(
            "SELECT updated_at FROM bookmark_items WHERE id = ?1",
            params![item.id],
            |r| r.get(0),
        )
        .ok();

    if let Some(local_upd) = existing_updated {
        if item.updated_at < local_upd {
            // Local is strictly newer: NEVER overwrite title/url/note/category,
            // only merge monotonic counters and fill missing favicon.
            let _ = conn.execute(
                "UPDATE bookmark_items SET
                   visit_count = MAX(visit_count, ?2),
                   last_visited_at = MAX(last_visited_at, ?3),
                   favicon = CASE WHEN length(trim(favicon)) = 0 AND length(trim(?4)) > 0 THEN ?4 ELSE favicon END
                 WHERE id = ?1",
                params![item.id, item.visit_count, item.last_visited_at, item.favicon],
            );
            return Ok(false);
        }
    }

    conn.execute(
        "INSERT INTO bookmark_items
         (id, category_id, url, normalized_url, title, description, note, favicon, pinned, sort_order, visit_count, last_visited_at, source, source_key, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)
         ON CONFLICT(id) DO UPDATE SET
           category_id = excluded.category_id,
           url = excluded.url,
           normalized_url = excluded.normalized_url,
           title = excluded.title,
           description = excluded.description,
           note = excluded.note,
           favicon = CASE WHEN length(trim(excluded.favicon)) > 0 THEN excluded.favicon ELSE bookmark_items.favicon END,
           pinned = excluded.pinned,
           sort_order = excluded.sort_order,
           visit_count = MAX(bookmark_items.visit_count, excluded.visit_count),
           last_visited_at = MAX(bookmark_items.last_visited_at, excluded.last_visited_at),
           source = excluded.source,
           source_key = excluded.source_key,
           updated_at = excluded.updated_at",
        params![
            item.id,
            item.category_id,
            item.url,
            item.normalized_url,
            item.title,
            item.description,
            item.note,
            item.favicon,
            if item.pinned { 1 } else { 0 },
            item.sort_order,
            item.visit_count,
            item.last_visited_at,
            item.source,
            item.source_key,
            item.created_at,
            item.updated_at,
        ],
    )
    .map_err(|e| crate::tr_fmt!("同步写入书签条目失败: {}", "同步寫入書籤項目失敗: {}", "Failed to sync bookmark item: {}", e))?;
    Ok(true)
}

pub fn delete_synced_by_id_if_older(
    table: &str,
    id: &str,
    remote_deleted_at: i64,
) -> Result<bool, String> {
    delete_synced_by_id_if_older_at(&default_db_path()?, table, id, remote_deleted_at)
}

/// Modify-wins-over-delete guard for synced bookmark deletions:
/// Refuses to delete a local record whose `updated_at` is strictly newer than `remote_deleted_at`.
pub fn delete_synced_by_id_if_older_at(
    db_path: &Path,
    table: &str,
    id: &str,
    remote_deleted_at: i64,
) -> Result<bool, String> {
    let (select_sql, delete_sql) = match table {
        "bookmark_space" => (
            "SELECT updated_at FROM bookmark_spaces WHERE id = ?1",
            "DELETE FROM bookmark_spaces WHERE id = ?1",
        ),
        "bookmark_category" => (
            "SELECT updated_at FROM bookmark_categories WHERE id = ?1",
            "DELETE FROM bookmark_categories WHERE id = ?1",
        ),
        "bookmark_item" => (
            "SELECT updated_at FROM bookmark_items WHERE id = ?1",
            "DELETE FROM bookmark_items WHERE id = ?1",
        ),
        _ => return Ok(false),
    };
    let conn = open_db(db_path)?;
    if remote_deleted_at > 0 {
        if let Ok(local_upd) = conn.query_row(select_sql, params![id], |r| r.get::<_, i64>(0)) {
            if local_upd > remote_deleted_at {
                return Ok(false);
            }
        }
    }
    let deleted = conn
        .execute(delete_sql, params![id])
        .map_err(|e| crate::tr_fmt!("同步删除书签记录失败: {}", "同步刪除書籤紀錄失敗: {}", "Failed to sync bookmark deletion: {}", e))?;
    Ok(deleted > 0)
}

// ==================== Spaces ====================

pub fn create_space(name: &str, color: Option<&str>) -> Result<BookmarkSpace, String> {
    create_space_at(&default_db_path()?, name, color)
}

pub fn create_space_at(
    db_path: &Path,
    name: &str,
    color: Option<&str>,
) -> Result<BookmarkSpace, String> {
    let clean = name.trim();
    if clean.is_empty() {
        return Err(crate::tr!("分组名称不能为空", "分組名稱不能為空", "Group name cannot be empty").to_string());
    }
    let conn = open_db(db_path)?;
    let max_order: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(sort_order), -1) FROM bookmark_spaces",
            [],
            |r| r.get(0),
        )
        .unwrap_or(-1);
    let ts = now_ms();
    let space = BookmarkSpace {
        id: Uuid::new_v4().to_string(),
        name: clean.to_string(),
        color: color.unwrap_or("sky").trim().to_string(),
        sort_order: max_order + 1,
        created_at: ts,
        updated_at: ts,
    };
    conn.execute(
        "INSERT INTO bookmark_spaces (id, name, color, sort_order, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![space.id, space.name, space.color, space.sort_order, space.created_at, space.updated_at],
    )
    .map_err(|e| crate::tr_fmt!("新建分组失败: {}", "新建分組失敗: {}", "Failed to create group: {}", e))?;
    Ok(space)
}

pub fn update_space(id: &str, name: &str, color: Option<&str>) -> Result<BookmarkSpace, String> {
    update_space_at(&default_db_path()?, id, name, color)
}

pub fn update_space_at(
    db_path: &Path,
    id: &str,
    name: &str,
    color: Option<&str>,
) -> Result<BookmarkSpace, String> {
    let clean = name.trim();
    if clean.is_empty() {
        return Err(crate::tr!("分组名称不能为空", "分組名稱不能為空", "Group name cannot be empty").to_string());
    }
    let conn = open_db(db_path)?;
    let ts = now_ms();
    if let Some(c) = color {
        conn.execute(
            "UPDATE bookmark_spaces SET name = ?1, color = ?2, updated_at = ?3 WHERE id = ?4",
            params![clean, c.trim(), ts, id],
        )
        .map_err(|e| crate::tr_fmt!("更新分组失败: {}", "更新分組失敗: {}", "Failed to update group: {}", e))?;
    } else {
        conn.execute(
            "UPDATE bookmark_spaces SET name = ?1, updated_at = ?2 WHERE id = ?3",
            params![clean, ts, id],
        )
        .map_err(|e| crate::tr_fmt!("更新分组失败: {}", "更新分組失敗: {}", "Failed to update group: {}", e))?;
    }
    conn.query_row(
        "SELECT id, name, color, sort_order, created_at, updated_at FROM bookmark_spaces WHERE id = ?1",
        params![id],
        row_to_space,
    )
    .map_err(|e| crate::tr_fmt!("读取更新后的分组失败: {}", "讀取更新後的分組失敗: {}", "Failed to read updated group: {}", e))
}

pub fn delete_space(id: &str) -> Result<(), String> {
    delete_space_at(&default_db_path()?, id)
}

pub fn delete_space_at(db_path: &Path, id: &str) -> Result<(), String> {
    let conn = open_db(db_path)?;
    conn.execute(
        "UPDATE bookmark_categories SET space_id = '', updated_at = ?1 WHERE space_id = ?2",
        params![now_ms(), id],
    )
    .map_err(|e| crate::tr_fmt!("解除分类分组关联失败: {}", "解除分類分組關聯失敗: {}", "Failed to unlink categories from group: {}", e))?;
    conn.execute("DELETE FROM bookmark_spaces WHERE id = ?1", params![id])
        .map_err(|e| crate::tr_fmt!("删除分组失败: {}", "刪除分組失敗: {}", "Failed to delete group: {}", e))?;
    Ok(())
}

// ==================== Categories ====================

pub fn create_category(
    name: &str,
    color: &str,
    icon: &str,
    space_id: Option<&str>,
) -> Result<BookmarkCategory, String> {
    create_category_at(&default_db_path()?, name, color, icon, space_id)
}

pub fn create_category_at(
    db_path: &Path,
    name: &str,
    color: &str,
    icon: &str,
    space_id: Option<&str>,
) -> Result<BookmarkCategory, String> {
    let clean = name.trim();
    if clean.is_empty() {
        return Err(crate::tr!("分类名称不能为空", "分類名稱不能為空", "Category name cannot be empty").to_string());
    }
    let conn = open_db(db_path)?;
    let max_order: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(sort_order), -1) FROM bookmark_categories",
            [],
            |r| r.get(0),
        )
        .unwrap_or(-1);
    let ts = now_ms();
    let cat = BookmarkCategory {
        id: Uuid::new_v4().to_string(),
        space_id: space_id.unwrap_or("").trim().to_string(),
        name: clean.to_string(),
        color: if color.trim().is_empty() {
            "sky".to_string()
        } else {
            color.trim().to_string()
        },
        icon: if icon.trim().is_empty() {
            "bookmark".to_string()
        } else {
            icon.trim().to_string()
        },
        collapsed: false,
        pinned: false,
        is_inbox: false,
        sort_order: max_order + 1,
        source: "local".to_string(),
        source_key: String::new(),
        created_at: ts,
        updated_at: ts,
    };
    conn.execute(
        "INSERT INTO bookmark_categories
         (id, space_id, name, color, icon, collapsed, pinned, is_inbox, sort_order, source, source_key, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 0, 0, 0, ?6, 'local', '', ?7, ?8)",
        params![
            cat.id,
            cat.space_id,
            cat.name,
            cat.color,
            cat.icon,
            cat.sort_order,
            cat.created_at,
            cat.updated_at
        ],
    )
    .map_err(|e| crate::tr_fmt!("新建分类失败: {}", "新建分類失敗: {}", "Failed to create category: {}", e))?;
    Ok(cat)
}

pub fn update_category(
    id: &str,
    name: Option<&str>,
    color: Option<&str>,
    icon: Option<&str>,
    space_id: Option<&str>,
    pinned: Option<bool>,
    collapsed: Option<bool>,
) -> Result<BookmarkCategory, String> {
    update_category_at(
        &default_db_path()?,
        id,
        name,
        color,
        icon,
        space_id,
        pinned,
        collapsed,
    )
}

pub fn update_category_at(
    db_path: &Path,
    id: &str,
    name: Option<&str>,
    color: Option<&str>,
    icon: Option<&str>,
    space_id: Option<&str>,
    pinned: Option<bool>,
    collapsed: Option<bool>,
) -> Result<BookmarkCategory, String> {
    let conn = open_db(db_path)?;
    let mut current = conn
        .query_row(
            "SELECT id, space_id, name, color, icon, collapsed, pinned, is_inbox, sort_order, source, source_key, created_at, updated_at
             FROM bookmark_categories WHERE id = ?1",
            params![id],
            row_to_category,
        )
        .map_err(|_| crate::tr!("分类不存在", "分類不存在", "Category not found").to_string())?;

    if let Some(n) = name {
        let trimmed = n.trim();
        if trimmed.is_empty() {
            return Err(crate::tr!("分类名称不能为空", "分類名稱不能為空", "Category name cannot be empty").to_string());
        }
        current.name = trimmed.to_string();
    }
    if let Some(c) = color {
        if !c.trim().is_empty() {
            current.color = c.trim().to_string();
        }
    }
    if let Some(i) = icon {
        if !i.trim().is_empty() {
            current.icon = i.trim().to_string();
        }
    }
    if let Some(sp) = space_id {
        current.space_id = sp.trim().to_string();
    }
    if let Some(p) = pinned {
        current.pinned = p;
    }
    if let Some(c) = collapsed {
        current.collapsed = c;
    }
    current.updated_at = now_ms();

    conn.execute(
        "UPDATE bookmark_categories
         SET name = ?1, color = ?2, icon = ?3, space_id = ?4, pinned = ?5, collapsed = ?6, updated_at = ?7
         WHERE id = ?8",
        params![
            current.name,
            current.color,
            current.icon,
            current.space_id,
            if current.pinned { 1 } else { 0 },
            if current.collapsed { 1 } else { 0 },
            current.updated_at,
            id
        ],
    )
    .map_err(|e| crate::tr_fmt!("更新分类失败: {}", "更新分類失敗: {}", "Failed to update category: {}", e))?;
    Ok(current)
}

pub fn delete_category(id: &str, move_to_category_id: Option<&str>) -> Result<(), String> {
    delete_category_at(&default_db_path()?, id, move_to_category_id)
}

pub fn delete_category_at(
    db_path: &Path,
    id: &str,
    move_to_category_id: Option<&str>,
) -> Result<(), String> {
    let mut conn = open_db(db_path)?;
    let tx = conn
        .transaction()
        .map_err(|e| crate::tr_fmt!("开启事务失败: {}", "開啟交易失敗: {}", "Failed to begin transaction: {}", e))?;

    if let Some(target_id) = move_to_category_id.filter(|s| !s.trim().is_empty() && *s != id) {
        let max_order: i64 = tx
            .query_row(
                "SELECT COALESCE(MAX(sort_order), -1) FROM bookmark_items WHERE category_id = ?1",
                params![target_id],
                |r| r.get(0),
            )
            .unwrap_or(-1);
        let mut stmt = tx
            .prepare("SELECT id FROM bookmark_items WHERE category_id = ?1 ORDER BY sort_order ASC")
            .map_err(|e| crate::tr_fmt!("查询待迁移书签失败: {}", "查詢待遷移書籤失敗: {}", "Failed to query bookmarks to move: {}", e))?;
        let item_ids: Vec<String> = stmt
            .query_map(params![id], |r| r.get(0))
            .map_err(|e| crate::tr_fmt!("读取待迁移书签失败: {}", "讀取待遷移書籤失敗: {}", "Failed to read bookmarks to move: {}", e))?
            .filter_map(|r| r.ok())
            .collect();
        drop(stmt);
        let ts = now_ms();
        for (idx, item_id) in item_ids.iter().enumerate() {
            tx.execute(
                "UPDATE bookmark_items SET category_id = ?1, sort_order = ?2, updated_at = ?3 WHERE id = ?4",
                params![target_id, max_order + 1 + idx as i64, ts, item_id],
            )
            .map_err(|e| crate::tr_fmt!("迁移书签失败: {}", "遷移書籤失敗: {}", "Failed to move bookmarks: {}", e))?;
        }
    } else {
        tx.execute("DELETE FROM bookmark_items WHERE category_id = ?1", params![id])
            .map_err(|e| crate::tr_fmt!("删除分类下书签失败: {}", "刪除分類下書籤失敗: {}", "Failed to delete category bookmarks: {}", e))?;
    }

    tx.execute("DELETE FROM bookmark_categories WHERE id = ?1", params![id])
        .map_err(|e| crate::tr_fmt!("删除分类失败: {}", "刪除分類失敗: {}", "Failed to delete category: {}", e))?;
    tx.commit().map_err(|e| crate::tr_fmt!("提交删除分类失败: {}", "提交刪除分類失敗: {}", "Failed to commit category deletion: {}", e))?;
    Ok(())
}

pub fn reorder_categories(ordered_ids: &[String]) -> Result<(), String> {
    reorder_categories_at(&default_db_path()?, ordered_ids)
}

pub fn reorder_categories_at(db_path: &Path, ordered_ids: &[String]) -> Result<(), String> {
    let mut conn = open_db(db_path)?;
    let tx = conn
        .transaction()
        .map_err(|e| crate::tr_fmt!("开启分类排序事务失败: {}", "開啟分類排序交易失敗: {}", "Failed to begin category reorder transaction: {}", e))?;
    let ts = now_ms();
    for (idx, id) in ordered_ids.iter().enumerate() {
        tx.execute(
            "UPDATE bookmark_categories SET sort_order = ?1, updated_at = ?2 WHERE id = ?3",
            params![idx as i64, ts, id],
        )
        .map_err(|e| crate::tr_fmt!("更新分类排序失败: {}", "更新分類排序失敗: {}", "Failed to update category order: {}", e))?;
    }
    tx.commit().map_err(|e| crate::tr_fmt!("提交分类排序失败: {}", "提交分類排序失敗: {}", "Failed to commit category order: {}", e))?;
    Ok(())
}

// ==================== Items ====================

pub fn create_item(
    category_id: &str,
    url: &str,
    title: Option<&str>,
    description: Option<&str>,
    note: Option<&str>,
    favicon: Option<&str>,
) -> Result<BookmarkItem, String> {
    create_item_at(
        &default_db_path()?,
        category_id,
        url,
        title,
        description,
        note,
        favicon,
    )
}

pub fn create_item_at(
    db_path: &Path,
    category_id: &str,
    url: &str,
    title: Option<&str>,
    description: Option<&str>,
    note: Option<&str>,
    favicon: Option<&str>,
) -> Result<BookmarkItem, String> {
    let clean_url = sanitize_url(url)?;
    let norm = normalize_url(&clean_url);
    let conn = open_db(db_path)?;

    let cat_exists: bool = conn
        .query_row(
            "SELECT 1 FROM bookmark_categories WHERE id = ?1",
            params![category_id],
            |_| Ok(true),
        )
        .optional()
        .map_err(|e| crate::tr_fmt!("校验分类失败: {}", "校驗分類失敗: {}", "Failed to verify category: {}", e))?
        .unwrap_or(false);
    if !cat_exists {
        return Err(crate::tr!("目标分类不存在", "目標分類不存在", "Target category does not exist").to_string());
    }

    let max_order: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(sort_order), -1) FROM bookmark_items WHERE category_id = ?1",
            params![category_id],
            |r| r.get(0),
        )
        .unwrap_or(-1);

    let resolved_title = title
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| default_title_from_url(&clean_url));

    let ts = now_ms();
    let item = BookmarkItem {
        id: Uuid::new_v4().to_string(),
        category_id: category_id.to_string(),
        url: clean_url,
        normalized_url: norm,
        title: resolved_title,
        description: description.unwrap_or("").trim().to_string(),
        note: note.unwrap_or("").trim().to_string(),
        favicon: favicon.unwrap_or("").trim().to_string(),
        pinned: false,
        sort_order: max_order + 1,
        visit_count: 0,
        last_visited_at: 0,
        source: "local".to_string(),
        source_key: String::new(),
        created_at: ts,
        updated_at: ts,
    };

    conn.execute(
        "INSERT INTO bookmark_items
         (id, category_id, url, normalized_url, title, description, note, favicon, pinned, sort_order, visit_count, last_visited_at, source, source_key, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0, ?9, 0, 0, 'local', '', ?10, ?11)",
        params![
            item.id,
            item.category_id,
            item.url,
            item.normalized_url,
            item.title,
            item.description,
            item.note,
            item.favicon,
            item.sort_order,
            item.created_at,
            item.updated_at
        ],
    )
    .map_err(|e| crate::tr_fmt!("新增书签失败: {}", "新增書籤失敗: {}", "Failed to create bookmark: {}", e))?;

    Ok(item)
}

#[allow(clippy::too_many_arguments)]
pub fn update_item(
    id: &str,
    category_id: Option<&str>,
    url: Option<&str>,
    title: Option<&str>,
    description: Option<&str>,
    note: Option<&str>,
    favicon: Option<&str>,
    pinned: Option<bool>,
) -> Result<BookmarkItem, String> {
    update_item_at(
        &default_db_path()?,
        id,
        category_id,
        url,
        title,
        description,
        note,
        favicon,
        pinned,
    )
}

#[allow(clippy::too_many_arguments)]
pub fn update_item_at(
    db_path: &Path,
    id: &str,
    category_id: Option<&str>,
    url: Option<&str>,
    title: Option<&str>,
    description: Option<&str>,
    note: Option<&str>,
    favicon: Option<&str>,
    pinned: Option<bool>,
) -> Result<BookmarkItem, String> {
    let conn = open_db(db_path)?;
    let mut current = conn
        .query_row(
            "SELECT id, category_id, url, normalized_url, title, description, note, favicon, pinned, sort_order, visit_count, last_visited_at, source, source_key, created_at, updated_at
             FROM bookmark_items WHERE id = ?1",
            params![id],
            row_to_item,
        )
        .map_err(|_| crate::tr!("书签不存在", "書籤不存在", "Bookmark not found").to_string())?;

    if let Some(cid) = category_id {
        let trimmed = cid.trim();
        if !trimmed.is_empty() && trimmed != current.category_id {
            let max_order: i64 = conn
                .query_row(
                    "SELECT COALESCE(MAX(sort_order), -1) FROM bookmark_items WHERE category_id = ?1",
                    params![trimmed],
                    |r| r.get(0),
                )
                .unwrap_or(-1);
            current.category_id = trimmed.to_string();
            current.sort_order = max_order + 1;
        }
    }
    if let Some(u) = url {
        let clean_url = sanitize_url(u)?;
        current.normalized_url = normalize_url(&clean_url);
        current.url = clean_url;
    }
    if let Some(t) = title {
        let trimmed = t.trim();
        if !trimmed.is_empty() {
            current.title = trimmed.to_string();
        }
    }
    if let Some(d) = description {
        current.description = d.trim().to_string();
    }
    if let Some(n) = note {
        current.note = n.trim().to_string();
    }
    if let Some(f) = favicon {
        current.favicon = f.trim().to_string();
    }
    if let Some(p) = pinned {
        current.pinned = p;
    }
    current.updated_at = now_ms();

    conn.execute(
        "UPDATE bookmark_items
         SET category_id = ?1, url = ?2, normalized_url = ?3, title = ?4, description = ?5, note = ?6, favicon = ?7, pinned = ?8, sort_order = ?9, updated_at = ?10
         WHERE id = ?11",
        params![
            current.category_id,
            current.url,
            current.normalized_url,
            current.title,
            current.description,
            current.note,
            current.favicon,
            if current.pinned { 1 } else { 0 },
            current.sort_order,
            current.updated_at,
            id
        ],
    )
    .map_err(|e| crate::tr_fmt!("更新书签失败: {}", "更新書籤失敗: {}", "Failed to update bookmark: {}", e))?;

    Ok(current)
}

pub fn delete_item(id: &str) -> Result<(), String> {
    delete_item_at(&default_db_path()?, id)
}

pub fn delete_item_at(db_path: &Path, id: &str) -> Result<(), String> {
    let conn = open_db(db_path)?;
    conn.execute("DELETE FROM bookmark_items WHERE id = ?1", params![id])
        .map_err(|e| crate::tr_fmt!("删除书签失败: {}", "刪除書籤失敗: {}", "Failed to delete bookmark: {}", e))?;
    Ok(())
}

pub fn move_item(id: &str, target_category_id: &str, target_index: usize) -> Result<(), String> {
    move_item_at(&default_db_path()?, id, target_category_id, target_index)
}

pub fn move_item_at(
    db_path: &Path,
    id: &str,
    target_category_id: &str,
    target_index: usize,
) -> Result<(), String> {
    let mut conn = open_db(db_path)?;
    let tx = conn
        .transaction()
        .map_err(|e| crate::tr_fmt!("开启移动书签事务失败: {}", "開啟移動書籤交易失敗: {}", "Failed to begin move bookmark transaction: {}", e))?;

    let old_cat: String = tx
        .query_row(
            "SELECT category_id FROM bookmark_items WHERE id = ?1",
            params![id],
            |r| r.get(0),
        )
        .map_err(|_| crate::tr!("书签不存在", "書籤不存在", "Bookmark not found").to_string())?;

    // Collect ordered items in target category excluding the moved item
    let mut stmt = tx
        .prepare(
            "SELECT id FROM bookmark_items
             WHERE category_id = ?1 AND id != ?2
             ORDER BY pinned DESC, sort_order ASC, created_at DESC",
        )
        .map_err(|e| crate::tr_fmt!("读取目标分类书签失败: {}", "讀取目標分類書籤失敗: {}", "Failed to read target category bookmarks: {}", e))?;
    let mut target_ids: Vec<String> = stmt
        .query_map(params![target_category_id, id], |r| r.get(0))
        .map_err(|e| crate::tr_fmt!("遍历目标分类书签失败: {}", "遍歷目標分類書籤失敗: {}", "Failed to iterate target category bookmarks: {}", e))?
        .filter_map(|r| r.ok())
        .collect();
    drop(stmt);

    let insert_pos = target_index.min(target_ids.len());
    target_ids.insert(insert_pos, id.to_string());

    let ts = now_ms();
    for (idx, item_id) in target_ids.iter().enumerate() {
        tx.execute(
            "UPDATE bookmark_items SET category_id = ?1, sort_order = ?2, updated_at = ?3 WHERE id = ?4",
            params![target_category_id, idx as i64, ts, item_id],
        )
        .map_err(|e| crate::tr_fmt!("更新目标分类排序失败: {}", "更新目標分類排序失敗: {}", "Failed to update target category order: {}", e))?;
    }

    if old_cat != target_category_id {
        let mut old_stmt = tx
            .prepare(
                "SELECT id FROM bookmark_items
                 WHERE category_id = ?1
                 ORDER BY pinned DESC, sort_order ASC, created_at DESC",
            )
            .map_err(|e| crate::tr_fmt!("读取原分类书签失败: {}", "讀取原分類書籤失敗: {}", "Failed to read source category bookmarks: {}", e))?;
        let old_ids: Vec<String> = old_stmt
            .query_map(params![old_cat], |r| r.get(0))
            .map_err(|e| crate::tr_fmt!("遍历原分类书签失败: {}", "遍歷原分類書籤失敗: {}", "Failed to iterate source category bookmarks: {}", e))?
            .filter_map(|r| r.ok())
            .collect();
        drop(old_stmt);
        for (idx, item_id) in old_ids.iter().enumerate() {
            tx.execute(
                "UPDATE bookmark_items SET sort_order = ?1 WHERE id = ?2",
                params![idx as i64, item_id],
            )
            .map_err(|e| crate::tr_fmt!("重排原分类失败: {}", "重排原分類失敗: {}", "Failed to reorder source category: {}", e))?;
        }
    }

    tx.commit().map_err(|e| crate::tr_fmt!("提交移动书签失败: {}", "提交移動書籤失敗: {}", "Failed to commit bookmark move: {}", e))?;
    Ok(())
}

pub fn record_visit(id: &str) -> Result<BookmarkItem, String> {
    record_visit_at(&default_db_path()?, id)
}

pub fn record_visit_at(db_path: &Path, id: &str) -> Result<BookmarkItem, String> {
    let conn = open_db(db_path)?;
    let ts = now_ms();
    conn.execute(
        "UPDATE bookmark_items SET visit_count = visit_count + 1, last_visited_at = ?1 WHERE id = ?2",
        params![ts, id],
    )
    .map_err(|e| crate::tr_fmt!("记录访问次数失败: {}", "記錄造訪次數失敗: {}", "Failed to record visit count: {}", e))?;
    conn.query_row(
        "SELECT id, category_id, url, normalized_url, title, description, note, favicon, pinned, sort_order, visit_count, last_visited_at, source, source_key, created_at, updated_at
         FROM bookmark_items WHERE id = ?1",
        params![id],
        row_to_item,
    )
    .map_err(|_| crate::tr!("书签不存在", "書籤不存在", "Bookmark not found").to_string())
}

// ==================== Local Chrome Discovery & Sync ====================

fn chrome_base_dir() -> Option<PathBuf> {
    let home = std::env::var("HOME").ok()?;
    let p = PathBuf::from(home).join("Library/Application Support/Google/Chrome");
    if p.exists() {
        Some(p)
    } else {
        None
    }
}

fn count_chrome_urls(node: &Value) -> usize {
    match node.get("type").and_then(|v| v.as_str()) {
        Some("url") => 1,
        Some("folder") => node
            .get("children")
            .and_then(|c| c.as_array())
            .map(|arr| arr.iter().map(count_chrome_urls).sum())
            .unwrap_or(0),
        _ => 0,
    }
}

pub fn list_chrome_profiles() -> Result<Vec<ChromeProfileInfo>, String> {
    let Some(base) = chrome_base_dir() else {
        return Ok(Vec::new());
    };
    list_chrome_profiles_in(&base)
}

pub fn list_chrome_profiles_in(base: &Path) -> Result<Vec<ChromeProfileInfo>, String> {
    let mut info_cache: HashMap<String, (String, String)> = HashMap::new();
    let local_state_path = base.join("Local State");
    if let Ok(raw) = fs::read_to_string(&local_state_path) {
        if let Ok(json) = serde_json::from_str::<Value>(&raw) {
            if let Some(cache) = json
                .get("profile")
                .and_then(|p| p.get("info_cache"))
                .and_then(|c| c.as_object())
            {
                for (dir_name, entry) in cache {
                    let display_name = entry
                        .get("name")
                        .and_then(|v| v.as_str())
                        .unwrap_or(dir_name)
                        .to_string();
                    let email = entry
                        .get("user_name")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    info_cache.insert(dir_name.clone(), (display_name, email));
                }
            }
        }
    }

    let entries = fs::read_dir(base).map_err(|e| crate::tr_fmt!("读取 Chrome 目录失败: {}", "讀取 Chrome 目錄失敗: {}", "Failed to read Chrome directory: {}", e))?;
    let mut profiles = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let bm_path = path.join("Bookmarks");
        if !bm_path.is_file() {
            continue;
        }
        let dir_name = entry.file_name().to_string_lossy().into_owned();
        let mut count = 0;
        if let Ok(raw) = fs::read_to_string(&bm_path) {
            if let Ok(json) = serde_json::from_str::<Value>(&raw) {
                if let Some(roots) = json.get("roots").and_then(|r| r.as_object()) {
                    for root_val in roots.values() {
                        count += count_chrome_urls(root_val);
                    }
                }
            }
        }
        let (display_name, email) = info_cache
            .get(&dir_name)
            .cloned()
            .unwrap_or_else(|| (dir_name.clone(), String::new()));

        profiles.push(ChromeProfileInfo {
            profile_dir: dir_name,
            display_name,
            email,
            bookmark_count: count,
            bookmarks_path: bm_path.to_string_lossy().into_owned(),
        });
    }

    profiles.sort_by(|a, b| {
        let a_default = a.profile_dir == "Default";
        let b_default = b.profile_dir == "Default";
        b_default
            .cmp(&a_default)
            .then_with(|| b.bookmark_count.cmp(&a.bookmark_count))
            .then_with(|| a.display_name.cmp(&b.display_name))
    });
    Ok(profiles)
}

struct ParsedExternalCategory {
    name: String,
    source_key: String,
    items: Vec<ParsedExternalItem>,
}

struct ParsedExternalItem {
    title: String,
    url: String,
    description: String,
    source_key: String,
}

fn collect_chrome_folder_urls(
    node: &Value,
    profile_dir: &str,
    subpath: &[String],
    out: &mut Vec<ParsedExternalItem>,
) {
    let Some(children) = node.get("children").and_then(|c| c.as_array()) else {
        return;
    };
    for child in children {
        match child.get("type").and_then(|t| t.as_str()) {
            Some("url") => {
                let raw_url = child.get("url").and_then(|u| u.as_str()).unwrap_or("");
                let Ok(clean_url) = sanitize_url(raw_url) else {
                    continue;
                };
                let title = child
                    .get("name")
                    .and_then(|n| n.as_str())
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .unwrap_or_else(|| default_title_from_url(&clean_url));
                let guid = child
                    .get("guid")
                    .or_else(|| child.get("id"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                let source_key = if guid.is_empty() {
                    format!("chrome:{}:url:{}", profile_dir, normalize_url(&clean_url))
                } else {
                    format!("chrome:{}:item:{}", profile_dir, guid)
                };
                let desc = if subpath.is_empty() {
                    String::new()
                } else {
                    subpath.join(" / ")
                };
                out.push(ParsedExternalItem {
                    title,
                    url: clean_url,
                    description: desc,
                    source_key,
                });
            }
            Some("folder") => {
                let fname = child
                    .get("name")
                    .and_then(|n| n.as_str())
                    .unwrap_or(crate::tr!("子目录", "子目錄", "Subfolder"))
                    .trim()
                    .to_string();
                let mut next = subpath.to_vec();
                if !fname.is_empty() {
                    next.push(fname);
                }
                collect_chrome_folder_urls(child, profile_dir, &next, out);
            }
            _ => {}
        }
    }
}

fn parse_chrome_bookmarks_json(
    raw_json: &str,
    profile_dir: &str,
) -> Result<Vec<ParsedExternalCategory>, String> {
    let root_val: Value =
        serde_json::from_str(raw_json).map_err(|e| crate::tr_fmt!("解析 Chrome 书签文件失败: {}", "解析 Chrome 書籤檔案失敗: {}", "Failed to parse Chrome bookmarks file: {}", e))?;
    let Some(roots) = root_val.get("roots").and_then(|r| r.as_object()) else {
        return Err(crate::tr!("Chrome 书签文件格式异常：缺少 roots 字段", "Chrome 書籤檔案格式異常：缺少 roots 欄位", "Invalid Chrome bookmarks file: missing roots field").to_string());
    };

    let root_specs = [
        ("bookmark_bar", crate::tr!("Chrome 书签栏", "Chrome 書籤列", "Chrome Bookmarks Bar")),
        ("other", crate::tr!("Chrome 其他书签", "Chrome 其他書籤", "Chrome Other Bookmarks")),
        ("synced", crate::tr!("Chrome 移动书签", "Chrome 行動書籤", "Chrome Mobile Bookmarks")),
    ];

    let mut categories = Vec::new();
    for (root_key, fallback_cat_name) in root_specs {
        let Some(root_node) = roots.get(root_key) else {
            continue;
        };
        let Some(children) = root_node.get("children").and_then(|c| c.as_array()) else {
            continue;
        };

        let mut direct_items = Vec::new();
        for child in children {
            match child.get("type").and_then(|t| t.as_str()) {
                Some("url") => {
                    let raw_url = child.get("url").and_then(|u| u.as_str()).unwrap_or("");
                    let Ok(clean_url) = sanitize_url(raw_url) else {
                        continue;
                    };
                    let title = child
                        .get("name")
                        .and_then(|n| n.as_str())
                        .map(|s| s.trim().to_string())
                        .filter(|s| !s.is_empty())
                        .unwrap_or_else(|| default_title_from_url(&clean_url));
                    let guid = child
                        .get("guid")
                        .or_else(|| child.get("id"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    let source_key = if guid.is_empty() {
                        format!("chrome:{}:url:{}", profile_dir, normalize_url(&clean_url))
                    } else {
                        format!("chrome:{}:item:{}", profile_dir, guid)
                    };
                    direct_items.push(ParsedExternalItem {
                        title,
                        url: clean_url,
                        description: String::new(),
                        source_key,
                    });
                }
                Some("folder") => {
                    let folder_name = child
                        .get("name")
                        .and_then(|n| n.as_str())
                        .map(|s| s.trim().to_string())
                        .filter(|s| !s.is_empty())
                        .unwrap_or_else(|| crate::tr!("未命名文件夹", "未命名資料夾", "Untitled Folder").to_string());
                    let guid = child
                        .get("guid")
                        .or_else(|| child.get("id"))
                        .and_then(|v| v.as_str())
                        .unwrap_or(&folder_name);
                    let source_key = format!("chrome:{}:folder:{}", profile_dir, guid);
                    let mut folder_items = Vec::new();
                    collect_chrome_folder_urls(child, profile_dir, &[], &mut folder_items);
                    if !folder_items.is_empty() {
                        categories.push(ParsedExternalCategory {
                            name: folder_name,
                            source_key,
                            items: folder_items,
                        });
                    }
                }
                _ => {}
            }
        }

        if !direct_items.is_empty() {
            categories.insert(
                0,
                ParsedExternalCategory {
                    name: fallback_cat_name.to_string(),
                    source_key: format!("chrome:{}:root:{}", profile_dir, root_key),
                    items: direct_items,
                },
            );
        }
    }

    Ok(categories)
}

fn upsert_external_categories(
    conn: &mut Connection,
    parsed: Vec<ParsedExternalCategory>,
    source: &str,
    space_id: &str,
) -> Result<BookmarkImportReport, String> {
    let tx = conn
        .transaction()
        .map_err(|e| crate::tr_fmt!("开启书签同步事务失败: {}", "開啟書籤同步交易失敗: {}", "Failed to begin bookmark sync transaction: {}", e))?;
    let mut report = BookmarkImportReport::default();
    let ts = now_ms();

    let mut next_cat_order: i64 = tx
        .query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM bookmark_categories",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);

    for (cat_idx, ext_cat) in parsed.into_iter().enumerate() {
        if ext_cat.items.is_empty() {
            continue;
        }

        // Find existing category by source_key first, or by name+space for HTML import
        let existing_cat_id: Option<String> = if !ext_cat.source_key.is_empty() {
            tx.query_row(
                "SELECT id FROM bookmark_categories WHERE source_key = ?1",
                params![ext_cat.source_key],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| crate::tr_fmt!("查询已有分类失败: {}", "查詢已有分類失敗: {}", "Failed to query existing categories: {}", e))?
        } else {
            tx.query_row(
                "SELECT id FROM bookmark_categories WHERE name = ?1 AND space_id = ?2 LIMIT 1",
                params![ext_cat.name, space_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| crate::tr_fmt!("按名称查询分类失败: {}", "按名稱查詢分類失敗: {}", "Failed to query category by name: {}", e))?
        };

        let cat_id = if let Some(cid) = existing_cat_id {
            tx.execute(
                "UPDATE bookmark_categories SET name = ?1, updated_at = ?2 WHERE id = ?3",
                params![ext_cat.name, ts, cid],
            )
            .map_err(|e| crate::tr_fmt!("更新同步分类失败: {}", "更新同步分類失敗: {}", "Failed to update synced category: {}", e))?;
            report.updated_categories += 1;
            cid
        } else {
            let cid = Uuid::new_v4().to_string();
            let color = PALETTE[(next_cat_order as usize + cat_idx) % PALETTE.len()];
            let icon = if source == "chrome" { "globe" } else { "folder" };
            tx.execute(
                "INSERT INTO bookmark_categories
                 (id, space_id, name, color, icon, collapsed, pinned, is_inbox, sort_order, source, source_key, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, 0, 0, 0, ?6, ?7, ?8, ?9, ?9)",
                params![
                    cid,
                    space_id,
                    ext_cat.name,
                    color,
                    icon,
                    next_cat_order,
                    source,
                    ext_cat.source_key,
                    ts
                ],
            )
            .map_err(|e| crate::tr_fmt!("创建同步分类失败: {}", "建立同步分類失敗: {}", "Failed to create synced category: {}", e))?;
            next_cat_order += 1;
            report.added_categories += 1;
            cid
        };

        let mut next_item_order: i64 = tx
            .query_row(
                "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM bookmark_items WHERE category_id = ?1",
                params![cat_id],
                |r| r.get(0),
            )
            .unwrap_or(0);

        let mut seen_norms_in_batch: HashSet<String> = HashSet::new();

        for ext_item in ext_cat.items {
            let norm = normalize_url(&ext_item.url);
            if !seen_norms_in_batch.insert(norm.clone()) {
                report.skipped_items += 1;
                continue;
            }

            let existing_by_key: Option<(String, String, String)> = if !ext_item.source_key.is_empty() {
                tx.query_row(
                    "SELECT id, title, url FROM bookmark_items WHERE source_key = ?1",
                    params![ext_item.source_key],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .optional()
                .map_err(|e| crate::tr_fmt!("查询同步书签失败: {}", "查詢同步書籤失敗: {}", "Failed to query synced bookmarks: {}", e))?
            } else {
                None
            };

            if let Some((item_id, old_title, old_url)) = existing_by_key {
                if old_title != ext_item.title || old_url != ext_item.url {
                    tx.execute(
                        "UPDATE bookmark_items SET title = ?1, url = ?2, normalized_url = ?3, updated_at = ?4 WHERE id = ?5",
                        params![ext_item.title, ext_item.url, norm, ts, item_id],
                    )
                    .map_err(|e| crate::tr_fmt!("更新同步书签失败: {}", "更新同步書籤失敗: {}", "Failed to update synced bookmark: {}", e))?;
                    report.updated_items += 1;
                } else {
                    report.skipped_items += 1;
                }
                continue;
            }

            // Avoid duplicating identical URL already present in the same category
            let dup_in_cat: Option<String> = tx
                .query_row(
                    "SELECT id FROM bookmark_items WHERE category_id = ?1 AND normalized_url = ?2 LIMIT 1",
                    params![cat_id, norm],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| crate::tr_fmt!("去重检查失败: {}", "去重檢查失敗: {}", "Deduplication check failed: {}", e))?;
            if dup_in_cat.is_some() {
                report.skipped_items += 1;
                continue;
            }

            tx.execute(
                "INSERT INTO bookmark_items
                 (id, category_id, url, normalized_url, title, description, note, favicon, pinned, sort_order, visit_count, last_visited_at, source, source_key, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, '', '', 0, ?7, 0, 0, ?8, ?9, ?10, ?10)",
                params![
                    Uuid::new_v4().to_string(),
                    cat_id,
                    ext_item.url,
                    norm,
                    ext_item.title,
                    ext_item.description,
                    next_item_order,
                    source,
                    ext_item.source_key,
                    ts
                ],
            )
            .map_err(|e| crate::tr_fmt!("写入同步书签失败: {}", "寫入同步書籤失敗: {}", "Failed to write synced bookmark: {}", e))?;
            next_item_order += 1;
            report.added_items += 1;
        }
    }

    tx.commit().map_err(|e| crate::tr_fmt!("提交同步结果失败: {}", "提交同步結果失敗: {}", "Failed to commit sync result: {}", e))?;
    Ok(report)
}

pub fn sync_chrome_profile(
    profile_dir: &str,
    space_id: Option<&str>,
) -> Result<BookmarkImportReport, String> {
    let base = chrome_base_dir()
        .ok_or_else(|| crate::tr!("未检测到本机 Google Chrome 配置目录", "未偵測到本機 Google Chrome 設定檔目錄", "Local Google Chrome profile directory not found").to_string())?;
    if profile_dir.contains('/') || profile_dir.contains("..") {
        return Err(crate::tr!("无效的 Chrome Profile 名称", "無效的 Chrome Profile 名稱", "Invalid Chrome profile name").to_string());
    }
    let bm_path = base.join(profile_dir).join("Bookmarks");
    let raw = fs::read_to_string(&bm_path)
        .map_err(|e| crate::tr_fmt!("读取 Chrome 书签文件失败: {}", "讀取 Chrome 書籤檔案失敗: {}", "Failed to read Chrome bookmarks file: {}", e))?;
    sync_chrome_json_at(&default_db_path()?, &raw, profile_dir, space_id.unwrap_or(""))
}

pub fn sync_chrome_json_at(
    db_path: &Path,
    raw_json: &str,
    profile_dir: &str,
    space_id: &str,
) -> Result<BookmarkImportReport, String> {
    let parsed = parse_chrome_bookmarks_json(raw_json, profile_dir)?;
    let mut conn = open_db(db_path)?;
    upsert_external_categories(&mut conn, parsed, "chrome", space_id)
}

// ==================== Netscape HTML Import / Export ====================

fn decode_html_entities(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
}

fn escape_html(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

pub fn import_html(html: &str, space_id: Option<&str>) -> Result<BookmarkImportReport, String> {
    import_html_at(&default_db_path()?, html, space_id.unwrap_or(""))
}

pub fn import_html_at(
    db_path: &Path,
    html: &str,
    space_id: &str,
) -> Result<BookmarkImportReport, String> {
    let token_re = Regex::new(
        r#"(?is)<H3[^>]*>(.*?)</H3>|<A\s+[^>]*HREF\s*=\s*["']([^"']+)["'][^>]*>(.*?)</A>|</DL>"#,
    )
    .map_err(|e| crate::tr_fmt!("HTML 解析器初始化失败: {}", "HTML 解析器初始化失敗: {}", "Failed to initialize HTML parser: {}", e))?;
    let tag_strip_re = Regex::new(r"(?is)<[^>]+>").unwrap();

    let mut folder_stack: Vec<String> = Vec::new();
    let mut grouped: HashMap<String, Vec<ParsedExternalItem>> = HashMap::new();
    let mut folder_order: Vec<String> = Vec::new();

    for cap in token_re.captures_iter(html) {
        let matched = cap.get(0).map(|m| m.as_str()).unwrap_or("");
        if matched.eq_ignore_ascii_case("</DL>") {
            folder_stack.pop();
            continue;
        }
        if let Some(h3) = cap.get(1) {
            let name = decode_html_entities(tag_strip_re.replace_all(h3.as_str(), "").trim());
            let folder_name = if name.is_empty() {
                crate::tr!("导入分类", "匯入分類", "Imported").to_string()
            } else {
                name
            };
            folder_stack.push(folder_name);
            continue;
        }
        if let (Some(href_m), Some(title_m)) = (cap.get(2), cap.get(3)) {
            let raw_url = decode_html_entities(href_m.as_str().trim());
            let Ok(clean_url) = sanitize_url(&raw_url) else {
                continue;
            };
            let title_clean =
                decode_html_entities(tag_strip_re.replace_all(title_m.as_str(), "").trim());
            let title = if title_clean.is_empty() {
                default_title_from_url(&clean_url)
            } else {
                title_clean
            };

            // Skip generic browser root wrapper titles like "Bookmarks bar" / "书签栏" if there is a child folder
            let cat_name = folder_stack
                .last()
                .cloned()
                .unwrap_or_else(|| crate::tr!("HTML 导入", "HTML 匯入", "HTML Import").to_string());
            let desc = if folder_stack.len() > 1 {
                folder_stack[..folder_stack.len() - 1].join(" / ")
            } else {
                String::new()
            };

            if !grouped.contains_key(&cat_name) {
                folder_order.push(cat_name.clone());
            }
            grouped
                .entry(cat_name)
                .or_default()
                .push(ParsedExternalItem {
                    title,
                    url: clean_url,
                    description: desc,
                    source_key: String::new(),
                });
        }
    }

    let parsed: Vec<ParsedExternalCategory> = folder_order
        .into_iter()
        .filter_map(|name| {
            let items = grouped.remove(&name)?;
            Some(ParsedExternalCategory {
                name,
                source_key: String::new(),
                items,
            })
        })
        .collect();

    if parsed.is_empty() {
        return Err(crate::tr!("未在 HTML 中识别到有效的 http/https 书签链接", "未在 HTML 中辨識到有效的 http/https 書籤連結", "No valid http/https bookmark links found in HTML").to_string());
    }

    let mut conn = open_db(db_path)?;
    upsert_external_categories(&mut conn, parsed, "import", space_id)
}

pub fn export_html() -> Result<String, String> {
    export_html_at(&default_db_path()?)
}

pub fn export_html_at(db_path: &Path) -> Result<String, String> {
    let board = get_board_at(db_path)?;
    let mut by_cat: HashMap<&str, Vec<&BookmarkItem>> = HashMap::new();
    for item in &board.items {
        by_cat.entry(item.category_id.as_str()).or_default().push(item);
    }

    let mut out = String::from(
        "<!DOCTYPE NETSCAPE-Bookmark-file-1>\n\
         <!-- Exported by Racoon -->\n\
         <META HTTP-EQUIV=\"Content-Type\" CONTENT=\"text/html; charset=UTF-8\">\n\
         <TITLE>Racoon Bookmarks</TITLE>\n\
         <H1>Racoon Bookmarks</H1>\n\
         <DL><p>\n",
    );

    for cat in &board.categories {
        let Some(items) = by_cat.get(cat.id.as_str()) else {
            continue;
        };
        if items.is_empty() {
            continue;
        }
        out.push_str(&format!(
            "    <DT><H3 ADD_DATE=\"{}\">{}</H3>\n    <DL><p>\n",
            cat.created_at / 1000,
            escape_html(&cat.name)
        ));
        for item in items {
            out.push_str(&format!(
                "        <DT><A HREF=\"{}\" ADD_DATE=\"{}\">{}</A>\n",
                escape_html(&item.url),
                item.created_at / 1000,
                escape_html(&item.title)
            ));
        }
        out.push_str("    </DL><p>\n");
    }

    out.push_str("</DL><p>\n");
    Ok(out)
}

// ==================== Favicon Background Queue ====================

#[derive(Debug, Clone)]
pub struct PendingFaviconOrigin {
    pub origin: String,
    pub host: String,
    pub is_private: bool,
    pub sample_url: String,
    pub item_ids: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct PropagatedFavicon {
    pub item_ids: Vec<String>,
    pub favicon: String,
}

const FAVICON_MISS_TTL_MS: i64 = 7 * 24 * 60 * 60 * 1000;

pub fn is_private_or_local_host(host: &str) -> bool {
    let low = host.trim().to_lowercase();
    if low == "localhost"
        || low.ends_with(".local")
        || low.ends_with(".localhost")
        || low.ends_with(".internal")
        || low.ends_with(".lan")
    {
        return true;
    }
    if let Ok(ip) = low.trim_matches(['[', ']']).parse::<std::net::IpAddr>() {
        return match ip {
            std::net::IpAddr::V4(v4) => {
                let o = v4.octets();
                v4.is_loopback()
                    || v4.is_private()
                    || v4.is_link_local()
                    || v4.is_unspecified()
                    || (o[0] == 100 && (o[1] & 0b1100_0000) == 64) // CGNAT 100.64.0.0/10
            }
            std::net::IpAddr::V6(v6) => v6.is_loopback() || v6.is_unspecified(),
        };
    }
    false
}

pub fn extract_origin(url_str: &str) -> Option<(String, String, bool)> {
    let parsed = Url::parse(url_str.trim()).ok()?;
    let scheme = parsed.scheme();
    if scheme != "http" && scheme != "https" {
        return None;
    }
    let host = parsed.host_str()?.to_lowercase();
    let port_suffix = match parsed.port() {
        Some(p) => format!(":{}", p),
        None => String::new(),
    };
    let origin = format!("{}://{}{}", scheme, host, port_suffix);
    let is_private = is_private_or_local_host(&host);
    Some((origin, host, is_private))
}

pub fn prepare_favicon_queue(
    force_retry: bool,
) -> Result<(Vec<PropagatedFavicon>, Vec<PendingFaviconOrigin>), String> {
    prepare_favicon_queue_at(&default_db_path()?, force_retry)
}

pub fn prepare_favicon_queue_at(
    db_path: &Path,
    force_retry: bool,
) -> Result<(Vec<PropagatedFavicon>, Vec<PendingFaviconOrigin>), String> {
    let mut conn = open_db(db_path)?;
    let now = now_ms();

    // 1. Load existing origin cache + seed from any already-cached item favicons
    let mut cache_map: HashMap<String, (String, String, i64)> = HashMap::new();
    {
        let mut stmt = conn
            .prepare("SELECT origin, favicon, status, updated_at FROM bookmark_favicon_cache")
            .map_err(|e| crate::tr_fmt!("读取图标缓存表失败: {}", "讀取圖示快取表失敗: {}", "Failed to read favicon cache: {}", e))?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, i64>(3)?,
                ))
            })
            .map_err(|e| crate::tr_fmt!("遍历图标缓存表失败: {}", "遍歷圖示快取表失敗: {}", "Failed to iterate favicon cache: {}", e))?;
        for row in rows.flatten() {
            cache_map.insert(row.0, (row.1, row.2, row.3));
        }
    }

    // Also harvest non-empty item favicons so sibling items on same origin reuse them immediately
    {
        let mut stmt = conn
            .prepare("SELECT url, favicon FROM bookmark_items WHERE favicon != ''")
            .map_err(|e| crate::tr_fmt!("读取已有书签图标失败: {}", "讀取已有書籤圖示失敗: {}", "Failed to read existing bookmark favicons: {}", e))?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| crate::tr_fmt!("遍历已有书签图标失败: {}", "遍歷已有書籤圖示失敗: {}", "Failed to iterate existing bookmark favicons: {}", e))?;
        for (url, fav) in rows.flatten() {
            if let Some((origin, _, _)) = extract_origin(&url) {
                cache_map
                    .entry(origin)
                    .or_insert_with(|| (fav, "ok".to_string(), now));
            }
        }
    }

    // 2. Group all items missing a favicon by origin
    let mut grouped: HashMap<String, (String, bool, String, Vec<String>)> = HashMap::new();
    {
        let mut stmt = conn
            .prepare("SELECT id, url FROM bookmark_items WHERE favicon = '' ORDER BY created_at DESC")
            .map_err(|e| crate::tr_fmt!("查询缺失图标书签失败: {}", "查詢缺失圖示書籤失敗: {}", "Failed to query bookmarks missing favicons: {}", e))?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| crate::tr_fmt!("遍历缺失图标书签失败: {}", "遍歷缺失圖示書籤失敗: {}", "Failed to iterate bookmarks missing favicons: {}", e))?;
        for (id, url) in rows.flatten() {
            let Some((origin, host, is_private)) = extract_origin(&url) else {
                continue;
            };
            grouped
                .entry(origin)
                .or_insert_with(|| (host, is_private, url.clone(), Vec::new()))
                .3
                .push(id);
        }
    }

    let mut propagated: Vec<PropagatedFavicon> = Vec::new();
    let mut pending: Vec<PendingFaviconOrigin> = Vec::new();

    let tx = conn
        .transaction()
        .map_err(|e| crate::tr_fmt!("开启图标缓存同步事务失败: {}", "開啟圖示快取同步交易失敗: {}", "Failed to begin favicon sync transaction: {}", e))?;

    for (origin, (host, is_private, sample_url, item_ids)) in grouped {
        if let Some((cached_fav, status, updated_at)) = cache_map.get(&origin) {
            if status == "ok" && !cached_fav.is_empty() {
                for id in &item_ids {
                    let _ = tx.execute(
                        "UPDATE bookmark_items SET favicon = ?1 WHERE id = ?2 AND favicon = ''",
                        params![cached_fav, id],
                    );
                }
                propagated.push(PropagatedFavicon {
                    item_ids,
                    favicon: cached_fav.clone(),
                });
                continue;
            }
            if !force_retry && status == "miss" && now - *updated_at < FAVICON_MISS_TTL_MS {
                continue;
            }
        }

        pending.push(PendingFaviconOrigin {
            origin,
            host,
            is_private,
            sample_url,
            item_ids,
        });
    }

    tx.commit()
        .map_err(|e| crate::tr_fmt!("提交图标缓存同步失败: {}", "提交圖示快取同步失敗: {}", "Failed to commit favicon sync: {}", e))?;

    // Prioritize public domains and high-frequency origins so most cards light up immediately
    pending.sort_by(|a, b| {
        a.is_private
            .cmp(&b.is_private)
            .then_with(|| b.item_ids.len().cmp(&a.item_ids.len()))
            .then_with(|| a.origin.cmp(&b.origin))
    });

    Ok((propagated, pending))
}

pub fn save_origin_favicon(
    origin: &str,
    item_ids: &[String],
    favicon: Option<&str>,
) -> Result<Vec<String>, String> {
    save_origin_favicon_at(&default_db_path()?, origin, item_ids, favicon)
}

pub fn save_origin_favicon_at(
    db_path: &Path,
    origin: &str,
    item_ids: &[String],
    favicon: Option<&str>,
) -> Result<Vec<String>, String> {
    let mut conn = open_db(db_path)?;
    let tx = conn
        .transaction()
        .map_err(|e| crate::tr_fmt!("开启保存图标事务失败: {}", "開啟儲存圖示交易失敗: {}", "Failed to begin save favicon transaction: {}", e))?;
    let ts = now_ms();

    let clean_fav = favicon.map(|s| s.trim()).filter(|s| !s.is_empty());
    let status = if clean_fav.is_some() { "ok" } else { "miss" };

    tx.execute(
        "INSERT OR REPLACE INTO bookmark_favicon_cache (origin, favicon, status, updated_at)
         VALUES (?1, ?2, ?3, ?4)",
        params![origin, clean_fav.unwrap_or(""), status, ts],
    )
    .map_err(|e| crate::tr_fmt!("写入图标缓存失败: {}", "寫入圖示快取失敗: {}", "Failed to write favicon cache: {}", e))?;

    let mut updated_ids = Vec::new();
    if let Some(fav) = clean_fav {
        for id in item_ids {
            let changed = tx
                .execute(
                    "UPDATE bookmark_items SET favicon = ?1 WHERE id = ?2 AND favicon = ''",
                    params![fav, id],
                )
                .unwrap_or(0);
            if changed > 0 {
                updated_ids.push(id.clone());
            }
        }
    }

    tx.commit()
        .map_err(|e| crate::tr_fmt!("提交保存图标失败: {}", "提交儲存圖示失敗: {}", "Failed to commit favicon save: {}", e))?;
    Ok(updated_ids)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_db() -> PathBuf {
        std::env::temp_dir().join(format!("racoon_bm_test_{}.sqlite3", Uuid::new_v4()))
    }

    #[test]
    fn seed_crud_and_drag_move() {
        let db = temp_db();
        let board = get_board_at(&db).unwrap();
        assert_eq!(board.categories.len(), 4);
        assert!(board.categories[0].is_inbox);

        let cat_a = create_category_at(&db, "AI 工具", "cyan", "spark", None).unwrap();
        let cat_b = create_category_at(&db, "设计资源", "rose", "palette", None).unwrap();

        let item1 = create_item_at(&db, &cat_a.id, "github.com/tauri-apps/tauri", None, None, Some("桌面框架"), None).unwrap();
        assert_eq!(item1.url, "https://github.com/tauri-apps/tauri");
        assert_eq!(item1.note, "桌面框架");

        let item2 = create_item_at(&db, &cat_a.id, "https://angular.dev/?utm_source=test&q=1", Some("Angular"), None, None, None).unwrap();
        assert_eq!(item2.normalized_url, "https://angular.dev/?q=1");

        // Move item1 from cat_a to cat_b
        move_item_at(&db, &item1.id, &cat_b.id, 0).unwrap();
        let board2 = get_board_at(&db).unwrap();
        let moved = board2.items.iter().find(|i| i.id == item1.id).unwrap();
        assert_eq!(moved.category_id, cat_b.id);

        // Reorder categories
        reorder_categories_at(&db, &[cat_b.id.clone(), cat_a.id.clone()]).unwrap();
        let visited = record_visit_at(&db, &item1.id).unwrap();
        assert_eq!(visited.visit_count, 1);

        let _ = fs::remove_file(&db);
    }

    #[test]
    fn chrome_sync_is_idempotent_and_preserves_notes() {
        let db = temp_db();
        let chrome_json = r#"{
            "roots": {
                "bookmark_bar": {
                    "type": "folder",
                    "children": [
                        {"type": "url", "guid": "u1", "name": "Google", "url": "https://google.com"},
                        {
                            "type": "folder",
                            "guid": "f1",
                            "name": "开发文档",
                            "children": [
                                {"type": "url", "guid": "u2", "name": "Rust Book", "url": "https://doc.rust-lang.org/book/"},
                                {
                                    "type": "folder",
                                    "guid": "f2",
                                    "name": "子目录",
                                    "children": [
                                        {"type": "url", "guid": "u3", "name": "MDN", "url": "https://developer.mozilla.org"}
                                    ]
                                }
                            ]
                        }
                    ]
                }
            }
        }"#;

        let r1 = sync_chrome_json_at(&db, chrome_json, "Default", "").unwrap();
        assert_eq!(r1.added_categories, 2);
        assert_eq!(r1.added_items, 3);

        // Add user note on Rust Book
        let board = get_board_at(&db).unwrap();
        let rust_item = board.items.iter().find(|i| i.title == "Rust Book").unwrap();
        update_item_at(&db, &rust_item.id, None, None, None, None, Some("必读经典"), None, None).unwrap();

        // Sync again with updated title
        let chrome_json_v2 = chrome_json.replace("Rust Book", "The Rust Programming Language");
        let r2 = sync_chrome_json_at(&db, &chrome_json_v2, "Default", "").unwrap();
        assert_eq!(r2.added_categories, 0);
        assert_eq!(r2.added_items, 0);
        assert_eq!(r2.updated_items, 1);

        let board2 = get_board_at(&db).unwrap();
        let rust_item2 = board2.items.iter().find(|i| i.id == rust_item.id).unwrap();
        assert_eq!(rust_item2.title, "The Rust Programming Language");
        assert_eq!(rust_item2.note, "必读经典");

        let _ = fs::remove_file(&db);
    }

    #[test]
    fn html_import_and_export_round_trip() {
        let db = temp_db();
        let html = r#"<!DOCTYPE NETSCAPE-Bookmark-file-1>
            <DL><p>
                <DT><H3>AI 参考</H3>
                <DL><p>
                    <DT><A HREF="https://openai.com">OpenAI &amp; Docs</A>
                    <DT><A HREF="https://anthropic.com">Anthropic</A>
                </DL><p>
            </DL><p>"#;
        let rep = import_html_at(&db, html, "").unwrap();
        assert_eq!(rep.added_categories, 1);
        assert_eq!(rep.added_items, 2);

        let exported = export_html_at(&db).unwrap();
        assert!(exported.contains("AI 参考"));
        assert!(exported.contains("OpenAI &amp; Docs"));
        assert!(exported.contains("https://anthropic.com"));

        let _ = fs::remove_file(&db);
    }

    #[test]
    fn favicon_queue_deduplicates_propagates_and_respects_miss_ttl() {
        let db = temp_db();
        let board = get_board_at(&db).unwrap();
        let cat_id = &board.categories[0].id;

        let g1 = create_item_at(&db, cat_id, "https://github.com/a", None, None, None, None).unwrap();
        let g2 = create_item_at(&db, cat_id, "https://github.com/b", None, None, None, None).unwrap();
        let lan = create_item_at(&db, cat_id, "http://192.168.1.10:8080/login", None, None, None, None).unwrap();

        let (prop1, pend1) = prepare_favicon_queue_at(&db, false).unwrap();
        assert!(prop1.is_empty());
        assert_eq!(pend1.len(), 2);
        // Public domain prioritized ahead of private LAN IP
        assert_eq!(pend1[0].origin, "https://github.com");
        assert_eq!(pend1[0].item_ids.len(), 2);
        assert!(!pend1[0].is_private);
        assert_eq!(pend1[1].origin, "http://192.168.1.10:8080");
        assert!(pend1[1].is_private);

        // Save github icon & mark LAN IP as miss
        let updated = save_origin_favicon_at(
            &db,
            "https://github.com",
            &[g1.id.clone(), g2.id.clone()],
            Some("data:image/png;base64,AAAA"),
        )
        .unwrap();
        assert_eq!(updated.len(), 2);
        save_origin_favicon_at(&db, "http://192.168.1.10:8080", &[lan.id.clone()], None).unwrap();

        // Add another github item — should propagate immediately without re-fetching, and LAN miss should be skipped
        let g3 = create_item_at(&db, cat_id, "https://github.com/c", None, None, None, None).unwrap();
        let (prop2, pend2) = prepare_favicon_queue_at(&db, false).unwrap();
        assert_eq!(prop2.len(), 1);
        assert_eq!(prop2[0].item_ids, vec![g3.id]);
        assert!(pend2.is_empty());

        // Force retry should re-queue the LAN miss
        let (_, pend_forced) = prepare_favicon_queue_at(&db, true).unwrap();
        assert_eq!(pend_forced.len(), 1);
        assert_eq!(pend_forced[0].origin, "http://192.168.1.10:8080");

        let _ = fs::remove_file(&db);
    }

    #[test]
    fn synced_bookmark_never_overwrites_newer_local_and_merges_fields() {
        let db = temp_db();
        let board = get_board_at(&db).unwrap();
        let cat_id = board.categories[0].id.clone();

        let local_item = BookmarkItem {
            id: "bm-sync-1".into(),
            category_id: cat_id.clone(),
            url: "https://example.com/new".into(),
            normalized_url: "https://example.com/new".into(),
            title: "本地最新标题".into(),
            description: "desc".into(),
            note: "本地最新备注".into(),
            favicon: "data:image/png;base64,LOCAL".into(),
            pinned: true,
            sort_order: 1,
            visit_count: 5,
            last_visited_at: 2000,
            source: "manual".into(),
            source_key: String::new(),
            created_at: 1000,
            updated_at: 5000,
        };
        assert!(upsert_synced_item_at(&db, &local_item).unwrap());

        // Older remote record (updated_at = 3000 < 5000) with higher visit_count=9 must NOT overwrite title/note,
        // but SHOULD merge visit_count=9!
        let older_remote = BookmarkItem {
            title: "云端旧标题".into(),
            note: "云端旧备注".into(),
            favicon: String::new(),
            visit_count: 9,
            last_visited_at: 4000,
            updated_at: 3000,
            ..local_item.clone()
        };
        assert!(!upsert_synced_item_at(&db, &older_remote).unwrap());
        let after_old = get_board_at(&db).unwrap();
        let cur = after_old.items.iter().find(|i| i.id == "bm-sync-1").unwrap();
        assert_eq!(cur.title, "本地最新标题");
        assert_eq!(cur.note, "本地最新备注");
        assert_eq!(cur.favicon, "data:image/png;base64,LOCAL");
        assert_eq!(cur.visit_count, 9);
        assert_eq!(cur.last_visited_at, 4000);

        // Newer remote record (updated_at = 6000) with empty favicon must update title while preserving local favicon!
        let newer_remote = BookmarkItem {
            title: "云端更新标题".into(),
            favicon: String::new(),
            visit_count: 3,
            last_visited_at: 1000,
            updated_at: 6000,
            ..local_item.clone()
        };
        assert!(upsert_synced_item_at(&db, &newer_remote).unwrap());
        let after_new = get_board_at(&db).unwrap();
        let cur2 = after_new.items.iter().find(|i| i.id == "bm-sync-1").unwrap();
        assert_eq!(cur2.title, "云端更新标题");
        assert_eq!(cur2.favicon, "data:image/png;base64,LOCAL");
        assert_eq!(cur2.visit_count, 9);

        // Modify wins over older delete (deleted_at = 5500 < 6000)
        assert!(!delete_synced_by_id_if_older_at(&db, "bookmark_item", "bm-sync-1", 5500).unwrap());
        assert!(delete_synced_by_id_if_older_at(&db, "bookmark_item", "bm-sync-1", 7000).unwrap());

        let _ = fs::remove_file(&db);
    }
}
