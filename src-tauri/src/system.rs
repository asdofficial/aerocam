use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::io::Read;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use subtle::ConstantTimeEq;
use tauri::{LogicalSize, Manager, Size};
use windows_sys::Win32::Foundation::CloseHandle;
use windows_sys::Win32::System::Registry::{RegCloseKey, RegOpenKeyExW, HKEY_LOCAL_MACHINE, KEY_READ};
use windows_sys::Win32::System::Threading::{GetExitCodeProcess, WaitForSingleObject, INFINITE};
use windows_sys::Win32::UI::Shell::{
    ShellExecuteExW, ShellExecuteW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW,
};
use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const VCAM_CLSID: &str = "{9B4F2C8E-6A12-4F81-9E3A-7C5D1B2A4E01}";
const REGSVR32_EXE: &str = "C:\\Windows\\System32\\regsvr32.exe";
const NETSH_EXE: &str = "C:\\Windows\\System32\\netsh.exe";
const CURL_EXE: &str = "C:\\Windows\\System32\\curl.exe";
const POWERSHELL_EXE: &str = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe";

const GITHUB_RELEASES_LATEST_API: &str =
    "https://api.github.com/repos/asdofficial/aerocam/releases/latest";
const ALLOWED_UPDATE_PREFIX: &str =
    "https://github.com/asdofficial/aerocam/releases/download/";
const MAX_METADATA_BYTES: usize = 512 * 1024;
const MAX_SIDECAR_BYTES: usize = 4096;
const MAX_INSTALLER_BYTES: u64 = 150 * 1024 * 1024;
const MIN_INSTALLER_BYTES: u64 = 1_000_000;

#[derive(Debug, Clone, Serialize)]
pub struct UpdateCheckResult {
    pub available: bool,
    pub current_version: String,
    pub latest_version: String,
    pub installer_name: Option<String>,
    pub has_sha256_sidecar: bool,
    pub release_url: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct PreparedUpdateInfo {
    pub version: String,
    pub installer_name: String,
    pub sha256: String,
    pub authenticode_status: String,
    pub requires_unsigned_confirmation: bool,
}

#[derive(Debug, Clone)]
pub struct PendingUpdate {
    pub info: PreparedUpdateInfo,
    pub staged_path: PathBuf,
}

#[derive(Debug, Clone, Deserialize)]
struct GithubReleaseAsset {
    name: String,
    browser_download_url: String,
    #[serde(default)]
    digest: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct GithubReleaseResponse {
    tag_name: String,
    #[serde(default)]
    html_url: Option<String>,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    assets: Vec<GithubReleaseAsset>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct ValidatedReleaseAssets {
    version: String,
    installer_name: String,
    installer_url: String,
    installer_digest: Option<String>,
    sidecar_name: String,
    sidecar_url: Option<String>,
    release_url: Option<String>,
}

pub(crate) fn random_hex_id() -> Result<String, String> {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).map_err(|e| format!("Gagal membuat ID acak: {}", e))?;
    Ok(bytes.iter().map(|b| format!("{:02x}", b)).collect())
}

pub(crate) fn get_local_app_root() -> Result<PathBuf, String> {
    let local_app =
        std::env::var("LOCALAPPDATA").map_err(|_| "LOCALAPPDATA tidak tersedia".to_string())?;
    let trimmed = local_app.trim();
    if trimmed.is_empty() {
        return Err("LOCALAPPDATA kosong".to_string());
    }
    Ok(PathBuf::from(trimmed).join("AeroCam"))
}

pub(crate) fn create_private_staging_dir(subdir: &str) -> Result<PathBuf, String> {
    let base = get_local_app_root()?.join(subdir);
    std::fs::create_dir_all(&base).map_err(|e| format!("Gagal membuat folder {}: {}", subdir, e))?;
    let job_dir = base.join(format!("job-{}", random_hex_id()?));
    std::fs::create_dir(&job_dir)
        .map_err(|e| format!("Gagal membuat folder staging privat: {}", e))?;
    Ok(job_dir)
}

pub(crate) fn compute_sha256_hex(path: &Path) -> Result<String, String> {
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

pub(crate) fn verify_sha256_ct(expected_hex: &str, actual_hex: &str) -> bool {
    let exp = expected_hex
        .trim()
        .trim_start_matches("sha256:")
        .to_ascii_lowercase();
    let act = actual_hex.trim().to_ascii_lowercase();
    if exp.len() != 64 || act.len() != 64 {
        return false;
    }
    if !exp.bytes().all(|b| b.is_ascii_hexdigit()) || !act.bytes().all(|b| b.is_ascii_hexdigit()) {
        return false;
    }
    exp.as_bytes().ct_eq(act.as_bytes()).into()
}

fn validate_https_url(url: &str) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("URL harus memakai HTTPS".to_string());
    }
    if url.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err("URL mengandung karakter tidak valid".to_string());
    }
    Ok(())
}

