//! Native macOS PDFKit rendering & inspection service with bounded RAM LRU caching.
//!
//! - Zero JS PDF parsing overhead and zero Base64 JSON IPC for page images.
//! - Pages are rendered by Apple's native PDFKit + CoreGraphics engine into JPEG bytes,
//!   cached in bounded RAM LRU caches, and streamed directly via `racoon-asset://localhost/wb-pdf/...`.
//! - All caches are immediately cleared on app lock via `clear_caches()`.

use lazy_static::lazy_static;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::sync::{Arc, Mutex};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfPageDim {
    pub w: f64,
    pub h: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfOutlineEntry {
    pub title: String,
    pub page: u32,
    pub depth: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfDocumentMeta {
    pub page_count: u32,
    pub title: String,
    pub pages: Vec<PdfPageDim>,
    pub outline: Vec<PdfOutlineEntry>,
}

const RAW_PDF_MAX_ENTRIES: usize = 3;
const RAW_PDF_MAX_BYTES: usize = 64 * 1024 * 1024;
const RAW_PDF_MAX_SINGLE_BYTES: usize = 48 * 1024 * 1024;

const PAGE_CACHE_MAX_ENTRIES: usize = 56;
const PAGE_CACHE_MAX_BYTES: usize = 36 * 1024 * 1024;

const META_CACHE_MAX_ENTRIES: usize = 32;

struct ByteLru<V> {
    entries: HashMap<String, (V, usize)>,
    order: VecDeque<String>,
    total_bytes: usize,
}

impl<V> Default for ByteLru<V> {
    fn default() -> Self {
        Self {
            entries: HashMap::new(),
            order: VecDeque::new(),
            total_bytes: 0,
        }
    }
}

impl<V: Clone> ByteLru<V> {
    fn get(&mut self, key: &str) -> Option<V> {
        let (val, _) = self.entries.get(key)?;
        let cloned = val.clone();
        if let Some(pos) = self.order.iter().position(|k| k == key) {
            self.order.remove(pos);
        }
        self.order.push_back(key.to_string());
        Some(cloned)
    }

    fn put(&mut self, key: String, val: V, byte_len: usize, max_entries: usize, max_bytes: usize) {
        if let Some((_, old_len)) = self.entries.remove(&key) {
            self.total_bytes = self.total_bytes.saturating_sub(old_len);
            if let Some(pos) = self.order.iter().position(|k| k == &key) {
                self.order.remove(pos);
            }
        }
        while (self.entries.len() >= max_entries
            || self.total_bytes.saturating_add(byte_len) > max_bytes)
            && !self.order.is_empty()
        {
            if let Some(oldest) = self.order.pop_front() {
                if let Some((_, evicted_len)) = self.entries.remove(&oldest) {
                    self.total_bytes = self.total_bytes.saturating_sub(evicted_len);
                }
            }
        }
        self.total_bytes = self.total_bytes.saturating_add(byte_len);
        self.order.push_back(key.clone());
        self.entries.insert(key, (val, byte_len));
    }

    fn clear(&mut self) {
        self.entries.clear();
        self.order.clear();
        self.total_bytes = 0;
    }
}

lazy_static! {
    static ref PDF_RAW_CACHE: Mutex<ByteLru<Arc<Vec<u8>>>> = Mutex::new(ByteLru::default());
    static ref PDF_META_CACHE: Mutex<ByteLru<PdfDocumentMeta>> = Mutex::new(ByteLru::default());
    static ref PDF_PAGE_CACHE: Mutex<ByteLru<Vec<u8>>> = Mutex::new(ByteLru::default());
}

pub fn clear_caches() {
    if let Ok(mut g) = PDF_RAW_CACHE.lock() {
        g.clear();
    }
    if let Ok(mut g) = PDF_META_CACHE.lock() {
        g.clear();
    }
    if let Ok(mut g) = PDF_PAGE_CACHE.lock() {
        g.clear();
    }
}

#[cfg(target_os = "macos")]
extern "C" {
    fn racoon_pdf_inspect(data_ptr: *const u8, data_len: usize) -> *mut std::os::raw::c_char;
    fn racoon_pdf_render_page(
        data_ptr: *const u8,
        data_len: usize,
        page_index: i32,
        target_width_px: i32,
        out_len: *mut usize,
    ) -> *mut u8;
    fn racoon_pdf_free_cstr(ptr: *mut std::os::raw::c_char);
    fn racoon_pdf_free_bytes(ptr: *mut u8);
}

#[cfg(target_os = "macos")]
pub fn inspect_pdf_bytes(bytes: &[u8]) -> Result<PdfDocumentMeta, String> {
    if bytes.is_empty() {
        return Err(crate::tr!("PDF 数据为空", "PDF 資料為空", "PDF data is empty").to_string());
    }
    unsafe {
        let ptr = racoon_pdf_inspect(bytes.as_ptr(), bytes.len());
        if ptr.is_null() {
            return Err(crate::tr!("无法解析该 PDF 文件", "無法解析該 PDF 檔案", "Failed to parse this PDF file").to_string());
        }
        let cstr = std::ffi::CStr::from_ptr(ptr);
        let json = cstr.to_string_lossy().into_owned();
        racoon_pdf_free_cstr(ptr);
        serde_json::from_str::<PdfDocumentMeta>(&json).map_err(|e| {
            crate::tr_fmt!(
                "解析 PDF 元数据失败: {}",
                "解析 PDF 中繼資料失敗: {}",
                "Failed to parse PDF metadata: {}",
                e
            )
        })
    }
}

#[cfg(not(target_os = "macos"))]
pub fn inspect_pdf_bytes(_bytes: &[u8]) -> Result<PdfDocumentMeta, String> {
    Err(crate::tr!(
        "PDF 原生渲染仅支持 macOS",
        "PDF 原生算繪僅支援 macOS",
        "Native PDF rendering is only supported on macOS"
    )
    .to_string())
}

#[cfg(target_os = "macos")]
pub fn render_pdf_page_bytes(
    bytes: &[u8],
    page_1based: u32,
    target_width_px: u32,
) -> Result<Vec<u8>, String> {
    if bytes.is_empty() {
        return Err(crate::tr!("PDF 数据为空", "PDF 資料為空", "PDF data is empty").to_string());
    }
    if page_1based == 0 {
        return Err(crate::tr!("页码必须从 1 开始", "頁碼必須從 1 開始", "Page number must start at 1").to_string());
    }
    let page_idx = (page_1based - 1) as i32;
    let width = target_width_px.clamp(120, 2600) as i32;
    let mut out_len: usize = 0;
    unsafe {
        let ptr = racoon_pdf_render_page(
            bytes.as_ptr(),
            bytes.len(),
            page_idx,
            width,
            &mut out_len as *mut usize,
        );
        if ptr.is_null() || out_len == 0 {
            if !ptr.is_null() {
                racoon_pdf_free_bytes(ptr);
            }
            return Err(crate::tr_fmt!(
                "渲染 PDF 第 {} 页失败",
                "算繪 PDF 第 {} 頁失敗",
                "Failed to render PDF page {}",
                page_1based
            ));
        }
        let slice = std::slice::from_raw_parts(ptr, out_len);
        let vec = slice.to_vec();
        racoon_pdf_free_bytes(ptr);
        Ok(vec)
    }
}

#[cfg(not(target_os = "macos"))]
pub fn render_pdf_page_bytes(
    _bytes: &[u8],
    _page_1based: u32,
    _target_width_px: u32,
) -> Result<Vec<u8>, String> {
    Err(crate::tr!(
        "PDF 原生渲染仅支持 macOS",
        "PDF 原生算繪僅支援 macOS",
        "Native PDF rendering is only supported on macOS"
    )
    .to_string())
}

/// Quantize requested width into clean buckets so zoom / resize hits RAM cache cleanly.
pub fn quantize_render_width(raw_width: u32) -> u32 {
    if raw_width <= 600 {
        560
    } else if raw_width <= 960 {
        920
    } else if raw_width <= 1360 {
        1320
    } else if raw_width <= 1840 {
        1800
    } else {
        2360
    }
}

fn resolve_source_key(asset_id: Option<&str>, path: Option<&str>) -> Result<(String, bool, String), String> {
    if let Some(aid) = asset_id.map(|s| s.trim()).filter(|s| !s.is_empty()) {
        if !crate::model::whiteboard::is_safe_asset_id(aid) {
            return Err(crate::tr!(
                "非法的白板 PDF 资源 ID",
                "無效的白板 PDF 資源 ID",
                "Invalid whiteboard PDF asset ID"
            )
            .to_string());
        }
        return Ok((format!("asset:{}", aid), true, aid.to_string()));
    }
    if let Some(p) = path.map(|s| s.trim()).filter(|s| !s.is_empty()) {
        let canonical = std::path::Path::new(p).canonicalize().map_err(|_| {
            crate::tr!(
                "原 PDF 文件不存在或已被移动",
                "原 PDF 檔案不存在或已被移動",
                "Original PDF file does not exist or has been moved"
            )
            .to_string()
        })?;
        if !canonical.is_file() {
            return Err(crate::tr!(
                "目标路径不是有效的 PDF 文件",
                "目標路徑不是有效的 PDF 檔案",
                "Target path is not a valid PDF file"
            )
            .to_string());
        }
        let canon_str = canonical.to_string_lossy().into_owned();
        return Ok((format!("path:{}", canon_str), false, canon_str));
    }
    Err(crate::tr!(
        "缺少 PDF 资源标识或文件路径",
        "缺少 PDF 資源識別或檔案路徑",
        "Missing PDF asset ID or file path"
    )
    .to_string())
}

fn load_pdf_raw_cached(asset_id: Option<&str>, path: Option<&str>) -> Result<(String, Arc<Vec<u8>>), String> {
    let (key, is_asset, target) = resolve_source_key(asset_id, path)?;
    if let Ok(mut guard) = PDF_RAW_CACHE.lock() {
        if let Some(hit) = guard.get(&key) {
            return Ok((key, hit));
        }
    }
    let bytes = if is_asset {
        crate::model::whiteboard::read_asset_raw_bytes(&target)?
    } else {
        let meta = std::fs::metadata(&target).map_err(|e| {
            crate::tr_fmt!(
                "读取 PDF 文件信息失败: {}",
                "讀取 PDF 檔案資訊失敗: {}",
                "Failed to read PDF file metadata: {}",
                e
            )
        })?;
        if meta.len() > 160 * 1024 * 1024 {
            return Err(crate::tr!(
                "PDF 文件过大（超过 160 MB）",
                "PDF 檔案過大（超過 160 MB）",
                "PDF file is too large (exceeds 160 MB)"
            )
            .to_string());
        }
        std::fs::read(&target).map_err(|e| {
            crate::tr_fmt!(
                "读取 PDF 文件失败: {}",
                "讀取 PDF 檔案失敗: {}",
                "Failed to read PDF file: {}",
                e
            )
        })?
    };
    let len = bytes.len();
    let arc = Arc::new(bytes);
    if len <= RAW_PDF_MAX_SINGLE_BYTES {
        if let Ok(mut guard) = PDF_RAW_CACHE.lock() {
            guard.put(key.clone(), arc.clone(), len, RAW_PDF_MAX_ENTRIES, RAW_PDF_MAX_BYTES);
        }
    }
    Ok((key, arc))
}

pub fn inspect_whiteboard_pdf(
    asset_id: Option<&str>,
    path: Option<&str>,
) -> Result<PdfDocumentMeta, String> {
    let (key, _, _) = resolve_source_key(asset_id, path)?;
    if let Ok(mut guard) = PDF_META_CACHE.lock() {
        if let Some(hit) = guard.get(&key) {
            return Ok(hit);
        }
    }
    let (key, bytes) = load_pdf_raw_cached(asset_id, path)?;
    let meta = inspect_pdf_bytes(&bytes)?;
    if let Ok(mut guard) = PDF_META_CACHE.lock() {
        guard.put(key.clone(), meta.clone(), 4096, META_CACHE_MAX_ENTRIES, 512 * 1024);
    }
    // Warm page 1 cover thumbnail while already off the main thread
    if meta.page_count > 0 {
        let _ = render_whiteboard_pdf_page_from_bytes(&key, &bytes, 1, 560);
    }
    Ok(meta)
}

fn render_whiteboard_pdf_page_from_bytes(
    source_key: &str,
    bytes: &[u8],
    page_1based: u32,
    raw_width: u32,
) -> Result<Vec<u8>, String> {
    let w = quantize_render_width(raw_width);
    let cache_key = format!("{}#p{}#w{}", source_key, page_1based, w);
    if let Ok(mut guard) = PDF_PAGE_CACHE.lock() {
        if let Some(hit) = guard.get(&cache_key) {
            return Ok(hit);
        }
    }
    let jpeg = render_pdf_page_bytes(bytes, page_1based, w)?;
    let len = jpeg.len();
    if let Ok(mut guard) = PDF_PAGE_CACHE.lock() {
        guard.put(cache_key, jpeg.clone(), len, PAGE_CACHE_MAX_ENTRIES, PAGE_CACHE_MAX_BYTES);
    }
    Ok(jpeg)
}

pub fn render_whiteboard_pdf_page(
    asset_id: Option<&str>,
    path: Option<&str>,
    page_1based: u32,
    raw_width: u32,
) -> Result<Vec<u8>, String> {
    let (key, _, _) = resolve_source_key(asset_id, path)?;
    let w = quantize_render_width(raw_width);
    let cache_key = format!("{}#p{}#w{}", key, page_1based, w);
    if let Ok(mut guard) = PDF_PAGE_CACHE.lock() {
        if let Some(hit) = guard.get(&cache_key) {
            return Ok(hit);
        }
    }
    let (key, bytes) = load_pdf_raw_cached(asset_id, path)?;
    render_whiteboard_pdf_page_from_bytes(&key, &bytes, page_1based, w)
}

pub fn prefetch_whiteboard_pdf_pages(
    asset_id: Option<&str>,
    path: Option<&str>,
    pages: &[u32],
    raw_width: u32,
) -> Result<u32, String> {
    if pages.is_empty() {
        return Ok(0);
    }
    let (key, bytes) = load_pdf_raw_cached(asset_id, path)?;
    let w = quantize_render_width(raw_width);
    let mut rendered = 0u32;
    for &p in pages.iter().take(6) {
        if p == 0 {
            continue;
        }
        if render_whiteboard_pdf_page_from_bytes(&key, &bytes, p, w).is_ok() {
            rendered += 1;
        }
    }
    Ok(rendered)
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;

    fn minimal_valid_pdf_bytes() -> Vec<u8> {
        let mut pdf = Vec::new();
        pdf.extend_from_slice(b"%PDF-1.4\n");
        let o1 = pdf.len();
        pdf.extend_from_slice(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
        let o2 = pdf.len();
        pdf.extend_from_slice(b"2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n");
        let o3 = pdf.len();
        pdf.extend_from_slice(b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] >>\nendobj\n");
        let o4 = pdf.len();
        pdf.extend_from_slice(b"4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 800 600] >>\nendobj\n");
        let xref = pdf.len();
        pdf.extend_from_slice(
            format!(
                "xref\n0 5\n0000000000 65535 f \n{:010} 00000 n \n{:010} 00000 n \n{:010} 00000 n \n{:010} 00000 n \ntrailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n{}\n%%EOF\n",
                o1, o2, o3, o4, xref
            )
            .as_bytes(),
        );
        pdf
    }

    #[test]
    fn pdf_inspect_and_render_roundtrip() {
        let bytes = minimal_valid_pdf_bytes();
        let meta = inspect_pdf_bytes(&bytes).expect("inspect should succeed on minimal PDF");
        assert_eq!(meta.page_count, 2);
        assert_eq!(meta.pages.len(), 2);
        assert!((meta.pages[0].w - 600.0).abs() < 1.0);
        assert!((meta.pages[0].h - 800.0).abs() < 1.0);
        assert!((meta.pages[1].w - 800.0).abs() < 1.0);
        assert!((meta.pages[1].h - 600.0).abs() < 1.0);

        let jpeg = render_pdf_page_bytes(&bytes, 1, 560).expect("page 1 JPEG render should succeed");
        assert!(jpeg.len() > 200);
        assert_eq!(&jpeg[0..3], &[0xFF, 0xD8, 0xFF]);
    }
}
