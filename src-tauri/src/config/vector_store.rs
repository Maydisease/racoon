use std::sync::{Arc, Mutex};
use lazy_static::lazy_static;
use qdrant_client::Qdrant;
use std::ops::Deref;
use std::fmt;

lazy_static! {
    static ref DB_CLIENT: Mutex<Option<Arc<Qdrant>>> = Mutex::new(None);
}

pub struct DbClient(Arc<Qdrant>);

impl Deref for DbClient {
    type Target = Qdrant;

    fn deref(&self) -> &Self::Target {
        &self.0
    }
}

// 手动实现 Debug，而不是使用派生宏
impl fmt::Debug for DbClient {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("DbClient")
            .field("qdrant", &"<Qdrant instance>")
            .finish()
    }
}

/// 初始化数据库客户端
pub fn init_db(client: Qdrant) {
    let mut db_client = DB_CLIENT.lock().unwrap();
    *db_client = Some(Arc::new(client));
}

/// 获取数据库客户端的封装
///
/// # Panics
///
/// 如果数据库客户端尚未初始化，则会panic
pub fn get_db() -> DbClient {
    let client_guard = DB_CLIENT.lock().unwrap();

    match &*client_guard {
        Some(client) => DbClient(Arc::clone(client)),
        None => panic!("Database client not initialized! Call init_db first."),
    }
}