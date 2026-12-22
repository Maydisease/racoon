use crate::model::note_store::{
    self, ImageConfigDto, ImageConfigPatchDto, NoteDto, NoteFileDto, NoteFilePatchDto,
    NotePatchDto, NoteSearchResponse, NoteStoreStatus, NoteVisitDto, NoteVisitPatchDto,
    TrashDedupResult,
};
use crate::services::cloud_sync::scheduler::notify_local_change;

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_status() -> Result<NoteStoreStatus, String> {
    note_store::get_status()
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_get_note_summaries() -> Result<Vec<NoteDto>, String> {
    note_store::get_note_summaries()
}

#[tauri::command(rename_all = "snake_case")]
pub async fn note_store_get_note_audit_inputs() -> Result<Vec<NoteDto>, String> {
    tauri::async_runtime::spawn_blocking(note_store::get_note_audit_inputs)
        .await
        .map_err(|e| crate::tr_fmt!("读取笔记体检摘要线程执行失败: {}", "讀取筆記體檢摘要執行緒失敗: {}", "Failed to load note audit summaries: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn note_store_get_all_notes() -> Result<Vec<NoteDto>, String> {
    tauri::async_runtime::spawn_blocking(note_store::get_all_notes)
        .await
        .map_err(|e| crate::tr_fmt!("读取全量笔记线程执行失败: {}", "讀取全部筆記執行緒失敗: {}", "Failed to load all notes: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn note_store_search_notes(
    query: String,
    limit: Option<usize>,
) -> Result<NoteSearchResponse, String> {
    let cap = limit.unwrap_or(80);
    tauri::async_runtime::spawn_blocking(move || note_store::search_notes(&query, cap))
        .await
        .map_err(|e| crate::tr_fmt!("笔记搜索线程执行失败: {}", "筆記搜尋執行緒失敗: {}", "Note search task failed: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn note_store_get_note(id: i64) -> Result<Option<NoteDto>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut opt = note_store::get_note(id)?;
        // Ultra-large notes (> 2 MB) skip real-time Yjs CRDT in the frontend, so never ship a huge unused yjs_state_b64 blob over IPC.
        if let Some(ref mut dto) = opt {
            if dto.content.len() > 2_000_000 {
                dto.yjs_state_b64 = None;
            }
        }
        Ok(opt)
    })
    .await
    .map_err(|e| crate::tr_fmt!("读取笔记线程执行失败: {}", "讀取筆記執行緒失敗: {}", "Failed to load note: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_add_note(payload: NoteDto) -> Result<NoteDto, String> {
    let res = note_store::add_note(payload)?;
    notify_local_change();
    Ok(res)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn note_store_update_note(id: i64, patch: NotePatchDto) -> Result<NoteDto, String> {
    let should_notify = patch.title.is_some()
        || patch.content.is_some()
        || patch.is_delete.is_some()
        || patch.desc.is_some()
        || patch.thumb_hash.is_some()
        || patch.yjs_state_b64.is_some();
    let res = tauri::async_runtime::spawn_blocking(move || note_store::update_note_summary(id, patch))
        .await
        .map_err(|e| crate::tr_fmt!("更新笔记线程执行失败: {}", "更新筆記執行緒失敗: {}", "Failed to update note: {}", e))??;
    if should_notify {
        notify_local_change();
    }
    Ok(res)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_delete_note(id: i64, hard: bool) -> Result<bool, String> {
    let res = note_store::delete_note(id, hard)?;
    notify_local_change();
    Ok(res)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn note_store_dedup_trash() -> Result<TrashDedupResult, String> {
    let res = tauri::async_runtime::spawn_blocking(note_store::dedup_trash_notes)
        .await
        .map_err(|e| crate::tr_fmt!("回收站去重线程执行失败: {}", "垃圾桶去重執行緒失敗: {}", "Trash deduplication task failed: {}", e))??;
    if res.removed_count > 0 {
        notify_local_change();
    }
    Ok(res)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn note_store_get_all_files(hashes: Option<Vec<String>>) -> Result<Vec<NoteFileDto>, String> {
    tauri::async_runtime::spawn_blocking(move || note_store::get_all_files(hashes))
        .await
        .map_err(|e| crate::tr_fmt!("读取笔记附件线程执行失败: {}", "讀取筆記附件執行緒失敗: {}", "Failed to load note attachments: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn note_store_get_all_file_summaries() -> Result<Vec<NoteFileDto>, String> {
    tauri::async_runtime::spawn_blocking(note_store::get_all_file_summaries)
        .await
        .map_err(|e| crate::tr_fmt!("读取笔记附件摘要线程执行失败: {}", "讀取筆記附件摘要執行緒失敗: {}", "Failed to load note attachment summaries: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_get_file(id: i64) -> Result<Option<NoteFileDto>, String> {
    note_store::get_file(id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_add_file(payload: NoteFileDto) -> Result<NoteFileDto, String> {
    let res = note_store::add_file(payload)?;
    notify_local_change();
    Ok(res)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_update_file(id: i64, patch: NoteFilePatchDto) -> Result<NoteFileDto, String> {
    note_store::update_file(id, patch)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_delete_file(id: i64, hard: bool) -> Result<bool, String> {
    let res = note_store::delete_file(id, hard)?;
    notify_local_change();
    Ok(res)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_get_all_image_configs() -> Result<Vec<ImageConfigDto>, String> {
    note_store::get_all_image_configs()
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_get_image_config(id: i64) -> Result<Option<ImageConfigDto>, String> {
    note_store::get_image_config(id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_add_image_config(payload: ImageConfigDto) -> Result<ImageConfigDto, String> {
    note_store::add_image_config(payload)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_update_image_config(
    id: i64,
    patch: ImageConfigPatchDto,
) -> Result<ImageConfigDto, String> {
    note_store::update_image_config(id, patch)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_delete_image_config(id: i64) -> Result<bool, String> {
    note_store::delete_image_config(id)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn note_store_get_all_visits() -> Result<Vec<NoteVisitDto>, String> {
    tauri::async_runtime::spawn_blocking(note_store::get_all_visits)
        .await
        .map_err(|e| crate::tr_fmt!("读取访问记录线程执行失败: {}", "讀取造訪紀錄執行緒失敗: {}", "Failed to load visit history: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_get_visit(id: i64) -> Result<Option<NoteVisitDto>, String> {
    note_store::get_visit(id)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn note_store_add_visit(payload: NoteVisitDto) -> Result<NoteVisitDto, String> {
    tauri::async_runtime::spawn_blocking(move || note_store::add_visit(payload))
        .await
        .map_err(|e| crate::tr_fmt!("新增访问记录线程执行失败: {}", "新增造訪紀錄執行緒失敗: {}", "Failed to add visit record: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub async fn note_store_update_visit(id: i64, patch: NoteVisitPatchDto) -> Result<NoteVisitDto, String> {
    tauri::async_runtime::spawn_blocking(move || note_store::update_visit(id, patch))
        .await
        .map_err(|e| crate::tr_fmt!("更新访问记录线程执行失败: {}", "更新造訪紀錄執行緒失敗: {}", "Failed to update visit record: {}", e))?
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_delete_visit(id: i64) -> Result<bool, String> {
    note_store::delete_visit(id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_migrate_begin() -> Result<(), String> {
    note_store::migrate_begin()
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_migrate_notes(notes: Vec<NoteDto>) -> Result<usize, String> {
    note_store::migrate_notes_batch(notes)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_migrate_file(file: NoteFileDto) -> Result<String, String> {
    note_store::migrate_file_one(file)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_migrate_image_configs(configs: Vec<ImageConfigDto>) -> Result<usize, String> {
    note_store::migrate_image_configs_batch(configs)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_migrate_visits(visits: Vec<NoteVisitDto>) -> Result<usize, String> {
    note_store::migrate_visits_batch(visits)
}

#[tauri::command(rename_all = "snake_case")]
pub fn note_store_migrate_commit(
    expected_notes: i64,
    expected_files: i64,
    expected_configs: i64,
    expected_visits: i64,
) -> Result<NoteStoreStatus, String> {
    note_store::migrate_commit(
        expected_notes,
        expected_files,
        expected_configs,
        expected_visits,
    )
}
