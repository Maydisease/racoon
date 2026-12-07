use tauri::AppHandle;

use crate::services::updater::{self, UpdateCheckResult, UpdaterConfig, UpdaterConfigView};

#[tauri::command(rename_all = "snake_case")]
pub fn app_update_get_config() -> Result<UpdaterConfigView, String> {
    Ok(updater::get_config_view())
}

#[tauri::command(rename_all = "snake_case")]
pub fn app_update_save_config(
    auto_check: bool,
    mirror_prefix: String,
    skipped_version: Option<String>,
) -> Result<UpdaterConfigView, String> {
    let mut cfg = updater::load_config();
    cfg.auto_check = auto_check;
    cfg.mirror_prefix = mirror_prefix.trim().to_string();
    if let Some(sv) = skipped_version {
        cfg.skipped_version = sv.trim().to_string();
    }
    let next = UpdaterConfig {
        auto_check: cfg.auto_check,
        mirror_prefix: cfg.mirror_prefix,
        skipped_version: cfg.skipped_version,
    };
    updater::save_config(&next)?;
    Ok(updater::get_config_view())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn app_update_check() -> Result<UpdateCheckResult, String> {
    updater::check_for_updates().await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn app_update_install(app: AppHandle) -> Result<(), String> {
    updater::download_and_install_update(app).await
}