pub(crate) fn safe_https_download(
    url: &str,
    dest: &Path,
    max_bytes: u64,
    timeout_secs: u64,
) -> Result<(), String> {
    validate_https_url(url)?;
    let dest_str = dest.to_string_lossy().to_string();
    let max_bytes_str = max_bytes.to_string();
    let timeout_str = timeout_secs.to_string();

    let out = Command::new(CURL_EXE)
        .args([
            "-q",
            "-fsSL",
            "--proto",
            "=https",
            "--proto-redir",
            "=https",
            "--tlsv1.2",
            "--max-redirs",
            "5",
            "--connect-timeout",
            "15",
            "--max-time",
            &timeout_str,
            "--max-filesize",
            &max_bytes_str,
            "--retry",
            "2",
            "-H",
            "User-Agent: AeroCam-Desktop",
            "-o",
            &dest_str,
            "--",
            url,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Gagal menjalankan curl: {}", e))?;

    if !out.status.success() {
        let _ = std::fs::remove_file(dest);
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "Unduhan HTTPS gagal".to_string()
        } else {
            format!("Unduhan HTTPS gagal: {}", stderr)
        });
    }

    let meta = std::fs::metadata(dest).map_err(|e| e.to_string())?;
    if meta.len() > max_bytes {
        let _ = std::fs::remove_file(dest);
        return Err("Ukuran file melebihi batas aman".to_string());
    }
    Ok(())
}

pub(crate) fn safe_https_get_text(
    url: &str,
    accept_header: Option<&str>,
    max_bytes: usize,
    timeout_secs: u64,
) -> Result<String, String> {
    validate_https_url(url)?;
    let max_bytes_str = max_bytes.to_string();
    let timeout_str = timeout_secs.to_string();

    let mut cmd = Command::new(CURL_EXE);
    cmd.args([
        "-q",
        "-fsSL",
        "--proto",
        "=https",
        "--proto-redir",
        "=https",
        "--tlsv1.2",
        "--max-redirs",
        "5",
        "--connect-timeout",
        "15",
        "--max-time",
        &timeout_str,
        "--max-filesize",
        &max_bytes_str,
        "-H",
        "User-Agent: AeroCam-Desktop",
    ]);
    if let Some(acc) = accept_header {
        cmd.args(["-H", &format!("Accept: {}", acc)]);
    }
    let out = cmd
        .args(["--", url])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Gagal menjalankan curl: {}", e))?;

    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "Permintaan HTTPS gagal".to_string()
        } else {
            format!("Permintaan HTTPS gagal: {}", stderr)
        });
    }
    if out.stdout.len() > max_bytes {
        return Err("Respons server melebihi batas ukuran".to_string());
    }
    String::from_utf8(out.stdout).map_err(|_| "Respons server bukan UTF-8 valid".to_string())
}

