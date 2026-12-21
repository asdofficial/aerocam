export type UiPreset = "continuity" | "hud" | "bento" | "hybrid" | "aurora";

export interface AerocamConfig {
  ui_preset: UiPreset;
  resolution: "720p" | "1080p" | "4k";
  fps: 24 | 30 | 60;
  port: number;
  mic_enabled: boolean;
  audio_sink_id: string;
  mirror: boolean;
  rotation: 0 | 90 | 180 | 270;
  exposure: number;
  contrast: number;
  saturation: number;
  zoom: number;
  color_preset: "natural" | "vivid" | "studio" | "mono";
  guides: boolean;
  always_on_top: boolean;
  aspect_mode: "cover" | "contain";
}

export interface NetworkInterfaceInfo {
  name: string;
  ip: string;
  score: number;
  kind?: "usb" | "wifi" | "ethernet" | "virtual";
}

export interface UsbStatus {
  adb_found: boolean;
  adb_devices: string[];
  adb_unauthorized: boolean;
  usb_interfaces: NetworkInterfaceInfo[];
  https_port: number;
}

export interface AppInfo {
  version: string;
  ipc_port: number;
  https_port: number;
  vcam_registered: boolean;
}

export interface TelemetryStats {
  connected: boolean;
  deviceName: string;
  width: number;
  height: number;
  fps: number;
  latencyMs: number;
  bitrateMbps: number;
  battery: number | null;
  sourceMode: "phone" | "test" | "none";
}

export const UI_PRESET_META: { id: UiPreset; name: string; desc: string }[] = [
  { id: "hybrid", name: "Hybrid OLED", desc: "Studio workspace with right inspector" },
  { id: "continuity", name: "Continuity", desc: "Borderless preview with floating dock" },
  { id: "hud", name: "Compact HUD", desc: "Floating always-on-top mini window" },
  { id: "bento", name: "Bento Grid", desc: "Modular cards with quick-connect QR" },
  { id: "aurora", name: "Glass Aurora", desc: "Frosted glass with ambient depth" },
];
