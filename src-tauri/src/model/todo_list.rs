use super::super::utils::{db, db_tools};
use rusqlite::{params, Connection};
use super::super::config;

use serde::{Deserialize, Serialize};

#[derive(Serialize, Debug, Deserialize)]
pub struct TodoItem {
    pub(crate) id: Option<i32>,
    pub(crate) name: String,
    pub(crate) story_wall_id: u64,
    pub(crate) state_type: u64,
    pub(crate) update_time: u64,
    pub(crate) create_time: u64,
    pub(crate) is_lock: i64,
}

pub enum StateType {
    Todo = 0,
    Done = 1,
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
pub fn add_todo(todo: &TodoItem) -> i64 {
    create_table("todo_list");
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");

    conn.execute(
        "INSERT INTO todo_list (name, state_type, story_wall_id, update_time, create_time, is_lock) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![todo.name, todo.state_type, todo.story_wall_id, todo.update_time, todo.create_time, todo.is_lock],
    ).expect("插入数据失败");

    let last_id = conn.last_insert_rowid();
    last_id
}

pub fn get_todo_list(story_wall_id: u64) -> Vec<TodoItem> {
    create_table("todo_list");
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");
    let mut stmt = conn.prepare("SELECT id, name, state_type, update_time, create_time, story_wall_id, is_lock FROM todo_list WHERE story_wall_id = ?1 AND is_lock = 0 ORDER BY update_time DESC").expect("查询数据失败");
    let list_iter = stmt.query_map([story_wall_id], |row| {
        Ok(TodoItem {
            id: row.get("id")?,
            name: row.get("name")?,
            story_wall_id: row.get("story_wall_id")?,
            state_type: row.get("state_type")?,
            update_time: row.get("update_time")?,
            create_time: row.get("create_time")?,
            is_lock: row.get("is_lock")?,
        })
    }).expect("遍历数据失败");

    let mut list: Vec<TodoItem> = vec![];
    for item in list_iter {
        list.push(item.unwrap())
    }

    list
}

pub fn update_todo_state_type(id: i64, state_type: u64) -> u64 {
    create_table("todo_list");
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");
    conn.execute(
        "UPDATE todo_list SET state_type = ?1 WHERE id = ?2",
        params![
            state_type,
            id,
        ],
    ).expect("更新数据失败");

    let last_id = conn.last_insert_rowid();
    last_id as u64
}

pub fn delete_todo(id: i64) -> u64 {
    create_table("todo_list");
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");
    conn.execute(
        "DELETE FROM todo_list WHERE id = ?1",
        params![
            id,
        ],
    ).expect("更新数据失败");

    let last_id = conn.last_insert_rowid();
    last_id as u64
}

pub fn delete_todo_by_story_wall_id(story_wall_id: i64) -> u64 {
    create_table("todo_list");
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");
    conn.execute(
        "DELETE FROM todo_list WHERE story_wall_id = ?1",
        params![
            story_wall_id,
        ],
    ).expect("更新数据失败");

    let last_id = conn.last_insert_rowid();
    last_id as u64
}