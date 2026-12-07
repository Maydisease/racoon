use serde_derive::{Deserialize, Serialize};
use crate::services::cloud_sync::scheduler::notify_local_change;
use crate::{model, msg_unpack, services};

#[derive(Serialize, Deserialize, Debug, Clone)]
struct NoteTagsGenerateTagsCtrlReq {
    pub(crate) note_hash: String,
    pub(crate) content: String,
}

#[tauri::command]
pub async fn note_tags_generate_tags(msg: String) {
    let payload: NoteTagsGenerateTagsCtrlReq = msg_unpack!(&msg, NoteTagsGenerateTagsCtrlReq).expect("解析失败");

    // 异步运行可能耗时的操作
    let get_tags_result = tokio::task::spawn_blocking(move || {
        let content_list = model::note::get_content_list();
        services::tokenization::run(&payload.content, &content_list, false, 5)
    }).await.unwrap(); // 使用 `.unwrap()` 或适当处理错误

    let mut tags: Vec<String> = Vec::new();

    for item in get_tags_result.iter() {
        let (tag, _time) = item;
        tags.push(String::from(tag));
    }

    println!("tags: {:?}", tags);

    model::note_tags::delete_by_note_hash(&payload.note_hash);
    model::note_tags::batch_add(&payload.note_hash, tags);
    notify_local_change();
}