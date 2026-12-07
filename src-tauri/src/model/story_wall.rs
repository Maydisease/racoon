use super::super::utils::{db, db_tools};
use rusqlite::{params, Connection, Result, Error};
use super::super::config;

use serde::{Deserialize, Serialize};

#[derive(Serialize, Debug, Deserialize)]
pub struct StoryItem {
    pub(crate) id: Option<u64>,
    pub(crate) code: String,
    pub(crate) content: String,
    pub(crate) state_type: u64,
    pub(crate) tags: String,
    pub(crate) style_name: String,
    pub(crate) position: i64,
    pub(crate) todo_mode: u64,
    pub(crate) update_time: u64,
    pub(crate) create_time: u64,
    pub(crate) is_lock: i32,
    pub(crate) is_selected: i32,
}

// 创建日志
pub fn create_table(table_name: &str) {
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");

    // 先尝试删除表，如果表不存在则忽略错误
    // let _ = conn.execute("DROP TABLE IF EXISTS person", None);

    match db::table_exists(&conn, table_name) {
        Ok(exists) => {
            if exists {
                println!("Table exists");
            } else if table_name == "story_wall" {
                let sql = db_tools::orm::generate_create_table_sql(table_name, vec![
                    ("id", db_tools::orm::FieldType::IntegerPrimary),
                    ("code", db_tools::orm::FieldType::TextNotNull),
                    ("content", db_tools::orm::FieldType::TextNotNull),
                    ("state_type", db_tools::orm::FieldType::Int),
                    ("update_time", db_tools::orm::FieldType::Int),
                    ("create_time", db_tools::orm::FieldType::Int),
                    ("tags", db_tools::orm::FieldType::TextNotNull),
                    ("position", db_tools::orm::FieldType::Int),
                    ("is_lock", db_tools::orm::FieldType::Int),
                    ("is_selected", db_tools::orm::FieldType::Int),
                ]);

                conn.execute(&sql, ()).expect("创建表失败");
            } else if table_name == "todo_list" {
                let sql = db_tools::orm::generate_create_table_sql(table_name, vec![
                    ("id", db_tools::orm::FieldType::IntegerPrimary),
                    ("name", db_tools::orm::FieldType::TextNotNull),
                    ("story_wall_id", db_tools::orm::FieldType::Int),
                    ("state_type", db_tools::orm::FieldType::Int),
                    ("update_time", db_tools::orm::FieldType::Int),
                    ("create_time", db_tools::orm::FieldType::Int),
                    ("is_lock", db_tools::orm::FieldType::Int),
                    ("is_selected", db_tools::orm::FieldType::Int),
                ]);

                conn.execute(&sql, ()).expect("创建表失败");
            };
        }
        Err(err) => {
            eprintln!("Failed to check if table exists: {}", err);
        }
    }
}

// 插入日志
pub fn add_story(story: &StoryItem) -> i64 {
    create_table("story_wall");
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");
    conn.execute(
        "INSERT INTO story_wall (code, content, update_time, create_time, tags, is_lock, state_type, position, style_name, todo_mode, is_selected) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
        params![story.code, story.content, story.update_time, story.create_time, story.tags, story.is_lock, story.state_type, story.position, story.style_name, story.todo_mode, story.is_selected],
    ).expect("插入数据失败");

    let last_id = conn.last_insert_rowid();
    last_id
}

pub fn get_all_story() -> Vec<StoryItem> {
    create_table("story_wall");
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");
    let mut stmt = conn.prepare("SELECT id, code, content, state_type, update_time, create_time, tags, position, style_name, is_lock, todo_mode, is_selected FROM story_wall ORDER BY position ASC").expect("查询数据失败");
    let list_iter = stmt.query_map([], |row| {
        Ok(StoryItem {
            id: row.get("id")?,
            code: row.get("code")?,
            content: row.get("content")?,
            state_type: row.get("state_type")?,
            style_name: row.get("style_name")?,
            position: row.get("position")?,
            todo_mode: row.get("todo_mode")?,
            update_time: row.get("update_time")?,
            create_time: row.get("create_time")?,
            tags: row.get("tags")?,
            is_lock: row.get("is_lock")?,
            is_selected: row.get("is_selected")?,
        })
    }).expect("遍历数据失败");

    let mut list: Vec<StoryItem> = vec![];
    for item in list_iter {
        list.push(item.unwrap())
    }

    list
}

pub fn get_all_story_by_date(state_type: u64) -> Vec<StoryItem> {
    create_table("story_wall");
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");
    let mut stmt = conn.prepare("SELECT id, code, content, state_type, update_time, create_time, tags, position, style_name, is_lock, todo_mode, is_selected FROM story_wall ORDER BY update_time DESC").expect("查询数据失败");
    let list_iter = stmt.query_map([state_type], |row| {
        Ok(StoryItem {
            id: row.get("id")?,
            code: row.get("code")?,
            content: row.get("content")?,
            state_type: row.get("state_type")?,
            style_name: row.get("style_name")?,
            todo_mode: row.get("todo_mode")?,
            position: row.get("position")?,
            update_time: row.get("update_time")?,
            create_time: row.get("create_time")?,
            tags: row.get("tags")?,
            is_lock: row.get("is_lock")?,
            is_selected: row.get("is_selected")?,
        })
    }).expect("遍历数据失败");

    let mut list: Vec<StoryItem> = vec![];
    for item in list_iter {
        list.push(item.unwrap())
    }

    list
}

