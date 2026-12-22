use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, GlobalShortcutManager, Manager, Window, WindowBuilder, WindowUrl};
use uuid::Uuid;

use crate::model;

pub const DEFAULT_QUICK_STICKY_SHORTCUT: &str = "Option+Shift+N";
const CONFIG_KEY_SHORTCUT: &str = "quick_sticky_shortcut";
const CONFIG_KEY_ENABLED: &str = "quick_sticky_enabled";

#[derive(Default)]
pub struct QuickStickyState {
    pub active_shortcut: Mutex<Option<String>>,
    pub cascade_index: AtomicUsize,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct QuickStickyShortcutConfig {
    pub enabled: bool,
    pub shortcut: String,
}

const SHORTCUT_FILE_NAME: &str = "quick_sticky_shortcut.json";

fn shortcut_file_path() -> Option<std::path::PathBuf> {
    crate::services::app_db::app_dir()
        .ok()
        .map(|d| d.join(SHORTCUT_FILE_NAME))
}

fn read_shortcut_file() -> Option<QuickStickyShortcutConfig> {
    let path = shortcut_file_path()?;
    let raw = std::fs::read_to_string(path).ok()?;
    serde_json::from_str::<QuickStickyShortcutConfig>(&raw).ok()
}

fn write_shortcut_file(cfg: &QuickStickyShortcutConfig) {
    if let Some(path) = shortcut_file_path() {
        if let Ok(json) = serde_json::to_string_pretty(cfg) {
            let _ = std::fs::write(path, json);
        }
    }
}

fn write_config_str(key: &str, value: &str) {
    if model::config::exist_config_item_by_key(key) {
        model::config::update_config(key, value);
    } else {
        model::config::add_config(key, value);
    }
}

pub fn get_shortcut_settings() -> QuickStickyShortcutConfig {
    // Prefer the encrypted SQLite config when unlocked; fall back to the non-sensitive local
    // shortcut JSON so global hotkey registration still works on boot before unlock.
    if crate::services::app_db::is_key_installed() {
        let map = model::config::get_config_map();
        if map.contains_key(CONFIG_KEY_ENABLED) || map.contains_key(CONFIG_KEY_SHORTCUT) {
            let enabled = map
                .get(CONFIG_KEY_ENABLED)
                .map(|v| v != "0" && !v.eq_ignore_ascii_case("false"))
                .unwrap_or(true);
            let shortcut = map
                .get(CONFIG_KEY_SHORTCUT)
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty())
                .unwrap_or_else(|| DEFAULT_QUICK_STICKY_SHORTCUT.to_string());
            return QuickStickyShortcutConfig { enabled, shortcut };
        }
    }
    if let Some(file_cfg) = read_shortcut_file() {
        let shortcut = if file_cfg.shortcut.trim().is_empty() {
            DEFAULT_QUICK_STICKY_SHORTCUT.to_string()
        } else {
            file_cfg.shortcut.trim().to_string()
        };
        return QuickStickyShortcutConfig {
            enabled: file_cfg.enabled,
            shortcut,
        };
    }
    QuickStickyShortcutConfig {
        enabled: true,
        shortcut: DEFAULT_QUICK_STICKY_SHORTCUT.to_string(),
    }
}

/// Syncs any legacy SQLite shortcut preference into the pre-unlock JSON file after unlock.
pub fn sync_shortcut_file_from_db() {
    let cfg = get_shortcut_settings();
    write_shortcut_file(&cfg);
}

pub fn register_saved_shortcut(app: &AppHandle) {
    let cfg = get_shortcut_settings();
    if !cfg.enabled || cfg.shortcut.is_empty() {
        return;
    }
    if let Err(err) = apply_shortcut_registration(app, Some(&cfg.shortcut)) {
        eprintln!("[QuickSticky] 注册全局快捷键 ({}) 失败: {}", cfg.shortcut, err);
    }
}

