use axum::{
    body::Bytes,
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        DefaultBodyLimit, Query, State,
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
use std::time::{Duration, Instant};
use subtle::ConstantTimeEq;
use tokio::sync::watch;
use tower_http::cors::CorsLayer;

use crate::vcam_shm::{VcamShm, AEROCAM_MAX_HEIGHT, AEROCAM_MAX_WIDTH};

const ALLOWED_ORIGINS: &[&str] = &[
    "tauri://localhost",
    "http://tauri.localhost",
    "https://tauri.localhost",
    "http://localhost:1420",
];

pub const MAX_ICE_QUEUE: usize = 128;
pub const MAX_ICE_PER_SEC: u32 = 64;
pub const MAX_ICE_JSON_BYTES: usize = 4096;
const MAX_SIGNALING_BODY_BYTES: usize = 64 * 1024;
const WS_AUTH_TIMEOUT: Duration = Duration::from_secs(3);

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

#[derive(Debug)]
struct RateBucket {
    window_start: Instant,
    count: u32,
}

impl Default for RateBucket {
    fn default() -> Self {
        Self {
            window_start: Instant::now(),
            count: 0,
        }
    }
}

impl RateBucket {
    fn check_and_increment(&mut self, now: Instant, limit: u32) -> bool {
        if now.duration_since(self.window_start) >= Duration::from_secs(1) {
            self.window_start = now;
            self.count = 0;
        }
        if self.count >= limit {
            return false;
        }
        self.count += 1;
        true
    }

    fn reset(&mut self) {
        self.window_start = Instant::now();
        self.count = 0;
    }
}

#[derive(Default)]
pub struct SignalingState {
    pub active_session_id: String,
    pub pending_offer: Option<SdpPayload>,
    pub pending_answer: Option<SdpPayload>,
    pub phone_ice: VecDeque<serde_json::Value>,
    pub desktop_ice: VecDeque<serde_json::Value>,
    phone_ice_rate: RateBucket,
    desktop_ice_rate: RateBucket,
}

#[derive(Debug, PartialEq, Eq)]
pub enum IcePushResult {
    Accepted,
    SessionMismatch,
    CandidateTooLarge,
    QueueFull,
    RateLimited,
}

impl SignalingState {
    pub fn push_phone_ice(&mut self, session_id: &str, candidate: serde_json::Value) -> IcePushResult {
        self.push_ice_inner(true, session_id, candidate, Instant::now())
    }

    pub fn push_desktop_ice(&mut self, session_id: &str, candidate: serde_json::Value) -> IcePushResult {
        self.push_ice_inner(false, session_id, candidate, Instant::now())
    }

    fn push_ice_inner(
        &mut self,
        is_phone: bool,
        session_id: &str,
        candidate: serde_json::Value,
        now: Instant,
    ) -> IcePushResult {
        if session_id.is_empty() || session_id != self.active_session_id {
            return IcePushResult::SessionMismatch;
        }
        let serialized_len = serde_json::to_vec(&candidate)
            .map(|v| v.len())
            .unwrap_or(usize::MAX);
        if serialized_len > MAX_ICE_JSON_BYTES {
            return IcePushResult::CandidateTooLarge;
        }
        let (bucket, queue) = if is_phone {
            (&mut self.phone_ice_rate, &mut self.phone_ice)
        } else {
            (&mut self.desktop_ice_rate, &mut self.desktop_ice)
        };
        if !bucket.check_and_increment(now, MAX_ICE_PER_SEC) {
            return IcePushResult::RateLimited;
        }
        if queue.len() >= MAX_ICE_QUEUE {
            return IcePushResult::QueueFull;
        }
        queue.push_back(candidate);
        IcePushResult::Accepted
    }

    pub fn reset_for_session(&mut self, session_id: String, offer: SdpPayload) {
        let is_new = self.active_session_id != session_id;
        self.active_session_id = session_id;
        self.pending_offer = Some(offer);
        self.pending_answer = None;
        if is_new {
            self.phone_ice.clear();
            self.desktop_ice.clear();
            self.phone_ice_rate.reset();
            self.desktop_ice_rate.reset();
        }
    }
}

struct FrameJob {
    width: u32,
    height: u32,
    fps: u32,
    rgba: Bytes,
}

type FrameQueue = Arc<(Mutex<(Option<FrameJob>, bool)>, Condvar)>;

/// Single-slot overwrite queue so slow YUY2 conversion never blocks Tokio workers.
/// Holds zero-copy `Bytes` slices directly from the WebSocket payload.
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

    pub fn submit(&self, width: u32, height: u32, fps: u32, rgba: Bytes) {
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
}

#[derive(Deserialize)]
struct WsAuthMessage {
    #[serde(rename = "type")]
    msg_type: String,
    token: String,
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
        None => false,
        Some(o) => ALLOWED_ORIGINS.contains(&o),
    }
}

