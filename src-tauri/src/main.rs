// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod controller;
mod utils;
mod model;
mod config;
mod macros;
mod services;

use chrono::*;
use tauri::async_runtime::spawn;
use tokio::time::{sleep, Duration};


#[macro_use]
extern crate serde_json;

use tauri::{Manager, Window, WindowEvent};


#[derive(Default)]
struct WindowMaximizeState {
    saved_frame: std::sync::Mutex<Option<(f64, f64, f64, f64)>>,
    pending_target: std::sync::Mutex<Option<(f64, f64, f64, f64)>>,
}

#[derive(serde::Serialize)]
struct MaximizePlan {
    needs_commit: bool,
    target_width: f64,
    target_height: f64,
}

#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
unsafe fn find_wkwebview(view: cocoa::base::id) -> cocoa::base::id {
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
        let found = find_wkwebview(sub);
        if found != nil {
            return found;
        }
    }
    nil
}

#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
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

#[tauri::command]
async fn window_toggle_maximize_prepare_ctrl(
    window: Window,
    state: tauri::State<'_, WindowMaximizeState>,
) -> Result<MaximizePlan, String> {
    #[cfg(target_os = "macos")]
    {
        use cocoa::base::{id, nil, BOOL, NO, YES};
        use cocoa::foundation::{NSPoint, NSRect, NSSize};
        use objc::{msg_send, sel, sel_impl};

        let saved_clone = *state.saved_frame.lock().unwrap();
        let win_for_main = window.clone();
        let (tx, rx) = tokio::sync::oneshot::channel::<
            Result<(MaximizePlan, Option<(f64, f64, f64, f64)>, Option<(f64, f64, f64, f64)>), String>,
        >();

        let _ = window.run_on_main_thread(move || {
            let result = (|| -> Result<_, String> {
                let ns_win = win_for_main.ns_window().map_err(|e| e.to_string())? as id;
                unsafe {
                    let style_mask: u64 = msg_send![ns_win, styleMask];
                    // Native macOS fullscreen (NSWindowStyleMaskFullScreen = 1 << 14): do nothing
                    if (style_mask & (1 << 14)) != 0 {
                        let cur: NSRect = msg_send![ns_win, frame];
                        return Ok((
                            MaximizePlan {
                                needs_commit: false,
                                target_width: cur.size.width,
                                target_height: cur.size.height,
                            },
                            saved_clone,
                            None,
                        ));
                    }

                    let screen: id = msg_send![ns_win, screen];
                    if screen == nil {
                        return Err("No active screen".into());
                    }
                    let visible: NSRect = msg_send![screen, visibleFrame];
                    let cur: NSRect = msg_send![ns_win, frame];

                    let is_maximized = (cur.origin.x - visible.origin.x).abs() <= 4.0
                        && (cur.origin.y - visible.origin.y).abs() <= 4.0
                        && (cur.size.width - visible.size.width).abs() <= 4.0
                        && (cur.size.height - visible.size.height).abs() <= 4.0;

                    if is_maximized {
                        let target = if let Some((x, y, w, h)) = saved_clone {
                            let cw = w.max(1200.0).min(visible.size.width);
                            let ch = h.max(800.0).min(visible.size.height);
                            let cx = x.max(visible.origin.x).min(visible.origin.x + visible.size.width - cw);
                            let cy = y.max(visible.origin.y).min(visible.origin.y + visible.size.height - ch);
                            NSRect::new(NSPoint::new(cx, cy), NSSize::new(cw, ch))
                        } else {
                            let cw = 1200.0_f64.min(visible.size.width);
                            let ch = 800.0_f64.min(visible.size.height);
                            let cx = visible.origin.x + ((visible.size.width - cw) / 2.0).round();
                            let cy = visible.origin.y + ((visible.size.height - ch) / 2.0).round();
                            NSRect::new(NSPoint::new(cx, cy), NSSize::new(cw, ch))
                        };

                        // 缩小时先锁定 WKWebView 为当前大尺寸并贴顶左，保留 macOS 原生平滑缩放动画，
                        // 动画结束后再同步回目标尺寸，全程无黑边、无抖动。
                        let content_view: id = msg_send![ns_win, contentView];
                        let webview = find_wkwebview(content_view);
                        if content_view != nil && webview != nil {
                            let flipped: BOOL = msg_send![content_view, isFlipped];
                            // NSViewMinYMargin(8)|NSViewMaxXMargin(4) 固定左上角；flipped 时用 MaxY(32)|MaxX(4)
                            let pin_top_left_mask: u64 = if flipped != NO { 32 | 4 } else { 8 | 4 };
                            let _: () = msg_send![webview, setAutoresizingMask: pin_top_left_mask];
                        }

                        let _: () = msg_send![ns_win, setFrame: target display: YES animate: YES];

                        with_no_ca_animation(|| {
                            if content_view != nil && webview != nil {
                                let bounds: NSRect = msg_send![content_view, bounds];
                                let _: () = msg_send![webview, setFrame: bounds];
                                let _: () = msg_send![webview, setAutoresizingMask: 18u64];
                            }
                            position_traffic_lights(&win_for_main);
                        });

                        return Ok((
                            MaximizePlan {
                                needs_commit: false,
                                target_width: target.size.width,
                                target_height: target.size.height,
                            },
                            saved_clone,
                            None,
                        ));
                    }

                    // Expanding to maximized visibleFrame
                    let new_saved = Some((cur.origin.x, cur.origin.y, cur.size.width, cur.size.height));
                    let target_tuple = (
                        visible.origin.x,
                        visible.origin.y,
                        visible.size.width,
                        visible.size.height,
                    );
                    let growing =
                        visible.size.width > cur.size.width + 1.0 || visible.size.height > cur.size.height + 1.0;

                    let content_target: NSRect = msg_send![ns_win, contentRectForFrameRect: visible];
                    let content_view: id = msg_send![ns_win, contentView];
                    let webview = find_wkwebview(content_view);

                    if growing && content_view != nil && webview != nil {
                        // 先保持窗口不动，把 WKWebView 预撑到目标大尺寸并贴顶左（且锁定顶左 autoresizingMask），
                        // 等 WebContent 提交一帧完整的大尺寸纹理后，再执行 macOS 原生平滑放大动画（animate: YES），
                        // 动画过程中窗口平滑“揭开”已渲染好的内容，既有原生动画又零黑边！
                        with_no_ca_animation(|| {
                            let bounds: NSRect = msg_send![content_view, bounds];
                            let flipped: BOOL = msg_send![content_view, isFlipped];
                            let pre_w = content_target.size.width.max(bounds.size.width);
                            let pre_h = content_target.size.height.max(bounds.size.height);
                            let pre_y = if flipped != NO {
                                0.0
                            } else {
                                bounds.size.height - pre_h
                            };
                            let pre_rect = NSRect::new(
                                NSPoint::new(0.0, pre_y),
                                NSSize::new(pre_w, pre_h),
                            );
                            let pin_top_left_mask: u64 = if flipped != NO { 32 | 4 } else { 8 | 4 };
                            let _: () = msg_send![webview, setAutoresizingMask: pin_top_left_mask];
                            let _: () = msg_send![webview, setFrame: pre_rect];
                        });
                        return Ok((
                            MaximizePlan {
                                needs_commit: true,
                                target_width: content_target.size.width,
                                target_height: content_target.size.height,
                            },
                            new_saved,
                            Some(target_tuple),
                        ));
                    }

                    let _: () = msg_send![ns_win, setFrame: visible display: YES animate: YES];
                    position_traffic_lights(&win_for_main);

                    Ok((
                        MaximizePlan {
                            needs_commit: false,
                            target_width: visible.size.width,
                            target_height: visible.size.height,
                        },
                        new_saved,
                        None,
                    ))
                }
            })();
            let _ = tx.send(result);
        });

        let (plan, new_saved, pending) = rx
            .await
            .map_err(|_| crate::tr!("主线程调度失败", "主執行緒排程失敗", "Main thread dispatch failed").to_string())??;
        *state.saved_frame.lock().unwrap() = new_saved;
        *state.pending_target.lock().unwrap() = pending;
        Ok(plan)
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = state;
        let is_max = window.is_maximized().unwrap_or(false);
        if is_max {
            let _ = window.unmaximize();
        } else {
            let _ = window.maximize();
        }
        Ok(MaximizePlan {
            needs_commit: false,
            target_width: 0.0,
            target_height: 0.0,
        })
    }
}

