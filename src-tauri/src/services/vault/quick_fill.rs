use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, GlobalShortcutManager, Manager, Window, WindowBuilder, WindowEvent, WindowUrl};
use url::Url;
use zeroize::Zeroizing;

use super::types::ItemSummary;
use crate::services::app_db;

pub const QUICK_FILL_WINDOW_LABEL: &str = "vault-quick-fill";
pub const EVENT_QUICK_FILL_OPENED: &str = "VAULT_QUICK_FILL_OPENED";
pub const EVENT_QUICK_FILL_CLOSING: &str = "VAULT_QUICK_FILL_CLOSING";
pub const EVENT_QUICK_FILL_REPLAY_ANIM: &str = "VAULT_QUICK_FILL_REPLAY_ANIM";
pub const EVENT_QUICK_FILL_GLASS_UPDATED: &str = "VAULT_QUICK_FILL_GLASS_UPDATED";
pub const EVENT_VAULT_UNLOCKED: &str = "VAULT_UNLOCKED";
/// Note: in `tao 0.16`, `"\\"` maps to `KeyCode::IntlBackslash` (ISO keyboards only),
/// whereas `"Backslash"` maps to the standard ANSI `\` key on macOS keyboards!
pub const DEFAULT_QUICK_FILL_SHORTCUT: &str = "Command+Shift+Backslash";
const CONFIG_FILE_NAME: &str = "vault_quick_fill.json";
/// Skip re-prompting Touch ID if the user already verified Touch ID within this window.
const TOUCH_ID_GRACE_SECS: u64 = 15;
/// Ignore spurious blur events immediately after showing the floating Spotlight panel.
const FOCUS_BLUR_GRACE_MS: u64 = 500;
/// Short grace period after Touch ID sheet closes so macOS can hand focus back cleanly.
const AUTH_END_GRACE_MS: u64 = 450;
/// Grace period when Chrome is frontmost but the login page document lost focus (e.g. clicking address bar / another Chrome window).
const CHROME_PAGE_UNFOCUSED_GRACE_MS: u64 = 220;

/// Normalizes accelerator tokens so macOS ANSI `\` always uses `Backslash` instead of `IntlBackslash`.
pub fn normalize_shortcut(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return DEFAULT_QUICK_FILL_SHORTCUT.to_string();
    }
    trimmed
        .split('+')
        .map(|part| {
            let p = part.trim();
            if p == "\\" {
                "Backslash"
            } else {
                p
            }
        })
        .filter(|p| !p.is_empty())
        .collect::<Vec<_>>()
        .join("+")
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct QuickFillGlassStyle {
    /// "popover" | "hud" | "menu" | "sidebar" | "under_window"
    pub material: String,
    /// "dark" | "vibrant_dark"
    pub appearance: String,
    /// 0..=95 (%) dark smoked glass tint opacity
    pub tint_opacity: u8,
    /// 0..=40 (%) outer specular hairline opacity
    pub border_opacity: u8,
    /// 0..=40 (%) subtle top specular sheen
    pub top_sheen: u8,
    /// 0..=30 (%) frosted micro-grain texture
    pub grain_opacity: u8,
    /// 6..=22 (pt) continuous squircle corner radius
    pub corner_radius: u8,
    /// 0..=24 (%) active/hovered row highlight opacity
    pub row_highlight: u8,
    /// "genie" | "spring" | "none"
    pub animation: String,
    /// 160..=520 (ms) appearance/dismiss animation duration
    pub anim_duration_ms: u16,
    /// 30..=100 (%) Genie S-curve funnel distortion strength
    pub warp_strength: u8,
}

impl Default for QuickFillGlassStyle {
    fn default() -> Self {
        Self {
            material: "popover".to_string(),
            appearance: "dark".to_string(),
            tint_opacity: 80,
            border_opacity: 14,
            top_sheen: 8,
            grain_opacity: 4,
            corner_radius: 12,
            row_highlight: 9,
            animation: "genie".to_string(),
            anim_duration_ms: 380,
            warp_strength: 88,
        }
    }
}

