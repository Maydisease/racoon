use serde_derive::{Deserialize, Serialize};
use rayon::prelude::*;
use crate::msg_unpack;
use crate::msg_echo;
use std::time::Instant;

#[derive(Serialize, Deserialize, Debug)]
struct TokenItem {
    pub(crate) id: u64,
    pub(crate) content: String,
}

#[derive(Serialize, Deserialize, Debug)]
struct TokenizationRunReq {
    pub(crate) tokens_list: Vec<TokenItem>,
}

#[tauri::command]
pub async fn token_split_ctrl(msg: String) -> String {
    let payload = msg_unpack!(&msg, TokenizationRunReq).expect("解析失败");

    // 记录开始时间
    let start_time = Instant::now();

    payload.tokens_list.par_iter().for_each(|_item| {
        // services::tokenization::run(&item.content, true).expect("Tokenization failed");
    });

    // 记录结束时间
    let duration = start_time.elapsed();

    // 打印总耗时
    println!("Total time elapsed in token_split_ctrl() is: {:?}", duration);

    msg_echo!((), 1)
}