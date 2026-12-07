use url::form_urlencoded;
use serde_derive::{Deserialize, Serialize};
use crate::{msg_echo, msg_unpack};

#[derive(Serialize, Deserialize, Debug)]
struct EasyUtilForUrlReq {
    content: String,
    run_type: String
}

#[derive(Serialize, Deserialize, Debug)]
struct EasyUtilForUrlRes {
    content: String
}

fn encode(input: &str) -> String {
    form_urlencoded::byte_serialize(input.as_bytes()).collect()
}

fn decode(encoded: &str) -> String {
    let decoded: String = form_urlencoded::parse(encoded.as_bytes())
        .map(|(key, value)| {
            if value.is_empty() {
                key.to_string()
            } else {
                format!("{}={}", key, value)
            }
        })
        .collect::<Vec<String>>()
        .join("&");

    decoded
}

pub fn run(msg: String) -> String {
    let payload = msg_unpack!(&msg, EasyUtilForUrlReq).expect("解析失败");
    let plaintext = payload.content;

    let mut content = String::new();

    if payload.run_type == "encode" {
        content = encode(&plaintext);
    }

    if payload.run_type == "decode" {
        content = decode(&plaintext);
    }

    msg_echo!(EasyUtilForUrlRes {
        content: content.clone()
    }, 1)
}