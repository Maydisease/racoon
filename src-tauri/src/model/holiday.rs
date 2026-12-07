use super::super::utils::{db, db_tools};
use rusqlite::{Connection, Result};
use super::super::config;

use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct HolidayItem {
    pub(crate) id: Option<u64>,
    pub(crate) date: String,
    pub(crate) year: u64,
    pub(crate) month: u64,
    pub(crate) day: u64,
    pub(crate) status: u64,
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
            } else if table_name == "holiday" {
                let sql = db_tools::orm::generate_create_table_sql(table_name, vec![
                    ("id", db_tools::orm::FieldType::IntegerPrimary),
                    ("date", db_tools::orm::FieldType::TextNotNull),
                    ("year", db_tools::orm::FieldType::Int),
                    ("month", db_tools::orm::FieldType::Int),
                    ("day", db_tools::orm::FieldType::Int),
                    ("status", db_tools::orm::FieldType::Int),
                ]);

                conn.execute(&sql, ()).expect("创建表失败");
            }
        }
        Err(err) => {
            eprintln!("Failed to check if table exists: {}", err);
        }
    }
}

pub fn batch_insert_holidays(holiday_list: Vec<HolidayItem>) {
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let mut conn = Connection::open(db_path).expect("创建表失败");

    let tx = conn.transaction().expect("创建事务失败");

    let mut sql_batch = String::new();
    for story in holiday_list {
        // 此处构造每一个插入语句
        let sql = format!(
            "INSERT INTO holiday (date, year, month, day, status) VALUES ('{}', '{}', '{}', '{}', '{}');",
            story.date,
            story.year,
            story.month,
            story.day,
            story.status
        );
        sql_batch.push_str(&sql);
    }

    // 一次执行所有插入语句
    tx.execute_batch(&sql_batch).expect("执行批量插入失败");

    // 提交事务
    tx.commit().expect("事务执行失败");
}


#[derive(Serialize, Debug, Deserialize)]
pub struct BatchQueryResponseItem {
    pub(crate) date: String,
}

type BatchQueryItemsResponse = Vec<BatchQueryResponseItem>;


pub fn batch_query_items(date_list: Vec<String>) -> Result<BatchQueryItemsResponse, rusqlite::Error> {
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("创建表失败");

    // 构建参数占位符列表
    let params_placeholders: Vec<String> = date_list.iter().map(|item| format!("'{}'", item)).collect();
    let params_str = params_placeholders.join(",");
    // 构建 SQL 查询字符串
    let sql = format!("SELECT date FROM holiday WHERE date IN ({})", params_str);

    // 准备 SQL 查询
    let mut stmt = conn.prepare(&sql).expect("查询失败");

    let mut rows = stmt.query([]).expect("sql 执行失败");

    let mut items = Vec::new();
    while let Some(row) = rows.next()? {
        items.push(BatchQueryResponseItem {
            date: row.get("date")?,
        });
    }

    Ok(items)
}

pub fn get_holiday_list() -> Vec<HolidayItem> {
    crate::model::story_wall::create_table("holiday");
    let db_path = config::global_variable::get("PATH_DB_SAVE_PATH").unwrap();
    let conn = Connection::open(db_path).expect("不存在的数据库");
    let mut stmt = conn.prepare("SELECT id, date, year, month, day, status FROM holiday ORDER BY id ASC").expect("查询数据失败");
    let list_iter = stmt.query_map([], |row| {
        Ok(HolidayItem {
            id: row.get("id")?,
            date: row.get("date")?,
            year: row.get("year")?,
            month: row.get("month")?,
            day: row.get("day")?,
            status: row.get("status")?,

        })
    }).expect("遍历数据失败");

    let mut list: Vec<HolidayItem> = vec![];
    for item in list_iter {
        list.push(item.unwrap())
    }

    list
}