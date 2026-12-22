use tauri::{AppHandle, State};

use crate::services::voice::{
    self,
    sherpa::{ParaformerStatus, SenseVoiceStatus},
    AppleSpeechStatus, VoiceConfig, VoiceSessionManager, VoiceStartResult, VoiceStatus,
    VoiceStopResult,
};

#[tauri::command(rename_all = "snake_case")]
pub async fn voice_get_status(state: State<'_, VoiceSessionManager>) -> Result<VoiceStatus, String> {
    Ok(state.status())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn voice_set_config(
    engine: String,
    locale: String,
    save_audio: bool,
    sensevoice_refine: Option<bool>,
) -> Result<VoiceConfig, String> {
    let cfg = VoiceConfig {
        engine,
        locale,
        save_audio,
        sensevoice_refine: sensevoice_refine.unwrap_or(true),
    };
    let saved = tauri::async_runtime::spawn_blocking(move || voice::save_config(&cfg))
        .await
        .map_err(|e| {
            crate::tr_fmt!(
                "保存语音配置失败: {}",
                "儲存語音設定失敗: {}",
                "Failed to save voice settings: {}",
                e
            )
        })?;
    voice::prewarm_active_engines();
    Ok(saved)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn voice_prewarm() -> Result<(), String> {
    voice::prewarm_active_engines();
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn voice_start(
    app: AppHandle,
    state: State<'_, VoiceSessionManager>,
    engine: Option<String>,
    locale: Option<String>,
    save_audio: Option<bool>,
) -> Result<VoiceStartResult, String> {
    state.start(app, engine, locale, save_audio)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn voice_stop(state: State<'_, VoiceSessionManager>) -> Result<VoiceStopResult, String> {
    state.stop()
}

#[tauri::command(rename_all = "snake_case")]
pub async fn voice_cancel(state: State<'_, VoiceSessionManager>) -> Result<(), String> {
    state.cancel()
}

#[tauri::command(rename_all = "snake_case")]
pub async fn voice_download_paraformer(
    app: AppHandle,
    state: State<'_, VoiceSessionManager>,
) -> Result<ParaformerStatus, String> {
    state.download_paraformer(app).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn voice_download_sensevoice(
    app: AppHandle,
    state: State<'_, VoiceSessionManager>,
) -> Result<SenseVoiceStatus, String> {
    state.download_sensevoice(app).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn voice_cancel_download(state: State<'_, VoiceSessionManager>) -> Result<(), String> {
    state.cancel_download();
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn voice_delete_paraformer(state: State<'_, VoiceSessionManager>) -> Result<(), String> {
    state.delete_paraformer()
}

#[tauri::command(rename_all = "snake_case")]
pub async fn voice_delete_sensevoice(state: State<'_, VoiceSessionManager>) -> Result<(), String> {
    state.delete_sensevoice()
}

#[tauri::command(rename_all = "snake_case")]
pub async fn voice_install_apple_asset(
    app: AppHandle,
    locale: String,
) -> Result<AppleSpeechStatus, String> {
    tauri::async_runtime::spawn_blocking(move || voice::install_apple_asset_sync(app, locale))
        .await
        .map_err(|e| {
            crate::tr_fmt!(
                "安装 Apple 端侧语音模型失败: {}",
                "安裝 Apple 裝置端語音模型失敗: {}",
                "Failed to install Apple on-device speech model: {}",
                e
            )
        })?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn voice_open_model_dir() -> Result<(), String> {
    let dir = voice::sherpa::base_dir()?;
    std::fs::create_dir_all(&dir).map_err(|e| {
        crate::tr_fmt!(
            "创建模型目录失败: {}",
            "建立模型目錄失敗: {}",
            "Failed to create model directory: {}",
            e
        )
    })?;
    #[cfg(target_os = "macos")]
    {
        use std::process::{Command, Stdio};
        Command::new("open")
            .arg(&dir)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| {
                crate::tr_fmt!(
                    "打开模型目录失败: {}",
                    "開啟模型目錄失敗: {}",
                    "Failed to open model directory: {}",
                    e
                )
            })?;
    }
    Ok(())
}