impl QuickFillGlassStyle {
    pub fn sanitized(&self) -> Self {
        let material = match self.material.as_str() {
            "popover" | "hud" | "menu" | "sidebar" | "under_window" => self.material.clone(),
            _ => "popover".to_string(),
        };
        let appearance = match self.appearance.as_str() {
            "dark" | "vibrant_dark" => self.appearance.clone(),
            _ => "dark".to_string(),
        };
        let animation = match self.animation.as_str() {
            "genie" | "spring" | "none" => self.animation.clone(),
            _ => "genie".to_string(),
        };
        Self {
            material,
            appearance,
            tint_opacity: self.tint_opacity.min(95),
            border_opacity: self.border_opacity.min(40),
            top_sheen: self.top_sheen.min(40),
            grain_opacity: self.grain_opacity.min(30),
            corner_radius: self.corner_radius.clamp(6, 22),
            row_highlight: self.row_highlight.min(24),
            animation,
            anim_duration_ms: self.anim_duration_ms.clamp(160, 520),
            warp_strength: self.warp_strength.clamp(30, 100),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuickFillConfig {
    pub enabled: bool,
    pub shortcut: String,
    pub require_touch_id_on_fill: bool,
    pub auto_submit: bool,
    #[serde(default)]
    pub glass: QuickFillGlassStyle,
}

impl Default for QuickFillConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            shortcut: DEFAULT_QUICK_FILL_SHORTCUT.to_string(),
            require_touch_id_on_fill: true,
            auto_submit: false,
            glass: QuickFillGlassStyle::default(),
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct TargetAppContext {
    pub pid: i32,
    pub bundle_id: String,
    pub app_name: String,
    pub page_url: Option<String>,
    pub page_host: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct QuickFillItem {
    pub id: String,
    pub title: String,
    pub username: String,
    pub host: String,
    pub has_password: bool,
    pub has_totp: bool,
    pub favorite: bool,
    pub tags: Vec<String>,
    pub match_score: u32,
    pub match_reason: String,
}

pub enum BrowserPickOutcome {
    Filled {
        mode: String,
        username: Zeroizing<String>,
        password: Zeroizing<String>,
        totp: Zeroizing<String>,
    },
    Cancelled,
}

#[derive(Debug, Clone, Copy)]
pub struct AnchorCalibration {
    pub chrome_dx: f64,
    pub chrome_dy: f64,
    pub input_left: f64,
    pub input_top: f64,
    pub input_width: f64,
    pub input_height: f64,
    /// Exact top-down screen X coordinate of the blue lock badge click point (for Genie funnel alignment).
    pub badge_x: f64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct BrowserAnchorInput {
    pub screen_x: f64,
    pub screen_y: f64,
    pub left: f64,
    pub top: f64,
    pub width: f64,
    pub height: f64,
    #[serde(default)]
    pub click_offset_x: f64,
    #[serde(default)]
    pub click_offset_y: f64,
}

pub struct PendingBrowserPick {
    pub pick_id: String,
    pub url: String,
    pub host: Option<String>,
    pub input_kind: String,
    pub browser_pid: i32,
    pub anchor: AnchorCalibration,
    pub page_focused: Option<bool>,
    pub responder: Option<tokio::sync::oneshot::Sender<BrowserPickOutcome>>,
}

pub struct QuickFillState {
    pub active_shortcut: Mutex<Option<String>>,
    pub target: Mutex<Option<TargetAppContext>>,
    pub pending_pick: Mutex<Option<PendingBrowserPick>>,
    pub panel_size: Mutex<(f64, f64)>,
    /// (anchor_u in 0.08..=0.92, from_top) computed from panel rect vs blue lock badge X.
    pub anchor_meta: Mutex<(f64, bool)>,
    pub last_touch_id_ok: Mutex<Option<Instant>>,
    pub last_opened_at: Mutex<Option<Instant>>,
    pub last_auth_ended_at: Mutex<Option<Instant>>,
    pub session_seq: AtomicU64,
    pub revealed_seq: AtomicU64,
    pub closing_seq: AtomicU64,
    pub pending_restore_pid: Mutex<Option<i32>>,
    pub vibrancy_applied: AtomicBool,
    pub preview_pinned: AtomicBool,
    pub warping: AtomicBool,
    pub authenticating: AtomicBool,
    pub typing: AtomicBool,
}

impl Default for QuickFillState {
    fn default() -> Self {
        Self {
            active_shortcut: Mutex::new(None),
            target: Mutex::new(None),
            pending_pick: Mutex::new(None),
            panel_size: Mutex::new((540.0, 400.0)),
            anchor_meta: Mutex::new((0.88, true)),
            last_touch_id_ok: Mutex::new(None),
            last_opened_at: Mutex::new(None),
            last_auth_ended_at: Mutex::new(None),
            session_seq: AtomicU64::new(0),
            revealed_seq: AtomicU64::new(0),
            closing_seq: AtomicU64::new(0),
            pending_restore_pid: Mutex::new(None),
            vibrancy_applied: AtomicBool::new(false),
            preview_pinned: AtomicBool::new(false),
            warping: AtomicBool::new(false),
            authenticating: AtomicBool::new(false),
            typing: AtomicBool::new(false),
        }
    }
}

impl QuickFillState {
    pub fn mark_opened(&self) {
        let mut guard = self.last_opened_at.lock().unwrap_or_else(|p| p.into_inner());
        *guard = Some(Instant::now());
    }

    pub fn is_within_open_grace(&self) -> bool {
        let guard = self.last_opened_at.lock().unwrap_or_else(|p| p.into_inner());
        guard
            .as_ref()
            .is_some_and(|at| at.elapsed() < Duration::from_millis(FOCUS_BLUR_GRACE_MS))
    }

    pub fn mark_auth_ended(&self) {
        let mut guard = self.last_auth_ended_at.lock().unwrap_or_else(|p| p.into_inner());
        *guard = Some(Instant::now());
    }

    pub fn is_within_auth_grace(&self) -> bool {
        let guard = self.last_auth_ended_at.lock().unwrap_or_else(|p| p.into_inner());
        guard
            .as_ref()
            .is_some_and(|at| at.elapsed() < Duration::from_millis(AUTH_END_GRACE_MS))
    }

    pub fn next_session_seq(&self) -> u64 {
        self.session_seq.fetch_add(1, Ordering::SeqCst) + 1
    }

    pub fn current_session_seq(&self) -> u64 {
        self.session_seq.load(Ordering::SeqCst)
    }

    pub fn set_anchor_meta(&self, anchor_u: f64, from_top: bool) {
        let mut guard = self.anchor_meta.lock().unwrap_or_else(|p| p.into_inner());
        *guard = (anchor_u.clamp(0.08, 0.92), from_top);
    }

    pub fn get_anchor_meta(&self) -> (f64, bool) {
        *self.anchor_meta.lock().unwrap_or_else(|p| p.into_inner())
    }

    pub fn set_panel_size(&self, w: f64, h: f64) {
        let mut guard = self.panel_size.lock().unwrap_or_else(|p| p.into_inner());
        *guard = (w, h);
    }

    pub fn get_panel_size(&self) -> (f64, f64) {
        *self.panel_size.lock().unwrap_or_else(|p| p.into_inner())
    }

    pub fn is_browser_mode(&self) -> bool {
        self.pending_pick
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .is_some()
    }

    pub fn active_pick_meta(&self) -> Option<(String, String, Option<String>, String)> {
        let guard = self.pending_pick.lock().unwrap_or_else(|p| p.into_inner());
        guard
            .as_ref()
            .map(|p| (p.pick_id.clone(), p.url.clone(), p.host.clone(), p.input_kind.clone()))
    }

    pub fn current_anchor(&self) -> Option<AnchorCalibration> {
        let guard = self.pending_pick.lock().unwrap_or_else(|p| p.into_inner());
        guard.as_ref().map(|p| p.anchor)
    }

    pub fn browser_pick_watch_info(&self) -> Option<(i32, Option<bool>)> {
        let guard = self.pending_pick.lock().unwrap_or_else(|p| p.into_inner());
        guard.as_ref().map(|p| (p.browser_pid, p.page_focused))
    }

    pub fn update_browser_anchor(
        &self,
        pick_id: &str,
        screen_x: f64,
        screen_y: f64,
        left: f64,
        top: f64,
        width: f64,
        height: f64,
        page_focused: Option<bool>,
    ) -> Option<AnchorCalibration> {
        let mut guard = self.pending_pick.lock().unwrap_or_else(|p| p.into_inner());
        let pick = guard.as_mut()?;
        if pick.pick_id != pick_id {
            return None;
        }
        if let Some(pf) = page_focused {
            pick.page_focused = Some(pf);
        }
        if width > 0.0 && height > 0.0 {
            let prev_badge_dx = (pick.anchor.badge_x - pick.anchor.input_left).max(0.0);
            pick.anchor.input_left = screen_x + left + pick.anchor.chrome_dx;
            pick.anchor.input_top = screen_y + top + pick.anchor.chrome_dy;
            pick.anchor.input_width = width;
            pick.anchor.input_height = height;
            pick.anchor.badge_x = pick.anchor.input_left + prev_badge_dx.min(width);
        }
        Some(pick.anchor)
    }

    pub fn cancel_pending_pick(&self, only_if_pick_id: Option<&str>) -> Option<i32> {
        let mut guard = self.pending_pick.lock().unwrap_or_else(|p| p.into_inner());
        if let Some(expected_id) = only_if_pick_id {
            if guard.as_ref().map(|p| p.pick_id.as_str()) != Some(expected_id) {
                return None;
            }
        }
        if let Some(mut pick) = guard.take() {
            if let Some(tx) = pick.responder.take() {
                let _ = tx.send(BrowserPickOutcome::Cancelled);
            }
            return Some(pick.browser_pid);
        }
        None
    }

    pub fn resolve_pending_pick(&self, outcome: BrowserPickOutcome) -> Option<i32> {
        let mut guard = self.pending_pick.lock().unwrap_or_else(|p| p.into_inner());
        if let Some(mut pick) = guard.take() {
            if let Some(tx) = pick.responder.take() {
                let _ = tx.send(outcome);
            }
            return Some(pick.browser_pid);
        }
        None
    }
    pub fn mark_touch_id_verified(&self) {
        let mut guard = self.last_touch_id_ok.lock().unwrap_or_else(|p| p.into_inner());
        *guard = Some(Instant::now());
    }

    pub fn clear_touch_id_grace(&self) {
        let mut guard = self.last_touch_id_ok.lock().unwrap_or_else(|p| p.into_inner());
        *guard = None;
    }

    pub fn has_recent_touch_id(&self) -> bool {
        let guard = self.last_touch_id_ok.lock().unwrap_or_else(|p| p.into_inner());
        guard
            .as_ref()
            .is_some_and(|at| at.elapsed() < Duration::from_secs(TOUCH_ID_GRACE_SECS))
    }

    pub fn set_target(&self, ctx: Option<TargetAppContext>) {
        let mut guard = self.target.lock().unwrap_or_else(|p| p.into_inner());
        *guard = ctx;
    }

    pub fn get_target(&self) -> Option<TargetAppContext> {
        self.target
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .clone()
    }
}

fn config_file_path() -> Option<PathBuf> {
    app_db::app_dir().ok().map(|d| d.join(CONFIG_FILE_NAME))
}

pub fn load_config() -> QuickFillConfig {
    let Some(path) = config_file_path() else {
        return QuickFillConfig::default();
    };
    let Ok(raw) = fs::read_to_string(path) else {
        return QuickFillConfig::default();
    };
    match serde_json::from_str::<QuickFillConfig>(&raw) {
        Ok(mut cfg) => {
            cfg.shortcut = normalize_shortcut(&cfg.shortcut);
            cfg.glass = cfg.glass.sanitized();
            cfg
        }
        Err(_) => QuickFillConfig::default(),
    }
}

pub fn save_config_file(cfg: &QuickFillConfig) -> Result<(), String> {
    let Some(path) = config_file_path() else {
        return Ok(());
    };
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| {
            crate::tr_fmt!(
                "创建配置目录失败: {}",
                "建立設定目錄失敗: {}",
                "Failed to create config directory: {}",
                e
            )
        })?;
    }
    let json = serde_json::to_string_pretty(cfg).map_err(|e| {
        crate::tr_fmt!(
            "序列化配置失败: {}",
            "序列化設定失敗: {}",
            "Failed to serialize config: {}",
            e
        )
    })?;
    fs::write(path, json).map_err(|e| {
        crate::tr_fmt!(
            "保存快捷填充配置失败: {}",
            "儲存快速填入設定失敗: {}",
            "Failed to save Quick Fill config: {}",
            e
        )
    })
}

pub fn register_saved_shortcut(app: &AppHandle) {
    let cfg = load_config();
    if !cfg.enabled || cfg.shortcut.trim().is_empty() {
        return;
    }
    if let Err(err) = apply_shortcut_registration(app, Some(&cfg.shortcut)) {
        eprintln!("[VaultQuickFill] 注册全局快捷键 ({}) 失败: {}", cfg.shortcut, err);
    }
}

pub fn update_config(app: &AppHandle, mut next: QuickFillConfig) -> Result<QuickFillConfig, String> {
    next.shortcut = normalize_shortcut(&next.shortcut);
    next.glass = next.glass.sanitized();

    if next.enabled {
        apply_shortcut_registration(app, Some(&next.shortcut))?;
    } else {
        apply_shortcut_registration(app, None)?;
    }

    save_config_file(&next)?;
    apply_glass_to_window_if_exists(app, &next.glass);
    Ok(next)
}

pub fn update_glass_style(app: &AppHandle, glass: QuickFillGlassStyle) -> Result<QuickFillGlassStyle, String> {
    let clean = glass.sanitized();
    let mut cfg = load_config();
    cfg.glass = clean.clone();
    save_config_file(&cfg)?;
    apply_glass_to_window_if_exists(app, &clean);
    Ok(clean)
}

fn apply_glass_to_window_if_exists(app: &AppHandle, glass: &QuickFillGlassStyle) {
    if let Some(win) = app.get_window(QUICK_FILL_WINDOW_LABEL) {
        mac::update_native_glass(&win, glass.clone());
        let _ = win.emit(EVENT_QUICK_FILL_GLASS_UPDATED, glass);
    }
}

fn apply_shortcut_registration(app: &AppHandle, next: Option<&str>) -> Result<(), String> {
    let state = app.state::<QuickFillState>();
    let mut guard = state
        .active_shortcut
        .lock()
        .map_err(|_| {
            crate::tr!(
                "快捷填充快捷键状态锁异常",
                "快速填入快捷鍵狀態鎖異常",
                "Quick Fill shortcut lock error"
            )
            .to_string()
        })?;

    let mut gsm = app.global_shortcut_manager();
    if let Some(prev) = guard.take() {
        let _ = gsm.unregister(&prev);
    }

    if let Some(acc) = next {
        let trimmed = acc.trim();
        if trimmed.is_empty() {
            return Err(crate::tr!(
                "快捷键不能为空",
                "快捷鍵不能為空",
                "Shortcut cannot be empty"
            )
            .to_string());
        }
        let app_clone = app.clone();
        gsm.register(trimmed, move || {
            let handle = app_clone.clone();
            tauri::async_runtime::spawn(async move {
                let _ = toggle_quick_fill_window(&handle);
            });
        })
        .map_err(|e| {
            crate::tr_fmt!(
                "注册全局快捷键「{}」失败（可能已被其他应用占用）: {}",
                "註冊全域快捷鍵「{}」失敗（可能已被其他應用程式佔用）: {}",
                "Failed to register global shortcut \"{}\" (it may already be in use by another app): {}",
                trimmed,
                e
            )
        })?;
        *guard = Some(trimmed.to_string());
    }

    Ok(())
}

// ==================== Domain Extraction & Smart Matching ====================

pub fn normalize_host(raw: &str) -> Option<String> {
    normalize_host_port(raw).map(|(h, _)| h)
}

pub fn normalize_host_port(raw: &str) -> Option<(String, Option<u16>)> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let parsed = Url::parse(trimmed)
        .or_else(|_| Url::parse(&format!("https://{trimmed}")))
        .ok()?;
    let host = parsed.host_str()?.trim_end_matches('.').to_ascii_lowercase();
    if host.is_empty() {
        return None;
    }
    let clean_host = host.strip_prefix("www.").unwrap_or(&host).to_string();
    Some((clean_host, parsed.port()))
}

const MULTI_PART_SUFFIXES: &[&str] = &[
    "com.cn", "net.cn", "org.cn", "gov.cn", "edu.cn", "ac.cn",
    "co.uk", "org.uk", "ac.uk", "gov.uk",
    "co.jp", "ne.jp", "or.jp", "ac.jp",
    "com.hk", "org.hk", "edu.hk",
    "com.tw", "org.tw", "edu.tw",
    "com.au", "net.au", "org.au",
    "com.sg", "com.br", "co.kr", "co.in",
];

pub fn registrable_domain(host: &str) -> String {
    let clean = host.trim().to_ascii_lowercase();
    let clean = clean.strip_prefix("www.").unwrap_or(&clean);
    // IPv4 / IPv6 / localhost
    if clean == "localhost" || clean.parse::<std::net::IpAddr>().is_ok() {
        return clean.to_string();
    }
    let parts: Vec<&str> = clean.split('.').filter(|s| !s.is_empty()).collect();
    if parts.len() <= 2 {
        return clean.to_string();
    }
    let last_two = format!("{}.{}", parts[parts.len() - 2], parts[parts.len() - 1]);
    if MULTI_PART_SUFFIXES.contains(&last_two.as_str()) && parts.len() >= 3 {
        format!("{}.{}", parts[parts.len() - 3], last_two)
    } else {
        last_two
    }
}

fn score_item(
    item: &ItemSummary,
    target_url: Option<&str>,
    target_host: Option<&str>,
    target_app: Option<&str>,
) -> (u32, &'static str) {
    let mut best_score = 0u32;
    let mut best_reason = "";

    let target_hp = target_url
        .and_then(normalize_host_port)
        .or_else(|| target_host.and_then(normalize_host_port));

    if let Some((th, tp)) = target_hp {
        let target_is_ip = th == "localhost" || th.parse::<std::net::IpAddr>().is_ok();
        let target_root = registrable_domain(&th);
        let mut candidates: Vec<(String, Option<u16>)> = Vec::new();
        for u in &item.urls {
            if let Some(hp) = normalize_host_port(u) {
                if !candidates.contains(&hp) {
                    candidates.push(hp);
                }
            }
        }
        if let Some(hp) = normalize_host_port(&item.host) {
            if !candidates.contains(&hp) {
                candidates.push(hp);
            }
        }

        for (ch, cp) in &candidates {
            if ch == &th {
                if tp.is_some() && *cp == tp {
                    return (110, "exact");
                }
                // Same IP / host (different or unspecified port)
                if best_score < 100 {
                    best_score = 100;
                    best_reason = "exact";
                }
                continue;
            }
            if !target_is_ip {
                if ch.ends_with(&format!(".{th}")) || th.ends_with(&format!(".{ch}")) {
                    if best_score < 85 {
                        best_score = 85;
                        best_reason = "domain";
                    }
                } else if registrable_domain(ch) == target_root && !target_root.is_empty() {
                    if best_score < 70 {
                        best_score = 70;
                        best_reason = "domain";
                    }
                }
            }
        }

        // Fallback: IP or domain brand keyword in title
        if best_score == 0 {
            let title_l = item.title.to_ascii_lowercase();
            if target_is_ip {
                if let Some(port) = tp {
                    if title_l.contains(&format!("{th}:{port}")) {
                        best_score = 65;
                        best_reason = "title";
                    }
                }
                if best_score == 0 && title_l.contains(&th) {
                    best_score = 55;
                    best_reason = "title";
                }
            } else if let Some(brand) = target_root.split('.').next().filter(|s| s.len() >= 3) {
                if title_l.contains(brand) {
                    best_score = 50;
                    best_reason = "title";
                }
            }
        }
    }

    if best_score == 0 {
        if let Some(app) = target_app.map(|s| s.trim().to_ascii_lowercase()).filter(|s| s.len() >= 2) {
            let is_browser = [
                "google chrome", "chrome", "safari", "arc", "microsoft edge",
                "brave browser", "firefox", "vivaldi", "opera", "chromium",
            ]
            .contains(&app.as_str());
            if !is_browser {
                let title_l = item.title.to_ascii_lowercase();
                let host_l = item.host.to_ascii_lowercase();
                if title_l.contains(&app) || host_l.contains(&app) {
                    best_score = 45;
                    best_reason = "app";
                }
            }
        }
    }

    (best_score, best_reason)
}

pub fn rank_items_for_context(
    items: &[ItemSummary],
    target: Option<&TargetAppContext>,
) -> Vec<QuickFillItem> {
    let target_url = target.and_then(|t| t.page_url.as_deref());
    let target_host = target.and_then(|t| t.page_host.as_deref());
    let target_app = target.map(|t| t.app_name.as_str());

    let mut ranked: Vec<QuickFillItem> = items
        .iter()
        .filter(|it| it.deleted_at.is_none())
        .map(|it| {
            let (score, reason) = score_item(it, target_url, target_host, target_app);
            QuickFillItem {
                id: it.id.clone(),
                title: it.title.clone(),
                username: it.username.clone(),
                host: it.host.clone(),
                has_password: it.has_password,
                has_totp: it.has_totp,
                favorite: it.favorite,
                tags: it.tags.clone(),
                match_score: score,
                match_reason: reason.to_string(),
            }
        })
        .collect();

    ranked.sort_by(|a, b| {
        b.match_score
            .cmp(&a.match_score)
            .then_with(|| b.favorite.cmp(&a.favorite))
            .then_with(|| a.title.to_lowercase().cmp(&b.title.to_lowercase()))
    });
    ranked
}

// ==================== macOS Accessibility, Frontmost Context & CGEvent Auto-Type ====================

#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
mod mac {
    use super::*;
    use std::ffi::c_void;
    use std::process::Command;

    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        fn AXIsProcessTrusted() -> bool;
        fn AXIsProcessTrustedWithOptions(options: *const c_void) -> bool;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        static kCFBooleanTrue: *const c_void;
        static kCFTypeDictionaryKeyCallBacks: c_void;
        static kCFTypeDictionaryValueCallBacks: c_void;
        fn CFStringCreateWithCString(
            alloc: *const c_void,
            c_str: *const std::os::raw::c_char,
            encoding: u32,
        ) -> *const c_void;
        fn CFDictionaryCreate(
            allocator: *const c_void,
            keys: *const *const c_void,
            values: *const *const c_void,
            num_values: isize,
            key_callbacks: *const c_void,
            value_callbacks: *const c_void,
        ) -> *const c_void;
        fn CFRelease(cf: *const c_void);
    }

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventCreateKeyboardEvent(
            source: *const c_void,
            virtual_key: u16,
            key_down: bool,
        ) -> *mut c_void;
        fn CGEventKeyboardSetUnicodeString(
            event: *mut c_void,
            string_length: usize,
            unicode_string: *const u16,
        );
        fn CGEventSetFlags(event: *mut c_void, flags: u64);
        fn CGEventPost(tap: u32, event: *mut c_void);
        fn CGWindowListCopyWindowInfo(option: u32, relative_to_window: u32) -> *const c_void;
    }

