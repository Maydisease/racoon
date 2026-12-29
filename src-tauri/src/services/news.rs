use std::fs;
use std::io::Cursor;
use std::time::Duration;

use base64::Engine as _;
use image::ImageFormat;
use reqwest::{Client, Url};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::model::news::{
    self, CoverDownloadJob, LocalNewsItem, NewsListResponse, PulledNewsItem,
};
use crate::services::{app_db, cloud_sync};
use crate::utils::date::create_timestamp;

const META_LAST_SEQ: &str = "last_seq";
const META_LAST_SYNC_AT: &str = "last_sync_at";
const META_UNRESOLVED_REPORTS: &str = "unresolved_reports_count";
const META_CUSTOM_ENDPOINT: &str = "custom_endpoint_url";
const META_CUSTOM_CLIENT_KEY: &str = "custom_client_key";
const SECRET_KV_CUSTOM_CLIENT_KEY: &str = "news_custom_client_key";
const MAX_COVER_DOWNLOAD_BYTES: usize = 8 * 1024 * 1024;
const MAX_COVER_WIDTH: u32 = 1280;

fn is_loopback_host(url: &Url) -> bool {
    match url.host_str().map(|h| h.to_ascii_lowercase()) {
        Some(h) => matches!(h.as_str(), "localhost" | "127.0.0.1" | "::1" | "[::1]"),
        None => false,
    }
}

fn same_origin(a: &str, b: &str) -> bool {
    let Ok(ua) = Url::parse(a.trim()) else {
        return false;
    };
    let Ok(ub) = Url::parse(b.trim()) else {
        return false;
    };
    ua.scheme() == ub.scheme()
        && ua.host_str().map(|h| h.to_ascii_lowercase()) == ub.host_str().map(|h| h.to_ascii_lowercase())
        && ua.port_or_known_default() == ub.port_or_known_default()
}

fn validate_custom_endpoint(ep: &str) -> Result<(), String> {
    if ep.is_empty() {
        return Ok(());
    }
    let parsed = Url::parse(ep).map_err(|_| {
        crate::tr!(
            "Worker 地址格式无效，请填写合法的 https:// 地址",
            "Worker 位址格式無效，請填寫合法的 https:// 位址",
            "Invalid Worker URL format; please enter a valid https:// URL"
        )
        .to_string()
    })?;
    if !parsed.username().is_empty() || parsed.password().is_some() || parsed.query().is_some() || parsed.fragment().is_some() {
        return Err(crate::tr!(
            "Worker 地址不能包含认证信息、查询参数或片段",
            "Worker 位址不可包含驗證資訊、查詢參數或片段",
            "Worker URL must not contain credentials, query parameters, or fragments"
        )
        .to_string());
    }
    match parsed.scheme() {
        "https" => Ok(()),
        "http" if is_loopback_host(&parsed) => Ok(()),
        _ => Err(crate::tr!(
            "非本机新闻 Worker 地址必须使用 https:// 加密连接",
            "非本機新聞 Worker 位址必須使用 https:// 加密連線",
            "Non-local news Worker URL must use an https:// encrypted connection"
        )
        .to_string()),
    }
}

fn open_encrypted_secret_db() -> Result<rusqlite::Connection, String> {
    let conn = app_db::open_app_db().map_err(|e| {
        crate::tr_fmt!(
            "打开加密数据库失败: {}",
            "開啟加密資料庫失敗: {}",
            "Failed to open encrypted database: {}",
            e
        )
    })?;
    let _ = conn.busy_timeout(Duration::from_millis(5000));
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS news_secret_kv (
            k TEXT PRIMARY KEY,
            v TEXT NOT NULL,
            updated_at INTEGER NOT NULL
        );",
    )
    .map_err(|e| {
        crate::tr_fmt!(
            "初始化新闻密钥表失败: {}",
            "初始化新聞金鑰表失敗: {}",
            "Failed to initialize news key table: {}",
            e
        )
    })?;
    Ok(conn)
}

