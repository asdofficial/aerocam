use serde::Serialize;
use std::net::IpAddr;

#[derive(Debug, Clone, Serialize)]
pub struct NetworkInterfaceInfo {
    pub name: String,
    pub ip: String,
    pub score: i32,
}

fn score_interface(name: &str, ip: &str) -> i32 {
    let lower = name.to_lowercase();
    let mut score = 0;

    if ip.starts_with("192.168.1.") || ip.starts_with("192.168.0.") {
        score += 50;
    } else if ip.starts_with("192.168.") {
        score += 40;
    } else if ip.starts_with("10.") {
        score += 30;
    } else if ip.starts_with("172.") {
        score += 10;
    }

    if lower.contains("wi-fi") || lower.contains("wlan") || lower.contains("wireless") {
        score += 40;
    } else if lower.contains("ethernet") || lower.contains("lan") {
        score += 30;
    }

    // Deprioritize virtual adapters
    if lower.contains("virtualbox")
        || lower.contains("vmware")
        || lower.contains("vethernet")
        || lower.contains("wsl")
        || lower.contains("hyper-v")
        || lower.contains("tailscale")
        || lower.contains("zerotier")
        || ip.starts_with("192.168.56.")
        || ip.starts_with("169.254.")
    {
        score -= 100;
    }

    score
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
                let score = score_interface(&iface.name, &ip);
                list.push(NetworkInterfaceInfo {
                    name: iface.name,
                    ip,
                    score,
                });
            }
        }
    }
    list.sort_by(|a, b| b.score.cmp(&a.score));
    list
}
