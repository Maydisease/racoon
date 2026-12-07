use smcrypto::sm3;
use std::str;
use serde_derive::{Deserialize, Serialize};
use crate::{msg_echo, msg_unpack};

#[derive(Serialize, Deserialize, Debug)]
pub struct EasyUtilForHashSM3Res {
    pub content: String,
}

#[derive(Serialize, Deserialize, Debug)]
struct EasyUtilForHashSM3Req {
    content: String,
}

pub fn run(msg: String) -> String {
    let payload = msg_unpack!(&msg, EasyUtilForHashSM3Req).expect("解析失败");
    let hash = sm3::sm3_hash(payload.content.as_bytes());
    msg_echo!(EasyUtilForHashSM3Res {
        content: hash.clone()
    }, 1)
}