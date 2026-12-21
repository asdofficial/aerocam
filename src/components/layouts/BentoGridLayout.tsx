import React from "react";
import { FlipHorizontal, LayoutGrid, Maximize2, Mic, MicOff, QrCode, Video, Wifi } from "lucide-react";
import type { AerocamConfig, TelemetryStats } from "../../types";
import { VideoViewport } from "../VideoViewport";
import { AerocamLogo } from "../AerocamLogo";

interface Props {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  config: AerocamConfig;
  telemetry: TelemetryStats;
  audioLevel: number;
  qrDataUrl: string;
  connectUrl: string;
  vcamRegistered: boolean;
  updateField: <K extends keyof AerocamConfig>(key: K, value: AerocamConfig[K]) => void;
  onOpenQr: () => void;
  onOpenLayouts: () => void;
  onRegisterVcam: () => void;
  updateSlot?: React.ReactNode;
}

export const BentoGridLayout: React.FC<Props> = ({
  canvasRef,
  config,
  telemetry,
  audioLevel,
  qrDataUrl,
  vcamRegistered,
  updateField,
  onOpenQr,
  onOpenLayouts,
  onRegisterVcam,
  updateSlot,
}) => {
  return (
    <div className="w-full h-full bg-[#101114] p-4 flex flex-col gap-3 overflow-y-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <AerocamLogo className="w-5 h-5" />
          <span className="font-semibold text-sm text-white">Aerocam</span>
          <span className={`w-2 h-2 rounded-full ${telemetry.connected ? "bg-emerald-400" : "bg-slate-500"}`} />
        </div>
        <div className="flex items-center gap-2">
          {updateSlot}
          <button
            onClick={onOpenLayouts}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1A1C22] border border-white/10 text-xs text-slate-300 hover:text-white cursor-pointer"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-sky-400" />
            <span>Layouts</span>
          </button>
        </div>
      </div>

      {/* Top row: Preview + Quick QR */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 flex-1 min-h-0">
        <div className="md:col-span-8 min-h-[220px] rounded-2xl overflow-hidden border border-white/10 bg-[#17191E]">
          <VideoViewport canvasRef={canvasRef} config={config} telemetry={telemetry} className="w-full h-full" />
        </div>

        <div className="md:col-span-4 rounded-2xl bg-[#17191E] border border-white/10 p-4 flex flex-col items-center justify-between text-center gap-2">
          <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
            <QrCode className="w-3.5 h-3.5 text-sky-400" />
            <span>Quick Connect</span>
          </div>
          {qrDataUrl && <img src={qrDataUrl} alt="QR" className="w-36 h-36 rounded-xl bg-white p-1.5" />}
          <button
            onClick={onOpenQr}
            className="w-full py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-300 cursor-pointer"
          >
            Pairing Setup
          </button>
        </div>
      </div>

      {/* Bottom 4 Bento Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-[#17191E] border border-white/10 p-3.5 space-y-2">
          <div className="text-[11px] text-slate-400 uppercase font-semibold">Video</div>
          <div className="flex gap-1">
            {(["720p", "1080p", "4k"] as const).map((r) => (
              <button
                key={r}
                onClick={() => updateField("resolution", r)}
                className={`flex-1 py-1 rounded text-xs font-semibold cursor-pointer ${
                  config.resolution === r ? "bg-sky-500 text-slate-950" : "bg-white/5 text-slate-300"
                }`}
              >
                {r.toUpperCase()}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1">
            {([24, 30, 60] as const).map((f) => {
              const disabled = f === 60 && config.resolution === "4k";
              return (
                <button
                  key={f}
                  disabled={disabled}
                  onClick={() => updateField("fps", f)}
                  className={`py-1 rounded text-xs font-semibold cursor-pointer ${
                    disabled
                      ? "bg-white/5 text-slate-600 cursor-not-allowed"
                      : config.fps === f
                        ? "bg-sky-500 text-slate-950"
                        : "bg-white/5 text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {f} FPS
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl bg-[#17191E] border border-white/10 p-3.5 space-y-2">
          <div className="text-[11px] text-slate-400 uppercase font-semibold">Audio</div>
          <button
            onClick={() => updateField("mic_enabled", !config.mic_enabled)}
            className={`w-full py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
              config.mic_enabled ? "bg-emerald-500/20 text-emerald-300" : "bg-red-500/20 text-red-300"
            }`}
          >
            {config.mic_enabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
            <span>{config.mic_enabled ? "Mic ON" : "Muted"}</span>
          </button>
          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div className="h-full bg-emerald-400 transition-all" style={{ width: `${audioLevel}%` }} />
          </div>
        </div>

        <div className="rounded-2xl bg-[#17191E] border border-white/10 p-3.5 space-y-2">
          <div className="text-[11px] text-slate-400 uppercase font-semibold">Image Tuning</div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => updateField("mirror", !config.mirror)}
              className={`py-1 rounded text-xs flex items-center justify-center gap-1 cursor-pointer ${
                config.mirror ? "bg-sky-500/20 text-sky-300" : "bg-white/5 text-slate-300"
              }`}
            >
              <FlipHorizontal className="w-3.5 h-3.5" />
              <span>Mirror</span>
            </button>
            <button
              onClick={() => updateField("aspect_mode", config.aspect_mode === "cover" ? "contain" : "cover")}
              className="py-1 rounded text-xs flex items-center justify-center gap-1 bg-white/5 text-slate-300 hover:bg-white/10 cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>{config.aspect_mode === "cover" ? "Fill" : "Fit"}</span>
            </button>
          </div>
          <div className="space-y-1">
            <div className="text-xs text-slate-400 flex justify-between">
              <span>Zoom</span>
              <span className="font-mono text-white">{config.zoom.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min={1}
              max={3}
              step={0.1}
              value={config.zoom}
              onChange={(e) => updateField("zoom", parseFloat(e.target.value))}
              className="w-full accent-sky-400 cursor-pointer"
            />
          </div>
        </div>

        <div className="rounded-2xl bg-[#17191E] border border-white/10 p-3.5 space-y-2">
          <div className="text-[11px] text-slate-400 uppercase font-semibold flex items-center gap-1">
            <Wifi className="w-3 h-3 text-emerald-400" />
            <span>Virtual Cam</span>
          </div>
          <div className="text-xs text-slate-200 flex items-center gap-1.5">
            <Video className="w-3.5 h-3.5 text-sky-400" />
            <span>{vcamRegistered ? "Ready" : "Not Installed"}</span>
          </div>
          {!vcamRegistered && (
            <button
              onClick={onRegisterVcam}
              className="w-full py-1 rounded bg-sky-500 text-slate-950 text-xs font-semibold cursor-pointer"
            >
              Install Driver
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
