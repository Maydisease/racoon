//! Touch ID unlock. A random 256-bit secret lives in the login keychain and wraps the vault key in the
//! `touch_id` key slot, so neither the keychain item nor the vault file alone can open the vault.
//! The fingerprint check itself is enforced by this app through LocalAuthentication, not by the keychain:
//! hardware-bound keychain items need a provisioning profile, which the ad-hoc signed app does not have.

use zeroize::Zeroizing;

use super::error::{VaultError, VaultResult};

const KEYCHAIN_SERVICE: &str = "com.medivh-racoon.vault.touch-id";

const LA_AUTHENTICATION_FAILED: i64 = -1;
const LA_USER_CANCEL: i64 = -2;
const LA_USER_FALLBACK: i64 = -3;
const LA_SYSTEM_CANCEL: i64 = -4;
const LA_PASSCODE_NOT_SET: i64 = -5;
const LA_NOT_AVAILABLE: i64 = -6;
const LA_NOT_ENROLLED: i64 = -7;
const LA_LOCKOUT: i64 = -8;
const LA_APP_CANCEL: i64 = -9;

fn error_for(code: i64) -> VaultError {
    match code {
        LA_USER_CANCEL | LA_SYSTEM_CANCEL | LA_APP_CANCEL => VaultError::TouchIdCancelled,
        LA_USER_FALLBACK => VaultError::TouchIdFallback,
        LA_AUTHENTICATION_FAILED => VaultError::TouchIdUnavailable(
            crate::tr!(
                "未能识别指纹，请重试或使用主密码",
                "無法辨識指紋，請重試或使用主密碼",
                "Fingerprint not recognized. Please try again or use your master password."
            )
            .into(),
        ),
        LA_LOCKOUT => VaultError::TouchIdUnavailable(
            crate::tr!(
                "Touch ID 已被系统暂时锁定，请使用主密码解锁",
                "Touch ID 已被系統暫時鎖定，請使用主密碼解鎖",
                "Touch ID is temporarily locked by the system. Please unlock with your master password."
            )
            .into(),
        ),
        LA_NOT_ENROLLED | LA_PASSCODE_NOT_SET => VaultError::TouchIdUnavailable(
            crate::tr!(
                "这台 Mac 尚未录入指纹",
                "這台 Mac 尚未登錄指紋",
                "No fingerprints are enrolled on this Mac."
            )
            .into(),
        ),
        LA_NOT_AVAILABLE => VaultError::TouchIdUnavailable(
            crate::tr!(
                "Touch ID 当前不可用",
                "Touch ID 目前無法使用",
                "Touch ID is currently unavailable."
            )
            .into(),
        ),
        other => VaultError::internal(format!("LocalAuthentication error {other}")),
    }
}

#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
mod imp {
    use std::sync::mpsc;

    use block::ConcreteBlock;
    use cocoa::base::{id, nil};
    use cocoa::foundation::{NSAutoreleasePool, NSString};
    use objc::runtime::{BOOL, YES};
    use objc::{class, msg_send, sel, sel_impl};

    #[link(name = "LocalAuthentication", kind = "framework")]
    extern "C" {}

    // LAPolicyDeviceOwnerAuthenticationWithBiometrics
    const POLICY_BIOMETRICS: i64 = 1;

    pub(super) fn available() -> bool {
        unsafe {
            let context: id = msg_send![class!(LAContext), new];
            let mut error: id = nil;
            let ok: BOOL = msg_send![context, canEvaluatePolicy: POLICY_BIOMETRICS error: &mut error as *mut id];
            let _: () = msg_send![context, release];
            ok == YES
        }
    }

    /// Blocks until the user answers the system prompt. Returns the enrolled-fingerprint fingerprint
    /// (`evaluatedPolicyDomainState`) so callers can notice when fingers were added or removed.
    pub(super) fn authenticate(reason: &str, fallback: &str) -> Result<Vec<u8>, i64> {
        unsafe {
            let pool = NSAutoreleasePool::new(nil);
            let context: id = msg_send![class!(LAContext), new];
            let _: () = msg_send![context, setLocalizedFallbackTitle: NSString::alloc(nil).init_str(fallback).autorelease()];
            let (sender, receiver) = mpsc::channel::<i64>();
            let reply = ConcreteBlock::new(move |success: BOOL, error: id| {
                let code = if success == YES {
                    0
                } else if error == nil {
                    -1000
                } else {
                    msg_send![error, code]
                };
                let _ = sender.send(code);
            })
            .copy();
            let _: () = msg_send![context, evaluatePolicy: POLICY_BIOMETRICS
                localizedReason: NSString::alloc(nil).init_str(reason).autorelease()
                reply: &*reply];
            let code = receiver.recv().unwrap_or(-1000);
            let result = if code == 0 {
                let data: id = msg_send![context, evaluatedPolicyDomainState];
                Ok(if data == nil {
                    Vec::new()
                } else {
                    let length: usize = msg_send![data, length];
                    let bytes: *const u8 = msg_send![data, bytes];
                    std::slice::from_raw_parts(bytes, length).to_vec()
                })
            } else {
                Err(code)
            };
            let _: () = msg_send![context, release];
            pool.drain();
            result
        }
    }