pub fn parse_stable_semver(raw: &str) -> Option<(u32, u32, u32)> {
    let base = raw.split('|').next()?.trim();
    let clean = base.strip_prefix('v').or_else(|| base.strip_prefix('V')).unwrap_or(base);
    if clean.contains('-') || clean.contains('+') {
        return None;
    }
    let mut parts = clean.split('.');
    let major: u32 = parts.next()?.parse().ok()?;
    let minor: u32 = parts.next()?.parse().ok()?;
    let patch: u32 = parts.next()?.parse().ok()?;
    if parts.next().is_some() {
        return None;
    }
    Some((major, minor, patch))
}

pub fn is_newer_semver(latest: &str, current: &str) -> bool {
    match (parse_stable_semver(latest), parse_stable_semver(current)) {
        (Some(l), Some(c)) => l > c,
        _ => false,
    }
}

pub fn parse_sha256_sidecar(content: &str, expected_filename: &str) -> Result<String, String> {
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        let hash = parts
            .next()
            .ok_or_else(|| "Format sidecar .sha256 tidak valid".to_string())?;
        let fname_raw = parts
            .next()
            .ok_or_else(|| "Nama file pada sidecar .sha256 tidak ditemukan".to_string())?;
        if parts.next().is_some() {
            return Err("Baris sidecar .sha256 memiliki kolom berlebih".to_string());
        }
        let fname = fname_raw.trim_start_matches('*');
        if fname != expected_filename {
            return Err(format!(
                "Nama file sidecar tidak cocok (diharapkan {}, ditemukan {})",
                expected_filename, fname
            ));
        }
        let lower = hash.to_ascii_lowercase();
        if lower.len() != 64 || !lower.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err("Hash SHA-256 pada sidecar tidak valid".to_string());
        }
        return Ok(lower);
    }
    Err("File sidecar .sha256 kosong".to_string())
}

fn select_release_assets(release: &GithubReleaseResponse) -> Result<ValidatedReleaseAssets, String> {
    if release.draft || release.prerelease {
        return Err("Rilis terbaru adalah draft atau prerelease".to_string());
    }
    let (maj, min, pat) = parse_stable_semver(&release.tag_name)
        .ok_or_else(|| format!("Tag rilis bukan semver stabil: {}", release.tag_name))?;
    let version = format!("{}.{}.{}", maj, min, pat);
    let expected_prefix = format!("{}{}/", ALLOWED_UPDATE_PREFIX, release.tag_name.trim());
    let expected_installer = format!("Aerocam_{}_x64-setup.exe", version);
    let expected_sidecar = format!("{}.sha256", expected_installer);

    let installer = release
        .assets
        .iter()
        .find(|a| a.name == expected_installer)
        .ok_or_else(|| format!("Asset installer resmi {} tidak ditemukan", expected_installer))?;

    let expected_installer_url = format!("{}{}", expected_prefix, expected_installer);
    if installer.browser_download_url != expected_installer_url {
        return Err("URL installer tidak cocok dengan repositori resmi".to_string());
    }

    let sidecar_url = release
        .assets
        .iter()
        .find(|a| a.name == expected_sidecar)
        .and_then(|a| {
            let expected_url = format!("{}{}", expected_prefix, expected_sidecar);
            if a.browser_download_url == expected_url {
                Some(a.browser_download_url.clone())
            } else {
                None
            }
        });

    Ok(ValidatedReleaseAssets {
        version,
        installer_name: expected_installer,
        installer_url: installer.browser_download_url.clone(),
        installer_digest: installer.digest.clone(),
        sidecar_name: expected_sidecar,
        sidecar_url,
        release_url: release.html_url.clone(),
    })
}

fn fetch_latest_release() -> Result<GithubReleaseResponse, String> {
    let body = safe_https_get_text(
        GITHUB_RELEASES_LATEST_API,
        Some("application/vnd.github+json"),
        MAX_METADATA_BYTES,
        20,
    )?;
    serde_json::from_str::<GithubReleaseResponse>(&body)
        .map_err(|e| format!("Metadata rilis GitHub tidak valid: {}", e))
}

