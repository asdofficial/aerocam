import React from "react";
import {
  AlertCircle,
  Battery,
  CheckCircle2,
  EyeOff,
  Flashlight,
  FlipHorizontal2,
  FlaskConical,
  Grid3x3,
  Mic,
  MicOff,
  PanelRightOpen,
  QrCode,
  RotateCcw,
  RotateCw,
  Shield,
  Video,
  Volume2,
  X,
} from "lucide-react";
import type { AerocamConfig, TelemetryStats } from "../types";

interface Props {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  config: AerocamConfig;
  telemetry: TelemetryStats;
  audioLevel: number;
  audioOutputs: MediaDeviceInfo[];
  vcamRegistered: boolean;
  torchEnabled: boolean;
  blackoutEnabled: boolean;
  lastError: string;
  onClearError: () => void;
  updateField: <K extends keyof AerocamConfig>(key: K, value: AerocamConfig[K]) => void;
  onResetOptics: () => void;
  onToggleTorch: () => void;
  onToggleBlackout: () => void;
  onToggleTestSignal: () => void;
  onRegisterVcam: () => void;
  onFixFirewall: () => void;
  onOpenQr: () => void;
  onExpandPanel: () => void;
}

const COLOR_PRESETS: { id: AerocamConfig["color_preset"]; label: string }[] = [
  { id: "natural", label: "Natural" },
  { id: "vivid", label: "Cerah" },
  { id: "studio", label: "Studio" },
  { id: "mono", label: "Mono" },
];

