use serde_json::Value;

use crate::model::news::{LocalNewsItem, NewsListResponse};
use crate::services::news::{self, NewsConnectionStatus, NewsCoverBase64, NewsSyncResult};

#[tauri::command(rename_all = "snake_case")]
pub fn news_get_connection_status() -> Result<NewsConnectionStatus, String> {
    news::get_connection_status()
}

#[tauri::command(rename_all = "snake_case")]
pub fn news_save_custom_config(
    endpoint_url: String,
    client_key: String,
) -> Result<NewsConnectionStatus, String> {
    news::save_custom_config(endpoint_url, client_key)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn news_sync_now() -> Result<NewsSyncResult, String> {
    news::sync_news_now().await
}

#[tauri::command(rename_all = "snake_case")]
pub fn news_list_local(
    tag: Option<String>,
    unread_only: Option<bool>,
    limit: Option<usize>,
    offset: Option<usize>,
) -> Result<NewsListResponse, String> {
    news::list_local_news(tag, unread_only.unwrap_or(false), limit, offset)
}

#[tauri::command(rename_all = "snake_case")]
pub fn news_get_item(id: String) -> Result<Option<LocalNewsItem>, String> {
    news::get_local_news_item(&id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn news_mark_read(id: String, is_read: bool) -> Result<(), String> {
    news::mark_news_read(&id, is_read)
}

#[tauri::command(rename_all = "snake_case")]
pub fn news_mark_all_read() -> Result<(), String> {
    news::mark_all_news_read()
}

#[tauri::command(rename_all = "snake_case")]
pub fn news_mark_saved_note(id: String) -> Result<(), String> {
    news::mark_news_saved_note(&id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn news_read_cover_base64(cover_local_key: String) -> Result<Option<NewsCoverBase64>, String> {
    news::read_news_cover_base64(&cover_local_key)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn news_read_inline_image(article_id: String, url: String) -> Option<NewsCoverBase64> {
    news::read_inline_image(&article_id, &url).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn news_dislike_item(id: String, reason: Option<String>) -> Result<(), String> {
    news::dislike_news_item(&id, reason).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn news_get_profile() -> Result<Value, String> {
    news::get_news_profile().await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn news_save_profile(
    interests: Vec<String>,
    dislikes: Vec<String>,
    note: String,
) -> Result<Value, String> {
    news::save_news_profile(interests, dislikes, note).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn news_list_agents() -> Result<Value, String> {
    news::list_news_agents().await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn news_create_agent(name: String) -> Result<Value, String> {
    news::create_news_agent(name).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn news_reissue_agent(agent_id: String) -> Result<Value, String> {
    news::reissue_news_agent(agent_id).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn news_revoke_agent(agent_id: String) -> Result<Value, String> {
    news::revoke_news_agent(agent_id).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn news_list_reports() -> Result<Value, String> {
    news::list_news_reports().await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn news_resolve_report(report_id: String) -> Result<Value, String> {
    news::resolve_news_report(report_id).await
}
