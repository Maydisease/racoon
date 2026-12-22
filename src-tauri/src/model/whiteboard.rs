use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use uuid::Uuid;

use crate::config::global_variable;

pub const QUICK_STICKY_BOARD_ID: &str = "__quick_sticky_board__";
pub const BOARD_KIND_NORMAL: &str = "normal";
pub const BOARD_KIND_QUICK_STICKY: &str = "quick_sticky";

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct WhiteboardSummary {
    pub id: String,
    pub title: String,
    pub kind: String,
    pub pinned: bool,
    pub node_count: i64,
    pub thumbnail: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct WhiteboardRecord {
    pub id: String,
    pub title: String,
    pub kind: String,
    pub pinned: bool,
    pub node_count: i64,
    pub thumbnail: String,
    pub viewport_json: String,
    pub doc_json: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StickyAttachment {
    pub asset_id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub natural_width: Option<i64>,
    #[serde(default)]
    pub natural_height: Option<i64>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct StickyVoiceClip {
    pub asset_id: String,
    #[serde(default)]
    pub duration_ms: u64,
    #[serde(default)]
    pub created_at: i64,
    #[serde(default)]
    pub engine: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct QuickStickyNodeData {
    pub id: String,
    pub text: String,
    pub color: String,
    pub font_size: i64,
    #[serde(default)]
    pub attachments: Vec<StickyAttachment>,
    #[serde(default)]
    pub voice_clips: Vec<StickyVoiceClip>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct QuickStickyNodeSummary {
    pub id: String,
    pub title: String,
    pub text: String,
    pub color: String,
    pub font_size: i64,
    #[serde(default)]
    pub attachments: Vec<StickyAttachment>,
    #[serde(default)]
    pub voice_clips: Vec<StickyVoiceClip>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct WhiteboardAssetMeta {
    pub asset_id: String,
    pub mime: String,
    pub byte_size: usize,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct WhiteboardAssetData {
    pub asset_id: String,
    pub mime: String,
    pub base64: String,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct WhiteboardGcResult {
    pub scanned: usize,
    pub removed: usize,
    pub freed_bytes: u64,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WhiteboardSearchHit {
    pub board_id: String,
    pub board_title: String,
    pub is_quick_sticky: bool,
    pub node_id: Option<String>,
    pub node_type: String,
    /// "board" | "text" | "ocr"
    pub match_source: String,
    pub snippet: String,
    pub updated_at: i64,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WhiteboardTransferResult {
    pub moved_count: usize,
    pub target_board_id: String,
    pub target_board_title: String,
    pub source_node_count: i64,
    pub target_node_count: i64,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WhiteboardSnapshotSummary {
    pub id: String,
    pub board_id: String,
    pub label: String,
    pub node_count: i64,
    pub created_at: i64,
}

fn default_viewport_json_string() -> String {
    DEFAULT_VIEWPORT_JSON.to_string()
}

fn default_doc_json_string() -> String {
    DEFAULT_DOC_JSON.to_string()
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct WhiteboardSnapshotSyncRecord {
    pub id: String,
    pub board_id: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub node_count: i64,
    #[serde(default = "default_viewport_json_string")]
    pub viewport_json: String,
    #[serde(default = "default_doc_json_string")]
    pub doc_json: String,
    #[serde(default)]
    pub created_at: i64,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WhiteboardPackageAsset {
    pub asset_id: String,
    pub mime: String,
    pub base64: String,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WhiteboardExportPackage {
    pub format: String,
    pub exported_at: i64,
    pub title: String,
    pub viewport_json: String,
    pub doc_json: String,
    #[serde(default)]
    pub assets: Vec<WhiteboardPackageAsset>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WhiteboardExportPackageResult {
    pub saved_path: String,
    pub asset_count: usize,
    pub byte_size: usize,
}

const DEFAULT_VIEWPORT_JSON: &str = r#"{"x":0,"y":0,"zoom":1}"#;
const DEFAULT_DOC_JSON: &str =
    r#"{"version":1,"nodes":[],"edges":[],"strokes":[],"settings":{"showGrid":true}}"#;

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

fn default_assets_dir() -> Result<PathBuf, String> {
    let base = global_variable::get("PATH_APP_DIR")
        .ok_or_else(|| crate::tr!("PATH_APP_DIR 未初始化", "PATH_APP_DIR 尚未初始化", "PATH_APP_DIR is not initialized").to_string())?;
    Ok(PathBuf::from(base).join("whiteboard_assets"))
}

fn open_db(db_path: &Path) -> Result<Connection, String> {
    let conn = crate::services::app_db::open_app_db_at(db_path)
        .map_err(|e| crate::tr_fmt!("打开白板数据库失败: {}", "開啟白板資料庫失敗: {}", "Failed to open whiteboard database: {}", e))?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS whiteboard (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            kind TEXT NOT NULL DEFAULT 'normal',
            pinned INTEGER NOT NULL DEFAULT 0,
            node_count INTEGER NOT NULL DEFAULT 0,
            thumbnail TEXT NOT NULL DEFAULT '',
            viewport_json TEXT NOT NULL,
            doc_json TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_whiteboard_sort ON whiteboard (pinned DESC, updated_at DESC);
        CREATE TABLE IF NOT EXISTS whiteboard_ocr_cache (
            asset_id TEXT PRIMARY KEY,
            text TEXT NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS whiteboard_snapshots (
            id TEXT PRIMARY KEY,
            board_id TEXT NOT NULL,
            label TEXT NOT NULL DEFAULT '',
            node_count INTEGER NOT NULL DEFAULT 0,
            viewport_json TEXT NOT NULL,
            doc_json TEXT NOT NULL,
            created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_wb_snap_board ON whiteboard_snapshots (board_id, created_at DESC);",
    )
    .map_err(|e| crate::tr_fmt!("初始化白板表失败: {}", "初始化白板資料表失敗: {}", "Failed to initialize whiteboard table: {}", e))?;
    // 兼容已存在的旧表：若无 thumbnail / kind 列则自动补齐
    let _ = conn.execute(
        "ALTER TABLE whiteboard ADD COLUMN thumbnail TEXT NOT NULL DEFAULT ''",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE whiteboard ADD COLUMN kind TEXT NOT NULL DEFAULT 'normal'",
        [],
    );
    Ok(conn)
}

pub fn list_boards() -> Result<Vec<WhiteboardSummary>, String> {
    list_boards_at(&default_db_path()?)
}

pub fn list_boards_at(db_path: &Path) -> Result<Vec<WhiteboardSummary>, String> {
    let conn = open_db(db_path)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, title, kind, pinned, node_count, thumbnail, created_at, updated_at
             FROM whiteboard
             ORDER BY pinned DESC, updated_at DESC",
        )
        .map_err(|e| crate::tr_fmt!("查询白板列表失败: {}", "查詢白板列表失敗: {}", "Failed to query whiteboards: {}", e))?;

    let rows = stmt
        .query_map([], |row| {
            Ok(WhiteboardSummary {
                id: row.get(0)?,
                title: row.get(1)?,
                kind: row.get(2)?,
                pinned: row.get::<_, i64>(3)? != 0,
                node_count: row.get(4)?,
                thumbnail: row.get(5)?,
                created_at: row.get(6)?,
                updated_at: row.get(7)?,
            })
        })
        .map_err(|e| crate::tr_fmt!("读取白板列表失败: {}", "讀取白板列表失敗: {}", "Failed to read whiteboards: {}", e))?;

    let mut list = Vec::new();
    for item in rows {
        list.push(item.map_err(|e| crate::tr_fmt!("解析白板摘要失败: {}", "解析白板摘要失敗: {}", "Failed to parse whiteboard summary: {}", e))?);
    }
    Ok(list)
}

pub fn get_board(id: &str) -> Result<WhiteboardRecord, String> {
    get_board_at(&default_db_path()?, id)
}

pub fn get_board_at(db_path: &Path, id: &str) -> Result<WhiteboardRecord, String> {
    let conn = open_db(db_path)?;
    conn.query_row(
        "SELECT id, title, kind, pinned, node_count, thumbnail, viewport_json, doc_json, created_at, updated_at
         FROM whiteboard WHERE id = ?1",
        params![id],
        |row| {
            Ok(WhiteboardRecord {
                id: row.get(0)?,
                title: row.get(1)?,
                kind: row.get(2)?,
                pinned: row.get::<_, i64>(3)? != 0,
                node_count: row.get(4)?,
                thumbnail: row.get(5)?,
                viewport_json: row.get(6)?,
                doc_json: row.get(7)?,
                created_at: row.get(8)?,
                updated_at: row.get(9)?,
            })
        },
    )
    .map_err(|e| crate::tr_fmt!("未找到白板 ({}): {}", "找不到白板 ({}): {}", "Whiteboard not found ({}): {}", id, e))
}

pub fn create_board(title: Option<String>) -> Result<WhiteboardRecord, String> {
    let rec = create_board_at(&default_db_path()?, title)?;
    crate::services::backup::mark_local_data_mutated();
    crate::services::cloud_sync::scheduler::notify_local_change();
    Ok(rec)
}

pub fn create_board_at(db_path: &Path, title: Option<String>) -> Result<WhiteboardRecord, String> {
    let conn = open_db(db_path)?;
    let id = Uuid::new_v4().to_string();
    let now = now_ms();
    let clean_title = title
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| crate::tr!("无标题白板", "無標題白板", "Untitled Whiteboard").to_string());

    conn.execute(
        "INSERT INTO whiteboard (id, title, kind, pinned, node_count, thumbnail, viewport_json, doc_json, created_at, updated_at)
         VALUES (?1, ?2, ?3, 0, 0, '', ?4, ?5, ?6, ?7)",
        params![
            id,
            clean_title,
            BOARD_KIND_NORMAL,
            DEFAULT_VIEWPORT_JSON,
            DEFAULT_DOC_JSON,
            now,
            now
        ],
    )
    .map_err(|e| crate::tr_fmt!("创建白板失败: {}", "建立白板失敗: {}", "Failed to create whiteboard: {}", e))?;

    Ok(WhiteboardRecord {
        id,
        title: clean_title,
        kind: BOARD_KIND_NORMAL.to_string(),
        pinned: false,
        node_count: 0,
        thumbnail: String::new(),
        viewport_json: DEFAULT_VIEWPORT_JSON.to_string(),
        doc_json: DEFAULT_DOC_JSON.to_string(),
        created_at: now,
        updated_at: now,
    })
}

pub fn save_board(
    id: &str,
    title: &str,
    viewport_json: &str,
    doc_json: &str,
    node_count: i64,
    thumbnail: Option<&str>,
) -> Result<WhiteboardSummary, String> {
    let res = save_board_at(
        &default_db_path()?,
        id,
        title,
        viewport_json,
        doc_json,
        node_count,
        thumbnail,
    )?;
    crate::services::backup::mark_local_data_mutated();
    crate::services::cloud_sync::scheduler::notify_local_change();
    Ok(res)
}

pub fn save_board_at(
    db_path: &Path,
    id: &str,
    title: &str,
    viewport_json: &str,
    doc_json: &str,
    node_count: i64,
    thumbnail: Option<&str>,
) -> Result<WhiteboardSummary, String> {
    let conn = open_db(db_path)?;
    let now = now_ms();
    let clean_title = title.trim();
    let final_title = if clean_title.is_empty() {
        crate::tr!("无标题白板", "無標題白板", "Untitled Whiteboard")
    } else {
        clean_title
    };

    let updated = if let Some(thumb) = thumbnail {
        conn.execute(
            "UPDATE whiteboard
             SET title = ?2, viewport_json = ?3, doc_json = ?4, node_count = ?5, thumbnail = ?6, updated_at = ?7
             WHERE id = ?1",
            params![id, final_title, viewport_json, doc_json, node_count, thumb, now],
        )
        .map_err(|e| crate::tr_fmt!("保存白板失败: {}", "儲存白板失敗: {}", "Failed to save whiteboard: {}", e))?
    } else {
        conn.execute(
            "UPDATE whiteboard
             SET title = ?2, viewport_json = ?3, doc_json = ?4, node_count = ?5, updated_at = ?6
             WHERE id = ?1",
            params![id, final_title, viewport_json, doc_json, node_count, now],
        )
        .map_err(|e| crate::tr_fmt!("保存白板失败: {}", "儲存白板失敗: {}", "Failed to save whiteboard: {}", e))?
    };

    if updated == 0 {
        return Err(crate::tr_fmt!("白板不存在: {}", "白板不存在: {}", "Whiteboard does not exist: {}", id));
    }

    if node_count > 0 {
        let _ = maybe_auto_snapshot_conn(&conn, id, node_count, viewport_json, doc_json, now);
    }

    conn.query_row(
        "SELECT id, title, kind, pinned, node_count, thumbnail, created_at, updated_at FROM whiteboard WHERE id = ?1",
        params![id],
        |row| {
            Ok(WhiteboardSummary {
                id: row.get(0)?,
                title: row.get(1)?,
                kind: row.get(2)?,
                pinned: row.get::<_, i64>(3)? != 0,
                node_count: row.get(4)?,
                thumbnail: row.get(5)?,
                created_at: row.get(6)?,
                updated_at: row.get(7)?,
            })
        },
    )
    .map_err(|e| crate::tr_fmt!("回读白板摘要失败: {}", "回讀白板摘要失敗: {}", "Failed to read back whiteboard summary: {}", e))
}

pub fn rename_board(id: &str, title: &str) -> Result<WhiteboardSummary, String> {
    let res = rename_board_at(&default_db_path()?, id, title)?;
    crate::services::backup::mark_local_data_mutated();
    crate::services::cloud_sync::scheduler::notify_local_change();
    Ok(res)
}

pub fn rename_board_at(db_path: &Path, id: &str, title: &str) -> Result<WhiteboardSummary, String> {
    let conn = open_db(db_path)?;
    let now = now_ms();
    let clean = title.trim();
    if clean.is_empty() {
        return Err(crate::tr!("白板名称不能为空", "白板名稱不能為空", "Whiteboard name cannot be empty").to_string());
    }
    let updated = conn
        .execute(
            "UPDATE whiteboard SET title = ?2, updated_at = ?3 WHERE id = ?1",
            params![id, clean, now],
        )
        .map_err(|e| crate::tr_fmt!("重命名白板失败: {}", "重新命名白板失敗: {}", "Failed to rename whiteboard: {}", e))?;
    if updated == 0 {
        return Err(crate::tr_fmt!("白板不存在: {}", "白板不存在: {}", "Whiteboard does not exist: {}", id));
    }
    conn.query_row(
        "SELECT id, title, kind, pinned, node_count, thumbnail, created_at, updated_at FROM whiteboard WHERE id = ?1",
        params![id],
        |row| {
            Ok(WhiteboardSummary {
                id: row.get(0)?,
                title: row.get(1)?,
                kind: row.get(2)?,
                pinned: row.get::<_, i64>(3)? != 0,
                node_count: row.get(4)?,
                thumbnail: row.get(5)?,
                created_at: row.get(6)?,
                updated_at: row.get(7)?,
            })
        },
    )
    .map_err(|e| crate::tr_fmt!("回读白板失败: {}", "回讀白板失敗: {}", "Failed to read back whiteboard: {}", e))
}

pub fn set_pinned(id: &str, pinned: bool) -> Result<WhiteboardSummary, String> {
    let res = set_pinned_at(&default_db_path()?, id, pinned)?;
    crate::services::backup::mark_local_data_mutated();
    crate::services::cloud_sync::scheduler::notify_local_change();
    Ok(res)
}

pub fn set_pinned_at(db_path: &Path, id: &str, pinned: bool) -> Result<WhiteboardSummary, String> {
    let conn = open_db(db_path)?;
    let flag: i64 = if pinned { 1 } else { 0 };
    let updated = conn
        .execute(
            "UPDATE whiteboard SET pinned = ?2 WHERE id = ?1",
            params![id, flag],
        )
        .map_err(|e| crate::tr_fmt!("更新置顶状态失败: {}", "更新置頂狀態失敗: {}", "Failed to update pin status: {}", e))?;
    if updated == 0 {
        return Err(crate::tr_fmt!("白板不存在: {}", "白板不存在: {}", "Whiteboard does not exist: {}", id));
    }
    conn.query_row(
        "SELECT id, title, kind, pinned, node_count, thumbnail, created_at, updated_at FROM whiteboard WHERE id = ?1",
        params![id],
        |row| {
            Ok(WhiteboardSummary {
                id: row.get(0)?,
                title: row.get(1)?,
                kind: row.get(2)?,
                pinned: row.get::<_, i64>(3)? != 0,
                node_count: row.get(4)?,
                thumbnail: row.get(5)?,
                created_at: row.get(6)?,
                updated_at: row.get(7)?,
            })
        },
    )
    .map_err(|e| crate::tr_fmt!("回读白板失败: {}", "回讀白板失敗: {}", "Failed to read back whiteboard: {}", e))
}

pub fn duplicate_board(id: &str) -> Result<WhiteboardRecord, String> {
    let res = duplicate_board_at(&default_db_path()?, id)?;
    crate::services::backup::mark_local_data_mutated();
    crate::services::cloud_sync::scheduler::notify_local_change();
    Ok(res)
}

pub fn duplicate_board_at(db_path: &Path, id: &str) -> Result<WhiteboardRecord, String> {
    let src = get_board_at(db_path, id)?;
    let conn = open_db(db_path)?;
    let new_id = Uuid::new_v4().to_string();
    let now = now_ms();
    let new_title = crate::tr_fmt!("{} 副本", "{} 副本", "{} Copy", src.title);

    conn.execute(
        "INSERT INTO whiteboard (id, title, kind, pinned, node_count, thumbnail, viewport_json, doc_json, created_at, updated_at)
         VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            new_id,
            new_title,
            BOARD_KIND_NORMAL,
            src.node_count,
            src.thumbnail,
            src.viewport_json,
            src.doc_json,
            now,
            now
        ],
    )
    .map_err(|e| crate::tr_fmt!("复制白板失败: {}", "複製白板失敗: {}", "Failed to duplicate whiteboard: {}", e))?;

    Ok(WhiteboardRecord {
        id: new_id,
        title: new_title,
        kind: BOARD_KIND_NORMAL.to_string(),
        pinned: false,
        node_count: src.node_count,
        thumbnail: src.thumbnail,
        viewport_json: src.viewport_json,
        doc_json: src.doc_json,
        created_at: now,
        updated_at: now,
    })
}

pub fn delete_board(id: &str) -> Result<(), String> {
    delete_board_at(&default_db_path()?, id)?;
    crate::services::backup::mark_local_data_mutated();
    crate::services::cloud_sync::scheduler::notify_local_change();
    Ok(())
}

pub fn delete_board_at(db_path: &Path, id: &str) -> Result<(), String> {
    if id == QUICK_STICKY_BOARD_ID {
        return Err(crate::tr!("系统「随手便签」白板不可删除", "系統「隨手便籤」白板不可刪除", "The system Quick Sticky board cannot be deleted").to_string());
    }
    let conn = open_db(db_path)?;
    conn.execute("DELETE FROM whiteboard WHERE id = ?1", params![id])
        .map_err(|e| crate::tr_fmt!("删除白板失败: {}", "刪除白板失敗: {}", "Failed to delete whiteboard: {}", e))?;
    let _ = conn.execute(
        "DELETE FROM whiteboard_snapshots WHERE board_id = ?1",
        params![id],
    );
    Ok(())
}

// ==================== Dedicated Quick-Sticky Board & Node Upsert ====================

pub fn ensure_quick_sticky_board() -> Result<WhiteboardRecord, String> {
    ensure_quick_sticky_board_at(&default_db_path()?)
}

pub fn ensure_quick_sticky_board_at(db_path: &Path) -> Result<WhiteboardRecord, String> {
    if let Ok(rec) = get_board_at(db_path, QUICK_STICKY_BOARD_ID) {
        return Ok(rec);
    }
    let conn = open_db(db_path)?;
    let now = now_ms();
    let vp = r#"{"x":120,"y":100,"zoom":1}"#;
    let _ = conn.execute(
        "INSERT OR IGNORE INTO whiteboard (id, title, kind, pinned, node_count, thumbnail, viewport_json, doc_json, created_at, updated_at)
         VALUES (?1, ?2, ?3, 0, 0, '', ?4, ?5, ?6, ?7)",
        params![
            QUICK_STICKY_BOARD_ID,
            crate::tr!("随手便签", "隨手便籤", "Quick Sticky"),
            BOARD_KIND_QUICK_STICKY,
            vp,
            DEFAULT_DOC_JSON,
            now,
            now
        ],
    );
    get_board_at(db_path, QUICK_STICKY_BOARD_ID)
}

fn parse_attachments(data: Option<&serde_json::Value>) -> Vec<StickyAttachment> {
    data.and_then(|d| d.get("attachments"))
        .and_then(|v| serde_json::from_value::<Vec<StickyAttachment>>(v.clone()).ok())
        .unwrap_or_default()
}

fn parse_voice_clips(data: Option<&serde_json::Value>) -> Vec<StickyVoiceClip> {
    data.and_then(|d| d.get("voiceClips"))
        .and_then(|v| serde_json::from_value::<Vec<StickyVoiceClip>>(v.clone()).ok())
        .unwrap_or_default()
}

pub fn list_quick_sticky_nodes() -> Result<Vec<QuickStickyNodeSummary>, String> {
    list_quick_sticky_nodes_at(&default_db_path()?)
}

pub fn list_quick_sticky_nodes_at(db_path: &Path) -> Result<Vec<QuickStickyNodeSummary>, String> {
    let rec = ensure_quick_sticky_board_at(db_path)?;
    let doc: serde_json::Value = serde_json::from_str(&rec.doc_json).unwrap_or_else(|_| {
        serde_json::json!({ "version": 1, "nodes": [], "edges": [], "strokes": [], "settings": { "showGrid": true } })
    });
    let Some(nodes) = doc.get("nodes").and_then(|v| v.as_array()) else {
        return Ok(Vec::new());
    };
    let mut out = Vec::new();
    // Reverse order so newly created stickies appear first
    for n in nodes.iter().rev() {
        if n.get("type").and_then(|v| v.as_str()) != Some("sticky") {
            continue;
        }
        let Some(id) = n.get("id").and_then(|v| v.as_str()) else {
            continue;
        };
        let data = n.get("data");
        let text = data
            .and_then(|d| d.get("text"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let color = data
            .and_then(|d| d.get("color"))
            .and_then(|v| v.as_str())
            .unwrap_or("amber")
            .to_string();
        let font_size = data
            .and_then(|d| d.get("fontSize"))
            .and_then(|v| v.as_i64())
            .unwrap_or(15);
        let attachments = parse_attachments(data);
        let voice_clips = parse_voice_clips(data);
        let title: String = match text.lines().map(|l| l.trim()).find(|l| !l.is_empty()) {
            Some(line) => line.chars().take(28).collect(),
            None if !voice_clips.is_empty() => crate::tr_fmt!("语音便签 ({} 条)", "語音便籤 ({} 則)", "Voice Sticky ({})", voice_clips.len()),
            None if !attachments.is_empty() => crate::tr_fmt!("图片便签 ({} 张)", "圖片便籤 ({} 張)", "Image Sticky ({})", attachments.len()),
            None => crate::tr!("空白便签", "空白便籤", "Empty Sticky").to_string(),
        };
        out.push(QuickStickyNodeSummary {
            id: id.to_string(),
            title,
            text,
            color,
            font_size,
            attachments,
            voice_clips,
        });
    }
    Ok(out)
}

pub fn get_quick_sticky_node(node_id: &str) -> Result<Option<QuickStickyNodeData>, String> {
    get_quick_sticky_node_at(&default_db_path()?, node_id)
}

pub fn get_quick_sticky_node_at(
    db_path: &Path,
    node_id: &str,
) -> Result<Option<QuickStickyNodeData>, String> {
    let rec = ensure_quick_sticky_board_at(db_path)?;
    let doc: serde_json::Value = serde_json::from_str(&rec.doc_json)
        .unwrap_or_else(|_| serde_json::json!({ "version": 1, "nodes": [], "edges": [], "strokes": [], "settings": { "showGrid": true } }));
    let Some(nodes) = doc.get("nodes").and_then(|v| v.as_array()) else {
        return Ok(None);
    };
    for n in nodes {
        if n.get("id").and_then(|v| v.as_str()) == Some(node_id) {
            let data = n.get("data");
            let text = data
                .and_then(|d| d.get("text"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let color = data
                .and_then(|d| d.get("color"))
                .and_then(|v| v.as_str())
                .unwrap_or("amber")
                .to_string();
            let font_size = data
                .and_then(|d| d.get("fontSize"))
                .and_then(|v| v.as_i64())
                .unwrap_or(15);
            let attachments = parse_attachments(data);
            let voice_clips = parse_voice_clips(data);
            return Ok(Some(QuickStickyNodeData {
                id: node_id.to_string(),
                text,
                color,
                font_size,
                attachments,
                voice_clips,
            }));
        }
    }
    Ok(None)
}

fn sanitize_sticky_color(color: &str) -> &'static str {
    match color.trim() {
        "rose" => "rose",
        "mint" => "mint",
        "sky" => "sky",
        "violet" => "violet",
        "slate" => "slate",
        _ => "amber",
    }
}

fn estimate_sticky_height(text: &str, font_size: i64, has_attachments: bool) -> f64 {
    let mut visual_lines: usize = 0;
    let chars_per_line = (210.0 / (font_size.max(11) as f64 * 0.85)).max(10.0) as usize;
    for line in text.split('\n') {
        let count = line.chars().count();
        visual_lines += (count / chars_per_line) + 1;
    }
    let line_h = (font_size.max(11) as f64) * 1.55;
    let extra = if has_attachments { 84.0 } else { 0.0 };
    (visual_lines as f64 * line_h + 48.0 + extra)
        .clamp(224.0 + if has_attachments { 48.0 } else { 0.0 }, 580.0)
        .round()
}

fn next_masonry_slot(nodes: &[serde_json::Value], width: f64) -> (f64, f64, i64) {
    const COLS: usize = 4;
    const COL_GAP: f64 = 28.0;
    const ROW_GAP: f64 = 28.0;
    const ORIGIN_X: f64 = 40.0;
    const ORIGIN_Y: f64 = 40.0;

    let mut col_bottoms = [ORIGIN_Y; COLS];
    let mut max_z: i64 = 10;

    for n in nodes {
        let z = n.get("zIndex").and_then(|v| v.as_i64()).unwrap_or(10);
        if z > max_z {
            max_z = z;
        }
        let x = n.get("x").and_then(|v| v.as_f64()).unwrap_or(0.0);
        let y = n.get("y").and_then(|v| v.as_f64()).unwrap_or(0.0);
        let h = n.get("height").and_then(|v| v.as_f64()).unwrap_or(224.0);
        let step = width + COL_GAP;
        let col_idx = ((x - ORIGIN_X) / step).round() as isize;
        if col_idx >= 0 && (col_idx as usize) < COLS {
            let bottom = y + h + ROW_GAP;
            if bottom > col_bottoms[col_idx as usize] {
                col_bottoms[col_idx as usize] = bottom;
            }
        }
    }

    let mut best_col = 0usize;
    let mut best_y = col_bottoms[0];
    for (idx, &cy) in col_bottoms.iter().enumerate().skip(1) {
        if cy < best_y {
            best_y = cy;
            best_col = idx;
        }
    }
    let nx = ORIGIN_X + (best_col as f64) * (width + COL_GAP);
    (nx, best_y, max_z + 1)
}

pub fn upsert_quick_sticky_node(
    node_id: &str,
    text: &str,
    color: &str,
    font_size: i64,
    attachments: Option<Vec<StickyAttachment>>,
    voice_clips: Option<Vec<StickyVoiceClip>>,
) -> Result<WhiteboardSummary, String> {
    let res = upsert_quick_sticky_node_at(
        &default_db_path()?,
        node_id,
        text,
        color,
        font_size,
        attachments,
        voice_clips,
    )?;
    crate::services::backup::mark_local_data_mutated();
    crate::services::cloud_sync::scheduler::notify_local_change();
    Ok(res)
}

pub fn upsert_quick_sticky_node_at(
    db_path: &Path,
    node_id: &str,
    text: &str,
    color: &str,
    font_size: i64,
    attachments: Option<Vec<StickyAttachment>>,
    voice_clips: Option<Vec<StickyVoiceClip>>,
) -> Result<WhiteboardSummary, String> {
    let rec = ensure_quick_sticky_board_at(db_path)?;
    let mut doc: serde_json::Value = serde_json::from_str(&rec.doc_json).unwrap_or_else(|_| {
        serde_json::json!({
            "version": 1,
            "nodes": [],
            "edges": [],
            "strokes": [],
            "settings": { "showGrid": true }
        })
    });
    if !doc.get("nodes").map(|v| v.is_array()).unwrap_or(false) {
        doc["nodes"] = serde_json::json!([]);
    }

    let safe_color = sanitize_sticky_color(color);
    let safe_font = font_size.clamp(11, 32);
    let att_list = attachments.unwrap_or_default();
    let voice_list = voice_clips.unwrap_or_default();
    let desired_h = estimate_sticky_height(text, safe_font, !att_list.is_empty() || !voice_list.is_empty());
    let att_json = serde_json::to_value(&att_list).unwrap_or_else(|_| serde_json::json!([]));
    let voice_json = serde_json::to_value(&voice_list).unwrap_or_else(|_| serde_json::json!([]));
    let nodes = doc["nodes"].as_array_mut().unwrap();

    let mut found = false;
    for n in nodes.iter_mut() {
        if n.get("id").and_then(|v| v.as_str()) == Some(node_id) {
            if let Some(obj) = n.as_object_mut() {
                let cur_h = obj.get("height").and_then(|v| v.as_f64()).unwrap_or(224.0);
                if desired_h > cur_h {
                    obj.insert("height".to_string(), serde_json::json!(desired_h));
                }
                let data_val = obj
                    .entry("data".to_string())
                    .or_insert_with(|| serde_json::json!({}));
                if let Some(dobj) = data_val.as_object_mut() {
                    dobj.insert("text".to_string(), serde_json::json!(text));
                    dobj.insert("color".to_string(), serde_json::json!(safe_color));
                    dobj.insert("fontSize".to_string(), serde_json::json!(safe_font));
                    dobj.insert("attachments".to_string(), att_json.clone());
                    dobj.insert("voiceClips".to_string(), voice_json.clone());
                    dobj.entry("textAlign".to_string())
                        .or_insert_with(|| serde_json::json!("left"));
                    dobj.entry("verticalAlign".to_string())
                        .or_insert_with(|| serde_json::json!("top"));
                }
            }
            found = true;
            break;
        }
    }

    if !found {
        let width = 252.0;
        let (x, y, z) = next_masonry_slot(nodes, width);
        nodes.push(serde_json::json!({
            "id": node_id,
            "type": "sticky",
            "x": x,
            "y": y,
            "width": width,
            "height": desired_h,
            "zIndex": z,
            "data": {
                "text": text,
                "color": safe_color,
                "fontSize": safe_font,
                "textAlign": "left",
                "verticalAlign": "top",
                "attachments": att_json,
                "voiceClips": voice_json
            }
        }));
    }

    let node_count = nodes.len() as i64;
    let next_doc_json = serde_json::to_string(&doc)
        .map_err(|e| crate::tr_fmt!("序列化便签白板失败: {}", "序列化便籤白板失敗: {}", "Failed to serialize sticky board: {}", e))?;

    save_board_at(
        db_path,
        QUICK_STICKY_BOARD_ID,
        &rec.title,
        &rec.viewport_json,
        &next_doc_json,
        node_count,
        Some(""),
    )
}

pub fn delete_quick_sticky_node(node_id: &str) -> Result<WhiteboardSummary, String> {
    let res = delete_quick_sticky_node_at(&default_db_path()?, node_id)?;
    crate::services::backup::mark_local_data_mutated();
    crate::services::cloud_sync::scheduler::notify_local_change();
    Ok(res)
}

pub fn delete_quick_sticky_node_at(
    db_path: &Path,
    node_id: &str,
) -> Result<WhiteboardSummary, String> {
    let rec = ensure_quick_sticky_board_at(db_path)?;
    let mut doc: serde_json::Value = serde_json::from_str(&rec.doc_json).unwrap_or_else(|_| {
        serde_json::json!({
            "version": 1,
            "nodes": [],
            "edges": [],
            "strokes": [],
            "settings": { "showGrid": true }
        })
    });
    if let Some(nodes) = doc.get_mut("nodes").and_then(|v| v.as_array_mut()) {
        nodes.retain(|n| n.get("id").and_then(|v| v.as_str()) != Some(node_id));
    }
    if let Some(edges) = doc.get_mut("edges").and_then(|v| v.as_array_mut()) {
        edges.retain(|e| {
            e.get("fromNodeId").and_then(|v| v.as_str()) != Some(node_id)
                && e.get("toNodeId").and_then(|v| v.as_str()) != Some(node_id)
        });
    }
    let node_count = doc
        .get("nodes")
        .and_then(|v| v.as_array())
        .map(|a| a.len() as i64)
        .unwrap_or(0);
    let next_doc_json = serde_json::to_string(&doc)
        .map_err(|e| crate::tr_fmt!("序列化便签白板失败: {}", "序列化便籤白板失敗: {}", "Failed to serialize sticky board: {}", e))?;

    save_board_at(
        db_path,
        QUICK_STICKY_BOARD_ID,
        &rec.title,
        &rec.viewport_json,
        &next_doc_json,
        node_count,
        Some(""),
    )
}

fn sanitize_ext(ext: &str) -> &'static str {
    match ext.trim().trim_start_matches('.').to_ascii_lowercase().as_str() {
        "" | "png" => "png",
        "jpg" | "jpeg" => "jpg",
        "webp" => "webp",
        "gif" => "gif",
        "svg" => "svg",
        "bmp" => "bmp",
        "ico" => "ico",
        "avif" => "avif",
        "heic" => "heic",
        "tif" | "tiff" => "tiff",
        "m4a" | "mp4" => "m4a",
        "wav" => "wav",
        "mp3" => "mp3",
        "ogg" => "ogg",
        "flac" => "flac",
        "mov" => "mov",
        "mkv" => "mkv",
        "webm" => "webm",
        "pdf" => "pdf",
        "doc" => "doc",
        "docx" => "docx",
        "xls" => "xls",
        "xlsx" => "xlsx",
        "ppt" => "ppt",
        "pptx" => "pptx",
        "pages" => "pages",
        "numbers" => "numbers",
        "key" => "key",
        "rtf" => "rtf",
        "epub" => "epub",
        "txt" => "txt",
        "md" | "markdown" => "md",
        "csv" => "csv",
        "json" => "json",
        "yaml" | "yml" => "yaml",
        "xml" => "xml",
        "html" | "htm" => "html",
        "css" => "css",
        "scss" => "scss",
        "js" | "jsx" => "js",
        "ts" | "tsx" => "ts",
        "py" => "py",
        "rs" => "rs",
        "go" => "go",
        "java" => "java",
        "sql" => "sql",
        "log" => "log",
        "zip" => "zip",
        "tar" => "tar",
        "gz" => "gz",
        "7z" => "7z",
        "rar" => "rar",
        _ => "bin",
    }
}

fn mime_for_ext(ext: &str) -> &'static str {
    match ext {
        "png" => "image/png",
        "jpg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "svg" => "image/svg+xml",
        "bmp" => "image/bmp",
        "ico" => "image/x-icon",
        "avif" => "image/avif",
        "heic" => "image/heic",
        "tiff" => "image/tiff",
        "m4a" => "audio/mp4",
        "wav" => "audio/wav",
        "mp3" => "audio/mpeg",
        "ogg" => "audio/ogg",
        "flac" => "audio/flac",
        "mov" => "video/quicktime",
        "mkv" => "video/x-matroska",
        "webm" => "video/webm",
        "pdf" => "application/pdf",
        "doc" => "application/msword",
        "docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "xls" => "application/vnd.ms-excel",
        "xlsx" => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "ppt" => "application/vnd.ms-powerpoint",
        "pptx" => "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "rtf" => "application/rtf",
        "epub" => "application/epub+zip",
        "txt" | "log" => "text/plain",
        "md" => "text/markdown",
        "csv" => "text/csv",
        "json" => "application/json",
        "yaml" => "application/yaml",
        "xml" => "application/xml",
        "html" => "text/html",
        "css" | "scss" => "text/css",
        "zip" => "application/zip",
        _ => "application/octet-stream",
    }
}

pub fn is_safe_asset_id(asset_id: &str) -> bool {
    !asset_id.is_empty()
        && asset_id.len() <= 96
        && !asset_id.contains("..")
        && !asset_id.contains('/')
        && !asset_id.contains('\\')
        && asset_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-')
}

pub fn save_asset(base64_data: &str, ext: &str) -> Result<WhiteboardAssetMeta, String> {
    save_asset_at(&default_assets_dir()?, base64_data, ext)
}

pub fn save_asset_at(
    assets_dir: &Path,
    base64_data: &str,
    ext: &str,
) -> Result<WhiteboardAssetMeta, String> {
    let trimmed = base64_data
        .split_once("base64,")
        .map(|(_, b)| b)
        .unwrap_or(base64_data)
        .trim();
    let bytes = BASE64
        .decode(trimmed)
        .map_err(|e| crate::tr_fmt!("解码白板图片失败: {}", "解碼白板圖片失敗: {}", "Failed to decode whiteboard image: {}", e))?;
    if bytes.is_empty() {
        return Err(crate::tr!("白板图片数据为空", "白板圖片資料為空", "Whiteboard image data is empty").to_string());
    }

    let clean_ext = sanitize_ext(ext);
    let mut hasher = Sha256::new();
    hasher.update(&bytes);
    let hash_hex = hex::encode(hasher.finalize());
    let asset_id = format!("{}.{}", &hash_hex[..32], clean_ext);

    fs::create_dir_all(assets_dir).map_err(|e| crate::tr_fmt!("创建白板资源目录失败: {}", "建立白板資源目錄失敗: {}", "Failed to create whiteboard assets directory: {}", e))?;
    let target = assets_dir.join(&asset_id);
    if !target.exists() {
        crate::services::app_db::write_asset_bytes(assets_dir, &asset_id, &bytes)
            .map_err(|e| crate::tr_fmt!("写入白板图片失败: {}", "寫入白板圖片失敗: {}", "Failed to write whiteboard image: {}", e))?;
    }

    Ok(WhiteboardAssetMeta {
        asset_id,
        mime: mime_for_ext(clean_ext).to_string(),
        byte_size: bytes.len(),
    })
}

pub fn read_asset(asset_id: &str) -> Result<WhiteboardAssetData, String> {
    read_asset_at(&default_assets_dir()?, asset_id)
}

pub fn read_asset_at(assets_dir: &Path, asset_id: &str) -> Result<WhiteboardAssetData, String> {
    if !is_safe_asset_id(asset_id) {
        return Err(crate::tr!("非法的白板资源 ID", "無效的白板資源 ID", "Invalid whiteboard asset ID").to_string());
    }
    let path = assets_dir.join(asset_id);
    let bytes = crate::services::app_db::read_asset_bytes(assets_dir, asset_id)
        .map_err(|e| crate::tr_fmt!("读取白板图片失败: {}", "讀取白板圖片失敗: {}", "Failed to read whiteboard image: {}", e))?;
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .map(sanitize_ext)
        .unwrap_or("png");
    Ok(WhiteboardAssetData {
        asset_id: asset_id.to_string(),
        mime: mime_for_ext(ext).to_string(),
        base64: BASE64.encode(&bytes),
    })
}

fn collect_asset_ids(val: &serde_json::Value, out: &mut std::collections::HashSet<String>) {
    match val {
        serde_json::Value::Object(map) => {
            for (k, v) in map {
                if k == "assetId" || k == "asset_id" {
                    if let Some(s) = v.as_str() {
                        if !s.is_empty() {
                            out.insert(s.to_string());
                        }
                    }
                } else {
                    collect_asset_ids(v, out);
                }
            }
        }
        serde_json::Value::Array(arr) => {
            for item in arr {
                collect_asset_ids(item, out);
            }
        }
        _ => {}
    }
}

pub fn gc_orphan_assets() -> Result<WhiteboardGcResult, String> {
    gc_orphan_assets_at(&default_db_path()?, &default_assets_dir()?)
}

pub fn gc_orphan_assets_at(
    db_path: &Path,
    assets_dir: &Path,
) -> Result<WhiteboardGcResult, String> {
    let conn = open_db(db_path)?;
    let mut stmt = conn
        .prepare("SELECT doc_json FROM whiteboard")
        .map_err(|e| crate::tr_fmt!("查询白板文档失败: {}", "查詢白板文件失敗: {}", "Failed to query whiteboard documents: {}", e))?;
    let mut referenced = std::collections::HashSet::<String>::new();
    let rows = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| crate::tr_fmt!("读取白板文档失败: {}", "讀取白板文件失敗: {}", "Failed to read whiteboard documents: {}", e))?;
    for row in rows {
        if let Ok(doc_json) = row {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&doc_json) {
                collect_asset_ids(&val, &mut referenced);
            }
        }
    }

    if !assets_dir.exists() {
        return Ok(WhiteboardGcResult {
            scanned: 0,
            removed: 0,
            freed_bytes: 0,
        });
    }

    let mut scanned = 0usize;
    let mut removed = 0usize;
    let mut freed_bytes = 0u64;

    let entries = fs::read_dir(assets_dir)
        .map_err(|e| crate::tr_fmt!("读取白板资源目录失败: {}", "讀取白板資源目錄失敗: {}", "Failed to read whiteboard assets directory: {}", e))?;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if name.contains(".tmp-") {
            continue;
        }
        scanned += 1;
        if !referenced.contains(name) {
            let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
            if fs::remove_file(&path).is_ok() {
                removed += 1;
                freed_bytes += size;
                let _ = conn.execute(
                    "DELETE FROM whiteboard_ocr_cache WHERE asset_id = ?1",
                    params![name],
                );
            }
        }
    }

    Ok(WhiteboardGcResult {
        scanned,
        removed,
        freed_bytes,
    })
}

// ==================== OCR Cache, Global Search & Cross-Board Transfer ====================

pub fn upsert_ocr_text(asset_id: &str, text: &str) -> Result<(), String> {
    upsert_ocr_text_at(&default_db_path()?, asset_id, text)
}

pub fn upsert_ocr_text_at(db_path: &Path, asset_id: &str, text: &str) -> Result<(), String> {
    if !is_safe_asset_id(asset_id) {
        return Err(crate::tr!("非法的白板资源 ID", "無效的白板資源 ID", "Invalid whiteboard asset ID").to_string());
    }
    let conn = open_db(db_path)?;
    conn.execute(
        "INSERT INTO whiteboard_ocr_cache (asset_id, text, updated_at)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(asset_id) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at",
        params![asset_id, text, now_ms()],
    )
    .map_err(|e| crate::tr_fmt!("写入 OCR 缓存失败: {}", "寫入 OCR 快取失敗: {}", "Failed to write OCR cache: {}", e))?;
    Ok(())
}

pub fn get_ocr_text_at(db_path: &Path, asset_id: &str) -> Result<Option<String>, String> {
    let conn = open_db(db_path)?;
    let mut stmt = conn
        .prepare("SELECT text FROM whiteboard_ocr_cache WHERE asset_id = ?1")
        .map_err(|e| crate::tr_fmt!("查询 OCR 缓存失败: {}", "查詢 OCR 快取失敗: {}", "Failed to query OCR cache: {}", e))?;
    match stmt.query_row(params![asset_id], |row| row.get::<_, String>(0)) {
        Ok(text) => Ok(Some(text)),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(crate::tr_fmt!("读取 OCR 缓存失败: {}", "讀取 OCR 快取失敗: {}", "Failed to read OCR cache: {}", e)),
    }
}

pub fn ensure_asset_ocr(asset_id: &str) -> Result<String, String> {
    ensure_asset_ocr_at(&default_db_path()?, &default_assets_dir()?, asset_id)
}

pub fn ensure_asset_ocr_at(
    db_path: &Path,
    assets_dir: &Path,
    asset_id: &str,
) -> Result<String, String> {
    if !is_safe_asset_id(asset_id) {
        return Err(crate::tr!("非法的白板资源 ID", "無效的白板資源 ID", "Invalid whiteboard asset ID").to_string());
    }
    if let Some(cached) = get_ocr_text_at(db_path, asset_id)? {
        return Ok(cached);
    }
    let path = assets_dir.join(asset_id);
    if !path.is_file() {
        return Err(crate::tr!("图片资源不存在", "圖片資源不存在", "Image asset does not exist").to_string());
    }
    let bytes = crate::services::app_db::read_asset_bytes(assets_dir, asset_id)
        .map_err(|e| crate::tr_fmt!("读取白板图片失败: {}", "讀取白板圖片失敗: {}", "Failed to read whiteboard image: {}", e))?;
    let ocr = crate::services::vision_ocr::recognize_text(&bytes)?;
    let joined = ocr
        .blocks
        .iter()
        .map(|b| b.text.trim())
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("\n");
    let _ = upsert_ocr_text_at(db_path, asset_id, &joined);
    Ok(joined)
}

pub fn index_missing_ocr(limit: usize) -> Result<usize, String> {
    index_missing_ocr_at(&default_db_path()?, &default_assets_dir()?, limit)
}

pub fn index_missing_ocr_at(
    db_path: &Path,
    assets_dir: &Path,
    limit: usize,
) -> Result<usize, String> {
    let conn = open_db(db_path)?;
    let mut referenced = std::collections::HashSet::<String>::new();
    {
        let mut stmt = conn
            .prepare("SELECT doc_json FROM whiteboard")
            .map_err(|e| crate::tr_fmt!("查询白板文档失败: {}", "查詢白板文件失敗: {}", "Failed to query whiteboard documents: {}", e))?;
        let rows = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|e| crate::tr_fmt!("读取白板文档失败: {}", "讀取白板文件失敗: {}", "Failed to read whiteboard documents: {}", e))?;
        for row in rows.flatten() {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&row) {
                collect_asset_ids(&val, &mut referenced);
            }
        }
    }
    let mut cached_ids = std::collections::HashSet::<String>::new();
    {
        let mut stmt = conn
            .prepare("SELECT asset_id FROM whiteboard_ocr_cache")
            .map_err(|e| crate::tr_fmt!("查询 OCR 索引失败: {}", "查詢 OCR 索引失敗: {}", "Failed to query OCR index: {}", e))?;
        let rows = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|e| crate::tr_fmt!("读取 OCR 索引失败: {}", "讀取 OCR 索引失敗: {}", "Failed to read OCR index: {}", e))?;
        for row in rows.flatten() {
            cached_ids.insert(row);
        }
    }
    drop(conn);

    let mut indexed = 0usize;
    for asset_id in referenced {
        if indexed >= limit {
            break;
        }
        if cached_ids.contains(&asset_id) {
            continue;
        }
        // Skip SVG (not raster)
        if asset_id.ends_with(".svg") {
            let _ = upsert_ocr_text_at(db_path, &asset_id, "");
            continue;
        }
        if ensure_asset_ocr_at(db_path, assets_dir, &asset_id).is_ok() {
            indexed += 1;
        }
    }
    Ok(indexed)
}

fn extract_node_plain_text(node: &serde_json::Value) -> String {
    let ntype = node.get("type").and_then(|v| v.as_str()).unwrap_or("");
    let data = &node["data"];
    let mut parts: Vec<String> = Vec::new();
    let push_field = |parts: &mut Vec<String>, key: &str| {
        if let Some(s) = data.get(key).and_then(|v| v.as_str()) {
            let t = s.trim();
            if !t.is_empty() {
                parts.push(t.to_string());
            }
        }
    };
    match ntype {
        "sticky" | "text" | "shape" => push_field(&mut parts, "text"),
        "markdown" => {
            push_field(&mut parts, "title");
            push_field(&mut parts, "markdown");
        }
        "code" => {
            push_field(&mut parts, "title");
            push_field(&mut parts, "code");
        }
        "link" => {
            push_field(&mut parts, "title");
            push_field(&mut parts, "url");
            push_field(&mut parts, "note");
        }
        "frame" => push_field(&mut parts, "title"),
        "note_ref" => {
            push_field(&mut parts, "title");
            push_field(&mut parts, "excerpt");
        }
        "image" => push_field(&mut parts, "name"),
        "file" => {
            push_field(&mut parts, "name");
            push_field(&mut parts, "note");
            push_field(&mut parts, "path");
        }
        "checklist" => {
            push_field(&mut parts, "title");
            if let Some(items) = data.get("items").and_then(|v| v.as_array()) {
                for it in items {
                    if let Some(t) = it.get("text").and_then(|v| v.as_str()) {
                        let trimmed = t.trim();
                        if !trimmed.is_empty() {
                            parts.push(trimmed.to_string());
                        }
                    }
                }
            }
        }
        _ => {
            push_field(&mut parts, "title");
            push_field(&mut parts, "text");
        }
    }
    parts.join(" · ")
}

fn build_match_snippet(haystack: &str, needle_lower: &str) -> Option<String> {
    let clean: String = haystack
        .replace('\r', " ")
        .replace('\n', " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    if clean.is_empty() {
        return None;
    }
    let clean_lower = clean.to_lowercase();
    let byte_pos = clean_lower.find(needle_lower)?;

    // Convert byte offset in lowercased string safely to char index
    let match_char_idx = clean_lower[..byte_pos].chars().count();
    let chars: Vec<char> = clean.chars().collect();
    let total = chars.len();
    let start = match_char_idx.saturating_sub(18);
    let end = (start + 64).min(total);
    let mut out = String::new();
    if start > 0 {
        out.push('…');
    }
    out.extend(&chars[start..end]);
    if end < total {
        out.push('…');
    }
    Some(out)
}

pub fn search_global(query: &str) -> Result<Vec<WhiteboardSearchHit>, String> {
    search_global_at(&default_db_path()?, query)
}

pub fn search_global_at(db_path: &Path, query: &str) -> Result<Vec<WhiteboardSearchHit>, String> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let q_lower = q.to_lowercase();
    let conn = open_db(db_path)?;

    let mut ocr_map = std::collections::HashMap::<String, String>::new();
    {
        let mut stmt = conn
            .prepare("SELECT asset_id, text FROM whiteboard_ocr_cache WHERE text != ''")
            .map_err(|e| crate::tr_fmt!("读取 OCR 索引失败: {}", "讀取 OCR 索引失敗: {}", "Failed to read OCR index: {}", e))?;
        let rows = stmt
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })
            .map_err(|e| crate::tr_fmt!("扫描 OCR 索引失败: {}", "掃描 OCR 索引失敗: {}", "Failed to scan OCR index: {}", e))?;
        for row in rows.flatten() {
            ocr_map.insert(row.0, row.1);
        }
    }

    let mut stmt = conn
        .prepare(
            "SELECT id, title, kind, doc_json, updated_at
             FROM whiteboard
             ORDER BY updated_at DESC",
        )
        .map_err(|e| crate::tr_fmt!("查询白板失败: {}", "查詢白板失敗: {}", "Failed to query whiteboard: {}", e))?;
    let rows = stmt
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, i64>(4)?,
            ))
        })
        .map_err(|e| crate::tr_fmt!("读取白板失败: {}", "讀取白板失敗: {}", "Failed to read whiteboard: {}", e))?;

    let mut hits: Vec<WhiteboardSearchHit> = Vec::new();
    const MAX_HITS: usize = 60;

    for row in rows.flatten() {
        if hits.len() >= MAX_HITS {
            break;
        }
        let (board_id, board_title, kind, doc_json, updated_at) = row;
        let is_quick_sticky =
            board_id == QUICK_STICKY_BOARD_ID || kind == BOARD_KIND_QUICK_STICKY;
        let display_board_title = if is_quick_sticky {
            crate::tr!("便签白板", "便籤白板", "Quick Sticky Board").to_string()
        } else {
            board_title.clone()
        };

        let mut board_had_node_hit = false;
        if let Ok(doc) = serde_json::from_str::<serde_json::Value>(&doc_json) {
            if let Some(nodes) = doc.get("nodes").and_then(|v| v.as_array()) {
                for node in nodes {
                    if hits.len() >= MAX_HITS {
                        break;
                    }
                    let node_id = node
                        .get("id")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    if node_id.is_empty() {
                        continue;
                    }
                    let node_type = node
                        .get("type")
                        .and_then(|v| v.as_str())
                        .unwrap_or("sticky")
                        .to_string();

                    let text = extract_node_plain_text(node);
                    if let Some(snippet) = build_match_snippet(&text, &q_lower) {
                        board_had_node_hit = true;
                        hits.push(WhiteboardSearchHit {
                            board_id: board_id.clone(),
                            board_title: display_board_title.clone(),
                            is_quick_sticky,
                            node_id: Some(node_id.clone()),
                            node_type: node_type.clone(),
                            match_source: "text".to_string(),
                            snippet,
                            updated_at,
                        });
                        continue;
                    }

                    // Check OCR cache for image node or sticky attachments
                    let mut node_assets = Vec::<String>::new();
                    if node_type == "image" {
                        if let Some(aid) = node["data"].get("assetId").and_then(|v| v.as_str()) {
                            node_assets.push(aid.to_string());
                        }
                    } else if node_type == "sticky" {
                        if let Some(atts) = node["data"].get("attachments").and_then(|v| v.as_array())
                        {
                            for att in atts {
                                if let Some(aid) = att.get("assetId").and_then(|v| v.as_str()) {
                                    node_assets.push(aid.to_string());
                                }
                            }
                        }
                    }

                    for aid in node_assets {
                        if let Some(ocr_text) = ocr_map.get(&aid) {
                            if let Some(snippet) = build_match_snippet(ocr_text, &q_lower) {
                                board_had_node_hit = true;
                                hits.push(WhiteboardSearchHit {
                                    board_id: board_id.clone(),
                                    board_title: display_board_title.clone(),
                                    is_quick_sticky,
                                    node_id: Some(node_id.clone()),
                                    node_type: node_type.clone(),
                                    match_source: "ocr".to_string(),
                                    snippet,
                                    updated_at,
                                });
                                break;
                            }
                        }
                    }
                }
            }
        }

        if !board_had_node_hit && hits.len() < MAX_HITS {
            if let Some(snippet) = build_match_snippet(&display_board_title, &q_lower) {
                hits.push(WhiteboardSearchHit {
                    board_id,
                    board_title: display_board_title,
                    is_quick_sticky,
                    node_id: None,
                    node_type: "board".to_string(),
                    match_source: "board".to_string(),
                    snippet,
                    updated_at,
                });
            }
        }
    }

    Ok(hits)
}

pub fn transfer_nodes(
    source_board_id: &str,
    target_board_id: &str,
    node_ids: &[String],
    remove_from_source: bool,
) -> Result<WhiteboardTransferResult, String> {
    transfer_nodes_at(
        &default_db_path()?,
        source_board_id,
        target_board_id,
        node_ids,
        remove_from_source,
    )
}

pub fn transfer_nodes_at(
    db_path: &Path,
    source_board_id: &str,
    target_board_id: &str,
    node_ids: &[String],
    remove_from_source: bool,
) -> Result<WhiteboardTransferResult, String> {
    if source_board_id == target_board_id {
        return Err(crate::tr!("目标看板不能与当前看板相同", "目標白板不能與目前白板相同", "Target whiteboard cannot be the same as the current whiteboard").to_string());
    }
    if node_ids.is_empty() {
        return Err(crate::tr!("请先选择至少一个元素", "請先選擇至少一個元素", "Please select at least one element first").to_string());
    }

    let source_rec = get_board_at(db_path, source_board_id)?;
    let target_rec = get_board_at(db_path, target_board_id)?;

    let mut source_doc: serde_json::Value =
        serde_json::from_str(&source_rec.doc_json).unwrap_or_else(|_| {
            serde_json::json!({"version":1,"nodes":[],"edges":[],"strokes":[],"settings":{"showGrid":true}})
        });
    let mut target_doc: serde_json::Value =
        serde_json::from_str(&target_rec.doc_json).unwrap_or_else(|_| {
            serde_json::json!({"version":1,"nodes":[],"edges":[],"strokes":[],"settings":{"showGrid":true}})
        });

    let id_set: std::collections::HashSet<&str> = node_ids.iter().map(|s| s.as_str()).collect();
    let source_nodes = source_doc["nodes"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    let source_edges = source_doc["edges"]
        .as_array()
        .cloned()
        .unwrap_or_default();

    let picked_nodes: Vec<serde_json::Value> = source_nodes
        .iter()
        .filter(|n| n.get("id").and_then(|v| v.as_str()).map(|id| id_set.contains(id)).unwrap_or(false))
        .cloned()
        .collect();
    if picked_nodes.is_empty() {
        return Err(crate::tr!("未找到要迁移的节点", "找不到要遷移的節點", "No nodes found to transfer").to_string());
    }

    // Compute source bounding box so relative geometry is preserved intact
    let mut src_min_x = f64::INFINITY;
    let mut src_min_y = f64::INFINITY;
    for n in &picked_nodes {
        let nx = n.get("x").and_then(|v| v.as_f64()).unwrap_or(0.0);
        let ny = n.get("y").and_then(|v| v.as_f64()).unwrap_or(0.0);
        if nx < src_min_x {
            src_min_x = nx;
        }
        if ny < src_min_y {
            src_min_y = ny;
        }
    }

    // Place cleanly to the right of existing target content (or origin if empty)
    let target_nodes = target_doc
        .as_object_mut()
        .ok_or_else(|| crate::tr!("目标白板文档损坏", "目標白板文件損毀", "Target whiteboard document is corrupted").to_string())?
        .entry("nodes")
        .or_insert_with(|| serde_json::json!([]))
        .as_array_mut()
        .ok_or_else(|| crate::tr!("目标白板节点列表异常", "目標白板節點列表異常", "Target whiteboard node list is invalid").to_string())?;

    let mut tgt_max_x = f64::NEG_INFINITY;
    let mut tgt_min_y = f64::INFINITY;
    let mut max_z = 10_i64;
    for n in target_nodes.iter() {
        let nx = n.get("x").and_then(|v| v.as_f64()).unwrap_or(0.0);
        let ny = n.get("y").and_then(|v| v.as_f64()).unwrap_or(0.0);
        let nw = n.get("width").and_then(|v| v.as_f64()).unwrap_or(240.0);
        let nz = n.get("zIndex").and_then(|v| v.as_i64()).unwrap_or(10);
        if nx + nw > tgt_max_x {
            tgt_max_x = nx + nw;
        }
        if ny < tgt_min_y {
            tgt_min_y = ny;
        }
        if nz > max_z {
            max_z = nz;
        }
    }

    let (offset_x, offset_y) = if target_nodes.is_empty() {
        (-src_min_x, -src_min_y)
    } else {
        ((tgt_max_x + 80.0) - src_min_x, tgt_min_y - src_min_y)
    };

    // Remap IDs & groups cleanly so moving/copying never collides with existing IDs
    let mut id_remap = std::collections::HashMap::<String, String>::new();
    let mut group_remap = std::collections::HashMap::<String, String>::new();

    for mut n in picked_nodes.clone() {
        let old_id = n.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
        let new_id = format!("n-{}", &Uuid::new_v4().simple().to_string()[..10]);
        id_remap.insert(old_id, new_id.clone());

        if let Some(obj) = n.as_object_mut() {
            obj.insert("id".to_string(), serde_json::Value::String(new_id));
            let nx = obj.get("x").and_then(|v| v.as_f64()).unwrap_or(0.0);
            let ny = obj.get("y").and_then(|v| v.as_f64()).unwrap_or(0.0);
            obj.insert("x".to_string(), serde_json::json!((nx + offset_x).round()));
            obj.insert("y".to_string(), serde_json::json!((ny + offset_y).round()));
            max_z += 1;
            obj.insert("zIndex".to_string(), serde_json::json!(max_z));
            if let Some(old_gid) = obj.get("groupId").and_then(|v| v.as_str()).map(|s| s.to_string()) {
                let new_gid = group_remap
                    .entry(old_gid)
                    .or_insert_with(|| format!("grp-{}", &Uuid::new_v4().simple().to_string()[..8]))
                    .clone();
                obj.insert("groupId".to_string(), serde_json::Value::String(new_gid));
            }
        }
        target_nodes.push(n);
    }

    let target_node_count = target_nodes.len() as i64;

    // Also transfer edges strictly internal to the selected subgraph
    let target_edges = target_doc
        .as_object_mut()
        .ok_or_else(|| crate::tr!("目标白板文档损坏", "目標白板文件損毀", "Target whiteboard document is corrupted").to_string())?
        .entry("edges")
        .or_insert_with(|| serde_json::json!([]))
        .as_array_mut()
        .ok_or_else(|| crate::tr!("目标白板连线列表异常", "目標白板連線列表異常", "Target whiteboard edge list is invalid").to_string())?;

    for mut e in source_edges.iter().cloned() {
        let from_id = e.get("fromNodeId").and_then(|v| v.as_str()).unwrap_or("");
        let to_id = e.get("toNodeId").and_then(|v| v.as_str()).unwrap_or("");
        if let (Some(new_from), Some(new_to)) = (id_remap.get(from_id), id_remap.get(to_id)) {
            if let Some(obj) = e.as_object_mut() {
                obj.insert(
                    "id".to_string(),
                    serde_json::Value::String(format!(
                        "edge-{}",
                        &Uuid::new_v4().simple().to_string()[..10]
                    )),
                );
                obj.insert("fromNodeId".to_string(), serde_json::Value::String(new_from.clone()));
                obj.insert("toNodeId".to_string(), serde_json::Value::String(new_to.clone()));
            }
            target_edges.push(e);
        }
    }

    let target_doc_str = serde_json::to_string(&target_doc)
        .map_err(|e| crate::tr_fmt!("序列化目标白板失败: {}", "序列化目標白板失敗: {}", "Failed to serialize target whiteboard: {}", e))?;
    // Clear target thumbnail so gallery regenerates a fresh one automatically
    let saved_target = save_board_at(
        db_path,
        &target_rec.id,
        &target_rec.title,
        &target_rec.viewport_json,
        &target_doc_str,
        target_node_count,
        Some(""),
    )?;

    let mut source_node_count = source_nodes.len() as i64;
    if remove_from_source {
        let kept_nodes: Vec<serde_json::Value> = source_nodes
            .into_iter()
            .filter(|n| !n.get("id").and_then(|v| v.as_str()).map(|id| id_set.contains(id)).unwrap_or(false))
            .collect();
        let kept_edges: Vec<serde_json::Value> = source_edges
            .into_iter()
            .filter(|e| {
                let f = e.get("fromNodeId").and_then(|v| v.as_str()).unwrap_or("");
                let t = e.get("toNodeId").and_then(|v| v.as_str()).unwrap_or("");
                !id_set.contains(f) && !id_set.contains(t)
            })
            .collect();
        source_node_count = kept_nodes.len() as i64;
        source_doc["nodes"] = serde_json::Value::Array(kept_nodes);
        source_doc["edges"] = serde_json::Value::Array(kept_edges);
        let source_doc_str = serde_json::to_string(&source_doc)
            .map_err(|e| crate::tr_fmt!("序列化源白板失败: {}", "序列化來源白板失敗: {}", "Failed to serialize source whiteboard: {}", e))?;
        save_board_at(
            db_path,
            &source_rec.id,
            &source_rec.title,
            &source_rec.viewport_json,
            &source_doc_str,
            source_node_count,
            None,
        )?;
    }

    Ok(WhiteboardTransferResult {
        moved_count: picked_nodes.len(),
        target_board_id: saved_target.id,
        target_board_title: saved_target.title,
        source_node_count,
        target_node_count,
    })
}

// ==================== Local Version Snapshots (Time Machine) & Portable Package ====================

const AUTO_SNAPSHOT_INTERVAL_MS: i64 = 5 * 60 * 1000;
const MAX_SNAPSHOTS_PER_BOARD: i64 = 25;
pub const BOARD_PACKAGE_FORMAT: &str = "racoon-board-v1";

fn prune_snapshots_conn(conn: &Connection, board_id: &str) {
    let _ = conn.execute(
        "DELETE FROM whiteboard_snapshots
         WHERE board_id = ?1
           AND id NOT IN (
               SELECT id FROM whiteboard_snapshots
               WHERE board_id = ?1
               ORDER BY created_at DESC
               LIMIT ?2
           )",
        params![board_id, MAX_SNAPSHOTS_PER_BOARD],
    );
}

fn maybe_auto_snapshot_conn(
    conn: &Connection,
    board_id: &str,
    node_count: i64,
    viewport_json: &str,
    doc_json: &str,
    now: i64,
) -> Result<(), String> {
    let latest: Option<(i64, String)> = conn
        .query_row(
            "SELECT created_at, doc_json FROM whiteboard_snapshots
             WHERE board_id = ?1
             ORDER BY created_at DESC
             LIMIT 1",
            params![board_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .ok();

    if let Some((last_ts, last_doc)) = latest {
        if last_doc == doc_json || (now - last_ts) < AUTO_SNAPSHOT_INTERVAL_MS {
            return Ok(());
        }
    }

    let snap_id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO whiteboard_snapshots (id, board_id, label, node_count, viewport_json, doc_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![snap_id, board_id, crate::tr!("自动快照", "自動快照", "Auto Snapshot"), node_count, viewport_json, doc_json, now],
    )
    .map_err(|e| crate::tr_fmt!("写入白板快照失败: {}", "寫入白板快照失敗: {}", "Failed to write whiteboard snapshot: {}", e))?;
    prune_snapshots_conn(conn, board_id);
    Ok(())
}

pub fn list_snapshots(board_id: &str) -> Result<Vec<WhiteboardSnapshotSummary>, String> {
    list_snapshots_at(&default_db_path()?, board_id)
}

pub fn list_snapshots_at(
    db_path: &Path,
    board_id: &str,
) -> Result<Vec<WhiteboardSnapshotSummary>, String> {
    let conn = open_db(db_path)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, board_id, label, node_count, created_at
             FROM whiteboard_snapshots
             WHERE board_id = ?1
             ORDER BY created_at DESC
             LIMIT 30",
        )
        .map_err(|e| crate::tr_fmt!("查询历史快照失败: {}", "查詢歷史快照失敗: {}", "Failed to query snapshots: {}", e))?;
    let rows = stmt
        .query_map(params![board_id], |row| {
            Ok(WhiteboardSnapshotSummary {
                id: row.get(0)?,
                board_id: row.get(1)?,
                label: row.get(2)?,
                node_count: row.get(3)?,
                created_at: row.get(4)?,
            })
        })
        .map_err(|e| crate::tr_fmt!("读取历史快照失败: {}", "讀取歷史快照失敗: {}", "Failed to read snapshots: {}", e))?;
    let mut out = Vec::new();
    for item in rows {
        out.push(item.map_err(|e| crate::tr_fmt!("解析历史快照失败: {}", "解析歷史快照失敗: {}", "Failed to parse snapshots: {}", e))?);
    }
    Ok(out)
}

pub fn create_snapshot(
    board_id: &str,
    label: Option<String>,
) -> Result<WhiteboardSnapshotSummary, String> {
    let res = create_snapshot_at(&default_db_path()?, board_id, label)?;
    crate::services::backup::mark_local_data_mutated();
    crate::services::cloud_sync::scheduler::notify_local_change();
    Ok(res)
}

pub fn create_snapshot_at(
    db_path: &Path,
    board_id: &str,
    label: Option<String>,
) -> Result<WhiteboardSnapshotSummary, String> {
    let rec = get_board_at(db_path, board_id)?;
    let conn = open_db(db_path)?;
    let snap_id = Uuid::new_v4().to_string();
    let now = now_ms();
    let clean_label = label
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| crate::tr!("手动快照", "手動快照", "Manual Snapshot").to_string());

    conn.execute(
        "INSERT INTO whiteboard_snapshots (id, board_id, label, node_count, viewport_json, doc_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            snap_id,
            board_id,
            clean_label,
            rec.node_count,
            rec.viewport_json,
            rec.doc_json,
            now
        ],
    )
    .map_err(|e| crate::tr_fmt!("创建白板快照失败: {}", "建立白板快照失敗: {}", "Failed to create whiteboard snapshot: {}", e))?;
    prune_snapshots_conn(&conn, board_id);

    Ok(WhiteboardSnapshotSummary {
        id: snap_id,
        board_id: board_id.to_string(),
        label: clean_label,
        node_count: rec.node_count,
        created_at: now,
    })
}

pub fn restore_snapshot(board_id: &str, snapshot_id: &str) -> Result<WhiteboardRecord, String> {
    let res = restore_snapshot_at(&default_db_path()?, board_id, snapshot_id)?;
    crate::services::backup::mark_local_data_mutated();
    crate::services::cloud_sync::scheduler::notify_local_change();
    Ok(res)
}

pub fn restore_snapshot_at(
    db_path: &Path,
    board_id: &str,
    snapshot_id: &str,
) -> Result<WhiteboardRecord, String> {
    let current = get_board_at(db_path, board_id)?;
    let conn = open_db(db_path)?;
    let (node_count, viewport_json, doc_json): (i64, String, String) = conn
        .query_row(
            "SELECT node_count, viewport_json, doc_json
             FROM whiteboard_snapshots
             WHERE id = ?1 AND board_id = ?2",
            params![snapshot_id, board_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .map_err(|e| crate::tr_fmt!("未找到对应历史快照: {}", "找不到對應歷史快照: {}", "Snapshot not found: {}", e))?;

    // Lossless safeguard: snapshot current board right before restoring
    if current.doc_json != doc_json {
        let backup_id = Uuid::new_v4().to_string();
        let backup_ts = now_ms();
        let _ = conn.execute(
            "INSERT INTO whiteboard_snapshots (id, board_id, label, node_count, viewport_json, doc_json, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                backup_id,
                board_id,
                crate::tr!("恢复前备份", "復原前備份", "Pre-restore Backup"),
                current.node_count,
                current.viewport_json,
                current.doc_json,
                backup_ts
            ],
        );
        prune_snapshots_conn(&conn, board_id);
    }

    let now = now_ms();
    conn.execute(
        "UPDATE whiteboard
         SET viewport_json = ?2, doc_json = ?3, node_count = ?4, updated_at = ?5
         WHERE id = ?1",
        params![board_id, viewport_json, doc_json, node_count, now],
    )
    .map_err(|e| crate::tr_fmt!("恢复历史快照失败: {}", "復原歷史快照失敗: {}", "Failed to restore snapshot: {}", e))?;

    get_board_at(db_path, board_id)
}

pub fn export_board_package(
    board_id: &str,
    file_path: &Path,
) -> Result<WhiteboardExportPackageResult, String> {
    export_board_package_at(&default_db_path()?, &default_assets_dir()?, board_id, file_path)
}

pub fn export_board_package_at(
    db_path: &Path,
    assets_dir: &Path,
    board_id: &str,
    file_path: &Path,
) -> Result<WhiteboardExportPackageResult, String> {
    let rec = get_board_at(db_path, board_id)?;
    let mut referenced = std::collections::HashSet::<String>::new();
    if let Ok(val) = serde_json::from_str::<serde_json::Value>(&rec.doc_json) {
        collect_asset_ids(&val, &mut referenced);
    }

    let mut assets = Vec::new();
    for aid in referenced {
        if let Ok(data) = read_asset_at(assets_dir, &aid) {
            assets.push(WhiteboardPackageAsset {
                asset_id: data.asset_id,
                mime: data.mime,
                base64: data.base64,
            });
        }
    }

    let pkg = WhiteboardExportPackage {
        format: BOARD_PACKAGE_FORMAT.to_string(),
        exported_at: now_ms(),
        title: rec.title,
        viewport_json: rec.viewport_json,
        doc_json: rec.doc_json,
        assets,
    };

    let bytes =
        serde_json::to_vec_pretty(&pkg).map_err(|e| crate::tr_fmt!("序列化看板备份包失败: {}", "序列化白板備份套件失敗: {}", "Failed to serialize board package: {}", e))?;
    if let Some(parent) = file_path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    fs::write(file_path, &bytes).map_err(|e| crate::tr_fmt!("写入看板备份包失败: {}", "寫入白板備份套件失敗: {}", "Failed to write board package: {}", e))?;

    Ok(WhiteboardExportPackageResult {
        saved_path: file_path.to_string_lossy().into_owned(),
        asset_count: pkg.assets.len(),
        byte_size: bytes.len(),
    })
}

pub fn import_board_package(file_path: &Path) -> Result<(WhiteboardRecord, Vec<String>), String> {
    import_board_package_at(&default_db_path()?, &default_assets_dir()?, file_path)
}

pub fn import_board_package_at(
    db_path: &Path,
    assets_dir: &Path,
    file_path: &Path,
) -> Result<(WhiteboardRecord, Vec<String>), String> {
    let raw = fs::read(file_path).map_err(|e| crate::tr_fmt!("读取看板备份包失败: {}", "讀取白板備份套件失敗: {}", "Failed to read board package: {}", e))?;
    let pkg: WhiteboardExportPackage =
        serde_json::from_slice(&raw).map_err(|e| crate::tr_fmt!("看板备份包格式无效: {}", "白板備份套件格式無效: {}", "Invalid board package format: {}", e))?;
    if pkg.format != BOARD_PACKAGE_FORMAT {
        return Err(crate::tr_fmt!("不支持的看板备份格式: {}", "不支援的白板備份格式: {}", "Unsupported board package format: {}", pkg.format));
    }

    let mut imported_assets = Vec::new();
    for asset in &pkg.assets {
        let ext = asset
            .asset_id
            .rsplit_once('.')
            .map(|(_, e)| e)
            .unwrap_or("png");
        if let Ok(meta) = save_asset_at(assets_dir, &asset.base64, ext) {
            imported_assets.push(meta.asset_id);
        }
    }

    let doc_val: serde_json::Value = serde_json::from_str(&pkg.doc_json)
        .map_err(|e| crate::tr_fmt!("备份包内白板文档损坏: {}", "備份套件內白板文件損毀: {}", "Corrupted whiteboard document in package: {}", e))?;
    let node_count = doc_val
        .get("nodes")
        .and_then(|v| v.as_array())
        .map(|a| a.len() as i64)
        .unwrap_or(0);

    let title = if pkg.title.trim().is_empty() {
        crate::tr!("导入的白板", "匯入的白板", "Imported Whiteboard").to_string()
    } else {
        pkg.title.trim().to_string()
    };

    let created = create_board_at(db_path, Some(title.clone()))?;
    save_board_at(
        db_path,
        &created.id,
        &title,
        &pkg.viewport_json,
        &pkg.doc_json,
        node_count,
        Some(""),
    )?;
    let record = get_board_at(db_path, &created.id)?;
    Ok((record, imported_assets))
}

// ==================== Cloud Sync Reconciliation Helpers ====================

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WhiteboardSyncOutcome {
    Applied,
    ConflictCopyCreated,
    Unchanged,
    SkippedLocalNewer,
}

pub fn list_all_board_records() -> Result<Vec<WhiteboardRecord>, String> {
    list_all_board_records_at(&default_db_path()?)
}

pub fn list_all_board_records_at(db_path: &Path) -> Result<Vec<WhiteboardRecord>, String> {
    let conn = open_db(db_path)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, title, kind, pinned, node_count, thumbnail, viewport_json, doc_json, created_at, updated_at
             FROM whiteboard
             ORDER BY pinned DESC, updated_at DESC",
        )
        .map_err(|e| crate::tr_fmt!("查询全部白板记录失败: {}", "查詢全部白板紀錄失敗: {}", "Failed to query all whiteboards: {}", e))?;
    let rows = stmt
        .query_map([], |row| {
            Ok(WhiteboardRecord {
                id: row.get(0)?,
                title: row.get(1)?,
                kind: row.get(2)?,
                pinned: row.get::<_, i64>(3)? != 0,
                node_count: row.get(4)?,
                thumbnail: row.get(5)?,
                viewport_json: row.get(6)?,
                doc_json: row.get(7)?,
                created_at: row.get(8)?,
                updated_at: row.get(9)?,
            })
        })
        .map_err(|e| crate::tr_fmt!("读取全部白板记录失败: {}", "讀取全部白板紀錄失敗: {}", "Failed to read all whiteboards: {}", e))?;
    let mut out = Vec::new();
    for r in rows {
        if let Ok(rec) = r {
            out.push(rec);
        }
    }
    Ok(out)
}

fn insert_whiteboard_conflict_copy_conn(conn: &Connection, rec: &WhiteboardRecord) {
    let suffix = chrono::Local::now().format("%m-%d %H:%M").to_string();
    let base_title = if rec.title.trim().is_empty() {
        crate::tr!("未命名白板", "未命名白板", "Untitled Whiteboard")
    } else {
        rec.title.trim()
    };
    let copy_title = crate::tr_fmt!("{}（冲突副本 {}）", "{}（衝突副本 {}）", "{} (Conflict Copy {})", base_title, suffix);
    let new_id = Uuid::new_v4().to_string();
    let now = now_ms();
    let _ = conn.execute(
        "INSERT INTO whiteboard (id, title, kind, pinned, node_count, thumbnail, viewport_json, doc_json, created_at, updated_at)
         VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            new_id,
            copy_title,
            BOARD_KIND_NORMAL,
            rec.node_count,
            rec.thumbnail,
            rec.viewport_json,
            rec.doc_json,
            rec.created_at.max(1),
            now,
        ],
    );
}

fn canonicalize_json_value(v: &Value) -> Value {
    match v {
        Value::Object(map) => {
            let mut sorted: std::collections::BTreeMap<&str, Value> = std::collections::BTreeMap::new();
            for (k, val) in map {
                sorted.insert(k.as_str(), canonicalize_json_value(val));
            }
            let mut out = serde_json::Map::new();
            for (k, val) in sorted {
                out.insert(k.to_string(), val);
            }
            Value::Object(out)
        }
        Value::Array(arr) => Value::Array(arr.iter().map(canonicalize_json_value).collect()),
        other => other.clone(),
    }
}

fn normalize_board_kind(kind: &str, id: &str) -> &'static str {
    if id == QUICK_STICKY_BOARD_ID || kind.trim() == BOARD_KIND_QUICK_STICKY {
        BOARD_KIND_QUICK_STICKY
    } else {
        BOARD_KIND_NORMAL
    }
}