fn save_encrypted_custom_key(key: &str) -> Result<(), String> {
    let conn = open_encrypted_secret_db()?;
    let trimmed = key.trim();
    if trimmed.is_empty() {
        conn.execute(
            "DELETE FROM news_secret_kv WHERE k = ?1",
            params![SECRET_KV_CUSTOM_CLIENT_KEY],
        )
        .map_err(|e| {
            crate::tr_fmt!(
                "清除加密新闻密钥失败: {}",
                "清除加密新聞金鑰失敗: {}",
                "Failed to clear encrypted news key: {}",
                e
            )
        })?;
    } else {
        conn.execute(
            "INSERT INTO news_secret_kv (k, v, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at",
            params![SECRET_KV_CUSTOM_CLIENT_KEY, trimmed, create_timestamp()],
        )
        .map_err(|e| {
            crate::tr_fmt!(
                "写入加密新闻密钥失败: {}",
                "寫入加密新聞金鑰失敗: {}",
                "Failed to save encrypted news key: {}",
                e
            )
        })?;
    }
    // Scrub any legacy plaintext key stored in unencrypted news.sqlite3
    let _ = news::set_meta(META_CUSTOM_CLIENT_KEY, "");
    Ok(())
}

fn load_encrypted_custom_key() -> Result<String, String> {
    if let Ok(conn) = open_encrypted_secret_db() {
        if let Ok(Some(val)) = conn
            .query_row(
                "SELECT v FROM news_secret_kv WHERE k = ?1 LIMIT 1",
                params![SECRET_KV_CUSTOM_CLIENT_KEY],
                |r| r.get::<_, String>(0),
            )
            .optional()
        {
            let trimmed = val.trim().to_string();
            if !trimmed.is_empty() {
                // Ensure legacy plaintext copy is scrubbed if still present
                if news::get_meta(META_CUSTOM_CLIENT_KEY)
                    .ok()
                    .flatten()
                    .map(|s| !s.trim().is_empty())
                    .unwrap_or(false)
                {
                    let _ = news::set_meta(META_CUSTOM_CLIENT_KEY, "");
                }
                return Ok(trimmed);
            }
        }
    }
    // Seamless one-time migration from legacy plaintext news.sqlite3 -> SQLCipher database.sqlite3
    let legacy = news::get_meta(META_CUSTOM_CLIENT_KEY)?
        .unwrap_or_default()
        .trim()
        .to_string();
    if !legacy.is_empty() {
        let _ = save_encrypted_custom_key(&legacy);
        return Ok(legacy);
    }
    Ok(String::new())
}