pub fn check_for_update_backend(current_version: &str) -> Result<UpdateCheckResult, String> {
    let current_clean = parse_stable_semver(current_version)
        .map(|(a, b, c)| format!("{}.{}.{}", a, b, c))
        .unwrap_or_else(|| current_version.split('|').next().unwrap_or("0.0.0").trim().to_string());

    let release = fetch_latest_release()?;
    let assets = select_release_assets(&release)?;
    let available = is_newer_semver(&assets.version, &current_clean);

    Ok(UpdateCheckResult {
        available,
        current_version: current_clean,
        latest_version: assets.version,
        installer_name: if available {
            Some(assets.installer_name)
        } else {
            None
        },
        has_sha256_sidecar: assets.sidecar_url.is_some(),
        release_url: assets.release_url,
    })
}

pub fn get_authenticode_status(path: &Path) -> String {
    let p_str = path.to_string_lossy().replace('\'', "''");
    let ps_cmd = format!("(Get-AuthenticodeSignature -LiteralPath '{}').Status", p_str);
    match Command::new(POWERSHELL_EXE)
        .args(["-NoProfile", "-Command", &ps_cmd])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        Ok(out) if out.status.success() => {
            let status = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if status.is_empty() {
                "UnknownError".to_string()
            } else {
                status
            }
        }
        _ => "UnknownError".to_string(),
    }
}

pub fn prepare_update_backend(current_version: &str) -> Result<PendingUpdate, String> {
    let release = fetch_latest_release()?;
    let assets = select_release_assets(&release)?;

    if !is_newer_semver(&assets.version, current_version) {
        return Err("Versi terpasang sudah terbaru atau lebih baru".to_string());
    }

    let sidecar_url = assets.sidecar_url.ok_or_else(|| {
        format!(
            "Update diblokir (fail-closed): file checksum resmi {} tidak tersedia di rilis v{}",
            assets.sidecar_name, assets.version
        )
    })?;

    let sidecar_text = safe_https_get_text(&sidecar_url, None, MAX_SIDECAR_BYTES, 20)?;
    let expected_sha256 = parse_sha256_sidecar(&sidecar_text, &assets.installer_name)?;

    if let Some(ref gh_digest) = assets.installer_digest {
        if !verify_sha256_ct(gh_digest, &expected_sha256) {
            return Err(
                "Update diblokir: digest GitHub tidak cocok dengan file sidecar .sha256"
                    .to_string(),
            );
        }
    }

    let job_dir = create_private_staging_dir("updates")?;
    let staged_path = job_dir.join(&assets.installer_name);

    if let Err(e) = safe_https_download(
        &assets.installer_url,
        &staged_path,
        MAX_INSTALLER_BYTES,
        300,
    ) {
        let _ = std::fs::remove_dir_all(&job_dir);
        return Err(e);
    }

    let meta = std::fs::metadata(&staged_path).map_err(|e| {
        let _ = std::fs::remove_dir_all(&job_dir);
        e.to_string()
    })?;
    if meta.len() < MIN_INSTALLER_BYTES {
        let _ = std::fs::remove_dir_all(&job_dir);
        return Err("File installer tidak lengkap".to_string());
    }

    let actual_sha256 = compute_sha256_hex(&staged_path).inspect_err(|_| {
        let _ = std::fs::remove_dir_all(&job_dir);
    })?;

    if !verify_sha256_ct(&expected_sha256, &actual_sha256) {
        let _ = std::fs::remove_dir_all(&job_dir);
        return Err(
            "Update ditolak: verifikasi SHA-256 gagal (file rusak atau dimodifikasi)".to_string(),
        );
    }

    let auth_status = get_authenticode_status(&staged_path);
    let requires_unsigned_confirmation = match auth_status.as_str() {
        "Valid" => false,
        "NotSigned" => true,
        other => {
            let _ = std::fs::remove_dir_all(&job_dir);
            return Err(format!(
                "Update ditolak: status tanda tangan digital tidak aman ({})",
                other
            ));
        }
    };

    Ok(PendingUpdate {
        info: PreparedUpdateInfo {
            version: assets.version,
            installer_name: assets.installer_name,
            sha256: actual_sha256,
            authenticode_status: auth_status,
            requires_unsigned_confirmation,
        },
        staged_path,
    })
}

