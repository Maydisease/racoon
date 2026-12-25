use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::services::app_db;

const MAX_LOCAL_ITEMS: usize = 800;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalNewsItem {
    pub id: String,
    pub seq: i64,
    pub agent_id: String,
    pub agent_name: String,
    pub title: String,
    pub desc: String,
    pub content_md: String,
    pub url: String,
    pub source: String,
    pub tags: Vec<String>,
    pub cover_url: String,
    pub cover_media_id: String,
    pub cover_ai: bool,
    pub cover_local_key: String,
    pub cover_status: String,
    pub published_at: i64,
    pub created_at: i64,
    pub is_read: bool,
    pub is_saved_note: bool,
    pub is_dismissed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PulledNewsItem {
    pub seq: i64,
    pub id: String,
    #[serde(default)]
    pub agent_id: String,
    #[serde(default)]
    pub agent_name: String,
    pub title: String,
    pub desc: String,
    pub content_md: String,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub cover_url: String,
    #[serde(default)]
    pub cover_media_id: String,
    #[serde(default)]
    pub cover_ai: bool,
    #[serde(default)]
    pub published_at: i64,
    #[serde(default)]
    pub created_at: i64,
}

#[derive(Debug, Clone)]
pub struct CoverDownloadJob {
    pub item_id: String,
    pub cover_url: String,
    pub cover_media_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewsListResponse {
    pub items: Vec<LocalNewsItem>,
    pub total_count: usize,
    pub unread_count: usize,
    pub all_tags: Vec<String>,
}

pub fn news_db_path() -> Result<PathBuf, String> {
    Ok(app_db::app_dir()?.join("news.sqlite3"))
}

pub fn news_covers_dir() -> Result<PathBuf, String> {
    let dir = app_db::app_dir()?.join("news_covers");
    fs::create_dir_all(&dir).map_err(|e| {
        crate::tr_fmt!(
            "创建 news_covers 目录失败: {}",
            "建立 news_covers 目錄失敗: {}",
            "Failed to create news_covers directory: {}",
            e
        )
    })?;
    Ok(dir)
}

pub fn open_news_db_at(path: &Path) -> Result<Connection, String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| {
            crate::tr_fmt!(
                "创建新闻库目录失败: {}",
                "建立新聞資料庫目錄失敗: {}",
                "Failed to create news database directory: {}",
                e
            )
        })?;
    }
    let conn = Connection::open(path).map_err(|e| {
        crate::tr_fmt!(
            "打开 news.sqlite3 失败: {}",
            "開啟 news.sqlite3 失敗: {}",
            "Failed to open news.sqlite3: {}",
            e
        )
    })?;
    let _ = conn.busy_timeout(std::time::Duration::from_secs(5));
    let _ = conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;");
    init_schema(&conn)?;
    Ok(conn)
}

pub fn open_news_db() -> Result<Connection, String> {
    let path = news_db_path()?;
    open_news_db_at(&path)
}

fn init_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS local_news_meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS local_news_items (
            id TEXT PRIMARY KEY,
            seq INTEGER NOT NULL,
            agent_id TEXT NOT NULL DEFAULT '',
            agent_name TEXT NOT NULL DEFAULT '',
            title TEXT NOT NULL,
            desc TEXT NOT NULL,
            content_md TEXT NOT NULL,
            url TEXT NOT NULL DEFAULT '',
            source TEXT NOT NULL DEFAULT '',
            tags_json TEXT NOT NULL DEFAULT '[]',
            cover_url TEXT NOT NULL DEFAULT '',
            cover_media_id TEXT NOT NULL DEFAULT '',
            cover_ai INTEGER NOT NULL DEFAULT 0,
            cover_local_key TEXT NOT NULL DEFAULT '',
            cover_status TEXT NOT NULL DEFAULT 'none',
            published_at INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL DEFAULT 0,
            is_read INTEGER NOT NULL DEFAULT 0,
            is_saved_note INTEGER NOT NULL DEFAULT 0,
            is_dismissed INTEGER NOT NULL DEFAULT 0
        );

        CREATE INDEX IF NOT EXISTS idx_local_news_order
            ON local_news_items (is_dismissed, published_at DESC, seq DESC);
        CREATE INDEX IF NOT EXISTS idx_local_news_cover_status
            ON local_news_items (cover_status);
        "#,
    )
    .map_err(|e| {
        crate::tr_fmt!(
            "初始化 news.sqlite3 表结构失败: {}",
            "初始化 news.sqlite3 資料表結構失敗: {}",
            "Failed to initialize news.sqlite3 schema: {}",
            e
        )
    })
}