#[tauri::command]
async fn window_toggle_maximize_commit_ctrl(
    window: Window,
    state: tauri::State<'_, WindowMaximizeState>,
) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        use cocoa::base::{id, nil, YES};
        use cocoa::foundation::{NSPoint, NSRect, NSSize};
        use objc::{msg_send, sel, sel_impl};

        let pending = state.pending_target.lock().unwrap().take();
        let Some((x, y, w, h)) = pending else {
            return Ok(());
        };
        let win_for_main = window.clone();
        let (tx, rx) = tokio::sync::oneshot::channel::<Result<(), String>>();
        let _ = window.run_on_main_thread(move || {
            let res = (|| -> Result<(), String> {
                let ns_win = win_for_main.ns_window().map_err(|e| e.to_string())? as id;
                let target = NSRect::new(NSPoint::new(x, y), NSSize::new(w, h));
                unsafe {
                    // 此时 WKWebView 已经以目标大尺寸绘制完毕且锁定顶左，直接跑 macOS 原生平滑放大动画
                    let _: () = msg_send![ns_win, setFrame: target display: YES animate: YES];

                    with_no_ca_animation(|| {
                        let content_view: id = msg_send![ns_win, contentView];
                        let webview = find_wkwebview(content_view);
                        if content_view != nil && webview != nil {
                            let bounds: NSRect = msg_send![content_view, bounds];
                            let _: () = msg_send![webview, setFrame: bounds];
                            let _: () = msg_send![webview, setAutoresizingMask: 18u64];
                        }
                        position_traffic_lights(&win_for_main);
                    });
                }
                Ok(())
            })();
            let _ = tx.send(res);
        });
        rx.await
            .map_err(|_| crate::tr!("主线程调度失败", "主執行緒排程失敗", "Main thread dispatch failed").to_string())??;
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (window, state);
    }
    Ok(())
}

fn append_note_switch_trace_line(line: String) {
    #[cfg(not(debug_assertions))]
    {
        let _ = line;
        return;
    }
    #[cfg(debug_assertions)]
    tauri::async_runtime::spawn_blocking(move || {
        use std::io::Write;
        #[cfg(unix)]
        use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
        let Ok(app_dir) = services::app_db::app_dir() else {
            return;
        };
        let logs_dir = app_dir.join("logs");
        #[cfg(unix)]
        let _ = std::fs::DirBuilder::new().recursive(true).mode(0o700).create(&logs_dir);
        #[cfg(not(unix))]
        let _ = std::fs::create_dir_all(&logs_dir);
        let path = logs_dir.join("note-switch.log");
        if let Ok(meta) = std::fs::metadata(&path) {
            if meta.len() > 2 * 1024 * 1024 {
                let _ = std::fs::write(&path, b"");
            }
        }
        let mut opts = std::fs::OpenOptions::new();
        opts.create(true).append(true);
        #[cfg(unix)]
        opts.mode(0o600);
        if let Ok(mut f) = opts.open(&path) {
            let ts = chrono::Local::now().format("%H:%M:%S%.3f");
            let _ = writeln!(f, "[{}] {}", ts, line);
        }
    });
}

#[tauri::command]
fn note_switch_trace_log_ctrl(line: String) {
    append_note_switch_trace_line(line);
}

#[tauri::command]
fn read_clipboard_ctrl() -> String {
    format!("Hello! You've been greeted from Rust!")
}

#[tauri::command]
fn startup_trace_report_ctrl(app: tauri::AppHandle, payload: String, auto_exit: Option<bool>) {
    if !utils::startup_trace::is_enabled() {
        return;
    }
    utils::startup_trace::record_frontend_report(&payload);
    if auto_exit.unwrap_or(false) && utils::startup_trace::auto_exit_enabled() {
        app.exit(0);
    }
}

