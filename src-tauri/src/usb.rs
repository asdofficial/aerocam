use serde::Serialize;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;

use crate::network::{list_lan_interfaces, NetworkInterfaceInfo, NetworkKind};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const PLATFORM_TOOLS_URL: &str =
    "https://dl.google.com/android/repository/platform-tools-latest-windows.zip";

#[derive(Debug, Clone, Serialize)]
pub struct UsbStatus {
    pub adb_found: bool,
    pub adb_devices: Vec<String>,
    pub adb_unauthorized: bool,
    pub usb_interfaces: Vec<NetworkInterfaceInfo>,
    pub https_port: u16,
}

pub fn find_adb_path() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        candidates.push(
            PathBuf::from(&local_app)
                .join("Aerocam")
                .join("platform-tools")
                .join("adb.exe"),
        );
        candidates.push(
            PathBuf::from(&local_app)
                .join("Android")
                .join("Sdk")
                .join("platform-tools")
                .join("adb.exe"),
        );
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("adb.exe"));
            candidates.push(dir.join("platform-tools").join("adb.exe"));
        }
    }

    candidates.push(PathBuf::from("C:\\platform-tools\\adb.exe"));

    for p in candidates {
        if p.exists() {
            return Some(p);
        }
    }

    if let Ok(out) = Command::new("C:\\Windows\\System32\\where.exe")
        .arg("adb")
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        if out.status.success() {
            let stdout = String::from_utf8_lossy(&out.stdout);
            if let Some(first) = stdout.lines().next() {
                let p = PathBuf::from(first.trim());
                if p.exists() {
                    return Some(p);
                }
            }
        }
    }

    None
}

pub fn get_usb_status(https_port: u16) -> UsbStatus {
    let usb_interfaces: Vec<NetworkInterfaceInfo> = list_lan_interfaces()
        .into_iter()
        .filter(|i| i.kind == NetworkKind::Usb)
        .collect();

    let Some(adb) = find_adb_path() else {
        return UsbStatus {
            adb_found: false,
            adb_devices: Vec::new(),
            adb_unauthorized: false,
            usb_interfaces,
            https_port,
        };
    };

    let mut adb_devices = Vec::new();
    let mut adb_unauthorized = false;

    if let Ok(out) = Command::new(adb)
        .args(["devices", "-l"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        let stdout = String::from_utf8_lossy(&out.stdout);
        for line in stdout.lines().skip(1) {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            if trimmed.contains("unauthorized") {
                adb_unauthorized = true;
            } else if trimmed.contains("\tdevice") || trimmed.contains(" device ") {
                let model = trimmed
                    .split_whitespace()
                    .find(|p| p.starts_with("model:"))
                    .map(|p| p.trim_start_matches("model:").replace('_', " "))
                    .unwrap_or_else(|| {
                        trimmed
                            .split_whitespace()
                            .next()
                            .unwrap_or("Android Device")
                            .to_string()
                    });
                adb_devices.push(model);
            }
        }
    }

    UsbStatus {
        adb_found: true,
        adb_devices,
        adb_unauthorized,
        usb_interfaces,
        https_port,
    }
}

pub fn connect_android_usb(https_port: u16, pairing_token: &str) -> Result<String, String> {
    let adb = find_adb_path().ok_or_else(|| "ADB not found. Click Install ADB first.".to_string())?;
    let port_map = format!("tcp:{}", https_port);

    let rev = Command::new(&adb)
        .args(["reverse", &port_map, &port_map])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Failed to run adb reverse: {}", e))?;

    if !rev.status.success() {
        let err = String::from_utf8_lossy(&rev.stderr).trim().to_string();
        return Err(if err.is_empty() {
            "adb reverse failed. Check USB cable & USB Debugging.".to_string()
        } else {
            err
        });
    }

    let url = format!("https://localhost:{}/?token={}", https_port, pairing_token);
    let _ = Command::new(&adb)
        .args(["shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", &url])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    Ok(format!("Opened https://localhost:{} on Android via USB", https_port))
}

pub fn install_adb_tool() -> Result<String, String> {
    let local_app = std::env::var("LOCALAPPDATA").map_err(|_| "LOCALAPPDATA not set".to_string())?;
    let dest_dir = PathBuf::from(local_app).join("Aerocam");
    std::fs::create_dir_all(&dest_dir).map_err(|e| e.to_string())?;

    let zip_path = std::env::temp_dir().join("aerocam_platform_tools.zip");
    let zip_str = zip_path.to_string_lossy().to_string();

    let status = Command::new("C:\\Windows\\System32\\curl.exe")
        .args(["-fsSL", "--retry", "2", "-o", &zip_str, PLATFORM_TOOLS_URL])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("Failed to start curl: {}", e))?;

    if !status.success() {
        return Err("Failed to download Android Platform-Tools".to_string());
    }

    let dest_str = dest_dir.to_string_lossy().to_string();
    let ps_cmd = format!(
        "Expand-Archive -Path '{}' -DestinationPath '{}' -Force",
        zip_str.replace('\'', "''"),
        dest_str.replace('\'', "''")
    );
    let unzip = Command::new("C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe")
        .args(["-NoProfile", "-Command", &ps_cmd])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("Failed to extract ADB zip: {}", e))?;

    if !unzip.success() {
        return Err("Failed to extract platform-tools zip".to_string());
    }

    let _ = std::fs::remove_file(&zip_path);
    let adb_exe = dest_dir.join("platform-tools").join("adb.exe");
    if !adb_exe.exists() {
        return Err("adb.exe missing after extraction".to_string());
    }

    Ok("ADB Platform-Tools installed".to_string())
}