    const K_CF_STRING_ENCODING_UTF8: u32 = 0x0800_0100;
    const K_CG_HID_EVENT_TAP: u32 = 0;
    const KEYCODE_TAB: u16 = 0x30;
    const KEYCODE_RETURN: u16 = 0x24;

    pub fn is_accessibility_trusted() -> bool {
        unsafe { AXIsProcessTrusted() }
    }

    pub fn request_accessibility_permission() -> bool {
        let trusted = unsafe {
            let key = CFStringCreateWithCString(
                std::ptr::null(),
                b"AXTrustedCheckOptionPrompt\0".as_ptr() as *const std::os::raw::c_char,
                K_CF_STRING_ENCODING_UTF8,
            );
            let keys = [key];
            let values = [kCFBooleanTrue];
            let dict = CFDictionaryCreate(
                std::ptr::null(),
                keys.as_ptr(),
                values.as_ptr(),
                1,
                &kCFTypeDictionaryKeyCallBacks as *const c_void,
                &kCFTypeDictionaryValueCallBacks as *const c_void,
            );
            let ok = AXIsProcessTrustedWithOptions(dict);
            if !dict.is_null() {
                CFRelease(dict);
            }
            if !key.is_null() {
                CFRelease(key);
            }
            ok
        };
        if !trusted {
            let _ = Command::new("open")
                .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")
                .spawn();
        }
        trusted
    }

    pub fn capture_frontmost_app() -> Option<TargetAppContext> {
        use cocoa::base::{id, nil};
        use objc::{class, msg_send, sel, sel_impl};

        let (pid, bundle_id, app_name) = unsafe {
            let ws: id = msg_send![class!(NSWorkspace), sharedWorkspace];
            if ws == nil {
                return None;
            }
            let app: id = msg_send![ws, frontmostApplication];
            if app == nil {
                return None;
            }
            let pid: i32 = msg_send![app, processIdentifier];
            let bundle_ns: id = msg_send![app, bundleIdentifier];
            let name_ns: id = msg_send![app, localizedName];
            let bundle_id = nsstring_to_string(bundle_ns);
            let app_name = nsstring_to_string(name_ns);
            (pid, bundle_id, app_name)
        };

        if pid <= 0 || pid == std::process::id() as i32 {
            return None;
        }

        let page_url = fetch_browser_active_url(&bundle_id);
        let page_host = page_url.as_deref().and_then(normalize_host);

        Some(TargetAppContext {
            pid,
            bundle_id,
            app_name,
            page_url,
            page_host,
        })
    }

    unsafe fn nsstring_to_string(ns: cocoa::base::id) -> String {
        use cocoa::base::nil;
        use objc::{msg_send, sel, sel_impl};
        if ns == nil {
            return String::new();
        }
        let ptr: *const std::os::raw::c_char = msg_send![ns, UTF8String];
        if ptr.is_null() {
            return String::new();
        }
        std::ffi::CStr::from_ptr(ptr).to_string_lossy().into_owned()
    }

    fn fetch_browser_active_url(bundle_id: &str) -> Option<String> {
        let script = match bundle_id {
            "com.apple.Safari" | "com.apple.SafariTechnologyPreview" => {
                format!(
                    r#"tell application id "{bundle_id}" to if (count of documents) > 0 then get URL of front document"#
                )
            }
            "com.google.Chrome"
            | "com.google.Chrome.canary"
            | "com.google.Chrome.beta"
            | "company.thebrowser.Browser"
            | "com.microsoft.edgemac"
            | "com.brave.Browser"
            | "com.vivaldi.Vivaldi"
            | "com.operasoftware.Opera"
            | "org.chromium.Chromium"
            | "ai.perplexity.comet"
            | "com.openai.atlas" => {
                format!(
                    r#"tell application id "{bundle_id}" to if (count of windows) > 0 then get URL of active tab of front window"#
                )
            }
            _ => return None,
        };

        let mut child = Command::new("/usr/bin/osascript")
            .arg("-e")
            .arg(&script)
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::null())
            .spawn()
            .ok()?;

