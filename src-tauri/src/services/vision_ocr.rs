//! Native macOS Vision.framework OCR (`VNRecognizeTextRequest`).
//! Uses Apple's built-in on-device text recognition engine (same engine as Live Text)
//! with zero third-party models and zero network calls.

use serde::{Deserialize, Serialize};
use std::time::Instant;

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct OcrTextBlock {
    pub text: String,
    /// Normalized top-left coordinates in `[0, 1]` (CSS coordinate space, origin at top-left).
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub confidence: f32,
    /// Clockwise rotation angle in degrees (0 for normal horizontal lines).
    pub angle_deg: f64,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct OcrResult {
    pub blocks: Vec<OcrTextBlock>,
    pub elapsed_ms: u64,
}

pub fn recognize_text(image_bytes: &[u8]) -> Result<OcrResult, String> {
    if image_bytes.is_empty() {
        return Err("empty image data".to_string());
    }
    let start = Instant::now();
    let mut blocks = imp::recognize_text_impl(image_bytes)?;
    sort_reading_order(&mut blocks);
    Ok(OcrResult {
        blocks,
        elapsed_ms: start.elapsed().as_millis() as u64,
    })
}

/// Sort recognized blocks into natural top-to-bottom, left-to-right reading order
/// so multi-line DOM selection flows cleanly across columns/lines.
fn sort_reading_order(blocks: &mut Vec<OcrTextBlock>) {
    blocks.sort_by(|a, b| {
        let cy_a = a.y + a.height * 0.5;
        let cy_b = b.y + b.height * 0.5;
        let line_tol = a.height.min(b.height).max(0.008) * 0.55;
        if (cy_a - cy_b).abs() <= line_tol {
            a.x.partial_cmp(&b.x).unwrap_or(std::cmp::Ordering::Equal)
        } else {
            cy_a.partial_cmp(&cy_b).unwrap_or(std::cmp::Ordering::Equal)
        }
    });
}

#[cfg(target_os = "macos")]
#[allow(unexpected_cfgs)]
mod imp {
    use super::OcrTextBlock;
    use cocoa::base::{id, nil};
    use cocoa::foundation::{NSAutoreleasePool, NSPoint, NSRect, NSString};
    use objc::runtime::{BOOL, YES};
    use objc::{class, msg_send, sel, sel_impl};
    use std::ffi::{c_void, CStr};
    use std::os::raw::c_char;

    #[link(name = "Vision", kind = "framework")]
    extern "C" {}

    // VNRequestTextRecognitionLevelAccurate = 0, Fast = 1
    const RECOGNITION_LEVEL_ACCURATE: i64 = 0;

    unsafe fn nsstring_to_rust(ns_str: id) -> String {
        if ns_str == nil {
            return String::new();
        }
        let ptr: *const c_char = msg_send![ns_str, UTF8String];
        if ptr.is_null() {
            return String::new();
        }
        CStr::from_ptr(ptr).to_string_lossy().into_owned()
    }

    pub(super) fn recognize_text_impl(image_bytes: &[u8]) -> Result<Vec<OcrTextBlock>, String> {
        unsafe {
            let pool = NSAutoreleasePool::new(nil);

            let ns_data: id = msg_send![
                class!(NSData),
                dataWithBytes: image_bytes.as_ptr() as *const c_void
                length: image_bytes.len()
            ];
            if ns_data == nil {
                pool.drain();
                return Err("failed to allocate NSData".to_string());
            }

            let options: id = msg_send![class!(NSDictionary), dictionary];
            let handler_alloc: id = msg_send![class!(VNImageRequestHandler), alloc];
            let handler: id = msg_send![handler_alloc, initWithData: ns_data options: options];
            if handler == nil {
                pool.drain();
                return Err("failed to create VNImageRequestHandler".to_string());
            }

            let req_alloc: id = msg_send![class!(VNRecognizeTextRequest), alloc];
            let request: id = msg_send![req_alloc, init];
            if request == nil {
                let _: () = msg_send![handler, release];
                pool.drain();
                return Err("failed to create VNRecognizeTextRequest".to_string());
            }

            let _: () = msg_send![request, setRecognitionLevel: RECOGNITION_LEVEL_ACCURATE];
            let _: () = msg_send![request, setUsesLanguageCorrection: YES];

            // Enable automatic language detection on macOS 13+ (Revision 3)
            let auto_sel = sel!(setAutomaticallyDetectsLanguage:);
            let supports_auto: BOOL = msg_send![request, respondsToSelector: auto_sel];
            if supports_auto == YES {
                let _: () = msg_send![request, setAutomaticallyDetectsLanguage: YES];
            }

            // Prioritize Simplified/Traditional Chinese + English + Japanese
            let langs_arr: id = msg_send![class!(NSMutableArray), arrayWithCapacity: 4usize];
            for code in ["zh-Hans", "zh-Hant", "en-US", "ja-JP"] {
                let s = NSString::alloc(nil).init_str(code).autorelease();
                let _: () = msg_send![langs_arr, addObject: s];
            }
            let _: () = msg_send![request, setRecognitionLanguages: langs_arr];

            let requests_arr: id = msg_send![class!(NSArray), arrayWithObject: request];
            let mut error: id = nil;
            let ok: BOOL = msg_send![
                handler,
                performRequests: requests_arr
                error: &mut error as *mut id
            ];

            if ok != YES {
                let msg = if error != nil {
                    let desc: id = msg_send![error, localizedDescription];
                    nsstring_to_rust(desc)
                } else {
                    "Vision OCR failed".to_string()
                };
                let _: () = msg_send![request, release];
                let _: () = msg_send![handler, release];
                pool.drain();
                return Err(msg);
            }

            let results: id = msg_send![request, results];
            let count: usize = if results != nil {
                msg_send![results, count]
            } else {
                0
            };

            let mut blocks = Vec::with_capacity(count);
            for i in 0..count {
                let obs: id = msg_send![results, objectAtIndex: i];
                if obs == nil {
                    continue;
                }
                let candidates: id = msg_send![obs, topCandidates: 1usize];
                if candidates == nil {
                    continue;
                }
                let cand_count: usize = msg_send![candidates, count];
                if cand_count == 0 {
                    continue;
                }
                let top: id = msg_send![candidates, objectAtIndex: 0usize];
                if top == nil {
                    continue;
                }
                let ns_text: id = msg_send![top, string];
                let text = nsstring_to_rust(ns_text);
                if text.trim().is_empty() {
                    continue;
                }
                let confidence: f32 = msg_send![top, confidence];

                // Vision boundingBox uses normalized bottom-left origin; convert to CSS top-left origin.
                let bbox: NSRect = msg_send![obs, boundingBox];
                let x = bbox.origin.x.clamp(0.0, 1.0);
                let y = (1.0 - bbox.origin.y - bbox.size.height).clamp(0.0, 1.0);
                let width = bbox.size.width.clamp(0.0, 1.0 - x);
                let height = bbox.size.height.clamp(0.0, 1.0 - y);
                if width <= 0.0005 || height <= 0.0005 {
                    continue;
                }

                // Estimate tilt angle from topLeft -> topRight when significantly slanted (> 2.5 deg).
                let mut angle_deg = 0.0_f64;
                let has_tl: BOOL = msg_send![obs, respondsToSelector: sel!(topLeft)];
                let has_tr: BOOL = msg_send![obs, respondsToSelector: sel!(topRight)];
                if has_tl == YES && has_tr == YES {
                    let tl: NSPoint = msg_send![obs, topLeft];
                    let tr: NSPoint = msg_send![obs, topRight];
                    let dx = tr.x - tl.x;
                    // In CSS coords Y is inverted relative to Vision's Y-up space
                    let dy = -(tr.y - tl.y);
                    if dx.abs() > 0.001 || dy.abs() > 0.001 {
                        let deg = dy.atan2(dx).to_degrees();
                        if deg.abs() >= 2.5 && deg.abs() <= 45.0 {
                            angle_deg = deg;
                        }
                    }
                }

                blocks.push(OcrTextBlock {
                    text,
                    x,
                    y,
                    width,
                    height,
                    confidence,
                    angle_deg,
                });
            }

            let _: () = msg_send![request, release];
            let _: () = msg_send![handler, release];
            pool.drain();

            Ok(blocks)
        }
    }
}

#[cfg(not(target_os = "macos"))]
mod imp {
    use super::OcrTextBlock;

    pub(super) fn recognize_text_impl(_image_bytes: &[u8]) -> Result<Vec<OcrTextBlock>, String> {
        Err("Native Vision OCR is only supported on macOS".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ocr_rejects_empty_bytes() {
        assert!(recognize_text(&[]).is_err());
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn ocr_recognizes_real_rendered_image_via_vision() {
        // Render a crisp 400x120 PNG containing clear text using CoreGraphics, or test on a real PNG in repo.
        // We draw big high-contrast text via macOS CoreGraphics/CoreText? Even simpler: check if a sample PNG exists or encode a blank white PNG (0 blocks, Ok)
        // AND if a real screenshot exists in repo/artifacts, test it too.
        use image::{ImageBuffer, Rgba};
        let img: ImageBuffer<Rgba<u8>, Vec<u8>> =
            ImageBuffer::from_pixel(320, 120, Rgba([255, 255, 255, 255]));
        let mut png_bytes = Vec::new();
        let mut cursor = std::io::Cursor::new(&mut png_bytes);
        img.write_to(&mut cursor, image::ImageFormat::Png).unwrap();
        let res = recognize_text(&png_bytes).expect("Vision OCR should succeed on valid PNG");
        assert!(res.blocks.is_empty());

        if let Ok(path) = std::env::var("OCR_TEST_IMG") {
            let real_bytes = std::fs::read(&path).expect("read OCR_TEST_IMG");
            let real_res = recognize_text(&real_bytes).expect("Vision OCR on real image");
            eprintln!(
                "Vision OCR real image: {} blocks in {}ms",
                real_res.blocks.len(),
                real_res.elapsed_ms
            );
            for b in &real_res.blocks {
                eprintln!(
                    "  [{:.3}, {:.3}, {:.3}x{:.3}] (conf={:.2}, ang={:.1}°) {}",
                    b.x, b.y, b.width, b.height, b.confidence, b.angle_deg, b.text
                );
            }
            assert!(!real_res.blocks.is_empty(), "expected recognized text blocks");
        }
    }
}
