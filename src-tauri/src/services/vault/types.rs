use serde::{Deserialize, Serialize};
use zeroize::{Zeroize, ZeroizeOnDrop};

pub const PAYLOAD_VERSION: u32 = 1;
pub const MAX_HISTORY: usize = 20;

#[derive(Clone, Default, Serialize, Deserialize, Zeroize, ZeroizeOnDrop)]
pub struct CustomField {
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub value: String,
    #[serde(default)]
    pub hidden: bool,
}

#[derive(Clone, Serialize, Deserialize, Zeroize, ZeroizeOnDrop)]
pub struct PasswordHistoryEntry {
    pub password: String,
    pub replaced_at: u64,
}

#[derive(Clone, Default, Serialize, Deserialize, Zeroize, ZeroizeOnDrop)]
pub struct ItemPayload {
    #[serde(default)]
    pub v: u32,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub password: String,
    #[serde(default)]
    pub urls: Vec<String>,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub totp: String,
    #[serde(default)]
    pub fields: Vec<CustomField>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub favorite: bool,
    #[serde(default)]
    pub password_changed_at: u64,
    #[serde(default)]
    pub password_history: Vec<PasswordHistoryEntry>,
}

#[derive(Clone, Default, Serialize, Deserialize, Zeroize, ZeroizeOnDrop)]
pub struct ItemInput {
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub password: String,
    #[serde(default)]
    pub urls: Vec<String>,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub totp: String,
    #[serde(default)]
    pub fields: Vec<CustomField>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub favorite: bool,
}

#[derive(Clone, Serialize)]
pub struct ItemSummary {
    pub id: String,
    pub title: String,
    pub username: String,
    pub host: String,
    pub urls: Vec<String>,
    pub fields: Vec<FieldView>,
    pub tags: Vec<String>,
    pub favorite: bool,
    pub has_password: bool,
    pub has_totp: bool,
    pub created_at: u64,
    pub updated_at: u64,
    pub deleted_at: Option<u64>,
}

#[derive(Clone, Serialize)]
pub struct FieldView {
    pub label: String,
    pub value: Option<String>,
    pub hidden: bool,
}

#[derive(Clone, Serialize)]
pub struct Strength {
    pub score: u8,
    pub crack_time: String,
}

#[derive(Serialize)]
pub struct ItemDetail {
    #[serde(flatten)]
    pub summary: ItemSummary,
    pub notes: String,
    pub password_strength: Option<Strength>,
    pub password_changed_at: u64,
    pub history: Vec<u64>,
}

#[derive(Serialize)]
pub struct TotpCode {
    pub code: String,
    pub period: u64,
    pub remaining: u64,
}

#[derive(Serialize)]
pub struct AuditEntry {
    pub id: String,
    pub title: String,
    pub username: String,
    pub score: u8,
    pub password_changed_at: u64,
}

#[derive(Serialize)]
pub struct AuditReport {
    pub total: usize,
    pub weak: Vec<AuditEntry>,
    pub reused: Vec<Vec<AuditEntry>>,
    pub old: Vec<AuditEntry>,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct CanvasPosition {
    pub x: f64,
    pub y: f64,
    pub z: i64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct LayoutEntry {
    pub id: String,
    #[serde(default)]
    pub col: i64,
    #[serde(default)]
    pub row: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub position: Option<CanvasPosition>,
}

#[derive(Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Settings {
    pub auto_lock_secs: u64,
    pub clipboard_clear_secs: u64,
}

impl Default for Settings {
    fn default() -> Self {
        Self { auto_lock_secs: 300, clipboard_clear_secs: 30 }
    }
}

impl Settings {
    pub fn is_valid(&self) -> bool {
        (60..=3600).contains(&self.auto_lock_secs) && (10..=300).contains(&self.clipboard_clear_secs)
    }
}

#[derive(Serialize)]
pub struct VaultStatus {
    pub initialized: bool,
    pub unlocked: bool,
    pub session_id: Option<String>,
    pub has_recovery: bool,
    pub touch_id_available: bool,
    pub touch_id_enabled: bool,
    pub auto_lock_secs: u64,
    pub clipboard_clear_secs: u64,
    pub retry_after_secs: u64,
}
