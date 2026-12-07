use base64::{engine, Engine};
use serde::{Deserialize, Serialize};
use crate::{msg_echo, msg_unpack};

extern crate serde;

#[derive(PartialEq, Serialize, Deserialize, Debug)]
#[serde(rename_all = "lowercase")]
enum RunType {
    Encode,
    Decode,
}

#[derive(Serialize, Deserialize, Debug)]
struct EasyUtilForBase64Res {
    content: Option<String>,
}

#[derive(Serialize, Deserialize, Debug)]
struct EasyUtilForBase64Req {
    run_type: RunType,
    content: String,
}

pub fn run(msg: String) -> String {
    let payload = msg_unpack!(&msg, EasyUtilForBase64Req).expect("解析失败");

    if payload.run_type == RunType::Encode {

        let plaintext = payload.content;
        let result = engine::general_purpose::STANDARD.encode(plaintext);

        println!("编码成功: {:?}", result.clone());

        msg_echo!(EasyUtilForBase64Res {
            content: Some(result.clone())
        }, 1)

    } else {
        let ciphertext = payload.content;
        println!("解码原文: {}", ciphertext.clone());
        let result = engine::general_purpose::STANDARD.decode(ciphertext.clone());


        match result.clone() {
            Ok(c) => {
                println!("c {:?}", c)
            },
            Err(e) => {
                println!("e {:?}", e)
            }
        }

        result.clone()
            .map(|content| {
                msg_echo!(EasyUtilForBase64Res {content: String::from_utf8(content.clone()).ok()}, 1)
            }).unwrap_or_else(|_err| {
            println!("解码失败: {:?}", _err);
            msg_echo!(EasyUtilForBase64Res {content: None}, 0)
        })
    }
}