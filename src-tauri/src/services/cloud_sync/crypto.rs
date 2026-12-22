//! Zero-knowledge E2EE primitives shared byte-for-byte with Browser WebCrypto API:
//! - KDF: PBKDF2-HMAC-SHA256 (600,000 iterations) -> HKDF-SHA256
//! - AEAD: AES-256-GCM with 12-byte random nonce and domain-separated AAD
//!
//! Never log keys, passphrases, or decrypted payloads.

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Key, Nonce};
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine as _;
use hmac::{Hmac, Mac};
use rand::rngs::OsRng;
use rand::RngCore;
use sha2::{Digest, Sha256};
use zeroize::Zeroizing;

pub const DEFAULT_PBKDF2_ITERS: u32 = 600_000;
const ASSET_MAGIC: &[u8; 4] = b"RCS1";
const KEYSLOT_AAD: &[u8] = b"racoon-keyslot:v1:primary";

type HmacSha256 = Hmac<Sha256>;

pub fn random_bytes_32() -> Zeroizing<[u8; 32]> {
    let mut out = Zeroizing::new([0u8; 32]);
    OsRng.fill_bytes(&mut *out);
    out
}

pub fn random_nonce_12() -> [u8; 12] {
    let mut out = [0u8; 12];
    OsRng.fill_bytes(&mut out);
    out
}

/// Standard RFC 2898 / RFC 6070 PBKDF2-HMAC-SHA256 producing a 32-byte key.
pub fn pbkdf2_hmac_sha256_32(password: &[u8], salt: &[u8], iterations: u32) -> Zeroizing<[u8; 32]> {
    let iters = iterations.max(1);
    let mut u = Zeroizing::new([0u8; 32]);
    let mut t = Zeroizing::new([0u8; 32]);

    let mut mac = <HmacSha256 as Mac>::new_from_slice(password).expect("HMAC accepts any key length");
    mac.update(salt);
    mac.update(&1u32.to_be_bytes());
    u.copy_from_slice(&mac.finalize().into_bytes());
    t.copy_from_slice(&*u);

    for _ in 1..iters {
        let mut step = <HmacSha256 as Mac>::new_from_slice(password).expect("HMAC accepts any key length");
        step.update(&*u);
        u.copy_from_slice(&step.finalize().into_bytes());
        for i in 0..32 {
            t[i] ^= u[i];
        }
    }
    t
}

/// Standard RFC 5869 HKDF-SHA256 producing 32 bytes (matches WebCrypto HKDF deriveBits 256).
pub fn hkdf_sha256_32(ikm: &[u8], salt: &[u8], info: &[u8]) -> Zeroizing<[u8; 32]> {
    let mut extract = <HmacSha256 as Mac>::new_from_slice(salt).expect("HMAC accepts any salt length");
    extract.update(ikm);
    let mut prk = Zeroizing::new([0u8; 32]);
    prk.copy_from_slice(&extract.finalize().into_bytes());

    let mut expand = <HmacSha256 as Mac>::new_from_slice(&*prk).expect("HMAC accepts PRK");
    expand.update(info);
    expand.update(&[1u8]);
    let mut out = Zeroizing::new([0u8; 32]);
    out.copy_from_slice(&expand.finalize().into_bytes());
    out
}

pub struct PassphraseKeys {
    pub kek: Zeroizing<[u8; 32]>,
    pub auth_proof_hex: Zeroizing<String>,
}

pub fn derive_passphrase_keys(
    passphrase: &str,
    salt: &[u8],
    iterations: u32,
) -> PassphraseKeys {
    let pw_secret = pbkdf2_hmac_sha256_32(passphrase.as_bytes(), salt, iterations);
    let kek = hkdf_sha256_32(&*pw_secret, salt, b"racoon-kek-v1");
    let auth_bytes = hkdf_sha256_32(&*pw_secret, salt, b"racoon-auth-v1");
    let auth_proof_hex = Zeroizing::new(hex::encode(&*auth_bytes));
    PassphraseKeys { kek, auth_proof_hex }
}

pub struct DataKeys {
    pub record_key: Zeroizing<[u8; 32]>,
    pub asset_key: Zeroizing<[u8; 32]>,
}

pub fn derive_data_keys(smk: &[u8; 32], salt: &[u8]) -> DataKeys {
    let record_key = hkdf_sha256_32(smk, salt, b"racoon-records-v1");
    let asset_key = hkdf_sha256_32(smk, salt, b"racoon-assets-v1");
    DataKeys { record_key, asset_key }
}

