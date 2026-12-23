use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use image::imageops::FilterType;
use regex::Regex;
use serde::Serialize;
use std::io::Cursor;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tokio::sync::Semaphore;
use url::Url;

use crate::model::bookmark::{
    self, BookmarkBoard, BookmarkCategory, BookmarkImportReport, BookmarkItem, BookmarkSpace,
    ChromeProfileInfo, PendingFaviconOrigin,
};
use crate::services::bookmark_import::{
    self, BookmarkImportBatch, BookmarkImportEngineInfo,
};
use crate::services::cloud_sync::scheduler::notify_local_change;

static FAVICON_QUEUE_RUNNING: AtomicBool = AtomicBool::new(false);

struct RunningFlagGuard;
impl Drop for RunningFlagGuard {
    fn drop(&mut self) {
        FAVICON_QUEUE_RUNNING.store(false, Ordering::SeqCst);
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FaviconQueueStartResult {
    pub started: bool,
    pub already_running: bool,
    pub total_origins: usize,
    pub propagated_items: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FaviconBatchEvent {
    pub item_ids: Vec<String>,
    pub favicon: String,
    pub done_origins: usize,
    pub total_origins: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FaviconDoneEvent {
    pub updated_items: usize,
    pub total_origins: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkFetchedMeta {
    pub title: String,
    pub description: String,
    pub favicon: String,
    pub final_url: String,
}

fn decode_basic_entities(input: &str) -> String {
    input
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&nbsp;", " ")
}

fn extract_first_match(html: &str, patterns: &[&str]) -> Option<String> {
    for pat in patterns {
        if let Ok(re) = Regex::new(pat) {
            if let Some(cap) = re.captures(html) {
                if let Some(m) = cap.get(1) {
                    let cleaned = decode_basic_entities(m.as_str())
                        .split_whitespace()
                        .collect::<Vec<_>>()
                        .join(" ");
                    if !cleaned.is_empty() {
                        return Some(cleaned);
                    }
                }
            }
        }
    }
    None
}

fn clip_chars(s: String, max_chars: usize) -> String {
    if s.chars().count() <= max_chars {
        s
    } else {
        format!("{}…", s.chars().take(max_chars).collect::<String>())
    }
}

fn is_blocked_bookmark_ip(ip: std::net::IpAddr) -> bool {
    match ip {
        std::net::IpAddr::V4(v4) => {
            v4.is_loopback()
                || v4.is_link_local()
                || v4.is_unspecified()
                || v4.is_broadcast()
                || v4.is_multicast()
                || v4.octets()[0] == 0
        }
        std::net::IpAddr::V6(v6) => {
            v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || (v6.segments()[0] & 0xffc0) == 0xfe80
                || v6
                    .to_ipv4_mapped()
                    .map(|v4| is_blocked_bookmark_ip(std::net::IpAddr::V4(v4)))
                    .unwrap_or(false)
        }
    }
}

fn validate_bookmark_fetch_url(url: &reqwest::Url) -> Result<(), String> {
    if url.scheme() != "http" && url.scheme() != "https" {
        return Err(crate::tr!("仅支持 http/https 链接", "僅支援 http/https 連結", "Only http/https links are supported").to_string());
    }
    let host = url
        .host_str()
        .ok_or_else(|| crate::tr!("无效网址", "無效網址", "Invalid URL").to_string())?
        .trim()
        .trim_end_matches('.')
        .to_ascii_lowercase();
    if host.is_empty()
        || host == "localhost"
        || host.ends_with(".localhost")
        || host == "metadata.google.internal"
    {
        return Err(crate::tr!("拒绝抓取本机或云元数据地址", "拒絕擷取本機或雲端中繼資料位址", "Refused to fetch localhost or cloud metadata address").to_string());
    }
    if let Ok(ip) = host.trim_start_matches('[').trim_end_matches(']').parse::<std::net::IpAddr>() {
        if is_blocked_bookmark_ip(ip) {
            return Err(crate::tr!("拒绝抓取本机环回或链路本地地址", "拒絕擷取本機迴路或連結本機位址", "Refused to fetch loopback or link-local address").to_string());
        }
    }
    let port = url.port_or_known_default().unwrap_or(80);
    if let Ok(addrs) = std::net::ToSocketAddrs::to_socket_addrs(&(host.as_str(), port)) {
        for sa in addrs {
            if is_blocked_bookmark_ip(sa.ip()) {
                return Err(crate::tr!("目标地址解析到受限环回或元数据 IP", "目標位址解析到受限迴路或中繼資料 IP", "Target resolved to a restricted loopback or metadata IP").to_string());
            }
        }
    }
    Ok(())
}

fn bookmark_safe_redirect_policy(max_hops: usize) -> reqwest::redirect::Policy {
    reqwest::redirect::Policy::custom(move |attempt| {
        if attempt.previous().len() >= max_hops {
            return attempt.error(crate::tr!("重定向次数过多", "重新導向次數過多", "Too many redirects"));
        }
        if let Err(msg) = validate_bookmark_fetch_url(attempt.url()) {
            return attempt.error(msg);
        }
        attempt.follow()
    })
}

async fn read_body_capped(mut resp: reqwest::Response, max_bytes: usize) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(max_bytes.min(16 * 1024));
    while let Some(chunk) = resp.chunk().await.ok()? {
        let remaining = max_bytes.saturating_sub(out.len());
        if remaining == 0 {
            break;
        }
        let take = chunk.len().min(remaining);
        out.extend_from_slice(&chunk[..take]);
        if out.len() >= max_bytes {
            break;
        }
    }
    Some(out)
}

fn build_http_client(url_str: &str, timeout_secs: u64) -> Result<reqwest::Client, String> {
    let parsed = reqwest::Url::parse(url_str).map_err(|_| crate::tr!("无效的书签链接", "無效的書籤連結", "Invalid bookmark URL").to_string())?;
    validate_bookmark_fetch_url(&parsed)?;
    reqwest::Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .redirect(bookmark_safe_redirect_policy(5))
        .user_agent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")
        .build()
        .map_err(|e| crate::tr_fmt!("初始化网络客户端失败: {}", "初始化網路用戶端失敗: {}", "Failed to initialize HTTP client: {}", e))
}

fn guess_favicon_mime(content_type: &str, icon_url: &str, bytes: &[u8]) -> Option<&'static str> {
    let ct = content_type.to_lowercase();
    if ct.contains("image/png") {
        return Some("image/png");
    }
    if ct.contains("image/svg") {
        return Some("image/svg+xml");
    }
    if ct.contains("image/x-icon") || ct.contains("image/vnd.microsoft.icon") {
        return Some("image/x-icon");
    }
    if ct.contains("image/webp") {
        return Some("image/webp");
    }
    if ct.contains("image/jpeg") || ct.contains("image/jpg") {
        return Some("image/jpeg");
    }
    if ct.contains("image/gif") {
        return Some("image/gif");
    }
    // Reject obvious HTML error pages
    if ct.contains("text/html") {
        return None;
    }
    if bytes.starts_with(&[0x89, b'P', b'N', b'G']) {
        return Some("image/png");
    }
    if bytes.starts_with(&[0x00, 0x00, 0x01, 0x00]) {
        return Some("image/x-icon");
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Some("image/jpeg");
    }
    let head = String::from_utf8_lossy(&bytes[..bytes.len().min(128)]).to_lowercase();
    if head.contains("<svg") {
        return Some("image/svg+xml");
    }
    let low = icon_url.to_lowercase();
    if low.ends_with(".ico") {
        return Some("image/x-icon");
    }
    if low.ends_with(".png") {
        return Some("image/png");
    }
    if low.ends_with(".svg") {
        return Some("image/svg+xml");
    }
    None
}

fn compact_favicon_bytes(mime: &'static str, bytes: &[u8]) -> Option<(&'static str, Vec<u8>)> {
    if mime == "image/svg+xml" {
        if bytes.len() <= 24 * 1024 {
            return Some((mime, bytes.to_vec()));
        }
        return None;
    }
    // Keep already-tiny icons as-is; downscale larger raster icons to crisp 32x32 PNG (~1-2 KB)
    if bytes.len() <= 4096 {
        return Some((mime, bytes.to_vec()));
    }
    if let Ok(img) = image::load_from_memory(bytes) {
        let resized = if img.width() > 32 || img.height() > 32 {
            img.resize_exact(32, 32, FilterType::Triangle)
        } else {
            img
        };
        let mut out = Vec::new();
        if resized
            .write_to(&mut Cursor::new(&mut out), image::ImageFormat::Png)
            .is_ok()
            && !out.is_empty()
            && out.len() <= 24 * 1024
        {
            return Some(("image/png", out));
        }
    }
    if bytes.len() <= 32 * 1024 {
        return Some((mime, bytes.to_vec()));
    }
    None
}

async fn fetch_favicon_data_url(client: &reqwest::Client, icon_url: &str) -> String {
    let Ok(parsed) = reqwest::Url::parse(icon_url) else {
        return String::new();
    };
    if validate_bookmark_fetch_url(&parsed).is_err() {
        return String::new();
    }
    let Ok(resp) = client
        .get(parsed)
        .timeout(Duration::from_secs(4))
        .send()
        .await
    else {
        return String::new();
    };
    if !resp.status().is_success() {
        return String::new();
    }
    let content_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    // Cap raw icon download to 128 KB + 1 byte while streaming to prevent OOM
    let Some(bytes) = read_body_capped(resp, 128 * 1024 + 1).await else {
        return String::new();
    };
    if bytes.is_empty() || bytes.len() > 128 * 1024 {
        return String::new();
    }
    let Some(mime) = guess_favicon_mime(&content_type, icon_url, &bytes) else {
        return String::new();
    };
    let Some((final_mime, final_bytes)) = compact_favicon_bytes(mime, &bytes) else {
        return String::new();
    };
    format!("data:{};base64,{}", final_mime, BASE64.encode(&final_bytes))
}

async fn extract_icon_url_from_page(client: &reqwest::Client, page_url: &str) -> Option<String> {
    let parsed = reqwest::Url::parse(page_url).ok()?;
    validate_bookmark_fetch_url(&parsed).ok()?;
    let resp = client
        .get(parsed)
        .timeout(Duration::from_secs(3))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let base_parsed = resp.url().clone();
    let bytes = read_body_capped(resp, 64 * 1024).await?;
    let html = String::from_utf8_lossy(&bytes);
    let href = extract_first_match(
        &html,
        &[
            r#"(?is)<link[^>]+rel\s*=\s*["'][^"']*icon[^"']*["'][^>]+href\s*=\s*["']([^"']+)["']"#,
            r#"(?is)<link[^>]+href\s*=\s*["']([^"']+)["'][^>]+rel\s*=\s*["'][^"']*icon[^"']*["']"#,
        ],
    )?;
    if href.starts_with("data:image/") && href.len() <= 32 * 1024 {
        return Some(href);
    }
    base_parsed.join(&href).ok().map(|u| u.to_string())
}

async fn resolve_origin_favicon(
    public_client: &reqwest::Client,
    direct_client: &reqwest::Client,
    task: &PendingFaviconOrigin,
) -> Option<String> {
    let client = if task.is_private {
        direct_client
    } else {
        public_client
    };

    // 1. Direct /favicon.ico (fastest path)
    let ico_url = format!("{}/favicon.ico", task.origin);
    let direct_ico = fetch_favicon_data_url(client, &ico_url).await;
    if !direct_ico.is_empty() {
        return Some(direct_ico);
    }

    // 2. Parse <link rel="icon"> from homepage or sample URL
    if let Some(link_icon) = extract_icon_url_from_page(client, &task.sample_url).await {
        if link_icon.starts_with("data:image/") {
            return Some(link_icon);
        }
        let fetched = fetch_favicon_data_url(client, &link_icon).await;
        if !fetched.is_empty() {
            return Some(fetched);
        }
    }

    // 3. Public-domain fallback CDN (handles Cloudflare/403 sites without leaking private LAN IPs)
    if !task.is_private {
        let encoded_host: String = url::form_urlencoded::byte_serialize(task.host.as_bytes()).collect();
        let fallback_urls = [
            format!("https://www.google.com/s2/favicons?domain={}&sz=64", encoded_host),
            format!("https://icons.duckduckgo.com/ip3/{}.ico", encoded_host),
        ];
        for fb in fallback_urls {
            let fetched = fetch_favicon_data_url(public_client, &fb).await;
            if !fetched.is_empty() {
                return Some(fetched);
            }
        }
    }

    None
}

async fn fetch_url_meta_inner(raw_url: &str) -> Result<BookmarkFetchedMeta, String> {
    let clean_url = bookmark::sanitize_url(raw_url)?;
    let client = build_http_client(&clean_url, 6)?;

    let resp = client
        .get(&clean_url)
        .send()
        .await
        .map_err(|e| crate::tr_fmt!("无法访问该网页: {}", "無法存取該網頁: {}", "Failed to access webpage: {}", e))?;

    let final_url = resp.url().to_string();
    let base_parsed = resp.url().clone();

    let mut title = String::new();
    let mut description = String::new();
    let mut icon_candidates: Vec<String> = Vec::new();

    if resp.status().is_success() {
        let bytes = read_body_capped(resp, 256 * 1024).await.unwrap_or_default();
        let html = String::from_utf8_lossy(&bytes);

        title = extract_first_match(
            &html,
            &[
                r#"(?is)<meta[^>]+property\s*=\s*["']og:title["'][^>]+content\s*=\s*["']([^"']+)["']"#,
                r#"(?is)<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+property\s*=\s*["']og:title["']"#,
                r#"(?is)<title[^>]*>(.*?)</title>"#,
            ],
        )
        .unwrap_or_default();

        description = extract_first_match(
            &html,
            &[
                r#"(?is)<meta[^>]+property\s*=\s*["']og:description["'][^>]+content\s*=\s*["']([^"']+)["']"#,
                r#"(?is)<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+property\s*=\s*["']og:description["']"#,
                r#"(?is)<meta[^>]+name\s*=\s*["']description["'][^>]+content\s*=\s*["']([^"']+)["']"#,
                r#"(?is)<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+name\s*=\s*["']description["']"#,
            ],
        )
        .unwrap_or_default();

        if let Some(href) = extract_first_match(
            &html,
            &[
                r#"(?is)<link[^>]+rel\s*=\s*["'][^"']*icon[^"']*["'][^>]+href\s*=\s*["']([^"']+)["']"#,
                r#"(?is)<link[^>]+href\s*=\s*["']([^"']+)["'][^>]+rel\s*=\s*["'][^"']*icon[^"']*["']"#,
            ],
        ) {
            if href.starts_with("data:image/") && href.len() <= 32 * 1024 {
                icon_candidates.push(href);
            } else if let Ok(joined) = base_parsed.join(&href) {
                icon_candidates.push(joined.to_string());
            }
        }
    }

    if let Ok(origin_icon) = Url::parse(&format!(
        "{}://{}/favicon.ico",
        base_parsed.scheme(),
        base_parsed.host_str().unwrap_or("")
    )) {
        icon_candidates.push(origin_icon.to_string());
    }

    let mut favicon = String::new();
    for candidate in icon_candidates {
        if candidate.starts_with("data:image/") {
            favicon = candidate;
            break;
        }
        let fetched = fetch_favicon_data_url(&client, &candidate).await;
        if !fetched.is_empty() {
            favicon = fetched;
            break;
        }
    }

    Ok(BookmarkFetchedMeta {
        title: clip_chars(title, 96),
        description: clip_chars(description, 180),
        favicon,
        final_url,
    })
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_get_board() -> Result<BookmarkBoard, String> {
    tauri::async_runtime::spawn_blocking(bookmark::get_board)
        .await
        .map_err(|e| crate::tr_fmt!("读取书签看板失败: {}", "讀取書籤看板失敗: {}", "Failed to load bookmark board: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_create_space(
    name: String,
    color: Option<String>,
) -> Result<BookmarkSpace, String> {
    tauri::async_runtime::spawn_blocking(move || bookmark::create_space(&name, color.as_deref()))
        .await
        .map_err(|e| crate::tr_fmt!("新建分组任务异常: {}", "新建分組任務異常: {}", "Create group task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_update_space(
    id: String,
    name: String,
    color: Option<String>,
) -> Result<BookmarkSpace, String> {
    let res = tauri::async_runtime::spawn_blocking(move || {
        bookmark::update_space(&id, &name, color.as_deref())
    })
    .await
    .map_err(|e| crate::tr_fmt!("更新分组任务异常: {}", "更新分組任務異常: {}", "Update group task failed: {}", e))??;
    notify_local_change();
    Ok(res)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_delete_space(id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || bookmark::delete_space(&id))
        .await
        .map_err(|e| crate::tr_fmt!("删除分组任务异常: {}", "刪除分組任務異常: {}", "Delete group task failed: {}", e))??;
    notify_local_change();
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_create_category(
    name: String,
    color: String,
    icon: String,
    space_id: Option<String>,
) -> Result<BookmarkCategory, String> {
    let res = tauri::async_runtime::spawn_blocking(move || {
        bookmark::create_category(&name, &color, &icon, space_id.as_deref())
    })
    .await
    .map_err(|e| crate::tr_fmt!("新建分类任务异常: {}", "新建分類任務異常: {}", "Create category task failed: {}", e))??;
    notify_local_change();
    Ok(res)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_update_category(
    id: String,
    name: Option<String>,
    color: Option<String>,
    icon: Option<String>,
    space_id: Option<String>,
    pinned: Option<bool>,
    collapsed: Option<bool>,
) -> Result<BookmarkCategory, String> {
    let res = tauri::async_runtime::spawn_blocking(move || {
        bookmark::update_category(
            &id,
            name.as_deref(),
            color.as_deref(),
            icon.as_deref(),
            space_id.as_deref(),
            pinned,
            collapsed,
        )
    })
    .await
    .map_err(|e| crate::tr_fmt!("更新分类任务异常: {}", "更新分類任務異常: {}", "Update category task failed: {}", e))??;
    notify_local_change();
    Ok(res)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_delete_category(
    id: String,
    move_to_category_id: Option<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        bookmark::delete_category(&id, move_to_category_id.as_deref())
    })
    .await
    .map_err(|e| crate::tr_fmt!("删除分类任务异常: {}", "刪除分類任務異常: {}", "Delete category task failed: {}", e))??;
    notify_local_change();
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_reorder_categories(ordered_ids: Vec<String>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || bookmark::reorder_categories(&ordered_ids))
        .await
        .map_err(|e| crate::tr_fmt!("排序分类任务异常: {}", "排序分類任務異常: {}", "Reorder categories task failed: {}", e))??;
    notify_local_change();
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_create_item(
    category_id: String,
    url: String,
    title: Option<String>,
    description: Option<String>,
    note: Option<String>,
    favicon: Option<String>,
) -> Result<BookmarkItem, String> {
    let res = tauri::async_runtime::spawn_blocking(move || {
        bookmark::create_item(
            &category_id,
            &url,
            title.as_deref(),
            description.as_deref(),
            note.as_deref(),
            favicon.as_deref(),
        )
    })
    .await
    .map_err(|e| crate::tr_fmt!("新建书签任务异常: {}", "新建書籤任務異常: {}", "Create bookmark task failed: {}", e))??;
    notify_local_change();
    Ok(res)
}

#[tauri::command(rename_all = "snake_case")]
#[allow(clippy::too_many_arguments)]
pub async fn bookmark_update_item(
    id: String,
    category_id: Option<String>,
    url: Option<String>,
    title: Option<String>,
    description: Option<String>,
    note: Option<String>,
    favicon: Option<String>,
    pinned: Option<bool>,
) -> Result<BookmarkItem, String> {
    let res = tauri::async_runtime::spawn_blocking(move || {
        bookmark::update_item(
            &id,
            category_id.as_deref(),
            url.as_deref(),
            title.as_deref(),
            description.as_deref(),
            note.as_deref(),
            favicon.as_deref(),
            pinned,
        )
    })
    .await
    .map_err(|e| crate::tr_fmt!("更新书签任务异常: {}", "更新書籤任務異常: {}", "Update bookmark task failed: {}", e))??;
    notify_local_change();
    Ok(res)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_delete_item(id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || bookmark::delete_item(&id))
        .await
        .map_err(|e| crate::tr_fmt!("删除书签任务异常: {}", "刪除書籤任務異常: {}", "Delete bookmark task failed: {}", e))??;
    notify_local_change();
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_move_item(
    id: String,
    target_category_id: String,
    target_index: usize,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        bookmark::move_item(&id, &target_category_id, target_index)
    })
    .await
    .map_err(|e| crate::tr_fmt!("移动书签任务异常: {}", "移動書籤任務異常: {}", "Move bookmark task failed: {}", e))??;
    notify_local_change();
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_record_visit(id: String) -> Result<BookmarkItem, String> {
    tauri::async_runtime::spawn_blocking(move || bookmark::record_visit(&id))
        .await
        .map_err(|e| crate::tr_fmt!("记录访问任务异常: {}", "記錄造訪任務異常: {}", "Record visit task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_fetch_meta(url: String) -> Result<BookmarkFetchedMeta, String> {
    fetch_url_meta_inner(&url).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_refresh_item_meta(
    id: String,
    url: String,
    overwrite_title: Option<bool>,
) -> Result<BookmarkItem, String> {
    let meta = fetch_url_meta_inner(&url).await?;
    let should_overwrite = overwrite_title.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        let title_arg = if should_overwrite && !meta.title.is_empty() {
            Some(meta.title.as_str())
        } else {
            None
        };
        let desc_arg = if !meta.description.is_empty() {
            Some(meta.description.as_str())
        } else {
            None
        };
        let fav_arg = if !meta.favicon.is_empty() {
            Some(meta.favicon.as_str())
        } else {
            None
        };
        bookmark::update_item(&id, None, None, title_arg, desc_arg, None, fav_arg, None)
    })
    .await
    .map_err(|e| crate::tr_fmt!("写回网页元信息失败: {}", "寫回網頁中繼資訊失敗: {}", "Failed to save webpage metadata: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_list_chrome_profiles() -> Result<Vec<ChromeProfileInfo>, String> {
    tauri::async_runtime::spawn_blocking(bookmark::list_chrome_profiles)
        .await
        .map_err(|e| crate::tr_fmt!("读取 Chrome 配置失败: {}", "讀取 Chrome 設定檔失敗: {}", "Failed to read Chrome profiles: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_sync_chrome_profile(
    profile_dir: String,
    space_id: Option<String>,
) -> Result<BookmarkImportReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        bookmark::sync_chrome_profile(&profile_dir, space_id.as_deref())
    })
    .await
    .map_err(|e| crate::tr_fmt!("同步 Chrome 书签任务异常: {}", "同步 Chrome 書籤任務異常: {}", "Sync Chrome bookmarks task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_import_html(
    html: String,
    space_id: Option<String>,
) -> Result<BookmarkImportReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        bookmark::import_html(&html, space_id.as_deref())
    })
    .await
    .map_err(|e| crate::tr_fmt!("导入 HTML 书签任务异常: {}", "匯入 HTML 書籤任務異常: {}", "Import HTML bookmarks task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_export_html() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(bookmark::export_html)
        .await
        .map_err(|e| crate::tr_fmt!("导出 HTML 书签任务异常: {}", "匯出 HTML 書籤任務異常: {}", "Export HTML bookmarks task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_start_favicon_queue(
    app: AppHandle,
    force_retry: Option<bool>,
) -> Result<FaviconQueueStartResult, String> {
    let force = force_retry.unwrap_or(false);
    let (propagated, pending) =
        tauri::async_runtime::spawn_blocking(move || bookmark::prepare_favicon_queue(force))
            .await
            .map_err(|e| crate::tr_fmt!("准备图标队列失败: {}", "準備圖示佇列失敗: {}", "Failed to prepare favicon queue: {}", e))??;

    let mut propagated_items = 0;
    for batch in propagated {
        propagated_items += batch.item_ids.len();
        let _ = app.emit_all(
            "BOOKMARK_FAVICON_UPDATED",
            FaviconBatchEvent {
                item_ids: batch.item_ids,
                favicon: batch.favicon,
                done_origins: 0,
                total_origins: pending.len(),
            },
        );
    }

    let total_origins = pending.len();
    if total_origins == 0 {
        return Ok(FaviconQueueStartResult {
            started: false,
            already_running: FAVICON_QUEUE_RUNNING.load(Ordering::SeqCst),
            total_origins: 0,
            propagated_items,
        });
    }

    if FAVICON_QUEUE_RUNNING
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Ok(FaviconQueueStartResult {
            started: false,
            already_running: true,
            total_origins,
            propagated_items,
        });
    }

    let public_client = reqwest::Client::builder()
        .timeout(Duration::from_secs(4))
        .redirect(bookmark_safe_redirect_policy(4))
        .user_agent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")
        .build()
        .map_err(|e| {
            FAVICON_QUEUE_RUNNING.store(false, Ordering::SeqCst);
            crate::tr_fmt!("初始化图标抓取客户端失败: {}", "初始化圖示擷取用戶端失敗: {}", "Failed to initialize favicon client: {}", e)
        })?;

    let direct_client = reqwest::Client::builder()
        .timeout(Duration::from_secs(2))
        .no_proxy()
        .redirect(bookmark_safe_redirect_policy(3))
        .user_agent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")
        .build()
        .map_err(|e| {
            FAVICON_QUEUE_RUNNING.store(false, Ordering::SeqCst);
            crate::tr_fmt!("初始化本地图标客户端失败: {}", "初始化本機圖示用戶端失敗: {}", "Failed to initialize local favicon client: {}", e)
        })?;

    tauri::async_runtime::spawn(async move {
        let _guard = RunningFlagGuard;
        let sem = Arc::new(Semaphore::new(6));
        let done_counter = Arc::new(AtomicUsize::new(0));
        let updated_counter = Arc::new(AtomicUsize::new(0));
        let mut handles = Vec::with_capacity(pending.len());

        for task in pending {
            let permit = match sem.clone().acquire_owned().await {
                Ok(p) => p,
                Err(_) => break,
            };
            let pub_cli = public_client.clone();
            let dir_cli = direct_client.clone();
            let app_handle = app.clone();
            let done_ref = done_counter.clone();
            let updated_ref = updated_counter.clone();

            handles.push(tauri::async_runtime::spawn(async move {
                let _permit = permit;
                let fetched = resolve_origin_favicon(&pub_cli, &dir_cli, &task).await;
                let origin = task.origin.clone();
                let item_ids = task.item_ids.clone();
                let fav_for_db = fetched.clone();

                let saved_ids = tauri::async_runtime::spawn_blocking(move || {
                    bookmark::save_origin_favicon(&origin, &item_ids, fav_for_db.as_deref())
                })
                .await
                .ok()
                .and_then(|r| r.ok())
                .unwrap_or_default();

                let done = done_ref.fetch_add(1, Ordering::SeqCst) + 1;
                if let Some(fav) = fetched {
                    if !saved_ids.is_empty() {
                        updated_ref.fetch_add(saved_ids.len(), Ordering::SeqCst);
                        let _ = app_handle.emit_all(
                            "BOOKMARK_FAVICON_UPDATED",
                            FaviconBatchEvent {
                                item_ids: saved_ids,
                                favicon: fav,
                                done_origins: done,
                                total_origins,
                            },
                        );
                    }
                }
            }));
        }

        for h in handles {
            let _ = h.await;
        }

        let _ = app.emit_all(
            "BOOKMARK_FAVICON_DONE",
            FaviconDoneEvent {
                updated_items: updated_counter.load(Ordering::SeqCst),
                total_origins,
            },
        );
    });

    Ok(FaviconQueueStartResult {
        started: true,
        already_running: false,
        total_origins,
        propagated_items,
    })
}

#[derive(Clone, Serialize)]
struct BookmarkImportProgressPayload {
    job_id: String,
    generated: usize,
}

#[tauri::command(rename_all = "snake_case")]
pub fn bookmark_text_import_engine_info() -> Result<BookmarkImportEngineInfo, String> {
    Ok(bookmark_import::engine_info())
}

#[tauri::command(rename_all = "snake_case")]
pub fn bookmark_text_import_start(
    job_id: String,
    text: String,
    categories: Vec<String>,
) -> Result<(), String> {
    bookmark_import::start_job(&job_id, text, categories)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn bookmark_text_import_advance(
    app: AppHandle,
    job_id: String,
    revision: u32,
    review_id: Option<usize>,
) -> Result<BookmarkImportBatch, String> {
    let emit_job_id = job_id.clone();
    bookmark_import::advance_job(&job_id, revision, review_id, move |generated| {
        let _ = app.emit_all(
            "BOOKMARK_IMPORT_PROGRESS",
            BookmarkImportProgressPayload {
                job_id: emit_job_id.clone(),
                generated,
            },
        );
    })
    .await
}

#[tauri::command(rename_all = "snake_case")]
pub fn bookmark_text_import_cancel(job_id: String) -> Result<(), String> {
    bookmark_import::cancel_job(&job_id);
    Ok(())
}
