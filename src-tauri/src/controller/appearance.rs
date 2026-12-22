use crate::{
    msg_echo, msg_unpack, services::app_db, services::vault::quick_fill::QUICK_FILL_WINDOW_LABEL,
};
use serde::{Deserialize, Deserializer, Serialize};
use std::sync::Mutex;
use tauri::{Manager, Window};

const DEFAULT_MODE: &str = "obsidian";
const DEFAULT_DARK_RGB: (f64, f64, f64) = (30.0, 31.0, 34.0);
const DEFAULT_SNOW_RGB: (f64, f64, f64) = (231.0, 238.0, 239.0);

fn default_mode() -> String {
    DEFAULT_MODE.to_string()
}

fn is_valid_theme_id(s: &str) -> bool {
    if s.is_empty() || s.len() > 32 {
        return false;
    }
    let mut chars = s.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    if !first.is_ascii_lowercase() && !first.is_ascii_digit() {
        return false;
    }
    chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_')
}

fn normalize_mode_str(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().to_ascii_lowercase();
    let mapped = if trimmed == "glacier" {
        "snow"
    } else {
        trimmed.as_str()
    };
    if is_valid_theme_id(mapped) {
        Ok(mapped.to_string())
    } else {
        Err(format!("invalid appearance mode: {raw}"))
    }
}

fn deserialize_mode<'de, D>(deserializer: D) -> Result<String, D::Error>
where
    D: Deserializer<'de>,
{
    let raw = String::deserialize(deserializer)?;
    normalize_mode_str(&raw).map_err(serde::de::Error::custom)
}

fn parse_hex_rgb(hex: &str) -> Option<(f64, f64, f64)> {
    let trimmed = hex.trim().strip_prefix('#')?;
    if trimmed.len() != 6 || !trimmed.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let r = u8::from_str_radix(&trimmed[0..2], 16).ok()? as f64;
    let g = u8::from_str_radix(&trimmed[2..4], 16).ok()? as f64;
    let b = u8::from_str_radix(&trimmed[4..6], 16).ok()? as f64;
    Some((r, g, b))
}

fn resolve_scheme(prefs: &Appearance) -> Option<&'static str> {
    if prefs.mode == "system" {
        return None;
    }
    match prefs.resolved_scheme.as_deref() {
        Some("light") => Some("light"),
        Some("dark") => Some("dark"),
        _ if prefs.mode == "snow" => Some("light"),
        _ => Some("dark"),
    }
}

fn resolve_bg_rgb(prefs: &Appearance) -> Option<(f64, f64, f64)> {
    if prefs.mode == "system" {
        return None;
    }
    if let Some(hex) = prefs.resolved_bg_hex.as_deref() {
        if let Some(rgb) = parse_hex_rgb(hex) {
            return Some(rgb);
        }
    }
    if prefs.mode == "snow" {
        Some(DEFAULT_SNOW_RGB)
    } else {
        Some(DEFAULT_DARK_RGB)
    }
}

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

fn save_prefs(path: &std::path::Path, prefs: &Appearance) -> rusqlite::Result<()> {
    let conn = rusqlite::Connection::open(path)?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS appearance (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL)",
    )?;
    conn.execute(
        "INSERT OR REPLACE INTO appearance(id, value) VALUES(1, ?1)",
        [serde_json::to_string(prefs).unwrap()],
    )?;
    Ok(())
}

#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Appearance {
    #[serde(default = "default_mode", deserialize_with = "deserialize_mode")]
    pub mode: String,
    /// Frontend-resolved color polarity ("dark" | "light") for dynamic native NSAppearance.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resolved_scheme: Option<String>,
    /// Frontend-resolved window background hex ("#RRGGBB") for zero-flash native NSWindow chrome.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resolved_bg_hex: Option<String>,
}