pub fn get_meta_conn(conn: &Connection, key: &str) -> Result<Option<String>, String> {
    conn.query_row(
        "SELECT value FROM local_news_meta WHERE key = ?1 LIMIT 1",
        params![key],
        |row| row.get::<_, String>(0),
    )
    .optional()
    .map_err(|e| {
        crate::tr_fmt!(
            "读取 news meta 失败: {}",
            "讀取 news meta 失敗: {}",
            "Failed to read news metadata: {}",
            e
        )
    })
}

pub fn set_meta_conn(conn: &Connection, key: &str, value: &str) -> Result<(), String> {
    conn.execute(
        "INSERT INTO local_news_meta (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|e| {
        crate::tr_fmt!(
            "写入 news meta 失败: {}",
            "寫入 news meta 失敗: {}",
            "Failed to write news metadata: {}",
            e
        )
    })?;
    Ok(())
}

pub fn get_meta(key: &str) -> Result<Option<String>, String> {
    let conn = open_news_db()?;
    get_meta_conn(&conn, key)
}

pub fn set_meta(key: &str, value: &str) -> Result<(), String> {
    let conn = open_news_db()?;
    set_meta_conn(&conn, key, value)
}

pub fn insert_pulled_items_conn(
    conn: &mut Connection,
    items: &[PulledNewsItem],
) -> Result<(usize, Vec<CoverDownloadJob>), String> {
    if items.is_empty() {
        return Ok((0, Vec::new()));
    }
    let tx = conn.transaction().map_err(|e| {
        crate::tr_fmt!(
            "开启 news 事务失败: {}",
            "開啟 news 交易失敗: {}",
            "Failed to begin news transaction: {}",
            e
        )
    })?;
    let mut inserted = 0usize;
    let mut jobs = Vec::new();

    {
        let mut stmt = tx
            .prepare(
                r#"INSERT OR IGNORE INTO local_news_items
                (id, seq, agent_id, agent_name, title, desc, content_md, url, source, tags_json,
                 cover_url, cover_media_id, cover_ai, cover_local_key, cover_status,
                 published_at, created_at, is_read, is_saved_note, is_dismissed)
                VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, '', ?14, ?15, ?16, 0, 0, 0)"#,
            )
            .map_err(|e| {
                crate::tr_fmt!(
                    "准备插入新闻失败: {}",
                    "準備插入新聞失敗: {}",
                    "Failed to prepare news insert statement: {}",
                    e
                )
            })?;

        for item in items {
            let has_cover = !item.cover_media_id.trim().is_empty() || !item.cover_url.trim().is_empty();
            let cover_status = if has_cover { "pending" } else { "none" };
            let tags_json = serde_json::to_string(&item.tags).unwrap_or_else(|_| "[]".to_string());
            let changed = stmt
                .execute(params![
                    item.id,
                    item.seq,
                    item.agent_id,
                    item.agent_name,
                    item.title,
                    item.desc,
                    item.content_md,
                    item.url,
                    item.source,
                    tags_json,
                    item.cover_url,
                    item.cover_media_id,
                    if item.cover_ai { 1 } else { 0 },
                    cover_status,
                    if item.published_at > 0 { item.published_at } else { item.created_at },
                    item.created_at,
                ])
                .map_err(|e| {
                    crate::tr_fmt!(
                        "插入本地新闻失败: {}",
                        "插入本機新聞失敗: {}",
                        "Failed to insert local news item: {}",
                        e
                    )
                })?;
            if changed > 0 {
                inserted += 1;
                if has_cover {
                    jobs.push(CoverDownloadJob {
                        item_id: item.id.clone(),
                        cover_url: item.cover_url.clone(),
                        cover_media_id: item.cover_media_id.clone(),
                    });
                }
            }
        }
    }

    tx.commit().map_err(|e| {
        crate::tr_fmt!(
            "提交新闻事务失败: {}",
            "提交新聞交易失敗: {}",
            "Failed to commit news transaction: {}",
            e
        )
    })?;
    Ok((inserted, jobs))
}

