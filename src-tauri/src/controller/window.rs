use tauri::Manager;

#[tauri::command]
pub fn activate_window_ctrl(window: tauri::Window) {
    window.unminimize().expect("Could not unminimize window");
    window.set_focus().expect("Could not focus window");
}

#[tauri::command]
pub fn open_create_story_window_ctrl(window: tauri::Window) {
    let manager = window.app_handle();
    let target_window = manager.get_window("CREATE_STORY");
    if target_window.is_some() {
        target_window.unwrap().show().expect("Could not show the secondary window");
    }
}


#[tauri::command]
pub fn hide_create_story_window_ctrl(window: tauri::Window) {
    let manager = window.app_handle();
    let target_window = manager.get_window("CREATE_STORY");
    if target_window.is_some() {
        target_window.unwrap().hide().expect("Could not show the secondary window");
    }
}