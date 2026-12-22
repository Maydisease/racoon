//! Generic Zero-Knowledge mTLS WebSocket Transport for Racoon Collab Framework (RCF v1).
//!
//! Module-agnostic: serves Note, Whiteboard, Bookmark, Vault, or any future `<module>:<entity_id>` room.
//! Uses `reqwest` HTTP/1.1 Upgrade over rustls + Desktop mTLS client certificate (with automatic macOS
//! system proxy support) and a compact, RFC 6455 compliant binary WebSocket framer.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine as _;
use lazy_static::lazy_static;
use rand::RngCore;
use reqwest::{Client, Identity, StatusCode};
use serde::Serialize;
use sha1::{Digest as _, Sha1};
use tauri::{AppHandle, Manager};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::sync::{mpsc, watch};
use zeroize::Zeroizing;

use super::{crypto, desktop_client_identity, load_stored_config};

pub const EVENT_COLLAB_FRAME: &str = "CLOUD_COLLAB_FRAME";
pub const EVENT_COLLAB_STATE: &str = "CLOUD_COLLAB_STATE";

const WS_GUID: &str = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_WS_FRAME_BYTES: usize = 2 * 1024 * 1024; // 2 MiB safety cap

#[derive(Clone, Serialize)]
pub struct CollabContextInfo {
    pub available: bool,
    pub endpoint_url: String,
    pub device_name: String,
    pub device_kind: String,
    pub collab_key_b64: Option<String>,
}

#[derive(Clone, Serialize)]
struct CollabFrameEvent {
    room_id: String,
    data_b64: String,
}

#[derive(Clone, Serialize)]
struct CollabStateEvent {
    room_id: String,
    state: String,
    error: Option<String>,
}

struct RoomHandle {
    tx: mpsc::UnboundedSender<Vec<u8>>,
    stop_tx: watch::Sender<bool>,
}

lazy_static! {
    static ref ACTIVE_ROOMS: Mutex<HashMap<String, RoomHandle>> = Mutex::new(HashMap::new());
}

fn validate_room_id(room_id: &str) -> Result<String, String> {
    let trimmed = room_id.trim();
    let Some((module, entity)) = trimmed.split_once(':') else {
        return Err(crate::tr!(
            "无效的协同房间 ID（格式需为 module:entity_id）",
            "無效的協同房間 ID（格式須為 module:entity_id）",
            "Invalid collaboration room ID (expected format: module:entity_id)"
        )
        .to_string());
    };
    let ok_mod = !module.is_empty()
        && module.len() <= 32
        && module
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_' || b == b'-');
    let ok_ent = !entity.is_empty()
        && entity.len() <= 128
        && entity
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'));
    if !ok_mod || !ok_ent {
        return Err(crate::tr!(
            "协同房间 ID 包含非法字符",
            "協同房間 ID 包含非法字元",
            "Collaboration room ID contains invalid characters"
        )
        .to_string());
    }
    Ok(trimmed.to_string())
}

/// Returns collaboration availability, local device identity, and the scoped HKDF `racoon-collab-v1` key.
pub fn get_collab_context() -> CollabContextInfo {
    let cfg = load_stored_config();
    let ident = desktop_client_identity();
    let configured = cfg.enabled && !cfg.endpoint_url.trim().is_empty() && cfg.sync_initialized;
    if !configured {
        return CollabContextInfo {
            available: false,
            endpoint_url: String::new(),
            device_name: ident.name.clone(),
            device_kind: "desktop".to_string(),
            collab_key_b64: None,
        };
    }

    let key_b64 = (|| -> Option<String> {
        let smk_vec = Zeroizing::new(BASE64.decode(cfg.sync_master_key_b64.trim()).ok()?);
        let salt = BASE64.decode(cfg.sync_salt_b64.trim()).ok()?;
        if smk_vec.len() != 32 || salt.is_empty() {
            return None;
        }
        let mut smk = Zeroizing::new([0u8; 32]);
        smk.copy_from_slice(&smk_vec);
        let collab_key = crypto::derive_collab_key(&smk, &salt);
        Some(BASE64.encode(&*collab_key))
    })();

    CollabContextInfo {
        available: key_b64.is_some() && !cfg.sync_auth_proof_hex.trim().is_empty(),
        endpoint_url: cfg.endpoint_url.trim().trim_end_matches('/').to_string(),
        device_name: ident.name.clone(),
        device_kind: "desktop".to_string(),
        collab_key_b64: key_b64,
    }
}

