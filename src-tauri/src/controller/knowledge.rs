use serde_derive::{Deserialize, Serialize};
use serde_json::Value;
use crate::{msg_echo, msg_unpack, services};

#[derive(Serialize, Deserialize, Debug)]
struct AsyncDataItem {
    hash: String,
    title: String,
    content: String,
}

#[derive(Serialize, Deserialize, Debug)]
struct AsyncNoteToVectorStore {
    // data: Vec<AsyncDataItem>,
    title: String,
    content: String,
    archive_id: String,
}


#[derive(Serialize, Deserialize, Debug)]
struct AddNoteToVectorStore {
    title: String,
    content: String,
    archive_id: String,
}

#[derive(Serialize, Deserialize, Debug)]
struct UpdateNoteToVectorStore {
    title: String,
    content: String,
    archive_id: String,
}

#[derive(Serialize, Deserialize, Debug)]
struct SearchKnowledgeReq {
    query: String,
}

// "score": String("0.5307"),
// "archive_id": String("997e7314"),
// "chunk_index": String("0"),
// "filename": String("一篇文章"),
// "content": String("Write the press release Update the website Contact the media"),

#[derive(Serialize, Deserialize, Debug)]

struct SearchKnowledgeResultItemDebugScores {
    vector_score: String,
    keyword_score: String,
}

#[derive(Serialize, Deserialize, Debug)]
struct SearchKnowledgeResultItem {
    id: String,
    score: String,
    archive_id: String,
    chunk_index: String,
    filename: String,
    content: String,
    debug_scores: SearchKnowledgeResultItemDebugScores
}

#[derive(Serialize, Deserialize, Debug)]
struct SearchKnowledgeRes {
    query: String,
    results: Vec<SearchKnowledgeResultItem>,
}

#[tauri::command]
pub async fn async_note_to_vector_store(
    msg: String
) -> String {
    let payload: AsyncNoteToVectorStore = msg_unpack!(&msg,AsyncNoteToVectorStore).expect("解析失败");

    println!("async_note_to_vector_store {}", 1);

    let exist_result = services::qdrant::point_exists_by_doc_id(&payload.archive_id).await;

    if let Ok(result) = exist_result {
        if result {
            let result = services::qdrant::delete_by_field(&payload.archive_id).await;
            println!("清理完毕");
        }
    }
    let result = services::qdrant::write_content(payload.title, payload.content, Some(payload.archive_id)).await;

    match result {
        Ok(_) => {
            println!("添加完毕");
            msg_echo!((), 1)
        }
        Err(error) => {
            println!("Err {}", error);
            msg_echo!((), 0)
        }
    }
}

#[tauri::command]
pub async fn search_knowledge_ctrl(msg: String) -> String {
    let payload: SearchKnowledgeReq = msg_unpack!(&msg,SearchKnowledgeReq).expect("解析失败");
    let result = services::qdrant::search_content(&payload.query).await;

    if let Ok(value) = result {
        let res: SearchKnowledgeRes = serde_json::from_value(value).unwrap();
        msg_echo!(res, 1)
    } else {
        msg_echo!((), 0)
    }
}

#[tauri::command]
pub async fn clear_notes_vector_store_ctrl() -> String {
    let result = services::qdrant::clear_notes_store().await;

    if let Ok(_) = result {
        msg_echo!((), 1)
    } else {
        msg_echo!((), 0)
    }
}