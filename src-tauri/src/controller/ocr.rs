use base64::engine::general_purpose::STANDARD;
use base64::Engine;

use crate::services::vision_ocr::{self, OcrResult};

#[tauri::command(rename_all = "snake_case")]
pub async fn ocr_image_text(base64: String) -> Result<OcrResult, String> {
    let raw = base64
        .split_once("base64,")
        .map(|(_, b64)| b64)
        .unwrap_or(base64.as_str())
        .trim();
    if raw.is_empty() {
        return Err("empty image base64".to_string());
    }
    let bytes = STANDARD
        .decode(raw)
        .map_err(|e| format!("invalid base64 image: {e}"))?;

    tokio::task::spawn_blocking(move || vision_ocr::recognize_text(&bytes))
        .await
        .map_err(|e| format!("ocr task panicked: {e}"))?
}
