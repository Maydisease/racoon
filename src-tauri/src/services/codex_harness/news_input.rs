//! Image data stays in memory. Never pass a WebView URL or a local path to the model.
use base64::{engine::general_purpose::STANDARD, Engine as _};
use image::{ImageFormat, ImageReader};
use serde_json::{json, Value};
use std::io::Cursor;

const MAX_IMAGES: usize = 4;
const MAX_BYTES: usize = 2 * 1024 * 1024;
const MAX_EDGE: u32 = 2560;

pub(super) struct NewsInput {
    pub text: String,
    pub images: Vec<String>,
}

impl NewsInput {
    pub fn new(message: &str, images: Vec<String>) -> Result<Self, String> {
        if images.len() > MAX_IMAGES || images.iter().any(|url| !valid_image(url)) {
            return Err(crate::tr!(
                "图片附件无效或过大，请重新添加",
                "圖片附件無效或過大，請重新加入",
                "Invalid or oversized image attachment. Please add it again."
            )
            .into());
        }
        let text = match message.trim() {
            "" if images.is_empty() => {
                return Err(crate::tr!(
                    "提问内容不能为空",
                    "提問內容不可為空",
                    "Question cannot be empty"
                )
                .into())
            }
            "" => crate::tr!(
                "请结合报道解读所附图片。",
                "請結合報導解讀所附圖片。",
                "Explain the attached images in the context of the article."
            ),
            text => text,
        };
        Ok(Self {
            text: text.to_owned(),
            images,
        })
    }

    pub fn into_codex_input(self) -> Value {
        let mut parts = vec![json!({ "type": "text", "text": self.text })];
        for url in self.images {
            let mut image = json!({ "type": "image" });
            image["url"] = Value::String(url);
            parts.push(image);
        }
        Value::Array(parts)
    }

    pub fn chat_message(&self) -> Value {
        if self.images.is_empty() {
            return json!({ "role": "user", "content": self.text });
        }
        let mut parts = vec![json!({ "type": "text", "text": self.text })];
        for url in &self.images {
            parts.push(json!({ "type": "image_url", "image_url": { "url": url } }));
        }
        let mut message = json!({ "role": "user" });
        message["content"] = Value::Array(parts);
        message
    }
}

fn valid_image(url: &str) -> bool {
    let (format, data) = if let Some(data) = url.strip_prefix("data:image/png;base64,") {
        (ImageFormat::Png, data)
    } else if let Some(data) = url.strip_prefix("data:image/jpeg;base64,") {
        (ImageFormat::Jpeg, data)
    } else {
        return false;
    };
    if data.len() > MAX_BYTES.div_ceil(3) * 4 {
        return false;
    }
    let Ok(bytes) = STANDARD.decode(data) else {
        return false;
    };
    if bytes.len() > MAX_BYTES || image::guess_format(&bytes).ok() != Some(format) {
        return false;
    }
    // The CLI can silently omit an image with a valid header but broken pixel data.
    let mut reader = ImageReader::with_format(Cursor::new(bytes), format);
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(MAX_EDGE);
    limits.max_image_height = Some(MAX_EDGE);
    limits.max_alloc = Some(96 * 1024 * 1024);
    reader.limits(limits);
    reader.decode().is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::codex_harness::{parse_model_list, CustomNewsThread};

    fn png(width: u32) -> String {
        let mut output = Cursor::new(Vec::new());
        image::RgbImage::new(width, 2)
            .write_to(&mut output, ImageFormat::Png)
            .unwrap();
        format!(
            "data:image/png;base64,{}",
            STANDARD.encode(output.into_inner())
        )
    }

    #[test]
    fn images_are_model_input_parts_with_the_original_bytes_in_order() {
        let (first, second) = (png(2), png(3));
        let input = NewsInput::new("  compare  ", vec![first.clone(), second.clone()]).unwrap();
        let chat = input.chat_message();
        assert_eq!(
            input.into_codex_input(),
            json!([
                {"type":"text","text":"compare"},
                {"type":"image","url":first},
                {"type":"image","url":second}
            ])
        );
        assert_eq!(
            chat,
            json!({"role":"user","content":[
                {"type":"text","text":"compare"},
                {"type":"image_url","image_url":{"url":first}},
                {"type":"image_url","image_url":{"url":second}}
            ]})
        );
        assert!(!NewsInput::new("", vec![first]).unwrap().text.is_empty());
        let plain = NewsInput::new("text", vec![]).unwrap();
        assert_eq!(
            plain.chat_message(),
            json!({"role":"user","content":"text"})
        );
        assert_eq!(
            plain.into_codex_input(),
            json!([{"type":"text","text":"text"}])
        );
    }

    #[test]
    fn rejects_paths_urls_malformed_images_and_excessive_sizes() {
        assert!(NewsInput::new(" ", vec![]).is_err());
        assert!(NewsInput::new("test", vec![png(1); MAX_IMAGES + 1]).is_err());
        for invalid in [
            "file:///tmp/image.png".into(),
            "https://example.test/a.png".into(),
            "data:image/png;base64,invalid".into(),
            "data:image/png;base64,aGVsbG8=".into(),
            "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a76UAAAAASUVORK5CYII=".into(),
            png(2).replace("image/png", "image/jpeg"),
            png(MAX_EDGE + 1),
            format!("data:image/png;base64,{}", "A".repeat(MAX_BYTES * 2)),
        ] {
            assert!(NewsInput::new("test", vec![invalid]).is_err());
        }
    }

    #[test]
    fn custom_followups_keep_recent_images_and_old_text() {
        let mut thread = CustomNewsThread {
            system_prompt: "article".into(),
            endpoint: "https://example.test/v1/chat/completions".into(),
            exchanges: vec![],
            active_turn: None,
            prediction: Default::default(),
        };
        let question = NewsInput::new("chart", vec![png(2)]).unwrap();
        let followup = NewsInput::new("and?", vec![]).unwrap();
        thread.remember(question, "first".into());
        assert_eq!(
            thread.messages_for(&followup)[1]["content"][1]["image_url"]["url"],
            png(2)
        );
        thread.remember(
            NewsInput::new("map", vec![png(3)]).unwrap(),
            "second".into(),
        );
        let messages = thread.messages_for(&followup);
        assert_eq!(messages[1]["content"], "chart");
        assert_eq!(messages[3]["content"][1]["image_url"]["url"], png(3));
        assert_eq!(messages[5]["content"], "and?");
    }

    #[test]
    fn image_capability_is_unknown_for_older_model_lists() {
        let (_, models) = parse_model_list(&json!({"data":[
            {"id":"a","inputModalities":["text","image"]},
            {"id":"b","inputModalities":["text"]},
            {"id":"c"}
        ]}));
        assert_eq!(models[0].supports_images, Some(true));
        assert_eq!(models[1].supports_images, Some(false));
        assert_eq!(models[2].supports_images, None);
    }
}
