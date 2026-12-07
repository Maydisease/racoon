use reqwest::header::{HeaderMap};
use crate::services;

pub fn curl_echo(
    conf: &services::http::HttpConf,
    headers: &HeaderMap,
) {
    let mut curl_cmd = format!("curl -X {} \\\n  '{}'", conf.method, conf.url);

    if conf.method.to_uppercase() == "GET" {
        let query: String = form_urlencoded::Serializer::new(String::new())
            .extend_pairs(&conf.params)
            .finish();
        if !query.is_empty() {
            curl_cmd = format!(
                "curl -X {} \\\n  '{}?{}'",
                conf.method,
                conf.url,
                query
            );
        }
    }

    for (key, value) in headers.iter() {
        let header = format!(
            " \\\n  -H '{}: {}'",
            key,
            value.to_str().unwrap_or("")
        );
        curl_cmd.push_str(&header);
    }

    if !conf.cookies.is_empty() {
        let cookie_string: String = conf.cookies
            .iter()
            .map(|(k, v)| format!("{}={}", k, v))
            .collect::<Vec<String>>()
            .join("; ");
        curl_cmd.push_str(&format!(" \\\n  -H 'Cookie: {}'", cookie_string));
    }

    if conf.method.to_uppercase() != "GET" {
        if let Some(content_type) = headers.get("Content-Type") {
            if content_type == "application/json" {
                if let Ok(params) = serde_json::to_string(&conf.params) {
                    curl_cmd.push_str(&format!(" \\\n  -d '{}'", params));
                }
            } else if content_type == "multipart/form-data" {
                for (key, value) in &conf.params {
                    curl_cmd.push_str(&format!(" \\\n  -F '{}={}'", key, value));
                }
            }
        }
    }

    println!("cURL command: \n{}", curl_cmd);
}