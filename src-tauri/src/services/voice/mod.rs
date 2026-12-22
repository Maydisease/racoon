//! Unified Multi-Engine Offline Live Voice Service:
//! - `apple_speech`: macOS 26 SpeechAnalyzer (native on-device, zero extra model size)
//! - `sherpa_sensevoice`: SenseVoice-Small 250ms sliding-window live bilingual ASR (auto punctuation & ITN)
//! - `sherpa_paraformer`: Alibaba Paraformer streaming bilingual ASR
//!
//! Optional stop-time SenseVoice refinement (with anti-truncation safety guard) enhances
//! `apple_speech` and `sherpa_paraformer` in ~0.1s on stop without ever competing for CPU
//! or overwriting mid-sentence drafts.

pub mod sherpa;

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use std::ffi::{c_char, c_double, c_float, c_int, c_void, CStr, CString};
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
use uuid::Uuid;

use crate::model::{config as app_config, whiteboard};

const CFG_VOICE_ENGINE: &str = "voice_engine";
const CFG_VOICE_LOCALE: &str = "voice_locale";
const CFG_VOICE_SAVE_AUDIO: &str = "voice_save_audio";
const CFG_VOICE_SENSEVOICE_REFINE: &str = "voice_sensevoice_refine";

pub const ENGINE_APPLE: &str = "apple_speech";
pub const ENGINE_SENSEVOICE: &str = "sherpa_sensevoice";
pub const ENGINE_SHERPA: &str = "sherpa_paraformer";
pub const TARGET_SENSEVOICE: &str = "sensevoice";

/// Cap in-memory 16kHz PCM buffer for stop-time refinement at 10 minutes (~38 MB).
const MAX_PCM_SAMPLES: usize = 16_000 * 600;

