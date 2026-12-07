use serde::{Deserialize, Serialize};
use serde_json::{self};

// 将 JSON 字符串转换为结构体，错误时返回 None
pub fn parser<T>(json_str: &str) -> Option<T>
    where
        T: for<'de> Deserialize<'de>,
{
    serde_json::from_str::<T>(json_str).ok()
}

// 将结构体转换为 JSON 字符串，错误时返回 None
pub fn stringify<T>(s: &T) -> Option<String>
    where
        T: Serialize,
{
    serde_json::to_string(s).ok()
}