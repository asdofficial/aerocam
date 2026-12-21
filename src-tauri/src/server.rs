use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Query, State,
    },
    http::{header, HeaderMap, HeaderValue, Method, StatusCode},
    response::{Html, IntoResponse, Json},
    routing::{get, post},
    Router,
};
use axum_server::tls_rustls::RustlsConfig;
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::{Arc, Condvar, Mutex};
use subtle::ConstantTimeEq;
use tokio::sync::watch;
use tower_http::cors::CorsLayer;

use crate::vcam_shm::VcamShm;

const ALLOWED_ORIGINS: &[&str] = &[
    "tauri://localhost",
    "https://tauri.localhost",
    "http://localhost:1420",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SdpPayload {
    pub session_id: String,
    pub sdp: String,
    pub device_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IcePayload {
    pub session_id: String,
    pub candidate: serde_json::Value,
}

#[derive(Default)]
pub struct SignalingState {
    pub active_session_id: String,
    pub pending_offer: Option<SdpPayload>,
    pub pending_answer: Option<SdpPayload>,
    pub phone_ice: VecDeque<serde_json::Value>,
    pub desktop_ice: VecDeque<serde_json::Value>,
}

struct FrameJob {
    width: u32,
    height: u32,
    fps: u32,
    rgba: Vec<u8>,
}

type FrameQueue = Arc<(Mutex<(Option<FrameJob>, bool)>, Condvar)>;

/// Single-slot overwrite queue so slow YUY2 conversion never blocks Tokio workers.
pub struct FrameWorker {
    slot: FrameQueue,
}

impl FrameWorker {
    pub fn spawn(vcam_shm: Arc<VcamShm>) -> Self {
        let slot = Arc::new((Mutex::new((None::<FrameJob>, false)), Condvar::new()));
        let slot_bg = slot.clone();
        std::thread::Builder::new()
            .name("aerocam-frame-worker".to_string())
            .spawn(move || loop {
                let job = {
                    let (lock, cv) = &*slot_bg;
                    let mut guard = match lock.lock() {
                        Ok(g) => g,
                        Err(_) => return,
                    };
                    while guard.0.is_none() && !guard.1 {
                        guard = match cv.wait(guard) {
                            Ok(g) => g,
                            Err(_) => return,
                        };
                    }
                    if guard.1 {
                        return;
                    }
                    guard.0.take()
                };
                if let Some(j) = job {
                    vcam_shm.write_rgba_frame(j.width, j.height, j.fps, &j.rgba);
                }
            })
            .ok();
        Self { slot }
    }

    pub fn submit(&self, width: u32, height: u32, fps: u32, rgba: Vec<u8>) {
        let (lock, cv) = &*self.slot;
        if let Ok(mut guard) = lock.lock() {
            if !guard.1 {
                guard.0 = Some(FrameJob {
                    width,
                    height,
                    fps,
                    rgba,
                });
                cv.notify_one();
            }
        }
    }

    pub fn stop(&self) {
        let (lock, cv) = &*self.slot;
        if let Ok(mut guard) = lock.lock() {
            guard.1 = true;
            guard.0 = None;
            cv.notify_all();
        }
    }
}

impl Drop for FrameWorker {
    fn drop(&mut self) {
        self.stop();
    }
}

pub struct AppServerState {
    pub signaling: Mutex<SignalingState>,
    pub vcam_shm: Arc<VcamShm>,
    pub frame_worker: FrameWorker,
    pub cert_pem: String,
    pub version: String,
    pub pairing_token: String,
}

#[derive(Deserialize)]
struct PollQuery {
    session: Option<String>,
    token: Option<String>,
}

#[derive(Deserialize)]
struct TokenQuery {
    token: Option<String>,
}

pub fn verify_token(expected: &str, provided: Option<&str>) -> bool {
    let Some(p) = provided else {
        return false;
    };
    if expected.is_empty() || p.len() != expected.len() {
        return false;
    }
    expected.as_bytes().ct_eq(p.as_bytes()).into()
}

pub fn is_allowed_origin(origin: Option<&str>) -> bool {
    match origin {
        None => true,
        Some(o) => ALLOWED_ORIGINS.contains(&o),
    }
}

fn extract_header_token(headers: &HeaderMap) -> Option<&str> {
    headers
        .get("x-aerocam-token")
        .and_then(|v| v.to_str().ok())
}

fn is_authorized(state: &AppServerState, headers: &HeaderMap, query_token: Option<&str>) -> bool {
    let candidate = extract_header_token(headers).or(query_token);
    verify_token(&state.pairing_token, candidate)
}

async fn mobile_index() -> Html<&'static str> {
    Html(include_str!("../mobile/index.html"))
}

async fn mobile_ca_cert(State(state): State<Arc<AppServerState>>) -> impl IntoResponse {
    (
        [
            (header::CONTENT_TYPE, "application/x-x509-ca-cert"),
            (
                header::CONTENT_DISPOSITION,
                "attachment; filename=\"aerocam-lan.crt\"",
            ),
        ],
        state.cert_pem.clone(),
    )
}

async fn api_health(State(state): State<Arc<AppServerState>>) -> Json<serde_json::Value> {
    Json(serde_json::json!({
        "ok": true,
        "app": "Aerocam",
        "version": state.version
    }))
}

async fn phone_offer(
    State(state): State<Arc<AppServerState>>,
    headers: HeaderMap,
    Query(q): Query<TokenQuery>,
    Json(payload): Json<SdpPayload>,
) -> impl IntoResponse {
    if !is_authorized(&state, &headers, q.token.as_deref()) {
        return (StatusCode::UNAUTHORIZED, Json(serde_json::json!({ "ok": false, "error": "unauthorized" })));
    }
    if payload.session_id.trim().is_empty() {
        return (StatusCode::BAD_REQUEST, Json(serde_json::json!({ "ok": false, "error": "missing session_id" })));
    }
    if let Ok(mut sig) = state.signaling.lock() {
        let is_new_session = sig.active_session_id != payload.session_id;
        sig.active_session_id = payload.session_id.clone();
        sig.pending_offer = Some(payload);
        sig.pending_answer = None;
        if is_new_session {
            sig.phone_ice.clear();
            sig.desktop_ice.clear();
        }
    }
    (StatusCode::OK, Json(serde_json::json!({ "ok": true })))
}

async fn phone_poll(
    State(state): State<Arc<AppServerState>>,
    headers: HeaderMap,
    Query(q): Query<PollQuery>,
) -> impl IntoResponse {
    if !is_authorized(&state, &headers, q.token.as_deref()) {
        return (StatusCode::UNAUTHORIZED, Json(serde_json::json!({ "error": "unauthorized" })));
    }
    let req_session = q.session.as_deref().unwrap_or("").trim();
    if req_session.is_empty() {
        return (StatusCode::BAD_REQUEST, Json(serde_json::json!({ "error": "missing session" })));
    }

    let mut answer: Option<SdpPayload> = None;
    let mut ice: Vec<serde_json::Value> = Vec::new();
    if let Ok(mut sig) = state.signaling.lock() {
        if req_session == sig.active_session_id {
            answer = sig.pending_answer.take();
            while let Some(c) = sig.desktop_ice.pop_front() {
                ice.push(c);
            }
        }
    }
    (
        StatusCode::OK,
        Json(serde_json::json!({
            "answer": answer,
            "ice": ice
        })),
    )
}

async fn phone_ice(
    State(state): State<Arc<AppServerState>>,
    headers: HeaderMap,
    Query(q): Query<TokenQuery>,
    Json(payload): Json<IcePayload>,
) -> impl IntoResponse {
    if !is_authorized(&state, &headers, q.token.as_deref()) {
        return (StatusCode::UNAUTHORIZED, Json(serde_json::json!({ "ok": false, "error": "unauthorized" })));
    }
    if let Ok(mut sig) = state.signaling.lock() {
        if !payload.session_id.is_empty() && payload.session_id == sig.active_session_id {
            sig.phone_ice.push_back(payload.candidate);
        }
    }
    (StatusCode::OK, Json(serde_json::json!({ "ok": true })))
}

async fn ipc_poll(
    State(state): State<Arc<AppServerState>>,
    headers: HeaderMap,
    Query(q): Query<TokenQuery>,
) -> impl IntoResponse {
    if !is_authorized(&state, &headers, q.token.as_deref()) {
        return (StatusCode::UNAUTHORIZED, Json(serde_json::json!({ "error": "unauthorized" })));
    }
    let mut offer: Option<SdpPayload> = None;
    let mut ice: Vec<serde_json::Value> = Vec::new();
    if let Ok(mut sig) = state.signaling.lock() {
        offer = sig.pending_offer.take();
        while let Some(c) = sig.phone_ice.pop_front() {
            ice.push(c);
        }
    }
    (
        StatusCode::OK,
        Json(serde_json::json!({
            "offer": offer,
            "ice": ice
        })),
    )
}

async fn ipc_answer(
    State(state): State<Arc<AppServerState>>,
    headers: HeaderMap,
    Query(q): Query<TokenQuery>,
    Json(payload): Json<SdpPayload>,
) -> StatusCode {
    if !is_authorized(&state, &headers, q.token.as_deref()) {
        return StatusCode::UNAUTHORIZED;
    }
    if let Ok(mut sig) = state.signaling.lock() {
        if payload.session_id == sig.active_session_id {
            sig.pending_answer = Some(payload);
        }
    }
    StatusCode::OK
}

async fn ipc_ice(
    State(state): State<Arc<AppServerState>>,
    headers: HeaderMap,
    Query(q): Query<TokenQuery>,
    Json(payload): Json<IcePayload>,
) -> StatusCode {
    if !is_authorized(&state, &headers, q.token.as_deref()) {
        return StatusCode::UNAUTHORIZED;
    }
    if let Ok(mut sig) = state.signaling.lock() {
        if payload.session_id == sig.active_session_id {
            sig.desktop_ice.push_back(payload.candidate);
        }
    }
    StatusCode::OK
}

async fn ipc_frames_ws(
    ws: WebSocketUpgrade,
    State(state): State<Arc<AppServerState>>,
    headers: HeaderMap,
    Query(q): Query<TokenQuery>,
) -> impl IntoResponse {
    let origin = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok());
    if !is_allowed_origin(origin) {
        return StatusCode::FORBIDDEN.into_response();
    }
    if !is_authorized(&state, &headers, q.token.as_deref()) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    ws.on_upgrade(move |socket| handle_frames_socket(socket, state))
        .into_response()
}

