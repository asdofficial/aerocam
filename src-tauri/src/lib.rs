mod config;
mod network;
mod server;
mod system;
mod tls;
mod usb;
mod vcam_shm;

use std::fs;
use std::sync::{Arc, Mutex};
use tauri::State;

use config::{get_data_dir, get_version, load_config, save_config, AerocamConfig};
use network::{list_lan_interfaces, NetworkInterfaceInfo};
use server::{start_servers, AppServerState, SignalingState};
use vcam_shm::VcamShm;

struct DesktopState {
    ipc_port: Mutex<u16>,
    https_port: u16,
    vcam_shm: Arc<VcamShm>,
}

#[tauri::command]
fn get_app_info(state: State<DesktopState>) -> serde_json::Value {
    let ipc_port = *state.ipc_port.lock().unwrap_or_else(|e| e.into_inner());
    serde_json::json!({
        "version": get_version(),
        "ipc_port": ipc_port,
        "https_port": state.https_port,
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
async fn install_update(app: tauri::AppHandle, download_url: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || system::download_and_launch_update(&app, download_url))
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
    tokio::task::spawn_blocking(move || usb::connect_android_usb(port))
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

    let tls_paths = tls::ensure_tls_cert(&data_dir, &ips).expect("failed to generate TLS cert");
    let cert_pem = fs::read_to_string(&tls_paths.cert_path).unwrap_or_default();

    let vcam_shm = Arc::new(VcamShm::new());
    let server_state = Arc::new(AppServerState {
        signaling: Mutex::new(SignalingState::default()),
        vcam_shm: vcam_shm.clone(),
        cert_pem,
        version: get_version(),
    });

    let rt = tokio::runtime::Runtime::new().expect("tokio runtime");
    let ipc_port = rt
        .block_on(start_servers(
            https_port,
            tls_paths.cert_path,
            tls_paths.key_path,
            server_state,
        ))
        .expect("failed to start servers");

    tauri::Builder::default()
        .manage(DesktopState {
            ipc_port: Mutex::new(ipc_port),
            https_port,
            vcam_shm,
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
            install_update,
            get_usb_status,
            connect_android_usb,
            install_adb_tool,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
