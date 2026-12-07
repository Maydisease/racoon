use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use bincode;
use super::super::config;
use super::super::msg_unpack;
use serde::{Deserialize, Serialize};
use crate::msg_echo;
use super::super::utils;
use chrono::{Local};

#[derive(Serialize, Deserialize, Debug)]
pub struct OutputDateNoteItem {
    id: u64,
    title: String,
    content: String,
    desc: Option<String>,
    hash: String,
    isDelete: Option<bool>,
    thumbHash: Option<String>,
    createDate: u64,
    updateDate: u64,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct OutputDateImageConfigItem {}

#[derive(Serialize, Deserialize, Debug)]
pub struct FileData {
    base64: String,
    #[serde(rename = "type")]
    file_type: String,
    name: String,
    size: u64,
    lastModified: u64,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct OutputDateFileItem {
    id: u64,
    name: String,
    fileData: FileData,
    hash: String,
    createDate: u64,
    updateDate: u64,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct OutputData {
    note: Vec<OutputDateNoteItem>,
    image_config: Vec<OutputDateImageConfigItem>,
    file: Vec<OutputDateFileItem>,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct OutputDataRequest {
    create_time: u64,
    data: OutputData,
}


#[derive(Serialize, Deserialize, Debug)]
pub struct BackupDataFileListItem {
    filename: String,
    size: u64,
    time: u64,
}

pub type BackupDataFileListResponse = Vec<BackupDataFileListItem>;


#[derive(Serialize, Deserialize, Debug)]
pub struct ImportDataReq {
    filename: String,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct BackupDeleteReq {
    filename: String,
}

#[tauri::command]
pub fn backup_delete_ctrl(msg: String) -> String {
    let payload = msg_unpack!(&msg, BackupDeleteReq).expect("解析失败") as BackupDeleteReq;
    let data_output_path = config::global_variable::get("PATH_DATA_OUTPUT").expect("文件导出路径不存在");
    let mut path = PathBuf::from(data_output_path);
    path.push(payload.filename);

    return if path.clone().exists() {
        match fs::remove_file(path) {
            Ok(_) => {
                msg_echo!((), 1)
            }
            Err(_) => {
                msg_echo!((), 0)
            }
        }
    } else {
        msg_echo!((), 0)
    };
}

#[tauri::command]
pub fn output_dir_list_ctrl() -> String {
    let data_output_path = config::global_variable::get("PATH_DATA_OUTPUT").expect("文件导出路径不存在");
    let path = PathBuf::from(data_output_path);

    let mut file_list: BackupDataFileListResponse = Vec::new();

    if path.clone().exists() {
        let data_dir_list = fs::read_dir(path).expect("");

        for entry in data_dir_list {
            match entry {
                Ok(entry) => {
                    let filename = entry.file_name().to_str().unwrap().to_string();
                    if filename.ends_with("bin") {
                        let meta = entry.metadata().unwrap();

                        let modified_time = meta.modified().unwrap();
                        let timestamp = utils::date::format_system_time_to_timestamp(&modified_time);

                        file_list.push(BackupDataFileListItem {
                            filename,
                            size: meta.size(),
                            time: timestamp,
                        })
                    }
                }
                Err(_) => {}
            }
        }
    }

    msg_echo!(file_list, 1)
}

#[tauri::command]
pub fn output_data_ctrl(msg: String) -> String {
    let payload = msg_unpack!(&msg, OutputDataRequest).expect("解析失败");

    match bincode::serialize(&payload) {
        Ok(content) => {
            let data_output_path = config::global_variable::get("PATH_DATA_OUTPUT").expect("文件导出路径不存在");
            let mut path = PathBuf::from(data_output_path);

            let dir_path = Path::new(&path);
            if !dir_path.exists() {
                // 创建路径及其所有父目录
                fs::create_dir_all(dir_path).expect("文件夹循环创建失败");
            }

            // 获取当前时间
            let now = Local::now();

            // 格式化日期字符串
            let formatted_date = now.format("%Y%m%d%H%M").to_string();
            path.push(format!("{formatted_date}.bin"));
            let file_data_bin_path = path.to_str().unwrap();
            // 创建一个Path对象
            let path = Path::new(file_data_bin_path);

            // 如果文件已存在，则删除它
            if path.exists() {
                fs::remove_file(path).expect("删除文件失败");
            }

            // 创建并写入新文件
            let mut file = File::create(path).expect("文件创建失败");
            file.write_all(&content).expect("文件写入失败");
            println!("导出成功 {}", content.len());
            return msg_echo!((), 1);
        }
        Err(e) => {
            eprintln!("序列化失败: {}", e);
            return msg_echo!((), 0);
        }
    }
}

#[tauri::command]
pub fn import_data_ctrl(msg: String) -> String {
    let payload: ImportDataReq = msg_unpack!(&msg, ImportDataReq).expect("解析失败");
    let data_output_path = config::global_variable::get("PATH_DATA_OUTPUT").expect("文件导出路径不存在");
    let mut output_dir_path = PathBuf::from(data_output_path);
    output_dir_path.push(payload.filename);
    if output_dir_path.clone().exists() {
        let mut file = File::open(output_dir_path).unwrap();
        let mut buffer = Vec::new();
        file.read_to_end(&mut buffer).unwrap();
        let response: OutputDataRequest = bincode::deserialize(&buffer).map_err(|e| {
            io::Error::new(io::ErrorKind::InvalidData, e)
        }).unwrap();
        msg_echo!(response, 1)
    } else {
        msg_echo!((), 1)
    }
}