fn apply_shortcut_registration(app: &AppHandle, next: Option<&str>) -> Result<(), String> {
    let state = app.state::<QuickStickyState>();
    let mut guard = state
        .active_shortcut
        .lock()
        .map_err(|_| crate::tr!("快捷键状态锁异常", "快捷鍵狀態鎖異常", "Shortcut lock error").to_string())?;

    let mut gsm = app.global_shortcut_manager();
    if let Some(prev) = guard.take() {
        let _ = gsm.unregister(&prev);
    }

    if let Some(acc) = next {
        let trimmed = acc.trim();
        if trimmed.is_empty() {
            return Err(crate::tr!("快捷键不能为空", "快捷鍵不能為空", "Shortcut cannot be empty").to_string());
        }
        let app_clone = app.clone();
        gsm.register(trimmed, move || {
            let handle = app_clone.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) = spawn_quick_sticky_window(&handle, None, None) {
                    eprintln!("[QuickSticky] 呼出小便签失败: {}", e);
                }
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

pub fn update_shortcut_settings(
    app: &AppHandle,
    enabled: bool,
    shortcut: String,
) -> Result<QuickStickyShortcutConfig, String> {
    let clean = shortcut.trim().to_string();
    let final_shortcut = if clean.is_empty() {
        DEFAULT_QUICK_STICKY_SHORTCUT.to_string()
    } else {
        clean
    };

    if enabled {
        apply_shortcut_registration(app, Some(&final_shortcut))?;
    } else {
        apply_shortcut_registration(app, None)?;
    }

    write_config_str(CONFIG_KEY_ENABLED, if enabled { "1" } else { "0" });
    write_config_str(CONFIG_KEY_SHORTCUT, &final_shortcut);

    let cfg = QuickStickyShortcutConfig {
        enabled,
        shortcut: final_shortcut,
    };
    write_shortcut_file(&cfg);

    Ok(cfg)
}

pub fn spawn_quick_sticky_window(
    app: &AppHandle,
    node_id: Option<String>,
    color: Option<String>,
) -> Result<String, String> {
    if !app.state::<crate::services::vault::state::VaultState>().is_unlocked() {
        if let Some(main_win) = app.get_window("MAIN") {
            restore_and_focus_main_window(&main_win);
        }
        return Err(crate::tr!(
            "应用已锁定，请先在主窗口解锁",
            "應用程式已鎖定，請先在主視窗解鎖",
            "App is locked. Please unlock in the main window first."
        )
        .to_string());
    }

    let id = node_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| format!("qs-{}", &Uuid::new_v4().to_string()[..10]));

    let label = format!("quick-sticky-{}", id);
    if let Some(existing) = app.get_window(&label) {
        focus_floating_window(&existing);
        return Ok(id);
    }

    let state = app.state::<QuickStickyState>();
    let step = state.cascade_index.fetch_add(1, Ordering::Relaxed) % 6;

    let palette_cycle = ["amber", "rose", "mint", "sky", "violet", "slate"];
    let chosen_color = color
        .map(|c| c.trim().to_string())
        .filter(|c| !c.is_empty())
        .unwrap_or_else(|| palette_cycle[step % palette_cycle.len()].to_string());

    let url = format!("/index.html#/quick-sticky/{}?color={}", id, chosen_color);
    let win = WindowBuilder::new(app, &label, WindowUrl::App(url.into()))
        .title(crate::tr!("随手便签", "隨手便籤", "Quick Sticky"))
        .decorations(false)
        .transparent(true)
        .resizable(true)
        .inner_size(336.0, 330.0)
        .min_inner_size(256.0, 218.0)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .build()
        .map_err(|e| {
            crate::tr_fmt!(
                "创建原生小便签窗口失败: {}",
                "建立原生小便籤視窗失敗: {}",
                "Failed to create sticky note window: {}",
                e
            )
        })?;

    configure_native_floating_sticky(&win, step);
    Ok(id)
}

#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
unsafe fn find_wkwebview_in(view: cocoa::base::id) -> cocoa::base::id {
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

#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
fn configure_native_floating_sticky(window: &Window, cascade_step: usize) {
    let win = window.clone();
    let _ = window.run_on_main_thread(move || {
        use cocoa::base::{id, nil, NO, YES};
        use cocoa::foundation::{NSPoint, NSRect, NSString};
        use objc::{class, msg_send, sel, sel_impl};

        if let Ok(ns_win_ptr) = win.ns_window() {
            unsafe {
                let ns_win = ns_win_ptr as id;

                // True alpha-transparent frameless window with no rectangular NSWindow shadow
                // so the CSS cut-out origami paper corner + curled paper drop-shadow render cleanly.
                let name = NSString::alloc(nil).init_str("NSAppearanceNameAqua");
                let appearance: id = msg_send![class!(NSAppearance), appearanceNamed: name];
                let _: () = msg_send![name, release];
                if appearance != nil {
                    let _: () = msg_send![ns_win, setAppearance: appearance];
                }

                let clear: id = msg_send![class!(NSColor), clearColor];
                let _: () = msg_send![ns_win, setOpaque: NO];
                let _: () = msg_send![ns_win, setBackgroundColor: clear];
                let _: () = msg_send![ns_win, setHasShadow: NO];
                let _: () = msg_send![ns_win, setMovableByWindowBackground: NO];

                // Allow floating across all macOS Spaces and over fullscreen apps
                // NSWindowCollectionBehaviorCanJoinAllSpaces (1 << 0) | FullScreenAuxiliary (1 << 8)
                let behavior: u64 = (1 << 0) | (1 << 8);
                let _: () = msg_send![ns_win, setCollectionBehavior: behavior];
                // NSFloatingWindowLevel = 3
                let _: () = msg_send![ns_win, setLevel: 3_i64];

                // Do NOT clip contentView to a rounded rect; let the paper silhouette & origami fold render freely
                let content_view: id = msg_send![ns_win, contentView];
                if content_view != nil {
                    let _: () = msg_send![content_view, setWantsLayer: YES];
                    let layer: id = msg_send![content_view, layer];
                    if layer != nil {
                        let _: () = msg_send![layer, setCornerRadius: 0.0_f64];
                        let _: () = msg_send![layer, setMasksToBounds: NO];
                    }
                }
                let webview = find_wkwebview_in(content_view);
                if webview != nil {
                    let key = NSString::alloc(nil).init_str("drawsBackground");
                    let val: id = msg_send![class!(NSNumber), numberWithBool: NO];
                    let _: () = msg_send![webview, setValue: val forKey: key];
                    let _: () = msg_send![key, release];
                }

                // Cascade position on the screen currently holding the mouse cursor
                let mouse_loc: NSPoint = msg_send![class!(NSEvent), mouseLocation];
                let screens: id = msg_send![class!(NSScreen), screens];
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
                if target_screen != nil {
                    let vf: NSRect = msg_send![target_screen, visibleFrame];
                    let cur: NSRect = msg_send![ns_win, frame];
                    let offset = (cascade_step as f64) * 28.0;
                    // Place gracefully in upper-right area (classic macOS Sticky Notes position)
                    let x = (vf.origin.x + vf.size.width - cur.size.width - 72.0 - offset)
                        .max(vf.origin.x + 24.0);
                    let y = (vf.origin.y + vf.size.height - cur.size.height - 64.0 - offset)
                        .max(vf.origin.y + 24.0);
                    let next_rect = NSRect::new(NSPoint::new(x, y), cur.size);
                    let _: () = msg_send![ns_win, setFrame: next_rect display: YES];
                }

                // Activate ONLY this sticky window (bit 1 = NSApplicationActivateIgnoringOtherApps,
                // without NSApplicationActivateAllWindows so MAIN stays quietly in the background!)
                let cur_app: id = msg_send![class!(NSRunningApplication), currentApplication];
                if cur_app != nil {
                    let _: cocoa::base::BOOL = msg_send![cur_app, activateWithOptions: 2_u64];
                }
                let _: () = msg_send![ns_win, makeKeyAndOrderFront: nil];
            }
        }
        let _ = win.show();
        let _ = win.set_focus();
    });
}

#[cfg(not(target_os = "macos"))]
fn configure_native_floating_sticky(window: &Window, _cascade_step: usize) {
    let _ = window.show();
    let _ = window.set_focus();
}

#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
pub fn focus_floating_window(window: &Window) {
    let win = window.clone();
    let _ = window.run_on_main_thread(move || {
        use cocoa::base::{id, nil};
        use objc::{class, msg_send, sel, sel_impl};
        if let Ok(ns_win_ptr) = win.ns_window() {
            unsafe {
                let ns_win = ns_win_ptr as id;
                let cur_app: id = msg_send![class!(NSRunningApplication), currentApplication];
                if cur_app != nil {
                    let _: cocoa::base::BOOL = msg_send![cur_app, activateWithOptions: 2_u64];
                }
                let _: () = msg_send![ns_win, makeKeyAndOrderFront: nil];
            }
        }
        let _ = win.show();
        let _ = win.set_focus();
    });
}

#[cfg(not(target_os = "macos"))]
pub fn focus_floating_window(window: &Window) {
    let _ = window.show();
    let _ = window.set_focus();
}

pub fn set_floating_always_on_top(window: &Window, pinned: bool) -> Result<(), String> {
    window
        .set_always_on_top(pinned)
        .map_err(|e| {
            crate::tr_fmt!(
                "切换置顶状态失败: {}",
                "切換置頂狀態失敗: {}",
                "Failed to toggle always-on-top: {}",
                e
            )
        })?;
    #[cfg(target_os = "macos")]
    {
        let win = window.clone();
        let _ = window.run_on_main_thread(move || {
            use cocoa::base::id;
            use objc::{msg_send, sel, sel_impl};
            if let Ok(ns_win_ptr) = win.ns_window() {
                unsafe {
                    let ns_win = ns_win_ptr as id;
                    // NSFloatingWindowLevel = 3, NSNormalWindowLevel = 0
                    let level: i64 = if pinned { 3 } else { 0 };
                    let _: () = msg_send![ns_win, setLevel: level];
                }
            }
        });
    }
    Ok(())
}

/// Restores (unminimizes if needed), shows, and brings the `MAIN` window to front on macOS,
/// optionally instructing it to navigate straight to the Quick-Sticky whiteboard and/or open an image lightbox.
pub fn open_main_window(
    app: &AppHandle,
    open_sticky_board: bool,
    preview_asset_id: Option<String>,
    preview_name: Option<String>,
) -> Result<(), String> {
    let Some(main_win) = app.get_window("MAIN") else {
        return Err(crate::tr!("主窗口不存在", "主視窗不存在", "Main window does not exist").to_string());
    };
    restore_and_focus_main_window(&main_win);
    if open_sticky_board || preview_asset_id.is_some() {
        let _ = main_win.emit(
            "MAIN_OPEN_QUICK_STICKY_BOARD",
            serde_json::json!({
                "previewAssetId": preview_asset_id,
                "previewName": preview_name,
            }),
        );
    }
    Ok(())
}

pub fn restore_and_focus_main_window(main_win: &Window) {
    let _ = main_win.unminimize();
    let _ = main_win.show();
    let _ = main_win.set_focus();

    #[cfg(target_os = "macos")]
    #[allow(unexpected_cfgs)]
    {
        let win = main_win.clone();
        let _ = main_win.run_on_main_thread(move || {
            use cocoa::base::{id, nil, YES};
            use objc::{class, msg_send, sel, sel_impl};
            if let Ok(ns_win_ptr) = win.ns_window() {
                unsafe {
                    let ns_win = ns_win_ptr as id;
                    let ns_app: id = msg_send![class!(NSApplication), sharedApplication];
                    if ns_app != nil {
                        let _: () = msg_send![ns_app, unhide: nil];
                        let _: () = msg_send![ns_app, activateIgnoringOtherApps: YES];
                    }
                    let _: () = msg_send![ns_win, deminiaturize: nil];
                    let _: () = msg_send![ns_win, makeKeyAndOrderFront: nil];
                    let _: () = msg_send![ns_win, orderFrontRegardless];
                }
            }
        });
    }
}

/// Attaches `applicationShouldHandleReopen:hasVisibleWindows:` directly to tao's `NSApplicationDelegate`
/// class inside `RunEvent::Ready` (AFTER `NSApplication.finishLaunching` finishes setting up core events!),
/// so clicking the macOS Dock icon ALWAYS unminimizes & focuses `MAIN` even when floating stickies are open.
#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
pub fn install_dock_reopen_handler(app: AppHandle) {
    use std::sync::OnceLock;
    static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();
    if APP_HANDLE.set(app.clone()).is_err() {
        return;
    }

    let Some(main_win) = app.get_window("MAIN") else {
        return;
    };
    let _ = main_win.run_on_main_thread(move || {
        use cocoa::base::{id, nil, BOOL, YES};
        use objc::runtime::{Class, Object, Sel};
        use objc::{class, msg_send, sel, sel_impl};
        use std::os::raw::c_char;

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

        extern "C" fn should_handle_reopen(
            _this: &Object,
            _cmd: Sel,
            _sender: id,
            _has_visible_windows: BOOL,
        ) -> BOOL {
            if let Some(handle) = APP_HANDLE.get() {
                if let Some(main_win) = handle.get_window("MAIN") {
                    restore_and_focus_main_window(&main_win);
                }
            }
            YES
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
            // ObjC type encoding: BOOL (c) self (@) _cmd (:) NSApplication* (@) BOOL (c)
            let types = b"c@:@c\0".as_ptr() as *const c_char;
            let s = sel!(applicationShouldHandleReopen:hasVisibleWindows:);
            let imp = should_handle_reopen as extern "C" fn(&Object, Sel, id, BOOL) -> BOOL as *const std::ffi::c_void;
            let added = class_addMethod(cls, s, imp, types);
            if added == cocoa::base::NO {
                let _ = class_replaceMethod(cls, s, imp, types);
            }
            // Refresh NSApplication's internal delegate-selector bitmask cache so AppKit
            // recognizes our newly added `applicationShouldHandleReopen:hasVisibleWindows:` method!
            let _: id = msg_send![delegate, retain];
            let _: () = msg_send![ns_app, setDelegate: nil];
            let _: () = msg_send![ns_app, setDelegate: delegate];
            let _: () = msg_send![delegate, release];
        }
    });
}

#[cfg(not(target_os = "macos"))]
pub fn install_dock_reopen_handler(_app: AppHandle) {}