fn canonicalize_doc_for_hash(doc_json: &str) -> Value {
    let Ok(val) = serde_json::from_str::<Value>(doc_json) else {
        return Value::String(doc_json.to_string());
    };
    let Some(obj) = val.as_object() else {
        return canonicalize_json_value(&val);
    };
    let sort_by_id = |key: &str| -> Vec<Value> {
        let mut items: Vec<Value> = obj
            .get(key)
            .and_then(Value::as_array)
            .map(|a| a.iter().map(canonicalize_json_value).collect())
            .unwrap_or_default();
        items.sort_by(|a, b| {
            let ia = a.get("id").and_then(Value::as_str).unwrap_or("");
            let ib = b.get("id").and_then(Value::as_str).unwrap_or("");
            ia.cmp(ib)
        });
        items
    };
    let show_grid = obj
        .get("settings")
        .and_then(|s| s.get("showGrid"))
        .and_then(Value::as_bool)
        .unwrap_or(true);
    serde_json::json!({
        "version": 1,
        "nodes": sort_by_id("nodes"),
        "edges": sort_by_id("edges"),
        "strokes": sort_by_id("strokes"),
        "settings": { "showGrid": show_grid },
    })
}

/// Canonical semantic fingerprint of a whiteboard (excludes volatile `thumbnail`, `viewport_json`,
/// `updated_at`, and JSON key ordering so Desktop thumbnailing / panning or Web JSON formatting
/// NEVER triggers false conflict copies!).
pub fn canonical_whiteboard_fingerprint(rec: &WhiteboardRecord) -> String {
    let canonical = serde_json::json!({
        "id": rec.id,
        "title": rec.title.trim(),
        "kind": normalize_board_kind(&rec.kind, &rec.id),
        "pinned": rec.pinned,
        "doc": canonicalize_doc_for_hash(&rec.doc_json),
    });
    let bytes = serde_json::to_vec(&canonical).unwrap_or_default();
    let digest = Sha256::digest(&bytes);
    hex::encode(digest)
}