pub fn query_record_with_min_position() -> Result<Option<(u64, i64)>> {
    create_table("story_wall");
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");
    let sql = "SELECT id, position FROM story_wall ORDER BY position ASC LIMIT 1";
    let result = conn.query_row(sql, [], |row| {
        Ok((row.get(0)?, row.get(1)?))
    });

    match result {
        Ok(record) => Ok(Some(record)),
        Err(Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(e),
    }
}


pub fn get_all_story_by_state_type_and_position(state_type: u64, position: i64) -> Vec<StoryItem> {
    create_table("story_wall");
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");

    // 使用带参数的查询语句来获取特定状态类型的故事项
    let sql = "SELECT id, code, content, state_type, update_time, create_time, tags, position, style_name, is_lock, todo_mode FROM story_wall WHERE state_type = ?1 AND position > ?2 ORDER BY position ASC";

    let mut stmt = conn.prepare(sql).expect("查询数据失败");

    // 绑定state_type参数到SQL查询
    let list_iter = stmt.query_map(params![state_type, position], |row| {
        Ok(StoryItem {
            id: row.get("id")?,
            code: row.get("code")?,
            content: row.get("content")?,
            state_type: row.get("state_type")?,
            style_name: row.get("style_name")?,
            todo_mode: row.get("todo_mode")?,
            position: row.get("position")?,
            update_time: row.get("update_time")?,
            create_time: row.get("create_time")?,
            tags: row.get("tags")?,
            is_lock: row.get("is_lock")?,
            is_selected: row.get("is_selected")?,
        })
    }).expect("遍历数据失败");

    let mut list: Vec<StoryItem> = Vec::new();
    for item in list_iter {
        match item {
            Ok(story_item) => list.push(story_item),
            Err(e) => eprintln!("Error while iterating over stories: {}", e),
        }
    }

    list
}

pub fn get_all_story_by_state_type(state_type: u64, is_desc: bool) -> Vec<StoryItem> {
    create_table("story_wall");
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");

    let sort = if is_desc {
        String::from("DESC")
    } else {
        String::from("ASC")
    };

    // 使用带参数的查询语句来获取特定状态类型的故事项
    let sql = &format!("SELECT id, code, content, state_type, update_time, create_time, tags, position, style_name, is_lock, is_selected, todo_mode FROM story_wall WHERE state_type = ?1 ORDER BY update_time {}", sort);

    let mut stmt = conn.prepare(sql).expect("查询数据失败");

    // 绑定state_type参数到SQL查询
    let list_iter = stmt.query_map(params![state_type], |row| {
        Ok(StoryItem {
            id: row.get("id")?,
            code: row.get("code")?,
            content: row.get("content")?,
            state_type: row.get("state_type")?,
            position: row.get("position")?,
            todo_mode: row.get("todo_mode")?,
            update_time: row.get("update_time")?,
            create_time: row.get("create_time")?,
            style_name: row.get("style_name")?,
            tags: row.get("tags")?,
            is_lock: row.get("is_lock")?,
            is_selected: row.get("is_selected")?,
        })
    }).expect("遍历数据失败");

    let mut list: Vec<StoryItem> = Vec::new();
    for item in list_iter {
        match item {
            Ok(story_item) => list.push(story_item),
            Err(e) => eprintln!("Error while iterating over stories: {}", e),
        }
    }

    list
}

pub fn update_story_position(story_id: u64, position: i64, state_type: u64) -> u64 {
    create_table("story_wall");
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");

    conn.execute(
        "UPDATE story_wall SET position = ?1, state_type = ?2 WHERE id = ?3",
        params![
            position,
            state_type,
            story_id
        ],
    ).expect("更新数据失败");

    let last_id = conn.last_insert_rowid();
    last_id as u64
}

pub fn update_story_content(story_id: u64, content: String) -> u64 {
    create_table("story_wall");
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");

    conn.execute(
        "UPDATE story_wall SET content = ?1 WHERE id = ?2",
        params![
            content,
            story_id
        ],
    ).expect("更新数据失败");

    let last_id = conn.last_insert_rowid();
    last_id as u64
}

pub fn update_story_todo_mode(story_id: u64, todo_mode: u64) -> u64 {
    create_table("story_wall");
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");

    conn.execute(
        "UPDATE story_wall SET todo_mode = ?1 WHERE id = ?2",
        params![
            todo_mode,
            story_id
        ],
    ).expect("更新数据失败");

    let last_id = conn.last_insert_rowid();
    last_id as u64
}

pub fn update_story_wall_selected_status(story_id: i64) -> i64 {
    create_table("story_wall");
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");

    conn.execute(
        "UPDATE story_wall SET is_selected = 1 WHERE id = ?1",
        params![
            story_id
        ],
    ).expect("更新数据失败");

    let last_id = conn.last_insert_rowid();
    last_id as i64
}

pub fn update_story_wall_selected_status_to_off() {
    create_table("story_wall");
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");

    conn.execute(
        "UPDATE story_wall SET is_selected = 0 WHERE is_selected = 1",
        params![],
    ).expect("更新数据失败");
    ()
}

pub fn delete_story(story_id: i64) -> u64 {
    create_table("story_wall");
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");
    conn.execute("DELETE FROM story_wall WHERE id = ?1", params![story_id]).expect("删除数据失败");
    let last_id = conn.last_insert_rowid();
    last_id as u64
}
