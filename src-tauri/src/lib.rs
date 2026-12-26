mod config;
mod network;
mod server;
mod system;
mod tls;
mod usb;
mod vcam_shm;

use std::fs;
use std::sync::{Arc, Mutex};
use tauri::{Manager, State};
use tokio::sync::watch;

use config::{get_data_dir, get_version, load_config, save_config, AerocamConfig};
use network::{list_lan_interfaces, NetworkInterfaceInfo};
use server::{start_servers, AppServerState, FrameWorker, SignalingState};
use vcam_shm::VcamShm;

struct DesktopState {
    ipc_port: Mutex<u16>,
    https_port: u16,
    https_error: Option<String>,
    pairing_token: String,
    vcam_shm: Arc<VcamShm>,
    shutdown_tx: watch::Sender<bool>,
    pending_update: Mutex<Option<system::PendingUpdate>>,
}

pub fn run_firewall_helper() -> i32 {
    let cfg = load_config();
    match system::configure_firewall_elevated_inner(cfg.port) {
        Ok(()) => 0,
        Err(e) => {
            eprintln!("Firewall helper error: {}", e);
            1
        }
    }
}

fn generate_pairing_token() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|e| format!("Failed to generate pairing token: {}", e))?;
    Ok(bytes.iter().map(|b| format!("{:02x}", b)).collect())
}

#[tauri::command]
fn get_app_info(state: State<DesktopState>) -> serde_json::Value {
    let ipc_port = *state.ipc_port.lock().unwrap_or_else(|e| e.into_inner());
    serde_json::json!({
        "version": get_version(),
        "ipc_port": ipc_port,
        "https_port": state.https_port,
        "https_ready": state.https_error.is_none(),
        "https_error": state.https_error,
        "pairing_token": state.pairing_token,
        "vcam_registered": system::is_vcam_registered()
    })
}

#[tauri::command]
fn get_network_info() -> Vec<NetworkInterfaceInfo> {
    list_lan_interfaces()
}

#[tauri::command]
fn get_config() -> AerocamConfig {
    load_config()
}

#[tauri::command]
fn update_config(cfg: AerocamConfig) -> Result<(), String> {
    save_config(&cfg)
}

#[tauri::command]
fn set_vcam_streaming(active: bool, state: State<DesktopState>) {
    state.vcam_shm.set_streaming(active);
}

#[tauri::command]
fn check_vcam_status() -> bool {
    system::is_vcam_registered()
}

#[tauri::command]
fn register_vcam(app: tauri::AppHandle) -> Result<(), String> {
    system::register_vcam_dll(&app)
}

#[tauri::command]
fn unregister_vcam(app: tauri::AppHandle) -> Result<(), String> {
    system::unregister_vcam_dll(&app)
}

#[tauri::command]
fn fix_firewall(state: State<DesktopState>) -> Result<(), String> {
    system::add_firewall_rule(state.https_port)
}

#[tauri::command]
fn set_hud_mode(app: tauri::AppHandle, enabled: bool) -> Result<(), String> {
    system::set_hud_window_mode(&app, enabled)
}