/// Lossless ID-level merge for concurrent offline/D1 whiteboard edits:
/// keeps all unique nodes, edges, and strokes from BOTH local and remote; on same-ID
/// collision, the newer side wins. Eliminates spurious conflict copies!
pub fn merge_whiteboard_docs(
    local_json: &str,
    remote_json: &str,
    remote_is_newer: bool,
) -> Option<(String, i64)> {
    let local_val = serde_json::from_str::<Value>(local_json).ok()?;
    let remote_val = serde_json::from_str::<Value>(remote_json).ok()?;
    let local_obj = local_val.as_object()?;
    let remote_obj = remote_val.as_object()?;

    let merge_by_id = |key: &str| -> Vec<Value> {
        let mut map: std::collections::BTreeMap<String, Value> = std::collections::BTreeMap::new();
        let (first, second) = if remote_is_newer {
            (local_obj, remote_obj)
        } else {
            (remote_obj, local_obj)
        };
        if let Some(arr) = first.get(key).and_then(Value::as_array) {
            for item in arr {
                if let Some(id) = item.get("id").and_then(Value::as_str).filter(|s| !s.is_empty()) {
                    map.insert(id.to_string(), item.clone());
                }
            }
        }
        if let Some(arr) = second.get(key).and_then(Value::as_array) {
            for item in arr {
                if let Some(id) = item.get("id").and_then(Value::as_str).filter(|s| !s.is_empty()) {
                    map.insert(id.to_string(), item.clone());
                }
            }
        }
        map.into_values().collect()
    };

    let mut nodes = merge_by_id("nodes");
    nodes.sort_by(|a, b| {
        let za = a.get("zIndex").and_then(Value::as_i64).unwrap_or(0);
        let zb = b.get("zIndex").and_then(Value::as_i64).unwrap_or(0);
        let ia = a.get("id").and_then(Value::as_str).unwrap_or("");
        let ib = b.get("id").and_then(Value::as_str).unwrap_or("");
        za.cmp(&zb).then_with(|| ia.cmp(ib))
    });
    let edges = merge_by_id("edges");
    let strokes = merge_by_id("strokes");

    let primary_obj = if remote_is_newer { remote_obj } else { local_obj };
    let show_grid = primary_obj
        .get("settings")
        .and_then(|s| s.get("showGrid"))
        .and_then(Value::as_bool)
        .unwrap_or(true);

    let node_count = nodes.len() as i64;
    let merged = serde_json::json!({
        "version": 1,
        "nodes": nodes,
        "edges": edges,
        "strokes": strokes,
        "settings": { "showGrid": show_grid },
    });
    let merged_str = serde_json::to_string(&merged).ok()?;
    Some((merged_str, node_count))
}

