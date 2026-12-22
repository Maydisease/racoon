use std::time::{Duration, SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteAuditWeights {
    #[serde(default = "default_w_irreplaceability")]
    pub irreplaceability: u8,
    #[serde(default = "default_w_reusability")]
    pub reusability: u8,
    #[serde(default = "default_w_signal")]
    pub signal: u8,
    #[serde(default = "default_w_longevity")]
    pub longevity: u8,
    #[serde(default = "default_w_redundancy")]
    pub redundancy: u8,
    #[serde(default = "default_w_activity")]
    pub activity: u8,
}

fn default_w_irreplaceability() -> u8 { 90 }
fn default_w_reusability() -> u8 { 80 }
fn default_w_signal() -> u8 { 75 }
fn default_w_longevity() -> u8 { 55 }
fn default_w_redundancy() -> u8 { 50 }
fn default_w_activity() -> u8 { 25 }

impl Default for NoteAuditWeights {
    fn default() -> Self {
        Self {
            irreplaceability: default_w_irreplaceability(),
            reusability: default_w_reusability(),
            signal: default_w_signal(),
            longevity: default_w_longevity(),
            redundancy: default_w_redundancy(),
            activity: default_w_activity(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteAuditSettings {
    #[serde(default)]
    pub weights: NoteAuditWeights,
    #[serde(default = "default_cleanup_threshold")]
    pub cleanup_threshold: u8,
    #[serde(default = "default_keep_threshold")]
    pub keep_threshold: u8,
    #[serde(default = "default_true")]
    pub protect_credentials: bool,
    #[serde(default = "default_true")]
    pub protect_short_snippets: bool,
    #[serde(default = "default_true")]
    pub redact_before_send: bool,
    #[serde(default)]
    pub enable_habit_learning: bool,
}

fn default_cleanup_threshold() -> u8 { 42 }
fn default_keep_threshold() -> u8 { 68 }
fn default_true() -> bool { true }

impl Default for NoteAuditSettings {
    fn default() -> Self {
        Self {
            weights: NoteAuditWeights::default(),
            cleanup_threshold: default_cleanup_threshold(),
            keep_threshold: default_keep_threshold(),
            protect_credentials: true,
            protect_short_snippets: true,
            redact_before_send: true,
            enable_habit_learning: false,
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteLlmConfigStored {
    /// 全局 AI 功能总开关（默认关闭；关闭时全应用禁用所有 AI 能力）
    #[serde(default)]
    pub enabled: bool,
    /// 当前启用的 AI 引擎："codex" | "custom"（预留 "claude" | "gemini"）
    #[serde(default = "default_provider")]
    pub provider: String,
    /// Codex 模式下选用的模型 ID（留空则使用本机 Codex 默认模型）
    #[serde(default)]
    pub codex_model: String,
    #[serde(default = "default_base_url")]
    pub base_url: String,
    #[serde(default)]
    pub api_key: String,
    #[serde(default = "default_model")]
    pub model: String,
}

fn default_provider() -> String {
    "codex".to_string()
}

fn default_base_url() -> String {
    "https://api.deepseek.com/v1".to_string()
}

fn default_model() -> String {
    "deepseek-chat".to_string()
}

impl Default for NoteLlmConfigStored {
    fn default() -> Self {
        Self {
            enabled: false,
            provider: default_provider(),
            codex_model: String::new(),
            base_url: default_base_url(),
            api_key: String::new(),
            model: default_model(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteAuditResultRecord {
    pub note_hash: String,
    pub note_id: Option<i64>,
    pub content_hash: String,
    pub category: String,
    pub irreplaceability: u8,
    pub reusability: u8,
    pub signal: u8,
    pub longevity: u8,
    pub is_sensitive: bool,
    pub local_secret_detected: bool,
    pub has_code_snippet: bool,
    pub verdict: String,
    pub action_hint: String,
    pub protected_by_user: bool,
    pub analyzed_by: String,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteAuditFeedbackRecord {
    pub id: i64,
    pub note_hash: String,
    pub title_hint: String,
    pub category: String,
    pub action: String,
    pub char_count: i64,
    pub has_code: bool,
    pub irreplaceability: u8,
    pub reusability: u8,
    pub signal: u8,
    pub longevity: u8,
    pub redundancy: u8,
    pub activity: u8,
    pub verdict_hint: String,
    #[serde(default)]
    pub content_excerpt: String,
    #[serde(default = "default_eval_status_local")]
    pub eval_status: String,
    #[serde(default)]
    pub traits: Vec<String>,
    pub created_at: i64,
}

fn default_eval_status_local() -> String {
    "local".to_string()
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewFeedbackInput {
    pub note_hash: String,
    pub title_hint: String,
    pub category: String,
    pub action: String,
    pub char_count: i64,
    pub has_code: bool,
    pub irreplaceability: u8,
    pub reusability: u8,
    pub signal: u8,
    pub longevity: u8,
    pub redundancy: u8,
    pub activity: u8,
    pub verdict_hint: String,
    #[serde(default)]
    pub content_excerpt: String,
    #[serde(default)]
    pub raw_content: Option<String>,
    #[serde(default)]
    pub already_audited: bool,
    #[serde(default)]
    pub eval_status: Option<String>,
    #[serde(default)]
    pub traits: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiHabitSynthesis {
    pub dimension_scores: NoteAuditWeights,
    pub summary: String,
    pub insights: Vec<String>,
    pub persona_rules: String,
    #[serde(default)]
    pub keep_traits: Vec<String>,
    #[serde(default)]
    pub clean_traits: Vec<String>,
    pub sample_count: usize,
    pub latest_feedback_id: i64,
    pub model: String,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HabitLogRecord {
    pub id: i64,
    pub kind: String,
    pub status: String,
    pub title: String,
    pub detail: String,
    pub model: String,
    pub duration_ms: i64,
    pub created_at: i64,
}

fn open_conn() -> Result<Connection, String> {
    let conn = crate::services::app_db::open_app_db()
        .map_err(|e| crate::tr_fmt!("打开数据库失败: {}", "開啟資料庫失敗: {}", "Failed to open database: {}", e))?;
    let _ = conn.busy_timeout(Duration::from_millis(5000));
    ensure_tables(&conn)?;
    Ok(conn)
}

pub fn has_global_db_path() -> bool {
    crate::config::global_variable::get("PATH_DB_SAVE_PATH")
        .map(|p| !p.trim().is_empty())
        .unwrap_or(false)
}

pub fn is_local_llm_url(base_url: &str) -> bool {
    reqwest::Url::parse(base_url.trim())
        .ok()
        .and_then(|u| u.host_str().map(|h| h.to_ascii_lowercase()))
        .map(|h| h == "localhost" || h == "127.0.0.1" || h == "::1" || h == "[::1]")
        .unwrap_or(false)
}

pub fn is_custom_llm_configured(cfg: &NoteLlmConfigStored) -> bool {
    !cfg.base_url.trim().is_empty()
        && !cfg.model.trim().is_empty()
        && (!cfg.api_key.trim().is_empty() || is_local_llm_url(&cfg.base_url))
}

pub fn normalize_provider(raw: &str) -> String {
    match raw.trim().to_ascii_lowercase().as_str() {
        "custom" => "custom".to_string(),
        "codex" => "codex".to_string(),
        "claude" => "claude".to_string(),
        "gemini" => "gemini".to_string(),
        _ => "codex".to_string(),
    }
}

pub fn is_llm_configured(cfg: &NoteLlmConfigStored) -> bool {
    if !cfg.enabled {
        return false;
    }
    match cfg.provider.trim().to_ascii_lowercase().as_str() {
        "codex" => crate::services::codex_harness::find_codex_binary().is_some(),
        "custom" => is_custom_llm_configured(cfg),
        _ => false,
    }
}

pub fn ensure_tables(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS note_audit_kv (
            k TEXT PRIMARY KEY,
            v TEXT NOT NULL,
            updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS note_audit_result (
            note_hash TEXT PRIMARY KEY,
            note_id INTEGER,
            content_hash TEXT NOT NULL DEFAULT '',
            category TEXT NOT NULL DEFAULT 'knowledge',
            irreplaceability INTEGER NOT NULL DEFAULT 50,
            reusability INTEGER NOT NULL DEFAULT 50,
            signal INTEGER NOT NULL DEFAULT 50,
            longevity INTEGER NOT NULL DEFAULT 50,
            is_sensitive INTEGER NOT NULL DEFAULT 0,
            local_secret_detected INTEGER NOT NULL DEFAULT 0,
            has_code_snippet INTEGER NOT NULL DEFAULT 0,
            verdict TEXT NOT NULL DEFAULT '',
            action_hint TEXT NOT NULL DEFAULT 'keep',
            protected_by_user INTEGER NOT NULL DEFAULT 0,
            analyzed_by TEXT NOT NULL DEFAULT 'llm',
            updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS note_audit_feedback (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            note_hash TEXT NOT NULL,
            title_hint TEXT NOT NULL DEFAULT '',
            category TEXT NOT NULL DEFAULT 'knowledge',
            action TEXT NOT NULL,
            char_count INTEGER NOT NULL DEFAULT 0,
            has_code INTEGER NOT NULL DEFAULT 0,
            irreplaceability INTEGER NOT NULL DEFAULT 50,
            reusability INTEGER NOT NULL DEFAULT 50,
            signal INTEGER NOT NULL DEFAULT 50,
            longevity INTEGER NOT NULL DEFAULT 50,
            redundancy INTEGER NOT NULL DEFAULT 50,
            activity INTEGER NOT NULL DEFAULT 50,
            verdict_hint TEXT NOT NULL DEFAULT '',
            content_excerpt TEXT NOT NULL DEFAULT '',
            eval_status TEXT NOT NULL DEFAULT 'local',
            traits TEXT NOT NULL DEFAULT '[]',
            created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_note_audit_feedback_created ON note_audit_feedback(created_at DESC);

        CREATE TABLE IF NOT EXISTS note_audit_habit_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            kind TEXT NOT NULL,
            status TEXT NOT NULL,
            title TEXT NOT NULL,
            detail TEXT NOT NULL DEFAULT '',
            model TEXT NOT NULL DEFAULT '',
            duration_ms INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_note_audit_habit_log_created ON note_audit_habit_log(created_at DESC);
        ",
    )
    .map_err(|e| crate::tr_fmt!("初始化 AI 体检数据表失败: {}", "初始化 AI 體檢資料表失敗: {}", "Failed to initialize AI audit tables: {}", e))?;

    // 兼容旧版库：安全补齐新列（若已存在则忽略错误）
    let _ = conn.execute(
        "ALTER TABLE note_audit_feedback ADD COLUMN content_excerpt TEXT NOT NULL DEFAULT ''",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE note_audit_feedback ADD COLUMN eval_status TEXT NOT NULL DEFAULT 'local'",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE note_audit_feedback ADD COLUMN traits TEXT NOT NULL DEFAULT '[]'",
        [],
    );
    Ok(())
}

fn get_kv(key: &str) -> Result<Option<String>, String> {
    let conn = open_conn()?;
    conn.query_row(
        "SELECT v FROM note_audit_kv WHERE k = ?1 LIMIT 1",
        params![key],
        |row| row.get::<_, String>(0),
    )
    .optional()
    .map_err(|e| crate::tr_fmt!("读取配置失败: {}", "讀取設定失敗: {}", "Failed to read configuration: {}", e))
}

fn set_kv(key: &str, value: &str) -> Result<(), String> {
    let conn = open_conn()?;
    conn.execute(
        "INSERT INTO note_audit_kv (k, v, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at",
        params![key, value, now_ms()],
    )
    .map_err(|e| crate::tr_fmt!("保存配置失败: {}", "儲存設定失敗: {}", "Failed to save configuration: {}", e))?;
    Ok(())
}

pub fn load_settings() -> Result<NoteAuditSettings, String> {
    match get_kv("settings")? {
        Some(raw) => Ok(serde_json::from_str(&raw).unwrap_or_default()),
        None => Ok(NoteAuditSettings::default()),
    }
}

pub fn save_settings(settings: &NoteAuditSettings) -> Result<(), String> {
    let raw = serde_json::to_string(settings).map_err(|e| crate::tr_fmt!("序列化设置失败: {}", "序列化設定失敗: {}", "Failed to serialize settings: {}", e))?;
    set_kv("settings", &raw)
}

pub fn load_llm_config() -> Result<NoteLlmConfigStored, String> {
    match get_kv("llm_config")? {
        Some(raw) => Ok(serde_json::from_str(&raw).unwrap_or_default()),
        None => Ok(NoteLlmConfigStored::default()),
    }
}

pub fn save_llm_config(cfg: &NoteLlmConfigStored) -> Result<(), String> {
    let raw = serde_json::to_string(cfg).map_err(|e| crate::tr_fmt!("序列化模型配置失败: {}", "序列化模型設定失敗: {}", "Failed to serialize model config: {}", e))?;
    set_kv("llm_config", &raw)
}

pub fn load_ai_habit_synthesis() -> Result<Option<AiHabitSynthesis>, String> {
    match get_kv("ai_habit_synthesis")? {
        Some(raw) if !raw.trim().is_empty() => Ok(serde_json::from_str(&raw).ok()),
        _ => Ok(None),
    }
}

pub fn save_ai_habit_synthesis(syn: &AiHabitSynthesis) -> Result<(), String> {
    let raw = serde_json::to_string(syn).map_err(|e| crate::tr_fmt!("序列化 AI 习惯画像失败: {}", "序列化 AI 習慣畫像失敗: {}", "Failed to serialize AI habit profile: {}", e))?;
    set_kv("ai_habit_synthesis", &raw)
}

pub fn clear_ai_habit_synthesis() -> Result<(), String> {
    let conn = open_conn()?;
    conn.execute("DELETE FROM note_audit_kv WHERE k = 'ai_habit_synthesis'", [])
        .map_err(|e| crate::tr_fmt!("清除 AI 习惯画像失败: {}", "清除 AI 習慣畫像失敗: {}", "Failed to clear AI habit profile: {}", e))?;
    Ok(())
}

pub fn load_muted_traits() -> Result<Vec<String>, String> {
    match get_kv("muted_traits")? {
        Some(raw) if !raw.trim().is_empty() => Ok(serde_json::from_str(&raw).unwrap_or_default()),
        _ => Ok(Vec::new()),
    }
}

pub fn set_trait_muted(trait_key: &str, muted: bool) -> Result<Vec<String>, String> {
    let mut list = load_muted_traits().unwrap_or_default();
    let key = trait_key.trim().to_string();
    if key.is_empty() {
        return Ok(list);
    }
    list.retain(|k| k != &key);
    if muted {
        list.push(key);
    }
    let raw = serde_json::to_string(&list).map_err(|e| crate::tr_fmt!("序列化静默特征失败: {}", "序列化靜默特徵失敗: {}", "Failed to serialize muted traits: {}", e))?;
    set_kv("muted_traits", &raw)?;
    Ok(list)
}

pub fn list_results() -> Result<Vec<NoteAuditResultRecord>, String> {
    let conn = open_conn()?;
    let mut stmt = conn
        .prepare(
            "SELECT note_hash, note_id, content_hash, category,
                    irreplaceability, reusability, signal, longevity,
                    is_sensitive, local_secret_detected, has_code_snippet,
                    verdict, action_hint, protected_by_user, analyzed_by, updated_at
             FROM note_audit_result
             ORDER BY updated_at DESC",
        )
        .map_err(|e| crate::tr_fmt!("查询体检记录失败: {}", "查詢體檢紀錄失敗: {}", "Failed to query audit records: {}", e))?;
    let rows = stmt
        .query_map([], |row| {
            Ok(NoteAuditResultRecord {
                note_hash: row.get(0)?,
                note_id: row.get(1)?,
                content_hash: row.get(2)?,
                category: row.get(3)?,
                irreplaceability: row.get::<_, i64>(4)?.clamp(0, 100) as u8,
                reusability: row.get::<_, i64>(5)?.clamp(0, 100) as u8,
                signal: row.get::<_, i64>(6)?.clamp(0, 100) as u8,
                longevity: row.get::<_, i64>(7)?.clamp(0, 100) as u8,
                is_sensitive: row.get::<_, i64>(8)? != 0,
                local_secret_detected: row.get::<_, i64>(9)? != 0,
                has_code_snippet: row.get::<_, i64>(10)? != 0,
                verdict: row.get(11)?,
                action_hint: row.get(12)?,
                protected_by_user: row.get::<_, i64>(13)? != 0,
                analyzed_by: row.get(14)?,
                updated_at: row.get(15)?,
            })
        })
        .map_err(|e| crate::tr_fmt!("解析体检记录失败: {}", "解析體檢紀錄失敗: {}", "Failed to parse audit records: {}", e))?;
    let mut out = Vec::new();
    for r in rows {
        if let Ok(item) = r {
            out.push(item);
        }
    }
    Ok(out)
}

pub fn get_result(note_hash: &str) -> Result<Option<NoteAuditResultRecord>, String> {
    let conn = open_conn()?;
    conn.query_row(
        "SELECT note_hash, note_id, content_hash, category,
                irreplaceability, reusability, signal, longevity,
                is_sensitive, local_secret_detected, has_code_snippet,
                verdict, action_hint, protected_by_user, analyzed_by, updated_at
         FROM note_audit_result WHERE note_hash = ?1 LIMIT 1",
        params![note_hash],
        |row| {
            Ok(NoteAuditResultRecord {
                note_hash: row.get(0)?,
                note_id: row.get(1)?,
                content_hash: row.get(2)?,
                category: row.get(3)?,
                irreplaceability: row.get::<_, i64>(4)?.clamp(0, 100) as u8,
                reusability: row.get::<_, i64>(5)?.clamp(0, 100) as u8,
                signal: row.get::<_, i64>(6)?.clamp(0, 100) as u8,
                longevity: row.get::<_, i64>(7)?.clamp(0, 100) as u8,
                is_sensitive: row.get::<_, i64>(8)? != 0,
                local_secret_detected: row.get::<_, i64>(9)? != 0,
                has_code_snippet: row.get::<_, i64>(10)? != 0,
                verdict: row.get(11)?,
                action_hint: row.get(12)?,
                protected_by_user: row.get::<_, i64>(13)? != 0,
                analyzed_by: row.get(14)?,
                updated_at: row.get(15)?,
            })
        },
    )
    .optional()
    .map_err(|e| crate::tr_fmt!("查询单条体检记录失败: {}", "查詢單條體檢紀錄失敗: {}", "Failed to query audit record: {}", e))
}

pub fn upsert_result(rec: &NoteAuditResultRecord) -> Result<(), String> {
    let conn = open_conn()?;
    // 保留用户此前设置的豁免保护状态
    let prev_protected: i64 = conn
        .query_row(
            "SELECT protected_by_user FROM note_audit_result WHERE note_hash = ?1",
            params![rec.note_hash],
            |r| r.get(0),
        )
        .optional()
        .unwrap_or(None)
        .unwrap_or(0);
    let protected = if rec.protected_by_user || prev_protected != 0 { 1 } else { 0 };

    conn.execute(
        "INSERT INTO note_audit_result (
            note_hash, note_id, content_hash, category,
            irreplaceability, reusability, signal, longevity,
            is_sensitive, local_secret_detected, has_code_snippet,
            verdict, action_hint, protected_by_user, analyzed_by, updated_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)
        ON CONFLICT(note_hash) DO UPDATE SET
            note_id = excluded.note_id,
            content_hash = excluded.content_hash,
            category = excluded.category,
            irreplaceability = excluded.irreplaceability,
            reusability = excluded.reusability,
            signal = excluded.signal,
            longevity = excluded.longevity,
            is_sensitive = excluded.is_sensitive,
            local_secret_detected = excluded.local_secret_detected,
            has_code_snippet = excluded.has_code_snippet,
            verdict = excluded.verdict,
            action_hint = excluded.action_hint,
            protected_by_user = excluded.protected_by_user,
            analyzed_by = excluded.analyzed_by,
            updated_at = excluded.updated_at",
        params![
            rec.note_hash,
            rec.note_id,
            rec.content_hash,
            rec.category,
            rec.irreplaceability as i64,
            rec.reusability as i64,
            rec.signal as i64,
            rec.longevity as i64,
            if rec.is_sensitive { 1 } else { 0 },
            if rec.local_secret_detected { 1 } else { 0 },
            if rec.has_code_snippet { 1 } else { 0 },
            rec.verdict,
            rec.action_hint,
            protected,
            rec.analyzed_by,
            rec.updated_at,
        ],
    )
    .map_err(|e| crate::tr_fmt!("写入体检结果失败: {}", "寫入體檢結果失敗: {}", "Failed to write audit result: {}", e))?;
    Ok(())
}

pub fn set_user_protected(note_hash: &str, note_id: Option<i64>, protected: bool) -> Result<(), String> {
    let conn = open_conn()?;
    let now = now_ms();
    let updated = if protected {
        conn.execute(
            "UPDATE note_audit_result SET protected_by_user = 1, updated_at = ?2 WHERE note_hash = ?1",
            params![note_hash, now],
        )
    } else {
        // 解除保护时同步清除自动敏感硬保护标记，让用户能立即恢复正常审阅或移入回收站
        conn.execute(
            "UPDATE note_audit_result
             SET protected_by_user = 0,
                 is_sensitive = 0,
                 local_secret_detected = 0,
                 category = CASE WHEN category = 'credential' THEN 'reference' ELSE category END,
                 content_hash = CASE WHEN analyzed_by = 'local_secret' THEN '' ELSE content_hash END,
                 updated_at = ?2
             WHERE note_hash = ?1",
            params![note_hash, now],
        )
    }
    .map_err(|e| crate::tr_fmt!("更新豁免状态失败: {}", "更新豁免狀態失敗: {}", "Failed to update protection status: {}", e))?;
    if updated == 0 && protected {
        let manual_verdict = crate::tr!(
            "已由用户手动设为保护资产",
            "已由使用者手動設為受保護資產",
            "Manually marked as protected asset by user"
        );
        conn.execute(
            "INSERT INTO note_audit_result (
                note_hash, note_id, content_hash, category,
                irreplaceability, reusability, signal, longevity,
                is_sensitive, local_secret_detected, has_code_snippet,
                verdict, action_hint, protected_by_user, analyzed_by, updated_at
            ) VALUES (?1, ?2, '', 'knowledge', 85, 80, 80, 80, 0, 0, 0, ?3, 'protect', 1, 'manual', ?4)",
            params![note_hash, note_id, manual_verdict, now],
        )
        .map_err(|e| crate::tr_fmt!("创建豁免记录失败: {}", "建立豁免紀錄失敗: {}", "Failed to create protection record: {}", e))?;
    }
    Ok(())
}

pub fn insert_feedback(input: &NewFeedbackInput) -> Result<NoteAuditFeedbackRecord, String> {
    let conn = open_conn()?;
    let ts = now_ms();
    let eval_status = input
        .eval_status
        .clone()
        .unwrap_or_else(|| if input.already_audited { "llm".to_string() } else { "local".to_string() });
    let traits_json = serde_json::to_string(&input.traits).unwrap_or_else(|_| "[]".to_string());
    conn.execute(
        "INSERT INTO note_audit_feedback (
            note_hash, title_hint, category, action, char_count, has_code,
            irreplaceability, reusability, signal, longevity, redundancy, activity,
            verdict_hint, content_excerpt, eval_status, traits, created_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
        params![
            input.note_hash,
            input.title_hint,
            input.category,
            input.action,
            input.char_count,
            if input.has_code { 1 } else { 0 },
            input.irreplaceability as i64,
            input.reusability as i64,
            input.signal as i64,
            input.longevity as i64,
            input.redundancy as i64,
            input.activity as i64,
            input.verdict_hint,
            input.content_excerpt,
            eval_status,
            traits_json,
            ts,
        ],
    )
    .map_err(|e| crate::tr_fmt!("记录习惯反馈失败: {}", "記錄習慣回饋失敗: {}", "Failed to record habit feedback: {}", e))?;
    let id = conn.last_insert_rowid();
    // 最多保留最近 300 条习惯样本，避免表无限增长
    let _ = conn.execute(
        "DELETE FROM note_audit_feedback WHERE id NOT IN (
            SELECT id FROM note_audit_feedback ORDER BY created_at DESC LIMIT 300
        )",
        [],
    );
    Ok(NoteAuditFeedbackRecord {
        id,
        note_hash: input.note_hash.clone(),
        title_hint: input.title_hint.clone(),
        category: input.category.clone(),
        action: input.action.clone(),
        char_count: input.char_count,
        has_code: input.has_code,
        irreplaceability: input.irreplaceability,
        reusability: input.reusability,
        signal: input.signal,
        longevity: input.longevity,
        redundancy: input.redundancy,
        activity: input.activity,
        verdict_hint: input.verdict_hint.clone(),
        content_excerpt: input.content_excerpt.clone(),
        eval_status,
        traits: input.traits.clone(),
        created_at: ts,
    })
}

pub fn update_feedback_eval(
    id: i64,
    category: &str,
    irreplaceability: u8,
    reusability: u8,
    signal: u8,
    longevity: u8,
    verdict_hint: &str,
    eval_status: &str,
) -> Result<(), String> {
    let conn = open_conn()?;
    conn.execute(
        "UPDATE note_audit_feedback
         SET category = ?2,
             irreplaceability = ?3,
             reusability = ?4,
             signal = ?5,
             longevity = ?6,
             verdict_hint = ?7,
             eval_status = ?8
         WHERE id = ?1",
        params![
            id,
            category,
            irreplaceability as i64,
            reusability as i64,
            signal as i64,
            longevity as i64,
            verdict_hint,
            eval_status,
        ],
    )
    .map_err(|e| crate::tr_fmt!("更新习惯样本评分失败: {}", "更新習慣樣本評分失敗: {}", "Failed to update feedback score: {}", e))?;
    Ok(())
}

pub fn update_feedback_status(id: i64, eval_status: &str) -> Result<(), String> {
    let conn = open_conn()?;
    conn.execute(
        "UPDATE note_audit_feedback SET eval_status = ?2 WHERE id = ?1",
        params![id, eval_status],
    )
    .map_err(|e| crate::tr_fmt!("更新样本状态失败: {}", "更新樣本狀態失敗: {}", "Failed to update feedback status: {}", e))?;
    Ok(())
}

pub fn list_feedback(limit: usize) -> Result<Vec<NoteAuditFeedbackRecord>, String> {
    let conn = open_conn()?;
    let mut stmt = conn
        .prepare(
            "SELECT id, note_hash, title_hint, category, action, char_count, has_code,
                    irreplaceability, reusability, signal, longevity, redundancy, activity,
                    verdict_hint, content_excerpt, eval_status, traits, created_at
             FROM note_audit_feedback
             ORDER BY created_at DESC
             LIMIT ?1",
        )
        .map_err(|e| crate::tr_fmt!("读取习惯反馈失败: {}", "讀取習慣回饋失敗: {}", "Failed to load habit feedback: {}", e))?;
    let rows = stmt
        .query_map(params![limit as i64], |row| {
            let traits_raw: Option<String> = row.get(16)?;
            let traits: Vec<String> = traits_raw
                .as_deref()
                .and_then(|s| serde_json::from_str(s).ok())
                .unwrap_or_default();
            Ok(NoteAuditFeedbackRecord {
                id: row.get(0)?,
                note_hash: row.get(1)?,
                title_hint: row.get(2)?,
                category: row.get(3)?,
                action: row.get(4)?,
                char_count: row.get(5)?,
                has_code: row.get::<_, i64>(6)? != 0,
                irreplaceability: row.get::<_, i64>(7)?.clamp(0, 100) as u8,
                reusability: row.get::<_, i64>(8)?.clamp(0, 100) as u8,
                signal: row.get::<_, i64>(9)?.clamp(0, 100) as u8,
                longevity: row.get::<_, i64>(10)?.clamp(0, 100) as u8,
                redundancy: row.get::<_, i64>(11)?.clamp(0, 100) as u8,
                activity: row.get::<_, i64>(12)?.clamp(0, 100) as u8,
                verdict_hint: row.get(13)?,
                content_excerpt: row.get::<_, Option<String>>(14)?.unwrap_or_default(),
                eval_status: row
                    .get::<_, Option<String>>(15)?
                    .filter(|s| !s.is_empty())
                    .unwrap_or_else(|| "local".to_string()),
                traits,
                created_at: row.get(17)?,
            })
        })
        .map_err(|e| crate::tr_fmt!("解析习惯反馈失败: {}", "解析習慣回饋失敗: {}", "Failed to parse habit feedback: {}", e))?;
    let mut out = Vec::new();
    for r in rows {
        if let Ok(item) = r {
            out.push(item);
        }
    }
    Ok(out)
}

pub fn delete_feedback(id: i64) -> Result<(), String> {
    let conn = open_conn()?;
    conn.execute("DELETE FROM note_audit_feedback WHERE id = ?1", params![id])
        .map_err(|e| crate::tr_fmt!("删除习惯记录失败: {}", "刪除習慣紀錄失敗: {}", "Failed to delete feedback record: {}", e))?;
    Ok(())
}

pub fn clear_feedback() -> Result<(), String> {
    let conn = open_conn()?;
    conn.execute("DELETE FROM note_audit_feedback", [])
        .map_err(|e| crate::tr_fmt!("清空习惯记录失败: {}", "清空習慣紀錄失敗: {}", "Failed to clear feedback records: {}", e))?;
    let _ = conn.execute("DELETE FROM note_audit_kv WHERE k IN ('ai_habit_synthesis', 'muted_traits')", []);
    let _ = conn.execute("DELETE FROM note_audit_habit_log", []);
    Ok(())
}

pub fn insert_habit_log(
    kind: &str,
    status: &str,
    title: &str,
    detail: &str,
    model: &str,
    duration_ms: i64,
) -> Result<HabitLogRecord, String> {
    let conn = open_conn()?;
    let ts = now_ms();
    conn.execute(
        "INSERT INTO note_audit_habit_log (kind, status, title, detail, model, duration_ms, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![kind, status, title, detail, model, duration_ms, ts],
    )
    .map_err(|e| crate::tr_fmt!("写入后台观测日志失败: {}", "寫入背景觀測日誌失敗: {}", "Failed to write background observation log: {}", e))?;
    let id = conn.last_insert_rowid();
    let _ = conn.execute(
        "DELETE FROM note_audit_habit_log WHERE id NOT IN (
            SELECT id FROM note_audit_habit_log ORDER BY created_at DESC LIMIT 40
        )",
        [],
    );
    Ok(HabitLogRecord {
        id,
        kind: kind.to_string(),
        status: status.to_string(),
        title: title.to_string(),
        detail: detail.to_string(),
        model: model.to_string(),
        duration_ms,
        created_at: ts,
    })
}

pub fn list_habit_logs(limit: usize) -> Result<Vec<HabitLogRecord>, String> {
    let conn = open_conn()?;
    let mut stmt = conn
        .prepare(
            "SELECT id, kind, status, title, detail, model, duration_ms, created_at
             FROM note_audit_habit_log
             ORDER BY created_at DESC
             LIMIT ?1",
        )
        .map_err(|e| crate::tr_fmt!("读取观测日志失败: {}", "讀取觀測日誌失敗: {}", "Failed to read observation logs: {}", e))?;
    let rows = stmt
        .query_map(params![limit as i64], |row| {
            Ok(HabitLogRecord {
                id: row.get(0)?,
                kind: row.get(1)?,
                status: row.get(2)?,
                title: row.get(3)?,
                detail: row.get(4)?,
                model: row.get(5)?,
                duration_ms: row.get(6)?,
                created_at: row.get(7)?,
            })
        })
        .map_err(|e| crate::tr_fmt!("解析观测日志失败: {}", "解析觀測日誌失敗: {}", "Failed to parse observation logs: {}", e))?;
    let mut out = Vec::new();
    for r in rows {
        if let Ok(item) = r {
            out.push(item);
        }
    }
    Ok(out)
}