/// Derives the dedicated 256-bit AES-GCM subkey for real-time E2EE collaboration rooms.
/// Matches WebCrypto `deriveCollabKey` (`HKDF-SHA256`, info = `"racoon-collab-v1"`) byte-for-byte.
pub fn derive_collab_key(smk: &[u8; 32], salt: &[u8]) -> Zeroizing<[u8; 32]> {
    hkdf_sha256_32(smk, salt, b"racoon-collab-v1")
}

fn aes_gcm_encrypt(key_bytes: &[u8; 32], aad: &[u8], plaintext: &[u8]) -> Result<Vec<u8>, String> {
    let key = Key::<Aes256Gcm>::try_from(key_bytes.as_slice()).map_err(|_| {
        crate::tr!(
            "初始化 AES-256-GCM 密钥失败",
            "初始化 AES-256-GCM 金鑰失敗",
            "Failed to initialize AES-256-GCM key"
        )
        .to_string()
    })?;
    let cipher = Aes256Gcm::new(&key);
    let nonce_bytes = random_nonce_12();
    let nonce = Nonce::try_from(nonce_bytes.as_slice()).map_err(|_| {
        crate::tr!(
            "初始化 GCM Nonce 失败",
            "初始化 GCM Nonce 失敗",
            "Failed to initialize GCM nonce"
        )
        .to_string()
    })?;
    let ct = cipher
        .encrypt(&nonce, Payload { msg: plaintext, aad })
        .map_err(|_| {
            crate::tr!(
                "AES-256-GCM 加密失败",
                "AES-256-GCM 加密失敗",
                "AES-256-GCM encryption failed"
            )
            .to_string()
        })?;
    let mut out = Vec::with_capacity(12 + ct.len());
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&ct);
    Ok(out)
}

fn aes_gcm_decrypt(
    key_bytes: &[u8; 32],
    aad: &[u8],
    blob: &[u8],
) -> Result<Zeroizing<Vec<u8>>, String> {
    if blob.len() < 12 + 16 {
        return Err(crate::tr!("密文长度不足", "密文長度不足", "Ciphertext is too short").to_string());
    }
    let key = Key::<Aes256Gcm>::try_from(key_bytes.as_slice()).map_err(|_| {
        crate::tr!(
            "初始化 AES-256-GCM 密钥失败",
            "初始化 AES-256-GCM 金鑰失敗",
            "Failed to initialize AES-256-GCM key"
        )
        .to_string()
    })?;
    let cipher = Aes256Gcm::new(&key);
    let nonce = Nonce::try_from(&blob[..12])
        .map_err(|_| crate::tr!("无效 Nonce", "無效的 Nonce", "Invalid nonce").to_string())?;
    let pt = cipher
        .decrypt(&nonce, Payload { msg: &blob[12..], aad })
        .map_err(|_| {
            crate::tr!(
                "解密失败（密钥不匹配或密文被篡改）",
                "解密失敗（金鑰不符或密文遭竄改）",
                "Decryption failed (key mismatch or tampered ciphertext)"
            )
            .to_string()
        })?;
    Ok(Zeroizing::new(pt))
}

pub fn wrap_smk(kek: &[u8; 32], smk: &[u8; 32]) -> Result<String, String> {
    let blob = aes_gcm_encrypt(kek, KEYSLOT_AAD, smk)?;
    Ok(BASE64.encode(blob))
}

pub fn unwrap_smk(kek: &[u8; 32], wrapped_b64: &str) -> Result<Zeroizing<[u8; 32]>, String> {
    let blob = BASE64.decode(wrapped_b64.trim()).map_err(|_| {
        crate::tr!(
            "云端密钥槽格式无效",
            "雲端金鑰槽格式無效",
            "Invalid cloud keyslot format"
        )
        .to_string()
    })?;
    let pt = aes_gcm_decrypt(kek, KEYSLOT_AAD, &blob).map_err(|_| {
        crate::tr!(
            "云同步主密码不正确，无法解开云端密钥槽",
            "雲端同步主密碼不正確，無法解開雲端金鑰槽",
            "Incorrect cloud sync master password; unable to unlock cloud keyslot"
        )
        .to_string()
    })?;
    if pt.len() != 32 {
        return Err(crate::tr!(
            "云端密钥长度异常",
            "雲端金鑰長度異常",
            "Unexpected cloud key length"
        )
        .to_string());
    }
    let mut out = Zeroizing::new([0u8; 32]);
    out.copy_from_slice(&pt);
    Ok(out)
}

