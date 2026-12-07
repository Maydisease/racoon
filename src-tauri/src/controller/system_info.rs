use serde::{Deserialize, Serialize};
use crate::{config, msg_echo};

#[derive(Serialize, Deserialize, Debug)]
struct SystemInfoPath {
    path_data_output: Option<String>
}

#[derive(Serialize, Deserialize, Debug)]
struct SystemInfoRes {
    paths: SystemInfoPath
}

#[tauri::command]
pub fn get_system_info_ctrl() -> String {

    let res = SystemInfoRes {
        paths: SystemInfoPath {
            path_data_output: config::global_variable::get("PATH_DATA_OUTPUT")
        }
    };

    msg_echo!(res, 1)
}