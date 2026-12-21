use sha2::{Digest, Sha256};
use std::io::Read;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};
use subtle::ConstantTimeEq;
use tauri::{LogicalSize, Manager, Size};
use windows_sys::Win32::System::Registry::{RegCloseKey, RegOpenKeyExW, HKEY_LOCAL_MACHINE, KEY_READ};
use windows_sys::Win32::UI::Shell::ShellExecuteW;
use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const VCAM_CLSID: &str = "{9B4F2C8E-6A12-4F81-9E3A-7C5D1B2A4E01}";
const REGSVR32_EXE: &str = "C:\\Windows\\System32\\regsvr32.exe";
const NETSH_EXE: &str = "C:\\Windows\\System32\\netsh.exe";
const CURL_EXE: &str = "C:\\Windows\\System32\\curl.exe";
const POWERSHELL_EXE: &str = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe";
const ALLOWED_UPDATE_PREFIX: &str = "https://github.com/asdofficial/aerocam/releases/download/";

pub fn is_vcam_registered() -> bool {
    let subkey = format!("SOFTWARE\\Classes\\CLSID\\{}", VCAM_CLSID);
    let mut wide: Vec<u16> = subkey.encode_utf16().collect();
    wide.push(0);
    unsafe {
        let mut hkey = std::ptr::null_mut();
        let res = RegOpenKeyExW(HKEY_LOCAL_MACHINE, wide.as_ptr(), 0, KEY_READ, &mut hkey);
        if res == 0 {
            RegCloseKey(hkey);
            true
        } else {
            false
        }
    }
}

pub fn find_vcam_dll(app: &tauri::AppHandle) -> Option<PathBuf> {
    if let Ok(res_dir) = app.path().resource_dir() {
        let p = res_dir.join("resources").join("AerocamVcam.dll");
        if p.exists() {
            return Some(p);
        }
        let p2 = res_dir.join("AerocamVcam.dll");
        if p2.exists() {
            return Some(p2);
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let p = dir.join("AerocamVcam.dll");
            if p.exists() {
                return Some(p);
            }
            let p2 = dir.join("resources").join("AerocamVcam.dll");
            if p2.exists() {
                return Some(p2);
            }
        }
    }
    None
}

fn run_elevated(exe: &str, params: &str) -> Result<(), String> {
    let mut verb_w: Vec<u16> = "runas".encode_utf16().collect();
    verb_w.push(0);
    let mut exe_w: Vec<u16> = exe.encode_utf16().collect();
    exe_w.push(0);
    let mut params_w: Vec<u16> = params.encode_utf16().collect();
    params_w.push(0);

    let ret = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            verb_w.as_ptr(),
            exe_w.as_ptr(),
            params_w.as_ptr(),
            std::ptr::null(),
            SW_SHOWNORMAL,
        )
    };
    if (ret as isize) <= 32 {
        Err(format!("ShellExecuteW failed with code {}", ret as isize))
    } else {
        Ok(())
    }
}

pub fn register_vcam_dll(app: &tauri::AppHandle) -> Result<(), String> {
    let dll = find_vcam_dll(app).ok_or_else(|| "AerocamVcam.dll not found".to_string())?;
    let params = format!("/s \"{}\"", dll.display());
    run_elevated(REGSVR32_EXE, &params)
}

pub fn unregister_vcam_dll(app: &tauri::AppHandle) -> Result<(), String> {
    let dll = find_vcam_dll(app).ok_or_else(|| "AerocamVcam.dll not found".to_string())?;
    let params = format!("/u /s \"{}\"", dll.display());
    run_elevated(REGSVR32_EXE, &params)
}

pub fn add_firewall_rule(port: u16) -> Result<(), String> {
    let exe = std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .map_err(|e| e.to_string())?;

    if exe.contains('"') || exe.chars().any(|c| c.is_control()) {
        return Err("Invalid executable path for firewall rule".to_string());
    }

    // Call netsh.exe directly (no cmd.exe shell interpolation) on private,domain profiles only
    let _ = run_elevated(
        NETSH_EXE,
        "advfirewall firewall delete rule name=\"Aerocam LAN\"",
    );
    let lan_args = format!(
        "advfirewall firewall add rule name=\"Aerocam LAN\" dir=in action=allow protocol=TCP localport={} profile=private,domain",
        port
    );
    run_elevated(NETSH_EXE, &lan_args)?;

    let _ = run_elevated(
        NETSH_EXE,
        "advfirewall firewall delete rule name=\"Aerocam WebRTC\"",
    );
    let webrtc_args = format!(
        "advfirewall firewall add rule name=\"Aerocam WebRTC\" dir=in action=allow program=\"{}\" profile=private,domain",
        exe
    );
    run_elevated(NETSH_EXE, &webrtc_args)
}