        let deadline = Instant::now() + Duration::from_millis(320);
        loop {
            match child.try_wait() {
                Ok(Some(status)) => {
                    if !status.success() {
                        return None;
                    }
                    let mut out = String::new();
                    if let Some(mut stdout) = child.stdout.take() {
                        let _ = std::io::Read::read_to_string(&mut stdout, &mut out);
                    }
                    let trimmed = out.trim();
                    if trimmed.is_empty() || trimmed == "missing value" {
                        return None;
                    }
                    return Some(trimmed.to_string());
                }
                Ok(None) => {
                    if Instant::now() >= deadline {
                        let _ = child.kill();
                        let _ = child.wait();
                        return None;
                    }
                    std::thread::sleep(Duration::from_millis(12));
                }
                Err(_) => return None,
            }
        }
    }

    pub fn activate_pid(pid: i32) -> bool {
        if pid <= 0 || pid == std::process::id() as i32 {
            return false;
        }
        use cocoa::base::{id, nil, BOOL, NO};
        use objc::{class, msg_send, sel, sel_impl};
        unsafe {
            let app: id = msg_send![
                class!(NSRunningApplication),
                runningApplicationWithProcessIdentifier: pid
            ];
            if app == nil {
                return false;
            }
            // NSApplicationActivateIgnoringOtherApps = 1 << 1
            let ok: BOOL = msg_send![app, activateWithOptions: 2_u64];
            ok != NO
        }
    }

    fn post_unicode_units(units: &[u16]) {
        unsafe {
            let down = CGEventCreateKeyboardEvent(std::ptr::null(), 0, true);
            if !down.is_null() {
                CGEventSetFlags(down, 0);
                CGEventKeyboardSetUnicodeString(down, units.len(), units.as_ptr());
                CGEventPost(K_CG_HID_EVENT_TAP, down);
                CFRelease(down as *const c_void);
            }
            let up = CGEventCreateKeyboardEvent(std::ptr::null(), 0, false);
            if !up.is_null() {
                CGEventSetFlags(up, 0);
                CGEventKeyboardSetUnicodeString(up, units.len(), units.as_ptr());
                CGEventPost(K_CG_HID_EVENT_TAP, up);
                CFRelease(up as *const c_void);
            }
        }
    }

    fn post_keycode(keycode: u16) {
        unsafe {
            let down = CGEventCreateKeyboardEvent(std::ptr::null(), keycode, true);
            if !down.is_null() {
                CGEventSetFlags(down, 0);
                CGEventPost(K_CG_HID_EVENT_TAP, down);
                CFRelease(down as *const c_void);
            }
            let up = CGEventCreateKeyboardEvent(std::ptr::null(), keycode, false);
            if !up.is_null() {
                CGEventSetFlags(up, 0);
                CGEventPost(K_CG_HID_EVENT_TAP, up);
                CFRelease(up as *const c_void);
            }
        }
    }

    pub fn type_unicode_text(text: &str) {
        let mut buf = [0u16; 2];
        for ch in text.chars() {
            if ch == '\n' || ch == '\r' {
                post_keycode(KEYCODE_RETURN);
            } else if ch == '\t' {
                post_keycode(KEYCODE_TAB);
            } else {
                let encoded = ch.encode_utf16(&mut buf);
                post_unicode_units(encoded);
            }
            std::thread::sleep(Duration::from_millis(4));
        }
    }

    pub fn press_tab() {
        post_keycode(KEYCODE_TAB);
    }

    pub fn press_return() {
        post_keycode(KEYCODE_RETURN);
    }

    pub unsafe fn find_wkwebview_in(view: cocoa::base::id) -> cocoa::base::id {
        use cocoa::base::{id, nil, BOOL, NO};
        use objc::{class, msg_send, sel, sel_impl};

        if view == nil {
            return nil;
        }
        let wk_cls = class!(WKWebView);
        let is_wk: BOOL = msg_send![view, isKindOfClass: wk_cls];
        if is_wk != NO {
            return view;
        }
        let subviews: id = msg_send![view, subviews];
        if subviews == nil {
            return nil;
        }
        let count: usize = msg_send![subviews, count];
        for i in 0..count {
            let sub: id = msg_send![subviews, objectAtIndex: i];
            let found = find_wkwebview_in(sub);
            if found != nil {
                return found;
            }
        }
        nil
    }

    pub fn frontmost_pid() -> i32 {
        use cocoa::base::{id, nil};
        use objc::{class, msg_send, sel, sel_impl};
        unsafe {
            let ws: id = msg_send![class!(NSWorkspace), sharedWorkspace];
            if ws == nil {
                return 0;
            }
            let app: id = msg_send![ws, frontmostApplication];
            if app == nil {
                return 0;
            }
            msg_send![app, processIdentifier]
        }
    }

    /// Resolves the Chrome/Chromium browser PID reliably (never accidentally returning Racoon's own PID).
    pub fn resolve_browser_pid() -> i32 {
        let my_pid = std::process::id() as i32;
        let fpid = frontmost_pid();
        if fpid > 0 && fpid != my_pid {
            return fpid;
        }
        use cocoa::base::{id, nil};
        use cocoa::foundation::NSString;
        use objc::{class, msg_send, sel, sel_impl};
        let bundles = [
            "com.google.Chrome",
            "com.google.Chrome.canary",
            "com.google.Chrome.beta",
            "company.thebrowser.Browser",
            "com.microsoft.edgemac",
            "com.brave.Browser",
            "com.vivaldi.Vivaldi",
            "org.chromium.Chromium",
            "ai.perplexity.comet",
            "com.openai.atlas",
        ];
        unsafe {
            for bid in bundles {
                let ns_bid = NSString::alloc(nil).init_str(bid);
                let apps: id = msg_send![
                    class!(NSRunningApplication),
                    runningApplicationsWithBundleIdentifier: ns_bid
                ];
                let _: () = msg_send![ns_bid, release];
                if apps != nil {
                    let count: usize = msg_send![apps, count];
                    if count > 0 {
                        let app: id = msg_send![apps, objectAtIndex: 0usize];
                        if app != nil {
                            let pid: i32 = msg_send![app, processIdentifier];
                            if pid > 0 && pid != my_pid {
                                return pid;
                            }
                        }
                    }
                }
            }
        }
        0
    }

    /// Returns true iff the given app PID is alive, not hidden (Cmd+H), and has at least one
    /// normal layer-0 window visible on the active macOS Space (not minimized / closed / on another Space).
    pub fn pid_has_onscreen_window(pid: i32) -> bool {
        if pid <= 0 {
            return false;
        }
        use cocoa::base::{id, nil, BOOL, NO};
        use cocoa::foundation::NSString;
        use objc::{class, msg_send, sel, sel_impl};
        unsafe {
            let app: id = msg_send![
                class!(NSRunningApplication),
                runningApplicationWithProcessIdentifier: pid
            ];
            if app == nil {
                return false;
            }
            let terminated: BOOL = msg_send![app, isTerminated];
            let hidden: BOOL = msg_send![app, isHidden];
            if terminated != NO || hidden != NO {
                return false;
            }

            // kCGWindowListOptionOnScreenOnly (1 << 0) | kCGWindowListExcludeDesktopElements (1 << 4)
            let list = CGWindowListCopyWindowInfo((1 << 0) | (1 << 4), 0) as id;
            if list == nil {
                return true;
            }
            let k_pid = NSString::alloc(nil).init_str("kCGWindowOwnerPID");
            let k_layer = NSString::alloc(nil).init_str("kCGWindowLayer");
            let count: usize = msg_send![list, count];
            let mut found = false;
            for i in 0..count {
                let dict: id = msg_send![list, objectAtIndex: i];
                if dict == nil {
                    continue;
                }
                let owner_num: id = msg_send![dict, objectForKey: k_pid];
                if owner_num == nil {
                    continue;
                }
                let owner_pid: i32 = msg_send![owner_num, intValue];
                if owner_pid != pid {
                    continue;
                }
                let layer_num: id = msg_send![dict, objectForKey: k_layer];
                let layer: i32 = if layer_num != nil {
                    msg_send![layer_num, intValue]
                } else {
                    0
                };
                if layer == 0 {
                    found = true;
                    break;
                }
            }
            let _: () = msg_send![k_pid, release];
            let _: () = msg_send![k_layer, release];
            CFRelease(list as *const c_void);
            found
        }
    }

    pub fn capture_mouse_topdown_and_primary_height() -> Option<(f64, f64, f64)> {
        use cocoa::base::{id, nil};
        use cocoa::foundation::{NSPoint, NSRect};
        use objc::{class, msg_send, sel, sel_impl};
        unsafe {
            let screens: id = msg_send![class!(NSScreen), screens];
            if screens == nil {
                return None;
            }
            let count: usize = msg_send![screens, count];
            if count == 0 {
                return None;
            }
            let primary: id = msg_send![screens, objectAtIndex: 0usize];
            let pframe: NSRect = msg_send![primary, frame];
            let primary_h = pframe.size.height;
            let mouse_loc: NSPoint = msg_send![class!(NSEvent), mouseLocation];
            Some((mouse_loc.x, primary_h - mouse_loc.y, primary_h))
        }
    }

    unsafe fn with_no_ca_animation<F: FnOnce()>(f: F) {
        use cocoa::base::YES;
        use objc::runtime::Class;
        use objc::{msg_send, sel, sel_impl};
        if let Some(ca_tx) = Class::get("CATransaction") {
            let _: () = msg_send![ca_tx, begin];
            let _: () = msg_send![ca_tx, setDisableActions: YES];
            f();
            let _: () = msg_send![ca_tx, commit];
        } else {
            f();
        }
    }

    fn vibrancy_material_from_str(name: &str) -> window_vibrancy::NSVisualEffectMaterial {
        match name {
            "hud" => window_vibrancy::NSVisualEffectMaterial::HudWindow,
            "menu" => window_vibrancy::NSVisualEffectMaterial::Menu,
            "sidebar" => window_vibrancy::NSVisualEffectMaterial::Sidebar,
            "under_window" => window_vibrancy::NSVisualEffectMaterial::UnderWindowBackground,
            _ => window_vibrancy::NSVisualEffectMaterial::Popover,
        }
    }

    unsafe fn find_visual_effect_view(view: cocoa::base::id) -> cocoa::base::id {
        use cocoa::base::{id, nil, BOOL, NO};
        use objc::{class, msg_send, sel, sel_impl};
        if view == nil {
            return nil;
        }
        let vef_cls = class!(NSVisualEffectView);
        let is_vef: BOOL = msg_send![view, isKindOfClass: vef_cls];
        if is_vef != NO {
            return view;
        }
        let subviews: id = msg_send![view, subviews];
        if subviews == nil {
            return nil;
        }
        let count: usize = msg_send![subviews, count];
        for i in 0..count {
            let sub: id = msg_send![subviews, objectAtIndex: i];
            let found = find_visual_effect_view(sub);
            if found != nil {
                return found;
            }
        }
        nil
    }

    unsafe fn ensure_native_glass(
        win: &Window,
        ns_win: cocoa::base::id,
        applied: &AtomicBool,
        glass: &QuickFillGlassStyle,
    ) {
        use cocoa::base::{id, nil, NO, YES};
        use objc::{class, msg_send, sel, sel_impl};

        use cocoa::foundation::NSString;
        crate::controller::appearance::apply(win, glass.appearance == "vibrant_dark");

        let clear: id = msg_send![class!(NSColor), clearColor];
        let _: () = msg_send![ns_win, setOpaque: NO];
        let _: () = msg_send![ns_win, setBackgroundColor: clear];
        let _: () = msg_send![ns_win, setHasShadow: YES];
        let _: () = msg_send![ns_win, setMovableByWindowBackground: NO];

        // MoveToActiveSpace (1 << 1) | IgnoresCycle (1 << 6) | FullScreenAuxiliary (1 << 8):
        // Opens on the active Space (including over fullscreen Chrome), without sticking across Space swipes.
        let behavior: u64 = (1 << 1) | (1 << 6) | (1 << 8);
        let _: () = msg_send![ns_win, setCollectionBehavior: behavior];
        let _: () = msg_send![ns_win, setLevel: 3_i64];

        let radius = glass.corner_radius as f64;
        let content_view: id = msg_send![ns_win, contentView];
        if content_view != nil {
            let _: () = msg_send![content_view, setWantsLayer: YES];
            let layer: id = msg_send![content_view, layer];
            if layer != nil {
                let _: () = msg_send![layer, setCornerRadius: radius];
                let _: () = msg_send![layer, setMasksToBounds: YES];
                let curve = NSString::alloc(nil).init_str("continuous");
                let responds_curve: cocoa::base::BOOL =
                    msg_send![layer, respondsToSelector: sel!(setCornerCurve:)];
                if responds_curve != NO {
                    let _: () = msg_send![layer, setCornerCurve: curve];
                }
                let _: () = msg_send![curve, release];
            }
        }

        let mat = vibrancy_material_from_str(&glass.material);
        if !applied.swap(true, Ordering::SeqCst) {
            let _ = window_vibrancy::apply_vibrancy(
                win,
                mat,
                Some(window_vibrancy::NSVisualEffectState::Active),
                Some(radius),
            );
        } else {
            let vef = find_visual_effect_view(content_view);
            if vef != nil {
                let _: () = msg_send![vef, setMaterial: mat as u64];
                let _: () = msg_send![vef, setState: 1_u64];
                let _: () = msg_send![vef, setCornerRadius: radius];
            }
        }

        let webview = find_wkwebview_in(content_view);
        if webview != nil {
            let key = NSString::alloc(nil).init_str("drawsBackground");
            let val: id = msg_send![class!(NSNumber), numberWithBool: NO];
            let _: () = msg_send![webview, setValue: val forKey: key];
            let _: () = msg_send![key, release];
        }
        let _: () = msg_send![ns_win, invalidateShadow];
    }

    pub fn update_native_glass(window: &Window, glass: QuickFillGlassStyle) {
        let win = window.clone();
        let _ = window.run_on_main_thread(move || {
            use cocoa::base::id;
            let app_handle = win.app_handle();
            let qf = app_handle.state::<QuickFillState>();
            if let Ok(ns_win_ptr) = win.ns_window() {
                unsafe {
                    ensure_native_glass(&win, ns_win_ptr as id, &qf.vibrancy_applied, &glass);
                }
            }
        });
    }

    /// Toggles native window chrome during WebGL Genie mesh warp so there is ZERO rectangular
    /// NSVisualEffectView box or rectangular drop shadow while the curved Genie funnel plays,
    /// then atomically restores live macOS frosted glass + continuous squircle + shadow on landing!
    pub fn set_warp_mode(window: &Window, warping: bool, alpha: f64, activate: bool) {
        let win = window.clone();
        let clamped_alpha = alpha.clamp(0.0, 1.0);
        let _ = window.run_on_main_thread(move || {
            use cocoa::base::{id, nil, NO, YES};
            use objc::{class, msg_send, sel, sel_impl};
            let glass = load_config().glass;
            if let Ok(ns_win_ptr) = win.ns_window() {
                unsafe {
                    let ns_win = ns_win_ptr as id;
                    let content_view: id = msg_send![ns_win, contentView];
                    with_no_ca_animation(|| {
                        if content_view != nil {
                            let vef = find_visual_effect_view(content_view);
                            if vef != nil {
                                let _: () = msg_send![vef, setHidden: if warping { YES } else { NO }];
                            }
                            let layer: id = msg_send![content_view, layer];
                            if layer != nil {
                                if warping {
                                    let _: () = msg_send![layer, setCornerRadius: 0.0_f64];
                                    let _: () = msg_send![layer, setMasksToBounds: NO];
                                } else {
                                    let _: () = msg_send![layer, setCornerRadius: glass.corner_radius as f64];
                                    let _: () = msg_send![layer, setMasksToBounds: YES];
                                }
                            }
                        }
                        let _: () = msg_send![ns_win, setHasShadow: if warping { NO } else { YES }];
                        let _: () = msg_send![ns_win, setAlphaValue: clamped_alpha];
                        let _: () = msg_send![ns_win, invalidateShadow];
                    });

                    if activate && clamped_alpha >= 0.5 {
                        let cur_app: id = msg_send![class!(NSRunningApplication), currentApplication];
                        if cur_app != nil {
                            let _: cocoa::base::BOOL = msg_send![cur_app, activateWithOptions: 2_u64];
                        }
                        let _: () = msg_send![ns_win, makeKeyAndOrderFront: nil];
                    }
                }
            }
            if activate && clamped_alpha >= 0.5 {
                let _ = win.show();
                let _ = win.set_focus();
            }
        });
    }

    /// Captures a crisp 2x Retina transparent PNG snapshot of the Quick-Fill WKWebView
    /// using Apple's public `WKWebView.takeSnapshotWithConfiguration:completionHandler:` API.
    pub fn capture_webview_snapshot(
        window: &Window,
    ) -> tokio::sync::oneshot::Receiver<Result<String, String>> {
        use base64::Engine as _;
        let (tx, rx) = tokio::sync::oneshot::channel();
        let tx_arc = std::sync::Arc::new(std::sync::Mutex::new(Some(tx)));
        let tx_fail = tx_arc.clone();
        let win = window.clone();

        let dispatch = window.run_on_main_thread(move || {
            use block::ConcreteBlock;
            use cocoa::base::{id, nil};
            use cocoa::foundation::NSAutoreleasePool;
            use objc::{class, msg_send, sel, sel_impl};

            let send_err = |msg: &str| {
                if let Some(ch) = tx_arc.lock().unwrap_or_else(|p| p.into_inner()).take() {
                    let _ = ch.send(Err(msg.to_string()));
                }
            };

            let Ok(ns_win_ptr) = win.ns_window() else {
                send_err("no ns_window");
                return;
            };
            unsafe {
                let ns_win = ns_win_ptr as id;
                let content_view: id = msg_send![ns_win, contentView];
                let webview = find_wkwebview_in(content_view);
                if webview == nil {
                    send_err("no wkwebview");
                    return;
                }
                let tx_cb = tx_arc.clone();
                let handler = ConcreteBlock::new(move |image: id, _err: id| {
                    let res = (|| -> Result<String, String> {
                        if image == nil {
                            return Err("snapshot returned nil".to_string());
                        }
                        let pool = NSAutoreleasePool::new(nil);
                        let tiff: id = msg_send![image, TIFFRepresentation];
                        if tiff == nil {
                            let _: () = msg_send![pool, drain];
                            return Err("TIFFRepresentation nil".to_string());
                        }
                        let rep: id = msg_send![class!(NSBitmapImageRep), imageRepWithData: tiff];
                        if rep == nil {
                            let _: () = msg_send![pool, drain];
                            return Err("NSBitmapImageRep nil".to_string());
                        }
                        let props: id = msg_send![class!(NSDictionary), dictionary];
                        // NSBitmapImageFileTypePNG = 4
                        let png_data: id = msg_send![rep, representationUsingType: 4_u64 properties: props];
                        if png_data == nil {
                            let _: () = msg_send![pool, drain];
                            return Err("PNG encode failed".to_string());
                        }
                        let len: usize = msg_send![png_data, length];
                        let ptr: *const u8 = msg_send![png_data, bytes];
                        if len == 0 || ptr.is_null() {
                            let _: () = msg_send![pool, drain];
                            return Err("empty PNG".to_string());
                        }
                        let bytes = std::slice::from_raw_parts(ptr, len);
                        let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
                        let _: () = msg_send![pool, drain];
                        Ok(format!("data:image/png;base64,{encoded}"))
                    })();
                    if let Some(ch) = tx_cb.lock().unwrap_or_else(|p| p.into_inner()).take() {
                        let _ = ch.send(res);
                    }
                })
                .copy();

                let _: () = msg_send![webview, takeSnapshotWithConfiguration: nil completionHandler: &*handler];
            }
        });

        if dispatch.is_err() {
            if let Some(ch) = tx_fail.lock().unwrap_or_else(|p| p.into_inner()).take() {
                let _ = ch.send(Err("main thread dispatch failed".to_string()));
            }
        }
        rx
    }

    unsafe fn primary_screen_height(screens: cocoa::base::id) -> f64 {
        use cocoa::base::{id, nil};
        use cocoa::foundation::NSRect;
        use objc::{msg_send, sel, sel_impl};
        if screens != nil {
            let count: usize = msg_send![screens, count];
            if count > 0 {
                let p: id = msg_send![screens, objectAtIndex: 0usize];
                let pf: NSRect = msg_send![p, frame];
                return pf.size.height;
            }
        }
        900.0
    }

    pub fn configure_and_show_spotlight(
        window: &Window,
        vibrancy_applied: &AtomicBool,
        anchor: Option<AnchorCalibration>,
        width: f64,
        height: f64,
        activate: bool,
        start_hidden_for_anim: bool,
    ) {
        let win = window.clone();
        let _ = vibrancy_applied;
        let _ = window.run_on_main_thread(move || {
            use cocoa::base::{id, nil, NO, YES};
            use cocoa::foundation::{NSPoint, NSRect, NSSize};
            use objc::{class, msg_send, sel, sel_impl};

            let app_handle = win.app_handle();
            let qf = app_handle.state::<QuickFillState>();
            let glass = load_config().glass;
            if let Ok(ns_win_ptr) = win.ns_window() {
                unsafe {
                    let ns_win = ns_win_ptr as id;
                    ensure_native_glass(&win, ns_win, &qf.vibrancy_applied, &glass);

                    let screens: id = msg_send![class!(NSScreen), screens];
                    let primary_h = primary_screen_height(screens);

                    let (next_rect, anchor_u, from_top) = if let Some(a) = anchor {
                        let input_appkit_left = a.input_left;
                        let input_appkit_top = primary_h - a.input_top;
                        let input_appkit_bottom = primary_h - (a.input_top + a.input_height);

                        let mut target_screen: id = msg_send![class!(NSScreen), mainScreen];
                        if screens != nil {
                            let count: usize = msg_send![screens, count];
                            for i in 0..count {
                                let s: id = msg_send![screens, objectAtIndex: i];
                                let sf: NSRect = msg_send![s, frame];
                                if input_appkit_left >= sf.origin.x
                                    && input_appkit_left <= sf.origin.x + sf.size.width
                                    && input_appkit_bottom >= sf.origin.y
                                    && input_appkit_bottom <= sf.origin.y + sf.size.height
                                {
                                    target_screen = s;
                                    break;
                                }
                            }
                        }
                        let (rx, ry, placed_below) = if target_screen != nil {
                            let vf: NSRect = msg_send![target_screen, visibleFrame];
                            let x = input_appkit_left
                                .max(vf.origin.x + 8.0)
                                .min((vf.origin.x + vf.size.width - width - 8.0).max(vf.origin.x + 8.0));
                            let y_below = input_appkit_bottom - 6.0 - height;
                            if y_below >= vf.origin.y + 8.0 {
                                (x.round(), y_below.round(), true)
                            } else {
                                let y_above = (input_appkit_top + 6.0)
                                    .min((vf.origin.y + vf.size.height - height - 8.0).max(vf.origin.y + 8.0));
                                (x.round(), y_above.round(), false)
                            }
                        } else {
                            (input_appkit_left.round(), (input_appkit_bottom - 6.0 - height).round(), true)
                        };
                        let u = if width > 1.0 {
                            ((a.badge_x - rx) / width).clamp(0.08, 0.92)
                        } else {
                            0.88
                        };
                        (
                            NSRect::new(NSPoint::new(rx, ry), NSSize::new(width, height)),
                            u,
                            placed_below,
                        )
                    } else {
                        // Centered upper-middle Spotlight position on the cursor's screen.
                        let mouse_loc: NSPoint = msg_send![class!(NSEvent), mouseLocation];
                        let mut target_screen: id = msg_send![class!(NSScreen), mainScreen];
                        if screens != nil {
                            let count: usize = msg_send![screens, count];
                            for i in 0..count {
                                let s: id = msg_send![screens, objectAtIndex: i];
                                let sf: NSRect = msg_send![s, frame];
                                if mouse_loc.x >= sf.origin.x
                                    && mouse_loc.x <= sf.origin.x + sf.size.width
                                    && mouse_loc.y >= sf.origin.y
                                    && mouse_loc.y <= sf.origin.y + sf.size.height
                                {
                                    target_screen = s;
                                    break;
                                }
                            }
                        }
                        let rect = if target_screen != nil {
                            let vf: NSRect = msg_send![target_screen, visibleFrame];
                            let x = vf.origin.x + ((vf.size.width - width) / 2.0).round();
                            let top_margin = (vf.size.height * 0.19).round();
                            let y = (vf.origin.y + vf.size.height - height - top_margin)
                                .max(vf.origin.y + 32.0);
                            NSRect::new(NSPoint::new(x, y), NSSize::new(width, height))
                        } else {
                            NSRect::new(NSPoint::new(200.0, 400.0), NSSize::new(width, height))
                        };
                        (rect, 0.50, true)
                    };

                    qf.set_anchor_meta(anchor_u, from_top);

                    with_no_ca_animation(|| {
                        let content_view: id = msg_send![ns_win, contentView];
                        if content_view != nil {
                            let vef = find_visual_effect_view(content_view);
                            if vef != nil {
                                let _: () = msg_send![vef, setHidden: NO];
                            }
                        }
                        let _: () = msg_send![ns_win, setFrame: next_rect display: YES];
                        let _: () = msg_send![ns_win, setHasShadow: if start_hidden_for_anim { NO } else { YES }];
                        // 0.001 alpha keeps the window invisible to the eye while composited for crisp WKWebView snapshot.
                        let _: () = msg_send![ns_win, setAlphaValue: if start_hidden_for_anim { 0.001_f64 } else { 1.0_f64 }];
                        let _: () = msg_send![ns_win, invalidateShadow];
                    });

                    // When starting hidden (alpha 0.001) for Genie snapshot prep, do NOT activate yet:
                    // macOS refuses to make a near-invisible window key (which would activate MAIN instead).
                    // Activation happens cleanly in set_warp_mode the instant alpha becomes 1.0!
                    if activate && !start_hidden_for_anim {
                        // Activate ONLY this glass panel (do NOT pull MAIN window to front!).
                        let cur_app: id = msg_send![class!(NSRunningApplication), currentApplication];
                        if cur_app != nil {
                            let _: cocoa::base::BOOL = msg_send![cur_app, activateWithOptions: 2_u64];
                        }
                        let _: () = msg_send![ns_win, makeKeyAndOrderFront: nil];
                    } else {
                        let _: () = msg_send![ns_win, orderFrontRegardless];
                    }
                }
            }
            if activate && !start_hidden_for_anim {
                let _ = win.show();
                let _ = win.set_focus();
            } else {
                let _ = win.show();
            }
        });
    }

    pub fn resize_keeping_anchor(window: &Window, anchor: Option<AnchorCalibration>, width: f64, height: f64) {
        let win = window.clone();
        let _ = window.run_on_main_thread(move || {
            use cocoa::base::{id, nil, YES};
            use cocoa::foundation::{NSPoint, NSRect, NSSize};
            use objc::{class, msg_send, sel, sel_impl};

            let app_handle = win.app_handle();
            let qf = app_handle.state::<QuickFillState>();
            if let Ok(ns_win_ptr) = win.ns_window() {
                unsafe {
                    let ns_win = ns_win_ptr as id;
                    let cur: NSRect = msg_send![ns_win, frame];
                    let next_rect = if let Some(a) = anchor {
                        let screens: id = msg_send![class!(NSScreen), screens];
                        let primary_h = primary_screen_height(screens);
                        let input_appkit_left = a.input_left;
                        let input_appkit_top = primary_h - a.input_top;
                        let input_appkit_bottom = primary_h - (a.input_top + a.input_height);

                        let mut target_screen: id = msg_send![class!(NSScreen), mainScreen];
                        if screens != nil {
                            let count: usize = msg_send![screens, count];
                            for i in 0..count {
                                let s: id = msg_send![screens, objectAtIndex: i];
                                let sf: NSRect = msg_send![s, frame];
                                if input_appkit_left >= sf.origin.x
                                    && input_appkit_left <= sf.origin.x + sf.size.width
                                    && input_appkit_bottom >= sf.origin.y
                                    && input_appkit_bottom <= sf.origin.y + sf.size.height
                                {
                                    target_screen = s;
                                    break;
                                }
                            }
                        }
                        if target_screen != nil {
                            let vf: NSRect = msg_send![target_screen, visibleFrame];
                            let x = input_appkit_left
                                .max(vf.origin.x + 8.0)
                                .min((vf.origin.x + vf.size.width - width - 8.0).max(vf.origin.x + 8.0));
                            let y_below = input_appkit_bottom - 6.0 - height;
                            let (y, placed_below) = if y_below >= vf.origin.y + 8.0 {
                                (y_below, true)
                            } else {
                                (
                                    (input_appkit_top + 6.0)
                                        .min((vf.origin.y + vf.size.height - height - 8.0).max(vf.origin.y + 8.0)),
                                    false,
                                )
                            };
                            let u = if width > 1.0 {
                                ((a.badge_x - x.round()) / width).clamp(0.08, 0.92)
                            } else {
                                0.88
                            };
                            qf.set_anchor_meta(u, placed_below);
                            NSRect::new(NSPoint::new(x.round(), y.round()), NSSize::new(width, height))
                        } else {
                            NSRect::new(
                                NSPoint::new(cur.origin.x, (cur.origin.y + cur.size.height - height).round()),
                                NSSize::new(width, height),
                            )
                        }
                    } else {
                        // Keep top edge pinned while height grows/shrinks.
                        let top = cur.origin.y + cur.size.height;
                        let x = cur.origin.x + ((cur.size.width - width) / 2.0).round();
                        NSRect::new(NSPoint::new(x, (top - height).round()), NSSize::new(width, height))
                    };

                    with_no_ca_animation(|| {
                        let _: () = msg_send![ns_win, setFrame: next_rect display: YES];
                        let _: () = msg_send![ns_win, invalidateShadow];
                    });
                }
            }
        });
    }

    pub fn hide_spotlight(window: &Window) {
        let win = window.clone();
        let _ = window.run_on_main_thread(move || {
            use cocoa::base::{id, nil, NO, YES};
            use objc::{msg_send, sel, sel_impl};
            let glass = load_config().glass;
            if let Ok(ns_win_ptr) = win.ns_window() {
                unsafe {
                    let ns_win = ns_win_ptr as id;
                    let content_view: id = msg_send![ns_win, contentView];
                    with_no_ca_animation(|| {
                        let _: () = msg_send![ns_win, orderOut: nil];
                        if content_view != nil {
                            let vef = find_visual_effect_view(content_view);
                            if vef != nil {
                                let _: () = msg_send![vef, setHidden: NO];
                            }
                            let layer: id = msg_send![content_view, layer];
                            if layer != nil {
                                let _: () = msg_send![layer, setCornerRadius: glass.corner_radius as f64];
                                let _: () = msg_send![layer, setMasksToBounds: YES];
                            }
                        }
                        let _: () = msg_send![ns_win, setHasShadow: YES];
                        let _: () = msg_send![ns_win, setAlphaValue: 1.0_f64];
                    });
                }
            }
            let _ = win.hide();
        });
    }
}

