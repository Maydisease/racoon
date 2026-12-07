use md5;
use serde_derive::{Deserialize, Serialize};
use crate::{msg_echo, msg_unpack};

#[derive(Serialize, Deserialize, Debug)]
struct EasyUtilForMd5Req {
    content: String
}

#[derive(Serialize, Deserialize, Debug)]
struct EasyUtilForMd5Res {
    content: String
}

pub fn run(msg: String) -> String {
    let payload = msg_unpack!(&msg, EasyUtilForMd5Req).expect("解析失败");
    let plaintext = payload.content;
    let hash = md5::compute(plaintext.as_bytes());
    msg_echo!(EasyUtilForMd5Res {
        content: format!("{:x}", hash)
    }, 1)
}