export const WorkspaceView: React.FC<Props> = ({
  canvasRef,
  config,
  telemetry,
  audioLevel,
  audioOutputs,
  vcamRegistered,
  torchEnabled,
  blackoutEnabled,
  lastError,
  onClearError,
  updateField,
  onResetOptics,
  onToggleTorch,
  onToggleBlackout,
  onToggleTestSignal,
  onRegisterVcam,
  onFixFirewall,
  onOpenQr,
  onExpandPanel,
}) => {
  const isCompact = config.ui_preset === "compact";
  const isPhoneLive = telemetry.sourceMode === "phone";
  const latencyText = telemetry.latencyMs === null ? "—" : `${telemetry.latencyMs} ms`;
  const bitrateText = telemetry.bitrateMbps === null ? "—" : `${telemetry.bitrateMbps.toFixed(1)} Mbps`;
  const clampedAudio = Math.max(0, Math.min(100, audioLevel));

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
      {/* Left: Persistent Video Preview + Compact Bottom Bar */}
      <section className="flex-1 min-w-0 min-h-0 flex flex-col p-2.5 gap-2">
        {lastError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/40 bg-rose-500/12 px-3 py-2 flex items-center justify-between gap-2 text-xs text-rose-300 shrink-0"
          >
            <span className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
              <span className="truncate">{lastError}</span>
            </span>
            <button
              type="button"
              onClick={onClearError}
              aria-label="Tutup pesan error"
              className="p-0.5 rounded hover:bg-rose-500/20 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="relative flex-1 min-h-0 rounded-xl overflow-hidden border border-[var(--ac-border)] bg-[#090b0f] flex items-center justify-center">
          <canvas
            ref={canvasRef}
            className="w-full h-full object-contain block"
          />

          {/* Rule of Thirds Guides */}
          {config.guides && telemetry.connected && (
            <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
              <div className="border-r border-b border-white/15" />
              <div className="border-r border-b border-white/15" />
              <div className="border-b border-white/15" />
              <div className="border-r border-b border-white/15" />
              <div className="border-r border-b border-white/15" />
              <div className="border-b border-white/15" />
              <div className="border-r border-white/15" />
              <div className="border-r border-white/15" />
              <div />
            </div>
          )}

          {/* Standby Overlay when not connected */}
          {!telemetry.connected && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-[#0b0d11]/90">
              <p className="text-sm font-semibold text-white">Kamera HP belum tersambung</p>
              <p className="text-xs text-[#9aa1ae] max-w-xs leading-relaxed">
                Klik Sambungkan untuk menampilkan QR Wi-Fi atau hubungkan lewat kabel USB.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenQr}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold ac-btn-accent flex items-center gap-1.5 cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Sambungkan HP</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleTestSignal}
                  className="px-3 py-2 rounded-lg text-xs font-medium ac-btn flex items-center gap-1.5 cursor-pointer"
                >
                  <FlaskConical className="w-3.5 h-3.5 text-[var(--ac-accent)]" />
                  <span>Sinyal Tes</span>
                </button>
              </div>
            </div>
          )}

          {/* Compact Telemetry Pill on Preview */}
          {telemetry.connected && (
            <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-2 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/10 text-[11px] text-white/90">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isPhoneLive ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
              <span className="font-medium">{telemetry.deviceName}</span>
              <span className="text-white/50">·</span>
              <span className="font-mono text-white/80">
                {telemetry.width}×{telemetry.height} · {telemetry.fps}fps
              </span>
              {telemetry.battery !== null && (
                <>
                  <span className="text-white/50">·</span>
                  <span className="inline-flex items-center gap-1 font-mono text-white/80">
                    <Battery className="w-3 h-3" />
                    {telemetry.battery}%
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Thin Quick Control Bar (always visible in Compact mode, compact footer in Full mode) */}
        <div className="h-10 shrink-0 rounded-xl ac-card px-2.5 flex items-center justify-between gap-2 overflow-x-auto">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => updateField("mirror", !config.mirror)}
              title="Balik cermin (Ctrl+F)"
              aria-label="Balik cermin"
              className={`h-7 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                config.mirror ? "ac-btn-active" : "ac-btn text-[var(--ac-text-muted)]"
              }`}
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
              <span>Mirror</span>
            </button>

            <button
              type="button"
              onClick={() => updateField("mic_enabled", !config.mic_enabled)}
              title="Aktif/matikan mic HP (Ctrl+M)"
              aria-label="Aktif atau matikan mic HP"
              className={`h-7 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                config.mic_enabled ? "ac-btn-active" : "ac-btn text-[var(--ac-text-muted)]"
              }`}
            >
              {config.mic_enabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
              <span>{config.mic_enabled ? "Mic" : "Bisukan"}</span>
            </button>

            <button
              type="button"
              onClick={onToggleTorch}
              disabled={!isPhoneLive}
              title="Flash kamera HP"
              aria-label="Nyala atau matikan flash HP"
              className={`h-7 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                torchEnabled ? "ac-btn-active" : "ac-btn text-[var(--ac-text-muted)]"
              }`}
            >
              <Flashlight className="w-3.5 h-3.5" />
              <span>Flash</span>
            </button>

            <button
              type="button"
              onClick={onToggleBlackout}
              disabled={!isPhoneLive}
              title="Redupkan layar HP untuk hemat baterai"
              aria-label="Redupkan layar HP"
              className={`h-7 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                blackoutEnabled ? "ac-btn-active" : "ac-btn text-[var(--ac-text-muted)]"
              }`}
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span>Redupkan</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px] font-mono text-[var(--ac-text-muted)] shrink-0">
            <span title="Round-Trip Time WebRTC">RTT {latencyText}</span>
            <span>·</span>
            <span title="Bitrate video masuk">{bitrateText}</span>
            {isCompact && (
              <button
                type="button"
                onClick={onExpandPanel}
                title="Buka panel pengaturan"
                className="h-7 px-2 rounded-lg text-xs font-sans font-medium ac-btn flex items-center gap-1 cursor-pointer ml-1"
              >
                <PanelRightOpen className="w-3.5 h-3.5" />
                <span>Pengaturan</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Right: Collapsible Settings Panel (Mode Lengkap) */}
      {!isCompact && (
        <aside className="w-full lg:w-[316px] shrink-0 border-t lg:border-t-0 lg:border-l border-[var(--ac-border)] bg-[var(--ac-bg-elevated)] overflow-y-auto p-3 space-y-3 ac-panel-transition">
          {/* Card 1: Kualitas & Frame */}
          <div className="rounded-xl ac-card p-3 space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ac-text-subtle)]">
              Kamera &amp; Kualitas
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(["720p", "1080p", "4k"] as const).map((res) => (
                <button
                  key={res}
                  type="button"
                  onClick={() => updateField("resolution", res)}
                  className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    config.resolution === res ? "ac-btn-active" : "ac-btn text-[var(--ac-text-muted)]"
                  }`}
                >
                  {res.toUpperCase()}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {([24, 30, 60] as const).map((fps) => {
                const disabled = config.resolution === "4k" && fps === 60;
                return (
                  <button
                    key={fps}
                    type="button"
                    disabled={disabled}
                    onClick={() => updateField("fps", fps)}
                    className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                      config.fps === fps ? "ac-btn-active" : "ac-btn text-[var(--ac-text-muted)]"
                    }`}
                  >
                    {fps} FPS
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() =>
                  updateField("aspect_mode", config.aspect_mode === "cover" ? "contain" : "cover")
                }
                className="py-1.5 rounded-lg text-[11px] font-medium ac-btn cursor-pointer"
              >
                {config.aspect_mode === "cover" ? "Isi Penuh" : "Utuh"}
              </button>
              <button
                type="button"
                onClick={() =>
                  updateField("rotation", (((config.rotation + 90) % 360) as 0 | 90 | 180 | 270))
                }
                className="py-1.5 rounded-lg text-[11px] font-medium ac-btn flex items-center justify-center gap-1 cursor-pointer"
              >
                <RotateCw className="w-3 h-3" />
                <span>{config.rotation}°</span>
              </button>
              <button
                type="button"
                onClick={() => updateField("guides", !config.guides)}
                className={`py-1.5 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer ${
                  config.guides ? "ac-btn-active" : "ac-btn text-[var(--ac-text-muted)]"
                }`}
              >
                <Grid3x3 className="w-3 h-3" />
                <span>Garis</span>
              </button>
            </div>
          </div>

          {/* Card 2: Warna & Optik */}
          <div className="rounded-xl ac-card p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ac-text-subtle)]">
                Warna &amp; Optik
              </span>
              <button
                type="button"
                onClick={onResetOptics}
                className="text-[11px] text-[var(--ac-text-muted)] hover:text-[var(--ac-text)] flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1">
              {COLOR_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => updateField("color_preset", p.id)}
                  className={`py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                    config.color_preset === p.id
                      ? "ac-btn-active"
                      : "ac-btn text-[var(--ac-text-muted)]"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="space-y-2 text-xs">
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-[var(--ac-text-muted)]">
                  <span>Pencahayaan</span>
                  <span className="font-mono">{config.exposure > 0 ? `+${config.exposure}` : config.exposure}</span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  value={config.exposure}
                  onChange={(e) => updateField("exposure", Number(e.target.value))}
                  className="w-full ac-range cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-[var(--ac-text-muted)]">
                  <span>Kontras</span>
                  <span className="font-mono">{config.contrast > 0 ? `+${config.contrast}` : config.contrast}</span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  value={config.contrast}
                  onChange={(e) => updateField("contrast", Number(e.target.value))}
                  className="w-full ac-range cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-[var(--ac-text-muted)]">
                  <span>Saturasi</span>
                  <span className="font-mono">{config.saturation > 0 ? `+${config.saturation}` : config.saturation}</span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  value={config.saturation}
                  onChange={(e) => updateField("saturation", Number(e.target.value))}
                  className="w-full ac-range cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-[var(--ac-text-muted)]">
                  <span>Zoom Digital</span>
                  <span className="font-mono">{config.zoom.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.1}
                  value={config.zoom}
                  onChange={(e) => updateField("zoom", Number(e.target.value))}
                  className="w-full ac-range cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* Card 3: Audio & Output PC */}
          <div className="rounded-xl ac-card p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ac-text-subtle)] flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5" />
                Audio PC
              </span>
              <span className="text-[11px] font-mono text-[var(--ac-text-muted)]">
                {clampedAudio}%
              </span>
            </div>

            {/* SVG Audio Meter (zero inline styles for strict CSP) */}
            <svg
              viewBox="0 0 100 6"
              preserveAspectRatio="none"
              className="w-full h-1.5 rounded-full overflow-hidden bg-[var(--ac-bg)]"
              aria-label={`Level audio ${clampedAudio} persen`}
            >
              <rect
                x="0"
                y="0"
                width={clampedAudio}
                height="6"
                rx="3"
                className="fill-[var(--ac-accent)]"
              />
            </svg>

            <div className="space-y-1">
              <label
                htmlFor="ac-audio-sink"
                className="text-[11px] text-[var(--ac-text-muted)]"
              >
                Perangkat Output
              </label>
              <select
                id="ac-audio-sink"
                value={config.audio_sink_id}
                onChange={(e) => updateField("audio_sink_id", e.target.value)}
                className="w-full rounded-lg px-2 py-1.5 text-xs ac-btn focus:outline-none focus:border-[var(--ac-accent)]"
              >
                <option value="default">Default Sistem</option>
                {audioOutputs
                  .filter((d) => d.deviceId && d.deviceId !== "default")
                  .map((d, idx) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Speaker ${idx + 1}`}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {/* Card 4: Sistem & Virtual Cam */}
          <div className="rounded-xl ac-card p-3 space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ac-text-subtle)]">
              Sistem
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--ac-text-muted)]">Virtual Cam (DirectShow)</span>
              {vcamRegistered ? (
                <span className="text-emerald-400 font-medium inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Aktif
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onRegisterVcam}
                  className="px-2 py-1 rounded-md text-[11px] font-semibold ac-btn-active flex items-center gap-1 cursor-pointer"
                >
                  <Video className="w-3 h-3" />
                  <span>Pasang</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={onFixFirewall}
                className="py-1.5 px-2 rounded-lg text-[11px] font-medium ac-btn flex items-center justify-center gap-1 cursor-pointer"
              >
                <Shield className="w-3 h-3 text-[var(--ac-accent)]" />
                <span>Firewall</span>
              </button>
              <button
                type="button"
                onClick={onToggleTestSignal}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer ${
                  telemetry.sourceMode === "test" ? "ac-btn-active" : "ac-btn"
                }`}
              >
                <FlaskConical className="w-3 h-3 text-[var(--ac-accent)]" />
                <span>{telemetry.sourceMode === "test" ? "Stop Tes" : "Sinyal Tes"}</span>
              </button>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
};
