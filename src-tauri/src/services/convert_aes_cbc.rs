use std::collections::HashMap;
use aes::cipher::{
    block_padding::Pkcs7,
    block_padding::ZeroPadding,
    block_padding::AnsiX923,
    block_padding::Iso10126,
    BlockModeDecrypt, BlockModeEncrypt, KeyIvInit};
use base64::{engine, Engine};
use hex::{encode as hex_encode, decode as hex_decode};
use std::str;
use serde_derive::{Deserialize, Serialize};
use crate::{msg_echo, msg_unpack};

#[derive(Serialize, Deserialize, Debug)]
pub struct EasyUtilFoAesRes {
    pub content: String,
}

// 定义 AES-128 CBC 加密器和解密器类型
type Aes128CbcEnc = cbc::Encryptor<aes::Aes128>;
type Aes128CbcDec = cbc::Decryptor<aes::Aes128>;

type Aes192CbcEnc = cbc::Encryptor<aes::Aes192>;
type Aes192CbcDec = cbc::Decryptor<aes::Aes192>;

type Aes256CbcEnc = cbc::Encryptor<aes::Aes256>;
type Aes256CbcDec = cbc::Decryptor<aes::Aes256>;

#[derive(PartialEq, Serialize, Deserialize, Debug)]
#[serde(rename_all = "lowercase")]
enum RunType {
    Encode,
    Decode,
}

#[derive(Serialize, Deserialize, Debug)]
struct EasyUtilForAesReq {
    run_type: RunType,
    mode: String,
    key: String,
    iv: String,
    padding: String,
    key_length: i32,
    content: String,
    output_format: String,
}

pub fn run(msg: String) -> String {
    let payload = msg_unpack!(&msg, EasyUtilForAesReq).expect("解析失败");

    // // 动态传入参数
    // let key = "8e2e49070ed8e54dc3b71d5d9f2635a3"; // 128 位（16 字节）密钥，Hex 字符串
    // let iv = "00000000000000000000000000000000"; // 16 字节 IV，Hex 字符串
    // let plaintext = "Hello, AES-CBC in Rust!"; // 明文
    // let output_format = "base64"; // 输出格式: base64 或 hex

    let result;

    if payload.run_type == RunType::Encode {
        result = encrypt_aes_cbc(&payload.key, &payload.iv, &payload.content, &payload.output_format, &payload.padding, payload.key_length)
    } else {
        result = decrypt_aes_cbc(&payload.key, &payload.iv, &payload.content, &payload.output_format, &payload.padding, payload.key_length)
    }

    match result {
        Ok(content) => {
            msg_echo!(EasyUtilFoAesRes {content: content.clone()}, 1)
        }
        Err(err) => {
            let fail_msg = err.to_string();
            println!("fail_msg:\n {}", fail_msg);
            msg_echo!((), 0, fail_msg.clone())
        }
    }
}

