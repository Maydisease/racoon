use lazy_static::lazy_static;
use std::fs::OpenOptions;
use std::io::Write;
use std::sync::Mutex;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

struct TraceState {
    enabled: bool,
    out_path: Option<String>,
    auto_exit: bool,
    t0: Instant,
    epoch_ms_at_t0: f64,
    spawn_epoch_ms: Option<f64>,
    write_lock: Mutex<()>,
}

lazy_static! {
    static ref STATE: TraceState = {
        let t0 = Instant::now();
        let epoch_ms_at_t0 = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs_f64() * 1000.0)
            .unwrap_or(0.0);
        let out_path = std::env::var("RACOON_STARTUP_TRACE")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let enabled = out_path.is_some();
        let auto_exit = std::env::var("RACOON_STARTUP_TRACE_AUTO_EXIT")
            .ok()
            .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
            .unwrap_or(false);
        let spawn_epoch_ms = std::env::var("RACOON_SPAWN_EPOCH_MS")
            .ok()
            .and_then(|v| v.trim().parse::<f64>().ok());

        TraceState {
            enabled,
            out_path,
            auto_exit,
            t0,
            epoch_ms_at_t0,
            spawn_epoch_ms,
            write_lock: Mutex::new(()),
        }
    };
}

pub fn init() {
    let s = &*STATE;
    if !s.enabled {
        return;
    }
    let spawn_to_main_ms = s.spawn_epoch_ms.map(|sp| s.epoch_ms_at_t0 - sp);
    mark(
        "rust.main_enter",
        serde_json::json!({
            "epoch_ms_at_t0": s.epoch_ms_at_t0,
            "spawn_epoch_ms": s.spawn_epoch_ms,
            "spawn_to_main_ms": spawn_to_main_ms,
            "pid": std::process::id(),
            "debug_assertions": cfg!(debug_assertions),
        }),
    );
}

#[inline]
pub fn is_enabled() -> bool {
    STATE.enabled
}

#[inline]
pub fn auto_exit_enabled() -> bool {
    STATE.auto_exit
}

pub fn mark(name: &str, detail: serde_json::Value) {
    let s = &*STATE;
    if !s.enabled {
        return;
    }
    let Some(ref path) = s.out_path else {
        return;
    };
    let rel_ms = s.t0.elapsed().as_secs_f64() * 1000.0;
    let epoch_ms = s.epoch_ms_at_t0 + rel_ms;
    let line = serde_json::json!({
        "kind": "rust_mark",
        "name": name,
        "rel_ms": (rel_ms * 100.0).round() / 100.0,
        "epoch_ms": epoch_ms,
        "detail": detail,
    });
    if let Ok(_guard) = s.write_lock.lock() {
        if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
            let _ = writeln!(file, "{}", line);
        }
    }
}

pub fn record_frontend_report(payload_json: &str) {
    let s = &*STATE;
    if !s.enabled {
        return;
    }
    let Some(ref path) = s.out_path else {
        return;
    };
    let rel_ms = s.t0.elapsed().as_secs_f64() * 1000.0;
    let parsed: serde_json::Value =
        serde_json::from_str(payload_json).unwrap_or_else(|_| serde_json::json!({ "raw": payload_json }));
    let line = serde_json::json!({
        "kind": "frontend_report",
        "received_rel_ms": (rel_ms * 100.0).round() / 100.0,
        "rust_epoch_ms_at_t0": s.epoch_ms_at_t0,
        "spawn_epoch_ms": s.spawn_epoch_ms,
        "report": parsed,
    });
    if let Ok(_guard) = s.write_lock.lock() {
        if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
            let _ = writeln!(file, "{}", line);
        }
    }
}
