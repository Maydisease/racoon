use std::sync::OnceLock;

use data_encoding::{Encoding, Specification};
use hmac::{Hmac, Mac};
use sha1::Sha1;
use sha2::{Sha256, Sha512};
use url::Url;
use zeroize::Zeroizing;

use super::error::{VaultError, VaultResult};
use super::types::TotpCode;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TotpAlgorithm {
    Sha1,
    Sha256,
    Sha512,
}

pub struct TotpConfig {
    secret: Zeroizing<Vec<u8>>,
    pub algorithm: TotpAlgorithm,
    pub digits: u32,
    pub period: u64,
}

fn base32() -> &'static Encoding {
    static ENCODING: OnceLock<Encoding> = OnceLock::new();
    ENCODING.get_or_init(|| {
        let mut spec = Specification::new();
        spec.symbols.push_str("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567");
        spec.check_trailing_bits = false;
        spec.encoding().expect("static base32 specification is valid")
    })
}

fn decode_secret(input: &str) -> VaultResult<Zeroizing<Vec<u8>>> {
    let cleaned = Zeroizing::new(
        input
            .chars()
            .filter(|c| !c.is_whitespace() && *c != '-' && *c != '=')
            .map(|c| c.to_ascii_uppercase())
            .collect::<String>(),
    );
    let secret = base32()
        .decode(cleaned.as_bytes())
        .map(Zeroizing::new)
        .map_err(|_| {
            VaultError::invalid(crate::tr!(
                "两步验证密钥不是有效的 Base32 字符串",
                "兩步驗證金鑰不是有效的 Base32 字串",
                "2FA secret is not a valid Base32 string"
            ))
        })?;
    if secret.is_empty() {
        return Err(VaultError::invalid(crate::tr!(
            "两步验证密钥不能为空",
            "兩步驗證金鑰不能為空",
            "2FA secret cannot be empty"
        )));
    }
    Ok(secret)
}

pub fn parse(input: &str) -> VaultResult<TotpConfig> {
    let input = input.trim();
    let mut config = TotpConfig { secret: Zeroizing::new(Vec::new()), algorithm: TotpAlgorithm::Sha1, digits: 6, period: 30 };
    if !input.to_ascii_lowercase().starts_with("otpauth://") {
        config.secret = decode_secret(input)?;
        return Ok(config);
    }

    let url = Url::parse(input).map_err(|_| {
        VaultError::invalid(crate::tr!(
            "两步验证链接格式不正确",
            "兩步驗證連結格式不正確",
            "Invalid 2FA URI format"
        ))
    })?;
    if !url.host_str().is_some_and(|host| host.eq_ignore_ascii_case("totp")) {
        return Err(VaultError::invalid(crate::tr!(
            "仅支持基于时间的两步验证（TOTP）",
            "僅支援基於時間的兩步驗證（TOTP）",
            "Only time-based 2FA (TOTP) is supported"
        )));
    }
    for (key, value) in url.query_pairs() {
        match key.to_ascii_lowercase().as_str() {
            "secret" => config.secret = decode_secret(&value)?,
            "algorithm" => {
                config.algorithm = match value.to_ascii_uppercase().as_str() {
                    "SHA1" => TotpAlgorithm::Sha1,
                    "SHA256" => TotpAlgorithm::Sha256,
                    "SHA512" => TotpAlgorithm::Sha512,
                    _ => {
                        return Err(VaultError::invalid(crate::tr!(
                            "不支持的两步验证算法",
                            "不支援的兩步驗證演算法",
                            "Unsupported 2FA algorithm"
                        )))
                    }
                }
            }
            "digits" => {
                config.digits = value.parse().ok().filter(|d| (6..=8).contains(d)).ok_or_else(|| {
                    VaultError::invalid(crate::tr!(
                        "两步验证码位数需为 6 到 8",
                        "兩步驗證碼位數須為 6 到 8",
                        "2FA code digits must be between 6 and 8"
                    ))
                })?
            }
            "period" => {
                config.period = value.parse().ok().filter(|p| (5..=300).contains(p)).ok_or_else(|| {
                    VaultError::invalid(crate::tr!(
                        "两步验证周期需为 5 到 300 秒",
                        "兩步驗證週期須為 5 到 300 秒",
                        "2FA period must be between 5 and 300 seconds"
                    ))
                })?
            }
            _ => {}
        }
    }
    if config.secret.is_empty() {
        return Err(VaultError::invalid(crate::tr!(
            "两步验证链接缺少 secret 参数",
            "兩步驗證連結缺少 secret 參數",
            "2FA URI is missing the secret parameter"
        )));
    }
    Ok(config)
}