fn build_ws_http1_client(user_agent: &str) -> Result<Client, String> {
    let cfg = load_stored_config();
    if let Some(pem_b64) = cfg.mtls_desktop_pem_b64.as_deref() {
        if !pem_b64.trim().is_empty() {
            if let Ok(pem_bytes) = BASE64.decode(pem_b64.trim()) {
                if let Ok(identity) = Identity::from_pem(&pem_bytes) {
                    if let Ok(client) = Client::builder()
                        .use_rustls_tls()
                        .http1_only()
                        .connect_timeout(Duration::from_secs(15))
                        .user_agent(user_agent)
                        .identity(identity)
                        .build()
                    {
                        return Ok(client);
                    }
                }
            }
        }
    }

    Client::builder()
        .http1_only()
        .connect_timeout(Duration::from_secs(15))
        .user_agent(user_agent)
        .build()
        .map_err(|e| {
            crate::tr_fmt!(
                "初始化协同 WebSocket 客户端失败: {}",
                "初始化協同 WebSocket 用戶端失敗: {}",
                "Failed to initialize collaboration WebSocket client: {}",
                e
            )
        })
}

fn compute_ws_accept(sec_key: &str) -> String {
    let mut sha = Sha1::new();
    sha.update(sec_key.as_bytes());
    sha.update(WS_GUID.as_bytes());
    BASE64.encode(sha.finalize())
}

fn encode_client_ws_frame(opcode: u8, payload: &[u8]) -> Vec<u8> {
    let len = payload.len();
    let header_extra = if len <= 125 {
        0
    } else if len <= 65535 {
        2
    } else {
        8
    };
    let mut out = Vec::with_capacity(2 + header_extra + 4 + len);
    out.push(0x80 | (opcode & 0x0f)); // FIN = 1
    if len <= 125 {
        out.push(0x80 | (len as u8));
    } else if len <= 65535 {
        out.push(0x80 | 126);
        out.extend_from_slice(&(len as u16).to_be_bytes());
    } else {
        out.push(0x80 | 127);
        out.extend_from_slice(&(len as u64).to_be_bytes());
    }
    let mut mask = [0u8; 4];
    rand::thread_rng().fill_bytes(&mut mask);
    out.extend_from_slice(&mask);
    for (i, &b) in payload.iter().enumerate() {
        out.push(b ^ mask[i & 3]);
    }
    out
}

enum WsInbound {
    Binary(Vec<u8>),
    Ping(Vec<u8>),
    Pong,
    Close,
}

