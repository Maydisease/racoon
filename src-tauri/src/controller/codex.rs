use tauri::{AppHandle, Runtime, State};

use crate::services::codex_harness::{
    CodexHarnessState, CodexHarnessStatus, CodexNewsArticleContext, CodexThreadStarted, CodexTurnStarted,
};

#[tauri::command(rename_all = "snake_case")]
pub async fn codex_harness_status<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, CodexHarnessState>,
) -> Result<CodexHarnessStatus, String> {
    Ok(state.status(&app).await)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn codex_harness_probe<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, CodexHarnessState>,
) -> Result<CodexHarnessStatus, String> {
    Ok(state.probe_codex(&app).await)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn codex_news_start_thread<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, CodexHarnessState>,
    article: CodexNewsArticleContext,
    model: Option<String>,
    persist_history: Option<bool>,
) -> Result<CodexThreadStarted, String> {
    state.start_news_thread(&app, article, model, persist_history.unwrap_or(false)).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn codex_news_predict(
    state: State<'_, CodexHarnessState>,
    thread_id: String,
    turn_id: String,
) -> Result<Option<String>, String> {
    Ok(state.predict(&thread_id, &turn_id).await)
}

#[tauri::command(rename_all = "snake_case")]
pub async fn codex_news_cancel_prediction(
    state: State<'_, CodexHarnessState>,
    thread_id: String,
    turn_id: String,
) -> Result<(), String> {
    state.cancel_prediction(&thread_id, &turn_id).await;
    Ok(())
}

#[tauri::command(rename_all = "snake_case")]
pub async fn codex_news_send_turn<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, CodexHarnessState>,
    thread_id: String,
    message: String,
    images: Option<Vec<String>>,
    model: Option<String>,
    effort: Option<String>,
) -> Result<CodexTurnStarted, String> {
    state.send_turn(&app, thread_id, message, images.unwrap_or_default(), model, effort).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn codex_news_interrupt<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, CodexHarnessState>,
    thread_id: String,
    turn_id: String,
) -> Result<(), String> {
    state.interrupt_turn(&app, thread_id, turn_id).await
}

#[tauri::command(rename_all = "snake_case")]
pub async fn codex_news_close_thread<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, CodexHarnessState>,
    thread_id: String,
) -> Result<(), String> {
    state.close_thread(&app, thread_id).await
}