#[cfg(not(target_os = "macos"))]
mod mac {
    use super::*;
    pub fn is_accessibility_trusted() -> bool { false }
    pub fn request_accessibility_permission() -> bool { false }
    pub fn capture_frontmost_app() -> Option<TargetAppContext> { None }
    pub fn frontmost_pid() -> i32 { 0 }
    pub fn resolve_browser_pid() -> i32 { 0 }
    pub fn pid_has_onscreen_window(_pid: i32) -> bool { true }
    pub fn capture_mouse_topdown_and_primary_height() -> Option<(f64, f64, f64)> { None }
    pub fn activate_pid(_pid: i32) -> bool { false }
    pub fn type_unicode_text(_text: &str) {}
    pub fn press_tab() {}
    pub fn press_return() {}
    pub fn set_warp_mode(_window: &Window, _warping: bool, _alpha: f64, _activate: bool) {}
    pub fn capture_webview_snapshot(
        _window: &Window,
    ) -> tokio::sync::oneshot::Receiver<Result<String, String>> {
        let (tx, rx) = tokio::sync::oneshot::channel();
        let _ = tx.send(Err("unsupported".to_string()));
        rx
    }
    pub fn configure_and_show_spotlight(
        window: &Window,
        _vibrancy_applied: &AtomicBool,
        _anchor: Option<AnchorCalibration>,
        _width: f64,
        _height: f64,
        activate: bool,
        _start_hidden_for_anim: bool,
    ) {
        if activate {
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
    pub fn update_native_glass(_window: &Window, _glass: QuickFillGlassStyle) {}
    pub fn resize_keeping_anchor(_window: &Window, _anchor: Option<AnchorCalibration>, _width: f64, _height: f64) {}
    pub fn hide_spotlight(window: &Window) {
        let _ = window.hide();
    }
}

pub fn is_accessibility_trusted() -> bool {
    mac::is_accessibility_trusted()
}

pub fn request_accessibility_permission() -> bool {
    mac::request_accessibility_permission()
}

pub fn set_window_warp_mode(app: &AppHandle, warping: bool, alpha: f64, activate: bool) {
    let state = app.state::<QuickFillState>();
    state.warping.store(warping, Ordering::SeqCst);
    if alpha >= 0.5 {
        state
            .revealed_seq
            .store(state.current_session_seq(), Ordering::SeqCst);
        if activate {
            state.mark_opened();
        }
    }
    if let Some(win) = app.get_window(QUICK_FILL_WINDOW_LABEL) {
        let should_activate = activate && !state.preview_pinned.load(Ordering::SeqCst);
        mac::set_warp_mode(&win, warping, alpha, should_activate);
    }
}

pub async fn capture_window_snapshot(app: &AppHandle) -> Result<String, String> {
    let Some(win) = app.get_window(QUICK_FILL_WINDOW_LABEL) else {
        return Err(crate::tr!("窗口未创建", "視窗尚未建立", "Window not created").to_string());
    };
    let rx = mac::capture_webview_snapshot(&win);
    match tokio::time::timeout(Duration::from_millis(260), rx).await {
        Ok(Ok(res)) => res,
        Ok(Err(_)) => Err(crate::tr!(
            "快照通道已关闭",
            "快照通道已關閉",
            "Snapshot channel closed"
        )
        .to_string()),
        Err(_) => Err(crate::tr!("快照超时", "快照逾時", "Snapshot timed out").to_string()),
    }
}

fn spawn_open_alpha_failsafe(app: &AppHandle, seq: u64) {
    let app_clone = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(650)).await;
        let state = app_clone.state::<QuickFillState>();
        if state.current_session_seq() != seq {
            return;
        }
        if state.revealed_seq.load(Ordering::SeqCst) == seq {
            return;
        }
        if let Some(win) = app_clone.get_window(QUICK_FILL_WINDOW_LABEL) {
            if win.is_visible().unwrap_or(false) {
                state.revealed_seq.store(seq, Ordering::SeqCst);
                state.warping.store(false, Ordering::SeqCst);
                let activate = !state.preview_pinned.load(Ordering::SeqCst);
                if activate {
                    state.mark_opened();
                }
                mac::set_warp_mode(&win, false, 1.0, activate);
            }
        }
    });
}