async fn read_ws_frame<R: AsyncRead + Unpin>(reader: &mut R) -> Result<(bool, u8, Vec<u8>), String> {
    let mut hdr = [0u8; 2];
    reader.read_exact(&mut hdr).await.map_err(|e| {
        crate::tr_fmt!(
            "读取 WebSocket 帧头失败: {}",
            "讀取 WebSocket 訊框標頭失敗: {}",
            "Failed to read WebSocket frame header: {}",
            e
        )
    })?;
    let fin = (hdr[0] & 0x80) != 0;
    let opcode = hdr[0] & 0x0f;
    let masked = (hdr[1] & 0x80) != 0;
    let mut len = (hdr[1] & 0x7f) as usize;
    if len == 126 {
        let mut ext = [0u8; 2];
        reader.read_exact(&mut ext).await.map_err(|e| {
            crate::tr_fmt!(
                "读取 WebSocket 长度失败: {}",
                "讀取 WebSocket 長度失敗: {}",
                "Failed to read WebSocket frame length: {}",
                e
            )
        })?;
        len = u16::from_be_bytes(ext) as usize;
    } else if len == 127 {
        let mut ext = [0u8; 8];
        reader.read_exact(&mut ext).await.map_err(|e| {
            crate::tr_fmt!(
                "读取 WebSocket 扩展长度失败: {}",
                "讀取 WebSocket 擴充長度失敗: {}",
                "Failed to read WebSocket extended length: {}",
                e
            )
        })?;
        let raw = u64::from_be_bytes(ext);
        if raw > MAX_WS_FRAME_BYTES as u64 {
            return Err(crate::tr!(
                "WebSocket 帧超出最大限制",
                "WebSocket 訊框超出最大限制",
                "WebSocket frame exceeds maximum size limit"
            )
            .to_string());
        }
        len = raw as usize;
    }
    if len > MAX_WS_FRAME_BYTES {
        return Err(crate::tr!(
            "WebSocket 帧超出最大限制",
            "WebSocket 訊框超出最大限制",
            "WebSocket frame exceeds maximum size limit"
        )
        .to_string());
    }
    let mut mask = [0u8; 4];
    if masked {
        reader.read_exact(&mut mask).await.map_err(|e| {
            crate::tr_fmt!(
                "读取 WebSocket 掩码失败: {}",
                "讀取 WebSocket 遮罩失敗: {}",
                "Failed to read WebSocket mask: {}",
                e
            )
        })?;
    }
    let mut payload = vec![0u8; len];
    if len > 0 {
        reader.read_exact(&mut payload).await.map_err(|e| {
            crate::tr_fmt!(
                "读取 WebSocket 负载失败: {}",
                "讀取 WebSocket 負載失敗: {}",
                "Failed to read WebSocket payload: {}",
                e
            )
        })?;
        if masked {
            for (i, b) in payload.iter_mut().enumerate() {
                *b ^= mask[i & 3];
            }
        }
    }
    Ok((fin, opcode, payload))
}

async fn read_ws_message<R: AsyncRead + Unpin>(reader: &mut R) -> Result<WsInbound, String> {
    let mut frag_buf: Option<Vec<u8>> = None;
    loop {
        let (fin, opcode, payload) = read_ws_frame(reader).await?;
        match opcode {
            0x8 => return Ok(WsInbound::Close),
            0x9 => return Ok(WsInbound::Ping(payload)),
            0xA => return Ok(WsInbound::Pong),
            0x1 | 0x2 => {
                if fin {
                    return Ok(WsInbound::Binary(payload));
                }
                frag_buf = Some(payload);
            }
            0x0 => {
                if let Some(ref mut buf) = frag_buf {
                    if buf.len() + payload.len() > MAX_WS_FRAME_BYTES {
                        return Err(crate::tr!(
                            "分片消息过大",
                            "分片訊息過大",
                            "Fragmented message is too large"
                        )
                        .to_string());
                    }
                    buf.extend_from_slice(&payload);
                    if fin {
                        return Ok(WsInbound::Binary(frag_buf.take().unwrap_or_default()));
                    }
                }
            }
            _ => {}
        }
    }
}

async fn write_ws_frame<W: AsyncWrite + Unpin>(
    writer: &mut W,
    opcode: u8,
    payload: &[u8],
) -> Result<(), String> {
    let frame = encode_client_ws_frame(opcode, payload);
    writer.write_all(&frame).await.map_err(|e| {
        crate::tr_fmt!(
            "发送 WebSocket 帧失败: {}",
            "傳送 WebSocket 訊框失敗: {}",
            "Failed to send WebSocket frame: {}",
            e
        )
    })?;
    writer.flush().await.map_err(|e| {
        crate::tr_fmt!(
            "刷新 WebSocket 缓冲失败: {}",
            "重新整理 WebSocket 緩衝失敗: {}",
            "Failed to flush WebSocket buffer: {}",
            e
        )
    })
}

fn emit_state(app: &AppHandle, room_id: &str, state: &str, error: Option<String>) {
    let _ = app.emit_all(
        EVENT_COLLAB_STATE,
        CollabStateEvent {
            room_id: room_id.to_string(),
            state: state.to_string(),
            error,
        },
    );
}

