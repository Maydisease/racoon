use std::time::{SystemTime, UNIX_EPOCH};
use chrono::{Local, DateTime};

pub fn format_system_time_to_timestamp(sys_time: &SystemTime) -> u64 {
    let since_the_epoch = sys_time.duration_since(UNIX_EPOCH).unwrap();
    // 将时间转换为毫秒
    let timestamp_in_millis = since_the_epoch.as_secs() * 1000 +
        u64::from(since_the_epoch.subsec_nanos()) / 1_000_000;
    return timestamp_in_millis;
}

pub fn create_timestamp() -> u64 {
    format_system_time_to_timestamp(&SystemTime::now())
}

pub fn current_date_time_formatted() -> String {
    // 获取当前的本地日期和时间
    let now: DateTime<Local> = Local::now();

    // 格式化日期和时间以匹配所需的格式
    now.format("%Y%m%d%H%M%S").to_string()
}

