use smcrypto::sm2;
use base64::{engine, Engine};
use hex::{encode as hex_encode, decode as hex_decode};
use std::str;
use serde_derive::{Deserialize, Serialize};
use crate::{msg_echo, msg_unpack};

#[derive(Serialize, Deserialize, Debug)]
pub struct EasyUtilForRsaSM2Res {
    pub content: String,
}

#[derive(PartialEq, Serialize, Deserialize, Debug)]
#[serde(rename_all = "lowercase")]
enum RunType {
    Generate,
    Encode,
    Decode,
}

#[derive(Serialize, Deserialize, Debug)]
struct EasyUtilForRsaSM2Req {
    run_type: RunType,
    content: Option<String>,
    sk: Option<String>,
    pk: Option<String>,
    input_format: Option<String>,
}
#[derive(Serialize, Deserialize, Debug)]
struct EasyUtilForRsaSM2GenKeyPayload {
    sk: String,
    pk: String,
}

pub fn run(msg: String) -> String {
    let payload = msg_unpack!(&msg, EasyUtilForRsaSM2Req).expect("解析失败");

    if payload.run_type == RunType::Generate {
        let (sk, pk) = sm2::gen_keypair();
        let gen_key_payload = EasyUtilForRsaSM2GenKeyPayload {
            sk,
            pk,
        };
        return msg_echo!(gen_key_payload, 1);
    };

    if payload.run_type == RunType::Encode {
        if let None = payload.content {
            return msg_echo!((), 0, crate::tr!("缺少content(输入内容)参数", "缺少 content（輸入內容）參數", "Missing content parameter"));
        }

        if let None = payload.pk {
            return msg_echo!((), 0, crate::tr!("缺少pk(私钥)参数", "缺少 pk（私鑰）參數", "Missing pk (key) parameter"));
        }

        if let None = payload.input_format {
            return msg_echo!((), 0, crate::tr!("缺少input_format(输出格式)参数", "缺少 input_format（輸出格式）參數", "Missing input_format parameter"));
        }


        let pk = payload.pk.unwrap();
        let content = payload.content.unwrap();

        let enc_ctx = sm2::Encrypt::new(&pk);
        let enc = enc_ctx.encrypt(content.as_bytes());

        let ciphertext_bytes = match payload.input_format.unwrap().as_str() {
            "hex" => Ok(hex::encode(&enc)), // 返回 Hex 格式的密文
            "base64" => Ok(engine::general_purpose::STANDARD.encode(&enc)),  // 返回 Base64 格式的密文
            _ => Err("Invalid output_format. Use 'hex' or 'base64'.".to_string()),
        };

        return match ciphertext_bytes {
            Ok(content) => {
                msg_echo!(EasyUtilForRsaSM2Res {content: content.clone()}, 1)
            }
            Err(_) => {
                msg_echo!((), 0, crate::tr!("意外错误", "非預期錯誤", "Unexpected error"))
            }
        };
    };

    if payload.run_type == RunType::Decode {
        if let None = payload.content {
            return msg_echo!((), 0, crate::tr!("缺少content(输入内容)参数", "缺少 content（輸入內容）參數", "Missing content parameter"));
        }

        if let None = payload.sk {
            return msg_echo!((), 0, crate::tr!("缺少pk(公钥)参数", "缺少 pk（公鑰）參數", "Missing sk (key) parameter"));
        }

        if let None = payload.input_format {
            return msg_echo!((), 0, crate::tr!("缺少input_format(输出格式)参数", "缺少 input_format（輸出格式）參數", "Missing input_format parameter"));
        }

        let sk = payload.sk.unwrap();
        let content = payload.content.unwrap();
        let input_format = payload.input_format.unwrap();


        let ciphertext_bytes = match input_format.as_str() {
            "base64" => engine::general_purpose::STANDARD.decode(content).map_err(|_| crate::tr!("Base64 解码失败", "Base64 解碼失敗", "Base64 decode failed")),
            "hex" => hex_decode(content).map_err(|_| crate::tr!("Hex 解码失败", "Hex 解碼失敗", "Hex decode failed")),
            _ => return msg_echo!((), 0, crate::tr!("不受支持的类型", "不支援的類型", "Unsupported format"))
        };

        return match ciphertext_bytes {
            Ok(content) => {
                let dec_ctx = sm2::Decrypt::new(&sk);
                let dec = dec_ctx.decrypt(&content);
                msg_echo!(EasyUtilForRsaSM2Res {content:String::from_utf8(dec.clone()).unwrap()}, 1)
            }
            Err(err) => {
                msg_echo!((), 0, err)
            }
        };
    }

    msg_echo!((), 0, crate::tr!("意外错误2", "非預期錯誤", "Unexpected error"))
}

fn encrypt() {}

fn decrypt() {}