fn emit_frame(app: &AppHandle, room_id: &str, bytes: &[u8]) {
    let _ = app.emit_all(
        EVENT_COLLAB_FRAME,
        CollabFrameEvent {
            room_id: room_id.to_string(),
            data_b64: BASE64.encode(bytes),
        },
    );
}

async fn connect_ws_once(
    endpoint_base: &str,
    auth_proof: &str,
    room_id: &str,
    peer_id: &str,
) -> Result<reqwest::Upgraded, (bool, String)> {
    let ident = desktop_client_identity();
    let client = build_ws_http1_client(&ident.user_agent).map_err(|e| (false, e))?;

    let mut key_bytes = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut key_bytes);
    let sec_key = BASE64.encode(key_bytes);
    let expected_accept = compute_ws_accept(&sec_key);

    let encoded_room: String = form_urlencoded::byte_serialize(room_id.as_bytes()).collect();
    let encoded_peer: String = form_urlencoded::byte_serialize(peer_id.as_bytes()).collect();
    let url = format!("{endpoint_base}/api/collab/room/{encoded_room}?peer={encoded_peer}");

    let resp = client
        .get(&url)
        .bearer_auth(auth_proof)
        .header("Connection", "Upgrade")
        .header("Upgrade", "websocket")
        .header("Sec-WebSocket-Version", "13")
        .header("Sec-WebSocket-Key", &sec_key)
        .header("X-Racoon-Client-Kind", "desktop")
        .header("X-Racoon-Task", "desktop:collab_ws")
        .send()
        .await
        .map_err(|e| {
            (
                false,
                crate::tr_fmt!(
                    "连接协同房间失败: {}",
                    "連線協同房間失敗: {}",
                    "Failed to connect to collaboration room: {}",
                    e
                ),
            )
        })?;

    let status = resp.status();
    if status != StatusCode::SWITCHING_PROTOCOLS {
        let fatal = matches!(
            status,
            StatusCode::UNAUTHORIZED
                | StatusCode::FORBIDDEN
                | StatusCode::NOT_FOUND
                | StatusCode::NOT_IMPLEMENTED
                | StatusCode::CONFLICT
        );
        let body = resp.text().await.unwrap_or_default();
        return Err((
            fatal,
            crate::tr_fmt!(
                "协同握手被拒绝 (HTTP {}): {}",
                "協同交握遭到拒絕 (HTTP {}): {}",
                "Collaboration handshake rejected (HTTP {}): {}",
                status.as_u16(),
                body.chars().take(120).collect::<String>()
            ),
        ));
    }

    let accept_ok = resp
        .headers()
        .get("sec-websocket-accept")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.trim() == expected_accept);
    if !accept_ok {
        return Err((
            false,
            crate::tr!(
                "WebSocket 握手校验码不匹配",
                "WebSocket 交握驗證碼不符",
                "WebSocket handshake accept key mismatch"
            )
            .to_string(),
        ));
    }

    resp.upgrade().await.map_err(|e| {
        (
            false,
            crate::tr_fmt!(
                "WebSocket 协议升级失败: {}",
                "WebSocket 通訊協定升級失敗: {}",
                "WebSocket protocol upgrade failed: {}",
                e
            ),
        )
    })
}