fn hide_quick_fill_window_immediate(app: &AppHandle, restore_pid: Option<i32>) {
    let state = app.state::<QuickFillState>();
    let _ = state.next_session_seq();
    state.closing_seq.fetch_add(1, Ordering::SeqCst);
    state.warping.store(false, Ordering::SeqCst);
    state.preview_pinned.store(false, Ordering::SeqCst);
    let _ = state.pending_restore_pid.lock().unwrap_or_else(|p| p.into_inner()).take();
    let browser_pid = state.cancel_pending_pick(None);
    if let Some(win) = app.get_window(QUICK_FILL_WINDOW_LABEL) {
        mac::hide_spotlight(&win);
    }
    let pid_to_restore = restore_pid
        .filter(|p| *p > 0)
        .or_else(|| browser_pid.filter(|p| *p > 0));
    if let Some(pid) = pid_to_restore {
        mac::activate_pid(pid);
    }
}

fn request_animated_close(app: &AppHandle, restore_pid: Option<i32>, reason: &str) {
    let state = app.state::<QuickFillState>();
    let glass = load_config().glass;
    let Some(win) = app.get_window(QUICK_FILL_WINDOW_LABEL) else {
        hide_quick_fill_window_immediate(app, restore_pid);
        return;
    };
    if glass.animation == "none" || !win.is_visible().unwrap_or(false) {
        hide_quick_fill_window_immediate(app, restore_pid);
        return;
    }

    // Stop lifecycle watchdog immediately so it won't interfere during the 220ms suction animation.
    let _ = state.next_session_seq();
    let close_seq = state.closing_seq.fetch_add(1, Ordering::SeqCst) + 1;
    state.preview_pinned.store(false, Ordering::SeqCst);
    {
        let mut guard = state.pending_restore_pid.lock().unwrap_or_else(|p| p.into_inner());
        *guard = restore_pid.filter(|p| *p > 0);
    }

    // Restore focus to Chrome immediately on fill/dismiss so user typing/fill isn't delayed,
    // while our floating glass window smoothly sucks back into the blue lock badge!
    if let Some(pid) = restore_pid.filter(|p| *p > 0) {
        mac::activate_pid(pid);
    }

    let (anchor_u, from_top) = state.get_anchor_meta();
    let close_ms = ((glass.anim_duration_ms as f64) * 0.72).round().clamp(140.0, 360.0) as u16;
    let _ = win.emit(
        EVENT_QUICK_FILL_CLOSING,
        serde_json::json!({
            "close_seq": close_seq,
            "reason": reason,
            "animation": glass.animation,
            "duration_ms": close_ms,
            "warp_strength": glass.warp_strength,
            "anchor_u": anchor_u,
            "from_top": from_top,
        }),
    );

    // Failsafe timeout: guarantee the window hides even if WebView fails to call finish_animated_close.
    let app_clone = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(close_ms as u64 + 260)).await;
        finish_animated_close(&app_clone, close_seq);
    });
}

pub fn finish_animated_close(app: &AppHandle, close_seq: u64) {
    let state = app.state::<QuickFillState>();
    if state.closing_seq.load(Ordering::SeqCst) != close_seq {
        return;
    }
    // Bump closing_seq so failsafe won't run twice.
    state.closing_seq.fetch_add(1, Ordering::SeqCst);
    state.warping.store(false, Ordering::SeqCst);
    let _ = state.pending_restore_pid.lock().unwrap_or_else(|p| p.into_inner()).take();
    if let Some(win) = app.get_window(QUICK_FILL_WINDOW_LABEL) {
        mac::hide_spotlight(&win);
    }
}

