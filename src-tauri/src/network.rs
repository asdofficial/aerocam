use serde::Serialize;
use std::net::IpAddr;

#[derive(Debug, Clone, Serialize)]
pub struct NetworkInterfaceInfo {
    pub name: String,
    pub ip: String,
    pub score: i32,
    pub kind: String, // "usb" | "wifi" | "ethernet" | "virtual"
}

fn classify_and_score(name: &str, ip: &str) -> (String, i32) {
    let lower = name.to_lowercase();
    let mut score = 0;

    let is_usb = lower.contains("apple mobile device")
        || lower.contains("iphone")
        || lower.contains("rndis")
        || lower.contains("android")
        || lower.contains("usb")
        || ip.starts_with("172.20.10.")
        || ip.starts_with("192.168.42.");

    if is_usb {
        return ("usb".to_string(), 110);
    }

    let is_virtual = lower.contains("virtualbox")
        || lower.contains("vmware")
        || lower.contains("vethernet")
        || lower.contains("wsl")
        || lower.contains("hyper-v")
        || lower.contains("tailscale")
        || lower.contains("zerotier")
        || ip.starts_with("192.168.56.")
        || ip.starts_with("169.254.");

    if ip.starts_with("192.168.1.") || ip.starts_with("192.168.0.") {
        score += 50;
    } else if ip.starts_with("192.168.") {
        score += 40;
    } else if ip.starts_with("10.") {
        score += 30;
    } else if ip.starts_with("172.") {
        score += 10;
    }

    let kind = if is_virtual {
        score -= 100;
        "virtual"
    } else if lower.contains("wi-fi") || lower.contains("wlan") || lower.contains("wireless") {
        score += 40;
        "wifi"
    } else if lower.contains("ethernet") || lower.contains("lan") {
        score += 30;
        "ethernet"
    } else {
        "ethernet"
    };

    (kind.to_string(), score)
}

pub fn list_lan_interfaces() -> Vec<NetworkInterfaceInfo> {
    let mut list = Vec::new();
    if let Ok(ifaces) = if_addrs::get_if_addrs() {
        for iface in ifaces {
            if iface.is_loopback() {
                continue;
            }
            if let IpAddr::V4(v4) = iface.ip() {
                let ip = v4.to_string();
                if ip.starts_with("169.254.") {
                    continue;
                }
                let (kind, score) = classify_and_score(&iface.name, &ip);
                list.push(NetworkInterfaceInfo {
                    name: iface.name,
                    ip,
                    score,
                    kind,
                });
            }
        }
    }
    list.sort_by(|a, b| b.score.cmp(&a.score));
    list
}