pub fn join_room(app: AppHandle, room_id_raw: String, peer_id: String) -> Result<(), String> {
    let room_id = validate_room_id(&room_id_raw)?;
    let cfg = load_stored_config();
    let endpoint_base = cfg.endpoint_url.trim().trim_end_matches('/').to_string();
    let auth_proof = Zeroizing::new(cfg.sync_auth_proof_hex.trim().to_string());
    if !cfg.enabled || endpoint_base.is_empty() || !cfg.sync_initialized || auth_proof.is_empty() {
        return Err(crate::tr!(
            "云端同步未开启，无法开启实时协同",
            "雲端同步未開啟，無法啟動即時協同",
            "Cloud sync is disabled; unable to start real-time collaboration"
        )
        .to_string());
    }
    #[cfg(not(test))]
    if !endpoint_base.starts_with("https://") {
        return Err(crate::tr!(
            "实时协同必须使用 https:// 加密连接",
            "即時協同必須使用 https:// 加密連線",
            "Real-time collaboration requires an https:// encrypted connection"
        )
        .to_string());
    }

    // Stop any previous session for the same room before opening a fresh one
    leave_room(&room_id);

    let (tx, mut rx) = mpsc::unbounded_channel::<Vec<u8>>();
    let (stop_tx, mut stop_rx) = watch::channel(false);

    {
        let mut map = ACTIVE_ROOMS.lock().unwrap();
        map.insert(
            room_id.clone(),
            RoomHandle {
                tx,
                stop_tx,
            },
        );
    }

    let clean_peer: String = peer_id
        .trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
        .take(64)
        .collect();
    let peer_final = if clean_peer.is_empty() {
        format!("desktop-{}", &uuid::Uuid::new_v4().to_string()[..8])
    } else {
        clean_peer
    };

    let room_for_task = room_id.clone();
    tauri::async_runtime::spawn(async move {
        let mut attempts: u32 = 0;
        let mut pending_queue: Vec<Vec<u8>> = Vec::new();

        loop {
            if *stop_rx.borrow() {
                break;
            }
            emit_state(
                &app,
                &room_for_task,
                if attempts == 0 { "connecting" } else { "reconnecting" },
                None,
            );

            match connect_ws_once(&endpoint_base, &auth_proof, &room_for_task, &peer_final).await {
                Ok(upgraded) => {
                    attempts = 0;
                    emit_state(&app, &room_for_task, "connected", None);
                    let (mut reader, mut writer) = tokio::io::split(upgraded);
                    let mut ping_interval = tokio::time::interval(Duration::from_secs(25));
                    ping_interval.tick().await;

                    // Flush any frames queued while connecting
                    let mut write_failed = false;
                    for queued in pending_queue.drain(..) {
                        if write_ws_frame(&mut writer, 0x2, &queued).await.is_err() {
                            write_failed = true;
                            break;
                        }
                    }

                    if !write_failed {
                        loop {
                            tokio::select! {
                                _ = stop_rx.changed() => {
                                    if *stop_rx.borrow() {
                                        let _ = write_ws_frame(&mut writer, 0x8, &[]).await;
                                        break;
                                    }
                                }
                                maybe_out = rx.recv() => {
                                    match maybe_out {
                                        Some(bytes) => {
                                            if write_ws_frame(&mut writer, 0x2, &bytes).await.is_err() {
                                                break;
                                            }
                                        }
                                        None => {
                                            let _ = write_ws_frame(&mut writer, 0x8, &[]).await;
                                            break;
                                        }
                                    }
                                }
                                _ = ping_interval.tick() => {
                                    if write_ws_frame(&mut writer, 0x9, b"rc").await.is_err() {
                                        break;
                                    }
                                }
                                inbound = read_ws_message(&mut reader) => {
                                    match inbound {
                                        Ok(WsInbound::Binary(bytes)) => {
                                            emit_frame(&app, &room_for_task, &bytes);
                                        }
                                        Ok(WsInbound::Ping(p)) => {
                                            if write_ws_frame(&mut writer, 0xA, &p).await.is_err() {
                                                break;
                                            }
                                        }
                                        Ok(WsInbound::Pong) => {}
                                        Ok(WsInbound::Close) | Err(_) => {
                                            break;
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                Err((fatal, msg)) => {
                    if fatal {
                        emit_state(&app, &room_for_task, "closed", Some(msg));
                        break;
                    }
                    emit_state(&app, &room_for_task, "reconnecting", Some(msg));
                }
            }

            if *stop_rx.borrow() {
                break;
            }
            // Drain incoming outbound sends into short bounded buffer while waiting to reconnect
            let delay_ms = (700u64.saturating_mul(1u64 << attempts.min(4))).min(10_000);
            attempts = attempts.saturating_add(1);
            let sleep = tokio::time::sleep(Duration::from_millis(delay_ms));
            tokio::pin!(sleep);
            loop {
                tokio::select! {
                    _ = &mut sleep => break,
                    _ = stop_rx.changed() => {
                        if *stop_rx.borrow() {
                            break;
                        }
                    }
                    maybe_out = rx.recv() => {
                        if let Some(bytes) = maybe_out {
                            if pending_queue.len() < 120 {
                                pending_queue.push(bytes);
                            }
                        } else {
                            break;
                        }
                    }
                }
            }
        }

        emit_state(&app, &room_for_task, "closed", None);
        let mut map = ACTIVE_ROOMS.lock().unwrap();
        if let Some(cur) = map.get(&room_for_task) {
            if *cur.stop_tx.borrow() {
                map.remove(&room_for_task);
            }
        }
    });

    Ok(())
}

pub fn send_frame(room_id: &str, data_b64: &str) -> Result<(), String> {
    let bytes = BASE64.decode(data_b64.trim()).map_err(|_| {
        crate::tr!(
            "协同帧 Base64 解码失败",
            "協同訊框 Base64 解碼失敗",
            "Failed to decode collaboration frame Base64"
        )
        .to_string()
    })?;
    if bytes.len() > MAX_WS_FRAME_BYTES {
        return Err(crate::tr!(
            "协同帧超过最大限制",
            "協同訊框超過最大限制",
            "Collaboration frame exceeds maximum size limit"
        )
        .to_string());
    }
    let map = ACTIVE_ROOMS.lock().unwrap();
    let Some(handle) = map.get(room_id.trim()) else {
        return Err(crate::tr!(
            "协同房间未连接",
            "協同房間未連線",
            "Collaboration room is not connected"
        )
        .to_string());
    };
    handle.tx.send(bytes).map_err(|_| {
        crate::tr!(
            "协同通道已关闭",
            "協同通道已關閉",
            "Collaboration channel is closed"
        )
        .to_string()
    })
}

pub fn leave_room(room_id: &str) {
    let removed = {
        let mut map = ACTIVE_ROOMS.lock().unwrap();
        map.remove(room_id.trim())
    };
    if let Some(handle) = removed {
        let _ = handle.stop_tx.send(true);
    }
}

pub fn leave_all_rooms() {
    let drained: Vec<RoomHandle> = {
        let mut map = ACTIVE_ROOMS.lock().unwrap();
        map.drain().map(|(_, v)| v).collect()
    };
    for h in drained {
        let _ = h.stop_tx.send(true);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn rfc6455_accept_key_matches_spec_vector() {
        // Official RFC 6455 Section 1.3 test vector
        assert_eq!(
            compute_ws_accept("dGhlIHNhbXBsZSBub25jZQ=="),
            "s3pPLMBiTxaQ9kYGzzhZRbK+xOo="
        );
    }

    #[test]
    fn validates_generic_module_room_ids() {
        assert!(validate_room_id("note:abc12345").is_ok());
        assert!(validate_room_id("board:flow_01").is_ok());
        assert!(validate_room_id("bookmark:space-main").is_ok());
        assert!(validate_room_id("vault:item-99").is_ok());
        assert!(validate_room_id("badroom").is_err());
        assert!(validate_room_id("note:../escape").is_err());
    }

    #[test]
    fn collab_key_is_domain_separated_from_record_and_asset_keys() {
        let smk = [0x42u8; 32];
        let salt = b"racoon-test-salt-16";
        let data = crypto::derive_data_keys(&smk, salt);
        let collab = crypto::derive_collab_key(&smk, salt);
        assert_ne!(&*collab, &*data.record_key);
        assert_ne!(&*collab, &*data.asset_key);
        assert_eq!(&*collab, &*crypto::derive_collab_key(&smk, salt));
    }

    #[tokio::test]
    async fn ws_binary_frame_round_trips_small_medium_and_large() {
        for size in [0usize, 17, 125, 126, 4096, 70_000] {
            let payload: Vec<u8> = (0..size).map(|i| (i % 251) as u8).collect();
            let encoded = encode_client_ws_frame(0x2, &payload);
            let mut cursor = Cursor::new(encoded);
            match read_ws_message(&mut cursor).await.unwrap() {
                WsInbound::Binary(decoded) => assert_eq!(decoded, payload),
                _ => panic!("expected binary frame for size {size}"),
            }
        }
    }
}