pub fn set_hud_window_mode(app: &tauri::AppHandle, enabled: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_always_on_top(enabled);
        if enabled {
            let _ = win.set_min_size(Some(Size::Logical(LogicalSize {
                width: 380.0,
                height: 300.0,
            })));
            let _ = win.set_size(Size::Logical(LogicalSize {
                width: 460.0,
                height: 390.0,
            }));
        } else {
            let _ = win.set_min_size(Some(Size::Logical(LogicalSize {
                width: 760.0,
                height: 520.0,
            })));
            let _ = win.set_size(Size::Logical(LogicalSize {
                width: 1180.0,
                height: 740.0,
            }));
        }
    }
    Ok(())
}

fn sanitize_filename(url: &str) -> String {
    let raw = url.rsplit('/').next().unwrap_or("Aerocam_setup.exe");
    let clean: String = raw
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("{}_{}", ts, clean)
}

fn compute_sha256_hex(path: &Path) -> Result<String, String> {
    let mut file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let digest = hasher.finalize();
    Ok(digest.iter().map(|b| format!("{:02x}", b)).collect())
}

fn verify_sha256_ct(expected_hex: &str, actual_hex: &str) -> bool {
    let exp = expected_hex.trim().trim_start_matches("sha256:").to_ascii_lowercase();
    let act = actual_hex.trim().to_ascii_lowercase();
    if exp.len() != 64 || act.len() != 64 {
        return false;
    }
    exp.as_bytes().ct_eq(act.as_bytes()).into()
}

fn has_valid_authenticode_signature(path: &Path) -> bool {
    let p_str = path.to_string_lossy().replace('\'', "''");
    let ps_cmd = format!(
        "(Get-AuthenticodeSignature -LiteralPath '{}').Status",
        p_str
    );
    match Command::new(POWERSHELL_EXE)
        .args(["-NoProfile", "-Command", &ps_cmd])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        Ok(out) if out.status.success() => {
            String::from_utf8_lossy(&out.stdout).trim() == "Valid"
        }
        _ => false,
    }
}

pub fn download_and_launch_update(
    app: &tauri::AppHandle,
    url: String,
    expected_sha256: Option<String>,
) -> Result<(), String> {
    if !url.starts_with(ALLOWED_UPDATE_PREFIX) || !url.ends_with(".exe") {
        return Err("Invalid update URL".to_string());
    }

    let local_app = std::env::var("LOCALAPPDATA").map_err(|_| "LOCALAPPDATA not set".to_string())?;
    let updates_dir = PathBuf::from(local_app).join("Aerocam").join("updates");
    std::fs::create_dir_all(&updates_dir).map_err(|e| e.to_string())?;

    let dest = updates_dir.join(sanitize_filename(&url));
    let dest_str = dest.to_string_lossy().to_string();

    let status = Command::new(CURL_EXE)
        .args(["-fsSL", "--retry", "2", "-o", &dest_str, &url])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("Failed to start curl: {}", e))?;

    if !status.success() {
        let _ = std::fs::remove_file(&dest);
        return Err("Download failed".to_string());
    }

    let meta = std::fs::metadata(&dest).map_err(|e| e.to_string())?;
    if meta.len() < 1_000_000 {
        let _ = std::fs::remove_file(&dest);
        return Err("Downloaded installer is incomplete".to_string());
    }

    // Verify integrity via SHA-256 (from release metadata or .sha256 sidecar) or Authenticode
    let actual_sha = compute_sha256_hex(&dest)?;
    let mut verified = false;

    if let Some(exp) = expected_sha256 {
        if verify_sha256_ct(&exp, &actual_sha) {
            verified = true;
        } else {
            let _ = std::fs::remove_file(&dest);
            return Err("Update checksum mismatch (SHA-256 verification failed)".to_string());
        }
    } else if has_valid_authenticode_signature(&dest) {
        verified = true;
    }

    if !verified {
        let _ = std::fs::remove_file(&dest);
        return Err("Update rejected: missing SHA-256 checksum and valid signature".to_string());
    }

    let mut verb_w: Vec<u16> = "open".encode_utf16().collect();
    verb_w.push(0);
    let mut exe_w: Vec<u16> = dest_str.encode_utf16().collect();
    exe_w.push(0);

    let ret = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            verb_w.as_ptr(),
            exe_w.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            SW_SHOWNORMAL,
        )
    };
    if (ret as isize) <= 32 {
        return Err(format!("Failed to launch installer (code {})", ret as isize));
    }

    app.exit(0);
    Ok(())
}