pub fn upsert_synced_board(
    rec: WhiteboardRecord,
    local_modified: bool,
) -> Result<WhiteboardSyncOutcome, String> {
    upsert_synced_board_at(&default_db_path()?, rec, local_modified)
}

pub fn upsert_synced_board_at(
    db_path: &Path,
    rec: WhiteboardRecord,
    local_modified: bool,
) -> Result<WhiteboardSyncOutcome, String> {
    let conn = open_db(db_path)?;
    let existing = get_board_at(db_path, &rec.id).ok();
    match existing {
        None => {
            conn.execute(
                "INSERT INTO whiteboard (id, title, kind, pinned, node_count, thumbnail, viewport_json, doc_json, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    rec.id,
                    rec.title,
                    normalize_board_kind(&rec.kind, &rec.id),
                    if rec.pinned { 1i64 } else { 0i64 },
                    rec.node_count,
                    rec.thumbnail,
                    rec.viewport_json,
                    rec.doc_json,
                    rec.created_at.max(1),
                    rec.updated_at.max(1),
                ],
            )
            .map_err(|e| crate::tr_fmt!("写入云同步白板失败: {}", "寫入雲端同步白板失敗: {}", "Failed to write synced whiteboard: {}", e))?;
            Ok(WhiteboardSyncOutcome::Applied)
        }
        Some(local) => {
            let local_fp = canonical_whiteboard_fingerprint(&local);
            let remote_fp = canonical_whiteboard_fingerprint(&rec);
            if local_fp == remote_fp {
                if !rec.thumbnail.is_empty()
                    && rec.thumbnail != local.thumbnail
                    && rec.updated_at >= local.updated_at
                {
                    conn.execute(
                        "UPDATE whiteboard SET thumbnail = ?2 WHERE id = ?1",
                        params![rec.id, rec.thumbnail],
                    )
                    .map_err(|e| crate::tr_fmt!("更新云同步白板缩略图失败: {}", "更新雲端同步白板縮圖失敗: {}", "Failed to update synced whiteboard thumbnail: {}", e))?;
                    return Ok(WhiteboardSyncOutcome::Applied);
                }
                return Ok(WhiteboardSyncOutcome::Unchanged);
            }

            let local_doc_canon = canonicalize_doc_for_hash(&local.doc_json);
            let remote_doc_canon = canonicalize_doc_for_hash(&rec.doc_json);
            let docs_differ = local_doc_canon != remote_doc_canon;
            let remote_is_newer = rec.updated_at >= local.updated_at;

            if local_modified && docs_differ {
                if let Some((merged_doc_json, merged_node_count)) =
                    merge_whiteboard_docs(&local.doc_json, &rec.doc_json, remote_is_newer)
                {
                    let merged_title = if remote_is_newer && !rec.title.trim().is_empty() {
                        rec.title.as_str()
                    } else {
                        local.title.as_str()
                    };
                    let merged_pinned = if remote_is_newer { rec.pinned } else { local.pinned };
                    let merged_updated_at = local.updated_at.max(rec.updated_at) + 1;
                    let merged_thumb = if !rec.thumbnail.is_empty() && remote_is_newer {
                        rec.thumbnail.as_str()
                    } else {
                        local.thumbnail.as_str()
                    };
                    conn.execute(
                        "UPDATE whiteboard
                         SET title = ?2, kind = ?3, pinned = ?4, node_count = ?5, thumbnail = ?6,
                             doc_json = ?7, updated_at = ?8
                         WHERE id = ?1",
                        params![
                            rec.id,
                            merged_title,
                            normalize_board_kind(&rec.kind, &rec.id),
                            if merged_pinned { 1i64 } else { 0i64 },
                            merged_node_count,
                            merged_thumb,
                            merged_doc_json,
                            merged_updated_at,
                        ],
                    )
                    .map_err(|e| crate::tr_fmt!("合并云同步白板失败: {}", "合併雲端同步白板失敗: {}", "Failed to merge synced whiteboard: {}", e))?;
                    return Ok(WhiteboardSyncOutcome::Applied);
                }

                // Fallback only if JSON is genuinely unparseable
                if remote_is_newer {
                    insert_whiteboard_conflict_copy_conn(&conn, &local);
                } else {
                    insert_whiteboard_conflict_copy_conn(&conn, &rec);
                    return Ok(WhiteboardSyncOutcome::SkippedLocalNewer);
                }
            }

            if remote_is_newer {
                conn.execute(
                    "UPDATE whiteboard
                     SET title = ?2, kind = ?3, pinned = ?4, node_count = ?5, thumbnail = ?6,
                         viewport_json = ?7, doc_json = ?8, updated_at = ?9
                     WHERE id = ?1",
                    params![
                        rec.id,
                        rec.title,
                        normalize_board_kind(&rec.kind, &rec.id),
                        if rec.pinned { 1i64 } else { 0i64 },
                        rec.node_count,
                        if rec.thumbnail.is_empty() && !docs_differ && !local.thumbnail.is_empty() {
                            local.thumbnail.as_str()
                        } else {
                            rec.thumbnail.as_str()
                        },
                        if local.viewport_json != DEFAULT_VIEWPORT_JSON {
                            local.viewport_json.as_str()
                        } else {
                            rec.viewport_json.as_str()
                        },
                        rec.doc_json,
                        rec.updated_at.max(1),
                    ],
                )
                .map_err(|e| crate::tr_fmt!("更新云同步白板失败: {}", "更新雲端同步白板失敗: {}", "Failed to update synced whiteboard: {}", e))?;
                Ok(if local_modified && docs_differ {
                    WhiteboardSyncOutcome::ConflictCopyCreated
                } else {
                    WhiteboardSyncOutcome::Applied
                })
            } else {
                Ok(WhiteboardSyncOutcome::SkippedLocalNewer)
            }
        }
    }
}