pub fn launch_prepared_update(
    app: &tauri::AppHandle,
    pending: &PendingUpdate,
    allow_unsigned: bool,
) -> Result<(), String> {
    if pending.info.requires_unsigned_confirmation && !allow_unsigned {
        return Err(
            "Installer berstatus NotSigned. Konfirmasi pengguna diperlukan sebelum dijalankan."
                .to_string(),
        );
    }
    if !pending.staged_path.exists() {
        return Err("File installer yang disiapkan tidak lagi ditemukan".to_string());
    }

    // Re-verify SHA-256 right before launching to prevent TOCTOU tampering
    let recheck_sha = compute_sha256_hex(&pending.staged_path)?;
    if !verify_sha256_ct(&pending.info.sha256, &recheck_sha) {
        let _ = std::fs::remove_file(&pending.staged_path);
        return Err("Update ditolak: checksum file berubah sebelum dijalankan".to_string());
    }

    let dest_str = pending.staged_path.to_string_lossy().to_string();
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
        return Err(format!("Gagal menjalankan installer (kode {})", ret as isize));
    }

    app.exit(0);
    Ok(())
}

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
        Err(format!("ShellExecuteW gagal (kode {})", ret as isize))
    } else {
        Ok(())
    }
}

pub fn register_vcam_dll(app: &tauri::AppHandle) -> Result<(), String> {
    let dll = find_vcam_dll(app).ok_or_else(|| "AerocamVcam.dll tidak ditemukan".to_string())?;
    let params = format!("/s \"{}\"", dll.display());
    run_elevated(REGSVR32_EXE, &params)
}

pub fn unregister_vcam_dll(app: &tauri::AppHandle) -> Result<(), String> {
    let dll = find_vcam_dll(app).ok_or_else(|| "AerocamVcam.dll tidak ditemukan".to_string())?;
    let params = format!("/u /s \"{}\"", dll.display());
    run_elevated(REGSVR32_EXE, &params)
}

fn run_elevated_and_wait(exe: &str, params: &str) -> Result<u32, String> {
    let mut verb_w: Vec<u16> = "runas".encode_utf16().collect();
    verb_w.push(0);
    let mut exe_w: Vec<u16> = exe.encode_utf16().collect();
    exe_w.push(0);
    let mut params_w: Vec<u16> = params.encode_utf16().collect();
    params_w.push(0);

    let mut sei: SHELLEXECUTEINFOW = unsafe { std::mem::zeroed() };
    sei.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
    sei.fMask = SEE_MASK_NOCLOSEPROCESS;
    sei.lpVerb = verb_w.as_ptr();
    sei.lpFile = exe_w.as_ptr();
    sei.lpParameters = params_w.as_ptr();
    sei.nShow = SW_SHOWNORMAL;

    let ok = unsafe { ShellExecuteExW(&mut sei) };
    if ok == 0 {
        return Err("Izin administrator (UAC) dibatalkan atau gagal dibuka".to_string());
    }
    let mut exit_code: u32 = 0;
    if !sei.hProcess.is_null() {
        unsafe {
            WaitForSingleObject(sei.hProcess, INFINITE);
            GetExitCodeProcess(sei.hProcess, &mut exit_code);
            CloseHandle(sei.hProcess);
        }
    }
    Ok(exit_code)
}