#[tauri::command]
async fn check_for_update() -> Result<system::UpdateCheckResult, String> {
    let current = get_version();
    tokio::task::spawn_blocking(move || system::check_for_update_backend(&current))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn prepare_update(
    state: State<'_, DesktopState>,
) -> Result<system::PreparedUpdateInfo, String> {
    let current = get_version();
    let prepared = tokio::task::spawn_blocking(move || system::prepare_update_backend(&current))
        .await
        .map_err(|e| e.to_string())??;
    let info = prepared.info.clone();
    if let Ok(mut guard) = state.pending_update.lock() {
        *guard = Some(prepared);
    }
    Ok(info)
}

#[tauri::command]
async fn launch_prepared_update(
    app: tauri::AppHandle,
    state: State<'_, DesktopState>,
    allow_unsigned: bool,
) -> Result<(), String> {
    let pending = state
        .pending_update
        .lock()
        .map_err(|_| "Gagal membaca status update".to_string())?
        .clone()
        .ok_or_else(|| "Belum ada installer update yang disiapkan".to_string())?;

    tokio::task::spawn_blocking(move || {
        system::launch_prepared_update(&app, &pending, allow_unsigned)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_usb_status(state: State<'_, DesktopState>) -> Result<usb::UsbStatus, String> {
    let port = state.https_port;
    tokio::task::spawn_blocking(move || usb::get_usb_status(port))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn connect_android_usb(state: State<'_, DesktopState>) -> Result<String, String> {
    let port = state.https_port;
    let token = state.pairing_token.clone();
    tokio::task::spawn_blocking(move || usb::connect_android_usb(port, &token))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn install_adb_tool() -> Result<String, String> {
    tokio::task::spawn_blocking(usb::install_adb_tool)
        .await
        .map_err(|e| e.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();

    let cfg = load_config();
    let https_port = cfg.port;
    let data_dir = get_data_dir();
    let ifaces = list_lan_interfaces();
    let ips: Vec<String> = ifaces.iter().map(|i| i.ip.clone()).collect();

    let pairing_token = match generate_pairing_token() {
        Ok(t) => t,
        Err(e) => {
            eprintln!("Fatal: {}", e);
            return;
        }
    };

    let tls_paths = match tls::ensure_tls_cert(&data_dir, &ips) {
        Ok(p) => p,
        Err(e) => {
            eprintln!("Fatal TLS init error: {}", e);
            return;
        }
    };
    let cert_pem = match fs::read_to_string(&tls_paths.cert_path) {
        Ok(pem) => pem,
        Err(e) => {
            eprintln!("Warning: could not read cert PEM: {}", e);
            String::new()
        }
    };

    let vcam_shm = Arc::new(VcamShm::new());
    let frame_worker = FrameWorker::spawn(vcam_shm.clone());
    let server_state = Arc::new(AppServerState {
        signaling: Mutex::new(SignalingState::default()),
        vcam_shm: vcam_shm.clone(),
        frame_worker,
        cert_pem,
        version: get_version(),
        pairing_token: pairing_token.clone(),
    });

    let (shutdown_tx, shutdown_rx) = watch::channel(false);
    let rt = match tokio::runtime::Runtime::new() {
        Ok(r) => r,
        Err(e) => {
            eprintln!("Fatal Tokio runtime error: {}", e);
            return;
        }
    };
    let started = match rt.block_on(start_servers(
        https_port,
        tls_paths.cert_path,
        tls_paths.key_path,
        server_state,
        shutdown_rx,
    )) {
        Ok(s) => s,
        Err(e) => {
            eprintln!("Fatal server startup error: {}", e);
            return;
        }
    };

    let app = match tauri::Builder::default()
        .manage(DesktopState {
            ipc_port: Mutex::new(started.ipc_port),
            https_port,
            https_error: started.https_error,
            pairing_token,
            vcam_shm,
            shutdown_tx,
            pending_update: Mutex::new(None),
        })
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            get_network_info,
            get_config,
            update_config,
            set_vcam_streaming,
            check_vcam_status,
            register_vcam,
            unregister_vcam,
            fix_firewall,
            set_hud_mode,
            check_for_update,
            prepare_update,
            launch_prepared_update,
            get_usb_status,
            connect_android_usb,
            install_adb_tool,
        ])
        .build(tauri::generate_context!())
    {
        Ok(a) => a,
        Err(e) => {
            eprintln!("Fatal Tauri build error: {}", e);
            return;
        }
    };

    app.run(|handle, event| {
        if let tauri::RunEvent::Exit = event {
            if let Some(state) = handle.try_state::<DesktopState>() {
                let _ = state.shutdown_tx.send(true);
                state.vcam_shm.set_streaming(false);
            }
        }
    });
}