fn row_to_item(row: &rusqlite::Row) -> rusqlite::Result<LocalNewsItem> {
    let tags_json: String = row.get(9)?;
    let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
    Ok(LocalNewsItem {
        id: row.get(0)?,
        seq: row.get(1)?,
        agent_id: row.get(2)?,
        agent_name: row.get(3)?,
        title: row.get(4)?,
        desc: row.get(5)?,
        content_md: row.get(6)?,
        url: row.get(7)?,
        source: row.get(8)?,
        tags,
        cover_url: row.get(10)?,
        cover_media_id: row.get(11)?,
        cover_ai: row.get::<_, i64>(12)? != 0,
        cover_local_key: row.get(13)?,
        cover_status: row.get(14)?,
        published_at: row.get(15)?,
        created_at: row.get(16)?,
        is_read: row.get::<_, i64>(17)? != 0,
        is_saved_note: row.get::<_, i64>(18)? != 0,
        is_dismissed: row.get::<_, i64>(19)? != 0,
    })
}

pub fn list_local_items_conn(
    conn: &Connection,
    tag_filter: Option<&str>,
    unread_only: bool,
    limit: usize,
    offset: usize,
) -> Result<NewsListResponse, String> {
    let mut stmt = conn
        .prepare(
            r#"SELECT id, seq, agent_id, agent_name, title, desc, content_md, url, source, tags_json,
                      cover_url, cover_media_id, cover_ai, cover_local_key, cover_status,
                      published_at, created_at, is_read, is_saved_note, is_dismissed
               FROM local_news_items
               WHERE is_dismissed = 0
               ORDER BY
                 CASE
                   WHEN published_at > 0 AND (created_at <= 0 OR published_at <= created_at + 600000)
                     THEN published_at
                   WHEN created_at > 0
                     THEN created_at
                   ELSE published_at
                 END DESC,
                 seq DESC"#,
        )
        .map_err(|e| {
            crate::tr_fmt!(
                "查询本地新闻失败: {}",
                "查詢本機新聞失敗: {}",
                "Failed to query local news: {}",
                e
            )
        })?;

    let rows = stmt.query_map([], row_to_item).map_err(|e| {
        crate::tr_fmt!(
            "读取本地新闻失败: {}",
            "讀取本機新聞失敗: {}",
            "Failed to read local news: {}",
            e
        )
    })?;

    let mut all_active = Vec::new();
    let mut tag_set = BTreeSet::new();
    let mut unread_count = 0usize;

    for r in rows {
        let item = r.map_err(|e| {
            crate::tr_fmt!(
                "解析新闻行失败: {}",
                "解析新聞列失敗: {}",
                "Failed to parse news row: {}",
                e
            )
        })?;
        if !item.is_read {
            unread_count += 1;
        }
        for t in &item.tags {
            let trimmed = t.trim();
            if !trimmed.is_empty() {
                tag_set.insert(trimmed.to_string());
            }
        }
        all_active.push(item);
    }

    let tag_lower = tag_filter
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_lowercase());

    let filtered: Vec<LocalNewsItem> = all_active
        .into_iter()
        .filter(|item| {
            if unread_only && item.is_read {
                return false;
            }
            if let Some(ref tl) = tag_lower {
                return item.tags.iter().any(|t| t.to_lowercase() == *tl);
            }
            true
        })
        .collect();

    let total_count = filtered.len();
    let capped_limit = limit.clamp(1, 200);
    let page = filtered
        .into_iter()
        .skip(offset)
        .take(capped_limit)
        .collect();

    Ok(NewsListResponse {
        items: page,
        total_count,
        unread_count,
        all_tags: tag_set.into_iter().collect(),
    })
}

