use std::fs;
use std::path::Path;
use crate::utils::date;


#[derive(Debug)]
pub struct FileInfo {
    pub size: usize,
    pub filename: String,
    pub extension: String,
    pub modified_time: u64,
    pub created_time: u64,
}


pub fn get_file_info(path: &Path) -> FileInfo {
    let metadata = fs::metadata(&path).unwrap();
    let size = metadata.len() as usize;
    let file_modified_time = date::format_system_time_to_timestamp(&metadata.modified().unwrap());
    let file_created_time = date::format_system_time_to_timestamp(&metadata.created().unwrap());
    let filename = path.file_stem().unwrap().to_str().unwrap().to_string();
    let extension = path.extension().unwrap().to_str().unwrap().to_string();

    FileInfo {
        size,
        filename,
        extension,
        modified_time: file_modified_time,
        created_time: file_created_time,
    }
}