#[derive(Debug, Clone)]
struct NewsConnection {
    endpoint_url: String,
    bearer_token: String,
    mode: String, // "cloud_sync" | "custom"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewsConnectionStatus {
    pub configured: bool,
    pub mode: String, // "cloud_sync" | "custom" | "none"
    pub endpoint_url: String,
    pub custom_endpoint_url: String,
    pub has_custom_key: bool,
    pub cloud_sync_enabled: bool,
    pub cloud_sync_initialized: bool,
    pub last_seq: i64,
    pub last_sync_at: i64,
    pub unresolved_reports_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewsSyncResult {
    pub ok: bool,
    pub fetched_count: usize,
    pub inserted_count: usize,
    pub covers_cached: usize,
    pub latest_seq: i64,
    pub unresolved_reports_count: usize,
    pub profile_version: i64,
    pub synced_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewsCoverBase64 {
    pub mime: String,
    pub data_b64: String,
    pub ext: String,
}

fn resolve_news_connection() -> Result<NewsConnection, String> {
    let custom_ep = news::get_meta(META_CUSTOM_ENDPOINT)?
        .unwrap_or_default()
        .trim()
        .trim_end_matches('/')
        .to_string();
    let custom_key = load_encrypted_custom_key()?;

    if !custom_ep.is_empty() && !custom_key.is_empty() {
        return Ok(NewsConnection {
            endpoint_url: custom_ep,
            bearer_token: custom_key,
            mode: "custom".to_string(),
        });
    }

    let sync_cfg = cloud_sync::load_stored_config();
    let ep = sync_cfg.endpoint_url.trim().trim_end_matches('/').to_string();
    if sync_cfg.enabled && !ep.is_empty() && !sync_cfg.sync_auth_proof_hex.trim().is_empty() {
        return Ok(NewsConnection {
            endpoint_url: ep,
            bearer_token: sync_cfg.sync_auth_proof_hex.trim().to_string(),
            mode: "cloud_sync".to_string(),
        });
    }

    Err(crate::tr!(
        "尚未连接云端服务：请先在「通用 → 云同步」中完成部署/解锁，或在本页配置自定义新闻 Worker 地址与密钥。",
        "尚未連線雲端服務：請先在「一般 → 雲端同步」中完成部署／解鎖，或於本頁設定自訂新聞 Worker 位址與金鑰。",
        "Cloud service not connected: please deploy/unlock Cloud Sync under \"General → Cloud Sync\", or configure a custom news Worker URL and key on this page."
    )
    .to_string())
}

pub fn get_connection_status() -> Result<NewsConnectionStatus, String> {
    let custom_ep = news::get_meta(META_CUSTOM_ENDPOINT)?
        .unwrap_or_default()
        .trim()
        .trim_end_matches('/')
        .to_string();
    let custom_key = load_encrypted_custom_key()?;
    let last_seq = news::get_meta(META_LAST_SEQ)?
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(0);
    let last_sync_at = news::get_meta(META_LAST_SYNC_AT)?
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(0);
    let unresolved_reports_count = news::get_meta(META_UNRESOLVED_REPORTS)?
        .and_then(|s| s.parse::<usize>().ok())
        .unwrap_or(0);

    let sync_cfg = cloud_sync::load_stored_config();
    let sync_ep = sync_cfg.endpoint_url.trim().trim_end_matches('/').to_string();
    let sync_ready = sync_cfg.enabled && !sync_ep.is_empty() && !sync_cfg.sync_auth_proof_hex.trim().is_empty();

    let (configured, mode, endpoint_url) = if !custom_ep.is_empty() && !custom_key.is_empty() {
        (true, "custom".to_string(), custom_ep.clone())
    } else if sync_ready {
        (true, "cloud_sync".to_string(), sync_ep)
    } else {
        (false, "none".to_string(), String::new())
    };

    Ok(NewsConnectionStatus {
        configured,
        mode,
        endpoint_url,
        custom_endpoint_url: custom_ep,
        has_custom_key: !custom_key.is_empty(),
        cloud_sync_enabled: sync_cfg.enabled,
        cloud_sync_initialized: sync_cfg.sync_initialized,
        last_seq,
        last_sync_at,
        unresolved_reports_count,
    })
}

pub fn save_custom_config(endpoint_url: String, client_key: String) -> Result<NewsConnectionStatus, String> {
    let ep = endpoint_url.trim().trim_end_matches('/').to_string();
    let key = client_key.trim().to_string();
    validate_custom_endpoint(&ep)?;
    let prev_ep = news::get_meta(META_CUSTOM_ENDPOINT)?
        .unwrap_or_default()
        .trim()
        .trim_end_matches('/')
        .to_string();
    news::set_meta(META_CUSTOM_ENDPOINT, &ep)?;
    if ep.is_empty() {
        save_encrypted_custom_key("")?;
    } else if !key.is_empty() {
        save_encrypted_custom_key(&key)?;
    } else if !same_origin(&prev_ep, &ep) {
        // Switching Worker host/origin with an empty key MUST clear the old secret so it is never sent to a different origin.
        save_encrypted_custom_key("")?;
    }
    get_connection_status()
}

fn build_authenticated_client(conn: &NewsConnection) -> Result<Client, String> {
    if conn.mode == "cloud_sync" {
        cloud_sync::mtls::build_cloud_http_client(25, "Racoon-News/1.0")
    } else {
        let mut builder = Client::builder()
            .timeout(Duration::from_secs(25))
            .redirect(reqwest::redirect::Policy::none())
            .user_agent("Racoon-News/1.0");
        if let Ok(parsed) = Url::parse(&conn.endpoint_url) {
            if is_loopback_host(&parsed) {
                builder = builder.no_proxy();
            }
        }
        builder.build().map_err(|e| {
            crate::tr_fmt!(
                "创建 HTTP 客户端失败: {}",
                "建立 HTTP 用戶端失敗: {}",
                "Failed to create HTTP client: {}",
                e
            )
        })
    }
}

fn build_external_image_client() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(12))
        .redirect(reqwest::redirect::Policy::limited(5))
        .user_agent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15")
        .build()
        .map_err(|e| {
            crate::tr_fmt!(
                "创建图片下载客户端失败: {}",
                "建立圖片下載用戶端失敗: {}",
                "Failed to create image download client: {}",
                e
            )
        })
}

