use crate::{
    msg_echo, msg_unpack, services::app_db, services::vault::quick_fill::QUICK_FILL_WINDOW_LABEL,
};
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{Manager, Window};

// This one non-sensitive preference must be available before SQLCipher unlock.
fn read_prefs(path: &std::path::Path) -> Option<Appearance> {
    let conn =
        rusqlite::Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
            .ok()?;
    let raw: String = conn
        .query_row("SELECT value FROM appearance WHERE id=1", [], |r| r.get(0))
        .ok()?;
    serde_json::from_str(&raw).ok()
}

fn save_prefs(path: &std::path::Path, prefs: Appearance) -> rusqlite::Result<()> {
    let conn = rusqlite::Connection::open(path)?;
    conn.execute_batch("CREATE TABLE IF NOT EXISTS appearance (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL)")?;
    conn.execute(
        "INSERT OR REPLACE INTO appearance(id, value) VALUES(1, ?1)",
        [serde_json::to_string(&prefs).unwrap()],
    )?;
    Ok(())
}

#[derive(Clone, Copy, Default, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum Mode {
    #[default]
    Obsidian,
    #[serde(alias = "glacier")]
    Snow,
    System,
}

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Appearance {
    mode: Mode,
    glass: bool,
    spotlight: bool,
    reduce_motion: bool,
}

impl Default for Appearance {
    fn default() -> Self {
        Self {
            mode: Mode::Obsidian,
            glass: true,
            spotlight: true,
            reduce_motion: false,
        }
    }
}

pub fn init(window: &Window) {
    let prefs = app_db::app_dir()
        .ok()
        .and_then(|dir| read_prefs(&dir.join("appearance.sqlite3")))
        .unwrap_or_default();
    window.manage(Mutex::new(prefs));
    apply(window, false);
}

// Called only on the AppKit main thread. Floating windows keep their transparent backing.
#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
pub fn apply(window: &Window, vibrant: bool) {
    use cocoa::base::{id, nil, NO};
    use cocoa::foundation::NSString;
    use objc::{class, msg_send, sel, sel_impl};
    let mode = window.state::<Mutex<Appearance>>().lock().unwrap().mode;
    let Ok(raw) = window.ns_window() else { return };
    unsafe {
        let win = raw as id;
        let name = match mode {
            Mode::System => None,
            Mode::Snow => Some("NSAppearanceNameAqua"),
            Mode::Obsidian if vibrant => Some("NSAppearanceNameVibrantDark"),
            Mode::Obsidian => Some("NSAppearanceNameDarkAqua"),
        };
        let appearance: id = name.map_or(nil, |s| {
            let ns = NSString::alloc(nil).init_str(s);
            let value: id = msg_send![class!(NSAppearance), appearanceNamed: ns];
            let _: () = msg_send![ns, release];
            value
        });
        // nil restores inheritance, including live macOS appearance changes.
        let _: () = msg_send![win, setAppearance: appearance];
        if window.label() != "MAIN" {
            return;
        }
        let bg: id = match mode {
            Mode::System => msg_send![class!(NSColor), windowBackgroundColor],
            _ => {
                let (r, g, b) = match mode {
                    Mode::Snow => (231.0_f64, 238.0_f64, 239.0_f64),
                    _ => (30.0_f64, 31.0_f64, 34.0_f64),
                };
                msg_send![class!(NSColor), colorWithSRGBRed: r / 255.0 green: g / 255.0 blue: b / 255.0 alpha: 1.0_f64]
            }
        };
        let _: () = msg_send![win, setBackgroundColor: bg];
        let view = crate::find_wkwebview(msg_send![win, contentView]);
        if view != nil {
            let can_set: cocoa::base::BOOL =
                msg_send![view, respondsToSelector: sel!(setUnderPageBackgroundColor:)];
            if can_set != NO {
                let _: () = msg_send![view, setUnderPageBackgroundColor: bg];
            }
        }
    }
}

#[cfg(not(target_os = "macos"))]
pub fn apply(_: &Window, _: bool) {}

#[tauri::command]
pub fn appearance_get_ctrl(window: Window) -> String {
    let prefs = *window.state::<Mutex<Appearance>>().lock().unwrap();
    msg_echo!(prefs, 1)
}

#[tauri::command]
pub fn appearance_set_ctrl(window: Window, msg: String) -> String {
    if window.label() != "MAIN" {
        return msg_echo!((), -1);
    }
    let Ok(prefs) = msg_unpack!(&msg, Appearance) else {
        return msg_echo!((), -1);
    };
    let Ok(dir) = app_db::app_dir() else {
        return msg_echo!((), -1, "数据目录不可用");
    };
    if save_prefs(&dir.join("appearance.sqlite3"), prefs).is_err() {
        return msg_echo!((), -1, "无法保存外观设置");
    }
    *window.state::<Mutex<Appearance>>().lock().unwrap() = prefs;
    apply(&window, false);
    if let Some(panel) = window.get_window(QUICK_FILL_WINDOW_LABEL) {
        let glass = crate::services::vault::quick_fill::load_config().glass;
        apply(&panel, glass.appearance == "vibrant_dark");
        let _ = panel.emit("RACOON_APPEARANCE", prefs);
    }
    msg_echo!(prefs, 1)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn appearance_cold_start() {
        let path =
            std::env::temp_dir().join(format!("racoon-theme-{}.sqlite3", uuid::Uuid::new_v4()));
        assert!(read_prefs(&path).is_none());
        assert!(!path.exists());
        save_prefs(&path, Appearance::default()).unwrap();
        let mut prefs = read_prefs(&path).unwrap();
        assert!(matches!(prefs.mode, Mode::Obsidian));
        prefs.mode = Mode::Snow;
        save_prefs(&path, prefs).unwrap();
        let snow = read_prefs(&path).unwrap();
        assert!(matches!(snow.mode, Mode::Snow));
        assert_eq!(serde_json::to_value(snow).unwrap()["mode"], "snow");
        prefs.mode = Mode::System;
        prefs.spotlight = false;
        save_prefs(&path, prefs).unwrap();
        let restored = read_prefs(&path).unwrap();
        assert!(matches!(restored.mode, Mode::System));
        assert!(!restored.spotlight);
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn appearance_payload() {
        let prefs: Appearance =
            serde_json::from_str(r#"{"mode":"glacier","reduceMotion":true}"#).unwrap();
        assert_eq!(
            serde_json::to_value(prefs).unwrap(),
            json!({"mode":"snow","reduceMotion":true,"glass":true,"spotlight":true})
        );
        assert!(serde_json::from_str::<Appearance>(r#"{"mode":"unknown"}"#).is_err());
    }
}