pub fn list_local_items(
    tag_filter: Option<&str>,
    unread_only: bool,
    limit: usize,
    offset: usize,
) -> Result<NewsListResponse, String> {
    let conn = open_news_db()?;
    list_local_items_conn(&conn, tag_filter, unread_only, limit, offset)
}

pub fn get_local_item(id: &str) -> Result<Option<LocalNewsItem>, String> {
    let conn = open_news_db()?;
    conn.query_row(
        r#"SELECT id, seq, agent_id, agent_name, title, desc, content_md, url, source, tags_json,
                  cover_url, cover_media_id, cover_ai, cover_local_key, cover_status,
                  published_at, created_at, is_read, is_saved_note, is_dismissed
           FROM local_news_items
           WHERE id = ?1 LIMIT 1"#,
        params![id],
        row_to_item,
    )
    .optional()
    .map_err(|e| {
        crate::tr_fmt!(
            "读取单条新闻失败: {}",
            "讀取單筆新聞失敗: {}",
            "Failed to read news item: {}",
            e
        )
    })
}

pub fn mark_item_read(id: &str, is_read: bool) -> Result<(), String> {
    let conn = open_news_db()?;
    conn.execute(
        "UPDATE local_news_items SET is_read = ?1 WHERE id = ?2",
        params![if is_read { 1 } else { 0 }, id],
    )
    .map_err(|e| {
        crate::tr_fmt!(
            "更新已读状态失败: {}",
            "更新已讀狀態失敗: {}",
            "Failed to update read status: {}",
            e
        )
    })?;
    Ok(())
}

pub fn mark_all_read() -> Result<(), String> {
    let conn = open_news_db()?;
    conn.execute(
        "UPDATE local_news_items SET is_read = 1 WHERE is_dismissed = 0 AND is_read = 0",
        [],
    )
    .map_err(|e| {
        crate::tr_fmt!(
            "全部标为已读失败: {}",
            "全部標為已讀失敗: {}",
            "Failed to mark all as read: {}",
            e
        )
    })?;
    Ok(())
}

pub fn mark_item_saved_note(id: &str) -> Result<(), String> {
    let conn = open_news_db()?;
    conn.execute(
        "UPDATE local_news_items SET is_saved_note = 1, is_read = 1 WHERE id = ?1",
        params![id],
    )
    .map_err(|e| {
        crate::tr_fmt!(
            "标记已存笔记失败: {}",
            "標記已存筆記失敗: {}",
            "Failed to mark item as saved to notes: {}",
            e
        )
    })?;
    Ok(())
}

pub fn dismiss_item(id: &str) -> Result<(), String> {
    let conn = open_news_db()?;
    conn.execute(
        "UPDATE local_news_items SET is_dismissed = 1, is_read = 1 WHERE id = ?1",
        params![id],
    )
    .map_err(|e| {
        crate::tr_fmt!(
            "隐藏新闻卡片失败: {}",
            "隱藏新聞卡片失敗: {}",
            "Failed to dismiss news card: {}",
            e
        )
    })?;
    Ok(())
}

pub fn update_cover_state(id: &str, local_key: &str, status: &str) -> Result<(), String> {
    let conn = open_news_db()?;
    conn.execute(
        "UPDATE local_news_items SET cover_local_key = ?1, cover_status = ?2 WHERE id = ?3",
        params![local_key, status, id],
    )
    .map_err(|e| {
        crate::tr_fmt!(
            "更新封面缓存状态失败: {}",
            "更新封面快取狀態失敗: {}",
            "Failed to update cover cache status: {}",
            e
        )
    })?;
    Ok(())
}

