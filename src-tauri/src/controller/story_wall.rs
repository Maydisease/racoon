use uuid::Uuid;
use serde::{Deserialize, Serialize};
use crate::{msg_unpack, msg_echo};
use super::super::utils;
use super::super::model;

use rand::seq::SliceRandom;
use rand::thread_rng;

enum StateType {
    Todo = 1,
    Pending = 2,
    Done = 3,
}

#[derive(Debug, Clone, Copy)]
enum StoryStyleNameEnum {
    Blue,
    Green1,
    Green2,
    Red,
}

impl StoryStyleNameEnum {
    fn random() -> Self {
        let choices = [
            StoryStyleNameEnum::Blue,
            StoryStyleNameEnum::Green1,
            StoryStyleNameEnum::Green2,
            StoryStyleNameEnum::Red,
        ];
        let mut rng = thread_rng();
        // 通过实现 Copy trait，现在可以直接复制枚举值
        *choices.choose(&mut rng).unwrap()
    }

    fn to_string(&self) -> String {
        match self {
            StoryStyleNameEnum::Blue => "blue".to_string(),
            StoryStyleNameEnum::Green1 => "green1".to_string(),
            StoryStyleNameEnum::Green2 => "green2".to_string(),
            StoryStyleNameEnum::Red => "red".to_string(),
        }
    }
}


#[derive(Serialize, Deserialize, Debug)]
pub struct AddStoryPayloadReq {
    pub(crate) content: String,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct AddStoryPayloadRes {
    pub(crate) id: i64,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct UpdateStoryPositionReqItem {
    id: u64,
    state_type: u64,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct UpdateStoryContentReq {
    id: u64,
    content: String,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct UpdateStorySortByDateReq {
    state_type: u64,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct DeleteStoryReq {
    id: i64,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct UpdateStoryTodoModeReq {
    id: u64,
    todo_mode: u64,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct UpdateStoryWallSelectedStatusReq {
    id: i64,
}

pub type UpdateStoryPositionReq = Vec<Vec<UpdateStoryPositionReqItem>>;

#[tauri::command]
pub fn add_ctrl(msg: String) -> String {
    let payload = msg_unpack!(&msg, AddStoryPayloadReq).expect("解析失败");

    let mut insert_position = 0;
    let min_position_result = model::story_wall::query_record_with_min_position();

    if let Ok(Some((_, min_position))) = min_position_result {
        insert_position = min_position - 1;
    }

    // 先查询表中 state_type === todo && position 最大的，那么将得到position
    let timestamp = utils::date::create_timestamp();
    let store_item = model::story_wall::StoryItem {
        id: None,
        code: Uuid::new_v4().to_string(),
        content: payload.content,
        state_type: StateType::Todo as u64,
        create_time: timestamp.clone(),
        update_time: timestamp.clone(),
        position: insert_position,
        todo_mode: 0,
        style_name: StoryStyleNameEnum::random().to_string(),
        tags: String::new(),
        is_lock: 0,
        is_selected: 0,
    };

    let result = model::story_wall::add_story(&store_item);

    let res = AddStoryPayloadRes {
        id: result
    };

    let response = msg_echo!(res, 1);

    response
}

#[tauri::command]
pub fn get_all_ctrl() -> String {
    let result = model::story_wall::get_all_story();
    let response = msg_echo!(result, 1);

    response
}

#[tauri::command]
pub fn update_story_position_ctrl(msg: String) -> String {
    let payload = msg_unpack!(&msg, UpdateStoryPositionReq).expect("解析失败");

    for items in payload.iter() {
        for (index, item) in items.iter().enumerate() {
            model::story_wall::update_story_position(item.id, index as i64, item.state_type);
        }
    }

    msg_echo!((), 1)
}

#[tauri::command]
pub fn update_story_content_ctrl(msg: String) -> String {
    let payload = msg_unpack!(&msg, UpdateStoryContentReq).expect("解析失败");
    model::story_wall::update_story_content(payload.id, payload.content);
    msg_echo!((), 1)
}

#[tauri::command]
pub fn update_story_sort_by_date_ctrl(msg: String) -> String {
    let payload = msg_unpack!(&msg, UpdateStorySortByDateReq).expect("解析失败");
    let result = model::story_wall::get_all_story_by_state_type(payload.state_type, true);
    for (index, item) in result.iter().enumerate() {
        model::story_wall::update_story_position(item.id.unwrap(), index as i64, item.state_type);
    }
    msg_echo!((), 1)
}

#[tauri::command]
pub fn delete_story_ctrl(msg: String) -> String {
    let payload = msg_unpack!(&msg, DeleteStoryReq).expect("解析失败");
    let result = model::story_wall::delete_story(payload.id);
    model::todo_list::delete_todo_by_story_wall_id(payload.id);
    msg_echo!(result, 1)
}

#[tauri::command]
pub fn update_story_todo_mode_ctrl(msg: String) -> String {
    let payload = msg_unpack!(&msg, UpdateStoryTodoModeReq).expect("解析失败");
    let result = model::story_wall::update_story_todo_mode(payload.id, payload.todo_mode);
    msg_echo!(result, 1)
}

#[tauri::command]
pub fn update_story_wall_selected_status_ctrl(msg: String) -> String {
    let payload = msg_unpack!(&msg, UpdateStoryWallSelectedStatusReq).expect("解析失败");
    model::story_wall::update_story_wall_selected_status_to_off();
    let result = model::story_wall::update_story_wall_selected_status(payload.id);
    msg_echo!(result, 1)
}