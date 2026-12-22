use std::collections::HashMap;
use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{AesGcm, Key, Nonce};
use base64::{decode, encode, engine, Engine};
use hex;
use std::str;
use aes::{Aes128, Aes192, Aes256};
use cipher::consts::{U12, U16, U24, U32};
use serde_derive::{Deserialize, Serialize};
use crate::{msg_echo, msg_unpack};

#[derive(PartialEq, Serialize, Deserialize, Debug)]
#[serde(rename_all = "lowercase")]
enum RunType {
    Encode,
    Decode,
}

type Aes128Gcm = AesGcm<Aes128, U12>;
type Aes192Gcm = AesGcm<Aes192, U12>;
type Aes256Gcm = AesGcm<Aes256, U12>;

#[derive(Serialize, Deserialize, Debug)]
struct EasyUtilForAesReq {
    run_type: RunType,
    key: String,
    iv: String,
    content: String,
    aad: Option<String>,
    output_format: String,
    key_length: i32,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct EasyUtilFoAesRes {
    pub content: String,
}

/// 加密函数：将明文加密为密文
fn encrypt(
    key: &str,
    iv: &str,
    plaintext: &str,
    aad: Option<String>,
    output_format: &str,
    key_length: i32,
) -> Result<String, String> {
    println!("RESULT: key: {}", key);
    println!("RESULT: iv: {}", iv);
    println!("RESULT: plaintext: {}", plaintext);
    println!("RESULT: input_format: {}", output_format);
    println!("RESULT: key_length: {}", key_length);

    // 1. 密钥处理
    let key_bytes = key.as_bytes();

    let key_map: HashMap<i32, usize> = HashMap::from([
        (128, 16),
        (192, 24),
        (256, 32),
    ]);

    let key_len_eq = key_map.get(&key_length).unwrap();

    // 检查密钥和 IV 的长度
    if &key_bytes.len() != key_len_eq {
        let msg = crate::tr_fmt!(
            "密钥长度必须是 {} 字节",
            "金鑰長度必須是 {} 位元組",
            "Key length must be {} bytes",
            key_len_eq
        );
        return Err(msg);
    }

    // 2. IV 处理
    let iv_bytes = iv.as_bytes();
    println!("iv_bytes.len(): {}", iv_bytes.clone().len());
    if iv_bytes.len() != 12 {
        return Err(crate::tr!(
            "IV 参数必须是 12个字符 (96 bits).",
            "IV 參數必須是 12 個字元 (96 bits).",
            "IV must be 12 characters (96 bits)."
        )
        .to_string());
    }
    let nonce = Nonce::from_slice(&iv_bytes);

    // 3. AAD 处理
    let binding = aad.unwrap_or(String::new());
    let aad_bytes = binding.as_bytes();

    let ciphertext = match key_length {
        128 => {
            let key = Key::<Aes128Gcm>::from_slice(&key_bytes);
            let cipher = Aes128Gcm::new(key);
            let plaintext_bytes = plaintext.as_bytes();
            let encrypted_bytes = cipher
                .encrypt(nonce, Payload { msg: plaintext_bytes, aad: aad_bytes })
                .map_err(|e| format!("Encryption failed: {}", e))?;
            encrypted_bytes
        }
        192 => {
            let key = Key::<Aes192Gcm>::from_slice(&key_bytes);
            let cipher = Aes192Gcm::new(key);
            let plaintext_bytes = plaintext.as_bytes();
            let encrypted_bytes = cipher
                .encrypt(nonce, Payload { msg: plaintext_bytes, aad: aad_bytes })
                .map_err(|e| format!("Encryption failed: {}", e))?;
            encrypted_bytes
        }
        256 => {
            let key = Key::<Aes256Gcm>::from_slice(&key_bytes);
            let cipher = Aes256Gcm::new(key);
            let plaintext_bytes = plaintext.as_bytes();
            let encrypted_bytes = cipher
                .encrypt(nonce, Payload { msg: plaintext_bytes, aad: aad_bytes })
                .map_err(|e| format!("Encryption failed: {}", e))?;
            encrypted_bytes
        }
        _ => return Err("Invalid input_format. Use 'hex' or 'base64'.".to_string()),
    };

    // // 5. 输出格式
    match output_format.to_lowercase().as_str() {
        "hex" => Ok(hex::encode(&ciphertext)), // 返回 Hex 格式的密文
        "base64" => Ok(engine::general_purpose::STANDARD.encode(&ciphertext)),  // 返回 Base64 格式的密文
        _ => Err("Invalid output_format. Use 'hex' or 'base64'.".to_string()),
    }
}

fn decrypt(
    key: &str,
    iv: &str,
    ciphertext: &str,
    aad: Option<String>,
    input_format: &str,
    key_length: i32,
) -> Result<String, String> {
    println!("RESULT: key: {}", key);
    println!("RESULT: iv: {}", iv);
    println!("RESULT: ciphertext: {}", ciphertext);
    println!("RESULT: input_format: {}", input_format);
    println!("RESULT: key_length: {}", key_length);

    // 1. 密钥处理
    let key_bytes = key.as_bytes();

    // 2. IV 处理
    let iv_bytes = iv.as_bytes();
    if iv_bytes.len() != 12 {
        return Err(crate::tr!(
            "IV 参数必须是 12个字符 (96 bits).",
            "IV 參數必須是 12 個字元 (96 bits).",
            "IV must be 12 characters (96 bits)."
        )
        .to_string());
    }
    let nonce = Nonce::from_slice(&iv_bytes);

    // 3. AAD 处理
    let binding = aad.unwrap_or(String::new());
    let aad_bytes = binding.as_bytes();

    println!("decode: aad_bytes {:?}", nonce);

    // 4. 解析密文格式
    let ciphertext_bytes = match input_format.to_lowercase().as_str() {
        "hex" => hex::decode(ciphertext).map_err(|_| "Failed to decode Hex ciphertext.")?,
        "base64" => engine::general_purpose::STANDARD.decode(ciphertext).map_err(|_| "Failed to decode Base64 ciphertext.")?,
        _ => return Err("Invalid input_format. Use 'hex' or 'base64'.".to_string()),
    };


    match key_length {
        128 => {
            let key = Key::<Aes128Gcm>::from_slice(&key_bytes);
            let cipher = Aes128Gcm::new(key);

            let decrypted_bytes = cipher
                .decrypt(nonce, Payload { msg: &ciphertext_bytes, aad: aad_bytes })
                .map_err(|e| format!("Decryption failed:128 {}", e))?;
            String::from_utf8(decrypted_bytes).map_err(|e| format!("Decryption produced invalid UTF-8: {}", e))
        }
        192 => {
            let key = Key::<Aes192Gcm>::from_slice(&key_bytes);
            let cipher = Aes192Gcm::new(key);

            let decrypted_bytes = cipher
                .decrypt(nonce, Payload { msg: &ciphertext_bytes, aad: aad_bytes })
                .map_err(|e| format!("Decryption failed:192 {}", e))?;
            String::from_utf8(decrypted_bytes).map_err(|e| format!("Decryption produced invalid UTF-8: {}", e))
        }
        256 => {
            let key = Key::<Aes256Gcm>::from_slice(&key_bytes);
            let cipher = Aes256Gcm::new(key);

            let decrypted_bytes = cipher
                .decrypt(nonce, Payload { msg: &ciphertext_bytes, aad: aad_bytes })
                .map_err(|e| format!("Decryption failed:256 {}", e))?;
            String::from_utf8(decrypted_bytes).map_err(|e| format!("Decryption produced invalid UTF-8: {}", e))
        }
        _ => Err("Invalid key_length. Must be 128, 192, or 256.".to_string()),
    }
}

pub fn run(
    msg: String
) -> String {
    let payload = msg_unpack!(&msg, EasyUtilForAesReq).expect("解析失败");

    let result;
    if payload.run_type == RunType::Encode {
        result = encrypt(&payload.key, &payload.iv, &payload.content, payload.aad, &payload.output_format, payload.key_length);
    } else {
        result = decrypt(&payload.key, &payload.iv, &payload.content, payload.aad, &payload.output_format, payload.key_length);
    }

    match result {
        Ok(content) => {
            msg_echo!(EasyUtilFoAesRes {content: content.clone()}, 1)
        }
        Err(err) => {
            let fail_msg = err.to_string();
            msg_echo!((), 0, fail_msg.clone())
        }
    }
}