#[cfg(target_os = "macos")]
extern "C" {
    fn racoon_voice_free_string(ptr: *mut c_char);
    fn racoon_voice_check_apple_status(locale: *const c_char) -> *mut c_char;
    fn racoon_voice_prewarm_apple(locale: *const c_char);
    fn racoon_voice_install_apple_asset(
        locale: *const c_char,
        progress_cb: Option<extern "C" fn(c_double, *const c_char, *mut c_void)>,
        user_data: *mut c_void,
    ) -> *mut c_char;
    fn racoon_voice_start(
        mode: c_int,
        locale: *const c_char,
        out_path: *const c_char,
        event_cb: Option<extern "C" fn(c_int, *const c_char, *mut c_void)>,
        pcm_cb: Option<extern "C" fn(*const c_float, c_int, *mut c_void)>,
        user_data: *mut c_void,
    ) -> *mut c_char;
    fn racoon_voice_stop() -> i64;
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceConfig {
    pub engine: String,
    pub locale: String,
    pub save_audio: bool,
    pub sensevoice_refine: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppleSpeechStatus {
    pub available: bool,
    pub speech_analyzer_available: bool,
    pub installed: bool,
    pub mic_auth: String,
    pub speech_auth: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceStatus {
    pub config: VoiceConfig,
    pub apple: AppleSpeechStatus,
    pub paraformer: sherpa::ParaformerStatus,
    pub sensevoice: sherpa::SenseVoiceStatus,
    pub recording: bool,
    pub downloading: bool,
    pub downloading_target: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceLiveUpdate {
    pub session_id: String,
    pub engine: String,
    pub engine_detail: String,
    pub confirmed_text: String,
    pub partial_text: String,
    pub level: f32,
    pub elapsed_ms: u64,
    pub state: String,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceStartResult {
    pub session_id: String,
    pub engine: String,
    pub locale: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceStopResult {
    pub session_id: String,
    pub engine: String,
    pub engine_detail: String,
    pub text: String,
    pub asset_id: Option<String>,
    pub duration_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceModelProgress {
    pub target: String,
    pub stage: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub percent: f64,
    pub message: String,
}

fn sanitize_engine(raw: &str) -> String {
    match raw.trim() {
        ENGINE_SENSEVOICE => ENGINE_SENSEVOICE.to_string(),
        ENGINE_SHERPA => ENGINE_SHERPA.to_string(),
        _ => ENGINE_APPLE.to_string(),
    }
}

fn sanitize_locale(raw: &str) -> String {
    match raw.trim() {
        "en-US" | "en_US" => "en-US".to_string(),
        _ => "zh-CN".to_string(),
    }
}

pub fn load_config() -> VoiceConfig {
    let map = app_config::get_config_map();
    let engine = map
        .get(CFG_VOICE_ENGINE)
        .map(|s| sanitize_engine(s))
        .unwrap_or_else(|| ENGINE_APPLE.to_string());
    let locale = map
        .get(CFG_VOICE_LOCALE)
        .map(|s| sanitize_locale(s))
        .unwrap_or_else(|| "zh-CN".to_string());
    let save_audio = map
        .get(CFG_VOICE_SAVE_AUDIO)
        .map(|s| s != "false" && s != "0")
        .unwrap_or(true);
    let sensevoice_refine = map
        .get(CFG_VOICE_SENSEVOICE_REFINE)
        .map(|s| s != "false" && s != "0")
        .unwrap_or(true);
    VoiceConfig {
        engine,
        locale,
        save_audio,
        sensevoice_refine,
    }
}

pub fn save_config(cfg: &VoiceConfig) -> VoiceConfig {
    let clean = VoiceConfig {
        engine: sanitize_engine(&cfg.engine),
        locale: sanitize_locale(&cfg.locale),
        save_audio: cfg.save_audio,
        sensevoice_refine: cfg.sensevoice_refine,
    };
    let upsert = |k: &str, v: &str| {
        if app_config::exist_config_item_by_key(k) {
            app_config::update_config(k, v);
        } else {
            app_config::add_config(k, v);
        }
    };
    upsert(CFG_VOICE_ENGINE, &clean.engine);
    upsert(CFG_VOICE_LOCALE, &clean.locale);
    upsert(
        CFG_VOICE_SAVE_AUDIO,
        if clean.save_audio { "true" } else { "false" },
    );
    upsert(
        CFG_VOICE_SENSEVOICE_REFINE,
        if clean.sensevoice_refine { "true" } else { "false" },
    );
    clean
}

/// Non-blocking warm-up of active speech models so clicking Start has near-zero delay.
pub fn prewarm_active_engines() {
    let cfg = load_config();
    #[cfg(target_os = "macos")]
    {
        match cfg.engine.as_str() {
            ENGINE_SENSEVOICE => sherpa::prewarm_sensevoice(&cfg.locale),
            ENGINE_SHERPA => {
                sherpa::prewarm_paraformer();
                if cfg.sensevoice_refine {
                    sherpa::prewarm_sensevoice(&cfg.locale);
                }
            }
            _ => {
                let c_loc = CString::new(cfg.locale.as_str()).unwrap();
                unsafe {
                    racoon_voice_prewarm_apple(c_loc.as_ptr());
                }
                if cfg.sensevoice_refine {
                    sherpa::prewarm_sensevoice(&cfg.locale);
                }
            }
        }
    }
}

#[cfg(target_os = "macos")]
pub fn check_apple_status(locale: &str) -> AppleSpeechStatus {
    let c_loc = CString::new(sanitize_locale(locale)).unwrap();
    let json = unsafe {
        let ptr = racoon_voice_check_apple_status(c_loc.as_ptr());
        if ptr.is_null() {
            String::new()
        } else {
            let s = CStr::from_ptr(ptr).to_string_lossy().into_owned();
            racoon_voice_free_string(ptr);
            s
        }
    };
    serde_json::from_str(&json).unwrap_or(AppleSpeechStatus {
        available: false,
        speech_analyzer_available: false,
        installed: false,
        mic_auth: "unknown".to_string(),
        speech_auth: "unknown".to_string(),
        detail: crate::tr!(
            "无法查询系统语音服务状态",
            "無法查詢系統語音服務狀態",
            "Unable to query system speech service status"
        )
        .to_string(),
    })
}

#[cfg(not(target_os = "macos"))]
pub fn check_apple_status(_locale: &str) -> AppleSpeechStatus {
    AppleSpeechStatus {
        available: false,
        speech_analyzer_available: false,
        installed: false,
        mic_auth: "unsupported".to_string(),
        speech_auth: "unsupported".to_string(),
        detail: crate::tr!("仅支持 macOS", "僅支援 macOS", "macOS only").to_string(),
    }
}

// ==================== Live Session Context ====================

fn combine_stream_text(confirmed: &str, partial: &str) -> String {
    let c = confirmed.trim();
    let p = partial.trim();
    if c.is_empty() {
        return p.to_string();
    }
    if p.is_empty() {
        return c.to_string();
    }
    if c.ends_with(p) {
        return c.to_string();
    }
    let mut out = String::with_capacity(c.len() + p.len() + 1);
    out.push_str(c);
    let prev_c = c.chars().last().unwrap_or(' ');
    let next_c = p.chars().next().unwrap_or(' ');
    if prev_c.is_ascii_alphanumeric() && next_c.is_ascii_alphanumeric() {
        out.push(' ');
    }
    out.push_str(p);
    out
}

enum LocalStreamBackend {
    Paraformer(sherpa::SherpaStreamSession),
    SenseVoice(sherpa::SenseVoiceStreamSession),
}

impl LocalStreamBackend {
    fn push_pcm(&self, samples: &[f32]) {
        match self {
            Self::Paraformer(s) => s.push_pcm(samples),
            Self::SenseVoice(s) => s.push_pcm(samples),
        }
    }

    fn finish(self) -> String {
        match self {
            Self::Paraformer(s) => s.finish(),
            Self::SenseVoice(s) => s.finish(),
        }
    }
}

struct LiveTextState {
    engine_detail: String,
    confirmed: String,
    partial: String,
    level: f32,
    state: String,
    error: Option<String>,
    last_level_emit: Instant,
}

struct LiveShared {
    session_id: String,
    engine: String,
    capture_pcm_for_stop_refine: bool,
    started_at: Instant,
    app: AppHandle,
    inner: Mutex<LiveTextState>,
    local_stream: Mutex<Option<Arc<Mutex<Option<LocalStreamBackend>>>>>,
    pcm_buf: Mutex<Vec<f32>>,
}

impl LiveShared {
    fn emit_now(&self) {
        let g = self.inner.lock().unwrap();
        let payload = VoiceLiveUpdate {
            session_id: self.session_id.clone(),
            engine: self.engine.clone(),
            engine_detail: g.engine_detail.clone(),
            confirmed_text: g.confirmed.clone(),
            partial_text: g.partial.clone(),
            level: g.level,
            elapsed_ms: self.started_at.elapsed().as_millis() as u64,
            state: g.state.clone(),
            error: g.error.clone(),
        };
        drop(g);
        let _ = self.app.emit_all("VOICE_LIVE_UPDATE", payload);
    }

    fn emit_level_throttled(&self, lvl: f32) {
        let mut g = self.inner.lock().unwrap();
        g.level = lvl;
        if g.last_level_emit.elapsed() < Duration::from_millis(65) {
            return;
        }
        g.last_level_emit = Instant::now();
        let payload = VoiceLiveUpdate {
            session_id: self.session_id.clone(),
            engine: self.engine.clone(),
            engine_detail: g.engine_detail.clone(),
            confirmed_text: g.confirmed.clone(),
            partial_text: g.partial.clone(),
            level: g.level,
            elapsed_ms: self.started_at.elapsed().as_millis() as u64,
            state: g.state.clone(),
            error: g.error.clone(),
        };
        drop(g);
        let _ = self.app.emit_all("VOICE_LIVE_UPDATE", payload);
    }
}

extern "C" fn on_swift_event(kind: c_int, msg_ptr: *const c_char, user_data: *mut c_void) {
    if user_data.is_null() || msg_ptr.is_null() {
        return;
    }
    let shared = unsafe { &*(user_data as *const LiveShared) };
    let msg = unsafe { CStr::from_ptr(msg_ptr).to_string_lossy().into_owned() };

    match kind {
        0 => {
            let mut g = shared.inner.lock().unwrap();
            g.state = msg;
            drop(g);
            shared.emit_now();
        }
        1 => {
            let lvl = msg.parse::<f32>().unwrap_or(0.0);
            shared.emit_level_throttled(lvl);
        }
        2 => {
            let mut g = shared.inner.lock().unwrap();
            g.partial = msg;
            drop(g);
            shared.emit_now();
        }
        3 => {
            let mut g = shared.inner.lock().unwrap();
            let clean = msg.trim();
            if !clean.is_empty() {
                if !g.confirmed.is_empty() {
                    let prev_c = g.confirmed.chars().last().unwrap_or(' ');
                    let next_c = clean.chars().next().unwrap_or(' ');
                    if prev_c.is_ascii_alphanumeric() && next_c.is_ascii_alphanumeric() {
                        g.confirmed.push(' ');
                    }
                }
                g.confirmed.push_str(clean);
            }
            g.partial.clear();
            drop(g);
            shared.emit_now();
        }
        4 => {
            let mut g = shared.inner.lock().unwrap();
            g.error = Some(msg);
            g.state = "error".to_string();
            drop(g);
            shared.emit_now();
        }
        5 => {
            let mut g = shared.inner.lock().unwrap();
            g.engine_detail = msg;
            drop(g);
            shared.emit_now();
        }
        _ => {}
    }
}

extern "C" fn on_swift_pcm(samples: *const c_float, count: c_int, user_data: *mut c_void) {
    if user_data.is_null() || samples.is_null() || count <= 0 {
        return;
    }
    let shared = unsafe { &*(user_data as *const LiveShared) };
    let slice = unsafe { std::slice::from_raw_parts(samples, count as usize) };

    // 1. Forward directly to active local streaming engine (SenseVoice 250ms or Paraformer)
    if let Ok(slot_guard) = shared.local_stream.lock() {
        if let Some(ref arc_sess) = *slot_guard {
            if let Ok(sess_guard) = arc_sess.lock() {
                if let Some(ref s) = *sess_guard {
                    s.push_pcm(slice);
                }
            }
        }
    }

    // 2. Buffer PCM in RAM only for stop-time SenseVoice polish (zero mid-stream CPU contention)
    if shared.capture_pcm_for_stop_refine {
        if let Ok(mut buf) = shared.pcm_buf.lock() {
            if buf.len() + slice.len() <= MAX_PCM_SAMPLES {
                buf.extend_from_slice(slice);
            }
        }
    }
}

struct ActiveSession {
    session_id: String,
    engine: String,
    locale: String,
    save_audio: bool,
    stop_refine_enabled: bool,
    out_path: Option<PathBuf>,
    shared_ptr: usize,
    local_stream: Option<Arc<Mutex<Option<LocalStreamBackend>>>>,
}

pub struct VoiceSessionManager {
    active: Mutex<Option<ActiveSession>>,
    downloading: AtomicBool,
    downloading_target: Mutex<Option<String>>,
    cancel_download: Arc<AtomicBool>,
}

impl VoiceSessionManager {
    pub fn new() -> Self {
        Self {
            active: Mutex::new(None),
            downloading: AtomicBool::new(false),
            downloading_target: Mutex::new(None),
            cancel_download: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn status(&self) -> VoiceStatus {
        let cfg = load_config();
        let apple = check_apple_status(&cfg.locale);
        let paraformer = sherpa::check_status();
        let sensevoice = sherpa::check_sensevoice_status();
        let recording = self.active.lock().unwrap().is_some();
        let downloading = self.downloading.load(Ordering::Relaxed);
        let downloading_target = self.downloading_target.lock().unwrap().clone();
        VoiceStatus {
            config: cfg,
            apple,
            paraformer,
            sensevoice,
            recording,
            downloading,
            downloading_target,
        }
    }

    pub fn start(
        &self,
        app: AppHandle,
        engine_override: Option<String>,
        locale_override: Option<String>,
        save_audio_override: Option<bool>,
    ) -> Result<VoiceStartResult, String> {
        let _ = self.cancel();

        let cfg = load_config();
        let engine = engine_override
            .map(|e| sanitize_engine(&e))
            .unwrap_or(cfg.engine);
        let locale = locale_override
            .map(|l| sanitize_locale(&l))
            .unwrap_or(cfg.locale);
        let save_audio = save_audio_override.unwrap_or(cfg.save_audio);

        // Stop-time SenseVoice polish only applies to Apple/Paraformer (SenseVoice Live already outputs polished text!)
        let stop_refine_enabled = engine != ENGINE_SENSEVOICE
            && cfg.sensevoice_refine
            && sherpa::check_sensevoice_status().ready;

        if stop_refine_enabled {
            sherpa::prewarm_sensevoice(&locale);
        }

        let session_id = format!("vs-{}", &Uuid::new_v4().to_string()[..8]);
        let out_path = if save_audio {
            Some(std::env::temp_dir().join(format!("racoon-voice-{}.m4a", session_id)))
        } else {
            None
        };

        let engine_detail = match engine.as_str() {
            ENGINE_SENSEVOICE => crate::tr!(
                "SenseVoice 极速流式",
                "SenseVoice 極速串流",
                "SenseVoice Fast Streaming"
            )
            .to_string(),
            ENGINE_SHERPA => crate::tr!(
                "Paraformer 中英双语",
                "Paraformer 中英雙語",
                "Paraformer Bilingual (ZH/EN)"
            )
            .to_string(),
            _ => "macOS 26 SpeechAnalyzer".to_string(),
        };

        let shared = Arc::new(LiveShared {
            session_id: session_id.clone(),
            engine: engine.clone(),
            capture_pcm_for_stop_refine: stop_refine_enabled,
            started_at: Instant::now(),
            app: app.clone(),
            inner: Mutex::new(LiveTextState {
                engine_detail,
                confirmed: String::new(),
                partial: String::new(),
                level: 0.0,
                state: "listening".to_string(),
                error: None,
                last_level_emit: Instant::now() - Duration::from_secs(1),
            }),
            local_stream: Mutex::new(None),
            pcm_buf: Mutex::new(Vec::new()),
        });

        let mut local_slot: Option<Arc<Mutex<Option<LocalStreamBackend>>>> = None;
        if engine == ENGINE_SENSEVOICE {
            let shared_for_cb = shared.clone();
            let stream = sherpa::SenseVoiceStreamSession::start(&locale, move |confirmed, partial| {
                let mut g = shared_for_cb.inner.lock().unwrap();
                g.confirmed = confirmed;
                g.partial = partial;
                drop(g);
                shared_for_cb.emit_now();
            })?;
            let arc = Arc::new(Mutex::new(Some(LocalStreamBackend::SenseVoice(stream))));
            *shared.local_stream.lock().unwrap() = Some(arc.clone());
            local_slot = Some(arc);
        } else if engine == ENGINE_SHERPA {
            let shared_for_cb = shared.clone();
            let stream = sherpa::SherpaStreamSession::start(move |confirmed, partial| {
                let mut g = shared_for_cb.inner.lock().unwrap();
                g.confirmed = confirmed;
                g.partial = partial;
                drop(g);
                shared_for_cb.emit_now();
            })?;
            let arc = Arc::new(Mutex::new(Some(LocalStreamBackend::Paraformer(stream))));
            *shared.local_stream.lock().unwrap() = Some(arc.clone());
            local_slot = Some(arc);
        }

        let raw_ptr = Arc::into_raw(shared.clone());

        #[cfg(target_os = "macos")]
        {
            let mode: c_int = if engine == ENGINE_APPLE { 0 } else { 1 };
            let need_pcm = mode == 1 || stop_refine_enabled;
            let c_loc = CString::new(locale.as_str()).unwrap();
            let out_str = out_path
                .as_ref()
                .map(|p| p.to_string_lossy().into_owned())
                .unwrap_or_default();
            let c_out = CString::new(out_str).unwrap();

            let err_ptr = unsafe {
                racoon_voice_start(
                    mode,
                    c_loc.as_ptr(),
                    c_out.as_ptr(),
                    Some(on_swift_event),
                    if need_pcm { Some(on_swift_pcm) } else { None },
                    raw_ptr as *mut c_void,
                )
            };
            if !err_ptr.is_null() {
                let err_msg = unsafe {
                    let s = CStr::from_ptr(err_ptr).to_string_lossy().into_owned();
                    racoon_voice_free_string(err_ptr);
                    s
                };
                if let Some(arc) = local_slot.take() {
                    if let Some(s) = arc.lock().unwrap().take() {
                        let _ = s.finish();
                    }
                }
                unsafe {
                    drop(Arc::from_raw(raw_ptr));
                }
                if let Some(ref p) = out_path {
                    let _ = fs::remove_file(p);
                }
                return Err(err_msg);
            }
        }

        *self.active.lock().unwrap() = Some(ActiveSession {
            session_id: session_id.clone(),
            engine: engine.clone(),
            locale: locale.clone(),
            save_audio,
            stop_refine_enabled,
            out_path,
            shared_ptr: raw_ptr as usize,
            local_stream: local_slot,
        });

        Ok(VoiceStartResult {
            session_id,
            engine,
            locale,
        })
    }

    pub fn stop(&self) -> Result<VoiceStopResult, String> {
        let Some(mut sess) = self.active.lock().unwrap().take() else {
            return Err(crate::tr!(
                "当前没有正在进行的语音录制",
                "目前沒有正在進行的語音錄製",
                "No voice recording is currently active"
            )
            .to_string());
        };

        #[cfg(target_os = "macos")]
        let duration_ms = unsafe { racoon_voice_stop().max(0) as u64 };
        #[cfg(not(target_os = "macos"))]
        let duration_ms = 0u64;

        let shared = unsafe { Arc::from_raw(sess.shared_ptr as *const LiveShared) };

        let local_final = if let Some(arc) = sess.local_stream.take() {
            if let Some(s) = arc.lock().unwrap().take() {
                Some(s.finish())
            } else {
                None
            }
        } else {
            None
        };

        let stream_text = {
            let g = shared.inner.lock().unwrap();
            if let Some(ref lf) = local_final {
                lf.clone()
            } else {
                combine_stream_text(&g.confirmed, &g.partial)
            }
        };

        // Optional stop-time SenseVoice polish (ONLY once on Stop, with anti-truncation safety guard!)
        let mut refined_final: Option<String> = None;
        if sess.stop_refine_enabled {
            let pcm = shared.pcm_buf.lock().unwrap().clone();
            if pcm.len() >= 4_000 {
                {
                    let mut g = shared.inner.lock().unwrap();
                    g.state = "refining".to_string();
                    g.level = 0.0;
                }
                shared.emit_now();
                if let Ok(txt) = sherpa::refine_pcm_with_sensevoice(&pcm, &sess.locale) {
                    if sherpa::is_safe_refinement(&stream_text, &txt) {
                        refined_final = Some(txt);
                    }
                }
            }
        }

        let (engine_detail, final_text) = {
            let mut g = shared.inner.lock().unwrap();
            g.state = "stopped".to_string();
            g.level = 0.0;
            let text = if let Some(ref rf) = refined_final {
                g.confirmed = rf.clone();
                g.partial.clear();
                rf.clone()
            } else {
                g.confirmed = stream_text.clone();
                g.partial.clear();
                stream_text
            };
            let detail = if refined_final.is_some() {
                format!("{} + SenseVoice", g.engine_detail)
            } else {
                g.engine_detail.clone()
            };
            (detail, text)
        };
        shared.emit_now();

        let mut asset_id: Option<String> = None;
        if let Some(ref p) = sess.out_path {
            if sess.save_audio && p.is_file() {
                if let Ok(bytes) = fs::read(p) {
                    if bytes.len() > 256 {
                        let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
                        if let Ok(meta) = whiteboard::save_asset(&b64, "m4a") {
                            asset_id = Some(meta.asset_id);
                        }
                    }
                }
            }
            let _ = fs::remove_file(p);
        }

        Ok(VoiceStopResult {
            session_id: sess.session_id,
            engine: sess.engine,
            engine_detail,
            text: final_text,
            asset_id,
            duration_ms,
        })
    }

    pub fn cancel(&self) -> Result<(), String> {
        let Some(mut sess) = self.active.lock().unwrap().take() else {
            return Ok(());
        };
        #[cfg(target_os = "macos")]
        unsafe {
            let _ = racoon_voice_stop();
        }
        let shared = unsafe { Arc::from_raw(sess.shared_ptr as *const LiveShared) };
        if let Some(arc) = sess.local_stream.take() {
            if let Some(s) = arc.lock().unwrap().take() {
                let _ = s.finish();
            }
        }
        {
            let mut g = shared.inner.lock().unwrap();
            g.state = "cancelled".to_string();
            g.level = 0.0;
        }
        shared.emit_now();
        if let Some(ref p) = sess.out_path {
            let _ = fs::remove_file(p);
        }
        Ok(())
    }

    pub async fn download_paraformer(&self, app: AppHandle) -> Result<sherpa::ParaformerStatus, String> {
        if self
            .downloading
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return Err(crate::tr!(
                "正在下载模型中，请稍候",
                "正在下載模型中，請稍候",
                "Model download is already in progress; please wait"
            )
            .to_string());
        }
        *self.downloading_target.lock().unwrap() = Some(ENGINE_SHERPA.to_string());
        self.cancel_download.store(false, Ordering::SeqCst);
        let cancel = self.cancel_download.clone();
        let app_emit = app.clone();

        let res = sherpa::download_bundle(cancel, move |stage, done, total, pct, msg| {
            let _ = app_emit.emit_all(
                "VOICE_MODEL_PROGRESS",
                VoiceModelProgress {
                    target: ENGINE_SHERPA.to_string(),
                    stage: stage.to_string(),
                    downloaded_bytes: done,
                    total_bytes: total,
                    percent: (pct * 100.0).clamp(0.0, 100.0),
                    message: msg.to_string(),
                },
            );
        })
        .await;

        *self.downloading_target.lock().unwrap() = None;
        self.downloading.store(false, Ordering::SeqCst);
        if res.is_ok() {
            sherpa::prewarm_paraformer();
        }
        res
    }

    pub async fn download_sensevoice(&self, app: AppHandle) -> Result<sherpa::SenseVoiceStatus, String> {
        if self
            .downloading
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return Err(crate::tr!(
                "正在下载模型中，请稍候",
                "正在下載模型中，請稍候",
                "Model download is already in progress; please wait"
            )
            .to_string());
        }
        *self.downloading_target.lock().unwrap() = Some(TARGET_SENSEVOICE.to_string());
        self.cancel_download.store(false, Ordering::SeqCst);
        let cancel = self.cancel_download.clone();
        let app_emit = app.clone();

        let res = sherpa::download_sensevoice_bundle(cancel, move |stage, done, total, pct, msg| {
            let _ = app_emit.emit_all(
                "VOICE_MODEL_PROGRESS",
                VoiceModelProgress {
                    target: TARGET_SENSEVOICE.to_string(),
                    stage: stage.to_string(),
                    downloaded_bytes: done,
                    total_bytes: total,
                    percent: (pct * 100.0).clamp(0.0, 100.0),
                    message: msg.to_string(),
                },
            );
        })
        .await;

        *self.downloading_target.lock().unwrap() = None;
        self.downloading.store(false, Ordering::SeqCst);
        if res.is_ok() {
            let cfg = load_config();
            sherpa::prewarm_sensevoice(&cfg.locale);
        }
        res
    }

    pub fn cancel_download(&self) {
        self.cancel_download.store(true, Ordering::SeqCst);
    }

    pub fn delete_paraformer(&self) -> Result<(), String> {
        let _ = self.cancel();
        sherpa::delete_installed()
    }

    pub fn delete_sensevoice(&self) -> Result<(), String> {
        let _ = self.cancel();
        sherpa::delete_sensevoice()
    }
}

#[cfg(target_os = "macos")]
pub fn install_apple_asset_sync(app: AppHandle, locale: String) -> Result<AppleSpeechStatus, String> {
    let loc = sanitize_locale(&locale);
    let c_loc = CString::new(loc.as_str()).unwrap();
    let app_box = Box::into_raw(Box::new(app));

    extern "C" fn on_apple_prog(pct: c_double, msg_ptr: *const c_char, ud: *mut c_void) {
        if ud.is_null() || msg_ptr.is_null() {
            return;
        }
        let app = unsafe { &*(ud as *const AppHandle) };
        let msg = unsafe { CStr::from_ptr(msg_ptr).to_string_lossy().into_owned() };
        let _ = app.emit_all(
            "VOICE_MODEL_PROGRESS",
            VoiceModelProgress {
                target: ENGINE_APPLE.to_string(),
                stage: "apple_asset".to_string(),
                downloaded_bytes: 0,
                total_bytes: 0,
                percent: (pct * 100.0).clamp(0.0, 100.0),
                message: msg,
            },
        );
    }

    let err_ptr = unsafe {
        racoon_voice_install_apple_asset(
            c_loc.as_ptr(),
            Some(on_apple_prog),
            app_box as *mut c_void,
        )
    };
    unsafe {
        drop(Box::from_raw(app_box));
    }

    if !err_ptr.is_null() {
        let msg = unsafe {
            let s = CStr::from_ptr(err_ptr).to_string_lossy().into_owned();
            racoon_voice_free_string(err_ptr);
            s
        };
        return Err(msg);
    }
    Ok(check_apple_status(&loc))
}

#[cfg(not(target_os = "macos"))]
pub fn install_apple_asset_sync(_app: AppHandle, _locale: String) -> Result<AppleSpeechStatus, String> {
    Err(crate::tr!("仅支持 macOS", "僅支援 macOS", "macOS only").to_string())
}
