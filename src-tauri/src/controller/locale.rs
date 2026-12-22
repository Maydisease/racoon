use crate::{msg_echo, msg_unpack, services::app_db};
use serde::{Deserialize, Deserializer, Serialize};
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::Mutex;
use tauri::{Manager, Window};

const DEFAULT_LOCALE_MODE: &str = "system";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Locale {
    ZhCn = 0,
    ZhTw = 1,
    En = 2,
}

static ACTIVE_LOCALE: AtomicU8 = AtomicU8::new(Locale::ZhCn as u8);

pub fn current_locale() -> Locale {
    match ACTIVE_LOCALE.load(Ordering::Relaxed) {
        1 => Locale::ZhTw,
        2 => Locale::En,
        _ => Locale::ZhCn,
    }
}

pub fn set_active_locale(locale: Locale) {
    ACTIVE_LOCALE.store(locale as u8, Ordering::Relaxed);
}

#[inline]
pub fn pick<'a>(zh_cn: &'a str, zh_tw: &'a str, en: &'a str) -> &'a str {
    match current_locale() {
        Locale::ZhCn => zh_cn,
        Locale::ZhTw => zh_tw,
        Locale::En => en,
    }
}

pub fn parse_locale_tag(raw: &str) -> Locale {
    let lower = raw.trim().to_ascii_lowercase();
    if lower.starts_with("zh") {
        if lower.contains("hant")
            || lower.contains("-tw")
            || lower.contains("-hk")
            || lower.contains("-mo")
            || lower.contains("_tw")
            || lower.contains("_hk")
            || lower.contains("_mo")
        {
            return Locale::ZhTw;
        }
        return Locale::ZhCn;
    }
    if lower.is_empty() {
        return Locale::ZhCn;
    }
    Locale::En
}

#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
fn detect_system_locale() -> Locale {
    use cocoa::base::{id, nil};
    use objc::{class, msg_send, sel, sel_impl};
    unsafe {
        let langs: id = msg_send![class!(NSLocale), preferredLanguages];
        if langs != nil {
            let count: usize = msg_send![langs, count];
            if count > 0 {
                let first: id = msg_send![langs, objectAtIndex: 0usize];
                if first != nil {
                    let utf8: *const std::os::raw::c_char = msg_send![first, UTF8String];
                    if !utf8.is_null() {
                        if let Ok(s) = std::ffi::CStr::from_ptr(utf8).to_str() {
                            return parse_locale_tag(s);
                        }
                    }
                }
            }
        }
    }
    if let Ok(lang) = std::env::var("LANG") {
        return parse_locale_tag(&lang);
    }
    Locale::ZhCn
}

#[cfg(not(target_os = "macos"))]
fn detect_system_locale() -> Locale {
    if let Ok(lang) = std::env::var("LANG") {
        return parse_locale_tag(&lang);
    }
    Locale::ZhCn
}

fn resolve_prefs_locale(prefs: &LocalePrefs) -> Locale {
    if let Some(resolved) = prefs.resolved_locale.as_deref() {
        return match resolved {
            "zh-CN" => Locale::ZhCn,
            "zh-TW" => Locale::ZhTw,
            "en" => Locale::En,
            _ => detect_system_locale(),
        };
    }
    match prefs.mode.as_str() {
        "zh-CN" => Locale::ZhCn,
        "zh-TW" => Locale::ZhTw,
        "en" => Locale::En,
        _ => detect_system_locale(),
    }
}

fn default_mode() -> String {
    DEFAULT_LOCALE_MODE.to_string()
}

fn normalize_locale_mode(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    let lower = trimmed.to_ascii_lowercase();
    let mapped = match lower.as_str() {
        "system" | "auto" => "system",
        "zh-cn" | "zh-hans" | "zh-hans-cn" | "zh" => "zh-CN",
        "zh-tw" | "zh-hk" | "zh-mo" | "zh-hant" | "zh-hant-tw" | "zh-hant-hk" => "zh-TW",
        "en" | "en-us" | "en-gb" => "en",
        _ => return Err(format!("invalid locale mode: {raw}")),
    };
    Ok(mapped.to_string())
}

fn deserialize_mode<'de, D>(deserializer: D) -> Result<String, D::Error>
where
    D: Deserializer<'de>,
{
    let raw = String::deserialize(deserializer)?;
    normalize_locale_mode(&raw).map_err(serde::de::Error::custom)
}

#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct LocalePrefs {
    #[serde(default = "default_mode", deserialize_with = "deserialize_mode")]
    pub mode: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resolved_locale: Option<String>,
}

impl Default for LocalePrefs {
    fn default() -> Self {
        Self {
            mode: default_mode(),
            resolved_locale: None,
        }
    }
}

