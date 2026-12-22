use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use lazy_static::lazy_static;
use regex::Regex;
use reqwest::Url;
use serde::{Deserialize, Serialize};
use serde_json::json;
use tokio::sync::Semaphore;

use crate::model::note_audit::{
    self, AiHabitSynthesis, NoteAuditFeedbackRecord, NoteAuditResultRecord, NoteAuditSettings,
    NoteAuditWeights, NoteLlmConfigStored,
};

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[derive(Default)]
pub struct NoteAuditScanState {
    pub cancel_flag: std::sync::Mutex<Option<Arc<AtomicBool>>>,
}

#[derive(Clone, Default)]
pub struct NoteAuditHabitWorkerState {
    pub serial_lock: Arc<tokio::sync::Mutex<()>>,
    pub pending_count: Arc<AtomicUsize>,
    pub current_task: Arc<std::sync::Mutex<Option<String>>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HabitWorkerStatus {
    pub running: bool,
    pub pending_count: usize,
    pub current_task: Option<String>,
}

impl NoteAuditHabitWorkerState {
    pub fn snapshot(&self) -> HabitWorkerStatus {
        let pending = self.pending_count.load(Ordering::SeqCst);
        let task = self
            .current_task
            .lock()
            .ok()
            .and_then(|g| g.clone());
        HabitWorkerStatus {
            running: pending > 0 || task.is_some(),
            pending_count: pending,
            current_task: task,
        }
    }

