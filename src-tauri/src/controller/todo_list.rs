use serde::{Deserialize, Serialize};
use crate::{msg_unpack, msg_echo};
use super::super::utils;
use super::super::model;


#[derive(Serialize, Deserialize, Debug)]
pub struct GetTodoListReq {
    pub(crate) story_wall_id: u64,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct GetTodoListRes {
    pub(crate) story_wall_id: u64,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct AddTodoReq {
    pub(crate) name: String,
    pub(crate) story_wall_id: u64,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct AddTodoRes {
    pub(crate) id: i64,
}


#[derive(Serialize, Deserialize, Debug)]
pub struct UpdateTodoStateTypeReq {
    id: i64,
    state_type: u64,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct DeleteTodoReq {
    id: i64,
}

#[tauri::command]
pub fn add_todo_ctrl(msg: String) -> String {
    let payload = msg_unpack!(&msg, AddTodoReq).expect("解析失败");

    let timestamp = utils::date::create_timestamp();
    let todo_item = model::todo_list::TodoItem {
        id: None,
        name: payload.name,
        story_wall_id: payload.story_wall_id,
        state_type: model::todo_list::StateType::Todo as u64,
        create_time: timestamp.clone(),
        update_time: timestamp.clone(),
        is_lock: 0,
    };

    let result = model::todo_list::add_todo(&todo_item);

    let res = AddTodoRes {
        id: result
    };

    let response = msg_echo!(res, 1);

    response
}

#[tauri::command]
pub fn get_todo_list_ctrl(msg: String) -> String {
    let payload = msg_unpack!(&msg, GetTodoListReq).expect("解析失败");
    let result = model::todo_list::get_todo_list(payload.story_wall_id);
    let response = msg_echo!(result, 1);

    response
}

#[tauri::command]
pub fn update_todo_state_type_ctrl(msg: String) -> String {
    let payload = msg_unpack!(&msg, UpdateTodoStateTypeReq).expect("解析失败");
    let result = model::todo_list::update_todo_state_type(payload.id, payload.state_type);
    let response = msg_echo!(result, 1);

    response
}

#[tauri::command]
pub fn delete_todo_ctrl(msg: String) -> String {
    let payload = msg_unpack!(&msg, DeleteTodoReq).expect("解析失败");
    let result = model::todo_list::delete_todo(payload.id);
    let response = msg_echo!(result, 1);

    response
}