// Non-sensitive display preference available before SQLCipher unlock.
fn read_prefs(path: &std::path::Path) -> Option<LocalePrefs> {
    let conn =
        rusqlite::Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
            .ok()?;
    let raw: String = conn
        .query_row("SELECT value FROM locale WHERE id=1", [], |r| r.get(0))
        .ok()?;
    serde_json::from_str(&raw).ok()
}

fn save_prefs(path: &std::path::Path, prefs: &LocalePrefs) -> rusqlite::Result<()> {
    let conn = rusqlite::Connection::open(path)?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS locale (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL)",
    )?;
    conn.execute(
        "INSERT OR REPLACE INTO locale(id, value) VALUES(1, ?1)",
        [serde_json::to_string(prefs).unwrap()],
    )?;
    Ok(())
}

pub fn init(window: &Window) {
    let prefs = app_db::app_dir()
        .ok()
        .and_then(|dir| read_prefs(&dir.join("locale.sqlite3")))
        .unwrap_or_default();
    set_active_locale(resolve_prefs_locale(&prefs));
    window.manage(Mutex::new(prefs));
}

#[tauri::command]
pub fn locale_get_ctrl(window: Window) -> String {
    let prefs = window.state::<Mutex<LocalePrefs>>().lock().unwrap().clone();
    msg_echo!(prefs, 1)
}

#[tauri::command]
pub fn locale_set_ctrl(window: Window, msg: String) -> String {
    if window.label() != "MAIN" {
        return msg_echo!((), -1);
    }
    let Ok(mut prefs) = msg_unpack!(&msg, LocalePrefs) else {
        return msg_echo!((), -1);
    };
    prefs.resolved_locale = prefs
        .resolved_locale
        .as_deref()
        .filter(|s| matches!(*s, "zh-CN" | "zh-TW" | "en"))
        .map(str::to_string);
    set_active_locale(resolve_prefs_locale(&prefs));

    let Ok(dir) = app_db::app_dir() else {
        return msg_echo!((), -1, pick("数据目录不可用", "資料目錄無法使用", "Data directory unavailable"));
    };
    if save_prefs(&dir.join("locale.sqlite3"), &prefs).is_err() {
        return msg_echo!((), -1, pick("无法保存语言设置", "無法儲存語言設定", "Failed to save language preference"));
    }
    *window.state::<Mutex<LocalePrefs>>().lock().unwrap() = prefs.clone();

    for (label, secondary) in window.windows() {
        if label == "MAIN" {
            continue;
        }
        let _ = secondary.emit("RACOON_LOCALE", prefs.clone());
    }
    msg_echo!(prefs, 1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn locale_cold_start() {
        let path =
            std::env::temp_dir().join(format!("racoon-locale-{}.sqlite3", uuid::Uuid::new_v4()));
        assert!(read_prefs(&path).is_none());
        assert!(!path.exists());
        save_prefs(&path, &LocalePrefs::default()).unwrap();
        let mut prefs = read_prefs(&path).unwrap();
        assert_eq!(prefs.mode, "system");
        prefs.mode = "en".to_string();
        save_prefs(&path, &prefs).unwrap();
        assert_eq!(read_prefs(&path).unwrap().mode, "en");
        prefs.mode = "zh-TW".to_string();
        save_prefs(&path, &prefs).unwrap();
        assert_eq!(read_prefs(&path).unwrap().mode, "zh-TW");
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn locale_validation_and_macros() {
        let cn: LocalePrefs = serde_json::from_str(r#"{"mode":"zh-hans"}"#).unwrap();
        assert_eq!(cn.mode, "zh-CN");
        let tw: LocalePrefs = serde_json::from_str(r#"{"mode":"zh-HK"}"#).unwrap();
        assert_eq!(tw.mode, "zh-TW");
        let en: LocalePrefs = serde_json::from_str(r#"{"mode":"en-US"}"#).unwrap();
        assert_eq!(en.mode, "en");
        let sys: LocalePrefs = serde_json::from_str(r#"{"mode":"auto","resolvedLocale":"zh-TW"}"#).unwrap();
        assert_eq!(sys.mode, "system");
        assert_eq!(resolve_prefs_locale(&sys), Locale::ZhTw);
        assert!(serde_json::from_str::<LocalePrefs>(r#"{"mode":"fr-FR"}"#).is_err());
        assert!(serde_json::from_str::<LocalePrefs>(r#"{"mode":""}"#).is_err());

        let prev = current_locale();
        set_active_locale(Locale::ZhCn);
        assert_eq!(crate::tr!("你好", "你好", "Hello"), "你好");
        set_active_locale(Locale::ZhTw);
        assert_eq!(crate::tr_fmt!("共 {} 项", "共 {} 項", "{} items", 3), "共 3 項");
        set_active_locale(Locale::En);
        assert_eq!(crate::tr_fmt!("共 {} 项", "共 {} 項", "{} items", 3), "3 items");
        set_active_locale(prev);
    }
}
