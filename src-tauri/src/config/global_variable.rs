use std::path::PathBuf;
use std::sync::{Arc, Mutex, mpsc};
use std::fs;
use lazy_static::lazy_static;
use tauri::Config;
use std::thread;
use crate::model;

#[derive(Debug)]
pub struct AppState {
    pub thread_handle: Option<thread::JoinHandle<()>>,
}

lazy_static! {
    pub static ref PATH_APP_DIR: Mutex<String> = Mutex::new(String::new());
    pub static ref PATH_DB_SAVE_PATH: Mutex<String> = Mutex::new(String::new());
    pub static ref PATH_DATA_OUTPUT: Mutex<String> = Mutex::new(String::new());
    pub static ref PATH_EASY_UTILS_ICONS_OUTPUT: Mutex<String> = Mutex::new(String::new());

    pub static ref CONFIG_VECTOR_STORE_TYPE: Mutex<String> = Mutex::new(String::new());
    pub static ref CONFIG_VECTOR_STORE_SERVICE_ADDRESS: Mutex<String> = Mutex::new(String::new());
    pub static ref CONFIG_VECTOR_STORE_COLLECTION_NAME: Mutex<String> = Mutex::new(String::new());
    pub static ref CONFIG_LLM_EMBEDDING_SERVICE_ADDRESS: Mutex<String> = Mutex::new(String::new());
}

pub fn init_config() {
    let map = model::config::get_config_map();
    if let Some(value) = map.get("CONFIG_VECTOR_STORE_TYPE") {
        *CONFIG_VECTOR_STORE_TYPE.lock().unwrap() = value.clone();
    }
    if let Some(value) = map.get("CONFIG_VECTOR_STORE_SERVICE_ADDRESS") {
        *CONFIG_VECTOR_STORE_SERVICE_ADDRESS.lock().unwrap() = value.clone();
    }
    if let Some(value) = map.get("CONFIG_VECTOR_STORE_COLLECTION_NAME") {
        *CONFIG_VECTOR_STORE_COLLECTION_NAME.lock().unwrap() = value.clone();
    }
    if let Some(value) = map.get("CONFIG_LLM_EMBEDDING_SERVICE_ADDRESS") {
        *CONFIG_LLM_EMBEDDING_SERVICE_ADDRESS.lock().unwrap() = value.clone();
    }
}

pub fn init(config: Arc<Config>) {
    let mut path = if let Ok(custom_dir) = std::env::var("RACOON_DATA_DIR") {
        let trimmed = custom_dir.trim();
        if !trimmed.is_empty() {
            PathBuf::from(trimmed)
        } else {
            let org_name = &config.tauri.bundle.identifier;
            let product_name = &config.package.product_name.clone().unwrap();
            let mut p = PathBuf::from(tauri::api::path::data_dir().unwrap());
            p.push(org_name);
            p.push(product_name);
            if cfg!(debug_assertions) {
                p.push("debug");
            }
            if cfg!(not(debug_assertions)) {
                p.push("release");
            }
            p
        }
    } else {
        let org_name = &config.tauri.bundle.identifier;
        let product_name = &config.package.product_name.clone().unwrap();
        let mut p = PathBuf::from(tauri::api::path::data_dir().unwrap());
        p.push(org_name);
        p.push(product_name);
        if cfg!(debug_assertions) {
            p.push("debug");
        }
        if cfg!(not(debug_assertions)) {
            p.push("release");
        }
        p
    };

    let create_path = fs::create_dir_all(&path);

    match create_path {
        Ok(value) => {

            // 初始化全局变量 - 基础路径
            let mut path_app_dir = PATH_APP_DIR.lock().unwrap();
            let app_base_path = path.to_str().expect("").to_string();
            *path_app_dir = app_base_path.clone();

            // 初始化全局变量 - 数据库存储路径
            let mut path_db_save_path = PATH_DB_SAVE_PATH.lock().unwrap();
            let mut path = PathBuf::from(app_base_path.clone());
            path.push("database.sqlite3");
            *path_db_save_path = path.to_str().expect("").to_string();

            // 初始化全局变量 - 文件导出目录
            let mut path_data_output_path = PATH_DATA_OUTPUT.lock().unwrap();
            let mut path = PathBuf::from(app_base_path.clone());
            path.push("output");
            *path_data_output_path = path.to_str().expect("").to_string();

            let mut path_easy_utils_icons_output = PATH_EASY_UTILS_ICONS_OUTPUT.lock().unwrap();
            let mut path = PathBuf::from(app_base_path.clone());
            path.push("easy_utils_icons_output");
            *path_easy_utils_icons_output = path.to_str().expect("").to_string();

            value
        }
        Err(_err) => {
            ()
        }
    }
}

pub fn get(key: &str) -> Option<String> {
    match key {
        "PATH_APP_DIR" => Some(PATH_APP_DIR.lock().unwrap().clone()),
        "PATH_DB_SAVE_PATH" => Some(PATH_DB_SAVE_PATH.lock().unwrap().clone()),
        "PATH_DATA_OUTPUT" => Some(PATH_DATA_OUTPUT.lock().unwrap().clone()),
        "PATH_EASY_UTILS_ICONS_OUTPUT" => Some(PATH_EASY_UTILS_ICONS_OUTPUT.lock().unwrap().clone()),
        "CONFIG_VECTOR_STORE_SERVICE_ADDRESS" => Some(CONFIG_VECTOR_STORE_SERVICE_ADDRESS.lock().unwrap().clone()),
        "CONFIG_VECTOR_STORE_TYPE" => Some(CONFIG_VECTOR_STORE_TYPE.lock().unwrap().clone()),
        "CONFIG_VECTOR_STORE_COLLECTION_NAME" => {
            let mut result = CONFIG_VECTOR_STORE_COLLECTION_NAME.lock().unwrap().clone();

            if cfg!(debug_assertions) {
                result = format!("debug_{}", result);
            }

            if cfg!(not(debug_assertions)) {
                result = format!("release_{}", result);
            }

            Some(result)
        }
        "CONFIG_LLM_EMBEDDING_SERVICE_ADDRESS" => Some(CONFIG_LLM_EMBEDDING_SERVICE_ADDRESS.lock().unwrap().clone()),
        _ => None,
    }
}