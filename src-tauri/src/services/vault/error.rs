use serde::ser::SerializeStruct;
use serde::{Serialize, Serializer};

#[derive(Debug)]
pub enum VaultError {
    NotInitialized,
    AlreadyInitialized,
    Locked,
    WrongPassword,
    WrongRecoveryKey,
    Throttled(u64),
    ImportExpired,
    NotFound,
    Invalid(String),
    Corrupted,
    TouchIdCancelled,
    TouchIdFallback,
    TouchIdUnavailable(String),
    Internal,
}

impl std::fmt::Display for VaultError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::NotInitialized => f.write_str(crate::tr!(
                "密码库尚未创建",
                "密碼庫尚未建立",
                "Vault has not been created yet"
            )),
            Self::AlreadyInitialized => f.write_str(crate::tr!(
                "密码库已存在",
                "密碼庫已存在",
                "Vault already exists"
            )),
            Self::Locked => f.write_str(crate::tr!(
                "密码库已锁定",
                "密碼庫已鎖定",
                "Vault is locked"
            )),
            Self::WrongPassword => f.write_str(crate::tr!(
                "主密码不正确",
                "主密碼不正確",
                "Incorrect master password"
            )),
            Self::WrongRecoveryKey => f.write_str(crate::tr!(
                "恢复密钥不正确",
                "復原金鑰不正確",
                "Incorrect recovery key"
            )),
            Self::Throttled(secs) => f.write_str(&crate::tr_fmt!(
                "尝试次数过多，请在 {} 秒后重试",
                "嘗試次數過多，請在 {} 秒後重試",
                "Too many attempts. Please try again in {} seconds",
                secs
            )),
            Self::ImportExpired => f.write_str(crate::tr!(
                "该整理任务已结束",
                "該整理任務已結束",
                "This import session has ended"
            )),
            Self::NotFound => f.write_str(crate::tr!(
                "条目不存在",
                "項目不存在",
                "Item not found"
            )),
            Self::Invalid(msg) => f.write_str(msg),
            Self::Corrupted => f.write_str(crate::tr!(
                "密码库数据已损坏或被篡改",
                "密碼庫資料已損毀或遭竄改",
                "Vault data is corrupted or tampered with"
            )),
            Self::TouchIdCancelled => f.write_str(crate::tr!(
                "已取消",
                "已取消",
                "Cancelled"
            )),
            Self::TouchIdFallback => f.write_str(crate::tr!(
                "请输入主密码",
                "請輸入主密碼",
                "Please enter your master password"
            )),
            Self::TouchIdUnavailable(msg) => f.write_str(msg),
            Self::Internal => f.write_str(crate::tr!(
                "内部错误",
                "內部錯誤",
                "Internal error"
            )),
        }
    }
}

impl std::error::Error for VaultError {}

pub type VaultResult<T> = Result<T, VaultError>;

impl VaultError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::NotInitialized => "not_initialized",
            Self::AlreadyInitialized => "already_initialized",
            Self::Locked => "locked",
            Self::WrongPassword => "wrong_password",
            Self::WrongRecoveryKey => "wrong_recovery_key",
            Self::Throttled(_) => "throttled",
            Self::ImportExpired => "import_expired",
            Self::NotFound => "not_found",
            Self::Invalid(_) => "invalid",
            Self::Corrupted => "corrupted",
            Self::TouchIdCancelled => "touch_id_cancelled",
            Self::TouchIdFallback => "touch_id_fallback",
            Self::TouchIdUnavailable(_) => "touch_id_unavailable",
            Self::Internal => "internal",
        }
    }

    pub fn invalid(message: impl Into<String>) -> Self {
        Self::Invalid(message.into())
    }

    pub fn internal(detail: impl std::fmt::Display) -> Self {
        eprintln!("[vault] internal error: {detail}");
        Self::Internal
    }
}

impl Serialize for VaultError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let retry_after_secs = match self {
            Self::Throttled(secs) => Some(*secs),
            _ => None,
        };
        let mut state = serializer.serialize_struct("VaultError", 3)?;
        state.serialize_field("code", self.code())?;
        state.serialize_field("message", &self.to_string())?;
        state.serialize_field("retry_after_secs", &retry_after_secs)?;
        state.end()
    }
}

impl From<rusqlite::Error> for VaultError {
    fn from(err: rusqlite::Error) -> Self {
        Self::internal(err)
    }
}

impl From<std::io::Error> for VaultError {
    fn from(err: std::io::Error) -> Self {
        Self::internal(err)
    }
}
