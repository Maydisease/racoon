use base64::Engine as _;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;
use tauri::{AppHandle, Manager};

use crate::services::quick_sticky::restore_and_focus_main_window;

const MAX_MARKDOWN_BYTES: u64 = 50 * 1024 * 1024;
const MAX_IMAGE_BYTES: u64 = 25 * 1024 * 1024;
const MD_EXTENSIONS: &[&str] = &["md", "markdown", "mdown", "mkd", "mkdn"];

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct MdReaderOpenDocSync {
    pub path: String,
    pub size_bytes: u64,
    pub modified_ms: u64,
}

#[derive(Default)]
pub struct MdReaderState {
    pub pending_files: Mutex<Vec<String>>,
    pub frontend_ready: AtomicBool,
    pub is_overlay_open: AtomicBool,
    pub active_doc_path: Mutex<Option<String>>,
    pub open_docs: Mutex<Vec<MdReaderOpenDocSync>>,
}

#[derive(Debug, PartialEq, Eq)]
enum ReopenDecision {
    AlreadyActiveUnchanged,
    ActivateExistingUnchanged(String),
    NeedReadFromDisk,
}

fn system_time_to_ms(t: Result<std::time::SystemTime, std::io::Error>) -> u64 {
    t.ok()
        .and_then(|st| st.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn stat_file_signature(path_str: &str) -> Option<MdReaderOpenDocSync> {
    let path = PathBuf::from(path_str);
    let meta = fs::metadata(&path).ok()?;
    if !meta.is_file() {
        return None;
    }
    let canonical = path.canonicalize().unwrap_or(path);
    Some(MdReaderOpenDocSync {
        path: canonical.to_string_lossy().to_string(),
        size_bytes: meta.len(),
        modified_ms: system_time_to_ms(meta.modified()),
    })
}

pub fn sync_open_state(
    app: &AppHandle,
    is_open: bool,
    active_path: Option<String>,
    docs: Vec<MdReaderOpenDocSync>,
) {
    let state = app.state::<MdReaderState>();
    state.is_overlay_open.store(is_open, Ordering::SeqCst);
    if let Ok(mut guard) = state.active_doc_path.lock() {
        *guard = if is_open { active_path } else { None };
    }
    if let Ok(mut guard) = state.open_docs.lock() {
        *guard = if is_open { docs } else { Vec::new() };
    };
}

fn decide_reopen_fast_path(state: &MdReaderState, paths: &[String]) -> ReopenDecision {
    if !state.is_overlay_open.load(Ordering::SeqCst) || paths.is_empty() {
        return ReopenDecision::NeedReadFromDisk;
    }
    let open_docs = match state.open_docs.lock() {
        Ok(g) => g.clone(),
        Err(poisoned) => poisoned.into_inner().clone(),
    };
    if open_docs.is_empty() {
        return ReopenDecision::NeedReadFromDisk;
    }

    let mut last_canonical: Option<String> = None;
    for p in paths {
        let Some(sig) = stat_file_signature(p) else {
            return ReopenDecision::NeedReadFromDisk;
        };
        let matched = open_docs.iter().any(|doc| {
            doc.path == sig.path
                && doc.size_bytes == sig.size_bytes
                && doc.modified_ms == sig.modified_ms
        });
        if !matched {
            return ReopenDecision::NeedReadFromDisk;
        }
        last_canonical = Some(sig.path);
    }

    let Some(target_path) = last_canonical else {
        return ReopenDecision::NeedReadFromDisk;
    };

    let active_path = match state.active_doc_path.lock() {
        Ok(g) => g.clone(),
        Err(poisoned) => poisoned.into_inner().clone(),
    };
    if active_path.as_deref() == Some(target_path.as_str()) {
        ReopenDecision::AlreadyActiveUnchanged
    } else {
        ReopenDecision::ActivateExistingUnchanged(target_path)
    }
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct MdReaderFilePayload {
    pub path: String,
    pub dir_path: String,
    pub file_name: String,
    pub title: String,
    pub content: String,
    pub size_bytes: u64,
    pub modified_ms: u64,
    pub created_ms: u64,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct MdReaderAssetPayload {
    pub data_url: String,
    pub mime: String,
    pub file_name: String,
    pub resolved_path: String,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct MdDefaultAppStatus {
    pub is_bundled_app: bool,
    pub bundle_id: String,
    pub current_handler: Option<String>,
    pub is_default: bool,
    pub message: Option<String>,
}

pub fn is_markdown_path(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|ext| MD_EXTENSIONS.iter().any(|allowed| ext.eq_ignore_ascii_case(allowed)))
        .unwrap_or(false)
}

pub fn collect_startup_cli_markdown_paths() -> Vec<String> {
    let mut out = Vec::new();
    for arg in std::env::args().skip(1) {
        if arg.starts_with('-') {
            continue;
        }
        let p = PathBuf::from(&arg);
        if p.is_file() && is_markdown_path(&p) {
            let normalized = p
                .canonicalize()
                .unwrap_or(p)
                .to_string_lossy()
                .to_string();
            if !out.contains(&normalized) {
                out.push(normalized);
            }
        }
    }
    out
}

fn eval_show_reader_mask(window: &tauri::Window, file_name: Option<&str>) {
    let arg = match file_name {
        Some(name) if !name.is_empty() => serde_json::to_string(name).unwrap_or_else(|_| "''".to_string()),
        _ => "''".to_string(),
    };
    let js = format!(
        "window.__racoonShowReaderMask&&window.__racoonShowReaderMask({});",
        arg
    );
    let _ = window.eval(&js);
}

pub fn first_pending_file_name(app: &AppHandle) -> Option<String> {
    let state = app.state::<MdReaderState>();
    let guard = state.pending_files.lock().ok()?;
    let first = guard.first()?;
    Path::new(first)
        .file_name()
        .and_then(|n| n.to_str())
        .map(|s| s.to_string())
}

pub fn has_pending_files(app: &AppHandle) -> bool {
    let state = app.state::<MdReaderState>();
    state
        .pending_files
        .lock()
        .map(|g| !g.is_empty())
        .unwrap_or(false)
}

pub fn show_mask_if_pending(window: &tauri::Window) {
    let handle = window.app_handle();
    if has_pending_files(&handle) {
        let name = first_pending_file_name(&handle);
        eval_show_reader_mask(window, name.as_deref());
    }
}

pub fn enqueue_or_emit_paths(app: &AppHandle, raw_paths: Vec<String>) {
    let paths: Vec<String> = raw_paths
        .into_iter()
        .filter(|p| {
            let path = Path::new(p);
            path.is_file() && is_markdown_path(path)
        })
        .collect();

    if paths.is_empty() {
        return;
    }

    let first_name = paths
        .first()
        .and_then(|p| Path::new(p).file_name())
        .and_then(|n| n.to_str())
        .map(|s| s.to_string());

    if let Some(main_win) = app.get_window("MAIN") {
        let state = app.state::<MdReaderState>();
        let is_ready = state.frontend_ready.load(Ordering::SeqCst);

        if is_ready {
            // 0. 极速快路径：目标文件已打开且磁盘内容未变更，无需弹 Loading、无需重读大文件或走大体积 IPC
            match decide_reopen_fast_path(&state, &paths) {
                ReopenDecision::AlreadyActiveUnchanged => {
                    restore_and_focus_main_window(&main_win);
                    return;
                }
                ReopenDecision::ActivateExistingUnchanged(target_path) => {
                    let _ = main_win.emit(
                        "READER_ACTIVATE_PATH",
                        serde_json::json!({ "path": target_path }),
                    );
                    restore_and_focus_main_window(&main_win);
                    return;
                }
                ReopenDecision::NeedReadFromDisk => {}
            }

            // 1. 先立即在 WebView 铺上玻璃磨砂 Loading 层（避免窗口浮现时闪出旧页面）
            eval_show_reader_mask(&main_win, first_name.as_deref());

            // 2. 在后台异步预读文件内容并直推前端，留出 ~38ms 给 WebView 提交磨砂帧后再把窗口拉到最前
            let win_clone = main_win.clone();
            tauri::async_runtime::spawn(async move {
                let mut payloads = Vec::with_capacity(paths.len());
                let mut errors = Vec::new();
                for p in &paths {
                    match read_markdown_file(p) {
                        Ok(item) => payloads.push(item),
                        Err(err) => errors.push(err),
                    }
                }
                let _ = win_clone.emit(
                    "READER_OPEN_PAYLOADS",
                    serde_json::json!({
                        "payloads": payloads,
                        "errors": errors,
                    }),
                );
                tokio::time::sleep(std::time::Duration::from_millis(38)).await;
                restore_and_focus_main_window(&win_clone);
            });
            return;
        }

        // 冷启动阶段：先排队并尽可能早地铺上磨砂层
        eval_show_reader_mask(&main_win, first_name.as_deref());
        restore_and_focus_main_window(&main_win);
    }

    let state = app.state::<MdReaderState>();
    if let Ok(mut guard) = state.pending_files.lock() {
        for p in paths {
            if !guard.contains(&p) {
                guard.push(p);
            }
        }
    };
}

pub fn take_pending_files(app: &AppHandle) -> Vec<String> {
    let state = app.state::<MdReaderState>();
    state.frontend_ready.store(true, Ordering::SeqCst);
    let mut guard = match state.pending_files.lock() {
        Ok(g) => g,
        Err(poisoned) => poisoned.into_inner(),
    };
    std::mem::take(&mut *guard)
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct MdReaderBatchResult {
    pub payloads: Vec<MdReaderFilePayload>,
    pub errors: Vec<String>,
}

pub fn take_pending_payloads(app: &AppHandle) -> MdReaderBatchResult {
    let paths = take_pending_files(app);
    let mut payloads = Vec::with_capacity(paths.len());
    let mut errors = Vec::new();
    for p in paths {
        match read_markdown_file(&p) {
            Ok(item) => payloads.push(item),
            Err(err) => errors.push(err),
        }
    }
    MdReaderBatchResult { payloads, errors }
}

pub fn read_markdown_file(path_str: &str) -> Result<MdReaderFilePayload, String> {
    let path = PathBuf::from(path_str);
    if !is_markdown_path(&path) {
        return Err(crate::tr_fmt!(
            "仅支持读取 Markdown 文档（.md/.markdown/.mdx）：{}",
            "僅支援讀取 Markdown 文件（.md/.markdown/.mdx）：{}",
            "Only Markdown documents (.md/.markdown/.mdx) are supported: {}",
            path_str
        ));
    }
    if !path.exists() {
        return Err(crate::tr_fmt!(
            "文件不存在：{}",
            "檔案不存在：{}",
            "File not found: {}",
            path_str
        ));
    }
    if !path.is_file() {
        return Err(crate::tr_fmt!(
            "目标不是文件：{}",
            "目標不是檔案：{}",
            "Target is not a file: {}",
            path_str
        ));
    }
    let meta = fs::metadata(&path).map_err(|e| {
        crate::tr_fmt!(
            "读取文件信息失败：{}",
            "讀取檔案資訊失敗：{}",
            "Failed to read file metadata: {}",
            e
        )
    })?;
    if meta.len() > MAX_MARKDOWN_BYTES {
        return Err(crate::tr_fmt!(
            "文件体积超过 50 MB（当前 {:.1} MB），暂不支持在阅读器中打开",
            "檔案大小超過 50 MB（目前 {:.1} MB），暫不支援在閱讀器中開啟",
            "File size exceeds 50 MB ({:.1} MB) and cannot be opened in the reader",
            meta.len() as f64 / (1024.0 * 1024.0)
        ));
    }

    let bytes = fs::read(&path).map_err(|e| {
        crate::tr_fmt!(
            "读取 Markdown 文件失败：{}",
            "讀取 Markdown 檔案失敗：{}",
            "Failed to read Markdown file: {}",
            e
        )
    })?;
    let mut content = String::from_utf8(bytes)
        .unwrap_or_else(|e| String::from_utf8_lossy(e.as_bytes()).into_owned());
    if let Some(stripped) = content.strip_prefix('\u{feff}') {
        content = stripped.to_string();
    }

    let canonical = path.canonicalize().unwrap_or(path);
    let file_name = canonical
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Untitled.md")
        .to_string();
    let title = canonical
        .file_stem()
        .and_then(|s| s.to_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| file_name.clone());
    let dir_path = canonical
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();

    let modified_ms = system_time_to_ms(meta.modified());
    let created_ms = system_time_to_ms(meta.created());

    Ok(MdReaderFilePayload {
        path: canonical.to_string_lossy().to_string(),
        dir_path,
        file_name,
        title,
        content,
        size_bytes: meta.len(),
        modified_ms,
        created_ms,
    })
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let h1 = (bytes[i + 1] as char).to_digit(16);
            let h2 = (bytes[i + 2] as char).to_digit(16);
            if let (Some(a), Some(b)) = (h1, h2) {
                out.push(((a << 4) | b) as u8);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8(out).unwrap_or_else(|_| input.to_string())
}

fn guess_image_mime(path: &Path) -> Option<&'static str> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    match ext.as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "svg" => Some("image/svg+xml"),
        "bmp" => Some("image/bmp"),
        "ico" => Some("image/x-icon"),
        "avif" => Some("image/avif"),
        _ => None,
    }
}

pub fn read_local_image_asset(base_dir: &str, raw_src: &str) -> Result<MdReaderAssetPayload, String> {
    let trimmed = raw_src.trim();
    if trimmed.is_empty() {
        return Err(crate::tr!("图片路径为空", "圖片路徑為空", "Image path is empty").to_string());
    }
    // Strip query string / fragment
    let without_frag = trimmed.split('#').next().unwrap_or(trimmed);
    let without_query = without_frag.split('?').next().unwrap_or(without_frag);
    let decoded = percent_decode(without_query);

    let trimmed_base = base_dir.trim();
    if trimmed_base.is_empty() {
        return Err(crate::tr!(
            "缺少文档目录，无法解析相对图片路径",
            "缺少文件目錄，無法解析相對圖片路徑",
            "Missing document directory; cannot resolve relative image path"
        )
        .to_string());
    }
    if decoded.starts_with("file://") || Path::new(&decoded).is_absolute() {
        return Err(crate::tr!(
            "出于安全考虑，仅支持读取文档所在目录内的相对路径图片",
            "基於安全考量，僅支援讀取文件所在目錄內的相對路徑圖片",
            "For security, only relative image paths inside the document directory are allowed"
        )
        .to_string());
    }
    let canonical_base = Path::new(trimmed_base)
        .canonicalize()
        .map_err(|_| crate::tr!("文档目录无效", "文件目錄無效", "Invalid document directory").to_string())?;
    let candidate = canonical_base.join(&decoded);
    let canonical = candidate.canonicalize().map_err(|_| {
        crate::tr_fmt!(
            "找不到本地图片：{}",
            "找不到本機圖片：{}",
            "Local image not found: {}",
            decoded
        )
    })?;
    if !canonical.starts_with(&canonical_base) {
        return Err(crate::tr!(
            "拒绝读取文档目录之外的本地文件",
            "拒絕讀取文件目錄之外的本機檔案",
            "Access denied for files outside the document directory"
        )
        .to_string());
    }
    if !canonical.is_file() {
        return Err(crate::tr_fmt!(
            "找不到本地图片：{}",
            "找不到本機圖片：{}",
            "Local image not found: {}",
            decoded
        ));
    }

    let mime = guess_image_mime(&canonical).ok_or_else(|| {
        crate::tr_fmt!(
            "不支持的图片格式：{}",
            "不支援的圖片格式：{}",
            "Unsupported image format: {}",
            canonical.display()
        )
    })?;

    let meta = fs::metadata(&canonical).map_err(|e| {
        crate::tr_fmt!(
            "读取图片信息失败：{}",
            "讀取圖片資訊失敗：{}",
            "Failed to read image metadata: {}",
            e
        )
    })?;
    if meta.len() > MAX_IMAGE_BYTES {
        return Err(crate::tr!(
            "图片体积超过 25 MB",
            "圖片大小超過 25 MB",
            "Image size exceeds 25 MB"
        )
        .to_string());
    }

    let bytes = fs::read(&canonical).map_err(|e| {
        crate::tr_fmt!(
            "读取本地图片失败：{}",
            "讀取本機圖片失敗：{}",
            "Failed to read local image: {}",
            e
        )
    })?;
    let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
    let data_url = format!("data:{};base64,{}", mime, b64);
    let file_name = canonical
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("image.png")
        .to_string();

    Ok(MdReaderAssetPayload {
        data_url,
        mime: mime.to_string(),
        file_name,
        resolved_path: canonical.to_string_lossy().to_string(),
    })
}

pub fn reveal_in_finder(path_str: &str) -> Result<(), String> {
    let canonical = Path::new(path_str.trim())
        .canonicalize()
        .map_err(|_| crate::tr!("文件不存在", "檔案不存在", "File not found").to_string())?;
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("/usr/bin/open")
            .arg("-R")
            .arg(&canonical)
            .spawn()
            .map_err(|e| {
                crate::tr_fmt!(
                    "无法在 Finder 中打开：{}",
                    "無法在 Finder 中開啟：{}",
                    "Failed to reveal in Finder: {}",
                    e
                )
            })?;
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    {
        Err(crate::tr!("当前平台暂不支持", "目前平台暫不支援", "Not supported on this platform").to_string())
    }
}

/// Attaches `application:openURLs:` to tao's `NSApplicationDelegate` (`TaoAppDelegate`)
/// BEFORE `[NSApp run]` / `finishLaunching`, so double-clicking a `.md` file in Finder
/// works on BOTH cold launch and warm launch (already running).
#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
pub fn install_macos_open_urls_handler(app: AppHandle) {
    use cocoa::base::{id, nil, BOOL, NO};
    use objc::runtime::{Class, Object, Sel};
    use objc::{class, msg_send, sel, sel_impl};
    use std::ffi::CStr;
    use std::os::raw::c_char;
    use std::sync::OnceLock;

    static READER_APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();
    if READER_APP_HANDLE.set(app.clone()).is_err() {
        return;
    }

    extern "C" {
        fn object_getClass(obj: id) -> *mut Class;
        fn class_addMethod(
            cls: *mut Class,
            name: Sel,
            imp: *const std::ffi::c_void,
            types: *const c_char,
        ) -> BOOL;
        fn class_replaceMethod(
            cls: *mut Class,
            name: Sel,
            imp: *const std::ffi::c_void,
            types: *const c_char,
        ) -> *const std::ffi::c_void;
    }

    extern "C" fn application_open_urls(
        _this: &Object,
        _cmd: Sel,
        _sender: id,
        urls: id,
    ) {
        if urls == nil {
            return;
        }
        let mut paths = Vec::new();
        unsafe {
            let count: usize = msg_send![urls, count];
            for i in 0..count {
                let url: id = msg_send![urls, objectAtIndex: i];
                if url == nil {
                    continue;
                }
                let is_file: BOOL = msg_send![url, isFileURL];
                if is_file == NO {
                    continue;
                }
                let ns_path: id = msg_send![url, path];
                if ns_path == nil {
                    continue;
                }
                let utf8_ptr: *const c_char = msg_send![ns_path, UTF8String];
                if utf8_ptr.is_null() {
                    continue;
                }
                if let Ok(path_str) = CStr::from_ptr(utf8_ptr).to_str() {
                    paths.push(path_str.to_string());
                }
            }
        }
        if !paths.is_empty() {
            if let Some(handle) = READER_APP_HANDLE.get() {
                enqueue_or_emit_paths(handle, paths);
            }
        }
    }

    unsafe {
        let ns_app: id = msg_send![class!(NSApplication), sharedApplication];
        if ns_app == nil {
            return;
        }
        let delegate: id = msg_send![ns_app, delegate];
        if delegate == nil {
            return;
        }
        let cls = object_getClass(delegate);
        if cls.is_null() {
            return;
        }
        // ObjC type encoding: void (v) self (@) _cmd (:) NSApplication* (@) NSArray<NSURL*>* (@)
        let types = b"v@:@@\0".as_ptr() as *const c_char;
        let s = sel!(application:openURLs:);
        let imp = application_open_urls as extern "C" fn(&Object, Sel, id, id) as *const std::ffi::c_void;
        let added = class_addMethod(cls, s, imp, types);
        if added == NO {
            let _ = class_replaceMethod(cls, s, imp, types);
        }
        // Refresh NSApplication's delegate selector cache so AppKit routes openURLs immediately
        let _: id = msg_send![delegate, retain];
        let _: () = msg_send![ns_app, setDelegate: nil];
        let _: () = msg_send![ns_app, setDelegate: delegate];
        let _: () = msg_send![delegate, release];
    }
}

#[cfg(not(target_os = "macos"))]
pub fn install_macos_open_urls_handler(_app: AppHandle) {}

#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
mod macos_default_app {
    use super::MdDefaultAppStatus;
    use cocoa::base::{id, nil};
    use objc::{class, msg_send, sel, sel_impl};
    use std::ffi::{c_void, CStr};
    use std::os::raw::c_char;

    const CF_STRING_ENCODING_UTF8: u32 = 0x0800_0100;
    const LS_ROLES_ALL: u32 = 0xFFFF_FFFF;
    const TARGET_UTIS: &[&str] = &["net.daringfireball.markdown", "public.markdown"];

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFStringCreateWithBytes(
            alloc: *const c_void,
            bytes: *const u8,
            num_bytes: isize,
            encoding: u32,
            is_external_representation: u8,
        ) -> *const c_void;
        fn CFStringGetCString(
            the_string: *const c_void,
            buffer: *mut c_char,
            buffer_size: isize,
            encoding: u32,
        ) -> u8;
        fn CFRelease(cf: *const c_void);
    }

    #[link(name = "CoreServices", kind = "framework")]
    extern "C" {
        fn LSCopyDefaultRoleHandlerForContentType(
            in_content_type: *const c_void,
            in_role: u32,
        ) -> *const c_void;
        fn LSSetDefaultRoleHandlerForContentType(
            in_content_type: *const c_void,
            in_role: u32,
            in_handler_bundle_id: *const c_void,
        ) -> i32;
    }

    unsafe fn cf_string(s: &str) -> *const c_void {
        CFStringCreateWithBytes(
            std::ptr::null(),
            s.as_ptr(),
            s.len() as isize,
            CF_STRING_ENCODING_UTF8,
            0,
        )
    }

    unsafe fn cf_string_to_rust(cf: *const c_void) -> Option<String> {
        if cf.is_null() {
            return None;
        }
        let mut buf = vec![0i8; 512];
        let ok = CFStringGetCString(cf, buf.as_mut_ptr(), buf.len() as isize, CF_STRING_ENCODING_UTF8);
        if ok == 0 {
            return None;
        }
        CStr::from_ptr(buf.as_ptr()).to_str().ok().map(|s| s.to_string())
    }

    fn current_bundle_id() -> Option<String> {
        unsafe {
            let bundle: id = msg_send![class!(NSBundle), mainBundle];
            if bundle == nil {
                return None;
            }
            let bid: id = msg_send![bundle, bundleIdentifier];
            if bid == nil {
                return None;
            }
            let ptr: *const c_char = msg_send![bid, UTF8String];
            if ptr.is_null() {
                return None;
            }
            CStr::from_ptr(ptr)
                .to_str()
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
        }
    }

    fn query_handler_for_uti(uti: &str) -> Option<String> {
        unsafe {
            let cf_uti = cf_string(uti);
            if cf_uti.is_null() {
                return None;
            }
            let handler = LSCopyDefaultRoleHandlerForContentType(cf_uti, LS_ROLES_ALL);
            CFRelease(cf_uti);
            if handler.is_null() {
                return None;
            }
            let out = cf_string_to_rust(handler);
            CFRelease(handler);
            out
        }
    }

    pub fn get_status(fallback_bundle_id: &str) -> MdDefaultAppStatus {
        let detected_bundle_id = current_bundle_id();
        let is_bundled_app = detected_bundle_id.is_some();
        let bundle_id = detected_bundle_id.unwrap_or_else(|| fallback_bundle_id.to_string());
        let current_handler = query_handler_for_uti("net.daringfireball.markdown")
            .or_else(|| query_handler_for_uti("public.markdown"));
        let is_default = current_handler
            .as_deref()
            .map(|h| h.eq_ignore_ascii_case(&bundle_id))
            .unwrap_or(false);

        MdDefaultAppStatus {
            is_bundled_app,
            bundle_id,
            current_handler,
            is_default,
            message: None,
        }
    }

    pub fn set_default(fallback_bundle_id: &str) -> Result<MdDefaultAppStatus, String> {
        let status = get_status(fallback_bundle_id);
        let target_bundle_id = status.bundle_id.clone();

        unsafe {
            let cf_bid = cf_string(&target_bundle_id);
            if cf_bid.is_null() {
                return Err(crate::tr!(
                    "创建 Bundle ID 字符串失败",
                    "建立 Bundle ID 字串失敗",
                    "Failed to create Bundle ID string"
                )
                .to_string());
            }
            let mut last_err = 0i32;
            let mut any_ok = false;
            for uti in TARGET_UTIS {
                let cf_uti = cf_string(uti);
                if cf_uti.is_null() {
                    continue;
                }
                let rc = LSSetDefaultRoleHandlerForContentType(cf_uti, LS_ROLES_ALL, cf_bid);
                CFRelease(cf_uti);
                if rc == 0 {
                    any_ok = true;
                } else {
                    last_err = rc;
                }
            }
            CFRelease(cf_bid);

            if !any_ok {
                return Err(crate::tr_fmt!(
                    "设置系统默认 Markdown 打开方式失败（OSStatus={}）。请先通过打包安装 racoon.app 后再试。",
                    "設定系統預設 Markdown 開啟方式失敗（OSStatus={}）。請先透過封裝安裝 racoon.app 後再試。",
                    "Failed to set default Markdown handler (OSStatus={}). Please install the packaged racoon.app and try again.",
                    last_err
                ));
            }
        }

        let mut next = get_status(fallback_bundle_id);
        if !status.is_bundled_app {
            next.message = Some(
                crate::tr!(
                    "已向 macOS Launch Services 写入默认关联；完整双击体验需运行打包后的 racoon.app。",
                    "已向 macOS Launch Services 寫入預設關聯；完整雙擊體驗需執行封裝後的 racoon.app。",
                    "Default association written to macOS Launch Services; full double-click support requires the packaged racoon.app."
                )
                .to_string(),
            );
        }
        Ok(next)
    }
}

pub fn get_default_app_status(app: &AppHandle) -> MdDefaultAppStatus {
    let fallback_id = app.config().tauri.bundle.identifier.clone();
    #[cfg(target_os = "macos")]
    {
        macos_default_app::get_status(&fallback_id)
    }
    #[cfg(not(target_os = "macos"))]
    {
        MdDefaultAppStatus {
            is_bundled_app: false,
            bundle_id: fallback_id,
            current_handler: None,
            is_default: false,
            message: Some(crate::tr!("仅支持 macOS", "僅支援 macOS", "macOS only").to_string()),
        }
    }
}

pub fn set_default_app(app: &AppHandle) -> Result<MdDefaultAppStatus, String> {
    let fallback_id = app.config().tauri.bundle.identifier.clone();
    #[cfg(target_os = "macos")]
    {
        macos_default_app::set_default(&fallback_id)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = fallback_id;
        Err(crate::tr!("仅支持 macOS", "僅支援 macOS", "macOS only").to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_markdown_extensions() {
        assert!(is_markdown_path(Path::new("/tmp/readme.md")));
        assert!(is_markdown_path(Path::new("/tmp/NOTES.MD")));
        assert!(is_markdown_path(Path::new("/tmp/doc.markdown")));
        assert!(is_markdown_path(Path::new("/tmp/a.mdown")));
        assert!(is_markdown_path(Path::new("/tmp/a.mkd")));
        assert!(!is_markdown_path(Path::new("/tmp/a.txt")));
        assert!(!is_markdown_path(Path::new("/tmp/a.png")));
    }

    #[test]
    fn decodes_percent_encoded_paths() {
        assert_eq!(percent_decode("images/hello%20world.png"), "images/hello world.png");
        assert_eq!(percent_decode("%E4%B8%AD%E6%96%87.png"), "中文.png");
    }

    #[test]
    fn reads_markdown_file_and_relative_image() {
        let dir = std::env::temp_dir().join(format!("racoon-md-reader-test-{}", uuid::Uuid::new_v4()));
        let img_dir = dir.join("assets");
        fs::create_dir_all(&img_dir).unwrap();
        let md_path = dir.join("测试文档.md");
        fs::write(&md_path, "\u{feff}# Hello\n\n![pic](./assets/demo%201.png)").unwrap();
        let img_path = img_dir.join("demo 1.png");
        fs::write(&img_path, [137u8, 80, 78, 71]).unwrap();

        let payload = read_markdown_file(md_path.to_str().unwrap()).unwrap();
        assert_eq!(payload.title, "测试文档");
        assert_eq!(payload.file_name, "测试文档.md");
        assert_eq!(payload.content, "# Hello\n\n![pic](./assets/demo%201.png)");

        let asset = read_local_image_asset(&payload.dir_path, "./assets/demo%201.png").unwrap();
        assert_eq!(asset.mime, "image/png");
        assert!(asset.data_url.starts_with("data:image/png;base64,"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn fast_path_skips_reload_for_unchanged_open_docs_and_detects_modifications() {
        let dir = std::env::temp_dir().join(format!("racoon-md-fastpath-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let path_a = dir.join("a.md");
        let path_b = dir.join("b.md");
        fs::write(&path_a, "# Doc A\nhello").unwrap();
        fs::write(&path_b, "# Doc B\nworld").unwrap();

        let sig_a = stat_file_signature(path_a.to_str().unwrap()).unwrap();
        let sig_b = stat_file_signature(path_b.to_str().unwrap()).unwrap();

        let state = MdReaderState::default();
        // Overlay closed -> must read from disk
        assert_eq!(
            decide_reopen_fast_path(&state, &[sig_a.path.clone()]),
            ReopenDecision::NeedReadFromDisk
        );

        state.is_overlay_open.store(true, Ordering::SeqCst);
        *state.open_docs.lock().unwrap() = vec![sig_a.clone(), sig_b.clone()];
        *state.active_doc_path.lock().unwrap() = Some(sig_a.path.clone());

        // Same active file, unmodified -> instant focus without mask or disk read
        assert_eq!(
            decide_reopen_fast_path(&state, &[path_a.to_string_lossy().to_string()]),
            ReopenDecision::AlreadyActiveUnchanged
        );

        // Background open tab, unmodified -> lightweight tab activation
        assert_eq!(
            decide_reopen_fast_path(&state, &[path_b.to_string_lossy().to_string()]),
            ReopenDecision::ActivateExistingUnchanged(sig_b.path.clone())
        );

        // File modified on disk -> must reload from disk
        fs::write(&path_a, "# Doc A\nupdated content with different length").unwrap();
        assert_eq!(
            decide_reopen_fast_path(&state, &[path_a.to_string_lossy().to_string()]),
            ReopenDecision::NeedReadFromDisk
        );

        let _ = fs::remove_dir_all(&dir);
    }
}