async fn worker_json_request(
    method: reqwest::Method,
    path: &str,
    body: Option<Value>,
    task_label: &str,
) -> Result<Value, String> {
    let conn = resolve_news_connection()?;
    let client = build_authenticated_client(&conn)?;
    let url = format!("{}{}", conn.endpoint_url, path);

    let mut req = client
        .request(method, &url)
        .header("Authorization", format!("Bearer {}", conn.bearer_token))
        .header("X-Racoon-Task", task_label);
    if let Some(payload) = body {
        req = req.json(&payload);
    }

    let resp = req.send().await.map_err(|e| {
        crate::tr_fmt!(
            "请求云端新闻服务失败: {}",
            "請求雲端新聞服務失敗: {}",
            "Failed to request cloud news service: {}",
            e
        )
    })?;
    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();
    let val: Value = serde_json::from_str(&text).unwrap_or_else(|_| json!({ "raw": text }));

    if !status.is_success() {
        let msg = val
            .get("error")
            .and_then(|e| {
                e.as_str()
                    .map(str::to_string)
                    .or_else(|| e.get("message").and_then(Value::as_str).map(str::to_string))
            })
            .or_else(|| val.get("message").and_then(Value::as_str).map(str::to_string))
            .unwrap_or_else(|| {
                crate::tr_fmt!(
                    "云端返回 HTTP {}",
                    "雲端回傳 HTTP {}",
                    "Cloud returned HTTP {}",
                    status.as_u16()
                )
            });
        return Err(msg);
    }

    Ok(val)
}

fn detect_image_magic(bytes: &[u8]) -> Option<(&'static str, &'static str)> {
    if bytes.len() < 12 {
        return None;
    }
    if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) {
        return Some(("image/png", "png"));
    }
    if bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF {
        return Some(("image/jpeg", "jpg"));
    }
    if &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some(("image/webp", "webp"));
    }
    if &bytes[0..4] == b"GIF8" {
        return Some(("image/gif", "gif"));
    }
    None
}

fn normalize_and_compress_cover(bytes: Vec<u8>) -> Option<(Vec<u8>, &'static str)> {
    let (mime, ext) = detect_image_magic(&bytes)?;
    // Keep GIF untouched (might be animated) or small WebP/JPEG/PNG under 350KB as-is
    if mime == "image/gif" || bytes.len() <= 350 * 1024 {
        return Some((bytes, ext));
    }
    // Resize oversized covers for crisp, fast newspaper card rendering
    if let Ok(img) = image::load_from_memory(&bytes) {
        let resized = if img.width() > MAX_COVER_WIDTH {
            img.resize(MAX_COVER_WIDTH, MAX_COVER_WIDTH, image::imageops::FilterType::Triangle)
        } else {
            img
        };
        let mut out = Vec::new();
        let mut cur = Cursor::new(&mut out);
        if resized.to_rgb8().write_to(&mut cur, ImageFormat::Jpeg).is_ok() && !out.is_empty() {
            return Some((out, "jpg"));
        }
    }
    Some((bytes, ext))
}

