use std::path::PathBuf;
use std::time::Duration;
use regex::Regex;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, Window};

use crate::model::whiteboard::{
    self, QuickStickyNodeData, QuickStickyNodeSummary, StickyAttachment, StickyVoiceClip,
    WhiteboardAssetData, WhiteboardAssetMeta, WhiteboardExportPackageResult, WhiteboardGcResult,
    WhiteboardRecord, WhiteboardSearchHit, WhiteboardSnapshotSummary, WhiteboardSummary,
    WhiteboardTransferResult, QUICK_STICKY_BOARD_ID,
};
use crate::services::flowchart_migration::{self, FlowchartMigrationReport};
use crate::services::quick_sticky::{self, QuickStickyShortcutConfig};

#[derive(Default)]
pub struct WhiteboardRefreshState(std::sync::Mutex<Option<bool>>);

#[tauri::command]
pub fn whiteboard_set_display_refresh(window: Window, active: bool) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    if window.label() == "MAIN" {
        let state_window = window.clone();
        window
            .with_webview(move |webview| {
                let state = state_window.state::<WhiteboardRefreshState>();
                set_webview_display_refresh(webview.inner(), &state, active);
            })
            .map_err(|error| error.to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (window, active);
    Ok(())
}

#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
fn set_webview_display_refresh(
    webview: cocoa::base::id,
    state: &WhiteboardRefreshState,
    active: bool,
) {
    use cocoa::base::{id, nil, BOOL, NO, YES};
    use cocoa::foundation::NSString;
    use objc::{class, msg_send, sel, sel_impl};

    let Ok(mut previous) = state.0.lock() else {
        return;
    };
    if active == previous.is_some() {
        return;
    }

    // WKWebView exposes this setting through WebKit's feature list on supported macOS versions.
    unsafe {
        let cls = class!(WKPreferences);
        let configuration: id = msg_send![webview, configuration];
        let preferences: id = msg_send![configuration, preferences];
        let can_list: BOOL = msg_send![cls, respondsToSelector: sel!(_features)];
        let can_read: BOOL = msg_send![preferences, respondsToSelector: sel!(_isEnabledForFeature:)];
        let can_write: BOOL = msg_send![preferences, respondsToSelector: sel!(_setEnabled:forFeature:)];
        if can_list == NO || can_read == NO || can_write == NO {
            return;
        }
        let features: id = msg_send![cls, _features];
        let count: usize = msg_send![features, count];
        let key = NSString::alloc(nil).init_str("PreferPageRenderingUpdatesNear60FPSEnabled");
        for index in 0..count {
            let feature: id = msg_send![features, objectAtIndex: index];
            let feature_key: id = msg_send![feature, key];
            let matches: BOOL = msg_send![feature_key, isEqualToString: key];
            if matches != NO {
                let prefer_60 = if active {
                    let enabled: BOOL = msg_send![preferences, _isEnabledForFeature: feature];
                    *previous = Some(enabled != NO);
                    NO
                } else if previous.take() == Some(true) {
                    YES
                } else {
                    NO
                };
                let _: () = msg_send![preferences, _setEnabled: prefer_60 forFeature: feature];
                break;
            }
        }
        let _: () = msg_send![key, release];
    }
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_list() -> Result<Vec<WhiteboardSummary>, String> {
    tauri::async_runtime::spawn_blocking(whiteboard::list_boards)
        .await
        .map_err(|e| crate::tr_fmt!("读取白板列表任务异常: {}", "讀取白板列表任務異常: {}", "Load whiteboards task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_get(id: String) -> Result<WhiteboardRecord, String> {
    tauri::async_runtime::spawn_blocking(move || whiteboard::get_board(&id))
        .await
        .map_err(|e| crate::tr_fmt!("读取白板详情任务异常: {}", "讀取白板詳情任務異常: {}", "Load whiteboard task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_create(title: Option<String>) -> Result<WhiteboardRecord, String> {
    tauri::async_runtime::spawn_blocking(move || whiteboard::create_board(title))
        .await
        .map_err(|e| crate::tr_fmt!("新建白板任务异常: {}", "新建白板任務異常: {}", "Create whiteboard task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_save(
    id: String,
    title: String,
    viewport_json: String,
    doc_json: String,
    node_count: i64,
    thumbnail: Option<String>,
) -> Result<WhiteboardSummary, String> {
    tauri::async_runtime::spawn_blocking(move || {
        whiteboard::save_board(
            &id,
            &title,
            &viewport_json,
            &doc_json,
            node_count,
            thumbnail.as_deref(),
        )
    })
    .await
    .map_err(|e| crate::tr_fmt!("保存白板任务异常: {}", "儲存白板任務異常: {}", "Save whiteboard task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_rename(id: String, title: String) -> Result<WhiteboardSummary, String> {
    tauri::async_runtime::spawn_blocking(move || whiteboard::rename_board(&id, &title))
        .await
        .map_err(|e| crate::tr_fmt!("重命名白板任务异常: {}", "重新命名白板任務異常: {}", "Rename whiteboard task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_set_pinned(id: String, pinned: bool) -> Result<WhiteboardSummary, String> {
    tauri::async_runtime::spawn_blocking(move || whiteboard::set_pinned(&id, pinned))
        .await
        .map_err(|e| crate::tr_fmt!("置顶白板任务异常: {}", "置頂白板任務異常: {}", "Pin whiteboard task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_duplicate(id: String) -> Result<WhiteboardRecord, String> {
    tauri::async_runtime::spawn_blocking(move || whiteboard::duplicate_board(&id))
        .await
        .map_err(|e| crate::tr_fmt!("复制白板任务异常: {}", "複製白板任務異常: {}", "Duplicate whiteboard task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_delete(id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || whiteboard::delete_board(&id))
        .await
        .map_err(|e| crate::tr_fmt!("删除白板任务异常: {}", "刪除白板任務異常: {}", "Delete whiteboard task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_save_asset(
    base64: String,
    ext: String,
) -> Result<WhiteboardAssetMeta, String> {
    let meta = tauri::async_runtime::spawn_blocking(move || whiteboard::save_asset(&base64, &ext))
        .await
        .map_err(|e| crate::tr_fmt!("保存白板图片任务异常: {}", "儲存白板圖片任務異常: {}", "Save whiteboard asset task failed: {}", e))??;

    // Silently index OCR text in the background only for raster images (skip PDF/docs/archives/SVG/audio)
    let aid = meta.asset_id.clone();
    let lower_aid = aid.to_ascii_lowercase();
    let is_raster_image = lower_aid.ends_with(".png")
        || lower_aid.ends_with(".jpg")
        || lower_aid.ends_with(".webp")
        || lower_aid.ends_with(".gif")
        || lower_aid.ends_with(".bmp")
        || lower_aid.ends_with(".heic")
        || lower_aid.ends_with(".avif")
        || lower_aid.ends_with(".tiff");
    if is_raster_image {
        tauri::async_runtime::spawn_blocking(move || {
            let _ = whiteboard::ensure_asset_ocr(&aid);
        });
    }
    Ok(meta)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_read_asset(asset_id: String) -> Result<WhiteboardAssetData, String> {
    tauri::async_runtime::spawn_blocking(move || whiteboard::read_asset(&asset_id))
        .await
        .map_err(|e| crate::tr_fmt!("读取白板图片任务异常: {}", "讀取白板圖片任務異常: {}", "Read whiteboard asset task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_gc_assets() -> Result<WhiteboardGcResult, String> {
    tauri::async_runtime::spawn_blocking(whiteboard::gc_orphan_assets)
        .await
        .map_err(|e| crate::tr_fmt!("清理白板资源任务异常: {}", "清理白板資源任務異常: {}", "Clean whiteboard assets task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_get_quick_sticky_board() -> Result<WhiteboardRecord, String> {
    tauri::async_runtime::spawn_blocking(whiteboard::ensure_quick_sticky_board)
        .await
        .map_err(|e| crate::tr_fmt!("读取随手便签白板失败: {}", "讀取隨手便籤白板失敗: {}", "Failed to load Quick Sticky board: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn quick_sticky_spawn(
    app: AppHandle,
    node_id: Option<String>,
    color: Option<String>,
) -> Result<String, String> {
    quick_sticky::spawn_quick_sticky_window(&app, node_id, color)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn quick_sticky_list_nodes() -> Result<Vec<QuickStickyNodeSummary>, String> {
    tauri::async_runtime::spawn_blocking(whiteboard::list_quick_sticky_nodes)
        .await
        .map_err(|e| crate::tr_fmt!("读取便签列表失败: {}", "讀取便籤列表失敗: {}", "Failed to load sticky notes: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn quick_sticky_open_main_app(
    app: AppHandle,
    open_sticky_board: Option<bool>,
    preview_asset_id: Option<String>,
    preview_name: Option<String>,
) -> Result<(), String> {
    quick_sticky::open_main_window(
        &app,
        open_sticky_board.unwrap_or(true),
        preview_asset_id,
        preview_name,
    )
}

#[tauri::command(rename_all = "snake_case")]
pub async fn quick_sticky_get_node(node_id: String) -> Result<Option<QuickStickyNodeData>, String> {
    tauri::async_runtime::spawn_blocking(move || whiteboard::get_quick_sticky_node(&node_id))
        .await
        .map_err(|e| crate::tr_fmt!("读取随手便签失败: {}", "讀取隨手便籤失敗: {}", "Failed to load sticky note: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn quick_sticky_upsert(
    app: AppHandle,
    node_id: String,
    text: String,
    color: String,
    font_size: i64,
    attachments: Option<Vec<StickyAttachment>>,
    voice_clips: Option<Vec<StickyVoiceClip>>,
) -> Result<WhiteboardSummary, String> {
    let nid = node_id.clone();
    let summary = tauri::async_runtime::spawn_blocking(move || {
        whiteboard::upsert_quick_sticky_node(&nid, &text, &color, font_size, attachments, voice_clips)
    })
    .await
    .map_err(|e| crate::tr_fmt!("保存随手便签失败: {}", "儲存隨手便籤失敗: {}", "Failed to save sticky note: {}", e))??;

    let _ = app.emit_all(
        "WHITEBOARD_QUICK_STICKY_UPDATED",
        serde_json::json!({
            "boardId": summary.id,
            "nodeId": node_id,
            "nodeCount": summary.node_count,
            "updatedAt": summary.updated_at,
        }),
    );
    Ok(summary)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn quick_sticky_delete_node(
    app: AppHandle,
    node_id: String,
) -> Result<WhiteboardSummary, String> {
    let nid = node_id.clone();
    let summary = tauri::async_runtime::spawn_blocking(move || {
        whiteboard::delete_quick_sticky_node(&nid)
    })
    .await
    .map_err(|e| crate::tr_fmt!("删除随手便签失败: {}", "刪除隨手便籤失敗: {}", "Failed to delete sticky note: {}", e))??;

    let _ = app.emit_all(
        "WHITEBOARD_QUICK_STICKY_UPDATED",
        serde_json::json!({
            "boardId": summary.id,
            "nodeId": node_id,
            "deleted": true,
            "nodeCount": summary.node_count,
            "updatedAt": summary.updated_at,
        }),
    );
    Ok(summary)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn quick_sticky_set_always_on_top(window: Window, pinned: bool) -> Result<(), String> {
    quick_sticky::set_floating_always_on_top(&window, pinned)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn quick_sticky_get_shortcut() -> Result<QuickStickyShortcutConfig, String> {
    tauri::async_runtime::spawn_blocking(quick_sticky::get_shortcut_settings)
        .await
        .map_err(|e| crate::tr_fmt!("读取随手便签快捷键失败: {}", "讀取隨手便籤快捷鍵失敗: {}", "Failed to read Quick Sticky shortcut: {}", e))
}

#[tauri::command(rename_all = "snake_case")]
pub async fn quick_sticky_set_shortcut(
    app: AppHandle,
    enabled: bool,
    shortcut: String,
) -> Result<QuickStickyShortcutConfig, String> {
    quick_sticky::update_shortcut_settings(&app, enabled, shortcut)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_search_global(query: String) -> Result<Vec<WhiteboardSearchHit>, String> {
    tauri::async_runtime::spawn_blocking(move || whiteboard::search_global(&query))
        .await
        .map_err(|e| crate::tr_fmt!("全局搜索白板失败: {}", "全域搜尋白板失敗: {}", "Global whiteboard search failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_ocr_asset(asset_id: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || whiteboard::ensure_asset_ocr(&asset_id))
        .await
        .map_err(|e| crate::tr_fmt!("识别图片文字失败: {}", "辨識圖片文字失敗: {}", "Image OCR failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_index_missing_ocr(limit: Option<usize>) -> Result<usize, String> {
    let cap = limit.unwrap_or(12).clamp(1, 50);
    tauri::async_runtime::spawn_blocking(move || whiteboard::index_missing_ocr(cap))
        .await
        .map_err(|e| crate::tr_fmt!("后台索引图片文字失败: {}", "背景索引圖片文字失敗: {}", "Background OCR indexing failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_transfer_nodes(
    app: AppHandle,
    source_board_id: String,
    target_board_id: String,
    node_ids: Vec<String>,
    remove_from_source: bool,
) -> Result<WhiteboardTransferResult, String> {
    let touches_quick_sticky =
        source_board_id == QUICK_STICKY_BOARD_ID || target_board_id == QUICK_STICKY_BOARD_ID;
    let res = tauri::async_runtime::spawn_blocking(move || {
        whiteboard::transfer_nodes(
            &source_board_id,
            &target_board_id,
            &node_ids,
            remove_from_source,
        )
    })
    .await
    .map_err(|e| crate::tr_fmt!("迁移白板节点失败: {}", "遷移白板節點失敗: {}", "Failed to transfer whiteboard nodes: {}", e))??;

    if touches_quick_sticky {
        let _ = app.emit_all(
            "WHITEBOARD_QUICK_STICKY_UPDATED",
            serde_json::json!({
                "boardId": QUICK_STICKY_BOARD_ID,
                "transferred": true,
            }),
        );
    }
    Ok(res)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_list_snapshots(
    board_id: String,
) -> Result<Vec<WhiteboardSnapshotSummary>, String> {
    tauri::async_runtime::spawn_blocking(move || whiteboard::list_snapshots(&board_id))
        .await
        .map_err(|e| crate::tr_fmt!("读取历史快照失败: {}", "讀取歷史快照失敗: {}", "Failed to load snapshots: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_create_snapshot(
    board_id: String,
    label: Option<String>,
) -> Result<WhiteboardSnapshotSummary, String> {
    tauri::async_runtime::spawn_blocking(move || whiteboard::create_snapshot(&board_id, label))
        .await
        .map_err(|e| crate::tr_fmt!("创建历史快照失败: {}", "建立歷史快照失敗: {}", "Failed to create snapshot: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_restore_snapshot(
    board_id: String,
    snapshot_id: String,
) -> Result<WhiteboardRecord, String> {
    tauri::async_runtime::spawn_blocking(move || {
        whiteboard::restore_snapshot(&board_id, &snapshot_id)
    })
    .await
    .map_err(|e| crate::tr_fmt!("恢复历史快照失败: {}", "復原歷史快照失敗: {}", "Failed to restore snapshot: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_export_package(
    board_id: String,
    file_path: String,
) -> Result<WhiteboardExportPackageResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        whiteboard::export_board_package(&board_id, &PathBuf::from(&file_path))
    })
    .await
    .map_err(|e| crate::tr_fmt!("导出看板备份包失败: {}", "匯出白板備份套件失敗: {}", "Failed to export board package: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_import_package(file_path: String) -> Result<WhiteboardRecord, String> {
    let (record, imported_assets) = tauri::async_runtime::spawn_blocking(move || {
        whiteboard::import_board_package(&PathBuf::from(&file_path))
    })
    .await
    .map_err(|e| crate::tr_fmt!("导入看板备份包失败: {}", "匯入白板備份套件失敗: {}", "Failed to import board package: {}", e))??;

    // Background Vision OCR indexing for imported images
    if !imported_assets.is_empty() {
        tauri::async_runtime::spawn_blocking(move || {
            for aid in imported_assets.into_iter().take(20) {
                if !aid.ends_with(".svg") {
                    let _ = whiteboard::ensure_asset_ocr(&aid);
                }
            }
        });
    }
    Ok(record)
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WhiteboardLinkMeta {
    pub title: String,
    pub description: String,
}

fn decode_html_entities(input: &str) -> String {
    input
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#x27;", "'")
        .replace("&nbsp;", " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn extract_meta_content(html: &str, patterns: &[&str]) -> Option<String> {
    for pat in patterns {
        if let Ok(re) = Regex::new(pat) {
            if let Some(caps) = re.captures(html) {
                if let Some(m) = caps.get(1) {
                    let clean = decode_html_entities(m.as_str()).trim().to_string();
                    if !clean.is_empty() {
                        return Some(clean);
                    }
                }
            }
        }
    }
    None
}

fn is_blocked_ssrf_ip(ip: std::net::IpAddr) -> bool {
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
                || (v6.segments()[0] & 0xffc0) == 0xfe80 // link-local fe80::/10
                || v6
                    .to_ipv4_mapped()
                    .map(|v4| is_blocked_ssrf_ip(std::net::IpAddr::V4(v4)))
                    .unwrap_or(false)
        }
    }
}

fn validate_safe_external_url(url: &reqwest::Url) -> Result<(), String> {
    if url.scheme() != "http" && url.scheme() != "https" {
        return Err(crate::tr!("仅支持 http/https 链接", "僅支援 http/https 連結", "Only http/https links are supported").to_string());
    }
    let host = url
        .host_str()
        .ok_or_else(|| crate::tr!("网址缺少有效主机名", "網址缺少有效主機名稱", "URL is missing a valid hostname").to_string())?
        .trim()
        .trim_end_matches('.')
        .to_ascii_lowercase();
    if host.is_empty()
        || host == "localhost"
        || host.ends_with(".localhost")
        || host == "metadata.google.internal"
    {
        return Err(crate::tr!("出于安全考虑，拒绝访问本机或云元数据地址", "基於安全考量，拒絕存取本機或雲端中繼資料位址", "For security, access to localhost or cloud metadata addresses is denied").to_string());
    }
    if let Ok(ip) = host.trim_start_matches('[').trim_end_matches(']').parse::<std::net::IpAddr>() {
        if is_blocked_ssrf_ip(ip) {
            return Err(crate::tr!("出于安全考虑，拒绝访问本机环回或链路本地地址", "基於安全考量，拒絕存取本機迴路或連結本機位址", "For security, access to loopback or link-local addresses is denied").to_string());
        }
    }
    let port = url.port_or_known_default().unwrap_or(80);
    if let Ok(addrs) = std::net::ToSocketAddrs::to_socket_addrs(&(host.as_str(), port)) {
        for sa in addrs {
            if is_blocked_ssrf_ip(sa.ip()) {
                return Err(crate::tr!("目标域名解析到了受限的本机/元数据地址，已拒绝访问", "目標網域解析到了受限的本機/中繼資料位址，已拒絕存取", "Target domain resolved to a restricted local/metadata address; access denied").to_string());
            }
        }
    }
    Ok(())
}

fn ssrf_safe_redirect_policy(max_hops: usize) -> reqwest::redirect::Policy {
    reqwest::redirect::Policy::custom(move |attempt| {
        if attempt.previous().len() >= max_hops {
            return attempt.error(crate::tr!("重定向次数过多", "重新導向次數過多", "Too many redirects"));
        }
        if let Err(msg) = validate_safe_external_url(attempt.url()) {
            return attempt.error(msg);
        }
        attempt.follow()
    })
}

async fn read_response_capped(mut resp: reqwest::Response, max_bytes: usize) -> Vec<u8> {
    let mut out = Vec::with_capacity(max_bytes.min(16 * 1024));
    while let Ok(Some(chunk)) = resp.chunk().await {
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
    out
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_fetch_link_meta(url: String) -> Result<WhiteboardLinkMeta, String> {
    let trimmed = url.trim();
    let parsed = reqwest::Url::parse(trimmed).map_err(|_| crate::tr!("网址格式无效", "網址格式無效", "Invalid URL format").to_string())?;
    validate_safe_external_url(&parsed)?;

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .redirect(ssrf_safe_redirect_policy(4))
        .user_agent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15")
        .build()
        .map_err(|e| crate::tr_fmt!("初始化网络客户端失败: {}", "初始化網路用戶端失敗: {}", "Failed to initialize HTTP client: {}", e))?;

    let resp = client
        .get(parsed)
        .send()
        .await
        .map_err(|e| crate::tr_fmt!("请求链接失败: {}", "請求連結失敗: {}", "Failed to fetch link: {}", e))?;

    if !resp.status().is_success() {
        return Err(crate::tr_fmt!("页面返回状态码 {}", "頁面回傳狀態碼 {}", "Page returned status {}", resp.status()));
    }

    let bytes = read_response_capped(resp, 256 * 1024).await;
    let html = String::from_utf8_lossy(&bytes);

    let title = extract_meta_content(
        &html,
        &[
            r#"(?is)<meta[^>]+property\s*=\s*["']og:title["'][^>]+content\s*=\s*["']([^"']+)["']"#,
            r#"(?is)<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+property\s*=\s*["']og:title["']"#,
            r#"(?is)<title[^>]*>(.*?)</title>"#,
        ],
    )
    .unwrap_or_default();

    let description = extract_meta_content(
        &html,
        &[
            r#"(?is)<meta[^>]+property\s*=\s*["']og:description["'][^>]+content\s*=\s*["']([^"']+)["']"#,
            r#"(?is)<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+property\s*=\s*["']og:description["']"#,
            r#"(?is)<meta[^>]+name\s*=\s*["']description["'][^>]+content\s*=\s*["']([^"']+)["']"#,
            r#"(?is)<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+name\s*=\s*["']description["']"#,
        ],
    )
    .unwrap_or_default();

    let clip = |s: String, max_chars: usize| -> String {
        if s.chars().count() <= max_chars {
            s
        } else {
            format!("{}…", s.chars().take(max_chars).collect::<String>())
        }
    };

    Ok(WhiteboardLinkMeta {
        title: clip(title, 80),
        description: clip(description, 160),
    })
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WhiteboardEmbedProbe {
    pub embeddable: bool,
    pub block_reason: String,
    pub final_url: String,
    pub title: String,
    pub description: String,
    pub image_url: String,
}

fn check_frame_block_reason(headers: &reqwest::header::HeaderMap) -> Option<String> {
    if let Some(xfo) = headers.get("x-frame-options").and_then(|v| v.to_str().ok()) {
        let low = xfo.trim().to_lowercase();
        if low.contains("deny") || low.contains("sameorigin") || low.contains("allow-from") {
            return Some(format!("X-Frame-Options: {}", xfo.trim()));
        }
    }
    for val in headers.get_all("content-security-policy") {
        if let Ok(csp) = val.to_str() {
            for directive in csp.split(';') {
                let d = directive.trim();
                let low = d.to_lowercase();
                if low.starts_with("frame-ancestors") {
                    let rest = low.trim_start_matches("frame-ancestors").trim();
                    let tokens: Vec<&str> = rest.split_whitespace().collect();
                    let allows_any = tokens.iter().any(|t| *t == "*" || *t == "https:" || *t == "http:");
                    if !allows_any {
                        return Some(crate::tr!("CSP frame-ancestors 限制", "CSP frame-ancestors 限制", "Restricted by CSP frame-ancestors").to_string());
                    }
                }
            }
        }
    }
    None
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_inspect_embed_url(url: String) -> Result<WhiteboardEmbedProbe, String> {
    let trimmed = url.trim();
    let parsed = reqwest::Url::parse(trimmed).map_err(|_| crate::tr!("网址格式无效", "網址格式無效", "Invalid URL format").to_string())?;
    validate_safe_external_url(&parsed)?;

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(7))
        .redirect(ssrf_safe_redirect_policy(5))
        .user_agent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15")
        .build()
        .map_err(|e| crate::tr_fmt!("初始化网络客户端失败: {}", "初始化網路用戶端失敗: {}", "Failed to initialize HTTP client: {}", e))?;

    let resp = client
        .get(parsed)
        .send()
        .await
        .map_err(|e| crate::tr_fmt!("无法访问该网址: {}", "無法存取該網址: {}", "Failed to access URL: {}", e))?;

    let final_url = resp.url().to_string();
    let base_parsed = resp.url().clone();
    let block_reason = check_frame_block_reason(resp.headers()).unwrap_or_default();
    let embeddable = block_reason.is_empty();

    let bytes = read_response_capped(resp, 256 * 1024).await;
    let html = String::from_utf8_lossy(&bytes);

    let title = extract_meta_content(
        &html,
        &[
            r#"(?is)<meta[^>]+property\s*=\s*["']og:title["'][^>]+content\s*=\s*["']([^"']+)["']"#,
            r#"(?is)<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+property\s*=\s*["']og:title["']"#,
            r#"(?is)<title[^>]*>(.*?)</title>"#,
        ],
    )
    .unwrap_or_default();

    let description = extract_meta_content(
        &html,
        &[
            r#"(?is)<meta[^>]+property\s*=\s*["']og:description["'][^>]+content\s*=\s*["']([^"']+)["']"#,
            r#"(?is)<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+property\s*=\s*["']og:description["']"#,
            r#"(?is)<meta[^>]+name\s*=\s*["']description["'][^>]+content\s*=\s*["']([^"']+)["']"#,
            r#"(?is)<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+name\s*=\s*["']description["']"#,
        ],
    )
    .unwrap_or_default();

    let raw_image = extract_meta_content(
        &html,
        &[
            r#"(?is)<meta[^>]+property\s*=\s*["']og:image["'][^>]+content\s*=\s*["']([^"']+)["']"#,
            r#"(?is)<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+property\s*=\s*["']og:image["']"#,
        ],
    )
    .unwrap_or_default();

    let image_url = if raw_image.is_empty() {
        String::new()
    } else if raw_image.starts_with("http://") || raw_image.starts_with("https://") {
        raw_image
    } else {
        base_parsed
            .join(&raw_image)
            .map(|u| u.to_string())
            .unwrap_or_default()
    };

    let clip = |s: String, max_chars: usize| -> String {
        if s.chars().count() <= max_chars {
            s
        } else {
            format!("{}…", s.chars().take(max_chars).collect::<String>())
        }
    };

    Ok(WhiteboardEmbedProbe {
        embeddable,
        block_reason,
        final_url,
        title: clip(title, 80),
        description: clip(description, 180),
        image_url,
    })
}

#[tauri::command(rename_all = "snake_case")]
pub fn whiteboard_open_web_window(
    app: AppHandle,
    url: String,
    title: Option<String>,
) -> Result<(), String> {
    let trimmed = url.trim();
    let req_parsed = reqwest::Url::parse(trimmed).map_err(|_| crate::tr!("网址格式无效", "網址格式無效", "Invalid URL format").to_string())?;
    validate_safe_external_url(&req_parsed)?;
    let parsed = tauri::Url::parse(trimmed).map_err(|_| crate::tr!("网址格式无效", "網址格式無效", "Invalid URL format").to_string())?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err(crate::tr!("仅支持打开 http/https 网页", "僅支援開啟 http/https 網頁", "Only http/https webpages are supported").to_string());
    }

    let label = format!("wb-web-{}", &uuid::Uuid::new_v4().to_string()[..8]);
    let win_title = title
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| parsed.host_str().unwrap_or(crate::tr!("网页预览", "網頁預覽", "Web Preview")).to_string());

    tauri::WindowBuilder::new(&app, label, tauri::WindowUrl::External(parsed))
        .title(win_title)
        .inner_size(1040.0, 720.0)
        .min_inner_size(480.0, 360.0)
        .resizable(true)
        .center()
        .build()
        .map_err(|e| crate::tr_fmt!("打开独立网页窗口失败: {}", "開啟獨立網頁視窗失敗: {}", "Failed to open web window: {}", e))?;

    Ok(())
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WhiteboardLocalFileMeta {
    pub name: String,
    pub path: String,
    pub size: u64,
    pub ext: String,
    pub is_dir: bool,
    pub exists: bool,
}

#[tauri::command(rename_all = "snake_case")]
pub fn whiteboard_stat_local_file(path: String) -> Result<WhiteboardLocalFileMeta, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err(crate::tr!("文件路径不能为空", "檔案路徑不能為空", "File path cannot be empty").to_string());
    }
    let p = std::path::Path::new(trimmed);
    let name = p
        .file_name()
        .map(|s| s.to_string_lossy().into_owned())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| trimmed.to_string());
    let ext = p
        .extension()
        .map(|s| s.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    match std::fs::metadata(p) {
        Ok(meta) => Ok(WhiteboardLocalFileMeta {
            name,
            path: trimmed.to_string(),
            size: if meta.is_dir() { 0 } else { meta.len() },
            ext,
            is_dir: meta.is_dir(),
            exists: true,
        }),
        Err(_) => Ok(WhiteboardLocalFileMeta {
            name,
            path: trimmed.to_string(),
            size: 0,
            ext,
            is_dir: false,
            exists: false,
        }),
    }
}

#[tauri::command(rename_all = "snake_case")]
pub fn whiteboard_quicklook_file(path: String) -> Result<(), String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err(crate::tr!("文件路径不能为空", "檔案路徑不能為空", "File path cannot be empty").to_string());
    }
    let canonical = std::path::Path::new(trimmed)
        .canonicalize()
        .map_err(|_| crate::tr!("原文件不存在或已被移动", "原檔案不存在或已被移動", "Original file does not exist or has been moved").to_string())?;
    #[cfg(target_os = "macos")]
    {
        use std::process::{Command, Stdio};
        if canonical.is_dir() {
            Command::new("/usr/bin/open")
                .arg(&canonical)
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
                .map_err(|e| crate::tr_fmt!("打开文件夹失败: {}", "開啟資料夾失敗: {}", "Failed to open folder: {}", e))?;
        } else {
            Command::new("/usr/bin/qlmanage")
                .arg("-p")
                .arg(&canonical)
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
                .map_err(|e| crate::tr_fmt!("启动 QuickLook 预览失败: {}", "啟動 QuickLook 預覽失敗: {}", "Failed to launch QuickLook preview: {}", e))?;
        }
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    {
        Err(crate::tr!("当前系统暂不支持 QuickLook 预览", "目前系統暫不支援 QuickLook 預覽", "QuickLook preview is not supported on this OS").to_string())
    }
}

fn is_dangerous_executable_path(path: &std::path::Path) -> bool {
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if matches!(
        ext.as_str(),
        "app"
            | "command"
            | "sh"
            | "zsh"
            | "bash"
            | "scpt"
            | "applescript"
            | "pkg"
            | "mpkg"
            | "dmg"
            | "workflow"
            | "action"
            | "terminal"
            | "tool"
            | "py"
            | "rb"
            | "pl"
            | "jar"
    ) {
        return true;
    }
    #[cfg(unix)]
    if let Ok(meta) = std::fs::metadata(path) {
        use std::os::unix::fs::PermissionsExt;
        if meta.is_file() && (meta.permissions().mode() & 0o111) != 0 {
            return true;
        }
    }
    false
}

#[tauri::command(rename_all = "snake_case")]
pub fn whiteboard_open_local_file(path: String, reveal_in_finder: bool) -> Result<(), String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err(crate::tr!("文件路径不能为空", "檔案路徑不能為空", "File path cannot be empty").to_string());
    }
    let canonical = std::path::Path::new(trimmed)
        .canonicalize()
        .map_err(|_| crate::tr!("原文件不存在或已被移动", "原檔案不存在或已被移動", "Original file does not exist or has been moved").to_string())?;
    #[cfg(target_os = "macos")]
    {
        use std::process::{Command, Stdio};
        let force_reveal = reveal_in_finder || is_dangerous_executable_path(&canonical);
        let mut cmd = Command::new("/usr/bin/open");
        if force_reveal {
            cmd.arg("-R");
        }
        cmd.arg(&canonical)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| crate::tr_fmt!("打开文件失败: {}", "開啟檔案失敗: {}", "Failed to open file: {}", e))?;
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = reveal_in_finder;
        Err(crate::tr!("当前系统暂不支持此操作", "目前系統暫不支援此操作", "This action is not supported on this OS").to_string())
    }
}

fn sanitize_preview_filename(display_name: Option<&str>, fallback_asset_id: &str) -> String {
    let raw = display_name
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or(fallback_asset_id);
    let cleaned: String = raw
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '\0' | '\r' | '\n' => '_',
            c if c.is_control() => '_',
            _ => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_start_matches('.');
    if trimmed.is_empty() || trimmed.contains("..") {
        fallback_asset_id.to_string()
    } else {
        trimmed.chars().take(180).collect()
    }
}

fn materialize_asset_preview_file(
    asset_id: &str,
    display_name: Option<&str>,
) -> Result<std::path::PathBuf, String> {
    if !whiteboard::is_safe_asset_id(asset_id) {
        return Err(crate::tr!("非法附件标识", "無效的附件識別碼", "Invalid attachment ID").to_string());
    }
    let bytes = whiteboard::read_asset_raw_bytes(asset_id)?;
    let prefix = asset_id
        .split('.')
        .next()
        .filter(|s| !s.is_empty())
        .unwrap_or("asset");
    let root = std::env::temp_dir().join("racoon_wb_files");
    let item_dir = root.join(prefix);
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        let _ = std::fs::DirBuilder::new()
            .recursive(true)
            .mode(0o700)
            .create(&item_dir);
    }
    #[cfg(not(unix))]
    {
        std::fs::create_dir_all(&item_dir)
            .map_err(|e| crate::tr_fmt!("创建预览临时目录失败: {}", "建立預覽暫存目錄失敗: {}", "Failed to create preview temp directory: {}", e))?;
    }
    let filename = sanitize_preview_filename(display_name, asset_id);
    let target = item_dir.join(filename);
    let needs_write = match std::fs::metadata(&target) {
        Ok(meta) => !meta.is_file() || meta.len() != bytes.len() as u64,
        Err(_) => true,
    };
    if needs_write {
        std::fs::write(&target, &bytes).map_err(|e| crate::tr_fmt!("写入预览临时文件失败: {}", "寫入預覽暫存檔案失敗: {}", "Failed to write preview temp file: {}", e))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&target, std::fs::Permissions::from_mode(0o600));
        }
    }
    Ok(target)
}

#[tauri::command(rename_all = "snake_case")]
pub fn whiteboard_quicklook_asset(asset_id: String, name: Option<String>) -> Result<(), String> {
    let target = materialize_asset_preview_file(asset_id.trim(), name.as_deref())?;
    whiteboard_quicklook_file(target.to_string_lossy().into_owned())
}

#[tauri::command(rename_all = "snake_case")]
pub fn whiteboard_open_asset(
    asset_id: String,
    name: Option<String>,
    reveal_in_finder: bool,
) -> Result<(), String> {
    let target = materialize_asset_preview_file(asset_id.trim(), name.as_deref())?;
    whiteboard_open_local_file(target.to_string_lossy().into_owned(), reveal_in_finder)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_pdf_inspect(
    asset_id: Option<String>,
    path: Option<String>,
) -> Result<crate::services::pdf_render::PdfDocumentMeta, String> {
    tauri::async_runtime::spawn_blocking(move || {
        crate::services::pdf_render::inspect_whiteboard_pdf(asset_id.as_deref(), path.as_deref())
    })
    .await
    .map_err(|e| crate::tr_fmt!("解析 PDF 任务异常: {}", "解析 PDF 任務異常: {}", "PDF inspect task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_pdf_prefetch(
    asset_id: Option<String>,
    path: Option<String>,
    pages: Vec<u32>,
    width: u32,
) -> Result<u32, String> {
    tauri::async_runtime::spawn_blocking(move || {
        crate::services::pdf_render::prefetch_whiteboard_pdf_pages(
            asset_id.as_deref(),
            path.as_deref(),
            &pages,
            width,
        )
    })
    .await
    .map_err(|e| crate::tr_fmt!("预渲染 PDF 页面任务异常: {}", "預算繪 PDF 頁面任務異常: {}", "PDF prefetch task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_pdf_render_page(
    asset_id: Option<String>,
    path: Option<String>,
    page: u32,
    width: u32,
) -> Result<WhiteboardAssetData, String> {
    use base64::Engine as _;
    let key_id = asset_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .unwrap_or_else(|| "__local__".to_string());
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = crate::services::pdf_render::render_whiteboard_pdf_page(
            asset_id.as_deref(),
            path.as_deref(),
            page.max(1),
            width.clamp(120, 2600),
        )?;
        Ok(WhiteboardAssetData {
            asset_id: key_id,
            mime: "image/jpeg".to_string(),
            base64: base64::engine::general_purpose::STANDARD.encode(&bytes),
        })
    })
    .await
    .map_err(|e| crate::tr_fmt!("渲染 PDF 页面任务异常: {}", "算繪 PDF 頁面任務異常: {}", "PDF page render task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub fn whiteboard_import_local_image(path: String) -> Result<WhiteboardAssetMeta, String> {
    use base64::Engine as _;
    let trimmed = path.trim();
    let p = std::path::Path::new(trimmed);
    if !p.is_file() {
        return Err(crate::tr!("图片文件不存在", "圖片檔案不存在", "Image file does not exist").to_string());
    }
    let meta_fs = std::fs::metadata(p).map_err(|e| crate::tr_fmt!("读取图片信息失败: {}", "讀取圖片資訊失敗: {}", "Failed to read image metadata: {}", e))?;
    if meta_fs.len() > 30 * 1024 * 1024 {
        return Err(crate::tr!("单张图片大小不能超过 30 MB", "單張圖片大小不能超過 30 MB", "Single image size cannot exceed 30 MB").to_string());
    }
    let bytes = std::fs::read(p).map_err(|e| crate::tr_fmt!("读取图片失败: {}", "讀取圖片失敗: {}", "Failed to read image: {}", e))?;
    let detected = image::guess_format(&bytes)
        .map_err(|_| crate::tr!("所选文件不是有效的位图图片格式，已拒绝导入", "所選檔案不是有效的點陣圖片格式，已拒絕匯入", "Selected file is not a valid raster image format; import rejected").to_string())?;
    let ext = match detected {
        image::ImageFormat::Png => "png",
        image::ImageFormat::Jpeg => "jpg",
        image::ImageFormat::Gif => "gif",
        image::ImageFormat::WebP => "webp",
        image::ImageFormat::Bmp => "bmp",
        image::ImageFormat::Ico => "ico",
        image::ImageFormat::Tiff => "tiff",
        image::ImageFormat::Avif => "avif",
        _ => return Err(crate::tr!("不支持的图片格式", "不支援的圖片格式", "Unsupported image format").to_string()),
    };
    let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
    let meta = whiteboard::save_asset(&b64, ext)?;
    let aid = meta.asset_id.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _ = whiteboard::ensure_asset_ocr(&aid);
    });
    Ok(meta)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_migrate_flowcharts(
    overwrite_existing: Option<bool>,
) -> Result<FlowchartMigrationReport, String> {
    let overwrite = overwrite_existing.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        flowchart_migration::migrate_all_flowcharts(overwrite)
    })
    .await
    .map_err(|e| crate::tr_fmt!("迁移旧流程图任务异常: {}", "遷移舊流程圖任務異常: {}", "Flowchart migration task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub fn whiteboard_apply_collab_upsert(
    id: String,
    title: String,
    kind: Option<String>,
    pinned: Option<bool>,
    node_count: Option<i64>,
    thumbnail: Option<String>,
    viewport_json: Option<String>,
    doc_json: Option<String>,
    created_at: Option<i64>,
    updated_at: Option<i64>,
) -> Result<bool, String> {
    let clean_id = id.trim().to_string();
    if clean_id.is_empty() {
        return Err(crate::tr!("无效白板 ID", "無效的白板 ID", "Invalid whiteboard ID").to_string());
    }
    let existing = whiteboard::get_board(&clean_id).ok();
    let now = chrono::Utc::now().timestamp_millis();
    let upd = updated_at.unwrap_or(now).max(1);
    let has_new_doc = doc_json.as_ref().map(|d| !d.trim().is_empty()).unwrap_or(false);
    let incoming_thumb = thumbnail
        .map(|t| t.trim().to_string())
        .filter(|t| t.starts_with("data:image/"));
    let next_thumb = if let Some(t) = incoming_thumb {
        t
    } else if has_new_doc {
        String::new()
    } else {
        existing.as_ref().map(|b| b.thumbnail.clone()).unwrap_or_default()
    };
    let rec = WhiteboardRecord {
        id: clean_id.clone(),
        title: if title.trim().is_empty() {
            existing.as_ref().map(|b| b.title.clone()).unwrap_or_else(|| crate::tr!("未命名", "未命名", "Untitled").to_string())
        } else {
            title.trim().to_string()
        },
        kind: kind
            .filter(|k| !k.trim().is_empty())
            .or_else(|| existing.as_ref().map(|b| b.kind.clone()))
            .unwrap_or_else(|| {
                if clean_id == whiteboard::QUICK_STICKY_BOARD_ID {
                    "quick_sticky".to_string()
                } else {
                    "board".to_string()
                }
            }),
        pinned: pinned.unwrap_or_else(|| existing.as_ref().map(|b| b.pinned).unwrap_or(false)),
        node_count: node_count.unwrap_or_else(|| existing.as_ref().map(|b| b.node_count).unwrap_or(0)),
        thumbnail: next_thumb,
        viewport_json: viewport_json
            .filter(|v| !v.trim().is_empty())
            .or_else(|| existing.as_ref().map(|b| b.viewport_json.clone()))
            .unwrap_or_else(|| r#"{"x":420,"y":280,"zoom":1}"#.to_string()),
        doc_json: doc_json
            .filter(|d| !d.trim().is_empty())
            .or_else(|| existing.as_ref().map(|b| b.doc_json.clone()))
            .unwrap_or_else(|| r#"{"version":1,"nodes":[],"edges":[],"strokes":[],"settings":{"showGrid":true}}"#.to_string()),
        created_at: created_at
            .or_else(|| existing.as_ref().map(|b| b.created_at))
            .unwrap_or(upd)
            .max(1),
        updated_at: upd,
    };
    let outcome = whiteboard::upsert_synced_board(rec, false)?;
    Ok(!matches!(
        outcome,
        whiteboard::WhiteboardSyncOutcome::Unchanged | whiteboard::WhiteboardSyncOutcome::SkippedLocalNewer
    ))
}

#[tauri::command(rename_all = "snake_case")]
pub fn whiteboard_apply_collab_delete(id: String, updated_at: Option<i64>) -> Result<bool, String> {
    let clean_id = id.trim();
    if clean_id.is_empty() || clean_id == whiteboard::QUICK_STICKY_BOARD_ID {
        return Ok(false);
    }
    let outcome = whiteboard::delete_synced_board(clean_id, updated_at.unwrap_or(0), false)?;
    Ok(matches!(outcome, whiteboard::WhiteboardSyncOutcome::Applied))
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_sync_asset_now(
    asset_id: String,
) -> Result<crate::services::cloud_sync::engine::SyncedWhiteboardAssetMeta, String> {
    crate::services::cloud_sync::engine::sync_whiteboard_asset_upload_now(&asset_id).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn whiteboard_download_asset_now(
    asset_id: String,
    sha256: String,
) -> Result<bool, String> {
    crate::services::cloud_sync::engine::sync_whiteboard_asset_download_now(&asset_id, &sha256).await
}

#[cfg(test)]
mod ipc_bridge_tests {
    use super::*;
    use crate::config::global_variable;
    use serde_json::{json, Value};
    use std::io::{Read, Write};
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;
    use std::time::Instant;
    use tauri::api::ipc::CallbackFn;
    use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, INVOKE_KEY};
    use tauri::{InvokePayload, Manager};

    /// Serves all real Rust whiteboard commands over HTTP (127.0.0.1:47813) against a temporary SQLite DB & assets dir,
    /// mirroring vault's `ipc_bridge_for_webkit` so real-device WKWebView GUI benchmarks exercise real Rust IPC & SQLite.
    #[test]
    #[ignore = "serves the real whiteboard commands over HTTP so the real frontend can run against them in WKWebView"]
    fn whiteboard_ipc_bridge_for_webkit() {
        let dir = std::env::temp_dir().join(format!(
            "racoon-whiteboard-bridge-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let db_path = dir.join("database.sqlite3");
        *global_variable::PATH_APP_DIR.lock().unwrap() = dir.to_string_lossy().into_owned();
        *global_variable::PATH_DB_SAVE_PATH.lock().unwrap() =
            db_path.to_string_lossy().into_owned();

        let app = mock_builder()
            .invoke_handler(tauri::generate_handler![
                whiteboard_list,
                whiteboard_get,
                whiteboard_create,
                whiteboard_save,
                whiteboard_rename,
                whiteboard_set_pinned,
                whiteboard_duplicate,
                whiteboard_delete,
                whiteboard_save_asset,
                whiteboard_read_asset,
                whiteboard_gc_assets,
            ])
            .build(mock_context(noop_assets()))
            .unwrap();
        let window = app.get_window("main").unwrap();
        let listener = std::net::TcpListener::bind("127.0.0.1:47813").unwrap();
        let serial = Arc::new(AtomicUsize::new(10));
        let started = Instant::now();
        println!("WB_BRIDGE listening on 127.0.0.1:47813 (temp dir: {})", dir.display());

        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { continue };
            let mut request = Vec::new();
            let mut chunk = [0u8; 64 * 1024];
            let body = loop {
                let read = stream.read(&mut chunk).unwrap_or(0);
                request.extend_from_slice(&chunk[..read]);
                if let Some(header_end) = request.windows(4).position(|w| w == b"\r\n\r\n") {
                    let head = String::from_utf8_lossy(&request[..header_end]).to_lowercase();
                    let length = head
                        .lines()
                        .find_map(|l| l.strip_prefix("content-length:"))
                        .and_then(|v| v.trim().parse::<usize>().ok())
                        .unwrap_or(0);
                    if request.len() >= header_end + 4 + length {
                        break request[header_end + 4..header_end + 4 + length].to_vec();
                    }
                }
                if read == 0 {
                    break Vec::new();
                }
            };
            let request: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
            let cmd = request["cmd"].as_str().unwrap_or_default().to_string();
            let respond = |mut s: std::net::TcpStream, resp_body: String| {
                let _ = write!(
                    s,
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    resp_body.len()
                );
                let _ = s.write_all(resp_body.as_bytes());
            };
            if cmd == "__shutdown" {
                respond(stream, json!({"ok": null}).to_string());
                break;
            }
            let window = window.clone();
            let id = serial.fetch_add(2, Ordering::SeqCst);
            std::thread::spawn(move || {
                let called = started.elapsed().as_millis();
                let result: Result<Value, Value> = get_ipc_response(
                    &window,
                    InvokePayload {
                        cmd: cmd.clone(),
                        tauri_module: None,
                        callback: CallbackFn(id),
                        error: CallbackFn(id + 1),
                        inner: request["args"].clone(),
                        invoke_key: Some(INVOKE_KEY.into()),
                    },
                );
                let dur = started.elapsed().as_millis() - called;
                let outcome = if result.is_ok() { "ok" } else { "err" };
                println!("WB_BRIDGE t+{called} ms {cmd} -> {outcome} after {dur} ms");
                respond(
                    stream,
                    match result {
                        Ok(v) => json!({"ok": v, "rustMs": dur}),
                        Err(e) => json!({"err": e, "rustMs": dur}),
                    }
                    .to_string(),
                );
            });
        }

        let _ = std::fs::remove_dir_all(&dir);
    }
}
