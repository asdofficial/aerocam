use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Query, State,
    },
    http::{header, StatusCode},
    response::{Html, IntoResponse, Json},
    routing::{get, post},
    Router,
};
use axum_server::tls_rustls::RustlsConfig;
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tower_http::cors::CorsLayer;

use crate::vcam_shm::VcamShm;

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

pub struct AppServerState {
    pub signaling: Mutex<SignalingState>,
    pub vcam_shm: Arc<VcamShm>,
    pub cert_pem: String,
    pub version: String,
}

#[derive(Deserialize)]
struct PollQuery {
    session: Option<String>,
}

async fn mobile_index() -> Html<&'static str> {
    Html(include_str!("../mobile/index.html"))
}

async fn mobile_ca_cert(State(state): State<Arc<AppServerState>>) -> impl IntoResponse {
    (
        [
            (header::CONTENT_TYPE, "application/x-x509-ca-cert"),
            (header::CONTENT_DISPOSITION, "attachment; filename=\"aerocam-lan.crt\""),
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
    Json(payload): Json<SdpPayload>,
) -> Json<serde_json::Value> {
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
    Json(serde_json::json!({ "ok": true }))
}

async fn phone_poll(
    State(state): State<Arc<AppServerState>>,
    Query(q): Query<PollQuery>,
) -> Json<serde_json::Value> {
    let mut answer: Option<SdpPayload> = None;
    let mut ice: Vec<serde_json::Value> = Vec::new();
    if let Ok(mut sig) = state.signaling.lock() {
        let req_session = q.session.as_deref().unwrap_or("");
        if req_session.is_empty() || req_session == sig.active_session_id {
            answer = sig.pending_answer.take();
            while let Some(c) = sig.desktop_ice.pop_front() {
                ice.push(c);
            }
        }
    }
    Json(serde_json::json!({
        "answer": answer,
        "ice": ice
    }))
}

async fn phone_ice(
    State(state): State<Arc<AppServerState>>,
    Json(payload): Json<IcePayload>,
) -> Json<serde_json::Value> {
    if let Ok(mut sig) = state.signaling.lock() {
        if payload.session_id == sig.active_session_id {
            sig.phone_ice.push_back(payload.candidate);
        }
    }
    Json(serde_json::json!({ "ok": true }))
}

async fn ipc_poll(State(state): State<Arc<AppServerState>>) -> Json<serde_json::Value> {
    let mut offer: Option<SdpPayload> = None;
    let mut ice: Vec<serde_json::Value> = Vec::new();
    if let Ok(mut sig) = state.signaling.lock() {
        offer = sig.pending_offer.take();
        while let Some(c) = sig.phone_ice.pop_front() {
            ice.push(c);
        }
    }
    Json(serde_json::json!({
        "offer": offer,
        "ice": ice
    }))
}

async fn ipc_answer(
    State(state): State<Arc<AppServerState>>,
    Json(payload): Json<SdpPayload>,
) -> StatusCode {
    if let Ok(mut sig) = state.signaling.lock() {
        if payload.session_id == sig.active_session_id {
            sig.pending_answer = Some(payload);
        }
    }
    StatusCode::OK
}

async fn ipc_ice(
    State(state): State<Arc<AppServerState>>,
    Json(payload): Json<IcePayload>,
) -> StatusCode {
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
) -> impl IntoResponse {
    ws.on_upgrade(move |socket| handle_frames_socket(socket, state))
}

async fn handle_frames_socket(mut socket: WebSocket, state: Arc<AppServerState>) {
    while let Some(Ok(msg)) = socket.recv().await {
        if let Message::Binary(data) = msg {
            // Header: [u32 width, u32 height, u32 fps, u32 reserved] = 16 bytes
            if data.len() > 16 {
                let width = u32::from_le_bytes([data[0], data[1], data[2], data[3]]);
                let height = u32::from_le_bytes([data[4], data[5], data[6], data[7]]);
                let fps = u32::from_le_bytes([data[8], data[9], data[10], data[11]]);
                state.vcam_shm.write_rgba_frame(width, height, fps, &data[16..]);
            }
        }
    }
    state.vcam_shm.set_streaming(false);
}

pub async fn start_servers(
    https_port: u16,
    cert_path: PathBuf,
    key_path: PathBuf,
    state: Arc<AppServerState>,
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
        .layer(CorsLayer::permissive())
        .with_state(state.clone());

    tokio::spawn(async move {
        let _ = axum::serve(ipc_listener, ipc_app).await;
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
    tokio::spawn(async move {
        let _ = axum_server::bind_rustls(addr, tls_config)
            .serve(mobile_app.into_make_service())
            .await;
    });

    Ok(ipc_port)
}