pub fn delete_synced_board(
    id: &str,
    remote_updated_at: i64,
    local_modified: bool,
) -> Result<WhiteboardSyncOutcome, String> {
    delete_synced_board_at(&default_db_path()?, id, remote_updated_at, local_modified)
}

pub fn delete_synced_board_at(
    db_path: &Path,
    id: &str,
    remote_updated_at: i64,
    local_modified: bool,
) -> Result<WhiteboardSyncOutcome, String> {
    if id == QUICK_STICKY_BOARD_ID {
        return Ok(WhiteboardSyncOutcome::SkippedLocalNewer);
    }
    let Ok(local) = get_board_at(db_path, id) else {
        return Ok(WhiteboardSyncOutcome::Unchanged);
    };
    // Modify wins over delete when local was edited more recently than remote deletion
    if local_modified && remote_updated_at > 0 && local.updated_at > remote_updated_at {
        return Ok(WhiteboardSyncOutcome::SkippedLocalNewer);
    }
    delete_board_at(db_path, id)?;
    Ok(WhiteboardSyncOutcome::Applied)
}

pub fn list_all_snapshots_for_sync() -> Result<Vec<WhiteboardSnapshotSyncRecord>, String> {
    list_all_snapshots_for_sync_at(&default_db_path()?)
}

