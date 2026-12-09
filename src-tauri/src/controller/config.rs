use std::collections::HashMap;
use serde_derive::{Deserialize, Serialize};
use serde_json::Value;
use crate::{msg_echo, msg_unpack};
use crate::model;
use crate::config;

/// Explicit allowlist of non-sensitive UI preference keys accessible via the legacy config IPC.
/// Internal security configs (e.g. CLOUD_SYNC_CONFIG, FULL_BACKUP_CONFIG) MUST NEVER be exposed here.
const ALLOWED_PUBLIC_CONFIG_KEYS: &[&str] = &[
    "CONFIG_AMAP_KEY",
    "CONFIG_AMAP_SECURITY_CODE",
];

fn is_allowed_public_config_key(key: &str) -> bool {
    ALLOWED_PUBLIC_CONFIG_KEYS.contains(&key)
}

#[derive(Serialize, Deserialize, Debug)]
struct UpdateConfigReq {
    config: Value,
}

#[tauri::command]
pub fn update_config_ctrl(msg: String) {
    let Ok(payload) = msg_unpack!(&msg, UpdateConfigReq) else {
        return;
    };

    if let Value::Object(map) = payload.config {
        for (key, value) in map {
            if !is_allowed_public_config_key(&key) {
                continue;
            }
            if let Some(value_str) = value.as_str() {
                if model::config::exist_config_item_by_key(&key) {
                    model::config::update_config(&key, value_str);
                } else {
                    model::config::add_config(&key, value_str);
                }
            }
        }
    }

    config::global_variable::init_config();
}

#[tauri::command]
pub fn get_config_ctrl() -> String {
    let mut config_map = HashMap::<String, Value>::new();

    let config_list = model::config::get_config_list();

    for config_item in config_list {
        if !is_allowed_public_config_key(&config_item.key) {
            continue;
        }
        let value = config_item.value.unwrap_or_default();
        config_map.insert(config_item.key, Value::from(value));
    }

    msg_echo!(config_map, 1)
}