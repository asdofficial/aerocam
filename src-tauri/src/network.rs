use serde::{Deserialize, Serialize};
use std::net::IpAddr;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum NetworkKind {
    Usb,
    Wifi,
    Ethernet,
    Virtual,
}

#[derive(Debug, Clone, Serialize)]
pub struct NetworkInterfaceInfo {
    pub name: String,
    pub ip: String,
    pub score: i32,
    pub kind: NetworkKind,
}

fn classify_and_score(name: &str, ip: &str) -> (NetworkKind, i32) {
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
        return (NetworkKind::Usb, 110);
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
        NetworkKind::Virtual
    } else if lower.contains("wi-fi") || lower.contains("wlan") || lower.contains("wireless") {
        score += 40;
        NetworkKind::Wifi
    } else {
        score += 30;
        NetworkKind::Ethernet
    };

    (kind, score)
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
    list.sort_by_key(|a| std::cmp::Reverse(a.score));
    list
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_usb_iphone_and_android() {
        let (kind_ios, score_ios) = classify_and_score("Apple Mobile Device Ethernet", "172.20.10.2");
        assert_eq!(kind_ios, NetworkKind::Usb);
        assert!(score_ios > 100);

        let (kind_and, _) = classify_and_score("Remote NDIS", "192.168.42.10");
        assert_eq!(kind_and, NetworkKind::Usb);
    }

    #[test]
    fn deprioritizes_virtual_adapters() {
        let (kind_v, score_v) = classify_and_score("VirtualBox Host-Only", "192.168.56.1");
        let (kind_w, score_w) = classify_and_score("Wi-Fi", "192.168.1.10");
        assert_eq!(kind_v, NetworkKind::Virtual);
        assert_eq!(kind_w, NetworkKind::Wifi);
        assert!(score_w > score_v);
    }
}
