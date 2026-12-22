use smcrypto::sm4;
use std::str;
use base64::{engine, Engine};
use hex::{encode as hex_encode, decode as hex_decode};
use serde_derive::{Deserialize, Serialize};
use crate::{msg_echo, msg_unpack};

#[derive(PartialEq, Serialize, Deserialize, Debug)]
#[serde(rename_all = "lowercase")]
enum RunType {
    Encode,
    Decode,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct EasyUtilForAesSM4Res {
    pub content: String,
}

#[derive(Serialize, Deserialize, Debug)]
struct EasyUtilForAesSM4Req {
    content: Option<String>,
    run_type: RunType,
    input_format: String,
    mode: String,
    iv: Option<String>,
    key: Option<String>,
}

pub fn run(msg: String) -> String {
    let payload = msg_unpack!(&msg, EasyUtilForAesSM4Req).expect("解析失败");

    if payload.run_type == RunType::Encode {
        if payload.mode == "CBC" {

            if None == payload.content {
                return msg_echo!((), 0, crate::tr!("缺少content参数", "缺少 content 參數", "Missing content parameter"));
            }

            if None == payload.key {
                return msg_echo!((), 0, crate::tr!("缺少key参数", "缺少 key 參數", "Missing key parameter"));
            }

            if None == payload.iv {
                return msg_echo!((), 0, crate::tr!("缺少iv参数", "缺少 iv 參數", "Missing iv parameter"));
            }

            let key = payload.key.unwrap();
            let iv = payload.iv.unwrap();
            let content = payload.content.unwrap();
            let input_format = payload.input_format;

            if key.len() != 16 {
                return msg_echo!((), 0, crate::tr!("key的长度必须是16个字符", "key 的長度必須是 16 個字元", "Key must be 16 characters"));
            }

            if iv.len() != 16 {
                return msg_echo!((), 0, crate::tr!("iv的长度必须是16个字符", "iv 的長度必須是 16 個字元", "IV must be 16 characters"));
            }

            let sm4_cbc = sm4::CryptSM4CBC::new(key.as_bytes(), iv.as_bytes());
            let enc_cbc = sm4_cbc.encrypt_cbc(content.as_bytes());

            let ciphertext_bytes = match input_format.as_str() {
                "hex" => Ok(hex::encode(&enc_cbc)), // 返回 Hex 格式的密文
                "base64" => Ok(engine::general_purpose::STANDARD.encode(&enc_cbc)),  // 返回 Base64 格式的密文
                _ => Err("Invalid output_format. Use 'hex' or 'base64'.".to_string()),
            };

            return match ciphertext_bytes {
                Ok(value) => {
                    return msg_echo!(EasyUtilForAesSM4Res {
                        content: value.clone()
                    }, 1)
                }
                Err(err) => {
                    return msg_echo!((), 0, err)
                }
            };
        }

        if payload.mode == "ECB" {
            if None == payload.content {
                return msg_echo!((), 0, crate::tr!("缺少content参数", "缺少 content 參數", "Missing content parameter"));
            }

            if None == payload.key {
                return msg_echo!((), 0, crate::tr!("缺少key参数", "缺少 key 參數", "Missing key parameter"));
            }

            let input_format = payload.input_format;
            let key = payload.key.unwrap();
            let content = payload.content.unwrap();

            if key.len() != 16 {
                return msg_echo!((), 0, crate::tr!("key的长度必须是16个字符", "key 的長度必須是 16 個字元", "Key must be 16 characters"));
            }

            let sm4_ecb = sm4::CryptSM4ECB::new(key.as_bytes());
            let enc_ecb = sm4_ecb.encrypt_ecb(content.as_bytes());

            let ciphertext_bytes = match input_format.as_str() {
                "hex" => Ok(hex::encode(&enc_ecb)), // 返回 Hex 格式的密文
                "base64" => Ok(engine::general_purpose::STANDARD.encode(&enc_ecb)),  // 返回 Base64 格式的密文
                _ => Err("Invalid output_format. Use 'hex' or 'base64'.".to_string()),
            };

            return match ciphertext_bytes {
                Ok(value) => {
                    msg_echo!(EasyUtilForAesSM4Res {
                        content: value.clone()
                    }, 1)
                }
                Err(err) => {
                    msg_echo!((), 0, err)
                }
            };
        }
    }

    if payload.run_type == RunType::Decode {
        if payload.mode == "CBC" {
            if None == payload.content {
                return msg_echo!((), 0, crate::tr!("缺少content参数", "缺少 content 參數", "Missing content parameter"));
            }

            if None == payload.key {
                return msg_echo!((), 0, crate::tr!("缺少key参数", "缺少 key 參數", "Missing key parameter"));
            }

            if None == payload.iv {
                return msg_echo!((), 0, crate::tr!("缺少iv参数", "缺少 iv 參數", "Missing iv parameter"));
            }

            let iv = payload.iv.unwrap();
            let key = payload.key.unwrap();
            let content = payload.content.unwrap();
            let input_format = payload.input_format;

            if iv.len() != 16 {
                return msg_echo!((), 0, crate::tr!("iv的长度必须是16个字符", "iv 的長度必須是 16 個字元", "IV must be 16 characters"));
            }

            if key.len() != 16 {
                return msg_echo!((), 0, crate::tr!("key的长度必须是16个字符", "key 的長度必須是 16 個字元", "Key must be 16 characters"));
            }

            let ciphertext_bytes = match input_format.as_str() {
                "base64" => engine::general_purpose::STANDARD.decode(content).map_err(|_| crate::tr!("Base64 解码失败", "Base64 解碼失敗", "Base64 decode failed")),
                "hex" => hex_decode(content).map_err(|_| crate::tr!("Hex 解码失败", "Hex 解碼失敗", "Hex decode failed")),
                _ => return msg_echo!((), 0, crate::tr!("不受支持的类型", "不支援的類型", "Unsupported format"))
            };

            return match ciphertext_bytes {
                Ok(value) => {
                    let sm4_cbc = sm4::CryptSM4CBC::new(key.as_bytes(), iv.as_bytes());
                    let dec_cbc = sm4_cbc.decrypt_cbc(&value);
                    return msg_echo!(EasyUtilForAesSM4Res {
                        content: String::from_utf8(dec_cbc.clone()).unwrap()
                    }, 1);
                }
                Err(err) => {
                    return msg_echo!((), 0, err)
                }
            };
        }

        if payload.mode == "ECB" {
            if None == payload.content {
                return msg_echo!((), 0, crate::tr!("缺少content参数", "缺少 content 參數", "Missing content parameter"));
            }

            if None == payload.key {
                return msg_echo!((), 0, crate::tr!("缺少key参数", "缺少 key 參數", "Missing key parameter"));
            }

            let key = payload.key.unwrap();
            let content = payload.content.unwrap();

            if key.len() != 16 {
                return msg_echo!((), 0, crate::tr!("key的长度必须是16个字符", "key 的長度必須是 16 個字元", "Key must be 16 characters"));
            }

            let sm4_ecb = sm4::CryptSM4ECB::new(key.as_bytes());
            let input_format = payload.input_format;

            let ciphertext_bytes = match input_format.as_str() {
                "base64" => engine::general_purpose::STANDARD.decode(content).map_err(|_| crate::tr!("Base64 解码失败", "Base64 解碼失敗", "Base64 decode failed")),
                "hex" => hex_decode(content).map_err(|_| crate::tr!("Hex 解码失败", "Hex 解碼失敗", "Hex decode failed")),
                _ => return msg_echo!((), 0, crate::tr!("不受支持的类型", "不支援的類型", "Unsupported format"))
            };

            return match ciphertext_bytes {
                Ok(value) => {
                    let dec_ecb = sm4_ecb.decrypt_ecb(&value);
                    return msg_echo!(EasyUtilForAesSM4Res {
                        content: String::from_utf8(dec_ecb.clone()).unwrap()
                    }, 1);
                }
                Err(err) => {
                    return msg_echo!((), 0, err)
                }
            };
        }
    }


    msg_echo!((), 0, crate::tr!("意外的错误", "非預期的錯誤", "Unexpected error"))
}