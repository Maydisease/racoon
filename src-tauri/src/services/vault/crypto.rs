use argon2::{Algorithm, Argon2, Params, Version};
use chacha20poly1305::aead::{Aead, KeyInit, Payload};
use chacha20poly1305::{XChaCha20Poly1305, XNonce};
use data_encoding::BASE32_NOPAD;
use rand::rngs::OsRng;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use zeroize::Zeroizing;

use super::error::{VaultError, VaultResult};

pub const KEY_LEN: usize = 32;
pub const NONCE_LEN: usize = 24;
pub const SALT_LEN: usize = 16;
const RECOVERY_KEY_BYTES: usize = 20;

pub type Key = Zeroizing<[u8; KEY_LEN]>;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct KdfParams {
    pub m_kib: u32,
    pub t: u32,
    pub p: u32,
}

impl KdfParams {
    pub const DEFAULT: Self = Self { m_kib: 64 * 1024, t: 3, p: 4 };

    fn checked(self) -> VaultResult<Self> {
        let sane = (8..=1024 * 1024).contains(&self.m_kib) && (1..=16).contains(&self.t) && (1..=16).contains(&self.p);
        if sane { Ok(self) } else { Err(VaultError::Corrupted) }
    }
}

pub fn random_bytes<const N: usize>() -> [u8; N] {
    let mut bytes = [0u8; N];
    OsRng.fill_bytes(&mut bytes);
    bytes
}

pub fn generate_key() -> Key {
    Zeroizing::new(random_bytes())
}

pub fn derive_key(secret: &[u8], salt: &[u8], params: KdfParams) -> VaultResult<Key> {
    let params = params.checked()?;
    let argon_params = Params::new(params.m_kib, params.t, params.p, Some(KEY_LEN)).map_err(|_| VaultError::Corrupted)?;
    let mut key = Zeroizing::new([0u8; KEY_LEN]);
    Argon2::new(Algorithm::Argon2id, Version::V0x13, argon_params)
        .hash_password_into(secret, salt, key.as_mut())
        .map_err(VaultError::internal)?;
    Ok(key)
}

fn cipher(key: &Key) -> XChaCha20Poly1305 {
    XChaCha20Poly1305::new(key.as_slice().into())
}

pub fn seal(key: &Key, aad: &[u8], plaintext: &[u8]) -> VaultResult<(Vec<u8>, Vec<u8>)> {
    let nonce: [u8; NONCE_LEN] = random_bytes();
    let ciphertext = cipher(key)
        .encrypt(XNonce::from_slice(&nonce), Payload { msg: plaintext, aad })
        .map_err(|_| VaultError::internal("encrypt failed"))?;
    Ok((nonce.to_vec(), ciphertext))
}

pub fn open(key: &Key, aad: &[u8], nonce: &[u8], ciphertext: &[u8]) -> Option<Zeroizing<Vec<u8>>> {
    if nonce.len() != NONCE_LEN {
        return None;
    }
    cipher(key)
        .decrypt(XNonce::from_slice(nonce), Payload { msg: ciphertext, aad })
        .ok()
        .map(Zeroizing::new)
}

pub fn slot_aad(vault_id: &str, kind: &str) -> Vec<u8> {
    format!("racoon-vault:v1:keyslot:{vault_id}:{kind}").into_bytes()
}

pub fn item_aad(vault_id: &str, item_id: &str) -> Vec<u8> {
    format!("racoon-vault:v1:item:{vault_id}:{item_id}").into_bytes()
}

pub fn meta_aad(vault_id: &str, name: &str) -> Vec<u8> {
    format!("racoon-vault:v1:meta:{vault_id}:{name}").into_bytes()
}

pub fn generate_recovery_key() -> Zeroizing<String> {
    let bytes = Zeroizing::new(random_bytes::<RECOVERY_KEY_BYTES>());
    let encoded = Zeroizing::new(BASE32_NOPAD.encode(bytes.as_slice()));
    let mut grouped = Zeroizing::new(String::with_capacity(encoded.len() + encoded.len() / 4));
    for (index, ch) in encoded.chars().enumerate() {
        if index > 0 && index % 4 == 0 {
            grouped.push('-');
        }
        grouped.push(ch);
    }
    grouped
}

pub fn normalize_recovery_key(input: &str) -> Zeroizing<String> {
    Zeroizing::new(input.chars().filter(|c| c.is_ascii_alphanumeric()).map(|c| c.to_ascii_uppercase()).collect())
}