pub fn hide_quick_fill_window(app: &AppHandle, restore_previous_app: bool) {
    let state = app.state::<QuickFillState>();
    let browser_pid = state.cancel_pending_pick(None);
    let restore_pid = if restore_previous_app {
        browser_pid
            .filter(|p| *p > 0)
            .or_else(|| state.get_target().map(|t| t.pid).filter(|p| *p > 0))
    } else {
        None
    };
    request_animated_close(app, restore_pid, "dismiss");
}

pub fn dismiss_browser_pick_by_id(app: &AppHandle, pick_id: &str) {
    let state = app.state::<QuickFillState>();
    if state.cancel_pending_pick(Some(pick_id)).is_some() {
        request_animated_close(app, None, "browser_dismiss");
    }
}

pub fn update_browser_pick_anchor(
    app: &AppHandle,
    pick_id: &str,
    screen_x: f64,
    screen_y: f64,
    left: f64,
    top: f64,
    width: f64,
    height: f64,
    visible: bool,
    page_focused: Option<bool>,
) {
    if !visible {
        dismiss_browser_pick_by_id(app, pick_id);
        return;
    }
    let state = app.state::<QuickFillState>();
    if let Some(anchor) = state.update_browser_anchor(
        pick_id,
        screen_x,
        screen_y,
        left,
        top,
        width,
        height,
        page_focused,
    ) {
        if width > 0.0 && height > 0.0 {
            let (pw, ph) = state.get_panel_size();
            if let Some(win) = app.get_window(QUICK_FILL_WINDOW_LABEL) {
                mac::resize_keeping_anchor(&win, Some(anchor), pw, ph);
            }
        }
    }
}

pub fn resize_quick_fill_window(app: &AppHandle, height: f64) {
    let state = app.state::<QuickFillState>();
    let compact = state.is_browser_mode() || state.preview_pinned.load(Ordering::SeqCst);
    let width = if compact { 356.0 } else { 540.0 };
    let clamped_h = height.clamp(124.0, if compact { 388.0 } else { 460.0 }).round();
    state.set_panel_size(width, clamped_h);
    let anchor = state.current_anchor();
    if let Some(win) = app.get_window(QUICK_FILL_WINDOW_LABEL) {
        mac::resize_keeping_anchor(&win, anchor, width, clamped_h);
    }
}

pub fn finish_browser_pick(
    app: &AppHandle,
    outcome: BrowserPickOutcome,
) {
    let state = app.state::<QuickFillState>();
    let browser_pid = state.resolve_pending_pick(outcome);
    // Credentials are already sent to Chrome over the oneshot channel above;
    // play reverse Genie suction back into the blue lock badge while restoring Chrome focus!
    request_animated_close(app, browser_pid.filter(|p| *p > 0), "fill");
}

/// Native macOS focus & Space watchdog: runs ONLY while a Quick-Fill session is open
/// and exits immediately once the window closes or a newer session begins (0% CPU when idle).
/// Guarantees the glass panel NEVER lingers when the user switches to another app, clicks
/// Racoon's main window, clicks Chrome's address bar / another Chrome window, hides/minimizes
/// Chrome, or swipes to another macOS Space — even if the panel had already lost focus while
/// Chrome was being resized/dragged.
fn spawn_lifecycle_watchdog(app: &AppHandle, seq: u64) {
    let app_clone = app.clone();
    tauri::async_runtime::spawn(async move {
        let my_pid = std::process::id() as i32;
        let mut chrome_unfocused_since: Option<Instant> = None;

        loop {
            tokio::time::sleep(Duration::from_millis(100)).await;
            let qf = app_clone.state::<QuickFillState>();
            if qf.current_session_seq() != seq {
                break;
            }
            if qf.preview_pinned.load(Ordering::SeqCst) {
                break;
            }
            if qf.authenticating.load(Ordering::SeqCst)
                || qf.typing.load(Ordering::SeqCst)
                || qf.warping.load(Ordering::SeqCst)
                || qf.is_within_open_grace()
                || qf.is_within_auth_grace()
            {
                chrome_unfocused_since = None;
                continue;
            }
            let Some(win) = app_clone.get_window(QUICK_FILL_WINDOW_LABEL) else {
                break;
            };
            if !win.is_visible().unwrap_or(false) {
                break;
            }

            let fpid = mac::frontmost_pid();
            let win_focused = win.is_focused().unwrap_or(false);

            let should_dismiss = if let Some((bpid, page_focused)) = qf.browser_pick_watch_info() {
                if fpid == my_pid {
                    chrome_unfocused_since = None;
                    // Dismiss if user explicitly switched focus to Racoon's MAIN window (not our glass panel).
                    let main_focused = app_clone
                        .get_window("MAIN")
                        .is_some_and(|m| m.is_focused().unwrap_or(false));
                    !win_focused && main_focused
                } else if bpid > 0 && fpid == bpid {
                    // Chrome is frontmost: verify Chrome actually has an on-screen window on this Space
                    // (not Cmd+H hidden, not Cmd+M minimized, not on another Space), AND the login page
                    // hasn't lost focus to another Chrome window / address bar / DevTools.
                    if !mac::pid_has_onscreen_window(bpid) {
                        true
                    } else if page_focused == Some(false) {
                        let started = *chrome_unfocused_since.get_or_insert_with(Instant::now);
                        started.elapsed() >= Duration::from_millis(CHROME_PAGE_UNFOCUSED_GRACE_MS)
                    } else {
                        chrome_unfocused_since = None;
                        false
                    }
                } else {
                    // Frontmost app is another app (e.g. Antigravity, Finder, Terminal, Safari, etc.)!
                    true
                }
            } else {
                // Desktop Spotlight mode (⇧⌘\): close as soon as the panel is no longer active.
                fpid != my_pid || !win_focused
            };

            if should_dismiss {
                hide_quick_fill_window_immediate(&app_clone, None);
                break;
            }
        }
    });
}

fn ensure_or_create_window(app: &AppHandle, initial_w: f64, initial_h: f64) -> Result<Window, String> {
    if let Some(existing) = app.get_window(QUICK_FILL_WINDOW_LABEL) {
        return Ok(existing);
    }
    let win = WindowBuilder::new(
        app,
        QUICK_FILL_WINDOW_LABEL,
        WindowUrl::App("/index.html#/vault-quick-fill".into()),
    )
    .title(crate::tr!("Racoon 指纹快填", "Racoon 指紋快填", "Racoon Quick Fill"))
    .decorations(false)
    .transparent(true)
    .resizable(false)
    .inner_size(initial_w, initial_h)
    .always_on_top(true)
    .skip_taskbar(true)
    .visible(false)
    .build()
    .map_err(|e| {
        crate::tr_fmt!(
            "创建指纹快填窗口失败: {}",
            "建立指紋快填視窗失敗: {}",
            "Failed to create Quick Fill window: {}",
            e
        )
    })?;

    let app_for_blur = app.clone();
    win.on_window_event(move |event| {
        if let WindowEvent::Focused(false) = event {
            let app_clone = app_for_blur.clone();
            tauri::async_runtime::spawn(async move {
                // Short delay lets macOS finish focus transition (e.g. Touch ID sheet or Chrome resize).
                tokio::time::sleep(Duration::from_millis(75)).await;
                let qf = app_clone.state::<QuickFillState>();
                if qf.authenticating.load(Ordering::SeqCst)
                    || qf.typing.load(Ordering::SeqCst)
                    || qf.warping.load(Ordering::SeqCst)
                    || qf.preview_pinned.load(Ordering::SeqCst)
                    || qf.is_within_open_grace()
                    || qf.is_within_auth_grace()
                {
                    return;
                }
                if let Some(w) = app_clone.get_window(QUICK_FILL_WINDOW_LABEL) {
                    if w.is_focused().unwrap_or(false) {
                        return;
                    }
                    // In browser-anchored mode, if Chrome itself took focus (e.g. resizing/moving/scrolling Chrome),
                    // let the lifecycle watchdog & content.js manage docking vs dismissal; if ANY OTHER app
                    // took focus, hide immediately!
                    if let Some((bpid, _)) = qf.browser_pick_watch_info() {
                        let fpid = mac::frontmost_pid();
                        if fpid == bpid && bpid > 0 && mac::pid_has_onscreen_window(bpid) {
                            return;
                        }
                    }
                    hide_quick_fill_window_immediate(&app_clone, None);
                }
            });
        }
    });

    Ok(win)
}

/// Opens the native macOS glass picker anchored directly beneath a Chrome login input.
/// Returns a oneshot receiver that resolves when the user selects an account (after Touch ID) or dismisses.
pub fn open_for_browser_pick(
    app: &AppHandle,
    pick_id: String,
    url: String,
    input_kind: String,
    anchor_in: BrowserAnchorInput,
) -> Result<tokio::sync::oneshot::Receiver<BrowserPickOutcome>, String> {
    let state = app.state::<QuickFillState>();
    state.closing_seq.fetch_add(1, Ordering::SeqCst);
    state.warping.store(false, Ordering::SeqCst);
    state.preview_pinned.store(false, Ordering::SeqCst);
    let _ = state.cancel_pending_pick(None);

    let browser_pid = mac::resolve_browser_pid();
    let (mouse_td_x, mouse_td_y) = mac::capture_mouse_topdown_and_primary_height()
        .map(|(x, y, _)| (x, y))
        .unwrap_or((anchor_in.screen_x + anchor_in.left + anchor_in.click_offset_x, anchor_in.screen_y + anchor_in.top + anchor_in.click_offset_y));

    let input_left = mouse_td_x - anchor_in.click_offset_x;
    let input_top = mouse_td_y - anchor_in.click_offset_y;
    let chrome_dx = input_left - (anchor_in.screen_x + anchor_in.left);
    let chrome_dy = input_top - (anchor_in.screen_y + anchor_in.top);

    let anchor = AnchorCalibration {
        chrome_dx,
        chrome_dy,
        input_left,
        input_top,
        input_width: anchor_in.width,
        input_height: anchor_in.height,
        badge_x: mouse_td_x,
    };

    let host = normalize_host(&url);
    state.set_target(Some(TargetAppContext {
        pid: browser_pid,
        bundle_id: "com.google.Chrome".to_string(),
        app_name: "Google Chrome".to_string(),
        page_url: Some(url.clone()),
        page_host: host.clone(),
    }));

    let (tx, rx) = tokio::sync::oneshot::channel();
    {
        let mut guard = state.pending_pick.lock().unwrap_or_else(|p| p.into_inner());
        *guard = Some(PendingBrowserPick {
            pick_id,
            url,
            host,
            input_kind,
            browser_pid,
            anchor,
            page_focused: Some(true),
            responder: Some(tx),
        });
    }

    let initial_w = 356.0;
    let initial_h = 228.0;
    state.set_panel_size(initial_w, initial_h);

    let glass = load_config().glass;
    let start_hidden = glass.animation == "genie";
    let win = ensure_or_create_window(app, initial_w, initial_h)?;
    let seq = state.next_session_seq();
    state.mark_opened();
    mac::configure_and_show_spotlight(
        &win,
        &state.vibrancy_applied,
        Some(anchor),
        initial_w,
        initial_h,
        true,
        start_hidden,
    );
    let _ = win.emit(
        EVENT_QUICK_FILL_OPENED,
        serde_json::json!({
            "mode": "browser",
            "seq": seq,
            "animation": glass.animation,
        }),
    );
    if start_hidden {
        spawn_open_alpha_failsafe(app, seq);
    }
    spawn_lifecycle_watchdog(app, seq);
    Ok(rx)
}

pub fn toggle_quick_fill_window(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<QuickFillState>();
    if state.typing.load(Ordering::SeqCst) {
        return Ok(());
    }

    // If Quick-Fill is already visible & focused, pressing the hotkey again dismisses it.
    if let Some(existing) = app.get_window(QUICK_FILL_WINDOW_LABEL) {
        if existing.is_visible().unwrap_or(false) && existing.is_focused().unwrap_or(false) {
            hide_quick_fill_window(app, true);
            return Ok(());
        }
    }

    open_quick_fill_window(app)
}

