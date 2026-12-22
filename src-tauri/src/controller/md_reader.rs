use tauri::AppHandle;

use crate::services::md_reader::{
    self, MdDefaultAppStatus, MdReaderAssetPayload, MdReaderBatchResult, MdReaderFilePayload,
    MdReaderOpenDocSync,
};

#[tauri::command(rename_all = "snake_case")]
pub fn md_reader_take_pending_files(app: AppHandle) -> Vec<String> {
    md_reader::take_pending_files(&app)
}

#[tauri::command(rename_all = "snake_case")]
pub fn md_reader_take_pending_payloads(app: AppHandle) -> MdReaderBatchResult {
    md_reader::take_pending_payloads(&app)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn md_reader_read_file(path: String) -> Result<MdReaderFilePayload, String> {
    tauri::async_runtime::spawn_blocking(move || md_reader::read_markdown_file(&path))
        .await
        .map_err(|e| {
            crate::tr_fmt!(
                "读取 Markdown 文件线程执行失败: {}",
                "讀取 Markdown 檔案執行緒失敗: {}",
                "Markdown reader task failed: {}",
                e
            )
        })?
}

#[tauri::command(rename_all = "snake_case")]
pub fn md_reader_read_local_asset(
    base_dir: String,
    src: String,
) -> Result<MdReaderAssetPayload, String> {
    md_reader::read_local_image_asset(&base_dir, &src)
}

#[tauri::command(rename_all = "snake_case")]
pub fn md_reader_reveal_in_finder(path: String) -> Result<(), String> {
    md_reader::reveal_in_finder(&path)
}

#[tauri::command(rename_all = "snake_case")]
pub fn md_reader_get_default_app_status(app: AppHandle) -> MdDefaultAppStatus {
    md_reader::get_default_app_status(&app)
}

#[tauri::command(rename_all = "snake_case")]
pub fn md_reader_set_default_app(app: AppHandle) -> Result<MdDefaultAppStatus, String> {
    md_reader::set_default_app(&app)
}

#[tauri::command(rename_all = "snake_case")]
pub fn md_reader_sync_open_state(
    app: AppHandle,
    is_open: bool,
    active_path: Option<String>,
    docs: Vec<MdReaderOpenDocSync>,
) {
    md_reader::sync_open_state(&app, is_open, active_path, docs);
}
