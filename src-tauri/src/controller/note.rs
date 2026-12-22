use crate::{model, msg_echo, msg_unpack};
use crate::model::note::NoteItem;
use crate::services;

#[tauri::command]
pub fn note_add_ctrl(msg: String) -> String {
    let payload: NoteItem = msg_unpack!(&msg,NoteItem).expect("解析失败");
    model::note::add(payload);

    msg_echo!((), 1)
}

#[tauri::command]
pub async fn note_batch_add_ctrl(msg: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let payload_bytes = msg.len();
        let start = std::time::Instant::now();
        crate::utils::startup_trace::mark(
            "rust.note_batch_add_start",
            serde_json::json!({ "payload_bytes": payload_bytes }),
        );
        let payload: Result<Vec<NoteItem>, _> = msg_unpack!(&msg, Vec<NoteItem>);

        match payload {
            Ok(notes) => {
                let note_count = notes.len();
                model::note::replace_all_batch(notes)?;
                crate::utils::startup_trace::mark(
                    "rust.note_batch_add_done",
                    serde_json::json!({
                        "note_count": note_count,
                        "payload_bytes": payload_bytes,
                        "duration_ms": (start.elapsed().as_secs_f64() * 100000.0).round() / 100.0,
                    }),
                );
                Ok(msg_echo!((), 1))
            }
            Err(e) => {
                eprintln!("[note_batch_add_ctrl] JSON 解析失败: {:?}", e);
                Err(crate::tr_fmt!(
                    "参数格式错误: {}",
                    "參數格式錯誤: {}",
                    "Invalid parameter format: {}",
                    e
                ))
            }
        }
    })
    .await
    .map_err(|e| {
        crate::tr_fmt!(
            "后台批量写入任务异常: {}",
            "背景批次寫入任務異常: {}",
            "Background batch write task failed: {}",
            e
        )
    })?
}

#[tauri::command]
pub fn note_update_ctrl(msg: String) -> String {
    let payload: NoteItem = msg_unpack!(&msg, NoteItem).expect("解析失败");
    let hash = payload.clone().hash.unwrap();
    if !model::note::has_by_id(&hash) {
        model::note::add(payload);
        return msg_echo!((), 1);
    } else {
        model::note::update(payload);
        return msg_echo!((), 1);
    }
}

#[tauri::command]
pub fn note_delete_ctrl(msg: String) -> String {
    let payload: NoteItem = msg_unpack!(&msg, NoteItem).expect("解析失败");
    model::note::delete(&payload.hash.unwrap());
    msg_echo!((), 1)
}

#[tauri::command]
pub async fn note_generate_vector_ctrl() {
    let list = model::note::get_note_list();
    println!("len:{}", list.len());
    for item in list.iter() {
        let result = services::ai_assistant::embeddings(item.clone().content.unwrap()).await;
    }
    println!("执行完毕;;");
}