pub fn list_all_snapshots_for_sync_at(
    db_path: &Path,
) -> Result<Vec<WhiteboardSnapshotSyncRecord>, String> {
    let conn = open_db(db_path)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, board_id, label, node_count, viewport_json, doc_json, created_at
             FROM whiteboard_snapshots
             ORDER BY created_at DESC",
        )
        .map_err(|e| crate::tr_fmt!("查询全部白板快照失败: {}", "查詢全部白板快照失敗: {}", "Failed to query all whiteboard snapshots: {}", e))?;
    let rows = stmt
        .query_map([], |row| {
            Ok(WhiteboardSnapshotSyncRecord {
                id: row.get(0)?,
                board_id: row.get(1)?,
                label: row.get(2)?,
                node_count: row.get(3)?,
                viewport_json: row.get(4)?,
                doc_json: row.get(5)?,
                created_at: row.get(6)?,
            })
        })
        .map_err(|e| crate::tr_fmt!("读取全部白板快照失败: {}", "讀取全部白板快照失敗: {}", "Failed to read all whiteboard snapshots: {}", e))?;
    let mut out = Vec::new();
    for r in rows {
        if let Ok(rec) = r {
            out.push(rec);
        }
    }
    Ok(out)
}

pub fn upsert_synced_snapshot(snap: WhiteboardSnapshotSyncRecord) -> Result<bool, String> {
    upsert_synced_snapshot_at(&default_db_path()?, snap)
}