    pub fn set_current_task(&self, label: Option<String>) {
        if let Ok(mut g) = self.current_task.lock() {
            *g = label;
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteAuditScanItem {
    pub note_id: Option<i64>,
    pub note_hash: String,
    pub content_hash: String,
    pub title: String,
    pub content: String,
    pub visit_count: i64,
    pub update_date: i64,
    pub create_date: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HabitProfile {
    pub total_samples: usize,
    pub deleted_count: usize,
    pub protected_count: usize,
    pub restored_count: usize,
    pub confidence: u8,
    pub source: String,
    pub ai_summary: Option<String>,
    pub persona_rules: Option<String>,
    pub ai_model: Option<String>,
    pub ai_updated_at: Option<i64>,
    pub dimension_scores: NoteAuditWeights,
    pub effective_weights: NoteAuditWeights,
    pub category_bias: HashMap<String, i32>,
    pub trait_bias: HashMap<String, i32>,
    pub raw_trait_bias: HashMap<String, i32>,
    pub muted_traits: Vec<String>,
    pub keep_traits: Vec<String>,
    pub clean_traits: Vec<String>,
    pub insights: Vec<String>,
    pub recommended_weights: Option<NoteAuditWeights>,
    pub recommendation_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteAuditProgressPayload {
    pub done: usize,
    pub total: usize,
    pub current_title: String,
    pub note_hash: Option<String>,
    pub record: Option<NoteAuditResultRecord>,
    pub error: Option<String>,
    pub finished: bool,
    pub cancelled: bool,
    pub skipped_cached: usize,
    pub local_fast_count: usize,
    pub llm_count: usize,
    pub failed_count: usize,
    pub stage: String,
}

#[derive(Debug, Clone)]
pub struct LocalInspection {
    pub has_secret: bool,
    pub is_pure_credential: bool,
    pub is_empty_junk: bool,
    pub has_code_snippet: bool,
    pub secret_hits: usize,
    pub redacted_content: String,
    pub redacted_title: String,
}

lazy_static! {
    static ref RE_PRIVATE_KEY: Regex =
        Regex::new(r"(?i)-----\s*BEGIN\s+[A-Z0-9 ]*PRIVATE KEY\s*-----").unwrap();
    static ref RE_KNOWN_TOKEN: Regex =
        Regex::new(r"\b(sk-[A-Za-z0-9_\-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9\-]{10,}|AIza[0-9A-Za-z_\-]{30,}|eyJ[A-Za-z0-9_\-]{10,}\.eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,})\b").unwrap();
    static ref RE_CONN_URI: Regex =
        Regex::new(r"(?i)\b(mysql|postgres|postgresql|redis|mongodb|amqp|ftp|sftp)://[^\s:@/]+:[^\s@/]+@[^\s]+").unwrap();
    static ref RE_OTPAUTH_URI: Regex =
        Regex::new(r"(?i)\botpauth://(?:totp|hotp)/[^\s]+").unwrap();
    static ref RE_SECRET_KV: Regex =
        Regex::new(r#"(?im)(?P<prefix>(?:密码|口令|通行密钥|主密码|恢复密钥|支付密码|登录密码|密匙|密钥|password|passwd|pwd|api[_-]?key|access[_-]?key|secret[_-]?key|client[_-]?secret|app[_-]?secret|private[_-]?key|auth[_-]?token|refresh[_-]?token)\s*[:：=]\s*)(?P<val>[^\s,;|'"`<>]{4,128})"#).unwrap();
    static ref RE_CRED_DELIMITER_LINE: Regex =
        Regex::new(r"(?im)\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\s*-{4,}\s*[^\s]{4,}").unwrap();
    static ref RE_PLACEHOLDER_SECRET_VAL: Regex =
        Regex::new(r"(?i)^(string|number|boolean|bool|int|integer|float|object|array|any|void|null|none|nil|undefined|true|false|todo|tbd|empty|example|sample|placeholder|changeme|your[_-]?.*|demo[0-9a-z_\-]*|test[0-9a-z_\-]*|x{3,}|\*{3,}|\[REDACTED[^\]]*\])$").unwrap();
    static ref RE_CODE_FENCE: Regex =
        Regex::new(r"```[\s\S]*?```").unwrap();
    static ref RE_CLI_CMD: Regex =
        Regex::new(r"(?im)(?:^|\s)(docker|kubectl|systemctl|nginx|curl|wget|git|tar|rsync|awk|sed|grep|find|chmod|chown|iptables|lsof|netstat|ss|psql|mysql|redis-cli|pm2|helm|terraform|cargo|yarn|npm|python3?|pip3?|brew|ffmpeg|ssh)\s+\S+").unwrap();
    static ref RE_SQL: Regex =
        Regex::new(r"(?im)\b(SELECT\s+.+\s+FROM|INSERT\s+INTO|UPDATE\s+\S+\s+SET|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE)\b").unwrap();
    static ref RE_MARKDOWN_IMG: Regex =
        Regex::new(r"!\[[^\]]*\]\([^)]+\)").unwrap();
    static ref RE_URL: Regex =
        Regex::new(r"https?://\S+").unwrap();
    static ref RE_PLACEHOLDER: Regex =
        Regex::new(r"(?i)^(test|testing|demo|tmp|temp|todo|draft|asdf|qwer|123+|aaa+|xxx+|未命名|新建笔记|测试|草稿|随手记|暂无|无)?$").unwrap();
}

fn clamp_utf8_prefix(s: &str, max_bytes: usize) -> &str {
    if s.len() <= max_bytes {
        return s;
    }
    let mut end = max_bytes;
    while end > 0 && !s.is_char_boundary(end) {
        end -= 1;
    }
    &s[..end]
}

pub fn inspect_note_locally(title: &str, content: &str) -> LocalInspection {
    // 防止超大文档（如 20MB Markdown）触发整文正则与字符拷贝，仅扫描前 32KB 足够精准判断代码/空废/凭据脱敏
    let scan_slice = clamp_utf8_prefix(content, 32_768);
    let trimmed_content = scan_slice.trim();

    let has_code_snippet = RE_CODE_FENCE.is_match(scan_slice)
        || RE_CLI_CMD.is_match(scan_slice)
        || RE_SQL.is_match(scan_slice);

    let has_media_or_link = RE_MARKDOWN_IMG.is_match(scan_slice) || RE_URL.is_match(scan_slice);

    // 去除常见 Markdown 符号后的纯文本有效长度（最多统计前 64 个有效字符即可判断是否空废，O(1)）
    let stripped_body: String = trimmed_content
        .chars()
        .filter(|c| !c.is_whitespace() && !matches!(c, '#' | '*' | '-' | '_' | '>' | '`' | '~' | '.'))
        .take(64)
        .collect();
    let stripped_title: String = title
        .trim()
        .chars()
        .filter(|c| !c.is_whitespace())
        .take(64)
        .collect();

    let is_empty_junk = content.len() < 512
        && !has_code_snippet
        && !has_media_or_link
        && ((stripped_body.is_empty() && (stripped_title.chars().count() <= 14 || RE_PLACEHOLDER.is_match(&stripped_title)))
            || (stripped_body.chars().count() <= 6 && RE_PLACEHOLDER.is_match(&stripped_body)));

    let redacted_content = redact_text(scan_slice);
    let redacted_title = redact_text(clamp_utf8_prefix(title, 2048));

    let has_private_key = RE_PRIVATE_KEY.is_match(scan_slice);
    let mut secret_hits = 0usize;
    if has_private_key {
        secret_hits += RE_PRIVATE_KEY.find_iter(scan_slice).count();
    }
    secret_hits += RE_KNOWN_TOKEN.find_iter(scan_slice).count();
    secret_hits += RE_CONN_URI.find_iter(scan_slice).count();
    secret_hits += RE_OTPAUTH_URI.find_iter(scan_slice).count();
    secret_hits += RE_CRED_DELIMITER_LINE.find_iter(scan_slice).count();
    for caps in RE_SECRET_KV.captures_iter(scan_slice) {
        if let Some(val) = caps.name("val") {
            if !is_placeholder_secret_value(val.as_str()) {
                secret_hits += 1;
            }
        }
    }
    let has_secret = secret_hits > 0;
    let char_len = trimmed_content.chars().count();
    // 私钥文件无论长短都必须 100% 本地拦截；其余含真实凭据的短笔记（<= 1200 字且非长技术代码块）0 Token 本地保护
    let is_pure_credential = has_private_key
        || (has_secret && !has_code_snippet && char_len <= 1200);

    LocalInspection {
        has_secret,
        is_pure_credential,
        is_empty_junk: is_empty_junk && !has_secret,
        has_code_snippet,
        secret_hits,
        redacted_content,
        redacted_title,
    }
}

fn is_placeholder_secret_value(raw: &str) -> bool {
    let cleaned = raw
        .trim()
        .trim_matches(|c: char| matches!(c, '"' | '\'' | '`' | ',' | ';' | ')' | ']' | '}'));
    if cleaned.len() < 4 {
        return true;
    }
    if cleaned.starts_with("${") || cleaned.starts_with("{{") || cleaned.starts_with("process.env") {
        return true;
    }
    RE_PLACEHOLDER_SECRET_VAL.is_match(cleaned)
}

pub fn redact_text(input: &str) -> String {
    let s = RE_PRIVATE_KEY.replace_all(input, "[REDACTED_PRIVATE_KEY_HEADER]");
    let s = RE_KNOWN_TOKEN.replace_all(&s, "[REDACTED_TOKEN]");
    let s = RE_CONN_URI.replace_all(&s, "$1://[REDACTED_CREDENTIALS]");
    let s = RE_OTPAUTH_URI.replace_all(&s, "otpauth://[REDACTED_SECRET]");
    let s = RE_CRED_DELIMITER_LINE.replace_all(&s, "[REDACTED_CREDENTIAL_LINE]");
    let s = RE_SECRET_KV.replace_all(&s, |caps: &regex::Captures| {
        let prefix = caps.name("prefix").map(|m| m.as_str()).unwrap_or("");
        let val = caps.name("val").map(|m| m.as_str()).unwrap_or("");
        if is_placeholder_secret_value(val) {
            caps.get(0).map(|m| m.as_str()).unwrap_or("").to_string()
        } else {
            format!("{prefix}[REDACTED_SECRET]")
        }
    });
    s.into_owned()
}

fn build_http_client(base_url: &str, timeout_secs: u64) -> Result<reqwest::Client, String> {
    let parsed = Url::parse(base_url.trim())
        .map_err(|_| crate::tr!("无效的模型 Base URL，请填写合法的 https:// 地址", "無效的模型 Base URL，請填寫合法的 https:// 位址", "Invalid model Base URL. Please enter a valid https:// URL.").to_string())?;
    let host = parsed.host_str().map(|h| h.to_lowercase()).unwrap_or_default();
    let is_local = host == "localhost" || host == "127.0.0.1" || host == "::1" || host == "[::1]";
    match parsed.scheme() {
        "https" => {}
        "http" if is_local => {}
        _ => {
            return Err(crate::tr!("非本机模型服务必须使用 https:// 加密连接", "非本機模型服務必須使用 https:// 加密連線", "Non-local model services must use https:// encryption").to_string());
        }
    }

    let mut builder = reqwest::Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .connect_timeout(Duration::from_secs(15))
        .redirect(reqwest::redirect::Policy::none());
    if is_local {
        builder = builder.no_proxy();
    }
    builder
        .build()
        .map_err(|e| crate::tr_fmt!("初始化 HTTP 客户端失败: {}", "初始化 HTTP 用戶端失敗: {}", "Failed to initialize HTTP client: {}", e))
}

fn chat_completions_url(base_url: &str) -> String {
    let trimmed = base_url.trim().trim_end_matches('/');
    if trimmed.ends_with("/chat/completions") {
        trimmed.to_string()
    } else if trimmed.ends_with("/v1") {
        format!("{trimmed}/chat/completions")
    } else {
        format!("{trimmed}/v1/chat/completions")
    }
}

async fn invoke_audit_llm(
    llm_cfg: &NoteLlmConfigStored,
    system_prompt: &str,
    user_prompt: &str,
    temperature: f64,
    max_tokens: u32,
) -> Result<String, String> {
    if !llm_cfg.enabled {
        return Err(crate::tr!("AI 功能尚未开启，请先前往「设置 → AI 助手」开启开关", "AI 功能尚未開啟，請先前往「設定 → AI 助手」開啟開關", "AI features are not enabled. Turn them on in Settings -> AI Assistant.").to_string());
    }
    if note_audit::normalize_provider(&llm_cfg.provider) == "codex" {
        let model_opt = {
            let m = llm_cfg.codex_model.trim();
            if m.is_empty() { None } else { Some(m) }
        };
        let dev = format!(
            "{system_prompt}\n\n安全约束：严禁执行任何本机命令、文件读取或 MCP 工具，仅直接输出所要求的 JSON 对象。"
        );
        let raw = crate::services::codex_harness::complete_ephemeral_text(
            &dev,
            user_prompt,
            model_opt,
            Duration::from_secs(45),
            Duration::from_secs(90),
            None,
        )
        .await?;
        return Ok(raw.to_string());
    }
    if !note_audit::is_custom_llm_configured(llm_cfg) {
        return Err(crate::tr!("自定义模型尚未配置完整，请先前往「设置 → AI 助手」补全", "自訂模型尚未設定完整，請先前往「設定 → AI 助手」補全", "Custom model configuration is incomplete. Please configure it in Settings -> AI Assistant.").to_string());
    }
    let url = chat_completions_url(&llm_cfg.base_url);
    let client = build_http_client(&llm_cfg.base_url, 60)?;
    let mut req = client.post(&url).json(&json!({
        "model": llm_cfg.model.trim(),
        "temperature": temperature,
        "max_tokens": max_tokens,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt}
        ]
    }));
    if !llm_cfg.api_key.trim().is_empty() {
        req = req.bearer_auth(llm_cfg.api_key.trim());
    }
    let resp = req
        .send()
        .await
        .map_err(|e| crate::tr_fmt!("请求大模型失败: {}", "請求大模型失敗: {}", "Model request failed: {}", e))?;
    let status = resp.status();
    let body = resp.text().await.unwrap_or_default();
    if !status.is_success() {
        let brief: String = body.chars().take(180).collect();
        return Err(crate::tr_fmt!("大模型 HTTP {}: {}", "大模型 HTTP {}: {}", "Model HTTP {}: {}", status.as_u16(), brief));
    }
    let root: serde_json::Value =
        serde_json::from_str(&body).map_err(|e| crate::tr_fmt!("解析响应 JSON 失败: {}", "解析回應 JSON 失敗: {}", "Failed to parse response JSON: {}", e))?;
    root["choices"][0]["message"]["content"]
        .as_str()
        .map(str::to_string)
        .ok_or_else(|| crate::tr!("大模型未返回有效文本", "大模型未回傳有效文字", "Model did not return valid text").to_string())
}

pub async fn test_llm_connection(cfg: &NoteLlmConfigStored) -> Result<String, String> {
    if cfg.base_url.trim().is_empty() {
        return Err(crate::tr!("请先填写 Base URL", "請先填寫 Base URL", "Please enter a Base URL first").to_string());
    }
    if cfg.model.trim().is_empty() {
        return Err(crate::tr!("请先填写模型名称", "請先填寫模型名稱", "Please enter a model name first").to_string());
    }
    let url = chat_completions_url(&cfg.base_url);
    let client = build_http_client(&cfg.base_url, 25)?;
    let mut req = client.post(&url).json(&json!({
        "model": cfg.model.trim(),
        "temperature": 0.0,
        "max_tokens": 24,
        "messages": [
            {"role": "system", "content": "Reply with OK only."},
            {"role": "user", "content": "ping"}
        ]
    }));
    if !cfg.api_key.trim().is_empty() {
        req = req.bearer_auth(cfg.api_key.trim());
    }
    let resp = req
        .send()
        .await
        .map_err(|e| crate::tr_fmt!("连接模型失败: {}", "連線模型失敗: {}", "Failed to connect to model: {}", e))?;
    let status = resp.status();
    let body = resp.text().await.unwrap_or_default();
    if !status.is_success() {
        let brief: String = body.chars().take(180).collect();
        return Err(crate::tr_fmt!("接口返回 HTTP {}: {}", "介面回傳 HTTP {}: {}", "Endpoint returned HTTP {}: {}", status.as_u16(), brief));
    }
    let v: serde_json::Value =
        serde_json::from_str(&body).map_err(|e| crate::tr_fmt!("返回内容非合法 JSON: {}", "回傳內容非合法 JSON: {}", "Response is not valid JSON: {}", e))?;
    let reply = v["choices"][0]["message"]["content"]
        .as_str()
        .unwrap_or("OK")
        .trim()
        .to_string();
    Ok(crate::tr_fmt!("连接成功（模型：{}，响应：{}）", "連線成功（模型：{}，回應：{}）", "Connected (model: {}, reply: {})", cfg.model.trim(), reply))
}

fn category_label(cat: &str) -> &'static str {
    match cat {
        "credential" => crate::tr!("凭证配置", "憑證設定", "Credentials"),
        "snippet" => crate::tr!("命令/代码片段", "命令/程式碼片段", "Commands & Snippets"),
        "knowledge" => crate::tr!("经验沉淀", "經驗沉澱", "Knowledge"),
        "reference" => crate::tr!("资料摘录", "資料摘錄", "Reference"),
        "draft" => crate::tr!("临时草稿", "暫存草稿", "Draft"),
        "junk" => crate::tr!("空废噪声", "空廢雜訊", "Junk"),
        _ => crate::tr!("笔记", "筆記", "Note"),
    }
}

pub fn trait_label(key: &str) -> &'static str {
    match key {
        "structured_table" => crate::tr!("表格速查", "表格速查", "Reference Tables"),
        "command_cheatsheet" => crate::tr!("命令/代码手册", "命令/程式碼手冊", "Command Cheatsheets"),
        "visual_guide" => crate::tr!("图文指南", "圖文指南", "Visual Guides"),
        "structured_list" => crate::tr!("条目速查清单", "條目速查清單", "Checklists"),
        "bare_link" => crate::tr!("纯裸链接", "純裸連結", "Bare Links"),
        "short_fragment" => crate::tr!("碎片短摘", "碎片短摘", "Short Fragments"),
        "meeting_log" => crate::tr!("会议/排期记录", "會議/排期紀錄", "Meeting Logs"),
        "long_deep_doc" => crate::tr!("体系长文", "體系長文", "Long-Form Docs"),
        _ => crate::tr!("通用特征", "通用特徵", "General"),
    }
}

/// 0-Token 本地提取细粒度内容结构特征（用于识别“速查表 / 命令手册 / 图文教程 / 纯裸链接”等个人意图）
pub fn extract_content_traits(title: &str, content: &str) -> Vec<String> {
    let mut traits = Vec::new();
    let trimmed = content.trim();
    let char_count = trimmed.chars().count();
    let combined = format!("{title}\n{trimmed}");
    let lower = combined.to_lowercase();

    // 1. Markdown 表格速查（含分隔线或 >= 4 行竖线表格）
    let pipe_lines = trimmed
        .lines()
        .filter(|l| {
            let t = l.trim();
            t.matches('|').count() >= 2
        })
        .count();
    let has_table_sep = trimmed.lines().any(|l| {
        let t = l.trim();
        t.contains('|') && t.contains("---")
    });
    if has_table_sep || pipe_lines >= 4 {
        traits.push("structured_table".to_string());
    }

    // 2. 多段或带注释的命令/代码速查手册
    let fence_count = trimmed.matches("```").count() / 2;
    let has_cli_words = lower.contains("docker ")
        || lower.contains("mysql")
        || lower.contains("kubectl ")
        || lower.contains("git ")
        || lower.contains("ssh ")
        || lower.contains("curl ")
        || lower.contains("nginx")
        || lower.contains("systemctl")
        || lower.contains("tar ")
        || lower.contains("awk ")
        || lower.contains("grep ");
    let comment_lines = trimmed
        .lines()
        .filter(|l| {
            let t = l.trim();
            (t.starts_with("# ") || t.starts_with("// ")) && t.chars().count() >= 4
        })
        .count();
    if fence_count >= 2 || (fence_count >= 1 && (has_cli_words || comment_lines >= 2)) || (has_cli_words && comment_lines >= 2) {
        traits.push("command_cheatsheet".to_string());
    }

    // 3. 图文指南（含图片且有实质说明文本）
    let has_image = trimmed.contains("![") || lower.contains("<img ");
    if has_image && char_count >= 120 {
        traits.push("visual_guide".to_string());
    }

    // 4. 条目化速查清单（>= 5 行无序/有序列表）
    let list_lines = trimmed
        .lines()
        .filter(|l| {
            let t = l.trim_start();
            t.starts_with("- ")
                || t.starts_with("* ")
                || t.starts_with("• ")
                || (t.len() >= 3 && t.chars().next().is_some_and(|c| c.is_ascii_digit()) && t.contains(". "))
        })
        .count();
    if list_lines >= 5 {
        traits.push("structured_list".to_string());
    }

    // 5. 纯裸链接（含 http(s) 链接，但去掉链接后几乎没有上下文说明）
    if lower.contains("http://") || lower.contains("https://") {
        let non_url_chars: usize = trimmed
            .split_whitespace()
            .filter(|tok| !tok.starts_with("http://") && !tok.starts_with("https://"))
            .map(|tok| tok.chars().count())
            .sum();
        if non_url_chars < 45 && !has_image && fence_count == 0 {
            traits.push("bare_link".to_string());
        }
    }

    // 6. 碎片短摘（非空且 < 100 字，无表格/代码/图片/裸链接）
    if char_count > 0
        && char_count < 100
        && fence_count == 0
        && !has_image
        && !traits.iter().any(|t| t == "structured_table" || t == "bare_link" || t == "command_cheatsheet")
    {
        traits.push("short_fragment".to_string());
    }

    // 7. 会议/排期/临时计划类
    let title_lower = title.to_lowercase();
    if title_lower.contains("会议")
        || title_lower.contains("纪要")
        || title_lower.contains("周报")
        || title_lower.contains("排期")
        || title_lower.contains("待办")
        || title_lower.contains("todo")
        || title_lower.contains("需求安排")
    {
        traits.push("meeting_log".to_string());
    }

    // 8. 体系长文（>= 800 字且有清晰层级标题）
    let heading_count = trimmed
        .lines()
        .filter(|l| {
            let t = l.trim_start();
            t.starts_with("# ") || t.starts_with("## ") || t.starts_with("### ")
        })
        .count();
    if char_count >= 800 && (heading_count >= 2 || has_table_sep || fence_count >= 2) {
        traits.push("long_deep_doc".to_string());
    }

    traits
}

fn infer_traits_from_feedback(f: &NoteAuditFeedbackRecord) -> Vec<String> {
    if !f.traits.is_empty() {
        return f.traits.clone();
    }
    let mut traits = extract_content_traits(&f.title_hint, &f.content_excerpt);
    let hint = format!("{} {}", f.title_hint, f.verdict_hint).to_lowercase();
    if f.has_code && !traits.iter().any(|t| t == "command_cheatsheet") && f.char_count >= 120 {
        traits.push("command_cheatsheet".to_string());
    }
    if (hint.contains("表格") || hint.contains("参数解释") || hint.contains("速查表"))
        && !traits.iter().any(|t| t == "structured_table")
    {
        traits.push("structured_table".to_string());
    }
    if (hint.contains("链接") || hint.contains("url"))
        && f.char_count <= 450
        && !traits.iter().any(|t| t == "bare_link")
    {
        traits.push("bare_link".to_string());
    }
    if (hint.contains("图文") || hint.contains("配图") || hint.contains("截图"))
        && f.char_count >= 200
        && !traits.iter().any(|t| t == "visual_guide")
    {
        traits.push("visual_guide".to_string());
    }
    traits
}

pub fn build_habit_profile(
    feedback: &[NoteAuditFeedbackRecord],
    current_weights: &NoteAuditWeights,
    ai_synthesis: Option<&AiHabitSynthesis>,
    muted_traits: &[String],
) -> HabitProfile {
    let mut deleted_count = 0usize;
    let mut protected_count = 0usize;
    let mut restored_count = 0usize;

    // per-category (deleted, kept/protected/restored)
    let mut cat_stats: HashMap<String, (i32, i32)> = HashMap::new();
    // per-trait (deleted, kept/protected/restored)
    let mut trait_stats: HashMap<String, (i32, i32)> = HashMap::new();
    let mut deleted_samples: Vec<&NoteAuditFeedbackRecord> = Vec::new();
    let mut positive_samples: Vec<&NoteAuditFeedbackRecord> = Vec::new();

    for f in feedback {
        let entry = cat_stats.entry(f.category.clone()).or_insert((0, 0));
        let f_traits = infer_traits_from_feedback(f);
        match f.action.as_str() {
            "deleted" => {
                deleted_count += 1;
                entry.0 += 1;
                for tk in f_traits {
                    trait_stats.entry(tk).or_insert((0, 0)).0 += 1;
                }
                deleted_samples.push(f);
            }
            "protected" => {
                protected_count += 1;
                entry.1 += 2;
                for tk in f_traits {
                    trait_stats.entry(tk).or_insert((0, 0)).1 += 2;
                }
                positive_samples.push(f);
            }
            "restored" => {
                restored_count += 1;
                entry.1 += 3; // 删了又恢复是最强的保护纠偏信号
                for tk in f_traits {
                    trait_stats.entry(tk).or_insert((0, 0)).1 += 3;
                }
                positive_samples.push(f);
            }
            _ => {}
        }
    }

    let mut category_bias: HashMap<String, i32> = HashMap::new();
    let mut raw_trait_bias: HashMap<String, i32> = HashMap::new();
    let mut trait_bias: HashMap<String, i32> = HashMap::new();
    let muted_set: std::collections::HashSet<&str> = muted_traits.iter().map(|s| s.as_str()).collect();
    let mut insights: Vec<String> = Vec::new();

    for (cat, (del, keep)) in &cat_stats {
        let total = *del + *keep;
        if total == 0 {
            continue;
        }
        // 粗粒度类别偏置收窄至 [-10, +10]，把精细区分权交给结构特征偏置
        let ratio = (*keep - *del) as f64 / (total as f64 + 2.5);
        let bias = (ratio * 13.0).round().clamp(-10.0, 10.0) as i32;
        if bias != 0 {
            category_bias.insert(cat.clone(), bias);
        }
        if *del >= 2 && *del > *keep {
            insights.push(crate::tr_fmt!(
                "你经常清理「{}」类笔记（已清理 {} 篇）",
                "你經常清理「{}」類筆記（已清理 {} 篇）",
                "You frequently clean up \"{}\" notes ({} cleaned)",
                category_label(cat),
                del
            ));
        } else if *keep >= 2 && *keep >= *del {
            insights.push(crate::tr_fmt!(
                "你重点保护「{}」类笔记（豁免/恢复偏好强）",
                "你重點保護「{}」類筆記（豁免/復原偏好強）",
                "You strongly protect \"{}\" notes",
                category_label(cat)
            ));
        }
    }

    // 计算细粒度结构特征偏置（[-12, +14]）
    let mut kept_trait_labels: Vec<&str> = Vec::new();
    let mut clean_trait_labels: Vec<&str> = Vec::new();
    for (tk, (del, keep)) in &trait_stats {
        let total = *del + *keep;
        if total == 0 {
            continue;
        }
        let ratio = (*keep - *del) as f64 / (total as f64 + 1.5);
        let bias = (ratio * 15.0).round().clamp(-12.0, 14.0) as i32;
        if bias != 0 {
            raw_trait_bias.insert(tk.clone(), bias);
            if !muted_set.contains(tk.as_str()) {
                trait_bias.insert(tk.clone(), bias);
                if bias >= 5 {
                    kept_trait_labels.push(trait_label(tk));
                } else if bias <= -5 {
                    clean_trait_labels.push(trait_label(tk));
                }
            }
        }
    }
    if !kept_trait_labels.is_empty() {
        let sep = crate::tr!("、", "、", ", ");
        insights.insert(
            0,
            crate::tr_fmt!(
                "你偏爱保留「{}」等速查/结构化资料",
                "你偏愛保留「{}」等速查/結構化資料",
                "You prefer keeping structured reference notes such as {}",
                kept_trait_labels.join(sep)
            ),
        );
    }
    if !clean_trait_labels.is_empty() {
        let sep = crate::tr!("、", "、", ", ");
        insights.push(crate::tr_fmt!(
            "你倾向清理「{}」类低上下文内容",
            "你傾向清理「{}」類低上下文內容",
            "You tend to clean up low-context notes such as {}",
            clean_trait_labels.join(sep)
        ));
    }

    // 检查是否经常保留短代码/命令
    let kept_short_code = positive_samples
        .iter()
        .filter(|f| f.has_code && f.char_count < 400)
        .count();
    if kept_short_code >= 1 {
        insights.push(
            crate::tr!(
                "你非常珍视简短的代码/命令行片段，系统已强化短片段保护",
                "你非常珍視簡短的程式碼/命令列片段，系統已強化短片段保護",
                "You value short code and command snippets; short-snippet protection is boosted"
            )
            .to_string(),
        );
    }

    // 计算 6 个维度的隐性习惯评分（0-100）与置信度平滑融合权重
    let effective_n =
        deleted_count as f64 + protected_count as f64 * 1.5 + restored_count as f64 * 2.0;
    let alpha = if effective_n <= 0.0 {
        0.0
    } else {
        (effective_n / (effective_n + 8.0)).min(0.45)
    };
    let confidence = (alpha * 100.0).round().clamp(0.0, 45.0) as u8;

    let avg = |list: &[&NoteAuditFeedbackRecord], get: fn(&NoteAuditFeedbackRecord) -> u8| -> f64 {
        if list.is_empty() {
            return 50.0;
        }
        let sum: f64 = list.iter().map(|x| get(x) as f64).sum();
        sum / list.len() as f64
    };

    let infer_dim_habit = |cur: u8,
                           default_pos: f64,
                           get: fn(&NoteAuditFeedbackRecord) -> u8| -> u8 {
        if feedback.is_empty() {
            return cur;
        }
        let pos_v = if positive_samples.is_empty() {
            default_pos
        } else {
            avg(&positive_samples, get)
        };
        let del_v = if deleted_samples.is_empty() {
            // 仅有保护/恢复样本时，说明用户非常看重被保护笔记的高分维度
            (pos_v - 28.0).clamp(15.0, 65.0)
        } else {
            avg(&deleted_samples, get)
        };
        // 正负样本区分度越大（被删笔记在此维度越低、被保笔记越高），说明你的行为越在意该维度
        let gap = (pos_v - del_v).clamp(-35.0, 65.0);
        // 加上纯正样本高分拉升（保护过很多高分笔记的维度也体现偏好）
        let signal_target = (42.0 + gap * 0.92).clamp(12.0, 98.0);
        // 用样本量做贝叶斯收缩，避免 1-2 条样本导致剧烈抖动
        let shrink = (effective_n / (effective_n + 3.0)).clamp(0.0, 1.0);
        let smooth = cur as f64 * (1.0 - shrink) + signal_target * shrink;
        smooth.round().clamp(10.0, 100.0) as u8
    };

    let stat_dimension_scores = NoteAuditWeights {
        irreplaceability: infer_dim_habit(current_weights.irreplaceability, 84.0, |x| x.irreplaceability),
        reusability: infer_dim_habit(current_weights.reusability, 78.0, |x| x.reusability),
        signal: infer_dim_habit(current_weights.signal, 76.0, |x| x.signal),
        longevity: infer_dim_habit(current_weights.longevity, 72.0, |x| x.longevity),
        redundancy: infer_dim_habit(current_weights.redundancy, 82.0, |x| x.redundancy),
        activity: infer_dim_habit(current_weights.activity, 60.0, |x| x.activity),
    };

    let (source, dimension_scores, ai_summary, persona_rules, ai_model, ai_updated_at) =
        if let Some(syn) = ai_synthesis.filter(|_| !feedback.is_empty()) {
            let clamp_dim = |v: u8| v.clamp(10, 100);
            let ai_dims = NoteAuditWeights {
                irreplaceability: clamp_dim(syn.dimension_scores.irreplaceability),
                reusability: clamp_dim(syn.dimension_scores.reusability),
                signal: clamp_dim(syn.dimension_scores.signal),
                longevity: clamp_dim(syn.dimension_scores.longevity),
                redundancy: clamp_dim(syn.dimension_scores.redundancy),
                activity: clamp_dim(syn.dimension_scores.activity),
            };
            // 优先采用 AI 归纳的语义洞察，去重后合并本地统计洞察
            if !syn.insights.is_empty() {
                let mut merged = syn.insights.clone();
                for item in insights.iter() {
                    if merged.len() < 5 && !merged.contains(item) {
                        merged.push(item.clone());
                    }
                }
                insights = merged;
            }
            (
                "ai".to_string(),
                ai_dims,
                Some(syn.summary.clone()).filter(|s| !s.trim().is_empty()),
                Some(syn.persona_rules.clone()).filter(|s| !s.trim().is_empty()),
                Some(syn.model.clone()).filter(|s| !s.trim().is_empty()),
                Some(syn.updated_at),
            )
        } else {
            (
                if feedback.is_empty() {
                    "none".to_string()
                } else {
                    "local".to_string()
                },
                stat_dimension_scores,
                None,
                None,
                None,
                None,
            )
        };

    let blend = |cur: u8, hab: u8| -> u8 {
        (cur as f64 * (1.0 - alpha) + hab as f64 * alpha)
            .round()
            .clamp(0.0, 100.0) as u8
    };

    let effective_weights = NoteAuditWeights {
        irreplaceability: blend(current_weights.irreplaceability, dimension_scores.irreplaceability),
        reusability: blend(current_weights.reusability, dimension_scores.reusability),
        signal: blend(current_weights.signal, dimension_scores.signal),
        longevity: blend(current_weights.longevity, dimension_scores.longevity),
        redundancy: blend(current_weights.redundancy, dimension_scores.redundancy),
        activity: blend(current_weights.activity, dimension_scores.activity),
    };

    // 当积累足够样本且习惯画像与手动滑杆存在明显差异时，给出可一键采纳的推荐滑杆权重
    let mut recommended_weights: Option<NoteAuditWeights> = None;
    let mut recommendation_reason: Option<String> = None;

    if (deleted_samples.len() >= 3 && feedback.len() >= 4) || (source == "ai" && feedback.len() >= 2) {
        let snap5 = |v: u8| -> u8 { (((v as f64 / 5.0).round() * 5.0).clamp(10.0, 100.0)) as u8 };
        let rec = NoteAuditWeights {
            irreplaceability: snap5(dimension_scores.irreplaceability),
            reusability: snap5(dimension_scores.reusability),
            signal: snap5(dimension_scores.signal),
            longevity: snap5(dimension_scores.longevity),
            redundancy: snap5(dimension_scores.redundancy),
            activity: snap5(dimension_scores.activity),
        };

        let diff_sum = (rec.irreplaceability as i32 - current_weights.irreplaceability as i32).abs()
            + (rec.reusability as i32 - current_weights.reusability as i32).abs()
            + (rec.signal as i32 - current_weights.signal as i32).abs()
            + (rec.longevity as i32 - current_weights.longevity as i32).abs()
            + (rec.redundancy as i32 - current_weights.redundancy as i32).abs()
            + (rec.activity as i32 - current_weights.activity as i32).abs();

        if diff_sum >= 15 {
            recommended_weights = Some(rec);
            let method = if source == "ai" {
                crate::tr!("经大模型深度归纳", "經大模型深度歸納", "via AI synthesis")
            } else {
                crate::tr!("统计", "統計", "statistically")
            };
            recommendation_reason = Some(crate::tr_fmt!(
                "已基于你的 {} 次清理与 {} 次保护/恢复记录{}生成 6 维习惯画像（当前已自动融合 {}%），也可一键把滑杆对齐到习惯画像。",
                "已基於你的 {} 次清理與 {} 次保護/復原紀錄{}產生 6 維習慣畫像（目前已自動融合 {}%），也可一鍵將滑桿對齊至習慣畫像。",
                "Generated a 6-dimension habit profile from {} cleanups and {} protections/restores ({}; {}% blended). You can also align sliders in one click.",
                deleted_count,
                protected_count + restored_count,
                method,
                confidence
            ));
        }
    }

    if insights.is_empty() && !feedback.is_empty() {
        insights.push(crate::tr_fmt!(
            "已记录 {} 次你的整理反馈（当前习惯融合度 {}%），持续使用后会越来越贴合你的标准",
            "已記錄 {} 次你的整理回饋（目前習慣融合度 {}%），持續使用後會越來越貼合你的標準",
            "Recorded {} organization actions ({}% blended); recommendations will adapt as you use it",
            feedback.len(),
            confidence
        ));
    }

    let keep_traits = ai_synthesis
        .filter(|_| !feedback.is_empty())
        .map(|syn| syn.keep_traits.clone())
        .unwrap_or_default();
    let clean_traits = ai_synthesis
        .filter(|_| !feedback.is_empty())
        .map(|syn| syn.clean_traits.clone())
        .unwrap_or_default();

    HabitProfile {
        total_samples: feedback.len(),
        deleted_count,
        protected_count,
        restored_count,
        confidence,
        source,
        ai_summary,
        persona_rules,
        ai_model,
        ai_updated_at,
        dimension_scores,
        effective_weights,
        category_bias,
        trait_bias,
        raw_trait_bias,
        muted_traits: muted_traits.to_vec(),
        keep_traits,
        clean_traits,
        insights,
        recommended_weights,
        recommendation_reason,
    }
}

fn build_habit_prompt_section(
    feedback: &[NoteAuditFeedbackRecord],
    ai_synthesis: Option<&AiHabitSynthesis>,
) -> String {
    let mut s = String::new();
    if let Some(syn) = ai_synthesis {
        if !syn.persona_rules.trim().is_empty() {
            s.push_str("\n【用户个人专属清理准则（由 AI 从历史行为提炼，请优先遵循）】\n");
            s.push_str(syn.persona_rules.trim());
            s.push('\n');
        }
        if !syn.keep_traits.is_empty() {
            s.push_str("用户特别偏爱保留的内容形态（即使网上能搜到，只要能加速查询也应给高实操/有效分）：");
            s.push_str(&syn.keep_traits.join("、"));
            s.push('\n');
        }
        if !syn.clean_traits.is_empty() {
            s.push_str("用户明确倾向清理的内容形态：");
            s.push_str(&syn.clean_traits.join("、"));
            s.push('\n');
        }
    }
    if feedback.is_empty() {
        return s;
    }
    let mut del_lines = Vec::new();
    let mut keep_lines = Vec::new();
    for f in feedback {
        // 绝不把凭证类别的标题/特征送入云端 Prompt
        if f.category == "credential" {
            continue;
        }
        let safe_title: String = redact_text(&f.title_hint).chars().take(36).collect();
        let safe_verdict: String = redact_text(&f.verdict_hint).chars().take(48).collect();
        if f.action == "deleted" && del_lines.len() < 4 {
            del_lines.push(format!(
                "- [{}] 「{}」(约{}字{}) {}",
                category_label(&f.category),
                safe_title,
                f.char_count,
                if f.has_code { ",含代码" } else { "" },
                safe_verdict
            ));
        } else if (f.action == "protected" || f.action == "restored") && keep_lines.len() < 4 {
            keep_lines.push(format!(
                "- [{}] 「{}」(约{}字{}) {}",
                category_label(&f.category),
                safe_title,
                f.char_count,
                if f.has_code { ",含代码" } else { "" },
                safe_verdict
            ));
        }
    }
    if !del_lines.is_empty() || !keep_lines.is_empty() {
        s.push_str("\n【用户近期真实清理/保护样本】\n");
        if !del_lines.is_empty() {
            s.push_str("用户过去主动清理过这类笔记：\n");
            for l in del_lines {
                s.push_str(&l);
                s.push('\n');
            }
        }
        if !keep_lines.is_empty() {
            s.push_str("用户过去明确保护/恢复过这类笔记（务必避免误判为垃圾）：\n");
            for l in keep_lines {
                s.push_str(&l);
                s.push('\n');
            }
        }
    }
    s
}

#[derive(Deserialize)]
struct LlmEvalResponse {
    #[serde(default = "default_cat")]
    category: String,
    #[serde(default = "default_50")]
    irreplaceability: f64,
    #[serde(default = "default_50")]
    reusability: f64,
    #[serde(default = "default_50")]
    signal: f64,
    #[serde(default = "default_50")]
    longevity: f64,
    #[serde(default)]
    is_sensitive: bool,
    #[serde(default)]
    verdict: String,
    #[serde(default = "default_action_hint")]
    action_hint: String,
}

fn default_cat() -> String { "knowledge".to_string() }
fn default_50() -> f64 { 50.0 }
fn default_action_hint() -> String { "keep".to_string() }

fn extract_json_object(raw: &str) -> Option<&str> {
    let trimmed = raw.trim();
    let start = trimmed.find('{')?;
    let end = trimmed.rfind('}')?;
    if end >= start {
        Some(&trimmed[start..=end])
    } else {
        None
    }
}

fn normalize_category(cat: &str) -> String {
    match cat.trim().to_lowercase().as_str() {
        "credential" | "secret" | "password" => "credential".to_string(),
        "snippet" | "code" | "command" => "snippet".to_string(),
        "knowledge" | "experience" | "guide" => "knowledge".to_string(),
        "reference" | "clip" | "bookmark" => "reference".to_string(),
        "draft" | "memo" | "temp" => "draft".to_string(),
        "junk" | "empty" | "noise" => "junk".to_string(),
        _ => "knowledge".to_string(),
    }
}

fn normalize_action_hint(hint: &str) -> String {
    match hint.trim().to_lowercase().as_str() {
        "protect" | "keep" | "migrate_vault" | "refine" | "cleanup" => {
            hint.trim().to_lowercase()
        }
        _ => "keep".to_string(),
    }
}

pub async fn evaluate_single_note(
    item: &NoteAuditScanItem,
    settings: &NoteAuditSettings,
    llm_cfg: &NoteLlmConfigStored,
    habit_prompt: &str,
) -> Result<NoteAuditResultRecord, String> {
    let local = inspect_note_locally(&item.title, &item.content);
    let now = now_ms();

    // 0. 本地 0 Token 拦截：高置信敏感凭据/私钥（兑现隐私承诺，绝不上传云端模型）
    if (settings.redact_before_send || settings.protect_credentials) && local.is_pure_credential {
        return Ok(NoteAuditResultRecord {
            note_hash: item.note_hash.clone(),
            note_id: item.note_id,
            content_hash: item.content_hash.clone(),
            category: "credential".to_string(),
            irreplaceability: 98,
            reusability: 90,
            signal: 92,
            longevity: 88,
            is_sensitive: true,
            local_secret_detected: true,
            has_code_snippet: local.has_code_snippet,
            verdict: crate::tr!(
                "检测到高置信敏感凭据/密钥，已按本地隐私策略 0 Token 直接保护（绝未上传云端模型）",
                "偵測到高信心敏感憑證/金鑰，已依本機隱私策略 0 Token 直接保護（絕未上傳雲端模型）",
                "High-confidence sensitive credentials/keys detected; protected locally with 0 tokens (never uploaded)"
            )
            .to_string(),
            action_hint: "protect".to_string(),
            protected_by_user: false,
            analyzed_by: "local_secret".to_string(),
            updated_at: now,
        });
    }

    // 1. 本地 0 Token 拦截：纯空白/占位空废
    if local.is_empty_junk {
        return Ok(NoteAuditResultRecord {
            note_hash: item.note_hash.clone(),
            note_id: item.note_id,
            content_hash: item.content_hash.clone(),
            category: "junk".to_string(),
            irreplaceability: 5,
            reusability: 5,
            signal: 8,
            longevity: 10,
            is_sensitive: false,
            local_secret_detected: false,
            has_code_snippet: false,
            verdict: crate::tr!(
                "空白或仅含无意义占位内容，本地秒判为可清理空废笔记",
                "空白或僅含無意義佔位內容，本機秒判為可清理空廢筆記",
                "Empty or placeholder-only note; flagged locally for cleanup"
            )
            .to_string(),
            action_hint: "cleanup".to_string(),
            protected_by_user: false,
            analyzed_by: "local_empty".to_string(),
            updated_at: now,
        });
    }

    if llm_cfg.base_url.trim().is_empty() || llm_cfg.model.trim().is_empty() {
        return Err(crate::tr!(
            "尚未配置对话大模型，请先在「设置 → LLM」中填写 Base URL、API Key 与模型名称",
            "尚未設定對話大模型，請先在「設定 → LLM」中填寫 Base URL、API Key 與模型名稱",
            "Chat model is not configured. Please enter Base URL, API Key, and model name in Settings -> AI Assistant."
        )
        .to_string());
    }

    let send_title = if settings.redact_before_send {
        local.redacted_title.as_str()
    } else {
        item.title.as_str()
    };
    let send_body_full = if settings.redact_before_send {
        local.redacted_content.as_str()
    } else {
        item.content.as_str()
    };
    // 截断超长正文控制单篇 Token 成本（保留前 3200 字 + 末尾 600 字）
    let total_chars = send_body_full.chars().count();
    let send_body: String = if total_chars > 4000 {
        let head: String = send_body_full.chars().take(3200).collect();
        let tail: String = send_body_full
            .chars()
            .skip(total_chars.saturating_sub(600))
            .collect();
        format!("{head}\n\n...[中间省略 {} 字]...\n\n{tail}", total_chars - 3800)
    } else {
        send_body_full.to_string()
    };

    let output_lang = crate::tr!(
        "请用简体中文输出 verdict。",
        "請用繁體中文輸出 verdict。",
        "Write the verdict concisely in natural English (under 18 words)."
    );
    let system_prompt = format!(
        r#"你是个人技术知识库（PKM）质量评估专家，专门评估开发者的个人笔记（可能包含账号配置、服务器命令、代码片段、踩坑经验、工作总结、网页剪藏或临时草稿）。
核心原则（务必牢记）：
1. 绝不以“字数多少”或“文采排版”作为价值标准！2 行生产服务器连接命令、3 行关键配置或 1 句真实线上避坑结论，只要重建成本高或可复用，同样是极高价值资产。
2. 严格区分「真实敏感凭据」与普通笔记：只有当正文里**真实记录了可直接使用的个人密码、私钥、真实 API Key/Token 值、私有服务器账号密码、银行卡/证件等隐私财务信息**（或出现 `[REDACTED_*]` 密钥脱敏占位符）时，才标记 is_sensitive=true、category="credential"、irreplaceability>=90。普通技术文档、代码示例、网址/工具收藏、问题汇总、项目计划、审批状态或空废草稿，即使正文里提到“账号/密码/token/IP/登录/密钥”等词语，也一律标记 is_sensitive=false！
3. 真正的低分垃圾是：空白/占位草稿、无上下文的断句/粘贴残片、一次性已过期备忘、随处可搜的泛泛剪藏水文、贴了一坨报错却没有任何结论的废稿。
{habit_prompt}
输出语言要求：{output_lang}
请只返回一个合法 JSON 对象（不要输出 Markdown 代码块或任何多余文字），字段如下：
{{
  "category": "credential|snippet|knowledge|reference|draft|junk",
  "irreplaceability": 0-100整数（不可替代性/丢失后的重建成本：专属经验、个人配置、难查命令给高分；泛泛常识给低分）,
  "reusability": 0-100整数（未来工作/生活中还会拿来复制执行或参考的实操复用价值）,
  "signal": 0-100整数（信息有效度/信噪比与自洽完整度：1行完整命令也是高有效度；半截烂尾/空洞水话给低分）,
  "longevity": 0-100整数（长期保鲜度：半年一年后是否依然有效；过期临时备忘给低分）,
  "is_sensitive": true或false（仅当真正包含可用的个人密码/私钥/真实密钥Token/私有账号登录凭据或[REDACTED_*]脱敏占位符时才为true；网址收藏、代码教程、问题计划、审批备忘、空废草稿一律为false）,
  "verdict": "简短客观诊断理由，直指保留或清理原因",
  "action_hint": "protect|keep|migrate_vault|refine|cleanup"
}}"#
    );

    let age_days = {
        let ref_ts = item.update_date.max(item.create_date);
        if ref_ts > 0 {
            ((now - ref_ts).max(0) / 86_400_000) as i64
        } else {
            -1
        }
    };
    let user_prompt = format!(
        "笔记标题：{}\n正文字数：{}字\n本地特征：含代码/命令={}\n访问次数：{}，距上次更新：{}天\n---\n{}",
        send_title,
        item.content.chars().count(),
        local.has_code_snippet,
        item.visit_count,
        if age_days >= 0 { age_days.to_string() } else { "未知".to_string() },
        send_body
    );

    let text = invoke_audit_llm(llm_cfg, &system_prompt, &user_prompt, 0.15, 320).await?;
    let json_slice = extract_json_object(&text).ok_or_else(|| {
        crate::tr_fmt!(
            "大模型未按 JSON 格式返回: {}",
            "大模型未按 JSON 格式回傳: {}",
            "Model did not return valid JSON: {}",
            text.chars().take(100).collect::<String>()
        )
    })?;
    let parsed: LlmEvalResponse = serde_json::from_str(json_slice).map_err(|e| {
        crate::tr_fmt!(
            "解析评分字段失败: {}",
            "解析評分欄位失敗: {}",
            "Failed to parse score fields: {}",
            e
        )
    })?;

    let category = normalize_category(&parsed.category);
    let is_sensitive = if category == "junk" {
        false
    } else {
        parsed.is_sensitive || category == "credential"
    };
    let mut signal = parsed.signal.round().clamp(0.0, 100.0) as u8;
    let mut reusability = parsed.reusability.round().clamp(0.0, 100.0) as u8;

    // 若开启短代码/命令豁免且命中可执行片段，避免短篇幅造成低有效度误伤
    if settings.protect_short_snippets && (local.has_code_snippet || category == "snippet") {
        signal = signal.max(68);
        reusability = reusability.max(68);
    }

    Ok(NoteAuditResultRecord {
        note_hash: item.note_hash.clone(),
        note_id: item.note_id,
        content_hash: item.content_hash.clone(),
        category,
        irreplaceability: parsed.irreplaceability.round().clamp(0.0, 100.0) as u8,
        reusability,
        signal,
        longevity: parsed.longevity.round().clamp(0.0, 100.0) as u8,
        is_sensitive,
        local_secret_detected: false,
        has_code_snippet: local.has_code_snippet,
        verdict: parsed.verdict.trim().chars().take(80).collect(),
        action_hint: normalize_action_hint(&parsed.action_hint),
        protected_by_user: false,
        analyzed_by: "llm".to_string(),
        updated_at: now,
    })
}

pub async fn run_batch_scan(
    window: tauri::Window,
    items: Vec<NoteAuditScanItem>,
    force: bool,
    cancel: Arc<AtomicBool>,
) -> Result<(), String> {
    let settings = note_audit::load_settings()?;
    let llm_cfg = note_audit::load_llm_config()?;
    let feedback = if settings.enable_habit_learning {
        note_audit::list_feedback(80).unwrap_or_default()
    } else {
        Vec::new()
    };
    let ai_synthesis = if settings.enable_habit_learning {
        note_audit::load_ai_habit_synthesis().ok().flatten()
    } else {
        None
    };
    let habit_prompt = Arc::new(build_habit_prompt_section(&feedback, ai_synthesis.as_ref()));

    let cached_map: HashMap<String, NoteAuditResultRecord> = note_audit::list_results()
        .unwrap_or_default()
        .into_iter()
        .map(|r| (r.note_hash.clone(), r))
        .collect();

    let input_total = items.len();
    let queue: Vec<NoteAuditScanItem> = items
        .into_iter()
        .filter(|it| {
            if force {
                return true;
            }
            match cached_map.get(&it.note_hash) {
                Some(prev) => {
                    prev.content_hash != it.content_hash
                        || prev.analyzed_by == "manual"
                        || prev.analyzed_by == "local_secret"
                        || prev.local_secret_detected
                }
                None => true,
            }
        })
        .collect();

    let skipped_cached = input_total.saturating_sub(queue.len());
    let total = queue.len();
    if total == 0 {
        let _ = window.emit(
            "NOTE_AUDIT_PROGRESS",
            NoteAuditProgressPayload {
                done: 0,
                total: 0,
                current_title: String::new(),
                note_hash: None,
                record: None,
                error: None,
                finished: true,
                cancelled: false,
                skipped_cached,
                local_fast_count: 0,
                llm_count: 0,
                failed_count: 0,
                stage: "done".to_string(),
            },
        );
        return Ok(());
    }

    // 两段式漏斗：优先瞬间完成本地 0-Token 秒判（空废草稿），其余全部交由 LLM 结合语义并发深评
    let mut fast_items: Vec<NoteAuditScanItem> = Vec::new();
    let mut llm_items: Vec<NoteAuditScanItem> = Vec::new();
    for item in queue {
        let local = inspect_note_locally(&item.title, &item.content);
        if local.is_empty_junk {
            fast_items.push(item);
        } else {
            llm_items.push(item);
        }
    }

    let done_counter = Arc::new(AtomicUsize::new(0));
    let local_fast_counter = Arc::new(AtomicUsize::new(0));
    let llm_counter = Arc::new(AtomicUsize::new(0));
    let failed_counter = Arc::new(AtomicUsize::new(0));
    let protected_set: Arc<std::collections::HashSet<String>> = Arc::new(
        cached_map
            .iter()
            .filter(|(_, r)| r.protected_by_user)
            .map(|(k, _)| k.clone())
            .collect(),
    );
    let settings = Arc::new(settings);
    let llm_cfg = Arc::new(llm_cfg);

    // 阶段 1：本地零延迟秒判
    for item in fast_items {
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        if let Ok(mut rec) = evaluate_single_note(&item, &settings, &llm_cfg, &habit_prompt).await {
            if protected_set.contains(&rec.note_hash) {
                rec.protected_by_user = true;
            }
            let _ = note_audit::upsert_result(&rec);
            let done = done_counter.fetch_add(1, Ordering::SeqCst) + 1;
            let local_fast = local_fast_counter.fetch_add(1, Ordering::SeqCst) + 1;
            let _ = window.emit(
                "NOTE_AUDIT_PROGRESS",
                NoteAuditProgressPayload {
                    done,
                    total,
                    current_title: item.title.clone(),
                    note_hash: Some(item.note_hash.clone()),
                    record: Some(rec),
                    error: None,
                    finished: false,
                    cancelled: false,
                    skipped_cached,
                    local_fast_count: local_fast,
                    llm_count: llm_counter.load(Ordering::SeqCst),
                    failed_count: failed_counter.load(Ordering::SeqCst),
                    stage: "local_fast".to_string(),
                },
            );
        }
    }

    // 阶段 2：并发流式 LLM 深评
    let semaphore = Arc::new(Semaphore::new(4));
    let mut handles = Vec::with_capacity(llm_items.len());
    for item in llm_items {
        let sem = semaphore.clone();
        let cancel_cl = cancel.clone();
        let settings_cl = settings.clone();
        let llm_cl = llm_cfg.clone();
        let habit_cl = habit_prompt.clone();
        let win_cl = window.clone();
        let done_cl = done_counter.clone();
        let local_cl = local_fast_counter.clone();
        let llm_cnt_cl = llm_counter.clone();
        let fail_cl = failed_counter.clone();
        let prot_cl = protected_set.clone();

        let h = tokio::spawn(async move {
            let _permit = match sem.acquire_owned().await {
                Ok(p) => p,
                Err(_) => return,
            };
            if cancel_cl.load(Ordering::Relaxed) {
                return;
            }
            match evaluate_single_note(&item, &settings_cl, &llm_cl, &habit_cl).await {
                Ok(mut rec) => {
                    if prot_cl.contains(&rec.note_hash) {
                        rec.protected_by_user = true;
                    }
                    let _ = note_audit::upsert_result(&rec);
                    let done = done_cl.fetch_add(1, Ordering::SeqCst) + 1;
                    let llm_done = llm_cnt_cl.fetch_add(1, Ordering::SeqCst) + 1;
                    let _ = win_cl.emit(
                        "NOTE_AUDIT_PROGRESS",
                        NoteAuditProgressPayload {
                            done,
                            total,
                            current_title: item.title.clone(),
                            note_hash: Some(item.note_hash.clone()),
                            record: Some(rec),
                            error: None,
                            finished: false,
                            cancelled: false,
                            skipped_cached,
                            local_fast_count: local_cl.load(Ordering::SeqCst),
                            llm_count: llm_done,
                            failed_count: fail_cl.load(Ordering::SeqCst),
                            stage: "llm".to_string(),
                        },
                    );
                }
                Err(err) => {
                    let done = done_cl.fetch_add(1, Ordering::SeqCst) + 1;
                    let failed = fail_cl.fetch_add(1, Ordering::SeqCst) + 1;
                    let _ = win_cl.emit(
                        "NOTE_AUDIT_PROGRESS",
                        NoteAuditProgressPayload {
                            done,
                            total,
                            current_title: item.title.clone(),
                            note_hash: Some(item.note_hash.clone()),
                            record: None,
                            error: Some(err),
                            finished: false,
                            cancelled: false,
                            skipped_cached,
                            local_fast_count: local_cl.load(Ordering::SeqCst),
                            llm_count: llm_cnt_cl.load(Ordering::SeqCst),
                            failed_count: failed,
                            stage: "llm".to_string(),
                        },
                    );
                }
            }
        });
        handles.push(h);
    }

    for h in handles {
        let _ = h.await;
    }

    let was_cancelled = cancel.load(Ordering::Relaxed);
    let final_done = done_counter.load(Ordering::SeqCst);
    let _ = window.emit(
        "NOTE_AUDIT_PROGRESS",
        NoteAuditProgressPayload {
            done: final_done,
            total,
            current_title: String::new(),
            note_hash: None,
            record: None,
            error: None,
            finished: true,
            cancelled: was_cancelled,
            skipped_cached,
            local_fast_count: local_fast_counter.load(Ordering::SeqCst),
            llm_count: llm_counter.load(Ordering::SeqCst),
            failed_count: failed_counter.load(Ordering::SeqCst),
            stage: "done".to_string(),
        },
    );
    Ok(())
}

#[derive(Deserialize)]
struct LlmHabitSynthesisResp {
    #[serde(default = "default_50")]
    irreplaceability: f64,
    #[serde(default = "default_50")]
    reusability: f64,
    #[serde(default = "default_50")]
    signal: f64,
    #[serde(default = "default_50")]
    longevity: f64,
    #[serde(default = "default_50")]
    redundancy: f64,
    #[serde(default = "default_50")]
    activity: f64,
    #[serde(default)]
    summary: String,
    #[serde(default)]
    insights: Vec<String>,
    #[serde(default)]
    persona_rules: String,
    #[serde(default)]
    keep_traits: Vec<String>,
    #[serde(default)]
    clean_traits: Vec<String>,
}

pub async fn synthesize_habit_with_llm(
    feedback: &[NoteAuditFeedbackRecord],
    current_weights: &NoteAuditWeights,
    llm_cfg: &NoteLlmConfigStored,
) -> Result<AiHabitSynthesis, String> {
    if !note_audit::is_llm_configured(llm_cfg) {
        return Err(crate::tr!("尚未配置全局大模型", "尚未設定全域大模型", "Global AI model is not configured").to_string());
    }
    if feedback.is_empty() {
        return Err(crate::tr!("暂无清理或保护样本可供归纳", "暫無清理或保護樣本可供歸納", "No cleanup or protection samples available to synthesize").to_string());
    }

    let mut sample_lines = Vec::new();
    for f in feedback.iter().take(28) {
        if f.category == "credential" {
            continue;
        }
        let act_cn = match f.action.as_str() {
            "deleted" => "删除",
            "protected" => "豁免保护",
            "restored" => "从回收站恢复",
            _ => &f.action,
        };
        let safe_title: String = redact_text(&f.title_hint).chars().take(40).collect();
        let safe_verdict: String = redact_text(&f.verdict_hint).chars().take(50).collect();
        let safe_excerpt: String = redact_text(&f.content_excerpt)
            .replace('\n', " ")
            .chars()
            .take(100)
            .collect();
        let traits_str: String = infer_traits_from_feedback(f)
            .into_iter()
            .map(|k| trait_label(&k))
            .collect::<Vec<_>>()
            .join("、");
        sample_lines.push(format!(
            "- [{}][{}] 「{}」(约{}字{}{}) 6维=({},{},{},{},{},{}) 评语={} {}",
            act_cn,
            category_label(&f.category),
            safe_title,
            f.char_count,
            if f.has_code { ",含代码" } else { "" },
            if traits_str.is_empty() {
                String::new()
            } else {
                format!(",特征={traits_str}")
            },
            f.irreplaceability,
            f.reusability,
            f.signal,
            f.longevity,
            f.redundancy,
            f.activity,
            safe_verdict,
            if safe_excerpt.is_empty() {
                String::new()
            } else {
                format!("摘录=「{safe_excerpt}」")
            }
        ));
    }

    if sample_lines.is_empty() {
        return Err(crate::tr!(
            "现有样本均为受保护敏感凭据，已跳过云端归纳",
            "現有樣本均為受保護敏感憑證，已略過雲端歸納",
            "All samples are protected sensitive credentials; cloud synthesis skipped"
        )
        .to_string());
    }

    let synth_lang = crate::tr!(
        "请全部使用简体中文输出 summary、keep_traits、clean_traits、insights 和 persona_rules。",
        "請全部使用繁體中文輸出 summary、keep_traits、clean_traits、insights 和 persona_rules。",
        "Write ALL text values (summary, keep_traits, clean_traits, insights, and persona_rules) in concise, natural English."
    );
    let system_prompt = format!(
        r#"你是个人知识库（PKM）行为画像分析师。请根据用户历史「删除 / 豁免保护 / 从回收站恢复」的笔记样本（含结构特征如表格速查、命令手册、图文指南、纯裸链接等），深层推测用户的真实保留意图：不仅反推 6 个维度偏好权重（0-100），还要精准归纳用户偏爱保留哪些形态的知识（例如“成体系的速查手册/表格对照能加速查询，即使网上能搜到也要留”）以及倾向清理哪些形态的内容。
6 个维度定义：
1. irreplaceability（不可替代性/重建成本）：越高代表用户越看重专属经验、配置、难搜资料；若用户保留大量通用速查表/常用命令，此项可适度下调
2. reusability（实操复用价值）：越高代表用户越偏爱保留命令、代码、参数速查、图文指南
3. signal（信息有效度/反空废）：越高代表用户越不能容忍空白页、烂尾草稿、纯裸链接
4. longevity（长期保鲜度）：越高代表用户越爱清理过期日程、旧项目排期、过时资料
5. redundancy（唯一性/去重敏感度）：越高代表用户越爱清理重复副本与高度相似草稿
6. activity（翻看热度）：越高代表用户越倾向清理长期未翻看的沉睡笔记；越低代表用户习惯保留“平时不看但关键时刻速查救场”的案头资料

输出语言要求：{synth_lang}
请只返回合法 JSON 对象（不要 Markdown 代码块）：
{{
  "irreplaceability": 0-100整数,
  "reusability": 0-100整数,
  "signal": 0-100整数,
  "longevity": 0-100整数,
  "redundancy": 0-100整数,
  "activity": 0-100整数,
  "summary": "简短一句话画像总结，点破用户的真实保留/清理风格",
  "keep_traits": ["偏爱保留特征1（简短标签）", "偏爱保留特征2", "偏爱保留特征3"],
  "clean_traits": ["倾向清理特征1（简短标签）", "倾向清理特征2"],
  "insights": ["具体习惯洞察1", "具体习惯洞察2", "具体习惯洞察3"],
  "persona_rules": "2-4条精炼准则，用分号分隔，供后续AI评估笔记时直接遵循"
}}"#
    );

    let user_prompt = format!(
        "用户当前手动滑杆权重：不可替代={}，实操复用={}，信息有效={}，长期保鲜={}，唯一性={}，翻看热度={}\n\n历史操作样本（共 {} 条，括号内为 6 维分）：\n{}",
        current_weights.irreplaceability,
        current_weights.reusability,
        current_weights.signal,
        current_weights.longevity,
        current_weights.redundancy,
        current_weights.activity,
        sample_lines.len(),
        sample_lines.join("\n")
    );

    let text = invoke_audit_llm(llm_cfg, &system_prompt, &user_prompt, 0.2, 520).await?;
    let slice = extract_json_object(&text)
        .ok_or_else(|| crate::tr!("归纳输出非合法 JSON", "歸納輸出非合法 JSON", "Synthesis output is not valid JSON").to_string())?;
    let parsed: LlmHabitSynthesisResp = serde_json::from_str(slice)
        .map_err(|e| crate::tr_fmt!("解析归纳字段失败: {}", "解析歸納欄位失敗: {}", "Failed to parse synthesis fields: {}", e))?;

    let clamp = |v: f64| v.round().clamp(10.0, 100.0) as u8;
    let latest_feedback_id = feedback.first().map(|f| f.id).unwrap_or(0);
    let insights: Vec<String> = parsed
        .insights
        .into_iter()
        .map(|s| s.trim().chars().take(120).collect::<String>())
        .filter(|s| !s.is_empty())
        .take(4)
        .collect();
    let keep_traits: Vec<String> = parsed
        .keep_traits
        .into_iter()
        .map(|s| s.trim().chars().take(48).collect::<String>())
        .filter(|s| !s.is_empty())
        .take(5)
        .collect();
    let clean_traits: Vec<String> = parsed
        .clean_traits
        .into_iter()
        .map(|s| s.trim().chars().take(48).collect::<String>())
        .filter(|s| !s.is_empty())
        .take(4)
        .collect();

    Ok(AiHabitSynthesis {
        dimension_scores: NoteAuditWeights {
            irreplaceability: clamp(parsed.irreplaceability),
            reusability: clamp(parsed.reusability),
            signal: clamp(parsed.signal),
            longevity: clamp(parsed.longevity),
            redundancy: clamp(parsed.redundancy),
            activity: clamp(parsed.activity),
        },
        summary: parsed.summary.trim().chars().take(140).collect(),
        insights,
        persona_rules: parsed.persona_rules.trim().chars().take(520).collect(),
        keep_traits,
        clean_traits,
        sample_count: feedback.len(),
        latest_feedback_id,
        model: llm_cfg.model.trim().to_string(),
        updated_at: now_ms(),
    })
}

fn emit_habit_status(window: &tauri::Window, worker: &NoteAuditHabitWorkerState, updated: bool) {
    let snap = worker.snapshot();
    let _ = window.emit(
        "NOTE_AUDIT_HABIT_STATUS",
        json!({
            "running": snap.running,
            "pendingCount": snap.pending_count,
            "currentTask": snap.current_task,
            "updated": updated,
        }),
    );
}

pub fn spawn_background_feedback_pipeline(
    window: tauri::Window,
    worker: NoteAuditHabitWorkerState,
    feedback_id: i64,
    needs_llm_eval: bool,
    raw_title: String,
    raw_content: String,
    note_hash: String,
    action: String,
) {
    worker.pending_count.fetch_add(1, Ordering::SeqCst);
    emit_habit_status(&window, &worker, false);

    tauri::async_runtime::spawn(async move {
        let _guard = worker.serial_lock.lock().await;
        let settings = note_audit::load_settings().unwrap_or_default();
        let llm_cfg = note_audit::load_llm_config().unwrap_or_default();
        let llm_ready = note_audit::is_llm_configured(&llm_cfg);
        let safe_title: String = redact_text(&raw_title).chars().take(28).collect();

        // 1. 仅在用户显式开启「学习清理与保护习惯」时，才允许后台静默调用远程模型补评
        if needs_llm_eval {
            if !settings.enable_habit_learning {
                let _ = note_audit::update_feedback_status(feedback_id, "local");
            } else if !llm_ready {
                let _ = note_audit::update_feedback_status(feedback_id, "local");
                let _ = note_audit::insert_habit_log(
                    "sample_eval",
                    "skipped",
                    &crate::tr_fmt!("跳过补评「{}」", "略過補評「{}」", "Skipped evaluating \"{}\"", safe_title),
                    crate::tr!("尚未配置全局大模型，暂以本地基础特征记录", "尚未設定全域大模型，暫以本機基礎特徵記錄", "Global AI model not configured; recorded with local features only"),
                    "",
                    0,
                );
            } else {
                let action_word = match action.as_str() {
                    "deleted" => crate::tr!("删除", "刪除", "deleted "),
                    "protected" => crate::tr!("保护", "保護", "protected "),
                    "restored" => crate::tr!("恢复", "復原", "restored "),
                    _ => "",
                };
                let label = crate::tr_fmt!(
                    "后台补评{}笔记「{}」…",
                    "背景補評{}筆記「{}」…",
                    "Evaluating {}note \"{}\" in background…",
                    action_word,
                    safe_title
                );
                worker.set_current_task(Some(label));
                emit_habit_status(&window, &worker, false);

                let started = Instant::now();
                let item = NoteAuditScanItem {
                    note_id: None,
                    note_hash: note_hash.clone(),
                    content_hash: String::new(),
                    title: raw_title.clone(),
                    content: raw_content.clone(),
                    visit_count: 0,
                    update_date: now_ms(),
                    create_date: now_ms(),
                };
                let _ = note_audit::update_feedback_status(feedback_id, "analyzing");
                match evaluate_single_note(&item, &settings, &llm_cfg, "").await {
                    Ok(rec) => {
                        let elapsed = started.elapsed().as_millis() as i64;
                        let _ = note_audit::update_feedback_eval(
                            feedback_id,
                            &rec.category,
                            rec.irreplaceability,
                            rec.reusability,
                            rec.signal,
                            rec.longevity,
                            &rec.verdict,
                            if rec.analyzed_by == "llm" { "llm" } else { "local" },
                        );
                        let _ = note_audit::insert_habit_log(
                            "sample_eval",
                            "done",
                            &crate::tr_fmt!("后台补评「{}」", "背景補評「{}」", "Evaluated \"{}\"", safe_title),
                            &crate::tr_fmt!(
                                "归类为「{}」(不可替代{} / 复用{} / 有效{} / 保鲜{}) · {}",
                                "歸類為「{}」(不可替代{} / 複用{} / 有效{} / 保鮮{}) · {}",
                                "Classified as \"{}\" (Irreplaceability {} / Reusability {} / Signal {} / Longevity {}) · {}",
                                category_label(&rec.category),
                                rec.irreplaceability,
                                rec.reusability,
                                rec.signal,
                                rec.longevity,
                                rec.verdict
                            ),
                            if rec.analyzed_by == "llm" { &llm_cfg.model } else { "local" },
                            elapsed,
                        );
                    }
                    Err(err) => {
                        let elapsed = started.elapsed().as_millis() as i64;
                        let _ = note_audit::update_feedback_status(feedback_id, "failed");
                        let _ = note_audit::insert_habit_log(
                            "sample_eval",
                            "error",
                            &crate::tr_fmt!("后台补评失败「{}」", "背景補評失敗「{}」", "Background evaluation failed for \"{}\"", safe_title),
                            &err,
                            &llm_cfg.model,
                            elapsed,
                        );
                    }
                }
            }
        }

        // 2. 自动触发大模型深度习惯归纳（首次即刻归纳，此后每新增 >= 2 条样本自动增量归纳）
        if settings.enable_habit_learning && llm_ready {
            let feedback = note_audit::list_feedback(80).unwrap_or_default();
            let prev_syn = note_audit::load_ai_habit_synthesis().ok().flatten();
            let latest_id = feedback.first().map(|f| f.id).unwrap_or(0);
            let new_since_last = match &prev_syn {
                None => feedback.len(),
                Some(syn) => feedback.iter().filter(|f| f.id > syn.latest_feedback_id).count(),
            };
            let should_synthesize = !feedback.is_empty()
                && (prev_syn.is_none() || new_since_last >= 2 || (latest_id > 0 && prev_syn.as_ref().is_some_and(|s| s.sample_count < 3 && new_since_last >= 1)));

            if should_synthesize {
                worker.set_current_task(Some(crate::tr_fmt!(
                    "AI 后台静默归纳 {} 条操作习惯…",
                    "AI 背景靜默歸納 {} 條操作習慣…",
                    "Synthesizing {} habit samples in background…",
                    feedback.len()
                )));
                emit_habit_status(&window, &worker, true);

                let started = Instant::now();
                match synthesize_habit_with_llm(&feedback, &settings.weights, &llm_cfg).await {
                    Ok(syn) => {
                        let elapsed = started.elapsed().as_millis() as i64;
                        let _ = note_audit::save_ai_habit_synthesis(&syn);
                        let _ = note_audit::insert_habit_log(
                            "synthesis",
                            "done",
                            &crate::tr_fmt!(
                                "AI 深度归纳清理习惯（{} 条样本）",
                                "AI 深度歸納清理習慣（{} 條樣本）",
                                "AI synthesized cleanup habits ({} samples)",
                                syn.sample_count
                            ),
                            &crate::tr_fmt!(
                                "6维=({},{},{},{},{},{}) · {}",
                                "6維=({},{},{},{},{},{}) · {}",
                                "6D=({},{},{},{},{},{}) · {}",
                                syn.dimension_scores.irreplaceability,
                                syn.dimension_scores.reusability,
                                syn.dimension_scores.signal,
                                syn.dimension_scores.longevity,
                                syn.dimension_scores.redundancy,
                                syn.dimension_scores.activity,
                                syn.summary
                            ),
                            &syn.model,
                            elapsed,
                        );
                    }
                    Err(err) => {
                        let elapsed = started.elapsed().as_millis() as i64;
                        let _ = note_audit::insert_habit_log(
                            "synthesis",
                            "error",
                            crate::tr!("AI 习惯归纳失败", "AI 習慣歸納失敗", "AI habit synthesis failed"),
                            &err,
                            &llm_cfg.model,
                            elapsed,
                        );
                    }
                }
            }
        }

        worker.set_current_task(None);
        worker.pending_count.fetch_sub(1, Ordering::SeqCst);
        emit_habit_status(&window, &worker, true);
    });
}

pub fn spawn_manual_habit_synthesis(
    window: tauri::Window,
    worker: NoteAuditHabitWorkerState,
) -> Result<(), String> {
    let llm_cfg = note_audit::load_llm_config()?;
    if !note_audit::is_llm_configured(&llm_cfg) {
        return Err(crate::tr!(
            "请先在「通用 → AI 大模型」中配置并保存模型",
            "請先在「一般 → AI 大模型」中設定並儲存模型",
            "Please configure and save an AI model in Settings -> AI Assistant first"
        )
        .to_string());
    }
    let feedback = note_audit::list_feedback(80)?;
    if feedback.is_empty() {
        return Err(crate::tr!(
            "暂无删除、保护或恢复记录，操作几篇笔记后再来归纳吧",
            "暫無刪除、保護或復原紀錄，操作幾篇筆記後再來歸納吧",
            "No delete, protect, or restore history yet. Organize a few notes first."
        )
        .to_string());
    }

    worker.pending_count.fetch_add(1, Ordering::SeqCst);
    emit_habit_status(&window, &worker, false);

    tauri::async_runtime::spawn(async move {
        let _guard = worker.serial_lock.lock().await;
        let settings = note_audit::load_settings().unwrap_or_default();
        let feedback = note_audit::list_feedback(80).unwrap_or_default();

        worker.set_current_task(Some(crate::tr_fmt!(
            "AI 正在归纳 {} 条历史操作习惯…",
            "AI 正在歸納 {} 條歷史操作習慣…",
            "AI is synthesizing {} historical habit samples…",
            feedback.len()
        )));
        emit_habit_status(&window, &worker, false);

        let started = Instant::now();
        match synthesize_habit_with_llm(&feedback, &settings.weights, &llm_cfg).await {
            Ok(syn) => {
                let elapsed = started.elapsed().as_millis() as i64;
                let _ = note_audit::save_ai_habit_synthesis(&syn);
                let _ = note_audit::insert_habit_log(
                    "synthesis",
                    "done",
                    &crate::tr_fmt!(
                        "手动触发 AI 归纳（{} 条样本）",
                        "手動觸發 AI 歸納（{} 條樣本）",
                        "Manual AI habit synthesis ({} samples)",
                        syn.sample_count
                    ),
                    &crate::tr_fmt!(
                        "6维=({},{},{},{},{},{}) · {}",
                        "6維=({},{},{},{},{},{}) · {}",
                        "6D=({},{},{},{},{},{}) · {}",
                        syn.dimension_scores.irreplaceability,
                        syn.dimension_scores.reusability,
                        syn.dimension_scores.signal,
                        syn.dimension_scores.longevity,
                        syn.dimension_scores.redundancy,
                        syn.dimension_scores.activity,
                        syn.summary
                    ),
                    &syn.model,
                    elapsed,
                );
            }
            Err(err) => {
                let elapsed = started.elapsed().as_millis() as i64;
                let _ = note_audit::insert_habit_log(
                    "synthesis",
                    "error",
                    crate::tr!("AI 习惯归纳失败", "AI 習慣歸納失敗", "AI habit synthesis failed"),
                    &err,
                    &llm_cfg.model,
                    elapsed,
                );
            }
        }

        worker.set_current_task(None);
        worker.pending_count.fetch_sub(1, Ordering::SeqCst);
        emit_habit_status(&window, &worker, true);
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redacts_and_blocks_real_credentials_without_false_locking_tech_docs() {
        let doc = inspect_note_locally(
            "链接收藏",
            "https://example.com/?token=demo123\nauth: false\n127.0.0.1 admin\npassword: string",
        );
        assert!(!doc.has_secret);
        assert!(!doc.is_pure_credential);
        assert_eq!(doc.redacted_content, "https://example.com/?token=demo123\nauth: false\n127.0.0.1 admin\npassword: string");

        let with_key = redact_text("key: sk-1234567890abcdef123456\nmysql://root:pass123@10.0.0.2:3306/db\n密码：MyS3cret!99");
        assert!(with_key.contains("[REDACTED_TOKEN]"));
        assert!(with_key.contains("mysql://[REDACTED_CREDENTIALS]"));
        assert!(with_key.contains("密码：[REDACTED_SECRET]"));
        assert!(!with_key.contains("pass123"));
        assert!(!with_key.contains("MyS3cret!99"));

        let cred_note = inspect_note_locally("服务器账号", "账号：root\n密码：Prod#Pass9912");
        assert!(cred_note.has_secret);
        assert!(cred_note.is_pure_credential);
        assert!(!cred_note.redacted_content.contains("Prod#Pass9912"));

        let pem_note = inspect_note_locally("SSH 私钥", "-----BEGIN OPENSSH PRIVATE KEY-----\nabc123\n-----END OPENSSH PRIVATE KEY-----");
        assert!(pem_note.has_secret);
        assert!(pem_note.is_pure_credential);
    }

    #[test]
    fn detects_empty_placeholder_note_as_junk() {
        let res = inspect_note_locally("测试", "   \n  ");
        assert!(res.is_empty_junk);
        assert!(!res.has_secret);
    }

    #[test]
    fn preserves_short_cli_command_snippet() {
        let res = inspect_note_locally("备份", "tar -czvf app.tar.gz ./dist");
        assert!(res.has_code_snippet);
        assert!(!res.is_empty_junk);
    }

    #[test]
    fn extracts_cheatsheet_and_bare_link_traits() {
        let table = extract_content_traits(
            "大模型参数解释",
            "| 参数 | 中文 | 说明 |\n|---|---|---|\n| temperature | 温度 | 控制随机性 |",
        );
        assert!(table.contains(&"structured_table".to_string()));

        let cmd = extract_content_traits(
            "MySQL 命令",
            "```bash\n# 导出\nmysqldump -u root -p db > a.sql\n```\n```bash\nmysql -u root -p\n```",
        );
        assert!(cmd.contains(&"command_cheatsheet".to_string()));

        let link = extract_content_traits(
            "谈岁晏礼物",
            "https://item.jd.com/100007257265.html?extension_id=abc123",
        );
        assert!(link.contains(&"bare_link".to_string()));
    }

    #[test]
    fn builds_habit_bias_and_weight_recommendation() {
        let mk = |cat: &str, action: &str, irr: u8, sig: u8, traits: Vec<&str>| NoteAuditFeedbackRecord {
            id: 1,
            note_hash: "h".into(),
            title_hint: "t".into(),
            category: cat.into(),
            action: action.into(),
            char_count: 50,
            has_code: cat == "snippet",
            irreplaceability: irr,
            reusability: irr,
            signal: sig,
            longevity: 40,
            redundancy: 50,
            activity: 20,
            verdict_hint: "v".into(),
            content_excerpt: String::new(),
            eval_status: "llm".into(),
            traits: traits.into_iter().map(|s| s.to_string()).collect(),
            created_at: 0,
        };
        let list = vec![
            mk("draft", "deleted", 15, 20, vec!["bare_link"]),
            mk("draft", "deleted", 20, 25, vec!["bare_link"]),
            mk("draft", "deleted", 18, 15, vec!["short_fragment"]),
            mk("snippet", "protected", 90, 88, vec!["command_cheatsheet"]),
            mk("snippet", "restored", 92, 85, vec!["command_cheatsheet", "structured_table"]),
        ];
        let profile = build_habit_profile(&list, &NoteAuditWeights::default(), None, &[]);
        assert_eq!(profile.deleted_count, 3);
        assert_eq!(profile.source, "local");
        assert!(*profile.category_bias.get("draft").unwrap_or(&0) < 0);
        assert!(*profile.category_bias.get("snippet").unwrap_or(&0) > 0);
        assert!(*profile.trait_bias.get("command_cheatsheet").unwrap_or(&0) > 0);
        assert!(*profile.trait_bias.get("bare_link").unwrap_or(&0) < 0);
        assert!(!profile.insights.is_empty());

        // 静默某个特征后，trait_bias 不再生效但 raw_trait_bias 仍保留供恢复
        let muted_profile = build_habit_profile(
            &list,
            &NoteAuditWeights::default(),
            None,
            &["bare_link".to_string()],
        );
        assert!(!muted_profile.trait_bias.contains_key("bare_link"));
        assert!(muted_profile.raw_trait_bias.contains_key("bare_link"));

        let ai_syn = AiHabitSynthesis {
            dimension_scores: NoteAuditWeights {
                irreplaceability: 95,
                reusability: 88,
                signal: 82,
                longevity: 70,
                redundancy: 60,
                activity: 15,
            },
            summary: "偏爱保留硬核命令与经验，果断清理临时草稿".into(),
            insights: vec!["高频清理无正文草稿".into()],
            persona_rules: "保留一切短命令；清理无上下文临时待办".into(),
            keep_traits: vec!["结构化速查表".into(), "命令手册".into()],
            clean_traits: vec!["无上下文裸链接".into()],
            sample_count: 5,
            latest_feedback_id: 1,
            model: "deepseek-chat".into(),
            updated_at: 1000,
        };
        let ai_profile = build_habit_profile(&list, &NoteAuditWeights::default(), Some(&ai_syn), &[]);
        assert_eq!(ai_profile.source, "ai");
        assert_eq!(ai_profile.dimension_scores.irreplaceability, 95);
        assert_eq!(ai_profile.dimension_scores.activity, 15);
        assert_eq!(ai_profile.keep_traits.len(), 2);
        assert!(ai_profile.persona_rules.is_some());
    }
}
