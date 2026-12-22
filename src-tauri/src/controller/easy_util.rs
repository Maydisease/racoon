use serde::{Deserialize, Serialize};
use crate::{msg_echo, msg_unpack};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};
use crate::services;
use crate::services::vault::totp;
use crate::utils;
use base64::Engine;
use zeroize::Zeroizing;


#[derive(Serialize, Deserialize, Debug)]
struct EasyUtilForOpenFolderReq {
    path: String,
}
#[derive(Serialize, Deserialize, Debug)]
struct EasyUtilForRandomIdReq {
    len: Option<usize>,
}
#[derive(Serialize, Deserialize, Debug)]
struct EasyUtilCopyImageReq {
    base64: String,
}

#[derive(Serialize)]
pub struct TransformTotpCode {
    code: String,
    period: u64,
    expires_at_ms: u64,
}

#[tauri::command]
pub fn easy_util_totp_ctrl(input: String) -> Result<TransformTotpCode, String> {
    let input = Zeroizing::new(input);
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| crate::tr!("请校准系统时间后重试", "請校準系統時間後重試", "Please check your system clock and try again").to_owned())?
        .as_secs();
    let current = totp::current(&input, now).map_err(|error| error.to_string())?;
    Ok(TransformTotpCode {
        code: current.code,
        period: current.period,
        expires_at_ms: (now + current.remaining) * 1000,
    })
}

#[tauri::command]
pub async fn easy_util_for_icons_ctrl(msg: String) -> String {
    services::convert_png2icon::run(msg)
}

#[tauri::command]
pub async fn easy_util_for_base64_ctrl(msg: String) -> String {
    services::convert_text2base64::run(msg)
}

#[tauri::command]
pub async fn easy_util_for_md5_ctrl(msg: String) -> String {
    services::convert_text2md5::run(msg)
}

#[tauri::command]
pub async fn easy_util_for_url_ctrl(msg: String) -> String {
    services::convert_url::run(msg)
}

#[tauri::command]
pub async fn easy_util_for_aes_cbc_ctrl(msg: String) -> String {
    services::convert_aes_cbc::run(msg)
}

#[tauri::command]
pub async fn easy_util_for_aes_gcm_ctrl(msg: String) -> String {
    services::convert_aes_gcm::run(msg)
}

#[tauri::command]
pub async fn easy_util_for_rsa_sm2_ctrl(msg: String) -> String {
    services::convert_rsa_sm2::run(msg)
}

#[tauri::command]
pub async fn easy_util_for_hash_sm3_ctrl(msg: String) -> String {
    services::convert_hash_sm3::run(msg)
}

#[tauri::command]
pub async fn easy_util_for_aes_sm4_ctrl(msg: String) -> String {
    services::convert_aes_sm4::run(msg)
}

#[tauri::command]
pub async fn easy_util_for_random_id_ctrl(msg: String) -> String {
    let payload = msg_unpack!(&msg, EasyUtilForRandomIdReq).expect("解析失败");
    let result = utils::random::get_random_id(payload.len);
    msg_echo!(result, 1)
}

#[tauri::command]
pub fn easy_util_for_open_folder_ctl(msg: String) {
    let Ok(payload) = msg_unpack!(&msg, EasyUtilForOpenFolderReq) else {
        return;
    };
    let Ok(canonical) = std::path::Path::new(payload.path.trim()).canonicalize() else {
        return;
    };

    #[cfg(target_os = "windows")]
    {
        let _ = Command::new("explorer")
            .arg("/select,")
            .arg(&canonical)
            .spawn();
    }

    #[cfg(target_os = "macos")]
    {
        let _ = Command::new("/usr/bin/open")
            .arg("-R")
            .arg(&canonical)
            .spawn();
    }
}

#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
unsafe fn write_png_bytes_to_pasteboard(pasteboard: cocoa::base::id, png_bytes: &[u8]) -> Result<(), String> {
    use cocoa::appkit::NSPasteboard;
    use cocoa::base::{id, nil, BOOL, NO};
    use cocoa::foundation::{NSAutoreleasePool, NSString};
    use objc::{class, msg_send, sel, sel_impl};

    let ns_data: id = msg_send![
        class!(NSData),
        dataWithBytes: png_bytes.as_ptr() as *const std::ffi::c_void
        length: png_bytes.len()
    ];
    if ns_data == nil {
        return Err(crate::tr!("创建 NSData 失败", "建立 NSData 失敗", "Failed to create NSData").to_string());
    }

    let png_type: id = NSString::alloc(nil).init_str("public.png").autorelease();
    let tiff_type: id = NSString::alloc(nil).init_str("public.tiff").autorelease();

    pasteboard.clearContents();
    let png_ok: BOOL = msg_send![pasteboard, setData: ns_data forType: png_type];

    // 同步写入 TIFF 表示（兼容 Apple 预览/备忘录/Keynote/Pages），严禁写入任何 string/url 类型防止粘贴出 blob 地址
    let ns_image: id = msg_send![class!(NSImage), alloc];
    let ns_image: id = msg_send![ns_image, initWithData: ns_data];
    let mut tiff_ok: BOOL = NO;
    if ns_image != nil {
        let tiff_data: id = msg_send![ns_image, TIFFRepresentation];
        if tiff_data != nil {
            tiff_ok = msg_send![pasteboard, setData: tiff_data forType: tiff_type];
        }
        let _: () = msg_send![ns_image, release];
    }

    if png_ok == NO && tiff_ok == NO {
        return Err(crate::tr!("写入系统剪贴板失败", "寫入系統剪貼簿失敗", "Failed to write to system clipboard").to_string());
    }
    Ok(())
}

