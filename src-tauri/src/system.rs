use std::path::PathBuf;
use tauri::{LogicalSize, Manager, Size};
use windows_sys::Win32::System::Registry::{RegCloseKey, RegOpenKeyExW, HKEY_LOCAL_MACHINE, KEY_READ};
use windows_sys::Win32::UI::Shell::ShellExecuteW;
use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

const VCAM_CLSID: &str = "{9B4F2C8E-6A12-4F81-9E3A-7C5D1B2A4E01}";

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
    run_elevated("regsvr32.exe", &params)
}

pub fn unregister_vcam_dll(app: &tauri::AppHandle) -> Result<(), String> {
    let dll = find_vcam_dll(app).ok_or_else(|| "AerocamVcam.dll not found".to_string())?;
    let params = format!("/u /s \"{}\"", dll.display());
    run_elevated("regsvr32.exe", &params)
}

pub fn add_firewall_rule(port: u16) -> Result<(), String> {
    let exe = std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    let params = format!(
        "/C netsh advfirewall firewall delete rule name=\"Aerocam LAN\" & netsh advfirewall firewall add rule name=\"Aerocam LAN\" dir=in action=allow protocol=TCP localport={} profile=any & netsh advfirewall firewall delete rule name=\"Aerocam WebRTC\" & netsh advfirewall firewall add rule name=\"Aerocam WebRTC\" dir=in action=allow program=\"{}\" profile=any",
        port, exe
    );
    run_elevated("cmd.exe", &params)
}

pub fn set_hud_window_mode(app: &tauri::AppHandle, enabled: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_always_on_top(enabled);
        if enabled {
            let _ = win.set_size(Size::Logical(LogicalSize {
                width: 460.0,
                height: 390.0,
            }));
        } else {
            let _ = win.set_size(Size::Logical(LogicalSize {
                width: 1180.0,
                height: 740.0,
            }));
        }
    }
    Ok(())
}

pub fn download_and_launch_update(app: &tauri::AppHandle, url: String) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const ALLOWED_PREFIX: &str = "https://github.com/asdofficial/aerocam/releases/download/";

    if !url.starts_with(ALLOWED_PREFIX) || !url.ends_with(".exe") {
        return Err("Invalid update URL".to_string());
    }

    let dest = std::env::temp_dir().join("Aerocam_update_setup.exe");
    let dest_str = dest.to_string_lossy().to_string();

    let status = std::process::Command::new("C:\\Windows\\System32\\curl.exe")
        .args(["-fsSL", "--retry", "2", "-o", &dest_str, &url])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("Failed to start curl: {}", e))?;

    if !status.success() {
        return Err("Download failed".to_string());
    }

    let meta = std::fs::metadata(&dest).map_err(|e| e.to_string())?;
    if meta.len() < 1_000_000 {
        return Err("Downloaded installer is incomplete".to_string());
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
