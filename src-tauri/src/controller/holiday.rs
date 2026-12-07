use crate::{model, msg_echo};

#[tauri::command]
pub fn get_holiday_list_ctrl() -> String {
    let result = model::holiday::get_holiday_list();
    msg_echo!(result, 1)
}
