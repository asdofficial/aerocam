use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AerocamConfig {
    pub ui_preset: String, // "continuity" | "hud" | "bento" | "hybrid" | "aurora"
    pub resolution: String, // "720p" | "1080p" | "4k"
    pub fps: u32,           // 30 | 60
    pub port: u16,          // default 8443
    pub mic_enabled: bool,
    pub audio_sink_id: String,
    pub mirror: bool,
    pub rotation: u32,      // 0 | 90 | 180 | 270
    pub exposure: i32,      // -50..50
    pub contrast: i32,      // -50..50
    pub saturation: i32,    // -50..50
    pub zoom: f32,          // 1.0..3.0
    pub color_preset: String, // "natural" | "vivid" | "studio" | "mono"
    pub guides: bool,
    pub always_on_top: bool,
    pub aspect_mode: String, // "cover" | "contain"
}

impl Default for AerocamConfig {
    fn default() -> Self {
        Self {
            ui_preset: "hybrid".to_string(),
            resolution: "1080p".to_string(),
            fps: 60,
            port: 8443,
            mic_enabled: true,
            audio_sink_id: "default".to_string(),
            mirror: true,
            rotation: 0,
            exposure: 0,
            contrast: 0,
            saturation: 0,
            zoom: 1.0,
            color_preset: "natural".to_string(),
            guides: false,
            always_on_top: false,
            aspect_mode: "cover".to_string(),
        }
    }
}

/// Portable-first data directory: `./data` next to exe if writable, else `%LOCALAPPDATA%\Aerocam`.
pub fn get_data_dir() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            let local_data = parent.join("data");
            if fs::create_dir_all(&local_data).is_ok() {
                return local_data;
            }
        }
    }
    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        let dir = PathBuf::from(local_app).join("Aerocam");
        let _ = fs::create_dir_all(&dir);
        return dir;
    }
    PathBuf::from("data")
}

pub fn load_config() -> AerocamConfig {
    let path = get_data_dir().join("config.json");
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(cfg) = serde_json::from_str::<AerocamConfig>(&raw) {
            return cfg;
        }
    }
    AerocamConfig::default()
}

pub fn save_config(cfg: &AerocamConfig) -> Result<(), String> {
    let dir = get_data_dir();
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join("config.json");
    let json = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())
}

pub fn get_version() -> String {
    include_str!("../../VERSION.txt").trim().to_string()
}