fn find_webview2_exes() -> Vec<String> {
    let mut found = Vec::new();
    for base in [
        "C:\\Program Files (x86)\\Microsoft\\EdgeWebView\\Application",
        "C:\\Program Files\\Microsoft\\EdgeWebView\\Application",
    ] {
        if let Ok(entries) = std::fs::read_dir(base) {
            for entry in entries.flatten() {
                let candidate = entry.path().join("msedgewebview2.exe");
                if candidate.is_file() {
                    let s = candidate.to_string_lossy().to_string();
                    if !s.contains('"') && !s.chars().any(|c| c.is_control()) {
                        found.push(s);
                    }
                }
            }
        }
    }
    found
}

/// Runs inside the single elevated helper process (`--configure-firewall`).
/// Derives exe path and port internally; never accepts arbitrary CLI arguments.
pub fn configure_firewall_elevated_inner(port: u16) -> Result<(), String> {
    if port < 1024 {
        return Err("Port firewall tidak valid".to_string());
    }
    let exe = std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .map_err(|e| e.to_string())?;

    if exe.contains('"') || exe.chars().any(|c| c.is_control()) {
        return Err("Path aplikasi tidak valid untuk aturan firewall".to_string());
    }

    let port_arg = format!("localport={}", port);
    let program_arg = format!("program={}", exe);

    let _ = Command::new(NETSH_EXE)
        .args([
            "advfirewall",
            "firewall",
            "delete",
            "rule",
            "name=Aerocam LAN",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .status();

    let lan_status = Command::new(NETSH_EXE)
        .args([
            "advfirewall",
            "firewall",
            "add",
            "rule",
            "name=Aerocam LAN",
            "dir=in",
            "action=allow",
            "protocol=TCP",
            &port_arg,
            "profile=private,domain",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("Gagal menjalankan netsh (LAN): {}", e))?;

    if !lan_status.success() {
        return Err("Gagal menambahkan aturan firewall Aerocam LAN".to_string());
    }

    let _ = Command::new(NETSH_EXE)
        .args([
            "advfirewall",
            "firewall",
            "delete",
            "rule",
            "name=Aerocam WebRTC",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .status();

    let rtc_status = Command::new(NETSH_EXE)
        .args([
            "advfirewall",
            "firewall",
            "add",
            "rule",
            "name=Aerocam WebRTC",
            "dir=in",
            "action=allow",
            &program_arg,
            "profile=private,domain",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("Gagal menjalankan netsh (WebRTC): {}", e))?;

    if !rtc_status.success() {
        return Err("Gagal menambahkan aturan firewall Aerocam WebRTC".to_string());
    }

    // Allow inbound WebRTC UDP on WebView2 runtime (where Tauri's RTCPeerConnection runs)
    let _ = Command::new(NETSH_EXE)
        .args([
            "advfirewall",
            "firewall",
            "delete",
            "rule",
            "name=Aerocam WebView2 WebRTC",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .status();

    for wv_exe in find_webview2_exes() {
        let wv_arg = format!("program={}", wv_exe);
        let _ = Command::new(NETSH_EXE)
            .args([
                "advfirewall",
                "firewall",
                "add",
                "rule",
                "name=Aerocam WebView2 WebRTC",
                "dir=in",
                "action=allow",
                "protocol=UDP",
                &wv_arg,
                "profile=private,domain",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .status();
    }

    Ok(())
}

pub fn add_firewall_rule(_port: u16) -> Result<(), String> {
    let exe = std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .map_err(|e| e.to_string())?;

    if exe.contains('"') || exe.chars().any(|c| c.is_control()) {
        return Err("Path aplikasi tidak valid untuk aturan firewall".to_string());
    }

    // Single UAC elevation launching our own binary with fixed `--configure-firewall` flag
    let code = run_elevated_and_wait(&exe, "--configure-firewall")?;
    if code != 0 {
        return Err(format!("Konfigurasi firewall gagal (kode {})", code));
    }
    Ok(())
}

pub fn set_hud_window_mode(app: &tauri::AppHandle, enabled: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_parsing_and_comparison() {
        assert_eq!(parse_stable_semver("v1.1.0"), Some((1, 1, 0)));
        assert_eq!(parse_stable_semver("1.0.6 | ASD"), Some((1, 0, 6)));
        assert_eq!(parse_stable_semver("v1.2.0-rc1"), None);
        assert!(is_newer_semver("v1.1.0", "1.0.6"));
        assert!(!is_newer_semver("v1.0.6", "1.0.6"));
        assert!(!is_newer_semver("v1.0.5", "1.0.6"));
        assert!(!is_newer_semver("v1.2.0-beta.1", "1.0.6"));
    }

    #[test]
    fn sha256_sidecar_validation_accepts_exact_and_rejects_tamper() {
        let hash = "a".repeat(64);
        let good = format!("{}  Aerocam_1.1.0_x64-setup.exe\n", hash);
        assert_eq!(
            parse_sha256_sidecar(&good, "Aerocam_1.1.0_x64-setup.exe").unwrap(),
            hash
        );

        let star = format!("{} *Aerocam_1.1.0_x64-setup.exe", hash.to_uppercase());
        assert_eq!(
            parse_sha256_sidecar(&star, "Aerocam_1.1.0_x64-setup.exe").unwrap(),
            hash
        );

        // Wrong filename rejected
        let wrong_file = format!("{}  Other.exe", hash);
        assert!(parse_sha256_sidecar(&wrong_file, "Aerocam_1.1.0_x64-setup.exe").is_err());

        // Short hash rejected
        assert!(parse_sha256_sidecar("abcd  Aerocam_1.1.0_x64-setup.exe", "Aerocam_1.1.0_x64-setup.exe").is_err());

        // Empty rejected
        assert!(parse_sha256_sidecar("", "Aerocam_1.1.0_x64-setup.exe").is_err());
    }

    #[test]
    fn verify_sha256_constant_time_works() {
        let a = "0123456789abcdef".repeat(4);
        let b = format!("sha256:{}", a.to_uppercase());
        let mut c = a.clone();
        c.replace_range(0..1, "f");
        assert!(verify_sha256_ct(&b, &a));
        assert!(!verify_sha256_ct(&a, &c));
        assert!(!verify_sha256_ct("short", &a));
    }

    #[test]
    fn select_release_assets_enforces_canonical_urls_and_names() {
        let release = GithubReleaseResponse {
            tag_name: "v1.1.0".to_string(),
            html_url: Some("https://github.com/asdofficial/aerocam/releases/tag/v1.1.0".to_string()),
            draft: false,
            prerelease: false,
            assets: vec![
                GithubReleaseAsset {
                    name: "Aerocam_1.1.0_x64-setup.exe".to_string(),
                    browser_download_url: "https://github.com/asdofficial/aerocam/releases/download/v1.1.0/Aerocam_1.1.0_x64-setup.exe".to_string(),
                    digest: Some(format!("sha256:{}", "b".repeat(64))),
                },
                GithubReleaseAsset {
                    name: "Aerocam_1.1.0_x64-setup.exe.sha256".to_string(),
                    browser_download_url: "https://github.com/asdofficial/aerocam/releases/download/v1.1.0/Aerocam_1.1.0_x64-setup.exe.sha256".to_string(),
                    digest: None,
                },
            ],
        };
        let selected = select_release_assets(&release).expect("valid release");
        assert_eq!(selected.version, "1.1.0");
        assert!(selected.sidecar_url.is_some());

        // Foreign host rejected
        let mut bad = release.clone();
        bad.assets[0].browser_download_url =
            "https://evil.example/Aerocam_1.1.0_x64-setup.exe".to_string();
        assert!(select_release_assets(&bad).is_err());

        // Prerelease rejected
        let mut pre = release;
        pre.prerelease = true;
        assert!(select_release_assets(&pre).is_err());
    }
}