// AES-CBC 加密函数
fn encrypt_aes_cbc(
    key: &str,
    iv: &str,
    plaintext: &str,
    output_format: &str,
    padding: &str,
    key_length: i32,
) -> Result<String, String> {
    // 从 Hex 字符串解析密钥和 IV
    let key_bytes = key.as_bytes();
    let iv_bytes = iv.as_bytes();

    let key_map: HashMap<i32, usize> = HashMap::from([
        (128, 16), // 密钥长度 128位时, 密钥字符长度则是16字符
        (192, 24), // 密钥长度 192位时, 密钥字符长度则是24字符
        (256, 32), // 密钥长度 256位时, 密钥字符长度则是32字符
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

    // 将 IV 转换为固定长度的数组
    let iv_array: [u8; 16] = iv_bytes
        .try_into()
        .map_err(|_| crate::tr!("IV 长度必须是 16 字节", "IV 長度必須是 16 位元組", "IV length must be 16 bytes"))?;

    // 根据 key_length 动态选择加密器和密钥长度
    let ciphertext = match key_length {
        128 => {
            let key_array: [u8; 16] = key_bytes
                .try_into()
                .map_err(|_| crate::tr!("密钥长度必须是 16 字节 (AES-128)", "金鑰長度必須是 16 位元組 (AES-128)", "Key length must be 16 bytes (AES-128)"))?;
            let encryptor = Aes128CbcEnc::new(&key_array.into(), &iv_array.into());
            encrypt_with_padding(encryptor, plaintext, padding)?
        }
        192 => {
            let key_array: [u8; 24] = key_bytes
                .try_into()
                .map_err(|_| crate::tr!("密钥长度必须是 24 字节 (AES-192)", "金鑰長度必須是 24 位元組 (AES-192)", "Key length must be 24 bytes (AES-192)"))?;
            let encryptor = Aes192CbcEnc::new(&key_array.into(), &iv_array.into());
            encrypt_with_padding(encryptor, plaintext, padding)?
        }
        256 => {
            let key_array: [u8; 32] = key_bytes
                .try_into()
                .map_err(|_| crate::tr!("密钥长度必须是 32 字节 (AES-256)", "金鑰長度必須是 32 位元組 (AES-256)", "Key length must be 32 bytes (AES-256)"))?;
            let encryptor = Aes256CbcEnc::new(&key_array.into(), &iv_array.into());
            encrypt_with_padding(encryptor, plaintext, padding)?
        }
        _ => return Err(crate::tr!("错误的密钥长度", "錯誤的金鑰長度", "Invalid key length").to_string()),
    };

    // 根据输出格式返回加密结果
    match output_format {
        "base64" => Ok(engine::general_purpose::STANDARD.encode(&ciphertext)),
        "hex" => Ok(hex_encode(&ciphertext)),
        _ => Err(crate::tr!("不支持的输出格式", "不支援的輸出格式", "Unsupported output format").to_string()),
    }
}

// 加密并填充数据的统一逻辑
fn encrypt_with_padding<E>(
    encryptor: E,
    plaintext: &str,
    padding: &str,
) -> Result<Vec<u8>, &'static str>
where
    E: BlockModeEncrypt,
{
    match padding {
        "pkcs7padding" => Ok(encryptor.encrypt_padded_vec::<Pkcs7>(plaintext.as_bytes())),
        "zeropadding" => Ok(encryptor.encrypt_padded_vec::<ZeroPadding>(plaintext.as_bytes())),
        "iso10126" => Ok(encryptor.encrypt_padded_vec::<Iso10126>(plaintext.as_bytes())),
        "ansix923" => Ok(encryptor.encrypt_padded_vec::<AnsiX923>(plaintext.as_bytes())),
        _ => Err(crate::tr!("不支持的填充方式", "不支援的填充方式", "Unsupported padding type")),
    }
}

// 解密并移除填充的统一逻辑
fn decrypt_with_padding<D>(
    decryptor: D,
    ciphertext_bytes: &[u8],
    padding: &str,
) -> Result<Vec<u8>, &'static str>
where
    D: BlockModeDecrypt,
{
    match padding {
        "pkcs7padding" => decryptor
            .decrypt_padded_vec::<Pkcs7>(ciphertext_bytes)
            .map_err(|_| crate::tr!("解密失败", "解密失敗", "Decryption failed")),
        "zeropadding" => decryptor
            .decrypt_padded_vec::<ZeroPadding>(ciphertext_bytes)
            .map_err(|_| crate::tr!("解密失败", "解密失敗", "Decryption failed")),
        "iso10126" => decryptor
            .decrypt_padded_vec::<Iso10126>(ciphertext_bytes)
            .map_err(|_| crate::tr!("解密失败", "解密失敗", "Decryption failed")),
        "ansix923" => decryptor
            .decrypt_padded_vec::<AnsiX923>(ciphertext_bytes)
            .map_err(|_| crate::tr!("解密失败", "解密失敗", "Decryption failed")),
        _ => Err(crate::tr!("不支持的填充方式", "不支援的填充方式", "Unsupported padding type")),
    }
}

// AES-CBC 解密函数
fn decrypt_aes_cbc(
    key: &str,
    iv: &str,
    ciphertext: &str,
    input_format: &str,
    padding: &str,
    key_length: i32,
) -> Result<String, String> {
    // 从 Hex 字符串解析密钥和 IV
    let key_bytes = key.as_bytes();
    let iv_bytes = iv.as_bytes();

    // 将 IV 转换为固定长度的数组
    let iv_array: [u8; 16] = iv_bytes
        .try_into()
        .map_err(|_| crate::tr!("IV 长度必须是 16 字节", "IV 長度必須是 16 位元組", "IV length must be 16 bytes"))?;

    // 根据输入格式解码密文
    let ciphertext_bytes = match input_format {
        "base64" => engine::general_purpose::STANDARD.decode(ciphertext).map_err(|_| crate::tr!("Base64 解码失败", "Base64 解碼失敗", "Base64 decode failed"))?,
        "hex" => hex_decode(ciphertext).map_err(|_| crate::tr!("Hex 解码失败", "Hex 解碼失敗", "Hex decode failed"))?,
        _ => return Err(crate::tr!("不支持的输入格式", "不支援的輸入格式", "Unsupported input format").to_string()),
    };

    // 根据 key_length 动态选择解密器和密钥长度
    let plaintext = match key_length {
        128 => {
            let key_array: [u8; 16] = key_bytes
                .try_into()
                .map_err(|_| crate::tr!("密钥长度必须是 16 字节 (AES-128)", "金鑰長度必須是 16 位元組 (AES-128)", "Key length must be 16 bytes (AES-128)"))?;
            let decryptor = Aes128CbcDec::new(&key_array.into(), &iv_array.into());
            decrypt_with_padding(decryptor, &ciphertext_bytes, padding)?
        }
        192 => {
            let key_array: [u8; 24] = key_bytes
                .try_into()
                .map_err(|_| crate::tr!("密钥长度必须是 24 字节 (AES-192)", "金鑰長度必須是 24 位元組 (AES-192)", "Key length must be 24 bytes (AES-192)"))?;
            let decryptor = Aes192CbcDec::new(&key_array.into(), &iv_array.into());
            decrypt_with_padding(decryptor, &ciphertext_bytes, padding)?
        }
        256 => {
            let key_array: [u8; 32] = key_bytes
                .try_into()
                .map_err(|_| crate::tr!("密钥长度必须是 32 字节 (AES-256)", "金鑰長度必須是 32 位元組 (AES-256)", "Key length must be 32 bytes (AES-256)"))?;
            let decryptor = Aes256CbcDec::new(&key_array.into(), &iv_array.into());
            decrypt_with_padding(decryptor, &ciphertext_bytes, padding)?
        }
        _ => return Err(crate::tr!("错误的密钥长度", "錯誤的金鑰長度", "Invalid key length").to_string()),
    };

    // 转换为 UTF-8 字符串
    let plaintext_str = str::from_utf8(&plaintext).map_err(|_| crate::tr!("UTF-8 解码失败", "UTF-8 解碼失敗", "UTF-8 decode failed"))?;
    Ok(plaintext_str.to_string())
}