fn hmac_digest<M: Mac + hmac::digest::KeyInit>(secret: &[u8], counter: u64) -> Vec<u8> {
    let mut mac = <M as Mac>::new_from_slice(secret).expect("HMAC accepts keys of any length");
    mac.update(&counter.to_be_bytes());
    mac.finalize().into_bytes().to_vec()
}

pub fn code_at(config: &TotpConfig, unix_secs: u64) -> String {
    let counter = unix_secs / config.period;
    let digest = match config.algorithm {
        TotpAlgorithm::Sha1 => hmac_digest::<Hmac<Sha1>>(&config.secret, counter),
        TotpAlgorithm::Sha256 => hmac_digest::<Hmac<Sha256>>(&config.secret, counter),
        TotpAlgorithm::Sha512 => hmac_digest::<Hmac<Sha512>>(&config.secret, counter),
    };
    let offset = (digest[digest.len() - 1] & 0x0f) as usize;
    let binary = u32::from_be_bytes([digest[offset] & 0x7f, digest[offset + 1], digest[offset + 2], digest[offset + 3]]);
    format!("{:0width$}", binary % 10u32.pow(config.digits), width = config.digits as usize)
}

pub fn current(input: &str, unix_secs: u64) -> VaultResult<TotpCode> {
    let config = parse(input)?;
    Ok(TotpCode { code: code_at(&config, unix_secs), period: config.period, remaining: config.period - unix_secs % config.period })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rfc_config(secret: &[u8], algorithm: TotpAlgorithm) -> TotpConfig {
        TotpConfig { secret: Zeroizing::new(secret.to_vec()), algorithm, digits: 8, period: 30 }
    }

    #[test]
    fn matches_rfc6238_test_vectors() {
        let sha1 = rfc_config(b"12345678901234567890", TotpAlgorithm::Sha1);
        let sha256 = rfc_config(b"12345678901234567890123456789012", TotpAlgorithm::Sha256);
        let sha512 = rfc_config(b"1234567890123456789012345678901234567890123456789012345678901234", TotpAlgorithm::Sha512);
        let vectors: [(u64, &str, &str, &str); 6] = [
            (59, "94287082", "46119246", "90693936"),
            (1111111109, "07081804", "68084774", "25091201"),
            (1111111111, "14050471", "67062674", "99943326"),
            (1234567890, "89005924", "91819424", "93441116"),
            (2000000000, "69279037", "90698825", "38618901"),
            (20000000000, "65353130", "77737706", "47863826"),
        ];
        for (time, expect_sha1, expect_sha256, expect_sha512) in vectors {
            assert_eq!(code_at(&sha1, time), expect_sha1, "sha1 at {time}");
            assert_eq!(code_at(&sha256, time), expect_sha256, "sha256 at {time}");
            assert_eq!(code_at(&sha512, time), expect_sha512, "sha512 at {time}");
        }
    }

    #[test]
    fn parses_bare_secret_leniently() {
        let config = parse(" gezd gnbv-gy3t qojq GEZD GNBV GY3T QOJQ ").unwrap();
        assert_eq!(config.secret.as_slice(), b"12345678901234567890");
        assert_eq!((config.algorithm, config.digits, config.period), (TotpAlgorithm::Sha1, 6, 30));
        assert_eq!(code_at(&config, 59), "287082");
    }

    #[test]
    fn parses_otpauth_uri() {
        let config = parse("otpauth://totp/Example:alice@example.com?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Example&algorithm=SHA256&digits=8&period=60").unwrap();
        assert_eq!(config.secret.as_slice(), b"12345678901234567890");
        assert_eq!((config.algorithm, config.digits, config.period), (TotpAlgorithm::Sha256, 8, 60));
    }

    #[test]
    fn rejects_invalid_input() {
        for input in ["", "not base32 !!!", "otpauth://hotp/x?secret=GEZDGNBV", "otpauth://totp/x?issuer=only", "otpauth://totp/x?secret=GEZDGNBV&digits=12", "otpauth://totp/x?secret=GEZDGNBV&period=0"] {
            assert!(parse(input).is_err(), "should reject {input:?}");
        }
    }

    #[test]
    fn reports_remaining_seconds() {
        let code = current("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 59).unwrap();
        assert_eq!((code.code.as_str(), code.period, code.remaining), ("287082", 30, 1));
        assert_eq!(current("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 60).unwrap().remaining, 30);
    }
}