async fn handle_frames_socket(mut socket: WebSocket, state: Arc<AppServerState>) {
    while let Some(Ok(msg)) = socket.recv().await {
        if let Message::Binary(data) = msg {
            // Header: [u32 width, u32 height, u32 fps, u32 reserved] = 16 bytes
            if data.len() > 16 {
                let width = u32::from_le_bytes([data[0], data[1], data[2], data[3]]);
                let height = u32::from_le_bytes([data[4], data[5], data[6], data[7]]);
                let fps = u32::from_le_bytes([data[8], data[9], data[10], data[11]]);
                state.frame_worker.submit(width, height, fps, data[16..].to_vec());
            }
        }
    }
    state.vcam_shm.set_streaming(false);
}

fn build_cors_layer() -> CorsLayer {
    let origins: Vec<HeaderValue> = ALLOWED_ORIGINS
        .iter()
        .filter_map(|o| HeaderValue::from_static(o).into())
        .collect();
    CorsLayer::new()
        .allow_origin(origins)
        .allow_methods([Method::GET, Method::POST, Method::OPTIONS])
        .allow_headers([
            header::CONTENT_TYPE,
            header::HeaderName::from_static("x-aerocam-token"),
        ])
}

pub async fn start_servers(
    https_port: u16,
    cert_path: PathBuf,
    key_path: PathBuf,
    state: Arc<AppServerState>,
    mut shutdown_rx: watch::Receiver<bool>,
) -> Result<u16, String> {
    // 1. Bind Localhost IPC first so we know exact port
    let ipc_listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| e.to_string())?;
    let ipc_port = ipc_listener.local_addr().map_err(|e| e.to_string())?.port();

    let ipc_app = Router::new()
        .route("/ipc/poll", get(ipc_poll))
        .route("/ipc/answer", post(ipc_answer))
        .route("/ipc/ice", post(ipc_ice))
        .route("/ipc/frames", get(ipc_frames_ws))
        .layer(build_cors_layer())
        .with_state(state.clone());

    let mut ipc_shutdown = shutdown_rx.clone();
    tokio::spawn(async move {
        let _ = axum::serve(ipc_listener, ipc_app)
            .with_graceful_shutdown(async move {
                let _ = ipc_shutdown.changed().await;
            })
            .await;
    });

    // 2. Start Mobile HTTPS server on 0.0.0.0:https_port
    let tls_config = RustlsConfig::from_pem_file(cert_path, key_path)
        .await
        .map_err(|e| format!("TLS config error: {}", e))?;

    let mobile_app = Router::new()
        .route("/", get(mobile_index))
        .route("/ca.crt", get(mobile_ca_cert))
        .route("/api/health", get(api_health))
        .route("/api/phone/offer", post(phone_offer))
        .route("/api/phone/poll", get(phone_poll))
        .route("/api/phone/ice", post(phone_ice))
        .with_state(state);

    let addr = SocketAddr::from(([0, 0, 0, 0], https_port));
    let handle = axum_server::Handle::new();
    let handle_bg = handle.clone();
    tokio::spawn(async move {
        let _ = shutdown_rx.changed().await;
        handle_bg.graceful_shutdown(Some(std::time::Duration::from_secs(2)));
    });
    tokio::spawn(async move {
        let _ = axum_server::bind_rustls(addr, tls_config)
            .handle(handle)
            .serve(mobile_app.into_make_service())
            .await;
    });

    Ok(ipc_port)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn verify_token_constant_time_checks() {
        assert!(verify_token("abc123", Some("abc123")));
        assert!(!verify_token("abc123", Some("abc124")));
        assert!(!verify_token("abc123", Some("abc")));
        assert!(!verify_token("abc123", None));
        assert!(!verify_token("", Some("")));
    }

    #[test]
    fn origin_allowlist_blocks_foreign_sites() {
        assert!(is_allowed_origin(None));
        assert!(is_allowed_origin(Some("tauri://localhost")));
        assert!(is_allowed_origin(Some("https://tauri.localhost")));
        assert!(is_allowed_origin(Some("http://localhost:1420")));
        assert!(!is_allowed_origin(Some("https://evil.example")));
        assert!(!is_allowed_origin(Some("http://127.0.0.1:9999")));
    }
}