#[tauri::command]
pub async fn easy_util_copy_image_ctrl(msg: String) -> String {
    let payload = match msg_unpack!(&msg, EasyUtilCopyImageReq) {
        Ok(p) => p,
        Err(_) => return msg_echo!(crate::tr!("参数解析失败", "參數解析失敗", "Failed to parse parameters"), 0),
    };

    let raw_b64 = payload
        .base64
        .split_once(',')
        .map(|(_, rest)| rest)
        .unwrap_or(&payload.base64)
        .trim();

    let decoded = match base64::engine::general_purpose::STANDARD.decode(raw_b64) {
        Ok(bytes) if !bytes.is_empty() => bytes,
        _ => return msg_echo!(crate::tr!("图片数据解码失败", "圖片資料解碼失敗", "Failed to decode image data"), 0),
    };

    // 确保写入的是标准 PNG 字节（前端已做兜底转换，若收到 JPEG/WebP/GIF 等则在此安全转码为 PNG）
    let png_bytes = if decoded.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        decoded
    } else {
        match image::load_from_memory(&decoded) {
            Ok(img) => {
                let mut cursor = std::io::Cursor::new(Vec::new());
                if img.write_to(&mut cursor, image::ImageFormat::Png).is_ok() {
                    cursor.into_inner()
                } else {
                    decoded
                }
            }
            Err(_) => decoded,
        }
    };

    #[cfg(target_os = "macos")]
    {
        use cocoa::appkit::NSPasteboard;
        use cocoa::base::nil;
        use cocoa::foundation::NSAutoreleasePool;

        let res = unsafe {
            let pool = NSAutoreleasePool::new(nil);
            let pb = NSPasteboard::generalPasteboard(nil);
            let r = write_png_bytes_to_pasteboard(pb, &png_bytes);
            pool.drain();
            r
        };

        return match res {
            Ok(()) => msg_echo!(true, 1),
            Err(err) => msg_echo!(err, 0),
        };
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = png_bytes;
        msg_echo!(crate::tr!("当前平台不支持", "目前平台不支援", "Not supported on this platform"), 0)
    }
}

#[cfg(all(test, target_os = "macos"))]
#[allow(unexpected_cfgs)]
mod copy_image_tests {
    use super::write_png_bytes_to_pasteboard;
    use cocoa::appkit::{NSPasteboard, NSPasteboardTypeString};
    use cocoa::base::{id, nil};
    use cocoa::foundation::{NSAutoreleasePool, NSString};
    use objc::{class, msg_send, sel, sel_impl};

    #[test]
    fn copy_image_pasteboard_writes_png_and_tiff_without_text_or_url() {
        // 最小合法 2x2 红色 PNG
        let img = image::RgbaImage::from_pixel(2, 2, image::Rgba([220, 60, 40, 255]));
        let mut buf = std::io::Cursor::new(Vec::new());
        image::DynamicImage::ImageRgba8(img)
            .write_to(&mut buf, image::ImageFormat::Png)
            .expect("encode png");
        let png_bytes = buf.into_inner();

        unsafe {
            let pool = NSAutoreleasePool::new(nil);
            let pb: id = msg_send![class!(NSPasteboard), pasteboardWithUniqueName];
            assert!(pb != nil);

            // 先污染剪贴板写入旧的 blob 文本，确保 clearContents 彻底清除
            let old_text: id = NSString::alloc(nil)
                .init_str("blob:tauri://localhost/old-stale-url")
                .autorelease();
            pb.setString_forType(old_text, NSPasteboardTypeString);

            write_png_bytes_to_pasteboard(pb, &png_bytes).expect("write image");

            let png_type: id = NSString::alloc(nil).init_str("public.png").autorelease();
            let tiff_type: id = NSString::alloc(nil).init_str("public.tiff").autorelease();
            let url_type: id = NSString::alloc(nil).init_str("public.url").autorelease();

            let read_png: id = msg_send![pb, dataForType: png_type];
            let read_tiff: id = msg_send![pb, dataForType: tiff_type];
            let read_str: id = pb.stringForType(NSPasteboardTypeString);
            let read_url: id = pb.stringForType(url_type);

            assert!(read_png != nil, "public.png must be present");
            let png_len: usize = msg_send![read_png, length];
            assert_eq!(png_len, png_bytes.len());
            assert!(read_tiff != nil, "public.tiff must be present");
            assert!(read_str == nil, "public.utf8-plain-text must be absent");
            assert!(read_url == nil, "public.url must be absent");

            let _: () = msg_send![pb, releaseGlobally];
            pool.drain();
        }
    }
}
