use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

/// Two-mode UI layout (Mode Lengkap / Mode Ringkas) with backward-compatible
/// aliases for legacy v1.0.x configs.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UiPreset {
    #[serde(alias = "hybrid", alias = "continuity", alias = "bento", alias = "aurora")]
    Full,
    #[serde(alias = "hud")]
    Compact,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Resolution {
    #[serde(rename = "720p")]
    R720p,
    #[serde(rename = "1080p")]
    R1080p,
    #[serde(rename = "4k")]
    R4k,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ColorPreset {
    Natural,
    Vivid,
    Studio,
    Mono,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AspectMode {
    Cover,
    Contain,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AerocamConfig {
    pub ui_preset: UiPreset,
    pub resolution: Resolution,
    pub fps: u32,           // 24 | 30 | 60
    pub port: u16,          // default 8443
    pub mic_enabled: bool,
    pub audio_sink_id: String,
    pub mirror: bool,
    pub rotation: u32,      // 0 | 90 | 180 | 270
    pub exposure: i32,      // -50..50
    pub contrast: i32,      // -50..50
    pub saturation: i32,    // -50..50
    pub zoom: f32,          // 1.0..3.0
    pub color_preset: ColorPreset,
    pub guides: bool,
    pub always_on_top: bool,
    pub aspect_mode: AspectMode,
}

impl Default for AerocamConfig {
    fn default() -> Self {
        Self {
            ui_preset: UiPreset::Full,
            resolution: Resolution::R1080p,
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
            color_preset: ColorPreset::Natural,
            guides: false,
            always_on_top: false,
            aspect_mode: AspectMode::Cover,
        }
    }
}

fn is_system_install_dir(dir: &std::path::Path) -> bool {
    let lower = dir.to_string_lossy().to_ascii_lowercase();
    lower.contains("\\program files\\")
        || lower.contains("\\program files (x86)\\")
        || lower.ends_with("\\program files")
        || lower.ends_with("\\program files (x86)")
        || lower.contains("\\windows\\")
}

fn dir_is_writable(dir: &std::path::Path) -> bool {
    if fs::create_dir_all(dir).is_err() {
        return false;
    }
    let probe = dir.join(format!(".aerocam_probe_{}", std::process::id()));
    match fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .open(&probe)
    {
        Ok(_) => {
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

/// Uses `%LOCALAPPDATA%\AeroCam` when installed under Program Files (so non-admin launch always works),
/// or `./data` next to exe in portable mode only when actually writable.
pub fn get_data_dir() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            if !is_system_install_dir(parent) {
                let local_data = parent.join("data");
                if dir_is_writable(&local_data) {
                    return local_data;
                }
            }
        }
    }
    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        let dir = PathBuf::from(local_app).join("AeroCam");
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_config_roundtrip() {
        let cfg = AerocamConfig::default();
        let json = serde_json::to_string(&cfg).expect("serialize");
        let parsed: AerocamConfig = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(parsed.ui_preset, UiPreset::Full);
        assert_eq!(parsed.resolution, Resolution::R1080p);
        assert_eq!(parsed.color_preset, ColorPreset::Natural);
        assert_eq!(parsed.aspect_mode, AspectMode::Cover);
        assert_eq!(parsed.fps, 60);
    }

    #[test]
    fn legacy_preset_aliases_migrate_cleanly() {
        let hud: AerocamConfig =
            serde_json::from_str(r#"{"ui_preset":"hud"}"#).expect("hud alias");
        assert_eq!(hud.ui_preset, UiPreset::Compact);

        for legacy in ["hybrid", "continuity", "bento", "aurora"] {
            let json = format!(r#"{{"ui_preset":"{}"}}"#, legacy);
            let parsed: AerocamConfig = serde_json::from_str(&json).expect("legacy alias");
            assert_eq!(parsed.ui_preset, UiPreset::Full);
        }
    }

    #[test]
    fn enum_serde_values() {
        let json = r#"{"ui_preset":"compact","resolution":"4k","fps":24,"color_preset":"studio","aspect_mode":"contain"}"#;
        let parsed: AerocamConfig = serde_json::from_str(json).expect("deserialize");
        assert_eq!(parsed.ui_preset, UiPreset::Compact);
        assert_eq!(parsed.resolution, Resolution::R4k);
        assert_eq!(parsed.fps, 24);
        assert_eq!(parsed.color_preset, ColorPreset::Studio);
        assert_eq!(parsed.aspect_mode, AspectMode::Contain);
    }

    #[test]
    fn program_files_never_uses_portable_data_dir() {
        assert!(is_system_install_dir(std::path::Path::new(
            r"C:\Program Files\Aerocam"
        )));
        assert!(is_system_install_dir(std::path::Path::new(
            r"C:\Program Files (x86)\Aerocam"
        )));
        assert!(!is_system_install_dir(std::path::Path::new(
            r"D:\Portable\AeroCam"
        )));
    }
}