#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
fn position_traffic_lights(window: &Window) {
    use cocoa::appkit::NSWindowButton;
    use cocoa::base::{id, nil, BOOL, NO, YES};
    use cocoa::foundation::{NSPoint, NSRect};
    use objc::{msg_send, sel, sel_impl};

    let Ok(ns_win) = window.ns_window() else {
        return;
    };
    unsafe {
        let ns_win = ns_win as id;
        let style_mask: u64 = msg_send![ns_win, styleMask];
        // Skip while in native macOS fullscreen (NSWindowStyleMaskFullScreen = 1 << 14).
        if (style_mask & (1 << 14)) != 0 {
            return;
        }
        let close: id = msg_send![ns_win, standardWindowButton: NSWindowButton::NSWindowCloseButton];
        let mini: id = msg_send![ns_win, standardWindowButton: NSWindowButton::NSWindowMiniaturizeButton];
        let zoom: id = msg_send![ns_win, standardWindowButton: NSWindowButton::NSWindowZoomButton];
        if close == nil || mini == nil || zoom == nil {
            return;
        }
        let superview: id = msg_send![close, superview];
        if superview == nil {
            return;
        }
        let super_bounds: NSRect = msg_send![superview, bounds];
        let flipped: BOOL = msg_send![superview, isFlipped];
        // Center the 52pt traffic-light group inside the 84px left rail (visual circles at 16..68px).
        let xs = [15.0_f64, 35.0_f64, 55.0_f64];
        let top_offset = 10.0_f64;
        for (btn, x) in [(close, xs[0]), (mini, xs[1]), (zoom, xs[2])] {
            let frame: NSRect = msg_send![btn, frame];
            let y = if flipped != NO {
                top_offset.min((super_bounds.size.height - frame.size.height).max(0.0))
            } else {
                (super_bounds.size.height - frame.size.height - top_offset).max(1.0)
            };
            let _: () = msg_send![btn, setFrameOrigin: NSPoint::new(x, y)];
        }
        let _: () = msg_send![superview, setNeedsDisplay: YES];
    }
}

#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
fn install_scroll_phase_monitor(window: Window) {
    use block::ConcreteBlock;
    use cocoa::base::{id, nil, BOOL, NO};
    use cocoa::foundation::{NSPoint, NSRect};
    use objc::{class, msg_send, sel, sel_impl};
    use std::sync::atomic::{AtomicU8, Ordering};

    // NSEventType: Rotate=18, ScrollWheel=22, Magnify=30
    const NS_EVENT_TYPE_ROTATE: u64 = 18;
    const NS_EVENT_TYPE_SCROLL_WHEEL: u64 = 22;
    const NS_EVENT_TYPE_MAGNIFY: u64 = 30;
    const NS_EVENT_MASK_TRACKPAD: u64 =
        (1 << NS_EVENT_TYPE_SCROLL_WHEEL) | (1 << NS_EVENT_TYPE_MAGNIFY) | (1 << NS_EVENT_TYPE_ROTATE);

    // NSEventPhase: Began=1, Stationary=2, Changed=4, Ended=8, Cancelled=16, MayBegin=32
    const PHASE_BEGAN_OR_MAY_BEGIN: u64 = 1 | 32;
    const PHASE_ACTIVE_TOUCH: u64 = 1 | 2 | 4 | 32;
    const PHASE_ENDED_OR_CANCELLED: u64 = 8 | 16;
    const MOMENTUM_ACTIVE: u64 = 1 | 2 | 4;

    // 0 = idle, 1 = fingers touching trackpad, 2 = released / momentum
    let last_scroll_state = AtomicU8::new(0);

    let handler = ConcreteBlock::new(move |event: id| -> id {
        if event != nil {
            unsafe {
                let ev_type: u64 = msg_send![event, type];
                if ev_type == NS_EVENT_TYPE_SCROLL_WHEEL {
                    let has_precise: BOOL = msg_send![event, hasPreciseScrollingDeltas];
                    if has_precise != NO {
                        let phase: u64 = msg_send![event, phase];
                        let momentum_phase: u64 = msg_send![event, momentumPhase];
                        if momentum_phase == 0 && (phase & PHASE_ACTIVE_TOUCH) != 0 {
                            if last_scroll_state.swap(1, Ordering::Relaxed) != 1 {
                                let _ = window.eval("window.__racoonScrollPhase&&window.__racoonScrollPhase(1)");
                            }
                        } else if (phase & PHASE_ENDED_OR_CANCELLED) != 0 {
                            last_scroll_state.store(2, Ordering::Relaxed);
                            let _ = window.eval("window.__racoonScrollPhase&&window.__racoonScrollPhase(2)");
                        } else if (momentum_phase & MOMENTUM_ACTIVE) != 0 {
                            if last_scroll_state.swap(2, Ordering::Relaxed) != 2 {
                                let _ = window.eval("window.__racoonScrollPhase&&window.__racoonScrollPhase(3)");
                            }
                        } else if (momentum_phase & PHASE_ENDED_OR_CANCELLED) != 0 {
                            last_scroll_state.store(0, Ordering::Relaxed);
                            let _ = window.eval("window.__racoonScrollPhase&&window.__racoonScrollPhase(4)");
                        }
                    }
                } else if ev_type == NS_EVENT_TYPE_MAGNIFY || ev_type == NS_EVENT_TYPE_ROTATE {
                    let phase: u64 = msg_send![event, phase];
                    let ph_code: u8 = if (phase & PHASE_BEGAN_OR_MAY_BEGIN) != 0 {
                        1
                    } else if (phase & PHASE_ENDED_OR_CANCELLED) != 0 {
                        2
                    } else {
                        0
                    };
                    let loc: NSPoint = msg_send![event, locationInWindow];
                    let ns_win: id = msg_send![event, window];
                    let (cx, cy) = if ns_win != nil {
                        let content_view: id = msg_send![ns_win, contentView];
                        if content_view != nil {
                            let bounds: NSRect = msg_send![content_view, bounds];
                            (loc.x, (bounds.size.height - loc.y).max(0.0))
                        } else {
                            (loc.x, loc.y)
                        }
                    } else {
                        (loc.x, loc.y)
                    };
                    if ev_type == NS_EVENT_TYPE_MAGNIFY {
                        let mag: f64 = msg_send![event, magnification];
                        let js = format!(
                            "window.__racoonPinchGesture&&window.__racoonPinchGesture(1,{},{:.5},{:.1},{:.1})",
                            ph_code, mag, cx, cy
                        );
                        let _ = window.eval(&js);
                    } else {
                        let rot: f32 = msg_send![event, rotation];
                        // AppKit rotation 为逆时针为正，取反转为 CSS 顺时针角度增量
                        let js = format!(
                            "window.__racoonPinchGesture&&window.__racoonPinchGesture(2,{},{:.4},{:.1},{:.1})",
                            ph_code, -(rot as f64), cx, cy
                        );
                        let _ = window.eval(&js);
                    }
                }
            }
        }
        event
    })
    .copy();

    unsafe {
        let _: id = msg_send![
            class!(NSEvent),
            addLocalMonitorForEventsMatchingMask: NS_EVENT_MASK_TRACKPAD
            handler: &*handler
        ];
    }
    std::mem::forget(handler);
}

