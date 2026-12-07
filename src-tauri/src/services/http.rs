use std::collections::HashMap;
use std::sync::Arc;
use reqwest::header::SET_COOKIE;
use reqwest::{multipart, Client};
use reqwest::cookie::Jar;
use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use serde_derive::{Deserialize, Serialize};
use crate::utils;
use reqwest::multipart::{Form, Part};

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct CookieStore {
    cookies: HashMap<String, String>,
}

impl CookieStore {
    fn new() -> Self {
        CookieStore {
            cookies: HashMap::new(),
        }
    }

    fn add_cookie(&mut self, cookie_str: &str) {
        let cookie_parts: Vec<&str> = cookie_str.split(';').collect();
        if let Some((key, value)) = cookie_parts[0].split_once('=') {
            self.cookies.insert(key.trim().to_string(), value.trim().to_string());
        }
    }

    pub fn get_cookie(&mut self, key: &str) -> Option<String> {
        match self.cookies.get(key) {
            Some(value) => Some(value.to_string()),
            None => None
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct TbFile {
    pub buffer: Vec<u8>,
    pub name: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub(crate) struct HttpConf {
    pub method: String,
    pub url: String,
    pub headers: HashMap<String, String>,
    pub params: HashMap<String, String>,
    pub cookies: HashMap<String, String>,
    pub file: Option<TbFile>
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub(crate) struct HttpRes {
    pub body: String,
    pub cookies: CookieStore,
}

pub async fn client(conf: HttpConf) -> Result<HttpRes, Box<dyn std::error::Error>> {
    let cookie_jar = Arc::new(Jar::default());

    let client = Client::builder()
        .cookie_store(true)
        .cookie_provider(cookie_jar.clone())
        .build()?;

    let url = conf.url.parse()?;
    for (key, value) in conf.cookies.iter() {
        cookie_jar.add_cookie_str(&format!("{}={}", key, value), &url);
    }

    let mut headers = HeaderMap::new();
    for (key, value) in conf.headers.iter() {
        headers.insert(
            HeaderName::from_bytes(key.as_bytes())?,
            HeaderValue::from_str(value)?,
        );
    }

    if !headers.contains_key("Content-Type") {
        headers.insert(
            HeaderName::from_static("content-type"),
            HeaderValue::from_static("application/json"),
        );
    }

    let content_type = headers
        .get("Content-Type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");

    let mut request_builder = client.request(conf.method.parse()?, &conf.url);

    if conf.method.to_uppercase() == "GET" {
        let query: String = serde_urlencoded::to_string(&conf.params)?;
        let url_with_params = format!("{}?{}", conf.url, query);
        request_builder = client.get(&url_with_params);
    } else {
        if content_type == "application/json" {
            request_builder = request_builder.json(&conf.params);
        } else if content_type == "multipart/form-data" {
            if let Some(file) = conf.clone().file {
                let file_part = Part::bytes(file.buffer)
                    .file_name(file.name)
                    .mime_str("image/jpeg")?; // Adjust MIME type as needed

                let mut form = Form::new()
                    .text("api", "pic_common_upload")
                    .part("filedata", file_part);

                for (key, value) in conf.params.iter() {
                    form = form.text(key.clone(), value.clone());
                }

                // Create a boundary string
                let boundary = form.boundary();
                let content_type_with_boundary = format!("multipart/form-data; boundary={}", boundary);

                // Set the content type with boundary
                headers.insert(
                    HeaderName::from_static("content-type"),
                    HeaderValue::from_str(&content_type_with_boundary)?,
                );

                request_builder = request_builder.multipart(form);
            }
        }
    }

    request_builder = request_builder.headers(headers.clone());

    utils::http::curl_echo(&conf, &headers);

    let response = request_builder.send().await?;

    let cookies = response.headers().get_all(SET_COOKIE);
    let mut cookie_store = CookieStore::new();
    for cookie in cookies.iter() {
        if let Ok(cookie_str) = cookie.to_str() {
            cookie_store.add_cookie(cookie_str);
        }
    }

    let body = response.text().await?;

    println!("body:: {}", body);

    Ok(HttpRes {
        body,
        cookies: cookie_store,
    })
}