pub fn list_pending_cover_jobs(limit: usize) -> Result<Vec<CoverDownloadJob>, String> {
    let conn = open_news_db()?;
    let mut stmt = conn
        .prepare(
            r#"SELECT id, cover_url, cover_media_id
               FROM local_news_items
               WHERE is_dismissed = 0 AND cover_status = 'pending'
               ORDER BY seq DESC, created_at DESC
               LIMIT ?1"#,
        )
        .map_err(|e| {
            crate::tr_fmt!(
                "查询待缓存封面失败: {}",
                "查詢待快取封面失敗: {}",
                "Failed to query pending cover jobs: {}",
                e
            )
        })?;
    let rows = stmt
        .query_map(params![limit as i64], |r| {
            Ok(CoverDownloadJob {
                item_id: r.get(0)?,
                cover_url: r.get(1)?,
                cover_media_id: r.get(2)?,
            })
        })
        .map_err(|e| {
            crate::tr_fmt!(
                "读取待缓存封面失败: {}",
                "讀取待快取封面失敗: {}",
                "Failed to read pending cover jobs: {}",
                e
            )
        })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| {
            crate::tr_fmt!(
                "解析封面任务失败: {}",
                "解析封面任務失敗: {}",
                "Failed to parse cover job: {}",
                e
            )
        })?);
    }
    Ok(out)
}

