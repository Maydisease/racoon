use uuid::Uuid;
use md5;

// 函数接受一个可选参数，默认截取 8 个字符
pub fn get_random_id(length: Option<usize>) -> String {
    // 生成一个新的 UUID
    let uuid = Uuid::new_v4().to_string();

    // 创建一个 MD5 hasher 实例
    let hash = md5::compute(uuid.as_bytes());

    // 将哈希结果转换为十六进制字符串
    let long_hash = format!("{:x}", hash);

    // 获取截取长度，如果没有提供参数，则默认长度为 8
    let length = length.unwrap_or(8);

    // 如果指定长度大于哈希长度，截取整个哈希，否则截取指定长度
    let short_hash = if length > long_hash.len() {
        &long_hash
    } else {
        &long_hash[..length]
    };

    short_hash.to_string()
}