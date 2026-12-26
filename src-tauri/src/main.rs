#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if std::env::args().any(|a| a == "--configure-firewall") {
        let code = aerocam_lib::run_firewall_helper();
        std::process::exit(code);
    }
    aerocam_lib::run()
}