async fn download_and_cache_single_cover(
    conn: &NewsConnection,
    cloud_client: &Client,
    ext_client: &Client,
    job: &CoverDownloadJob,
) -> bool {
    let raw_bytes: Option<Vec<u8>> = if !job.cover_media_id.trim().is_empty() {
        let url = format!("{}/api/news/media/{}", conn.endpoint_url, job.cover_media_id.trim());
        match cloud_client
            .get(&url)
            .header("Authorization", format!("Bearer {}", conn.bearer_token))
            .header("X-Racoon-Task", "desktop:news_cover_fetch")
            .send()
            .await
        {
            Ok(resp) if resp.status().is_success() => resp
                .bytes()
                .await
                .ok()
                .filter(|b| b.len() <= MAX_COVER_DOWNLOAD_BYTES)
                .map(|b| b.to_vec()),
            _ => None,
        }
    } else if !job.cover_url.trim().is_empty() {
        let u = job.cover_url.trim();
        if u.starts_with("http://") || u.starts_with("https://") {
            match ext_client.get(u).send().await {
                Ok(resp) if resp.status().is_success() => resp
                    .bytes()
                    .await
                    .ok()
                    .filter(|b| b.len() <= MAX_COVER_DOWNLOAD_BYTES)
                    .map(|b| b.to_vec()),
                _ => None,
            }
        } else {
            None
        }
    } else {
        None
    };

    let Some(bytes) = raw_bytes else {
        let _ = news::update_cover_state(&job.item_id, "", "failed");
        return false;
    };

    let Some((final_bytes, ext)) = normalize_and_compress_cover(bytes) else {
        let _ = news::update_cover_state(&job.item_id, "", "failed");
        return false;
    };

    let mut hasher = Sha256::new();
    hasher.update(&final_bytes);
    let hash_hex = hex::encode(hasher.finalize());
    let file_name = format!("{}.{}", &hash_hex[..24], ext);

    let Ok(dir) = news::news_covers_dir() else {
        let _ = news::update_cover_state(&job.item_id, "", "failed");
        return false;
    };
    let path = dir.join(&file_name);
    if !path.exists() {
        if fs::write(&path, &final_bytes).is_err() {
            let _ = news::update_cover_state(&job.item_id, "", "failed");
            return false;
        }
    }

    let _ = news::update_cover_state(&job.item_id, &file_name, "ready");
    true
}

pub async fn sync_news_now() -> Result<NewsSyncResult, String> {
    let conn = resolve_news_connection()?;
    let cloud_client = build_authenticated_client(&conn)?;
    let ext_client = build_external_image_client()?;

    let mut cursor_seq = news::get_meta(META_LAST_SEQ)?
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(0);

    let mut total_fetched = 0usize;
    let mut total_inserted = 0usize;
    let mut latest_seq = cursor_seq;
    let mut unresolved_reports_count = 0usize;
    let mut profile_version = 1i64;
    let mut cover_jobs: Vec<CoverDownloadJob> = Vec::new();

    for _page in 0..10 {
        let val = worker_json_request(
            reqwest::Method::GET,
            &format!("/api/news/items?after_seq={cursor_seq}&limit=50"),
            None,
            "desktop:news_pull",
        )
        .await?;

        let raw_items = val
            .get("items")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let parsed_items: Vec<PulledNewsItem> = raw_items
            .into_iter()
            .filter_map(|v| serde_json::from_value::<PulledNewsItem>(v).ok())
            .collect();

        total_fetched += parsed_items.len();
        if let Some(last_item) = parsed_items.last() {
            if last_item.seq > cursor_seq {
                cursor_seq = last_item.seq;
            }
        }
        if let Some(ls) = val.get("latest_seq").and_then(Value::as_i64) {
            if ls > latest_seq {
                latest_seq = ls;
            }
        }
        unresolved_reports_count = val
            .get("unresolved_reports_count")
            .and_then(Value::as_u64)
            .unwrap_or(0) as usize;
        profile_version = val
            .get("profile_version")
            .and_then(Value::as_i64)
            .unwrap_or(1);

        if !parsed_items.is_empty() {
            let mut db_conn = news::open_news_db()?;
            let (ins, jobs) = news::insert_pulled_items_conn(&mut db_conn, &parsed_items)?;
            total_inserted += ins;
            cover_jobs.extend(jobs);
        }

        let has_more = val
            .get("has_more")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        if !has_more || total_fetched == 0 {
            break;
        }
    }

    let final_seq = latest_seq.max(cursor_seq);
    let now = create_timestamp() as i64;
    news::set_meta(META_LAST_SEQ, &final_seq.to_string())?;
    news::set_meta(META_LAST_SYNC_AT, &now.to_string())?;
    news::set_meta(META_UNRESOLVED_REPORTS, &unresolved_reports_count.to_string())?;

    // Also pick up any previously pending cover jobs (bounded to 24 per sync)
    if cover_jobs.len() < 24 {
        if let Ok(extra) = news::list_pending_cover_jobs(24 - cover_jobs.len()) {
            for j in extra {
                if !cover_jobs.iter().any(|x| x.item_id == j.item_id) {
                    cover_jobs.push(j);
                }
            }
        }
    }

    let mut covers_cached = 0usize;
    for job in cover_jobs.iter().take(24) {
        if download_and_cache_single_cover(&conn, &cloud_client, &ext_client, job).await {
            covers_cached += 1;
        }
    }

    let _ = news::prune_old_items_and_orphan_covers();

    Ok(NewsSyncResult {
        ok: true,
        fetched_count: total_fetched,
        inserted_count: total_inserted,
        covers_cached,
        latest_seq: final_seq,
        unresolved_reports_count,
        profile_version,
        synced_at: now,
    })
}