pub fn encrypt_record(
    record_key: &[u8; 32],
    entity_type: &str,
    entity_id: &str,
    plaintext: &[u8],
) -> Result<String, String> {
    let aad = format!("racoon-e2ee:v1:{entity_type}:{entity_id}");
    let blob = aes_gcm_encrypt(record_key, aad.as_bytes(), plaintext)?;
    Ok(BASE64.encode(blob))
}

pub fn decrypt_record(
    record_key: &[u8; 32],
    entity_type: &str,
    entity_id: &str,
    ciphertext_b64: &str,
) -> Result<Zeroizing<Vec<u8>>, String> {
    let blob = BASE64.decode(ciphertext_b64.trim()).map_err(|_| {
        crate::tr!(
            "同步记录密文 Base64 无效",
            "同步記錄密文 Base64 無效",
            "Invalid Base64 in sync record ciphertext"
        )
        .to_string()
    })?;
    let aad = format!("racoon-e2ee:v1:{entity_type}:{entity_id}");
    aes_gcm_decrypt(record_key, aad.as_bytes(), &blob)
}

pub fn encrypt_asset(asset_key: &[u8; 32], hash: &str, raw: &[u8]) -> Result<Vec<u8>, String> {
    let aad = format!("racoon-asset:v1:{}", hash.to_ascii_lowercase());
    let body = aes_gcm_encrypt(asset_key, aad.as_bytes(), raw)?;
    let mut out = Vec::with_capacity(4 + body.len());
    out.extend_from_slice(ASSET_MAGIC);
    out.extend_from_slice(&body);
    Ok(out)
}

pub fn decrypt_asset(asset_key: &[u8; 32], hash: &str, blob: &[u8]) -> Result<Vec<u8>, String> {
    if blob.len() < 4 + 12 + 16 || &blob[..4] != ASSET_MAGIC {
        return Err(crate::tr!(
            "加密附件头格式无效",
            "加密附件檔頭格式無效",
            "Invalid encrypted attachment header"
        )
        .to_string());
    }
    let aad = format!("racoon-asset:v1:{}", hash.to_ascii_lowercase());
    let pt = aes_gcm_decrypt(asset_key, aad.as_bytes(), &blob[4..])?;
    Ok(pt.to_vec())
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hex::encode(hasher.finalize())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pbkdf2_matches_rfc_test_vector() {
        // PBKDF2-HMAC-SHA256("password", "salt", 1, 32)
        let dk = pbkdf2_hmac_sha256_32(b"password", b"salt", 1);
        assert_eq!(
            hex::encode(&*dk),
            "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b"
        );
        // PBKDF2-HMAC-SHA256("password", "salt", 2, 32)
        let dk2 = pbkdf2_hmac_sha256_32(b"password", b"salt", 2);
        assert_eq!(
            hex::encode(&*dk2),
            "ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43"
        );
    }

    #[test]
    fn wrap_unwrap_and_record_roundtrip() {
        let salt = random_bytes_32();
        let smk = random_bytes_32();
        let pk = derive_passphrase_keys("my-strong-sync-pass", &*salt, 1000);
        let wrapped = wrap_smk(&pk.kek, &smk).unwrap();
        let unwrapped = unwrap_smk(&pk.kek, &wrapped).unwrap();
        assert_eq!(&*unwrapped, &*smk);

        let wrong_pk = derive_passphrase_keys("wrong-pass", &*salt, 1000);
        assert!(unwrap_smk(&wrong_pk.kek, &wrapped).is_err());

        let dk = derive_data_keys(&smk, &*salt);
        let ct = encrypt_record(&dk.record_key, "note", "abc123", br#"{"title":"hello"}"#).unwrap();
        let pt = decrypt_record(&dk.record_key, "note", "abc123", &ct).unwrap();
        assert_eq!(&*pt, br#"{"title":"hello"}"#);
        // Wrong AAD must fail
        assert!(decrypt_record(&dk.record_key, "note", "other", &ct).is_err());

        let asset_ct = encrypt_asset(&dk.asset_key, "deadbeef", b"png-bytes").unwrap();
        let asset_pt = decrypt_asset(&dk.asset_key, "deadbeef", &asset_ct).unwrap();
        assert_eq!(asset_pt, b"png-bytes");
    }
}