pub fn open_quick_fill_window(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<QuickFillState>();
    state.closing_seq.fetch_add(1, Ordering::SeqCst);
    state.warping.store(false, Ordering::SeqCst);
    state.preview_pinned.store(false, Ordering::SeqCst);
    let _ = state.cancel_pending_pick(None);
    // Capture the active external app + browser URL BEFORE activating our Spotlight window!
    if let Some(captured) = mac::capture_frontmost_app() {
        state.set_target(Some(captured));
    }

    let initial_w = 540.0;
    let initial_h = 400.0;
    state.set_panel_size(initial_w, initial_h);

    let glass = load_config().glass;
    let start_hidden = glass.animation == "genie";
    let win = ensure_or_create_window(app, initial_w, initial_h)?;
    let seq = state.next_session_seq();
    state.mark_opened();
    mac::configure_and_show_spotlight(
        &win,
        &state.vibrancy_applied,
        None,
        initial_w,
        initial_h,
        true,
        start_hidden,
    );
    let _ = win.emit(
        EVENT_QUICK_FILL_OPENED,
        serde_json::json!({
            "mode": "desktop",
            "seq": seq,
            "animation": glass.animation,
        }),
    );
    if start_hidden {
        spawn_open_alpha_failsafe(app, seq);
    }
    spawn_lifecycle_watchdog(app, seq);
    Ok(())
}

/// Opens a pinned live-preview glass popover on the right side of the screen so the user
/// can drag glass material sliders in Vault Settings and see the real macOS glass react live!
pub fn toggle_glass_preview_window(app: &AppHandle) -> Result<bool, String> {
    let state = app.state::<QuickFillState>();
    if state.preview_pinned.load(Ordering::SeqCst) {
        hide_quick_fill_window(app, false);
        return Ok(false);
    }

    state.closing_seq.fetch_add(1, Ordering::SeqCst);
    state.warping.store(false, Ordering::SeqCst);
    let seq = state.next_session_seq();
    let _ = state.cancel_pending_pick(None);
    let preview_w = 356.0;
    let preview_h = 240.0;
    state.set_panel_size(preview_w, preview_h);
    state.preview_pinned.store(true, Ordering::SeqCst);

    // Position on the right-upper quadrant so it stays clear of the centered Vault Settings sliders.
    let anchor = AnchorCalibration {
        chrome_dx: 0.0,
        chrome_dy: 0.0,
        input_left: 980.0,
        input_top: 190.0,
        input_width: 356.0,
        input_height: 36.0,
        badge_x: 980.0 + 318.0,
    };

    let glass = load_config().glass;
    let start_hidden = glass.animation == "genie";
    let win = ensure_or_create_window(app, preview_w, preview_h)?;
    state.mark_opened();
    mac::configure_and_show_spotlight(
        &win,
        &state.vibrancy_applied,
        Some(anchor),
        preview_w,
        preview_h,
        false,
        start_hidden,
    );
    let _ = win.emit(
        EVENT_QUICK_FILL_OPENED,
        serde_json::json!({
            "mode": "preview",
            "seq": seq,
            "animation": glass.animation,
        }),
    );
    if start_hidden {
        spawn_open_alpha_failsafe(app, seq);
    }
    Ok(true)
}

/// Replays the appearance animation on the live preview window (opening preview if closed).
pub fn replay_preview_animation(app: &AppHandle) -> Result<bool, String> {
    let state = app.state::<QuickFillState>();
    if !state.preview_pinned.load(Ordering::SeqCst) {
        return toggle_glass_preview_window(app);
    }
    if let Some(win) = app.get_window(QUICK_FILL_WINDOW_LABEL) {
        let glass = load_config().glass;
        let (anchor_u, from_top) = state.get_anchor_meta();
        let _ = win.emit(
            EVENT_QUICK_FILL_REPLAY_ANIM,
            serde_json::json!({
                "animation": glass.animation,
                "duration_ms": glass.anim_duration_ms,
                "warp_strength": glass.warp_strength,
                "anchor_u": anchor_u,
                "from_top": from_top,
            }),
        );
    }
    Ok(true)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FillMode {
    UserPass,
    PasswordOnly,
    UsernameOnly,
    TotpOnly,
}

impl FillMode {
    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim() {
            "user_pass" => Some(Self::UserPass),
            "password" => Some(Self::PasswordOnly),
            "username" => Some(Self::UsernameOnly),
            "totp" => Some(Self::TotpOnly),
            _ => None,
        }
    }
}

/// Performs focus restoration + CGEvent Unicode Auto-Type in a blocking thread and zeroizes all secrets.
pub fn perform_auto_type(
    app: &AppHandle,
    target_pid: i32,
    mode: FillMode,
    username: Zeroizing<String>,
    secret: Zeroizing<String>,
    auto_submit: bool,
) -> Result<(), String> {
    if !mac::is_accessibility_trusted() {
        return Err(crate::tr!(
            "尚未开启 macOS「辅助功能」权限，无法自动输入",
            "尚未開啟 macOS「輔助使用」權限，無法自動輸入",
            "macOS Accessibility permission is not enabled; cannot auto-type"
        )
        .to_string());
    }
    if target_pid <= 0 || target_pid == std::process::id() as i32 {
        return Err(crate::tr!(
            "未检测到外部目标窗口，请先在浏览器或应用的登录框中按快捷键唤出快填",
            "未偵測到外部目標視窗，請先在瀏覽器或應用程式的登入框中按快捷鍵喚出快填",
            "No external target window detected. Focus a browser or app login field and invoke Quick Fill with the shortcut."
        )
        .to_string());
    }

    let state = app.state::<QuickFillState>();
    state.typing.store(true, Ordering::SeqCst);

    // Hide our Spotlight window and hand focus back to the exact captured application PID.
    if let Some(win) = app.get_window(QUICK_FILL_WINDOW_LABEL) {
        mac::hide_spotlight(&win);
    }
    let activated = mac::activate_pid(target_pid);
    if !activated {
        state.typing.store(false, Ordering::SeqCst);
        return Err(crate::tr!(
            "无法切换回目标应用窗口",
            "無法切換回目標應用程式視窗",
            "Failed to switch back to the target app window"
        )
        .to_string());
    }

    // Give macOS window server enough time to restore first-responder focus to the target input box
    // and ensure the user has lifted any modifier keys from pressing Enter / ⌘Enter / ⌥Enter.
    std::thread::sleep(Duration::from_millis(200));

    match mode {
        FillMode::UserPass => {
            if !username.is_empty() {
                mac::type_unicode_text(&username);
                std::thread::sleep(Duration::from_millis(65));
                mac::press_tab();
                std::thread::sleep(Duration::from_millis(95));
            }
            if !secret.is_empty() {
                mac::type_unicode_text(&secret);
            }
            if auto_submit {
                std::thread::sleep(Duration::from_millis(60));
                mac::press_return();
            }
        }
        FillMode::PasswordOnly | FillMode::TotpOnly => {
            if !secret.is_empty() {
                mac::type_unicode_text(&secret);
            }
            if auto_submit {
                std::thread::sleep(Duration::from_millis(60));
                mac::press_return();
            }
        }
        FillMode::UsernameOnly => {
            if !username.is_empty() {
                mac::type_unicode_text(&username);
            }
        }
    }

    state.typing.store(false, Ordering::SeqCst);
    drop(username);
    drop(secret);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_item(id: &str, title: &str, host: &str, urls: &[&str], favorite: bool) -> ItemSummary {
        ItemSummary {
            id: id.to_string(),
            title: title.to_string(),
            username: format!("{id}@example.com"),
            host: host.to_string(),
            urls: urls.iter().map(|s| s.to_string()).collect(),
            fields: vec![],
            tags: vec![],
            favorite,
            has_password: true,
            has_totp: false,
            created_at: 1,
            updated_at: 1,
            deleted_at: None,
        }
    }

    #[test]
    fn matches_ip_and_port_strictly_without_false_positives() {
        let items = vec![
            sample_item("1", "12306", "12306.cn", &["https://www.12306.cn"], false),
            sample_item("2", "内网监控", "192.0.2.37", &["http://192.0.2.37:8080/login"], false),
            sample_item("3", "内网后台", "192.0.2.37", &["http://192.0.2.37:2505/login"], false),
            sample_item("4", "Apple ID", "apple.com", &["https://appleid.apple.com"], true),
        ];
        let target = TargetAppContext {
            pid: 0,
            bundle_id: "com.google.Chrome".into(),
            app_name: "Google Chrome".into(),
            page_url: Some("http://192.0.2.37:2505/#/login".into()),
            page_host: Some("192.0.2.37".into()),
        };
        let ranked = rank_items_for_context(&items, Some(&target));
        assert_eq!(ranked[0].id, "3");
        assert_eq!(ranked[0].match_score, 110);
        assert_eq!(ranked[1].id, "2");
        assert_eq!(ranked[1].match_score, 100);
        assert_eq!(ranked[2].match_score, 0);
        assert_eq!(ranked[3].match_score, 0);
    }

    #[test]
    fn normalizes_backslash_shortcut_token() {
        assert_eq!(normalize_shortcut("Command+Shift+\\"), "Command+Shift+Backslash");
        assert_eq!(normalize_shortcut("Command+\\"), "Command+Backslash");
        assert_eq!(normalize_shortcut(""), DEFAULT_QUICK_FILL_SHORTCUT);
    }

    #[test]
    fn host_normalization_and_registrable_domain() {
        assert_eq!(normalize_host("https://www.GitHub.com/login").as_deref(), Some("github.com"));
        assert_eq!(normalize_host("accounts.google.com/v3/signin").as_deref(), Some("accounts.google.com"));
        assert_eq!(registrable_domain("accounts.google.com"), "google.com");
        assert_eq!(registrable_domain("sso.corp.aliyun.com.cn"), "aliyun.com.cn");
        assert_eq!(registrable_domain("localhost"), "localhost");
    }

    #[test]
    fn ranks_exact_host_then_subdomain_then_favorites() {
        let items = vec![
            sample_item("1", "Notion", "notion.so", &["https://www.notion.so"], true),
            sample_item("2", "GitHub Main", "github.com", &["https://github.com/login"], false),
            sample_item("3", "GitHub Gist", "gist.github.com", &["https://gist.github.com"], true),
            sample_item("4", "Linear", "linear.app", &["https://linear.app"], false),
        ];
        let target = TargetAppContext {
            pid: 1234,
            bundle_id: "com.google.Chrome".into(),
            app_name: "Google Chrome".into(),
            page_url: Some("https://github.com/session".into()),
            page_host: Some("github.com".into()),
        };

        let ranked = rank_items_for_context(&items, Some(&target));
        assert_eq!(ranked[0].id, "2");
        assert_eq!(ranked[0].match_score, 100);
        assert_eq!(ranked[0].match_reason, "exact");
        assert_eq!(ranked[1].id, "3");
        assert!(ranked[1].match_score >= 70);
        assert_eq!(ranked[1].match_reason, "domain");
        assert_eq!(ranked[2].id, "1");
        assert_eq!(ranked[2].match_score, 0);
    }

    #[test]
    fn matches_native_desktop_app_by_name_when_no_url() {
        let items = vec![
            sample_item("1", "GitHub", "github.com", &[], false),
            sample_item("2", "Figma 工作号", "figma.com", &[], false),
        ];
        let target = TargetAppContext {
            pid: 5678,
            bundle_id: "com.figma.Desktop".into(),
            app_name: "Figma".into(),
            page_url: None,
            page_host: None,
        };
        let ranked = rank_items_for_context(&items, Some(&target));
        assert_eq!(ranked[0].id, "2");
        assert_eq!(ranked[0].match_reason, "app");
    }
}