    pub(super) fn store(account: &str, secret: &[u8]) -> Result<(), String> {
        security_framework::passwords::set_generic_password(super::KEYCHAIN_SERVICE, account, secret).map_err(|err| err.to_string())
    }

    pub(super) fn load(account: &str) -> Option<Vec<u8>> {
        security_framework::passwords::get_generic_password(super::KEYCHAIN_SERVICE, account).ok()
    }

    pub(super) fn delete(account: &str) {
        let _ = security_framework::passwords::delete_generic_password(super::KEYCHAIN_SERVICE, account);
    }
}

#[cfg(not(target_os = "macos"))]
mod imp {
    pub(super) fn available() -> bool {
        false
    }

    pub(super) fn authenticate(_reason: &str, _fallback: &str) -> Result<Vec<u8>, i64> {
        Err(super::LA_NOT_AVAILABLE)
    }

    pub(super) fn store(_account: &str, _secret: &[u8]) -> Result<(), String> {
        Err("unsupported".into())
    }

    pub(super) fn load(_account: &str) -> Option<Vec<u8>> {
        None
    }

    pub(super) fn delete(_account: &str) {}
}

pub fn available() -> bool {
    imp::available()
}

pub fn authenticate(reason: &str) -> VaultResult<Vec<u8>> {
    imp::authenticate(
        reason,
        crate::tr!("使用主密码", "使用主密碼", "Use Master Password"),
    )
    .map_err(error_for)
}

/// Prompts macOS LocalAuthentication (Touch ID) to confirm a sensitive action (no password fallback button).
pub fn verify_owner(reason: &str) -> Result<(), String> {
    imp::authenticate(reason, "").map(|_| ()).map_err(|code| match code {
        LA_USER_CANCEL | LA_SYSTEM_CANCEL | LA_APP_CANCEL => crate::tr!(
            "已取消 Touch ID 验证",
            "已取消 Touch ID 驗證",
            "Touch ID verification cancelled"
        )
        .to_string(),
        LA_AUTHENTICATION_FAILED => crate::tr!(
            "Touch ID 指纹验证未通过，已中止操作",
            "Touch ID 指紋驗證未通過，已中止操作",
            "Touch ID verification failed. Action aborted."
        )
        .to_string(),
        LA_LOCKOUT => crate::tr!(
            "Touch ID 已被系统暂时锁定，请先在系统解锁后再试",
            "Touch ID 已被系統暫時鎖定，請先在系統解鎖後再試",
            "Touch ID is temporarily locked. Unlock your Mac in system settings and try again."
        )
        .to_string(),
        LA_NOT_ENROLLED | LA_PASSCODE_NOT_SET => crate::tr!(
            "当前 Mac 尚未录入指纹",
            "目前 Mac 尚未登錄指紋",
            "No fingerprints are enrolled on this Mac"
        )
        .to_string(),
        LA_NOT_AVAILABLE => crate::tr!(
            "Touch ID 当前不可用",
            "Touch ID 目前無法使用",
            "Touch ID is currently unavailable"
        )
        .to_string(),
        other => crate::tr_fmt!(
            "Touch ID 验证失败（错误码 {}）",
            "Touch ID 驗證失敗（錯誤碼 {}）",
            "Touch ID verification failed (code {})",
            other
        ),
    })
}

pub fn store_secret(vault_id: &str, secret: &[u8]) -> VaultResult<()> {
    imp::store(vault_id, secret).map_err(VaultError::internal)
}

pub fn load_secret(vault_id: &str) -> Option<Zeroizing<Vec<u8>>> {
    imp::load(vault_id).map(Zeroizing::new)
}

pub fn delete_secret(vault_id: &str) {
    imp::delete(vault_id)
}