pub fn read_news_cover_bytes(raw_key: &str) -> Result<Option<(Vec<u8>, String)>, String> {
    let key = raw_key.trim();
    if key.is_empty()
        || key.len() > 80
        || key.contains("..")
        || key.contains('/')
        || key.contains('\\')
        || !key
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-')
    {
        return Ok(None);
    }
    let dir = news::news_covers_dir()?;
    let path = dir.join(key);
    if !path.is_file() {
        return Ok(None);
    }
    let bytes = fs::read(&path).map_err(|e| {
        crate::tr_fmt!(
            "读取本地新闻封面失败: {}",
            "讀取本機新聞封面失敗: {}",
            "Failed to read local news cover: {}",
            e
        )
    })?;
    let mime = detect_image_magic(&bytes)
        .map(|(m, _)| m.to_string())
        .unwrap_or_else(|| "image/jpeg".to_string());
    Ok(Some((bytes, mime)))
}

pub fn read_news_cover_base64(raw_key: &str) -> Result<Option<NewsCoverBase64>, String> {
    let Some((bytes, mime)) = read_news_cover_bytes(raw_key)? else {
        return Ok(None);
    };
    let ext = match mime.as_str() {
        "image/png" => "png",
        "image/webp" => "webp",
        "image/gif" => "gif",
        _ => "jpg",
    };
    let data_b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
    Ok(Some(NewsCoverBase64 {
        mime,
        data_b64,
        ext: ext.to_string(),
    }))
}

// A remote <img> can be displayed without CORS but its pixels cannot be read
// by the WebView. Only fetch an image named in the selected local article.
pub async fn read_inline_image(article_id: &str, src: &str) -> Option<NewsCoverBase64> {
    if src.len() > 8192 || !get_local_news_item(article_id).ok()??.content_md.contains(src) {
        return None;
    }
    let url = Url::parse(src).ok()?;
    tokio::time::timeout(Duration::from_secs(15), fetch_inline_image(url)).await.ok()?
}

fn public_image_ip(ip: std::net::IpAddr) -> bool {
    match ip {
        std::net::IpAddr::V4(v4) => {
            let [a, b, ..] = v4.octets();
            !v4.is_private() && !v4.is_loopback() && !v4.is_link_local()
                && !v4.is_documentation() && a != 0 && a < 224
                && !(a == 100 && (64..128).contains(&b))
                && !(a == 198 && matches!(b, 18 | 19))
        }
        // Only global unicast, excluding mapped IPv4 and local addresses.
        std::net::IpAddr::V6(v6) => v6.segments()[0] & 0xe000 == 0x2000,
    }
}

