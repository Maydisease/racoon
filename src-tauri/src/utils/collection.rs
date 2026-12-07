use reqwest::{Error, header::CONTENT_TYPE};
use bytes::Bytes;
use reqwest::header::{HeaderMap, HeaderValue};

pub struct ImageData {
    pub bytes: Bytes,
    pub image_type: String,
}

pub async fn get_image(url: &str) -> Result<ImageData, Error> {
    let client = reqwest::Client::new();
    let mut headers = HeaderMap::new();

    // 设置自定义请求头
    headers.insert("User-Agent", HeaderValue::from_static("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36"));

    let response = client.get(url).headers(headers).send().await?;
    let response_headers = response.headers().clone();
    let bytes = response.bytes().await?;

    // 默认类型
    let mut image_type = "png".to_string();

    // 从 headers 中获取 Content-Type
    if let Some(content_type) = response_headers.get(CONTENT_TYPE) {
        if let Ok(content_type_str) = content_type.to_str() {
            image_type = match content_type_str {
                "image/png" => "png",
                "image/webp" => "webp",
                "image/jpeg" => "jpeg",
                "image/jpg" => "jpg",
                "image/gif" => "gif",
                _ => "png",
            }.to_string();
        }
    }

    Ok(ImageData { bytes, image_type })
}