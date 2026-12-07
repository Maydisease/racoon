extern crate strsim;
use strsim::{jaro};

use serde::{Deserialize, Serialize};
use crate::{msg_echo, msg_unpack};


#[derive(Serialize, Deserialize, Debug)]
struct SearchContentDiffReqTarget {
    hash: String,
    content: String
}

#[derive(Serialize, Deserialize, Debug)]
struct SearchContentDiffReq {
    current: String,
    target: Vec<SearchContentDiffReqTarget>
}

#[derive(Serialize, Deserialize, Debug)]
struct SearchContentDiffResData {
    hash: String,
    score: f64
}

type SearchContentDiffRes = Vec<SearchContentDiffResData>;

#[tauri::command]
pub fn search_content_diff_ctrl(msg: String) -> String {

    let payload = msg_unpack!(&msg, SearchContentDiffReq).expect("解析失败");
    let mut response: SearchContentDiffRes = Vec::new();
    for item in payload.target.iter() {
        response.push(SearchContentDiffResData {
            hash: item.hash.clone(),
            score: jaro(&payload.current, &item.content)
        });
    }
    msg_echo!(response, 1)
}