async fn fetch_inline_image(mut url: Url) -> Option<NewsCoverBase64> {
    for _ in 0..4 {
        if !matches!(url.scheme(), "https" | "http") || url.port().is_some()
            || !url.username().is_empty() || url.password().is_some()
        {
            return None;
        }
        // Pin each hop to its checked addresses. Do not reuse the authenticated
        // news client, cookies, referrer, proxy resolution or automatic redirects.
        let host = url.host_str()?.trim_matches(['[', ']']);
        let addrs: Vec<_> = tokio::net::lookup_host((host, url.port_or_known_default()?))
            .await.ok()?.collect();
        if addrs.is_empty() || addrs.iter().any(|addr| !public_image_ip(addr.ip())) {
            return None;
        }
        let client = Client::builder().no_proxy().resolve_to_addrs(host, &addrs)
            .redirect(reqwest::redirect::Policy::none()).build().ok()?;
        let mut response = client.get(url.clone()).send().await.ok()?;
        if response.status().is_redirection() {
            url = url.join(response.headers().get(reqwest::header::LOCATION)?.to_str().ok()?).ok()?;
            continue;
        }
        if !response.status().is_success()
            || response.content_length().is_some_and(|n| n > MAX_COVER_DOWNLOAD_BYTES as u64)
        {
            return None;
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await.ok()? {
            if bytes.len() + chunk.len() > MAX_COVER_DOWNLOAD_BYTES {
                return None;
            }
            bytes.extend_from_slice(&chunk);
        }
        let (mime, ext) = detect_image_magic(&bytes)?;
        return Some(NewsCoverBase64 {
            mime: mime.into(), ext: ext.into(),
            data_b64: base64::engine::general_purpose::STANDARD.encode(bytes),
        });
    }
    None
}

pub fn list_local_news(
    tag: Option<String>,
    unread_only: bool,
    limit: Option<usize>,
    offset: Option<usize>,
) -> Result<NewsListResponse, String> {
    news::list_local_items(
        tag.as_deref(),
        unread_only,
        limit.unwrap_or(80),
        offset.unwrap_or(0),
    )
}

pub fn get_local_news_item(id: &str) -> Result<Option<LocalNewsItem>, String> {
    news::get_local_item(id)
}

pub fn mark_news_read(id: &str, is_read: bool) -> Result<(), String> {
    news::mark_item_read(id, is_read)
}

pub fn mark_all_news_read() -> Result<(), String> {
    news::mark_all_read()
}

pub fn mark_news_saved_note(id: &str) -> Result<(), String> {
    news::mark_item_saved_note(id)
}

pub async fn dislike_news_item(id: &str, reason: Option<String>) -> Result<(), String> {
    let item = news::get_local_item(id)?;
    news::dismiss_item(id)?;

    // Best-effort push negative feedback to cloud so AI agents learn user taste immediately
    if let Some(it) = item {
        let payload = json!({
            "item_id": it.id,
            "title": it.title,
            "tags": it.tags,
            "reason": reason.unwrap_or_else(|| crate::tr!("不感兴趣", "不感興趣", "Not interested").to_string()),
        });
        let _ = worker_json_request(
            reqwest::Method::POST,
            "/api/news/feedback",
            Some(payload),
            "desktop:news_feedback",
        )
        .await;
    }
    Ok(())
}

pub async fn get_news_profile() -> Result<Value, String> {
    worker_json_request(
        reqwest::Method::GET,
        "/api/news/profile",
        None,
        "desktop:news_profile_get",
    )
    .await
}

pub async fn save_news_profile(
    interests: Vec<String>,
    dislikes: Vec<String>,
    note: String,
) -> Result<Value, String> {
    worker_json_request(
        reqwest::Method::PUT,
        "/api/news/profile",
        Some(json!({
            "interests": interests,
            "dislikes": dislikes,
            "note": note,
        })),
        "desktop:news_profile_put",
    )
    .await
}

pub async fn list_news_agents() -> Result<Value, String> {
    worker_json_request(
        reqwest::Method::GET,
        "/api/news/agents",
        None,
        "desktop:news_agents_list",
    )
    .await
}

pub async fn create_news_agent(name: String) -> Result<Value, String> {
    worker_json_request(
        reqwest::Method::POST,
        "/api/news/agents",
        Some(json!({ "name": name })),
        "desktop:news_agent_create",
    )
    .await
}

pub async fn reissue_news_agent(agent_id: String) -> Result<Value, String> {
    let encoded: String = url::form_urlencoded::byte_serialize(agent_id.as_bytes()).collect();
    worker_json_request(
        reqwest::Method::POST,
        &format!("/api/news/agents/{encoded}/reissue"),
        Some(json!({})),
        "desktop:news_agent_reissue",
    )
    .await
}

pub async fn revoke_news_agent(agent_id: String) -> Result<Value, String> {
    let encoded: String = url::form_urlencoded::byte_serialize(agent_id.as_bytes()).collect();
    worker_json_request(
        reqwest::Method::POST,
        &format!("/api/news/agents/{encoded}/revoke"),
        Some(json!({})),
        "desktop:news_agent_revoke",
    )
    .await
}

pub async fn list_news_reports() -> Result<Value, String> {
    let val = worker_json_request(
        reqwest::Method::GET,
        "/api/news/reports",
        None,
        "desktop:news_reports_list",
    )
    .await?;
    if let Some(reports) = val.get("reports").and_then(Value::as_array) {
        let unresolved = reports
            .iter()
            .filter(|r| !r.get("resolved").and_then(Value::as_bool).unwrap_or(false))
            .count();
        let _ = news::set_meta(META_UNRESOLVED_REPORTS, &unresolved.to_string());
    }
    Ok(val)
}

pub async fn resolve_news_report(report_id: String) -> Result<Value, String> {
    let encoded: String = url::form_urlencoded::byte_serialize(report_id.as_bytes()).collect();
    let val = worker_json_request(
        reqwest::Method::POST,
        &format!("/api/news/reports/{encoded}/resolve"),
        Some(json!({})),
        "desktop:news_report_resolve",
    )
    .await?;
    let _ = list_news_reports().await;
    Ok(val)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inline_images_exclude_local_and_reserved_addresses() {
        for address in [
            "127.1.2.3", "10.0.0.2", "192.168.0.1", "169.254.169.254", "100.64.1.1",
            "::1", "::ffff:127.0.0.1", "fd00::1", "fe80::5",
        ] {
            assert!(!public_image_ip(address.parse().unwrap()));
        }
        for address in ["1.1.1.1", "2606:4700:4700::1111"] {
            assert!(public_image_ip(address.parse().unwrap()));
        }
    }

    #[test]
    fn image_magic_detection_validates_headers() {
        let png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0];
        assert_eq!(detect_image_magic(&png), Some(("image/png", "png")));

        let jpg = [0xFF, 0xD8, 0xFF, 0xE0, 0, 0, 0, 0, 0, 0, 0, 0];
        assert_eq!(detect_image_magic(&jpg), Some(("image/jpeg", "jpg")));

        let webp = [b'R', b'I', b'F', b'F', 0, 0, 0, 0, b'W', b'E', b'B', b'P'];
        assert_eq!(detect_image_magic(&webp), Some(("image/webp", "webp")));

        let fake = b"<html>not an image</html>";
        assert_eq!(detect_image_magic(fake), None);
    }

    #[test]
    fn custom_endpoint_enforces_https_and_origin_matching() {
        assert!(validate_custom_endpoint("").is_ok());
        assert!(validate_custom_endpoint("https://news.example.workers.dev").is_ok());
        assert!(validate_custom_endpoint("http://127.0.0.1:8787").is_ok());
        assert!(validate_custom_endpoint("http://localhost:8787").is_ok());
        assert!(validate_custom_endpoint("http://news.example.workers.dev").is_err());
        assert!(validate_custom_endpoint("https://user:pass@news.example.workers.dev").is_err());

        assert!(same_origin(
            "https://news.example.workers.dev/a",
            "https://NEWS.example.workers.dev:443/b"
        ));
        assert!(!same_origin(
            "https://news-a.workers.dev",
            "https://news-b.workers.dev"
        ));
        assert!(!same_origin(
            "http://127.0.0.1:8787",
            "http://127.0.0.1:8788"
        ));
    }
}
