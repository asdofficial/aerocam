use serde::Serialize;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::network::{list_lan_interfaces, NetworkInterfaceInfo, NetworkKind};
use crate::system::{
    compute_sha256_hex, create_private_staging_dir, get_local_app_root, safe_https_download,
    verify_sha256_ct,
};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const POWERSHELL_EXE: &str = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe";

// Official versioned Android Platform-Tools archive (corroborated via Scoop/Android SDK repo)
const PLATFORM_TOOLS_VERSION: &str = "37.0.1";
const PLATFORM_TOOLS_URL: &str =
    "https://dl.google.com/android/repository/platform-tools_r37.0.1-win.zip";
const PLATFORM_TOOLS_SHA256: &str =
    "45f4d63113e895ebde0c90f194099a4676b6ac653bd28d54314a9e022bbc1a99";
const MAX_PLATFORM_TOOLS_BYTES: u64 = 64 * 1024 * 1024;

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
        // Canonical private tools directory (v1.1.0+)
        candidates.push(
            PathBuf::from(&local_app)
                .join("AeroCam")
                .join("tools")
                .join("platform-tools")
                .join("adb.exe"),
        );
        // Legacy v1.0.x location
        candidates.push(
            PathBuf::from(&local_app)
                .join("Aerocam")
                .join("platform-tools")
                .join("adb.exe"),
        );
        // Official Android SDK location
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

pub fn build_android_usb_url(https_port: u16, pairing_token: &str) -> String {
    format!("https://localhost:{}/#token={}", https_port, pairing_token)
}

pub fn connect_android_usb(https_port: u16, pairing_token: &str) -> Result<String, String> {
    let adb = find_adb_path()
        .ok_or_else(|| "ADB belum terpasang. Klik Pasang ADB terlebih dahulu.".to_string())?;
    let port_map = format!("tcp:{}", https_port);

    let rev = Command::new(&adb)
        .args(["reverse", &port_map, &port_map])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Gagal menjalankan adb reverse: {}", e))?;

    if !rev.status.success() {
        let err = String::from_utf8_lossy(&rev.stderr).trim().to_string();
        return Err(if err.is_empty() {
            "adb reverse gagal. Pastikan kabel USB terhubung dan USB Debugging aktif.".to_string()
        } else {
            err
        });
    }

    // Quote the URL so Android shell does not treat `#` as a comment
    let url = build_android_usb_url(https_port, pairing_token);
    let quoted_url = format!("'{}'", url);
    let _ = Command::new(&adb)
        .args([
            "shell",
            "am",
            "start",
            "-a",
            "android.intent.action.VIEW",
            "-d",
            &quoted_url,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    Ok(format!("Membuka https://localhost:{} di Android via USB", https_port))
}

fn verify_zip_sha256(zip_path: &Path, expected_sha256: &str) -> Result<(), String> {
    let actual = compute_sha256_hex(zip_path)?;
    if !verify_sha256_ct(expected_sha256, &actual) {
        return Err(format!(
            "Verifikasi SHA-256 Android Platform-Tools r{} gagal (fail-closed)",
            PLATFORM_TOOLS_VERSION
        ));
    }
    Ok(())
}

fn extract_zip_safely(zip_path: &Path, extract_dir: &Path) -> Result<(), String> {
    let zip_esc = zip_path.to_string_lossy().replace('\'', "''");
    let dst_esc = extract_dir.to_string_lossy().replace('\'', "''");

    // Extract with Zip Slip path traversal validation
    let ps_cmd = format!(
        "$ErrorActionPreference='Stop'; \
         Add-Type -AssemblyName System.IO.Compression.FileSystem; \
         $dst = [System.IO.Path]::GetFullPath('{dst}'); \
         if (-not $dst.EndsWith([System.IO.Path]::DirectorySeparatorChar)) {{ $dst += [System.IO.Path]::DirectorySeparatorChar }}; \
         $zip = [System.IO.Compression.ZipFile]::OpenRead('{zip}'); \
         try {{ \
           foreach ($entry in $zip.Entries) {{ \
             $target = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($dst, $entry.FullName)); \
             if (-not $target.StartsWith($dst, [System.StringComparison]::OrdinalIgnoreCase)) {{ \
               throw \"Unsafe zip entry: $($entry.FullName)\"; \
             }} \
             if ([string]::IsNullOrEmpty($entry.Name)) {{ \
               New-Item -ItemType Directory -Force -Path $target | Out-Null; \
             }} else {{ \
               $parent = Split-Path -Parent $target; \
               if ($parent) {{ New-Item -ItemType Directory -Force -Path $parent | Out-Null }}; \
               [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $target, $true); \
             }} \
           }} \
         }} finally {{ $zip.Dispose() }}",
        dst = dst_esc,
        zip = zip_esc
    );

    let out = Command::new(POWERSHELL_EXE)
        .args(["-NoProfile", "-Command", &ps_cmd])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Gagal mengekstrak arsip ADB: {}", e))?;

    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "Ekstraksi arsip platform-tools gagal".to_string()
        } else {
            format!("Ekstraksi arsip platform-tools gagal: {}", stderr)
        });
    }
    Ok(())
}

