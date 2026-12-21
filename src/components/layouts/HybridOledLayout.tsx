import React, { useState } from "react";
import { FlipHorizontal, Grid, LayoutGrid, Maximize2, Mic, MicOff, QrCode, RotateCw, Video } from "lucide-react";
import type { AerocamConfig, TelemetryStats } from "../../types";
import { VideoViewport } from "../VideoViewport";
import { AerocamLogo } from "../AerocamLogo";

interface Props {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  config: AerocamConfig;
  telemetry: TelemetryStats;
  audioLevel: number;
  vcamRegistered: boolean;
  updateField: <K extends keyof AerocamConfig>(key: K, value: AerocamConfig[K]) => void;
  onOpenQr: () => void;
  onOpenLayouts: () => void;
  onRegisterVcam: () => void;
  updateSlot?: React.ReactNode;
}

export const HybridOledLayout: React.FC<Props> = ({
  canvasRef,
  config,
  telemetry,
  audioLevel,
  vcamRegistered,
  updateField,
  onOpenQr,
  onOpenLayouts,
  onRegisterVcam,
  updateSlot,
}) => {
  const [tab, setTab] = useState<"camera" | "audio" | "connect">("camera");

  return (
    <div className="w-full h-full bg-[#0A0A0C] p-3.5 flex flex-col lg:flex-row gap-3.5 overflow-y-auto lg:overflow-hidden">
      {/* Left rounded borderless preview */}
      <div className="relative flex-1 min-h-[260px] rounded-2xl overflow-hidden border border-white/10">
        <VideoViewport canvasRef={canvasRef} config={config} telemetry={telemetry} className="w-full h-full" />

        <div className="absolute top-3.5 left-3.5 flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-md border border-white/10 text-xs">
          <AerocamLogo className="w-4 h-4" />
          <span className={`w-2 h-2 rounded-full ${telemetry.connected ? "bg-emerald-400" : "bg-slate-500"}`} />
          <span className="font-semibold text-white">
            {telemetry.connected ? "LIVE · Aerocam Virtual Cam" : "STANDBY · Aerocam"}
          </span>
          <span className="text-slate-400 font-mono">
            {telemetry.width}x{telemetry.height} · {telemetry.fps || config.fps}fps
          </span>
        </div>

        <div className="absolute top-3.5 right-3.5 flex items-center gap-2">
          {updateSlot}
          <button
            onClick={onOpenLayouts}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-md border border-white/10 text-xs text-slate-200 hover:border-sky-400/50 cursor-pointer transition"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>UI Style</span>
          </button>
        </div>
      </div>

      {/* Right translucent inspector */}
      <aside className="w-full lg:w-[280px] shrink-0 rounded-2xl bg-[#111217]/90 border border-white/10 p-4 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          {/* Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-black/40 border border-white/5">
            {(["camera", "audio", "connect"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer transition ${
                  tab === t ? "bg-[#38BDF8] text-slate-950" : "text-slate-400 hover:text-white"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {tab === "camera" && (
            <div className="space-y-3.5 text-xs">
              <div>
                <div className="text-slate-400 mb-1.5 font-medium">Resolution</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(["720p", "1080p", "4k"] as const).map((r) => (
                    <button
                      key={r}
                      onClick={() => updateField("resolution", r)}
                      className={`py-1.5 rounded-lg font-semibold cursor-pointer border transition ${
                        config.resolution === r
                          ? "bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8]"
                          : "bg-white/5 border-white/10 text-slate-300"
                      }`}
                    >
                      {r.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-slate-400 mb-1.5 font-medium">Frame Rate</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {([24, 30, 60] as const).map((f) => {
                    const disabled = f === 60 && config.resolution === "4k";
                    return (
                      <button
                        key={f}
                        disabled={disabled}
                        onClick={() => updateField("fps", f)}
                        className={`py-1.5 rounded-lg font-semibold cursor-pointer border transition ${
                          disabled
                            ? "bg-white/5 border-white/5 text-slate-600 cursor-not-allowed"
                            : config.fps === f
                              ? "bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8]"
                              : "bg-white/5 border-white/10 text-slate-300"
                        }`}
                      >
                        {f} FPS
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex justify-between text-slate-400 mb-1">
                  <span>Zoom</span>
                  <span className="text-white font-mono">{config.zoom.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.1}
                  value={config.zoom}
                  onChange={(e) => updateField("zoom", parseFloat(e.target.value))}
                  className="w-full accent-[#38BDF8] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-slate-400 mb-1">
                  <span>Exposure</span>
                  <span className="text-white font-mono">{config.exposure}</span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={40}
                  step={5}
                  value={config.exposure}
                  onChange={(e) => updateField("exposure", parseInt(e.target.value, 10))}
                  className="w-full accent-[#38BDF8]"
                />
              </div>

              <div className="grid grid-cols-4 gap-1.5 pt-1">
                <button
                  onClick={() => updateField("mirror", !config.mirror)}
                  className={`py-2 rounded-xl border flex flex-col items-center gap-1 cursor-pointer ${
                    config.mirror ? "bg-[#38BDF8]/15 border-[#38BDF8]/60 text-[#38BDF8]" : "bg-white/5 border-white/10 text-slate-300"
                  }`}
                >
                  <FlipHorizontal className="w-3.5 h-3.5" />
                  <span className="text-[10px]">Mirror</span>
                </button>
                <button
                  onClick={() => updateField("rotation", (((config.rotation + 90) % 360) as 0 | 90 | 180 | 270))}
                  className="py-2 rounded-xl bg-white/5 border border-white/10 text-slate-300 flex flex-col items-center gap-1 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span className="text-[10px]">{config.rotation}°</span>
                </button>
                <button
                  onClick={() => updateField("guides", !config.guides)}
                  className={`py-2 rounded-xl border flex flex-col items-center gap-1 cursor-pointer ${
                    config.guides ? "bg-[#38BDF8]/15 border-[#38BDF8]/60 text-[#38BDF8]" : "bg-white/5 border-white/10 text-slate-300"
                  }`}
                >
                  <Grid className="w-3.5 h-3.5" />
                  <span className="text-[10px]">Guides</span>
                </button>
                <button
                  onClick={() => updateField("aspect_mode", config.aspect_mode === "cover" ? "contain" : "cover")}
                  className="py-2 rounded-xl bg-white/5 border border-white/10 text-slate-300 flex flex-col items-center gap-1 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="text-[10px]">{config.aspect_mode === "cover" ? "Fill" : "Fit"}</span>
                </button>
              </div>
            </div>
          )}

          {tab === "audio" && (
            <div className="space-y-3 text-xs">
              <button
                onClick={() => updateField("mic_enabled", !config.mic_enabled)}
                className={`w-full py-2.5 rounded-xl font-semibold flex items-center justify-center gap-2 cursor-pointer ${
                  config.mic_enabled ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40" : "bg-red-500/20 text-red-300 border border-red-500/40"
                }`}
              >
                {config.mic_enabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                <span>{config.mic_enabled ? "Phone Mic Active" : "Phone Mic Muted"}</span>
              </button>
              <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-2">
                <div className="flex justify-between text-slate-400">
                  <span>Input Level</span>
                  <span className="font-mono text-white">{audioLevel}%</span>
                </div>
                <div className="h-2 rounded-full bg-black/50 overflow-hidden">
                  <div className="h-full bg-[#38BDF8] transition-all" style={{ width: `${audioLevel}%` }} />
                </div>
              </div>
            </div>
          )}

          {tab === "connect" && (
            <div className="space-y-3 text-xs">
              <button
                onClick={onOpenQr}
                className="w-full py-2.5 rounded-xl bg-[#38BDF8] text-slate-950 font-semibold flex items-center justify-center gap-2 cursor-pointer hover:bg-sky-300 transition"
              >
                <QrCode className="w-4 h-4" />
                <span>Show QR Code</span>
              </button>
              <div className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Video className="w-4 h-4 text-[#38BDF8]" />
                  <span>Virtual Camera</span>
                </div>
                {vcamRegistered ? (
                  <span className="text-emerald-400 font-semibold">Ready</span>
                ) : (
                  <button
                    onClick={onRegisterVcam}
                    className="px-2 py-1 rounded bg-[#38BDF8] text-slate-950 font-semibold cursor-pointer"
                  >
                    Install
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-white/10 text-[11px] text-slate-500 flex justify-between">
          <span>{telemetry.deviceName}</span>
          <span>{telemetry.battery !== null ? `${telemetry.battery}%` : "LAN"}</span>
        </div>
      </aside>
    </div>
  );
};
