use rcgen::{CertificateParams, DnType, KeyPair, SanType};
use std::fs;
use std::net::IpAddr;
use std::os::windows::ffi::OsStrExt;
use std::os::windows::io::FromRawHandle;
use std::path::{Path, PathBuf};
use std::ptr::null_mut;
use windows_sys::Win32::Foundation::{CloseHandle, LocalFree, HANDLE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::Security::Authorization::{
    ConvertSidToStringSidW, ConvertStringSecurityDescriptorToSecurityDescriptorW,
    SetNamedSecurityInfoW, SDDL_REVISION_1, SE_FILE_OBJECT,
};
use windows_sys::Win32::Security::{
    GetSecurityDescriptorDacl, GetTokenInformation, TokenUser, DACL_SECURITY_INFORMATION,
    PROTECTED_DACL_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR, SECURITY_ATTRIBUTES,
    TOKEN_QUERY, TOKEN_USER,
};
use windows_sys::Win32::Storage::FileSystem::{
    CreateFileW, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, FILE_FLAG_OPEN_REPARSE_POINT,
    FILE_GENERIC_WRITE,
};
use windows_sys::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

pub struct TlsPaths {
    pub cert_path: PathBuf,
    pub key_path: PathBuf,
}

fn current_user_sid_string() -> Result<String, String> {
    unsafe {
        let mut token: HANDLE = null_mut();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
            return Err("Gagal membuka token proses untuk SID pemilik".to_string());
        }

        let mut needed: u32 = 0;
        let _ = GetTokenInformation(token, TokenUser, null_mut(), 0, &mut needed);
        if needed == 0 {
            CloseHandle(token);
            return Err("Gagal mengukur buffer TokenUser".to_string());
        }

        let mut buf = vec![0u8; needed as usize];
        let ok = GetTokenInformation(
            token,
            TokenUser,
            buf.as_mut_ptr() as *mut _,
            needed,
            &mut needed,
        );
        CloseHandle(token);
        if ok == 0 {
            return Err("Gagal membaca SID user dari token proses".to_string());
        }

        let user = &*(buf.as_ptr() as *const TOKEN_USER);
        let mut sid_ptr: *mut u16 = null_mut();
        if ConvertSidToStringSidW(user.User.Sid, &mut sid_ptr) == 0 || sid_ptr.is_null() {
            return Err("Gagal mengonversi SID ke string".to_string());
        }

        let mut len = 0usize;
        while *sid_ptr.add(len) != 0 {
            len += 1;
        }
        let slice = std::slice::from_raw_parts(sid_ptr, len);
        let sid_str = String::from_utf16_lossy(slice);
        LocalFree(sid_ptr as *mut _);
        Ok(sid_str)
    }
}

fn build_owner_only_sddl(sid: &str) -> String {
    // Protected DACL: grant Full Access only to current user SID and SYSTEM
    format!("D:P(A;;FA;;;{})(A;;FA;;;SY)", sid)
}

fn sddl_to_security_descriptor(sddl: &str) -> Result<PSECURITY_DESCRIPTOR, String> {
    let mut wide: Vec<u16> = sddl.encode_utf16().collect();
    wide.push(0);
    let mut sd: PSECURITY_DESCRIPTOR = null_mut();
    let ok = unsafe {
        ConvertStringSecurityDescriptorToSecurityDescriptorW(
            wide.as_ptr(),
            SDDL_REVISION_1,
            &mut sd,
            null_mut(),
        )
    };
    if ok == 0 || sd.is_null() {
        return Err("Gagal membuat Security Descriptor owner-only".to_string());
    }
    Ok(sd)
}

fn apply_owner_acl_to_existing(path: &Path, sid: &str) -> Result<(), String> {
    let sddl = build_owner_only_sddl(sid);
    let sd = sddl_to_security_descriptor(&sddl)?;
    let mut dacl_present: i32 = 0;
    let mut dacl_defaulted: i32 = 0;
    let mut dacl = null_mut();

    let res = unsafe {
        let ok = GetSecurityDescriptorDacl(sd, &mut dacl_present, &mut dacl, &mut dacl_defaulted);
        if ok == 0 || dacl_present == 0 || dacl.is_null() {
            LocalFree(sd);
            return Err("Gagal mengekstrak DACL dari Security Descriptor".to_string());
        }
        let mut wide_path: Vec<u16> = path.as_os_str().encode_wide().collect();
        wide_path.push(0);
        let err = SetNamedSecurityInfoW(
            wide_path.as_mut_ptr(),
            SE_FILE_OBJECT,
            DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
            null_mut(),
            null_mut(),
            dacl,
            null_mut(),
        );
        LocalFree(sd);
        err
    };

    if res != 0 {
        return Err(format!("Gagal menerapkan ACL owner-only pada kunci TLS (kode {})", res));
    }
    Ok(())
}