fn extract_header_token(headers: &HeaderMap) -> Option<&str> {
    headers
        .get("x-aerocam-token")
        .and_then(|v| v.to_str().ok())
}

fn is_header_authorized(state: &AppServerState, headers: &HeaderMap) -> bool {
    verify_token(&state.pairing_token, extract_header_token(headers))
}

fn check_ipc_origin(headers: &HeaderMap) -> bool {
    let origin = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok());
    is_allowed_origin(origin)
}

fn parse_frame_packet(data: Bytes) -> Option<(u32, u32, u32, Bytes)> {
    if data.len() <= 16 {
        return None;
    }
    let width = u32::from_le_bytes([data[0], data[1], data[2], data[3]]);
    let height = u32::from_le_bytes([data[4], data[5], data[6], data[7]]);
    let fps = u32::from_le_bytes([data[8], data[9], data[10], data[11]]);

    let w = width as usize;
    let h = height as usize;
    if w == 0 || h == 0 || (w & 1) != 0 || w > AEROCAM_MAX_WIDTH || h > AEROCAM_MAX_HEIGHT {
        return None;
    }
    let needed = w.checked_mul(h)?.checked_mul(4)?;
    let payload = data.slice(16..);
    if payload.len() < needed {
        return None;
    }
    Some((width, height, fps, payload))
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
        "app": "AeroCam",
        "version": state.version
    }))
}

async fn phone_offer(
    State(state): State<Arc<AppServerState>>,
    headers: HeaderMap,
    Json(payload): Json<SdpPayload>,
) -> impl IntoResponse {
    if !is_header_authorized(&state, &headers) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({ "ok": false, "error": "unauthorized" })),
        );
    }
    if payload.session_id.trim().is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "ok": false, "error": "missing session_id" })),
        );
    }
    if let Ok(mut sig) = state.signaling.lock() {
        let sid = payload.session_id.clone();
        sig.reset_for_session(sid, payload);
    }
    (StatusCode::OK, Json(serde_json::json!({ "ok": true })))
}

async fn phone_poll(
    State(state): State<Arc<AppServerState>>,
    headers: HeaderMap,
    Query(q): Query<PollQuery>,
) -> impl IntoResponse {
    if !is_header_authorized(&state, &headers) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({ "error": "unauthorized" })),
        );
    }
    let req_session = q.session.as_deref().unwrap_or("").trim();
    if req_session.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": "missing session" })),
        );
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
    Json(payload): Json<IcePayload>,
) -> impl IntoResponse {
    if !is_header_authorized(&state, &headers) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({ "ok": false, "error": "unauthorized" })),
        );
    }
    let result = if let Ok(mut sig) = state.signaling.lock() {
        sig.push_phone_ice(&payload.session_id, payload.candidate)
    } else {
        IcePushResult::SessionMismatch
    };
    match result {
        IcePushResult::Accepted | IcePushResult::SessionMismatch => {
            (StatusCode::OK, Json(serde_json::json!({ "ok": true })))
        }
        IcePushResult::CandidateTooLarge => (
            StatusCode::PAYLOAD_TOO_LARGE,
            Json(serde_json::json!({ "ok": false, "error": "candidate too large" })),
        ),
        IcePushResult::QueueFull | IcePushResult::RateLimited => (
            StatusCode::TOO_MANY_REQUESTS,
            Json(serde_json::json!({ "ok": false, "error": "rate limited" })),
        ),
    }
}

