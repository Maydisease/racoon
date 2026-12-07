use std::collections::HashMap;
use serde_derive::{Deserialize, Serialize};
use serde_json::Value;
use crate::{msg_echo, msg_unpack};
use crate::model;
use crate::config;


#[derive(Serialize, Deserialize, Debug)]
struct UpdateConfigReqConfig {}

#[derive(Serialize, Deserialize, Debug)]
struct UpdateConfigReq {
    config: Value,
}

#[tauri::command]
pub fn update_config_ctrl(msg: String) {
    let payload = msg_unpack!(&msg, UpdateConfigReq).expect("解析失败");

    let mut config_map: HashMap<String, Value> = HashMap::new();

    if let Value::Object(map) = payload.config {
        config_map = map.into_iter().collect();
    }

    for (key, value) in config_map {
        let value_str = value.as_str().unwrap();
        if model::config::exist_config_item_by_key(&key) {
            model::config::update_config(&key, value_str);
        } else {
            model::config::add_config(&key, value_str);
        }
    }

    config::global_variable::init_config();
}

#[tauri::command]
pub fn get_config_ctrl() -> String {
    let mut config_map = HashMap::<String, Value>::new();

    let config_list = model::config::get_config_list();

    for config_item in config_list {
        let value = config_item.value.unwrap_or("".to_string());
        let insert_value = Value::from(value);
        config_map.insert(config_item.key, insert_value);
    }

    msg_echo!(config_map, 1)
}