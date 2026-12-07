use std::collections::HashMap;
use crate::services;
use crate::services::http::HttpConf;
use serde_derive::{Deserialize, Serialize};


#[derive(Serialize, Deserialize, Clone, Debug)]
struct EmbeddingResDataItem {
    object: String,
    embedding: Vec<f64>,
    index: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
struct EmbeddingUsage {
    prompt_tokens: u64,
    total_tokens: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
struct EmbeddingRes {
    object: String,
    data: Vec<EmbeddingResDataItem>,
    model: String,
    usage: EmbeddingUsage,
}


pub async fn embeddings(input: String) -> Result<String, String> {
    let headers = HashMap::new();
    let cookies = HashMap::new();
    let mut params = HashMap::new();

    params.insert("model".to_string(), "text-embedding-nomic-embed-text-v1.5".to_string());
    params.insert("input".to_string(), input);

    let base_url = "http://127.0.0.1:8580/v1/embeddings";

    let http_resp = services::http::client(HttpConf {
        url: base_url.to_string(),
        method: "POST".to_string(),
        headers,
        params,
        cookies,
        file: None,
    }).await;

    match http_resp {
        Ok(resp) => {
            let response: EmbeddingRes = serde_json::from_str(&resp.body).unwrap();

            println!("{:#?}", response);

            Ok(String::new())
        }
        Err(resp) => {
            Ok(String::new())
        }
    }
}