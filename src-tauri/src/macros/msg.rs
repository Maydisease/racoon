#[macro_export]
macro_rules! msg_unpack {
    ($msg:expr, $ty:ty) => {{
        serde_json::from_str::<$ty>($msg).map_err(|err| {
            println!("$${err}$$");
            return $crate::tr!("解析失败", "解析失敗", "Parse failed").to_string()
        })
    }};
}

#[macro_export]
macro_rules! msg_pack {
    ($msg:expr) => {{
        serde_json::to_string(&$msg).map_err(|_| $crate::tr!("转换失败", "轉換失敗", "Conversion failed").to_string())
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
        msg_echo!(@internal $data, $error_code, $crate::tr!("失败", "失敗", "Failed"))
    }};
    // 用户未提供错误状态码和错误消息
    ($data:expr) => {{
        msg_echo!(@internal $data, -1, $crate::tr!("失败", "失敗", "Failed"))
    }};
    // 内部实现细节，根据code判断是成功还是失败
    (@internal $data:expr, $error_code:expr, $error_msg:expr) => {{
        if $error_code == 1 {
            match serde_json::to_string(&$data) {
                Ok(_) => {
                    serde_json::to_string(&json!({
                        "message": $crate::tr!("成功", "成功", "Success"),
                        "code": 1,
                        "data": $data
                    })).unwrap_or_else(|_| json!({
                        "message": $crate::tr!("内部错误", "內部錯誤", "Internal error"),
                        "code": -1,
                        "data": null
                    }).to_string())
                },
                Err(_) => {
                    serde_json::to_string(&json!({
                        "message": $crate::tr!("序列化失败", "序列化失敗", "Serialization failed"),
                        "code": -1,
                        "data": null
                    })).unwrap_or_else(|_| json!({
                        "message": $crate::tr!("内部错误", "內部錯誤", "Internal error"),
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
                "message": $crate::tr!("内部错误", "內部錯誤", "Internal error"),
                "code": -1,
                "data": null
            }).to_string())
        }
    }};
}
