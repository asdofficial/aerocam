use rcgen::{CertificateParams, DnType, KeyPair, SanType};
use std::fs;
use std::net::IpAddr;
use std::path::PathBuf;

pub struct TlsPaths {
    pub cert_path: PathBuf,
    pub key_path: PathBuf,
}

pub fn ensure_tls_cert(data_dir: &PathBuf, ips: &[String]) -> Result<TlsPaths, String> {
    let cert_path = data_dir.join("aerocam_cert.pem");
    let key_path = data_dir.join("aerocam_key.pem");
    let meta_path = data_dir.join("aerocam_san.txt");

    let mut all_ips = ips.to_vec();
    all_ips.sort();
    all_ips.dedup();
    let san_signature = all_ips.join(",");

    if cert_path.exists() && key_path.exists() && meta_path.exists() {
        if let Ok(saved_sig) = fs::read_to_string(&meta_path) {
            if saved_sig.trim() == san_signature {
                return Ok(TlsPaths { cert_path, key_path });
            }
        }
    }

    let mut params = CertificateParams::new(vec!["localhost".to_string(), "aerocam.local".to_string()])
        .map_err(|e| e.to_string())?;
    params.distinguished_name.push(DnType::CommonName, "Aerocam Local LAN");
    params.subject_alt_names.push(SanType::IpAddress(IpAddr::V4(std::net::Ipv4Addr::LOCALHOST)));

    for ip_str in &all_ips {
        if let Ok(ip) = ip_str.parse::<IpAddr>() {
            params.subject_alt_names.push(SanType::IpAddress(ip));
        }
    }

    let key_pair = KeyPair::generate().map_err(|e| e.to_string())?;
    let cert = params.self_signed(&key_pair).map_err(|e| e.to_string())?;

    fs::create_dir_all(data_dir).map_err(|e| e.to_string())?;
    fs::write(&cert_path, cert.pem()).map_err(|e| e.to_string())?;
    fs::write(&key_path, key_pair.serialize_pem()).map_err(|e| e.to_string())?;
    fs::write(&meta_path, san_signature).map_err(|e| e.to_string())?;

    Ok(TlsPaths { cert_path, key_path })
}
