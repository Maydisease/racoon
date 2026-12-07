use serde::ser::SerializeStruct;
use serde::{Serialize, Serializer};

#[derive(Debug, thiserror::Error)]
pub enum VaultError {
    #[error("密码库尚未创建")]
    NotInitialized,
    #[error("密码库已存在")]
    AlreadyInitialized,
    #[error("密码库已锁定")]
    Locked,
    #[error("主密码不正确")]
    WrongPassword,
    #[error("恢复密钥不正确")]
    WrongRecoveryKey,
    #[error("尝试次数过多，请在 {0} 秒后重试")]
    Throttled(u64),
    #[error("该整理任务已结束")]
    ImportExpired,
    #[error("条目不存在")]
    NotFound,
    #[error("{0}")]
    Invalid(String),
    #[error("密码库数据已损坏或被篡改")]
    Corrupted,
    #[error("已取消")]
    TouchIdCancelled,
    #[error("请输入主密码")]
    TouchIdFallback,
    #[error("{0}")]
    TouchIdUnavailable(String),
    #[error("内部错误")]
    Internal,
}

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
