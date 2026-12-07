use serde_json::{json, Value};
use crate::config;


pub async fn text_to_embedding(text: &str) -> Result<Vec<f32>, Box<dyn std::error::Error>> {
    let service_address = config::global_variable::get("CONFIG_LLM_EMBEDDING_SERVICE_ADDRESS").unwrap();
    let request_body = json!({ "input": text, "model": "moka-ai/m3e-large" });

    println!("Sending request to {}", service_address);
    let client = reqwest::Client::builder()
        .http1_only() // 强制使用 HTTP/1.1
        .timeout(std::time::Duration::from_secs(30)) // 设置超时时间
        .build()
        .map_err(|e| {
            eprintln!("创建 HTTP 客户端时出错: {}", e);
            e
        })?;

    let response = client
        .post(service_address)
        .header("Content-Type", "application/json")
        .body(request_body.to_string())
        .send()
        .await?;

    // println!("responseX-OO");
    // println!("responseX: {:?}&", response.text().await?);
    // println!("responseX-11");

    let response_json: Value = response.json().await?;



    let embedding = response_json["data"]
        .as_array()
        .ok_or("无法解析 data 数组")?
        .get(0)
        .ok_or("data 数组为空")?["embedding"]
        .as_array()
        .ok_or("无法解析 embedding 数组")?
        .iter()
        .map(|v| v.as_f64().ok_or("向量元素不是数字"))
        .collect::<Result<Vec<f64>, _>>()?
        .into_iter()
        .map(|v| v as f32)
        .collect::<Vec<f32>>();

    Ok(embedding)
}