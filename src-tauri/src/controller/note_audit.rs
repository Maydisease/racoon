use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::{State, Window};

use crate::model::note_audit::{
    self, HabitLogRecord, NewFeedbackInput, NoteAuditFeedbackRecord, NoteAuditResultRecord,
    NoteAuditSettings, NoteLlmConfigStored,
};
use crate::services::note_audit::{
    self as audit_svc, HabitProfile, HabitWorkerStatus, NoteAuditHabitWorkerState,
    NoteAuditScanItem, NoteAuditScanState,
};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteLlmConfigView {
    pub enabled: bool,
    pub provider: String,
    pub codex_model: String,
    pub configured: bool,
    pub custom_configured: bool,
    pub base_url: String,
    pub model: String,
    pub has_api_key: bool,
    pub api_key_masked: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteLlmConfigInput {
    #[serde(default)]
    pub enabled: Option<bool>,
    #[serde(default)]
    pub provider: Option<String>,
    #[serde(default)]
    pub codex_model: Option<String>,
    #[serde(default)]
    pub base_url: Option<String>,
    #[serde(default)]
    pub model: Option<String>,
    #[serde(default)]
    pub api_key: String,
    #[serde(default)]
    pub clear_api_key: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteAuditStateBundle {
    pub settings: NoteAuditSettings,
    pub llm_configured: bool,
    pub llm_model: String,
    pub results: Vec<NoteAuditResultRecord>,
    pub feedback: Vec<NoteAuditFeedbackRecord>,
    pub habit_profile: HabitProfile,
    pub habit_logs: Vec<HabitLogRecord>,
    pub worker_status: HabitWorkerStatus,
}

fn mask_key(key: &str) -> String {
    let trimmed = key.trim();
    let chars: Vec<char> = trimmed.chars().collect();
    if chars.is_empty() {
        return String::new();
    }
    if chars.len() <= 8 {
        return "••••••••".to_string();
    }
    let head: String = chars.iter().take(4).collect();
    let tail: String = chars.iter().skip(chars.len() - 4).collect();
    format!("{head}••••{tail}")
}

fn build_state_bundle(worker: &NoteAuditHabitWorkerState) -> Result<NoteAuditStateBundle, String> {
    let settings = note_audit::load_settings()?;
    let llm = note_audit::load_llm_config()?;
    let results = note_audit::list_results()?;
    let feedback = note_audit::list_feedback(80)?;
    let ai_synthesis = note_audit::load_ai_habit_synthesis().ok().flatten();
    let muted_traits = note_audit::load_muted_traits().unwrap_or_default();
    let habit_profile = audit_svc::build_habit_profile(
        &feedback,
        &settings.weights,
        ai_synthesis.as_ref(),
        &muted_traits,
    );
    let habit_logs = note_audit::list_habit_logs(30).unwrap_or_default();
    let llm_configured = note_audit::is_llm_configured(&llm);
    let llm_model = if llm.provider.eq_ignore_ascii_case("codex") {
        if llm.codex_model.trim().is_empty() {
            crate::tr!("Codex (默认模型)", "Codex (預設模型)", "Codex (Default Model)").to_string()
        } else {
            format!("Codex · {}", llm.codex_model.trim())
        }
    } else {
        llm.model
    };
    Ok(NoteAuditStateBundle {
        settings,
        llm_configured,
        llm_model,
        results,
        feedback,
        habit_profile,
        habit_logs,
        worker_status: worker.snapshot(),
    })
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_audit_get_state(
    worker: State<'_, NoteAuditHabitWorkerState>,
) -> Result<NoteAuditStateBundle, String> {
    build_state_bundle(&worker)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_audit_save_settings(
    worker: State<'_, NoteAuditHabitWorkerState>,
    settings: NoteAuditSettings,
) -> Result<NoteAuditStateBundle, String> {
    note_audit::save_settings(&settings)?;
    build_state_bundle(&worker)
}

fn build_llm_config_view(cfg: &NoteLlmConfigStored) -> NoteLlmConfigView {
    NoteLlmConfigView {
        enabled: cfg.enabled,
        provider: note_audit::normalize_provider(&cfg.provider),
        codex_model: cfg.codex_model.clone(),
        configured: note_audit::is_llm_configured(cfg),
        custom_configured: note_audit::is_custom_llm_configured(cfg),
        base_url: cfg.base_url.clone(),
        model: cfg.model.clone(),
        has_api_key: !cfg.api_key.trim().is_empty(),
        api_key_masked: mask_key(&cfg.api_key),
    }
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_audit_get_llm_config() -> Result<NoteLlmConfigView, String> {
    let cfg = note_audit::load_llm_config()?;
    Ok(build_llm_config_view(&cfg))
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_audit_save_llm_config(input: NoteLlmConfigInput) -> Result<NoteLlmConfigView, String> {
    let prev = note_audit::load_llm_config().unwrap_or_default();
    let next_enabled = input.enabled.unwrap_or(prev.enabled);
    let next_provider = input
        .provider
        .as_deref()
        .map(note_audit::normalize_provider)
        .unwrap_or_else(|| note_audit::normalize_provider(&prev.provider));
    let next_codex_model = input
        .codex_model
        .map(|s| s.trim().to_string())
        .unwrap_or(prev.codex_model);
    let next_base_url = input
        .base_url
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|| prev.base_url.clone());
    let next_model = input
        .model
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|| prev.model.clone());
    let next_key = if input.clear_api_key {
        String::new()
    } else if !input.api_key.trim().is_empty() {
        input.api_key.trim().to_string()
    } else if !prev.api_key.trim().is_empty() && same_origin(&prev.base_url, &next_base_url) {
        // Only preserve the existing API key when staying on the exact same scheme/host/port.
        // Switching providers/hosts clears the previous key so it can never be leaked to another origin.
        prev.api_key
    } else {
        String::new()
    };
    let next = NoteLlmConfigStored {
        enabled: next_enabled,
        provider: next_provider,
        codex_model: next_codex_model,
        base_url: next_base_url,
        model: next_model,
        api_key: next_key,
    };
    note_audit::save_llm_config(&next)?;
    Ok(build_llm_config_view(&next))
}

fn same_origin(a: &str, b: &str) -> bool {
    let Ok(ua) = reqwest::Url::parse(a.trim()) else {
        return false;
    };
    let Ok(ub) = reqwest::Url::parse(b.trim()) else {
        return false;
    };
    ua.scheme() == ub.scheme()
        && ua.host_str().map(|h| h.to_ascii_lowercase()) == ub.host_str().map(|h| h.to_ascii_lowercase())
        && ua.port_or_known_default() == ub.port_or_known_default()
}

#[tauri::command(rename_all = "snake_case")]
pub async fn note_audit_test_llm(input: NoteLlmConfigInput) -> Result<String, String> {
    let prev = note_audit::load_llm_config().unwrap_or_default();
    let target_url = input
        .base_url
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|| prev.base_url.clone());
    let target_model = input
        .model
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|| prev.model.clone());
    let key = if input.clear_api_key {
        String::new()
    } else if !input.api_key.trim().is_empty() {
        input.api_key.trim().to_string()
    } else if !prev.api_key.trim().is_empty() {
        // Never send the stored API key to a different origin than the one it was saved for
        if !same_origin(&prev.base_url, &target_url) {
            return Err(crate::tr!(
                "修改 Base URL 主机后，请重新输入对应的 API Key 再测试连接",
                "修改 Base URL 主機後，請重新輸入對應的 API Key 再測試連線",
                "After changing the Base URL host, please re-enter the matching API Key before testing the connection"
            )
            .to_string());
        }
        prev.api_key
    } else {
        String::new()
    };
    let cfg = NoteLlmConfigStored {
        enabled: true,
        provider: "custom".to_string(),
        codex_model: prev.codex_model,
        base_url: target_url,
        model: target_model,
        api_key: key,
    };
    audit_svc::test_llm_connection(&cfg).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn note_audit_start_scan(
    window: Window,
    state: State<'_, NoteAuditScanState>,
    items: Vec<NoteAuditScanItem>,
    force: bool,
) -> Result<(), String> {
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut guard = state
            .cancel_flag
            .lock()
            .map_err(|_| crate::tr!("状态锁异常", "狀態鎖異常", "State lock error").to_string())?;
        if let Some(prev) = guard.take() {
            prev.store(true, Ordering::Relaxed);
        }
        *guard = Some(cancel.clone());
    }
    let cancel_for_task = cancel.clone();
    tauri::async_runtime::spawn(async move {
        let _ = audit_svc::run_batch_scan(window, items, force, cancel_for_task).await;
    });
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_audit_cancel_scan(state: State<'_, NoteAuditScanState>) -> Result<(), String> {
    let mut guard = state
        .cancel_flag
        .lock()
        .map_err(|_| crate::tr!("状态锁异常", "狀態鎖異常", "State lock error").to_string())?;
    if let Some(flag) = guard.take() {
        flag.store(true, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_audit_set_protected(
    window: Window,
    worker: State<'_, NoteAuditHabitWorkerState>,
    note_hash: String,
    note_id: Option<i64>,
    protected: bool,
    title_hint: Option<String>,
    char_count: Option<i64>,
    activity: Option<u8>,
    redundancy: Option<u8>,
    raw_content: Option<String>,
) -> Result<NoteAuditStateBundle, String> {
    note_audit::set_user_protected(&note_hash, note_id, protected)?;
    if protected {
        let existing = note_audit::get_result(&note_hash).ok().flatten();
        let raw_title = title_hint.unwrap_or_default();
        let raw_body = raw_content.unwrap_or_default();
        let local = audit_svc::inspect_note_locally(&raw_title, &raw_body);
        let safe_title: String = if local.is_pure_credential {
            crate::tr!("[已保护敏感凭据]", "[已保護敏感憑證]", "[Protected Sensitive Credential]").to_string()
        } else {
            audit_svc::redact_text(&raw_title).chars().take(48).collect()
        };
        let safe_excerpt: String = if local.is_pure_credential {
            String::new()
        } else {
            local.redacted_content.chars().take(220).collect()
        };
        let detected_traits = if local.is_pure_credential {
            Vec::new()
        } else {
            audit_svc::extract_content_traits(&raw_title, &raw_body)
        };
        let settings = note_audit::load_settings().unwrap_or_default();
        let has_llm_res = existing
            .as_ref()
            .is_some_and(|r| r.analyzed_by == "llm" || r.analyzed_by == "local_secret");
        let needs_eval = settings.enable_habit_learning
            && !has_llm_res
            && !local.is_pure_credential
            && !local.is_empty_junk
            && !raw_body.trim().is_empty();
        let eval_status = if needs_eval {
            "pending".to_string()
        } else if has_llm_res {
            "llm".to_string()
        } else {
            "local".to_string()
        };

        let inserted = note_audit::insert_feedback(&NewFeedbackInput {
            note_hash: note_hash.clone(),
            title_hint: safe_title,
            category: existing
                .as_ref()
                .map(|r| r.category.clone())
                .unwrap_or_else(|| if local.is_pure_credential { "credential".into() } else { "knowledge".into() }),
            action: "protected".to_string(),
            char_count: char_count.unwrap_or(raw_body.trim().chars().count() as i64),
            has_code: existing
                .as_ref()
                .map(|r| r.has_code_snippet)
                .unwrap_or(local.has_code_snippet),
            irreplaceability: existing.as_ref().map(|r| r.irreplaceability).unwrap_or(82),
            reusability: existing.as_ref().map(|r| r.reusability).unwrap_or(78),
            signal: existing.as_ref().map(|r| r.signal).unwrap_or(78),
            longevity: existing.as_ref().map(|r| r.longevity).unwrap_or(76),
            redundancy: redundancy.unwrap_or(80),
            activity: activity.unwrap_or(50),
            verdict_hint: existing
                .as_ref()
                .map(|r| r.verdict.clone())
                .unwrap_or_else(|| {
                    crate::tr!(
                        "用户手动设为保护资产",
                        "使用者手動設為受保護資產",
                        "Manually protected by user"
                    )
                    .to_string()
                }),
            content_excerpt: safe_excerpt,
            raw_content: None,
            already_audited: has_llm_res,
            eval_status: Some(eval_status),
            traits: detected_traits,
        })?;

        if settings.enable_habit_learning && !local.is_pure_credential {
            audit_svc::spawn_background_feedback_pipeline(
                window,
                (*worker).clone(),
                inserted.id,
                needs_eval,
                raw_title,
                raw_body,
                note_hash,
                "protected".to_string(),
            );
        }
    }
    build_state_bundle(&worker)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_audit_record_feedback(
    window: Window,
    worker: State<'_, NoteAuditHabitWorkerState>,
    mut input: NewFeedbackInput,
) -> Result<NoteAuditStateBundle, String> {
    let settings = note_audit::load_settings().unwrap_or_default();
    if !settings.enable_habit_learning {
        // When habit learning is disabled, do NOT record note excerpts or invoke any remote AI on delete/restore/protect.
        return build_state_bundle(&worker);
    }
    let raw_title = input.title_hint.clone();
    let raw_content = input.raw_content.take().unwrap_or_default();
    let local = audit_svc::inspect_note_locally(&raw_title, &raw_content);

    let mut needs_llm_eval = false;
    if local.is_pure_credential {
        input.title_hint = crate::tr!(
            "[已保护敏感凭据]",
            "[已保護敏感憑證]",
            "[Protected Sensitive Credential]"
        )
        .to_string();
        input.category = "credential".to_string();
        input.irreplaceability = 98;
        input.reusability = 90;
        input.signal = 92;
        input.longevity = 88;
        input.content_excerpt = String::new();
        input.verdict_hint = crate::tr!(
            "含敏感凭据，仅本地记录（绝不上传云端）",
            "含敏感憑證，僅本機記錄（絕不上傳雲端）",
            "Contains sensitive credentials; recorded locally only (never uploaded)"
        )
        .to_string();
        input.eval_status = Some("local".to_string());
        let _ = note_audit::insert_habit_log(
            "skip",
            "skipped",
            crate::tr!(
                "敏感凭据本地隔离",
                "敏感憑證本機隔離",
                "Sensitive credentials isolated locally"
            ),
            crate::tr!(
                "检测到敏感凭据，仅做本地安全记录，未上传云端模型",
                "偵測到敏感憑證，僅做本機安全記錄，未上傳雲端模型",
                "Sensitive credentials detected; recorded safely on device without uploading to cloud AI"
            ),
            "local-dlp",
            0,
        );
    } else if local.is_empty_junk && !input.already_audited {
        input.title_hint = audit_svc::redact_text(&raw_title).chars().take(48).collect();
        input.category = "junk".to_string();
        input.irreplaceability = 5;
        input.reusability = 5;
        input.signal = 8;
        input.longevity = 10;
        input.content_excerpt = String::new();
        input.verdict_hint = crate::tr!(
            "空白或占位废稿，本地秒判（0 Token）",
            "空白或佔位廢稿，本機秒判（0 Token）",
            "Empty or placeholder draft; classified locally (0 tokens)"
        )
        .to_string();
        input.eval_status = Some("local".to_string());
        let _ = note_audit::insert_habit_log(
            "sample_eval",
            "done",
            &crate::tr_fmt!(
                "本地秒判「{}」",
                "本機秒判「{}」",
                "Classified locally: \"{}\"",
                input.title_hint
            ),
            crate::tr!(
                "空白或占位废稿，0 Token 直接记为「空废噪声」样本",
                "空白或佔位廢稿，0 Token 直接記為「空廢雜訊」樣本",
                "Empty or placeholder draft; recorded as junk sample locally (0 tokens)"
            ),
            "local-fast",
            0,
        );
    } else {
        input.title_hint = audit_svc::redact_text(&raw_title).chars().take(48).collect();
        input.verdict_hint = audit_svc::redact_text(&input.verdict_hint)
            .chars()
            .take(80)
            .collect();
        input.content_excerpt = local.redacted_content.chars().take(240).collect();
        if input.traits.is_empty() {
            input.traits = audit_svc::extract_content_traits(&raw_title, &raw_content);
        }
        if !input.already_audited && !raw_content.trim().is_empty() {
            needs_llm_eval = true;
            input.eval_status = Some("pending".to_string());
            input.verdict_hint = crate::tr!(
                "等待后台 AI 静默分析内容特征…",
                "等待背景 AI 靜默分析內容特徵…",
                "Waiting for background AI content analysis…"
            )
            .to_string();
        } else if input.already_audited {
            input.eval_status = Some("llm".to_string());
        } else {
            input.eval_status = Some("local".to_string());
        }
    }

    let inserted = note_audit::insert_feedback(&input)?;

    // 后台静默补评（若未体检）并按需触发 AI 深度习惯归纳，绝不阻塞前台操作
    if !local.is_pure_credential {
        audit_svc::spawn_background_feedback_pipeline(
            window,
            (*worker).clone(),
            inserted.id,
            needs_llm_eval,
            raw_title,
            raw_content,
            input.note_hash,
            input.action,
        );
    }

    build_state_bundle(&worker)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_audit_trigger_habit_synthesis(
    window: Window,
    worker: State<'_, NoteAuditHabitWorkerState>,
) -> Result<NoteAuditStateBundle, String> {
    audit_svc::spawn_manual_habit_synthesis(window, (*worker).clone())?;
    build_state_bundle(&worker)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_audit_delete_feedback(
    worker: State<'_, NoteAuditHabitWorkerState>,
    id: i64,
) -> Result<NoteAuditStateBundle, String> {
    note_audit::delete_feedback(id)?;
    build_state_bundle(&worker)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_audit_clear_feedback(
    worker: State<'_, NoteAuditHabitWorkerState>,
) -> Result<NoteAuditStateBundle, String> {
    note_audit::clear_feedback()?;
    build_state_bundle(&worker)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_audit_toggle_muted_trait(
    worker: State<'_, NoteAuditHabitWorkerState>,
    trait_key: String,
    muted: bool,
) -> Result<NoteAuditStateBundle, String> {
    note_audit::set_trait_muted(&trait_key, muted)?;
    build_state_bundle(&worker)
}