pub fn upsert_synced_snapshot_at(
    db_path: &Path,
    snap: WhiteboardSnapshotSyncRecord,
) -> Result<bool, String> {
    let id = snap.id.trim().to_string();
    let board_id = snap.board_id.trim().to_string();
    if id.is_empty() || board_id.is_empty() {
        return Ok(false);
    }
    let viewport_json = if snap.viewport_json.trim().is_empty() {
        DEFAULT_VIEWPORT_JSON.to_string()
    } else {
        snap.viewport_json
    };
    let doc_json = if snap.doc_json.trim().is_empty() {
        DEFAULT_DOC_JSON.to_string()
    } else {
        snap.doc_json
    };
    let created_at = snap.created_at.max(1);

    let conn = open_db(db_path)?;
    let existing: Option<WhiteboardSnapshotSyncRecord> = conn
        .query_row(
            "SELECT id, board_id, label, node_count, viewport_json, doc_json, created_at
             FROM whiteboard_snapshots
             WHERE id = ?1",
            params![id],
            |row| {
                Ok(WhiteboardSnapshotSyncRecord {
                    id: row.get(0)?,
                    board_id: row.get(1)?,
                    label: row.get(2)?,
                    node_count: row.get(3)?,
                    viewport_json: row.get(4)?,
                    doc_json: row.get(5)?,
                    created_at: row.get(6)?,
                })
            },
        )
        .ok();

    match existing {
        None => {
            conn.execute(
                "INSERT INTO whiteboard_snapshots (id, board_id, label, node_count, viewport_json, doc_json, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    id,
                    board_id,
                    snap.label,
                    snap.node_count,
                    viewport_json,
                    doc_json,
                    created_at
                ],
            )
            .map_err(|e| crate::tr_fmt!("写入云同步白板快照失败: {}", "寫入雲端同步白板快照失敗: {}", "Failed to write synced whiteboard snapshot: {}", e))?;
            Ok(true)
        }
        Some(local) => {
            let same = local.board_id == board_id
                && local.label == snap.label
                && local.node_count == snap.node_count
                && local.viewport_json == viewport_json
                && local.doc_json == doc_json
                && local.created_at == created_at;
            if same || created_at < local.created_at {
                return Ok(false);
            }
            conn.execute(
                "UPDATE whiteboard_snapshots
                 SET board_id = ?2, label = ?3, node_count = ?4, viewport_json = ?5, doc_json = ?6, created_at = ?7
                 WHERE id = ?1",
                params![
                    id,
                    board_id,
                    snap.label,
                    snap.node_count,
                    viewport_json,
                    doc_json,
                    created_at
                ],
            )
            .map_err(|e| crate::tr_fmt!("更新云同步白板快照失败: {}", "更新雲端同步白板快照失敗: {}", "Failed to update synced whiteboard snapshot: {}", e))?;
            Ok(true)
        }
    }
}

pub fn delete_synced_snapshot(id: &str) -> Result<bool, String> {
    delete_synced_snapshot_at(&default_db_path()?, id)
}

pub fn delete_synced_snapshot_at(db_path: &Path, id: &str) -> Result<bool, String> {
    if id.trim().is_empty() {
        return Ok(false);
    }
    let conn = open_db(db_path)?;
    let affected = conn
        .execute("DELETE FROM whiteboard_snapshots WHERE id = ?1", params![id])
        .map_err(|e| crate::tr_fmt!("删除云同步白板快照失败: {}", "刪除雲端同步白板快照失敗: {}", "Failed to delete synced whiteboard snapshot: {}", e))?;
    Ok(affected > 0)
}

pub fn list_all_snapshot_doc_jsons() -> Result<Vec<String>, String> {
    list_all_snapshot_doc_jsons_at(&default_db_path()?)
}

pub fn list_all_snapshot_doc_jsons_at(db_path: &Path) -> Result<Vec<String>, String> {
    let conn = open_db(db_path)?;
    let mut stmt = conn
        .prepare("SELECT doc_json FROM whiteboard_snapshots")
        .map_err(|e| crate::tr_fmt!("查询白板快照文档失败: {}", "查詢白板快照文件失敗: {}", "Failed to query whiteboard snapshot documents: {}", e))?;
    let rows = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| crate::tr_fmt!("读取白板快照文档失败: {}", "讀取白板快照文件失敗: {}", "Failed to read whiteboard snapshot documents: {}", e))?;
    let mut out = Vec::new();
    for r in rows {
        if let Ok(doc) = r {
            out.push(doc);
        }
    }
    Ok(out)
}

pub fn list_local_asset_ids() -> Result<Vec<String>, String> {
    let dir = default_assets_dir()?;
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    for entry in fs::read_dir(&dir).map_err(|e| crate::tr_fmt!("读取白板附件目录失败: {}", "讀取白板附件目錄失敗: {}", "Failed to read whiteboard attachment directory: {}", e))?.flatten() {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        if let Some(name) = p.file_name().and_then(|s| s.to_str()) {
            if is_safe_asset_id(name) && !name.starts_with('.') {
                out.push(name.to_string());
            }
        }
    }
    out.sort();
    Ok(out)
}

pub fn list_local_asset_files_with_meta() -> Result<Vec<(String, u64, u64)>, String> {
    list_local_asset_files_with_meta_at(&default_assets_dir()?)
}

pub fn list_local_asset_files_with_meta_at(dir: &Path) -> Result<Vec<(String, u64, u64)>, String> {
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    for entry in fs::read_dir(dir)
        .map_err(|e| crate::tr_fmt!("读取白板附件目录失败: {}", "讀取白板附件目錄失敗: {}", "Failed to read whiteboard attachment directory: {}", e))?
        .flatten()
    {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let Some(name) = p.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        if !is_safe_asset_id(name) || name.starts_with('.') || name.contains(".tmp-") {
            continue;
        }
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let size_bytes = meta.len();
        let modified_ms = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        out.push((name.to_string(), size_bytes, modified_ms));
    }
    out.sort_by(|a, b| a.0.cmp(&b.0));
    Ok(out)
}

pub fn delete_local_asset_file(asset_id: &str) -> Result<u64, String> {
    let freed = delete_local_asset_file_at(&default_assets_dir()?, asset_id)?;
    if let Ok(db_path) = default_db_path() {
        if let Ok(conn) = open_db(&db_path) {
            let _ = conn.execute(
                "DELETE FROM whiteboard_ocr_cache WHERE asset_id = ?1",
                params![asset_id],
            );
        }
    }
    Ok(freed)
}

pub fn delete_local_asset_file_at(dir: &Path, asset_id: &str) -> Result<u64, String> {
    if !is_safe_asset_id(asset_id) || asset_id.starts_with('.') {
        return Err(crate::tr!("非法的白板资源 ID", "無效的白板資源 ID", "Invalid whiteboard asset ID").to_string());
    }
    let path = dir.join(asset_id);
    if !path.exists() {
        return Ok(0);
    }
    if !path.is_file() {
        return Err(crate::tr!("目标白板资源不是普通文件", "目標白板資源不是一般檔案", "Target whiteboard asset is not a regular file").to_string());
    }
    let size = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
    fs::remove_file(&path).map_err(|e| crate::tr_fmt!("删除本地白板资源失败: {}", "刪除本機白板資源失敗: {}", "Failed to delete local whiteboard asset: {}", e))?;
    Ok(size)
}

pub fn mime_for_asset_id(asset_id: &str) -> &'static str {
    let ext = Path::new(asset_id)
        .extension()
        .and_then(|s| s.to_str())
        .map(sanitize_ext)
        .unwrap_or("png");
    mime_for_ext(ext)
}

pub fn read_asset_raw_bytes(asset_id: &str) -> Result<Vec<u8>, String> {
    if !is_safe_asset_id(asset_id) {
        return Err(crate::tr!("非法的白板资源 ID", "無效的白板資源 ID", "Invalid whiteboard asset ID").to_string());
    }
    let dir = default_assets_dir()?;
    crate::services::app_db::read_asset_bytes(&dir, asset_id)
}