pub fn install_adb_tool() -> Result<String, String> {
    let tools_root = get_local_app_root()?.join("tools");
    std::fs::create_dir_all(&tools_root).map_err(|e| e.to_string())?;

    let job_dir = create_private_staging_dir("tools")?;
    let zip_path = job_dir.join(format!("platform-tools_r{}-win.zip", PLATFORM_TOOLS_VERSION));
    let extract_dir = job_dir.join("extracted");
    std::fs::create_dir(&extract_dir).map_err(|e| {
        let _ = std::fs::remove_dir_all(&job_dir);
        e.to_string()
    })?;

    if let Err(e) = safe_https_download(
        PLATFORM_TOOLS_URL,
        &zip_path,
        MAX_PLATFORM_TOOLS_BYTES,
        180,
    ) {
        let _ = std::fs::remove_dir_all(&job_dir);
        return Err(format!("Gagal mengunduh Android Platform-Tools: {}", e));
    }

    // Fail-closed SHA-256 verification BEFORE extraction
    if let Err(e) = verify_zip_sha256(&zip_path, PLATFORM_TOOLS_SHA256) {
        let _ = std::fs::remove_dir_all(&job_dir);
        return Err(e);
    }

    if let Err(e) = extract_zip_safely(&zip_path, &extract_dir) {
        let _ = std::fs::remove_dir_all(&job_dir);
        return Err(e);
    }

    let staged_pt = extract_dir.join("platform-tools");
    let staged_adb = staged_pt.join("adb.exe");
    if !staged_adb.exists() {
        let _ = std::fs::remove_dir_all(&job_dir);
        return Err("adb.exe tidak ditemukan setelah ekstraksi".to_string());
    }

    let final_pt = tools_root.join("platform-tools");
    let backup_pt = tools_root.join("platform-tools.prev");
    if final_pt.exists() {
        // Stop any existing adb daemon cleanly before swapping directories
        let existing_adb = final_pt.join("adb.exe");
        if existing_adb.exists() {
            let _ = Command::new(&existing_adb)
                .arg("kill-server")
                .creation_flags(CREATE_NO_WINDOW)
                .output();
        }
        let _ = std::fs::remove_dir_all(&backup_pt);
        let _ = std::fs::rename(&final_pt, &backup_pt);
    }

    if let Err(e) = std::fs::rename(&staged_pt, &final_pt) {
        if backup_pt.exists() && !final_pt.exists() {
            let _ = std::fs::rename(&backup_pt, &final_pt);
        }
        let _ = std::fs::remove_dir_all(&job_dir);
        return Err(format!("Gagal memasang folder platform-tools: {}", e));
    }

    let _ = std::fs::remove_dir_all(&backup_pt);
    let _ = std::fs::remove_dir_all(&job_dir);

    Ok(format!(
        "Android Platform-Tools r{} terpasang & terverifikasi SHA-256",
        PLATFORM_TOOLS_VERSION
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn android_usb_url_uses_fragment_not_query() {
        let url = build_android_usb_url(8443, "deadbeef");
        assert_eq!(url, "https://localhost:8443/#token=deadbeef");
        assert!(!url.contains("?token="));
    }

    #[test]
    fn platform_tools_pin_is_valid_sha256_and_https() {
        assert!(PLATFORM_TOOLS_URL.starts_with("https://dl.google.com/android/repository/"));
        assert!(!PLATFORM_TOOLS_URL.contains("latest"));
        assert_eq!(PLATFORM_TOOLS_SHA256.len(), 64);
        assert!(PLATFORM_TOOLS_SHA256.bytes().all(|b| b.is_ascii_hexdigit()));
    }

    #[test]
    fn verify_zip_sha256_rejects_mismatched_file() {
        let dir = std::env::temp_dir().join(format!(
            "aerocam_adb_test_{}",
            crate::system::random_hex_id().unwrap()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let fake_zip = dir.join("fake.zip");
        std::fs::write(&fake_zip, b"tampered-bytes").unwrap();

        let res = verify_zip_sha256(&fake_zip, PLATFORM_TOOLS_SHA256);
        assert!(res.is_err());

        let actual = compute_sha256_hex(&fake_zip).unwrap();
        assert!(verify_zip_sha256(&fake_zip, &actual).is_ok());

        let _ = std::fs::remove_dir_all(&dir);
    }
}
