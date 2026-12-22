use std::fs::{self, File};
use std::io::Read;
use std::os::unix::fs::MetadataExt;
use std::path::PathBuf;
use bincode;
use super::super::config;
use super::super::msg_unpack;
use serde::{Deserialize, Serialize};
use crate::msg_echo;
use super::super::utils;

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

const MAX_LEGACY_IMPORT_BYTES: u64 = 64 * 1024 * 1024;

fn resolve_safe_output_bin(filename: &str) -> Result<PathBuf, String> {
    let name = filename.trim();
    if name.is_empty()
        || name == "."
        || name == ".."
        || name.contains('/')
        || name.contains('\\')
        || name.contains('\0')
        || !name.ends_with(".bin")
    {
        return Err(crate::tr!("非法备份文件名", "無效的備份檔案名稱", "Invalid backup filename").to_string());
    }
    let data_output_path = config::global_variable::get("PATH_DATA_OUTPUT")
        .ok_or_else(|| crate::tr!("文件导出路径不存在", "檔案匯出路徑不存在", "Export path does not exist").to_string())?;
    let base_dir = PathBuf::from(&data_output_path);
    let canonical_base = base_dir
        .canonicalize()
        .map_err(|_| crate::tr!("导出目录不存在", "匯出目錄不存在", "Export directory does not exist").to_string())?;
    let candidate = canonical_base.join(name);
    let canonical_target = candidate
        .canonicalize()
        .map_err(|_| crate::tr!("目标备份文件不存在", "目標備份檔案不存在", "Target backup file does not exist").to_string())?;
    if !canonical_target.starts_with(&canonical_base) || !canonical_target.is_file() {
        return Err(crate::tr!("备份文件路径越权", "備份檔案路徑越權", "Backup file path is outside the allowed directory").to_string());
    }
    Ok(canonical_target)
}

#[tauri::command]
pub fn backup_delete_ctrl(msg: String) -> String {
    let Ok(payload) = msg_unpack!(&msg, BackupDeleteReq) else {
        return msg_echo!((), 0);
    };
    let Ok(path) = resolve_safe_output_bin(&payload.filename) else {
        return msg_echo!((), 0);
    };
    match fs::remove_file(path) {
        Ok(_) => msg_echo!((), 1),
        Err(_) => msg_echo!((), 0),
    }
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
pub fn output_data_ctrl(_msg: String) -> String {
    // 旧版无加密 .bin 导出已永久停用，防止笔记与附件以明文二进制形式落盘；
    // 请统一使用设置页的加密完整备份包（.racoonbak）。
    msg_echo!(
        crate::tr!(
            "旧版明文 .bin 备份导出已停用，请使用加密完整备份（.racoonbak）",
            "舊版明文 .bin 備份匯出已停用，請使用加密完整備份（.racoonbak）",
            "Legacy plaintext .bin backup export is disabled. Please use encrypted full backup (.racoonbak)."
        ),
        0
    )
}

#[tauri::command]
pub fn import_data_ctrl(msg: String) -> String {
    use bincode::Options as _;
    let Ok(payload) = msg_unpack!(&msg, ImportDataReq) else {
        return msg_echo!((), 0);
    };
    let Ok(path) = resolve_safe_output_bin(&payload.filename) else {
        return msg_echo!((), 0);
    };
    let Ok(meta) = fs::metadata(&path) else {
        return msg_echo!((), 0);
    };
    if meta.len() > MAX_LEGACY_IMPORT_BYTES {
        return msg_echo!((), 0);
    }
    let Ok(file) = File::open(&path) else {
        return msg_echo!((), 0);
    };
    let mut buffer = Vec::new();
    if file
        .take(MAX_LEGACY_IMPORT_BYTES + 1)
        .read_to_end(&mut buffer)
        .is_err()
        || (buffer.len() as u64) > MAX_LEGACY_IMPORT_BYTES
    {
        return msg_echo!((), 0);
    }
    let decoded: Result<OutputDataRequest, _> = bincode::DefaultOptions::new()
        .with_fixint_encoding()
        .allow_trailing_bytes()
        .with_limit(MAX_LEGACY_IMPORT_BYTES)
        .deserialize(&buffer);
    match decoded {
        Ok(response) => msg_echo!(response, 1),
        Err(_) => msg_echo!((), 0),
    }
}