pub fn write_synced_asset_raw_bytes(asset_id: &str, raw_bytes: &[u8]) -> Result<(), String> {
    if !is_safe_asset_id(asset_id) {
        return Err(crate::tr!("非法的白板资源 ID", "無效的白板資源 ID", "Invalid whiteboard asset ID").to_string());
    }
    if raw_bytes.is_empty() {
        return Err(crate::tr!("白板附件内容为空", "白板附件內容為空", "Whiteboard attachment content is empty").to_string());
    }
    let dir = default_assets_dir()?;
    fs::create_dir_all(&dir).map_err(|e| crate::tr_fmt!("创建白板附件目录失败: {}", "建立白板附件目錄失敗: {}", "Failed to create whiteboard attachment directory: {}", e))?;
    if !dir.join(asset_id).exists() {
        crate::services::app_db::write_asset_bytes(&dir, asset_id, raw_bytes)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn whiteboard_crud_and_asset_dedup_roundtrip() {
        let root = std::env::temp_dir().join(format!("racoon-wb-test-{}", Uuid::new_v4()));
        let db_path = root.join("database.sqlite3");
        let assets_dir = root.join("whiteboard_assets");

        let b1 = create_board_at(&db_path, Some("方案构思".into())).unwrap();
        assert_eq!(b1.title, "方案构思");
        assert_eq!(b1.node_count, 0);

        // Save two assets: one referenced, one orphan
        let sample_png = BASE64.encode(b"\x89PNG\r\n\x1a\nfake-png-bytes");
        let orphan_png = BASE64.encode(b"\x89PNG\r\n\x1a\norphan-bytes-to-gc");
        let a1 = save_asset_at(&assets_dir, &sample_png, "png").unwrap();
        let a2 = save_asset_at(
            &assets_dir,
            &format!("data:image/png;base64,{}", sample_png),
            "PNG",
        )
        .unwrap();
        assert_eq!(a1.asset_id, a2.asset_id);
        assert_eq!(a1.mime, "image/png");

        let orphan = save_asset_at(&assets_dir, &orphan_png, "png").unwrap();
        assert_ne!(orphan.asset_id, a1.asset_id);

        let doc_with_asset = format!(
            r#"{{"version":1,"nodes":[{{"id":"n1","type":"image","data":{{"assetId":"{}"}}}}],"edges":[],"strokes":[]}}"#,
            a1.asset_id
        );
        let saved = save_board_at(
            &db_path,
            &b1.id,
            "方案构思 v2",
            r#"{"x":120,"y":-40,"zoom":1.2}"#,
            &doc_with_asset,
            1,
            Some("data:image/png;base64,thumb"),
        )
        .unwrap();
        assert_eq!(saved.title, "方案构思 v2");
        assert_eq!(saved.node_count, 1);
        assert_eq!(saved.thumbnail, "data:image/png;base64,thumb");

        let pinned = set_pinned_at(&db_path, &b1.id, true).unwrap();
        assert!(pinned.pinned);

        let dup = duplicate_board_at(&db_path, &b1.id).unwrap();
        assert_eq!(dup.title, "方案构思 v2 副本");
        assert_eq!(dup.node_count, 1);
        assert!(!dup.pinned);

        let list = list_boards_at(&db_path).unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].id, b1.id); // pinned first

        let read_back = read_asset_at(&assets_dir, &a1.asset_id).unwrap();
        assert_eq!(read_back.base64, sample_png);
        assert!(read_asset_at(&assets_dir, "../secret").is_err());

        // GC should remove only the orphan asset and keep referenced a1
        let gc = gc_orphan_assets_at(&db_path, &assets_dir).unwrap();
        assert_eq!(gc.scanned, 2);
        assert_eq!(gc.removed, 1);
        assert!(gc.freed_bytes > 0);
        assert!(read_asset_at(&assets_dir, &a1.asset_id).is_ok());
        assert!(read_asset_at(&assets_dir, &orphan.asset_id).is_err());

        delete_board_at(&db_path, &dup.id).unwrap();
        assert_eq!(list_boards_at(&db_path).unwrap().len(), 1);

        // Quick-sticky dedicated board + masonry layout + update + delete
        let qs_board = ensure_quick_sticky_board_at(&db_path).unwrap();
        assert_eq!(qs_board.id, QUICK_STICKY_BOARD_ID);
        assert_eq!(qs_board.kind, BOARD_KIND_QUICK_STICKY);
        assert!(delete_board_at(&db_path, QUICK_STICKY_BOARD_ID).is_err());

        let att = StickyAttachment {
            asset_id: a1.asset_id.clone(),
            name: "screenshot.png".to_string(),
            natural_width: Some(800),
            natural_height: Some(600),
        };
        let vclip = StickyVoiceClip {
            asset_id: "fakevoice123456.m4a".to_string(),
            duration_ms: 4200,
            created_at: 1700000000000,
            engine: Some("apple_speech".to_string()),
        };
        let s1 = upsert_quick_sticky_node_at(
            &db_path,
            "qs-1",
            "第一条随手记",
            "amber",
            15,
            Some(vec![att.clone()]),
            Some(vec![vclip.clone()]),
        )
        .unwrap();
        assert_eq!(s1.node_count, 1);
        let s2 = upsert_quick_sticky_node_at(&db_path, "qs-2", "第二条随手记", "sky", 16, None, None).unwrap();
        assert_eq!(s2.node_count, 2);

        let listed = list_quick_sticky_nodes_at(&db_path).unwrap();
        assert_eq!(listed.len(), 2);
        assert_eq!(listed[0].id, "qs-2");
        assert_eq!(listed[0].title, "第二条随手记");
        assert_eq!(listed[1].attachments.len(), 1);
        assert_eq!(listed[1].attachments[0].asset_id, a1.asset_id);
        assert_eq!(listed[1].voice_clips.len(), 1);
        assert_eq!(listed[1].voice_clips[0].asset_id, vclip.asset_id);

        // Update existing node in place
        let s2_upd = upsert_quick_sticky_node_at(
            &db_path,
            "qs-1",
            "第一条已更新",
            "mint",
            17,
            Some(vec![att]),
            Some(vec![vclip]),
        )
        .unwrap();
        assert_eq!(s2_upd.node_count, 2);
        let n1 = get_quick_sticky_node_at(&db_path, "qs-1").unwrap().unwrap();
        assert_eq!(n1.text, "第一条已更新");
        assert_eq!(n1.color, "mint");
        assert_eq!(n1.font_size, 17);
        assert_eq!(n1.attachments.len(), 1);
        assert_eq!(n1.voice_clips.len(), 1);

        // Verify non-overlapping positions
        let qs_rec = get_board_at(&db_path, QUICK_STICKY_BOARD_ID).unwrap();
        let doc: serde_json::Value = serde_json::from_str(&qs_rec.doc_json).unwrap();
        let arr = doc["nodes"].as_array().unwrap();
        assert_ne!(arr[0]["x"], arr[1]["x"]);

        let s_del = delete_quick_sticky_node_at(&db_path, "qs-1").unwrap();
        assert_eq!(s_del.node_count, 1);
        assert!(get_quick_sticky_node_at(&db_path, "qs-1").unwrap().is_none());

        // OCR cache + global search (matching both text and OCR inside image/sticky attachment)
        upsert_ocr_text_at(&db_path, &a1.asset_id, "Error 502 Bad Gateway 线上排查").unwrap();
        let ocr_hits = search_global_at(&db_path, "502 bad").unwrap();
        assert!(ocr_hits.iter().any(|h| h.match_source == "ocr" && h.board_id == b1.id));
        let text_hits = search_global_at(&db_path, "第二条随手记").unwrap();
        assert!(text_hits.iter().any(|h| h.is_quick_sticky && h.match_source == "text"));

        // Cross-board transfer (move quick sticky node into normal board b1)
        let moved = transfer_nodes_at(
            &db_path,
            QUICK_STICKY_BOARD_ID,
            &b1.id,
            &["qs-2".to_string()],
            true,
        )
        .unwrap();
        assert_eq!(moved.moved_count, 1);
        assert_eq!(moved.source_node_count, 0);
        assert_eq!(moved.target_node_count, 2);

        // Snapshots: create, list, mutate, restore (with automatic pre-restore backup)
        let snap1 = create_snapshot_at(&db_path, &b1.id, Some("里程碑 v1".into())).unwrap();
        let snaps_before = list_snapshots_at(&db_path, &b1.id).unwrap();
        assert!(snaps_before.iter().any(|s| s.id == snap1.id));

        save_board_at(
            &db_path,
            &b1.id,
            "方案构思 v2",
            r#"{"x":0,"y":0,"zoom":1}"#,
            DEFAULT_DOC_JSON,
            0,
            None,
        )
        .unwrap();
        assert_eq!(get_board_at(&db_path, &b1.id).unwrap().node_count, 0);

        let restored = restore_snapshot_at(&db_path, &b1.id, &snap1.id).unwrap();
        assert_eq!(restored.node_count, 2);
        let snaps_after = list_snapshots_at(&db_path, &b1.id).unwrap();
        assert!(snaps_after.iter().any(|s| s.label == "恢复前备份"));

        // Portable .racoon-board export & import round-trip (including embedded assets)
        let pkg_path = root.join("backup.racoon-board");
        let exp = export_board_package_at(&db_path, &assets_dir, &b1.id, &pkg_path).unwrap();
        assert_eq!(exp.asset_count, 1);
        assert!(exp.byte_size > 0);

        let import_root = std::env::temp_dir().join(format!("racoon-wb-imp-{}", Uuid::new_v4()));
        let imp_db = import_root.join("database.sqlite3");
        let imp_assets = import_root.join("whiteboard_assets");
        let (imp_rec, imp_aids) =
            import_board_package_at(&imp_db, &imp_assets, &pkg_path).unwrap();
        assert_eq!(imp_rec.node_count, 2);
        assert_eq!(imp_aids.len(), 1);
        assert!(read_asset_at(&imp_assets, &imp_aids[0]).is_ok());

        let _ = fs::remove_dir_all(&import_root);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn whiteboard_cloud_sync_reconciliation_and_conflict_copy() {
        let root = std::env::temp_dir().join(format!("racoon-wb-sync-{}", Uuid::new_v4()));
        let db_path = root.join("database.sqlite3");

        let remote_new = WhiteboardRecord {
            id: "wb-sync-1".into(),
            title: "架构白板".into(),
            kind: BOARD_KIND_NORMAL.into(),
            pinned: true,
            node_count: 1,
            thumbnail: String::new(),
            viewport_json: DEFAULT_VIEWPORT_JSON.into(),
            doc_json: r#"{"version":1,"nodes":[{"id":"a"}],"edges":[],"strokes":[]}"#.into(),
            created_at: 1000,
            updated_at: 2000,
        };
        assert_eq!(
            upsert_synced_board_at(&db_path, remote_new.clone(), false).unwrap(),
            WhiteboardSyncOutcome::Applied
        );
        // Same content -> Unchanged
        assert_eq!(
            upsert_synced_board_at(&db_path, remote_new.clone(), false).unwrap(),
            WhiteboardSyncOutcome::Unchanged
        );

        // Older remote must NEVER overwrite newer local
        let older_remote = WhiteboardRecord {
            updated_at: 1500,
            doc_json: r#"{"version":1,"nodes":[{"id":"old"}],"edges":[],"strokes":[]}"#.into(),
            ..remote_new.clone()
        };
        assert_eq!(
            upsert_synced_board_at(&db_path, older_remote, false).unwrap(),
            WhiteboardSyncOutcome::SkippedLocalNewer
        );
        assert!(get_board_at(&db_path, "wb-sync-1").unwrap().doc_json.contains("\"a\""));

        // True concurrent dual-side edit -> lossless ID-level merge (ZERO conflict copy!)
        let newer_remote = WhiteboardRecord {
            updated_at: 3000,
            doc_json: r#"{"version":1,"nodes":[{"id":"b"}],"edges":[],"strokes":[{"id":"st_blue","points":[{"x":1,"y":2}]}]}"#.into(),
            ..remote_new.clone()
        };
        assert_eq!(
            upsert_synced_board_at(&db_path, newer_remote, true).unwrap(),
            WhiteboardSyncOutcome::Applied
        );
        let all = list_all_board_records_at(&db_path).unwrap();
        assert_eq!(all.len(), 1);
        let merged = get_board_at(&db_path, "wb-sync-1").unwrap();
        assert!(merged.doc_json.contains("\"a\"") && merged.doc_json.contains("\"b\"") && merged.doc_json.contains("\"st_blue\""));
        assert_eq!(merged.node_count, 2);

        // Canonical fingerprint ignores thumbnail, viewport, updated_at, and JSON key ordering
        let fp_a = canonical_whiteboard_fingerprint(&merged);
        let fp_b = canonical_whiteboard_fingerprint(&WhiteboardRecord {
            thumbnail: "data:image/png;base64,AAAA".into(),
            viewport_json: r#"{"x":999,"y":888,"zoom":0.5}"#.into(),
            updated_at: 999999,
            ..merged.clone()
        });
        assert_eq!(fp_a, fp_b);

        // Modify wins over older remote delete
        assert_eq!(
            delete_synced_board_at(&db_path, "wb-sync-1", 2500, true).unwrap(),
            WhiteboardSyncOutcome::SkippedLocalNewer
        );
        assert!(get_board_at(&db_path, "wb-sync-1").is_ok());

        // Newer remote delete succeeds (but quick sticky board can never be deleted)
        assert_eq!(
            delete_synced_board_at(&db_path, "wb-sync-1", 4000, false).unwrap(),
            WhiteboardSyncOutcome::Applied
        );
        assert!(get_board_at(&db_path, "wb-sync-1").is_err());
        assert_eq!(
            delete_synced_board_at(&db_path, QUICK_STICKY_BOARD_ID, 9999, false).unwrap(),
            WhiteboardSyncOutcome::SkippedLocalNewer
        );

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn whiteboard_snapshot_sync_and_local_asset_file_helpers() {
        let root = std::env::temp_dir().join(format!("racoon-wb-snap-sync-{}", Uuid::new_v4()));
        let db_path = root.join("database.sqlite3");
        let assets_dir = root.join("whiteboard_assets");

        // PWA payload omits viewport_json and includes extra stroke_count -> must deserialize cleanly
        let pwa_json = r#"{
            "id": "wbsnap_1700000000000_abc12",
            "board_id": "wb-1",
            "label": "PWA 初稿",
            "node_count": 2,
            "stroke_count": 5,
            "doc_json": "{\"version\":1,\"nodes\":[{\"id\":\"n1\",\"type\":\"image\",\"data\":{\"assetId\":\"snapimg.png\"}}],\"edges\":[],\"strokes\":[]}",
            "created_at": 1700000000000
        }"#;
        let parsed: WhiteboardSnapshotSyncRecord = serde_json::from_str(pwa_json).unwrap();
        assert_eq!(parsed.id, "wbsnap_1700000000000_abc12");
        assert_eq!(parsed.board_id, "wb-1");
        assert_eq!(parsed.viewport_json, DEFAULT_VIEWPORT_JSON);

        // First upsert inserts -> true
        assert!(upsert_synced_snapshot_at(&db_path, parsed.clone()).unwrap());
        // Identical upsert -> false (no DB change)
        assert!(!upsert_synced_snapshot_at(&db_path, parsed.clone()).unwrap());

        // Older created_at with same id -> ignored (false)
        let older = WhiteboardSnapshotSyncRecord {
            label: "旧标签".into(),
            created_at: 1600000000000,
            ..parsed.clone()
        };
        assert!(!upsert_synced_snapshot_at(&db_path, older).unwrap());

        // Newer / updated content -> replaces (true)
        let updated = WhiteboardSnapshotSyncRecord {
            label: "PWA 定稿".into(),
            created_at: 1700000005000,
            ..parsed.clone()
        };
        assert!(upsert_synced_snapshot_at(&db_path, updated.clone()).unwrap());

        let all = list_all_snapshots_for_sync_at(&db_path).unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].label, "PWA 定稿");
        assert_eq!(all[0].created_at, 1700000005000);

        let docs = list_all_snapshot_doc_jsons_at(&db_path).unwrap();
        assert_eq!(docs.len(), 1);
        assert!(docs[0].contains("snapimg.png"));

        // Delete existing -> true; delete again -> false
        assert!(delete_synced_snapshot_at(&db_path, &parsed.id).unwrap());
        assert!(!delete_synced_snapshot_at(&db_path, &parsed.id).unwrap());
        assert!(list_all_snapshots_for_sync_at(&db_path).unwrap().is_empty());

        // Local asset files listing & safe deletion
        fs::create_dir_all(&assets_dir).unwrap();
        fs::write(assets_dir.join("img_ok.png"), b"1234567890").unwrap();
        fs::write(assets_dir.join(".hidden"), b"nope").unwrap();
        let meta_list = list_local_asset_files_with_meta_at(&assets_dir).unwrap();
        assert_eq!(meta_list.len(), 1);
        assert_eq!(meta_list[0].0, "img_ok.png");
        assert_eq!(meta_list[0].1, 10);
        assert!(meta_list[0].2 > 0);

        // Path traversal rejected
        assert!(delete_local_asset_file_at(&assets_dir, "../database.sqlite3").is_err());
        assert!(delete_local_asset_file_at(&assets_dir, "a/b.png").is_err());
        assert!(delete_local_asset_file_at(&assets_dir, ".hidden").is_err());

        // Valid delete frees exact bytes
        let freed = delete_local_asset_file_at(&assets_dir, "img_ok.png").unwrap();
        assert_eq!(freed, 10);
        assert_eq!(delete_local_asset_file_at(&assets_dir, "img_ok.png").unwrap(), 0);
        assert!(list_local_asset_files_with_meta_at(&assets_dir).unwrap().is_empty());

        let _ = fs::remove_dir_all(&root);
    }
}