pub fn prune_old_items_and_orphan_covers() -> Result<usize, String> {
    let conn = open_news_db()?;
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM local_news_items", [], |r| r.get(0))
        .unwrap_or(0);
    let mut deleted = 0usize;
    if count as usize > MAX_LOCAL_ITEMS {
        deleted = conn
            .execute(
                r#"DELETE FROM local_news_items
                   WHERE id NOT IN (
                     SELECT id FROM local_news_items
                     ORDER BY seq DESC, created_at DESC
                     LIMIT ?1
                   )"#,
                params![MAX_LOCAL_ITEMS as i64],
            )
            .unwrap_or(0);
    }

    // Clean orphan cover files in news_covers/
    if let Ok(dir) = news_covers_dir() {
        let mut live_keys = BTreeSet::new();
        if let Ok(mut stmt) = conn.prepare(
            "SELECT DISTINCT cover_local_key FROM local_news_items WHERE cover_local_key != ''",
        ) {
            if let Ok(rows) = stmt.query_map([], |r| r.get::<_, String>(0)) {
                for k in rows.flatten() {
                    live_keys.insert(k);
                }
            }
        }
        if let Ok(entries) = fs::read_dir(&dir) {
            for ent in entries.flatten() {
                if let Some(name) = ent.file_name().to_str() {
                    if !live_keys.contains(name) {
                        let _ = fs::remove_file(ent.path());
                    }
                }
            }
        }
    }
    Ok(deleted)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn incremental_insert_dedupes_and_filters() {
        let dir = std::env::temp_dir().join(format!("racoon_news_test_{}", std::process::id()));
        let db_path = dir.join("news.sqlite3");
        let _ = fs::remove_file(&db_path);
        let mut conn = open_news_db_at(&db_path).expect("open db");

        let batch = vec![
            PulledNewsItem {
                seq: 1,
                id: "nw_1".into(),
                agent_id: "na_1".into(),
                agent_name: "Codex".into(),
                title: "Rust 1.90 发布".into(),
                desc: "带来更快的编译速度".into(),
                content_md: "## 详情".into(),
                url: "https://example.com/rust".into(),
                source: "Rust Blog".into(),
                tags: vec!["Rust".into(), "系统编程".into()],
                cover_url: "https://example.com/c1.jpg".into(),
                cover_media_id: "".into(),
                cover_ai: false,
                published_at: 2000,
                created_at: 2000,
            },
            PulledNewsItem {
                seq: 2,
                id: "nw_2".into(),
                agent_id: "na_1".into(),
                agent_name: "Codex".into(),
                title: "胶片相机回潮".into(),
                desc: "年轻人重拾胶片".into(),
                content_md: "正文".into(),
                url: "".into(),
                source: "PhotoDaily".into(),
                tags: vec!["胶片摄影".into()],
                cover_url: "".into(),
                cover_media_id: "".into(),
                cover_ai: false,
                published_at: 3000,
                created_at: 3000,
            },
        ];

        let (ins1, jobs1) = insert_pulled_items_conn(&mut conn, &batch).expect("insert 1");
        assert_eq!(ins1, 2);
        assert_eq!(jobs1.len(), 1);
        assert_eq!(jobs1[0].item_id, "nw_1");

        // Re-inserting same IDs must be ignored
        let (ins2, jobs2) = insert_pulled_items_conn(&mut conn, &batch).expect("insert 2");
        assert_eq!(ins2, 0);
        assert_eq!(jobs2.len(), 0);

        let all = list_local_items_conn(&conn, None, false, 50, 0).expect("list all");
        assert_eq!(all.total_count, 2);
        assert_eq!(all.unread_count, 2);
        assert_eq!(all.items[0].id, "nw_2"); // newer published_at first

        let rust_only = list_local_items_conn(&conn, Some("rust"), false, 50, 0).expect("filter");
        assert_eq!(rust_only.total_count, 1);
        assert_eq!(rust_only.items[0].id, "nw_1");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn list_orders_by_clamped_published_at_desc() {
        let dir = std::env::temp_dir().join(format!(
            "racoon_news_order_test_{}",
            std::process::id()
        ));
        let db_path = dir.join("news.sqlite3");
        let _ = fs::remove_file(&db_path);
        let mut conn = open_news_db_at(&db_path).expect("open db");

        let make = |seq: i64, id: &str, published_at: i64, created_at: i64| PulledNewsItem {
            seq,
            id: id.into(),
            agent_id: "na_1".into(),
            agent_name: "AI".into(),
            title: id.into(),
            desc: "desc".into(),
            content_md: "body".into(),
            url: "".into(),
            source: "Src".into(),
            tags: vec!["AI".into()],
            cover_url: "".into(),
            cover_media_id: "".into(),
            cover_ai: false,
            published_at,
            created_at,
        };

        let t_dec22 = 1_797_897_600_000_i64; // 2026-12-22 08:00
        let t_dec24 = 1_798_092_000_000_i64; // 2026-12-24 14:00
        let t_dec25 = 1_798_130_940_000_i64; // 2026-12-25 00:49
        let t_now = 1_798_196_400_000_i64; // 2026-12-25 19:00
        let t_future = t_now + 86_400_000 * 5; // bogus future timestamp

        // Deliberately push older articles with higher seq, plus one bogus future timestamp
        let batch = vec![
            make(10, "dec25", t_dec25, t_now),
            make(11, "dec24", t_dec24, t_now),
            make(12, "dec22_a", t_dec22, t_now),
            make(13, "dec22_b", t_dec22, t_now),
            make(14, "future_clamped", t_future, t_dec24 + 3_600_000),
        ];

        insert_pulled_items_conn(&mut conn, &batch).expect("insert");
        let list = list_local_items_conn(&conn, None, false, 50, 0).expect("list");
        let ids: Vec<&str> = list.items.iter().map(|i| i.id.as_str()).collect();
        // Order: dec25 -> future_clamped (clamped to dec24+1h) -> dec24 -> dec22_b (seq 13) -> dec22_a (seq 12)
        assert_eq!(ids, vec!["dec25", "future_clamped", "dec24", "dec22_b", "dec22_a"]);

        let _ = fs::remove_dir_all(&dir);
    }
}