#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
fn install_macos_edit_shortcut_monitor(window: Window) {
    use block::ConcreteBlock;
    use cocoa::base::{id, nil};
    use objc::{class, msg_send, sel, sel_impl};
    use std::ffi::CStr;
    use std::os::raw::c_char;

    // NSEventTypeKeyDown = 10
    const NS_EVENT_TYPE_KEY_DOWN: u64 = 10;
    const NS_EVENT_MASK_KEY_DOWN: u64 = 1 << NS_EVENT_TYPE_KEY_DOWN;
    // Shift(1<<17) | Control(1<<18) | Option(1<<19) | Command(1<<20)
    const MOD_MASK: u64 = (1 << 17) | (1 << 18) | (1 << 19) | (1 << 20);
    const MOD_COMMAND: u64 = 1 << 20;

    let main_ns_win = window.ns_window().map(|p| p as usize).unwrap_or(0);

    let handler = ConcreteBlock::new(move |event: id| -> id {
        if event != nil {
            unsafe {
                let ev_win: id = msg_send![event, window];
                if main_ns_win == 0 || (ev_win as usize) == main_ns_win {
                    let flags: u64 = msg_send![event, modifierFlags];
                    if (flags & MOD_MASK) == MOD_COMMAND {
                        let chars: id = msg_send![event, charactersIgnoringModifiers];
                        if chars != nil {
                            let utf8: *const c_char = msg_send![chars, UTF8String];
                            if !utf8.is_null() {
                                if let Ok(s) = CStr::from_ptr(utf8).to_str() {
                                    let action = match s {
                                        "c" | "C" => Some('c'),
                                        "x" | "X" => Some('x'),
                                        "v" | "V" => Some('v'),
                                        _ => None,
                                    };
                                    if let Some(ch) = action {
                                        let pb: id = msg_send![class!(NSPasteboard), generalPasteboard];
                                        let change_count: i64 = if pb != nil {
                                            msg_send![pb, changeCount]
                                        } else {
                                            0
                                        };
                                        let js = format!(
                                            "window.__racoonNativeEditShortcut&&window.__racoonNativeEditShortcut('{}',{})",
                                            ch, change_count
                                        );
                                        let _ = window.eval(&js);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        // Always return the event unmodified so native text inputs / editors keep full Edit menu behavior.
        event
    })
    .copy();

    unsafe {
        let _: id = msg_send![
            class!(NSEvent),
            addLocalMonitorForEventsMatchingMask: NS_EVENT_MASK_KEY_DOWN
            handler: &*handler
        ];
    }
    std::mem::forget(handler);
}

fn start_periodic_event(window: Window) {
    println!("start_periodic_event");
    spawn(async move {
        loop {
            let payload = format!("当前时间：{:?}", std::time::SystemTime::now());
            if let Err(e) = window.emit("MAIN_THREAD_EVENT_LOOP", payload) {
                eprintln!("发送事件失败: {:?}", e);
            }
            sleep(Duration::from_secs(1)).await; // 使用 tokio::time::sleep
        }
    });
}

fn main() {
    utils::startup_trace::init();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_context_menu::init())
        .manage(services::vault::state::VaultState::default())
        .manage(services::vault::quick_fill::QuickFillState::default())
        .manage(services::vault::browser_bridge::BrowserBridgeState::default())
        .manage(controller::whiteboard::WhiteboardRefreshState::default())
        .manage(services::quick_sticky::QuickStickyState::default())
        .manage(WindowMaximizeState::default())
        .manage(services::voice::VoiceSessionManager::new())
        .manage(services::note_audit::NoteAuditScanState::default())
        .manage(services::note_audit::NoteAuditHabitWorkerState::default())
        .manage(services::md_reader::MdReaderState::default())
        .manage(services::codex_harness::CodexHarnessState::default());
    utils::startup_trace::mark("rust.builder_ready", serde_json::json!({}));

    let _ = app.setup(|app| {
        utils::startup_trace::mark("rust.setup_enter", serde_json::json!({}));
        let app_config = app.config();
        config::global_variable::init(app_config);
        utils::startup_trace::mark("rust.global_var_init_done", serde_json::json!({}));
        config::global_variable::init_config();
        utils::startup_trace::mark("rust.init_config_done", serde_json::json!({}));
        services::vault::state::spawn_auto_lock(app.handle());
        services::vault::quick_fill::register_saved_shortcut(&app.handle());
        services::vault::browser_bridge::spawn_bridge_server(app.handle());
        services::quick_sticky::register_saved_shortcut(&app.handle());
        services::md_reader::install_macos_open_urls_handler(app.handle());
        let cli_md_paths = services::md_reader::collect_startup_cli_markdown_paths();
        if !cli_md_paths.is_empty() {
            services::md_reader::enqueue_or_emit_paths(&app.handle(), cli_md_paths);
        }

        let main_window = app.get_window("MAIN").unwrap();
        controller::appearance::init(&main_window);
        controller::locale::init(&main_window);

        #[cfg(target_os = "macos")]
        {
            #[allow(unexpected_cfgs)]
            if let Ok(ns_win) = main_window.ns_window() {
                use cocoa::base::{id, nil, YES};
                use objc::{class, msg_send, sel, sel_impl};
                unsafe {
                    let ns_win = ns_win as id;
                    let webview = find_wkwebview(msg_send![ns_win, contentView]);
                    if webview != nil {
                        let responds_gestures: cocoa::base::BOOL = msg_send![
                            webview,
                            respondsToSelector: sel!(setAllowsBackForwardNavigationGestures:)
                        ];
                        if responds_gestures != cocoa::base::NO {
                            let _: () = msg_send![
                                webview,
                                setAllowsBackForwardNavigationGestures: cocoa::base::NO
                            ];
                        }
                    }
                    let _: () = msg_send![ns_win, setTitlebarAppearsTransparent: YES];
                }
            }
            position_traffic_lights(&main_window);
            install_scroll_phase_monitor(main_window.clone());
            install_macos_edit_shortcut_monitor(main_window.clone());
        }
        utils::startup_trace::mark("rust.window_style_done", serde_json::json!({}));

        #[cfg(target_os = "windows")]
        apply_blur(&window, Some((18, 18, 18, 125))).expect("Unsupported platform! 'apply_blur' is only supported on Windows");

        let main_window_clone = main_window.clone();
        main_window.on_window_event(move |event| {
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    main_window_clone.minimize().unwrap();
                    api.prevent_close();
                }
                #[cfg(target_os = "macos")]
                WindowEvent::Resized(_)
                | WindowEvent::Focused(_)
                | WindowEvent::ScaleFactorChanged { .. } => {
                    position_traffic_lights(&main_window_clone);
                }
                _ => {}
            }
        });

        utils::startup_trace::mark("rust.setup_exit", serde_json::json!({}));
        Ok(())
    })
        .on_page_load(|window, payload| {
            utils::startup_trace::mark(
                "rust.on_page_load",
                serde_json::json!({ "url": payload.url() }),
            );
            if utils::startup_trace::is_enabled() {
                let _ = window.eval("window.__RACOON_STARTUP_TRACE__=1;window.__racoonFlushStartupTrace&&window.__racoonFlushStartupTrace();");
            }
            #[cfg(target_os = "macos")]
            if window.label() == "MAIN" {
                position_traffic_lights(&window);
                services::md_reader::show_mask_if_pending(&window);
            }
        })
        .register_uri_scheme_protocol("racoon-asset", |_app, request| {
            let started = std::time::Instant::now();
            let uri = request.uri();
            let parsed = url::Url::parse(uri).ok();
            let raw_path = parsed
                .as_ref()
                .map(|u| u.path().to_string())
                .unwrap_or_default();
            let path = raw_path.trim_start_matches('/');
            let mut parts = path.splitn(2, '/');
            let kind = parts.next().unwrap_or("");
            let raw_hash = parts.next().unwrap_or("");
            let hash = url::form_urlencoded::parse(format!("h={}", raw_hash).as_bytes())
                .next()
                .map(|(_, v)| v.into_owned())
                .unwrap_or_else(|| raw_hash.to_string());

            let lookup = match kind {
                "note" => model::note_store::read_file_bytes_by_hash(&hash),
                "note-thumb" => model::note_store::read_note_thumb_bytes_by_hash(&hash),
                "news-cover" => services::news::read_news_cover_bytes(&hash),
                "wb-pdf" => {
                    // Path format: /wb-pdf/<asset_id_or___local__>/<page>?w=<width>&path=<optional>
                    let mut segs = raw_hash.splitn(2, '/');
                    let raw_aid = segs.next().unwrap_or("");
                    let page_str = segs.next().unwrap_or("1");
                    let aid = url::form_urlencoded::parse(format!("a={}", raw_aid).as_bytes())
                        .next()
                        .map(|(_, v)| v.into_owned())
                        .unwrap_or_else(|| raw_aid.to_string());
                    let page_num = page_str.parse::<u32>().unwrap_or(1).max(1);
                    let mut width: u32 = 1320;
                    let mut local_path: Option<String> = None;
                    if let Some(ref u) = parsed {
                        for (k, v) in u.query_pairs() {
                            if k == "w" {
                                if let Ok(pw) = v.parse::<u32>() {
                                    width = pw;
                                }
                            } else if k == "path" && !v.trim().is_empty() {
                                local_path = Some(v.into_owned());
                            }
                        }
                    }
                    let asset_opt = if aid.is_empty() || aid == "__local__" {
                        None
                    } else {
                        Some(aid.as_str())
                    };
                    match services::pdf_render::render_whiteboard_pdf_page(
                        asset_opt,
                        local_path.as_deref(),
                        page_num,
                        width,
                    ) {
                        Ok(bytes) => Ok(Some((bytes, "image/jpeg".to_string()))),
                        Err(_) => Ok(None),
                    }
                }
                _ => Ok(None),
            };
            let elapsed_ms = started.elapsed().as_secs_f64() * 1000.0;

            let allowed_origin = if cfg!(debug_assertions) {
                "http://localhost:4200"
            } else {
                "tauri://localhost"
            };
            match lookup {
                Ok(Some((bytes, mime))) => {
                    if kind == "note" || elapsed_ms >= 6.0 {
                        let short_hash: String = hash.chars().take(12).collect();
                        append_note_switch_trace_line(format!(
                            "[rust-asset] kind={} hash={} bytes={} ms={:.1}",
                            kind,
                            short_hash,
                            bytes.len(),
                            elapsed_ms
                        ));
                    }
                    let safe_mime = match mime.trim().to_ascii_lowercase().as_str() {
                        "image/png" => "image/png",
                        "image/jpeg" | "image/jpg" => "image/jpeg",
                        "image/webp" => "image/webp",
                        "image/gif" => "image/gif",
                        "image/bmp" => "image/bmp",
                        "image/avif" => "image/avif",
                        "image/heic" => "image/heic",
                        "image/x-icon" | "image/vnd.microsoft.icon" => "image/x-icon",
                        "audio/webm" => "audio/webm",
                        "audio/mp4" => "audio/mp4",
                        "audio/mpeg" => "audio/mpeg",
                        "audio/wav" => "audio/wav",
                        "audio/ogg" => "audio/ogg",
                        _ => "application/octet-stream",
                    };
                    tauri::http::ResponseBuilder::new()
                        .status(200)
                        .header("Content-Type", safe_mime)
                        .header("X-Content-Type-Options", "nosniff")
                        .header("Content-Security-Policy", "default-src 'none'; sandbox")
                        .header("Cache-Control", "public, max-age=31536000, immutable")
                        .header("Access-Control-Allow-Origin", allowed_origin)
                        .body(bytes)
                }
                Ok(None) => tauri::http::ResponseBuilder::new()
                    .status(404)
                    .header("X-Content-Type-Options", "nosniff")
                    .header("Access-Control-Allow-Origin", allowed_origin)
                    .body(Vec::new()),
                Err(_) => tauri::http::ResponseBuilder::new()
                    .status(500)
                    .header("X-Content-Type-Options", "nosniff")
                    .header("Access-Control-Allow-Origin", allowed_origin)
                    .body(Vec::new()),
            }
        })
        .invoke_handler(tauri::generate_handler![
            note_switch_trace_log_ctrl,
            read_clipboard_ctrl,
            startup_trace_report_ctrl,
            window_toggle_maximize_prepare_ctrl,
            window_toggle_maximize_commit_ctrl,
            controller::output::backup_delete_ctrl,
            controller::output::output_data_ctrl,
            controller::output::import_data_ctrl,
            controller::output::output_dir_list_ctrl,
            controller::system_info::get_system_info_ctrl,
            controller::differences::search_content_diff_ctrl,
            controller::tokenization::token_split_ctrl,
            controller::easy_util::easy_util_for_icons_ctrl,
            controller::easy_util::easy_util_for_open_folder_ctl,
            controller::easy_util::easy_util_copy_image_ctrl,
            controller::easy_util::easy_util_for_base64_ctrl,
            controller::easy_util::easy_util_for_md5_ctrl,
            controller::easy_util::easy_util_for_url_ctrl,
            controller::easy_util::easy_util_for_aes_cbc_ctrl,
            controller::easy_util::easy_util_for_aes_gcm_ctrl,
            controller::easy_util::easy_util_for_rsa_sm2_ctrl,
            controller::easy_util::easy_util_for_hash_sm3_ctrl,
            controller::easy_util::easy_util_for_aes_sm4_ctrl,
            controller::easy_util::easy_util_totp_ctrl,
            controller::note_tags::note_tags_generate_tags,
            controller::note::note_add_ctrl,
            controller::note::note_update_ctrl,
            controller::note::note_delete_ctrl,
            controller::note::note_batch_add_ctrl,
            controller::note::note_generate_vector_ctrl,
            controller::appearance::appearance_get_ctrl,
            controller::appearance::appearance_set_ctrl,
            controller::locale::locale_get_ctrl,
            controller::locale::locale_set_ctrl,
            controller::config::update_config_ctrl,
            controller::config::get_config_ctrl,
            controller::vault::vault_status,
            controller::vault::vault_setup,
            controller::vault::vault_unlock,
            controller::vault::vault_unlock_touch_id,
            controller::vault::vault_enable_touch_id,
            controller::vault::vault_disable_touch_id,
            controller::vault::vault_recover,
            controller::vault::vault_lock,
            controller::vault::vault_touch,
            controller::vault::vault_change_master_password,
            controller::vault::vault_create_recovery_key,
            controller::vault::vault_update_settings,
            controller::vault::vault_list,
            controller::vault::vault_get_item,
            controller::vault::vault_get_item_for_edit,
            controller::vault::vault_save_item,
            controller::vault::vault_deepseek_settings,
            controller::vault::vault_deepseek_save_settings,
            controller::vault::vault_start_import,
            controller::vault::vault_advance_import,
            controller::vault::vault_cancel_import,
            controller::vault::vault_import_draft,
            controller::vault::vault_set_favorite,
            controller::vault::vault_set_favorite_items,
            controller::vault::vault_trash_item,
            controller::vault::vault_trash_items,
            controller::vault::vault_restore_item,
            controller::vault::vault_restore_items,
            controller::vault::vault_delete_item,
            controller::vault::vault_delete_items,
            controller::vault::vault_empty_trash,
            controller::vault::vault_get_layout,
            controller::vault::vault_set_layout,
            controller::vault::vault_seed_test_items,
            controller::vault::vault_delete_test_items,
            controller::vault::vault_reveal,
            controller::vault::vault_copy,
            controller::vault::vault_copy_text,
            controller::vault::vault_totp,
            controller::vault::vault_generate_password,
            controller::vault::vault_password_strength,
            controller::vault::vault_audit,
            controller::vault::vault_backup_now,
            controller::vault::vault_open_backup_dir,
            controller::vault::vault_quick_fill_get_config,
            controller::vault::vault_quick_fill_set_config,
            controller::vault::vault_quick_fill_update_glass,
            controller::vault::vault_quick_fill_toggle_preview,
            controller::vault::vault_quick_fill_replay_animation,
            controller::vault::vault_quick_fill_capture_snapshot,
            controller::vault::vault_quick_fill_set_warp_mode,
            controller::vault::vault_quick_fill_finish_close,
            controller::vault::vault_quick_fill_check_accessibility,
            controller::vault::vault_quick_fill_request_accessibility,
            controller::vault::vault_quick_fill_open,
            controller::vault::vault_quick_fill_dismiss,
            controller::vault::vault_quick_fill_resize,
            controller::vault::vault_quick_fill_get_context,
            controller::vault::vault_quick_fill_execute,
            controller::vault::vault_chrome_ext_status,
            controller::vault::vault_chrome_ext_install,
            controller::vault::vault_chrome_ext_reveal_dir,
            controller::whiteboard::whiteboard_set_display_refresh,
            controller::whiteboard::whiteboard_list,
            controller::whiteboard::whiteboard_get,
            controller::whiteboard::whiteboard_create,
            controller::whiteboard::whiteboard_save,
            controller::whiteboard::whiteboard_rename,
            controller::whiteboard::whiteboard_set_pinned,
            controller::whiteboard::whiteboard_duplicate,
            controller::whiteboard::whiteboard_delete,
            controller::whiteboard::whiteboard_save_asset,
            controller::whiteboard::whiteboard_read_asset,
            controller::whiteboard::whiteboard_gc_assets,
            controller::whiteboard::whiteboard_get_quick_sticky_board,
            controller::whiteboard::quick_sticky_spawn,
            controller::whiteboard::quick_sticky_list_nodes,
            controller::whiteboard::quick_sticky_open_main_app,
            controller::whiteboard::quick_sticky_get_node,
            controller::whiteboard::quick_sticky_upsert,
            controller::whiteboard::quick_sticky_delete_node,
            controller::whiteboard::quick_sticky_set_always_on_top,
            controller::whiteboard::quick_sticky_get_shortcut,
            controller::whiteboard::quick_sticky_set_shortcut,
            controller::whiteboard::whiteboard_search_global,
            controller::whiteboard::whiteboard_ocr_asset,
            controller::whiteboard::whiteboard_index_missing_ocr,
            controller::whiteboard::whiteboard_transfer_nodes,
            controller::whiteboard::whiteboard_list_snapshots,
            controller::whiteboard::whiteboard_create_snapshot,
            controller::whiteboard::whiteboard_restore_snapshot,
            controller::whiteboard::whiteboard_export_package,
            controller::whiteboard::whiteboard_import_package,
            controller::whiteboard::whiteboard_fetch_link_meta,
            controller::whiteboard::whiteboard_inspect_embed_url,
            controller::whiteboard::whiteboard_open_web_window,
            controller::whiteboard::whiteboard_stat_local_file,
            controller::whiteboard::whiteboard_quicklook_file,
            controller::whiteboard::whiteboard_open_local_file,
            controller::whiteboard::whiteboard_quicklook_asset,
            controller::whiteboard::whiteboard_open_asset,
            controller::whiteboard::whiteboard_pdf_inspect,
            controller::whiteboard::whiteboard_pdf_prefetch,
            controller::whiteboard::whiteboard_pdf_render_page,
            controller::whiteboard::whiteboard_import_local_image,
            controller::whiteboard::whiteboard_migrate_flowcharts,
            controller::whiteboard::whiteboard_apply_collab_upsert,
            controller::whiteboard::whiteboard_apply_collab_delete,
            controller::whiteboard::whiteboard_sync_asset_now,
            controller::whiteboard::whiteboard_download_asset_now,
            controller::ocr::ocr_image_text,
            controller::voice::voice_get_status,
            controller::voice::voice_set_config,
            controller::voice::voice_prewarm,
            controller::voice::voice_start,
            controller::voice::voice_stop,
            controller::voice::voice_cancel,
            controller::voice::voice_download_paraformer,
            controller::voice::voice_download_sensevoice,
            controller::voice::voice_cancel_download,
            controller::voice::voice_delete_paraformer,
            controller::voice::voice_delete_sensevoice,
            controller::voice::voice_install_apple_asset,
            controller::voice::voice_open_model_dir,
            controller::note_audit::note_audit_get_state,
            controller::note_audit::note_audit_save_settings,
            controller::note_audit::note_audit_get_llm_config,
            controller::note_audit::note_audit_save_llm_config,
            controller::note_audit::note_audit_test_llm,
            controller::note_audit::note_audit_start_scan,
            controller::note_audit::note_audit_cancel_scan,
            controller::note_audit::note_audit_set_protected,
            controller::note_audit::note_audit_record_feedback,
            controller::note_audit::note_audit_trigger_habit_synthesis,
            controller::note_audit::note_audit_delete_feedback,
            controller::note_audit::note_audit_clear_feedback,
            controller::note_audit::note_audit_toggle_muted_trait,
            controller::md_reader::md_reader_take_pending_files,
            controller::md_reader::md_reader_take_pending_payloads,
            controller::md_reader::md_reader_read_file,
            controller::md_reader::md_reader_read_local_asset,
            controller::md_reader::md_reader_reveal_in_finder,
            controller::md_reader::md_reader_get_default_app_status,
            controller::md_reader::md_reader_set_default_app,
            controller::md_reader::md_reader_sync_open_state,
            controller::bookmark::bookmark_get_board,
            controller::bookmark::bookmark_create_space,
            controller::bookmark::bookmark_update_space,
            controller::bookmark::bookmark_delete_space,
            controller::bookmark::bookmark_create_category,
            controller::bookmark::bookmark_update_category,
            controller::bookmark::bookmark_delete_category,
            controller::bookmark::bookmark_reorder_categories,
            controller::bookmark::bookmark_create_item,
            controller::bookmark::bookmark_update_item,
            controller::bookmark::bookmark_delete_item,
            controller::bookmark::bookmark_move_item,
            controller::bookmark::bookmark_record_visit,
            controller::bookmark::bookmark_fetch_meta,
            controller::bookmark::bookmark_refresh_item_meta,
            controller::bookmark::bookmark_list_chrome_profiles,
            controller::bookmark::bookmark_sync_chrome_profile,
            controller::bookmark::bookmark_import_html,
            controller::bookmark::bookmark_export_html,
            controller::bookmark::bookmark_start_favicon_queue,
            controller::bookmark::bookmark_text_import_engine_info,
            controller::bookmark::bookmark_text_import_start,
            controller::bookmark::bookmark_text_import_advance,
            controller::bookmark::bookmark_text_import_cancel,
            controller::note_store::note_store_status,
            controller::note_store::note_store_get_note_summaries,
            controller::note_store::note_store_get_note_audit_inputs,
            controller::note_store::note_store_get_all_notes,
            controller::note_store::note_store_search_notes,
            controller::note_store::note_store_get_note,
            controller::note_store::note_store_add_note,
            controller::note_store::note_store_update_note,
            controller::note_store::note_store_delete_note,
            controller::note_store::note_store_dedup_trash,
            controller::note_store::note_store_get_all_files,
            controller::note_store::note_store_get_all_file_summaries,
            controller::note_store::note_store_get_file,
            controller::note_store::note_store_add_file,
            controller::note_store::note_store_update_file,
            controller::note_store::note_store_delete_file,
            controller::note_store::note_store_get_all_image_configs,
            controller::note_store::note_store_get_image_config,
            controller::news::news_get_connection_status,
            controller::news::news_save_custom_config,
            controller::news::news_sync_now,
            controller::news::news_list_local,
            controller::news::news_get_item,
            controller::news::news_mark_read,
            controller::news::news_mark_all_read,
            controller::news::news_mark_saved_note,
            controller::news::news_read_cover_base64,
            controller::news::news_read_inline_image,
            controller::news::news_dislike_item,
            controller::news::news_get_profile,
            controller::news::news_save_profile,
            controller::news::news_list_agents,
            controller::news::news_create_agent,
            controller::news::news_reissue_agent,
            controller::news::news_revoke_agent,
            controller::news::news_list_reports,
            controller::news::news_resolve_report,
            controller::codex::codex_harness_status,
            controller::codex::codex_harness_probe,
            controller::codex::codex_news_start_thread,
            controller::codex::codex_news_send_turn,
            controller::codex::codex_news_predict,
            controller::codex::codex_news_cancel_prediction,
            controller::codex::codex_news_interrupt,
            controller::codex::codex_news_close_thread,
            controller::note_store::note_store_add_image_config,
            controller::note_store::note_store_update_image_config,
            controller::note_store::note_store_delete_image_config,
            controller::note_store::note_store_get_all_visits,
            controller::note_store::note_store_get_visit,
            controller::note_store::note_store_add_visit,
            controller::note_store::note_store_update_visit,
            controller::note_store::note_store_delete_visit,
            controller::note_store::note_store_migrate_begin,
            controller::note_store::note_store_migrate_notes,
            controller::note_store::note_store_migrate_file,
            controller::note_store::note_store_migrate_image_configs,
            controller::note_store::note_store_migrate_visits,
            controller::note_store::note_store_migrate_commit,
            controller::cloud_sync::cloud_sync_get_status,
            controller::cloud_sync::cloud_sync_preflight,
            controller::cloud_sync::cloud_sync_check_subdomain,
            controller::cloud_sync::cloud_sync_deploy,
            controller::cloud_sync::cloud_sync_check_health,
            controller::cloud_sync::cloud_sync_connect_existing,
            controller::cloud_sync::cloud_sync_disconnect,
            controller::cloud_sync::cloud_sync_setup_encryption,
            controller::cloud_sync::cloud_sync_now,
            controller::cloud_sync::cloud_sync_set_enabled,
            controller::cloud_sync::cloud_sync_set_auto_sync,
            controller::cloud_sync::cloud_sync_resume_auto_sync,
            controller::cloud_sync::cloud_sync_get_quota,
            controller::cloud_sync::cloud_sync_set_quota_policy,
            controller::cloud_sync::cloud_sync_get_presence,
            controller::cloud_sync::cloud_sync_mtls_get_state,
            controller::cloud_sync::cloud_sync_mtls_enable_hostname,
            controller::cloud_sync::cloud_sync_mtls_issue_desktop,
            controller::cloud_sync::cloud_sync_mtls_issue_device,
            controller::cloud_sync::cloud_sync_mtls_revoke_cert,
            controller::cloud_sync::cloud_sync_mtls_set_strict,
            controller::cloud_sync::cloud_sync_collab_get_context,
            controller::cloud_sync::cloud_sync_collab_join,
            controller::cloud_sync::cloud_sync_collab_send,
            controller::cloud_sync::cloud_sync_collab_leave,
            controller::cloud_sync::cloud_sync_set_safety_policy,
            controller::cloud_sync::cloud_sync_resolve_safety_alert,
            controller::cloud_sync::cloud_sync_list_r2_snapshots,
            controller::cloud_sync::cloud_sync_create_r2_snapshot,
            controller::cloud_sync::cloud_sync_restore_r2_snapshot,
            controller::cloud_sync::cloud_sync_delete_r2_snapshot,
            controller::cloud_sync::cloud_sync_gc_orphan_assets,
            controller::cloud_sync::cloud_sync_submit_yjs_merge,
            controller::backup::backup_get_overview,
            controller::backup::backup_save_config,
            controller::backup::backup_create_now,
            controller::backup::backup_verify_snapshot,
            controller::backup::backup_restore_snapshot,
            controller::backup::backup_delete_snapshot,
            controller::backup::backup_export_bundle,
            controller::backup::backup_import_bundle,
            controller::backup::backup_open_dir,
            controller::backup::backup_delete_legacy_bin,
            controller::updater::app_update_get_config,
            controller::updater::app_update_save_config,
            controller::updater::app_update_check,
            controller::updater::app_update_install,
        ])
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|app, event| {
            match event {
                tauri::RunEvent::Ready => {
                    services::quick_sticky::install_dock_reopen_handler(app.clone());
                    services::cloud_sync::scheduler::spawn_background_scheduler(app.clone());
                    if std::env::args().any(|a| a == "--apply-update") {
                        let app_for_upd = app.clone();
                        tauri::async_runtime::spawn(async move {
                            tokio::time::sleep(std::time::Duration::from_millis(1500)).await;
                            if let Err(err) = services::updater::download_and_install_update(app_for_upd).await {
                                eprintln!("[racoon-updater] --apply-update failed: {err}");
                            }
                        });
                    }
                }
                tauri::RunEvent::Exit => {
                    services::cloud_sync::collab::leave_all_rooms();
                    // Graceful exit safety capture: no-op (<5ms) when nothing changed since last backup
                    let _ = services::backup::run_stable_auto_backup_if_changed("退出前自动补备", true);
                    app.state::<services::codex_harness::CodexHarnessState>().shutdown_blocking();
                    app.state::<services::vault::state::VaultState>().lock();
                }
                _ => {}
            }
        });
}