impl Default for Appearance {
    fn default() -> Self {
        Self {
            mode: default_mode(),
            resolved_scheme: None,
            resolved_bg_hex: None,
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
    let prefs = window.state::<Mutex<Appearance>>().lock().unwrap().clone();
    let Ok(raw) = window.ns_window() else { return };
    unsafe {
        let win = raw as id;
        let name = match resolve_scheme(&prefs) {
            None => None,
            Some("light") => Some("NSAppearanceNameAqua"),
            Some(_) if vibrant => Some("NSAppearanceNameVibrantDark"),
            Some(_) => Some("NSAppearanceNameDarkAqua"),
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
        let bg: id = match resolve_bg_rgb(&prefs) {
            None => msg_send![class!(NSColor), windowBackgroundColor],
            Some((r, g, b)) => {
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
    let prefs = window.state::<Mutex<Appearance>>().lock().unwrap().clone();
    msg_echo!(prefs, 1)
}

#[tauri::command]
pub fn appearance_set_ctrl(window: Window, msg: String) -> String {
    if window.label() != "MAIN" {
        return msg_echo!((), -1);
    }
    let Ok(mut prefs) = msg_unpack!(&msg, Appearance) else {
        return msg_echo!((), -1);
    };
    // Sanitize optional native hints before persisting.
    prefs.resolved_scheme = prefs
        .resolved_scheme
        .as_deref()
        .filter(|s| *s == "dark" || *s == "light")
        .map(str::to_string);
    prefs.resolved_bg_hex = prefs
        .resolved_bg_hex
        .as_deref()
        .filter(|hex| parse_hex_rgb(hex).is_some())
        .map(str::to_string);

    let Ok(dir) = app_db::app_dir() else {
        return msg_echo!((), -1, crate::tr!("数据目录不可用", "資料目錄無法使用", "Data directory unavailable"));
    };
    if save_prefs(&dir.join("appearance.sqlite3"), &prefs).is_err() {
        return msg_echo!((), -1, crate::tr!("无法保存外观设置", "無法儲存外觀設定", "Failed to save appearance settings"));
    }
    *window.state::<Mutex<Appearance>>().lock().unwrap() = prefs.clone();
    apply(&window, false);

    // Sync native appearance and broadcast event to every secondary window (quick fill, quick sticky, etc.).
    let quick_fill_vibrant =
        crate::services::vault::quick_fill::load_config().glass.appearance == "vibrant_dark";
    for (label, secondary) in window.windows() {
        if label == "MAIN" {
            continue;
        }
        let vibrant = label == QUICK_FILL_WINDOW_LABEL && quick_fill_vibrant;
        apply(&secondary, vibrant);
        let _ = secondary.emit("RACOON_APPEARANCE", prefs.clone());
    }
    msg_echo!(prefs, 1)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn appearance_cold_start() {
        let path =
            std::env::temp_dir().join(format!("racoon-theme-{}.sqlite3", uuid::Uuid::new_v4()));
        assert!(read_prefs(&path).is_none());
        assert!(!path.exists());
        save_prefs(&path, &Appearance::default()).unwrap();
        let mut prefs = read_prefs(&path).unwrap();
        assert_eq!(prefs.mode, "obsidian");
        prefs.mode = "snow".to_string();
        save_prefs(&path, &prefs).unwrap();
        let snow = read_prefs(&path).unwrap();
        assert_eq!(snow.mode, "snow");
        assert_eq!(serde_json::to_value(&snow).unwrap()["mode"], "snow");
        prefs.mode = "system".to_string();
        save_prefs(&path, &prefs).unwrap();
        let restored = read_prefs(&path).unwrap();
        assert_eq!(restored.mode, "system");
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn appearance_payload_and_dynamic_skins() {
        // Legacy persisted fields (glass/spotlight/reduceMotion) are ignored gracefully.
        let legacy: Appearance =
            serde_json::from_str(r#"{"mode":"glacier","reduceMotion":true,"glass":false}"#).unwrap();
        assert_eq!(
            serde_json::to_value(&legacy).unwrap(),
            json!({"mode":"snow"})
        );
        assert_eq!(resolve_scheme(&legacy), Some("light"));
        assert_eq!(resolve_bg_rgb(&legacy), Some(DEFAULT_SNOW_RGB));

        // Future custom theme IDs work without Rust enum changes.
        let custom: Appearance = serde_json::from_str(
            r##"{"mode":"paper-ink","resolvedScheme":"light","resolvedBgHex":"#f7f3eb"}"##,
        )
        .unwrap();
        assert_eq!(custom.mode, "paper-ink");
        assert_eq!(resolve_scheme(&custom), Some("light"));
        assert_eq!(resolve_bg_rgb(&custom), Some((247.0, 243.0, 235.0)));

        // Reject malformed/control characters in mode.
        assert!(serde_json::from_str::<Appearance>(r#"{"mode":""}"#).is_err());
        assert!(serde_json::from_str::<Appearance>(r#"{"mode":"../bad"}"#).is_err());
    }
}
