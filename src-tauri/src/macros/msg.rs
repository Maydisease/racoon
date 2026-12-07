use std::fmt::Display;

#[macro_export]
macro_rules! create_insert_sql {
    ($table:expr, $( $col:expr => $val:expr ),*) => {{
        let mut columns = Vec::new();
        let mut values = Vec::new();

        $(
            columns.push(String::from($col));
            values.push(format!("'{}'", $val));
        )*

        format!(
            "INSERT INTO {} ({}) VALUES ({});",
            $table,
            columns.join(", "),
            values.join(", ")
        )
    }};
}

#[macro_export]
macro_rules! msg_unpack {
    ($msg:expr, $ty:ty) => {{
        serde_json::from_str::<$ty>($msg).map_err(|err| {
            println!("$${err}$$");
            return "解析失败".to_string()
        })
    }};
}

#[macro_export]
macro_rules! msg_pack {
    ($msg:expr) => {{
        serde_json::to_string(&$msg).map_err(|_| "转换失败".to_string())
    }};
}

#[macro_export]
macro_rules! msg_echo {
    // 用户提供错误状态码和自定义错误消息
    ($data:expr, $error_code:expr, $error_msg:expr) => {{
        msg_echo!(@internal $data, $error_code, $error_msg)
    }};
    // 用户只提供错误状态码，错误消息使用默认文案“失败”
    ($data:expr, $error_code:expr) => {{
        msg_echo!(@internal $data, $error_code, "失败")
    }};
    // 用户未提供错误状态码和错误消息
    ($data:expr) => {{
        msg_echo!(@internal $data, -1, "失败")
    }};
    // 内部实现细节，根据code判断是成功还是失败
    (@internal $data:expr, $error_code:expr, $error_msg:expr) => {{
        if $error_code == 1 {
            match serde_json::to_string(&$data) {
                Ok(_) => {
                    serde_json::to_string(&json!({
                        "message": "成功",
                        "code": 1,
                        "data": $data
                    })).unwrap_or_else(|_| json!({
                        "message": "内部错误",
                        "code": -1,
                        "data": null
                    }).to_string())
                },
                Err(_) => {
                    serde_json::to_string(&json!({
                        "message": "序列化失败",
                        "code": -1,
                        "data": null
                    })).unwrap_or_else(|_| json!({
                        "message": "内部错误",
                        "code": -1,
                        "data": null
                    }).to_string())
                }
            }
        } else {
            serde_json::to_string(&json!({
                "message": $error_msg,
                "code": $error_code,
                "data": null
            })).unwrap_or_else(|_| json!({
                "message": "内部错误",
                "code": -1,
                "data": null
            }).to_string())
        }
    }};
}


#[macro_export]
macro_rules! create_update_sql {
    ($table:expr, $( $col:expr => $val:expr ),* , where $condition:expr) => {{
        let mut parts = Vec::new();

        $(
            parts.push(format!("{} = '{}'", $col, $val));
        )*

        format!(
            "UPDATE {} SET {} WHERE {};",
            $table,
            parts.join(", "),
            $condition
        )
    }};
}