async fn ipc_poll(
    State(state): State<Arc<AppServerState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    if !check_ipc_origin(&headers) {
        return (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!({ "error": "forbidden origin" })),
        );
    }
    if !is_header_authorized(&state, &headers) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({ "error": "unauthorized" })),
        );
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
    Json(payload): Json<SdpPayload>,
) -> StatusCode {
    if !check_ipc_origin(&headers) {
        return StatusCode::FORBIDDEN;
    }
    if !is_header_authorized(&state, &headers) {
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
    Json(payload): Json<IcePayload>,
) -> StatusCode {
    if !check_ipc_origin(&headers) {
        return StatusCode::FORBIDDEN;
    }
    if !is_header_authorized(&state, &headers) {
        return StatusCode::UNAUTHORIZED;
    }
    let result = if let Ok(mut sig) = state.signaling.lock() {
        sig.push_desktop_ice(&payload.session_id, payload.candidate)
    } else {
        IcePushResult::SessionMismatch
    };
    match result {
        IcePushResult::Accepted | IcePushResult::SessionMismatch => StatusCode::OK,
        IcePushResult::CandidateTooLarge => StatusCode::PAYLOAD_TOO_LARGE,
        IcePushResult::QueueFull | IcePushResult::RateLimited => StatusCode::TOO_MANY_REQUESTS,
    }
}

async fn ipc_frames_ws(
    ws: WebSocketUpgrade,
    State(state): State<Arc<AppServerState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    if !check_ipc_origin(&headers) {
        return StatusCode::FORBIDDEN.into_response();
    }
    ws.on_upgrade(move |socket| handle_frames_socket(socket, state))
        .into_response()
}

fn verify_ws_auth_payload(expected_token: &str, text: &str) -> bool {
    if let Ok(parsed) = serde_json::from_str::<WsAuthMessage>(text) {
        return parsed.msg_type == "auth" && verify_token(expected_token, Some(&parsed.token));
    }
    false
}

async fn handle_frames_socket(mut socket: WebSocket, state: Arc<AppServerState>) {
    // First-frame authentication with short timeout (no token in WS URL)
    let authed = match tokio::time::timeout(WS_AUTH_TIMEOUT, socket.recv()).await {
        Ok(Some(Ok(Message::Text(txt)))) => verify_ws_auth_payload(&state.pairing_token, txt.as_str()),
        _ => false,
    };

    if !authed {
        let _ = socket
            .send(Message::Text(r#"{"type":"auth_err"}"#.into()))
            .await;
        return;
    }

    if socket
        .send(Message::Text(r#"{"type":"auth_ok"}"#.into()))
        .await
        .is_err()
    {
        return;
    }

    while let Some(Ok(msg)) = socket.recv().await {
        if let Message::Binary(data) = msg {
            if let Some((width, height, fps, payload)) = parse_frame_packet(data) {
                state.frame_worker.submit(width, height, fps, payload);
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

pub struct StartedServers {
    pub ipc_port: u16,
    pub https_error: Option<String>,
}

pub async fn start_servers(
    https_port: u16,
    cert_path: PathBuf,
    key_path: PathBuf,
    state: Arc<AppServerState>,
    mut shutdown_rx: watch::Receiver<bool>,
) -> Result<StartedServers, String> {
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
        .layer(DefaultBodyLimit::max(MAX_SIGNALING_BODY_BYTES))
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

    // 2. Pre-bind Mobile HTTPS server on 0.0.0.0:https_port so bind errors surface to UI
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
        .layer(DefaultBodyLimit::max(MAX_SIGNALING_BODY_BYTES))
        .with_state(state);

    let addr = SocketAddr::from(([0, 0, 0, 0], https_port));
    let https_error = match std::net::TcpListener::bind(addr) {
        Ok(std_listener) => {
            let handle = axum_server::Handle::new();
            let handle_bg = handle.clone();
            tokio::spawn(async move {
                let _ = shutdown_rx.changed().await;
                handle_bg.graceful_shutdown(Some(Duration::from_secs(2)));
            });
            tokio::spawn(async move {
                if let Err(e) = axum_server::from_tcp_rustls(std_listener, tls_config)
                    .handle(handle)
                    .serve(mobile_app.into_make_service())
                    .await
                {
                    eprintln!("HTTPS server error on port {}: {}", https_port, e);
                }
            });
            None
        }
        Err(e) => {
            let msg = format!(
                "Port HTTPS {} gagal dibuka ({}). Tutup aplikasi lain yang memakai port tersebut lalu mulai ulang AeroCam.",
                https_port, e
            );
            eprintln!("{}", msg);
            Some(msg)
        }
    };

    Ok(StartedServers {
        ipc_port,
        https_error,
    })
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
    fn origin_allowlist_requires_known_origin_and_blocks_missing() {
        assert!(!is_allowed_origin(None));
        assert!(is_allowed_origin(Some("tauri://localhost")));
        assert!(is_allowed_origin(Some("http://tauri.localhost")));
        assert!(is_allowed_origin(Some("https://tauri.localhost")));
        assert!(is_allowed_origin(Some("http://localhost:1420")));
        assert!(!is_allowed_origin(Some("https://evil.example")));
        assert!(!is_allowed_origin(Some("http://127.0.0.1:9999")));
    }

    #[test]
    fn ws_first_frame_auth_validates_json_token() {
        assert!(verify_ws_auth_payload(
            "secret99",
            r#"{"type":"auth","token":"secret99"}"#
        ));
        assert!(!verify_ws_auth_payload(
            "secret99",
            r#"{"type":"auth","token":"wrong"}"#
        ));
        assert!(!verify_ws_auth_payload(
            "secret99",
            r#"{"type":"other","token":"secret99"}"#
        ));
        assert!(!verify_ws_auth_payload("secret99", "secret99"));
    }

    #[test]
    fn ice_queue_enforces_size_rate_limit_and_resets_on_new_session() {
        let mut sig = SignalingState::default();
        sig.reset_for_session(
            "s1".to_string(),
            SdpPayload {
                session_id: "s1".to_string(),
                sdp: "v=0".to_string(),
                device_name: None,
            },
        );

        // Oversized candidate rejected
        let huge = serde_json::json!({ "candidate": "x".repeat(MAX_ICE_JSON_BYTES + 10) });
        assert_eq!(
            sig.push_phone_ice("s1", huge),
            IcePushResult::CandidateTooLarge
        );

        // Rate limit enforced at MAX_ICE_PER_SEC
        let now = Instant::now();
        for _ in 0..MAX_ICE_PER_SEC {
            assert_eq!(
                sig.push_ice_inner(true, "s1", serde_json::json!({"c": 1}), now),
                IcePushResult::Accepted
            );
        }
        assert_eq!(
            sig.push_ice_inner(true, "s1", serde_json::json!({"c": 2}), now),
            IcePushResult::RateLimited
        );

        // Next second allows more until MAX_ICE_QUEUE
        let later = now + Duration::from_secs(2);
        for _ in 0..(MAX_ICE_QUEUE - MAX_ICE_PER_SEC as usize) {
            assert_eq!(
                sig.push_ice_inner(true, "s1", serde_json::json!({"c": 3}), later),
                IcePushResult::Accepted
            );
        }
        let even_later = later + Duration::from_secs(2);
        assert_eq!(
            sig.push_ice_inner(true, "s1", serde_json::json!({"c": 4}), even_later),
            IcePushResult::QueueFull
        );

        // New session resets queues & buckets
        sig.reset_for_session(
            "s2".to_string(),
            SdpPayload {
                session_id: "s2".to_string(),
                sdp: "v=0".to_string(),
                device_name: None,
            },
        );
        assert!(sig.phone_ice.is_empty());
        assert_eq!(
            sig.push_phone_ice("s2", serde_json::json!({"c": 5})),
            IcePushResult::Accepted
        );
    }

    #[test]
    fn parse_frame_packet_slices_bytes_without_copy() {
        let mut raw = Vec::with_capacity(16 + 8);
        raw.extend_from_slice(&2u32.to_le_bytes());
        raw.extend_from_slice(&1u32.to_le_bytes());
        raw.extend_from_slice(&30u32.to_le_bytes());
        raw.extend_from_slice(&0u32.to_le_bytes());
        raw.extend_from_slice(&[1, 2, 3, 255, 4, 5, 6, 255]);

        let bytes = Bytes::from(raw);
        let base_ptr = bytes.as_ptr();
        let (w, h, fps, payload) = parse_frame_packet(bytes).expect("valid packet");
        assert_eq!((w, h, fps), (2, 1, 30));
        assert_eq!(payload.len(), 8);
        assert_eq!(payload.as_ptr(), unsafe { base_ptr.add(16) });
    }

    #[tokio::test]
    async fn full_signaling_roundtrip_phone_to_desktop_and_back() {
        let vcam_shm = Arc::new(VcamShm::new());
        let frame_worker = FrameWorker::spawn(vcam_shm.clone());
        let state = Arc::new(AppServerState {
            signaling: Mutex::new(SignalingState::default()),
            vcam_shm,
            frame_worker,
            cert_pem: String::new(),
            version: "1.1.2".to_string(),
            pairing_token: "tok-e2e-123456".to_string(),
        });

        let mut phone_headers = HeaderMap::new();
        phone_headers.insert("x-aerocam-token", HeaderValue::from_static("tok-e2e-123456"));

        let mut desktop_headers = HeaderMap::new();
        desktop_headers.insert(header::ORIGIN, HeaderValue::from_static("http://tauri.localhost"));
        desktop_headers.insert("x-aerocam-token", HeaderValue::from_static("tok-e2e-123456"));

        // 1. Phone posts offer
        let offer_resp = phone_offer(
            State(state.clone()),
            phone_headers.clone(),
            Json(SdpPayload {
                session_id: "sess-1".to_string(),
                sdp: "v=0-offer".to_string(),
                device_name: Some("iPhone".to_string()),
            }),
        )
        .await
        .into_response();
        assert_eq!(offer_resp.status(), StatusCode::OK);

        // 2. Desktop polls /ipc/poll with Windows WebView2 Origin
        let poll_resp = ipc_poll(State(state.clone()), desktop_headers.clone())
            .await
            .into_response();
        assert_eq!(poll_resp.status(), StatusCode::OK);
        let poll_bytes = axum::body::to_bytes(poll_resp.into_body(), 64 * 1024)
            .await
            .unwrap();
        let poll_json: serde_json::Value = serde_json::from_slice(&poll_bytes).unwrap();
        assert_eq!(poll_json["offer"]["session_id"], "sess-1");
        assert_eq!(poll_json["offer"]["sdp"], "v=0-offer");

        // 3. Desktop posts answer
        let ans_status = ipc_answer(
            State(state.clone()),
            desktop_headers,
            Json(SdpPayload {
                session_id: "sess-1".to_string(),
                sdp: "v=0-answer".to_string(),
                device_name: None,
            }),
        )
        .await;
        assert_eq!(ans_status, StatusCode::OK);

        // 4. Phone polls /api/phone/poll and receives answer
        let phone_poll_resp = phone_poll(
            State(state.clone()),
            phone_headers,
            Query(PollQuery {
                session: Some("sess-1".to_string()),
            }),
        )
        .await
        .into_response();
        assert_eq!(phone_poll_resp.status(), StatusCode::OK);
        let phone_bytes = axum::body::to_bytes(phone_poll_resp.into_body(), 64 * 1024)
            .await
            .unwrap();
        let phone_json: serde_json::Value = serde_json::from_slice(&phone_bytes).unwrap();
        assert_eq!(phone_json["answer"]["sdp"], "v=0-answer");
    }
}