/// Creates a new key file with owner-only SID DACL at file creation time (no race window),
/// writes key bytes, then atomically replaces the target path.
fn write_private_key_secure(key_path: &Path, key_pem: &[u8], sid: &str) -> Result<(), String> {
    let sddl = build_owner_only_sddl(sid);
    let sd = sddl_to_security_descriptor(&sddl)?;

    let mut rand_bytes = [0u8; 8];
    getrandom::fill(&mut rand_bytes).map_err(|e| format!("Gagal membuat nama temp kunci: {}", e))?;
    let suffix: String = rand_bytes.iter().map(|b| format!("{:02x}", b)).collect();
    let tmp_path = key_path.with_extension(format!("tmp.{}", suffix));

    let mut wide_tmp: Vec<u16> = tmp_path.as_os_str().encode_wide().collect();
    wide_tmp.push(0);

    let sa = SECURITY_ATTRIBUTES {
        nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
        lpSecurityDescriptor: sd,
        bInheritHandle: 0,
    };

    let handle = unsafe {
        let h = CreateFileW(
            wide_tmp.as_ptr(),
            FILE_GENERIC_WRITE,
            0, // Exclusive access during creation
            &sa as *const SECURITY_ATTRIBUTES,
            CREATE_NEW,
            FILE_ATTRIBUTE_NORMAL | FILE_FLAG_OPEN_REPARSE_POINT,
            null_mut(),
        );
        LocalFree(sd);
        h
    };

    if handle == INVALID_HANDLE_VALUE || handle.is_null() {
        return Err("Gagal membuat file kunci TLS privat dengan ACL owner-only".to_string());
    }

    {
        use std::io::Write;
        let mut file = unsafe { std::fs::File::from_raw_handle(handle as _) };
        if let Err(e) = file.write_all(key_pem) {
            drop(file);
            let _ = fs::remove_file(&tmp_path);
            return Err(format!("Gagal menulis kunci TLS: {}", e));
        }
        let _ = file.sync_all();
    }

    if key_path.exists() {
        let _ = fs::remove_file(key_path);
    }
    if let Err(e) = fs::rename(&tmp_path, key_path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("Gagal memindahkan kunci TLS privat: {}", e));
    }
    Ok(())
}

pub fn ensure_tls_cert(data_dir: &Path, ips: &[String]) -> Result<TlsPaths, String> {
    let cert_path = data_dir.join("aerocam_cert.pem");
    let key_path = data_dir.join("aerocam_key.pem");
    let meta_path = data_dir.join("aerocam_san.txt");

    let sid = current_user_sid_string()?;

    let mut all_ips = ips.to_vec();
    all_ips.sort();
    all_ips.dedup();
    let san_signature = all_ips.join(",");

    if cert_path.exists() && key_path.exists() && meta_path.exists() {
        if let Ok(saved_sig) = fs::read_to_string(&meta_path) {
            if saved_sig.trim() == san_signature {
                // Fail-closed: ensure existing key has strict owner-only SID ACL before reuse
                apply_owner_acl_to_existing(&key_path, &sid)?;
                return Ok(TlsPaths { cert_path, key_path });
            }
        }
    }

    let mut params =
        CertificateParams::new(vec!["localhost".to_string(), "aerocam.local".to_string()])
            .map_err(|e| e.to_string())?;
    params
        .distinguished_name
        .push(DnType::CommonName, "AeroCam Local LAN");
    params
        .subject_alt_names
        .push(SanType::IpAddress(IpAddr::V4(std::net::Ipv4Addr::LOCALHOST)));

    for ip_str in &all_ips {
        if let Ok(ip) = ip_str.parse::<IpAddr>() {
            params.subject_alt_names.push(SanType::IpAddress(ip));
        }
    }

    let key_pair = KeyPair::generate().map_err(|e| e.to_string())?;
    let cert = params.self_signed(&key_pair).map_err(|e| e.to_string())?;

    fs::create_dir_all(data_dir).map_err(|e| e.to_string())?;
    fs::write(&cert_path, cert.pem()).map_err(|e| e.to_string())?;
    write_private_key_secure(&key_path, key_pair.serialize_pem().as_bytes(), &sid)?;
    fs::write(&meta_path, san_signature).map_err(|e| e.to_string())?;

    Ok(TlsPaths { cert_path, key_path })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_current_user_sid_and_writes_private_key() {
        let sid = current_user_sid_string().expect("current SID");
        assert!(sid.starts_with("S-1-"), "unexpected SID format: {}", sid);

        let dir = std::env::temp_dir().join(format!(
            "aerocam_tls_test_{}",
            crate::system::random_hex_id().unwrap()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let key_path = dir.join("test_key.pem");

        write_private_key_secure(&key_path, b"dummy-key-material", &sid)
            .expect("secure write");
        assert_eq!(std::fs::read(&key_path).unwrap(), b"dummy-key-material");
        apply_owner_acl_to_existing(&key_path, &sid).expect("re-apply ACL");

        let _ = std::fs::remove_dir_all(&dir);
    }
}
