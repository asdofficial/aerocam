import React from "react";
import { FlipHorizontal, LayoutGrid, Mic, MicOff, QrCode, Wifi } from "lucide-react";
import type { AerocamConfig, TelemetryStats } from "../../types";
import { VideoViewport } from "../VideoViewport";
import { AerocamLogo } from "../AerocamLogo";

interface Props {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  config: AerocamConfig;
  telemetry: TelemetryStats;
  audioLevel: number;
  updateField: <K extends keyof AerocamConfig>(key: K, value: AerocamConfig[K]) => void;
  onOpenQr: () => void;
  onOpenLayouts: () => void;
  updateSlot?: React.ReactNode;
}

export const GlassAuroraLayout: React.FC<Props> = ({
  canvasRef,
  config,
  telemetry,
  audioLevel,
  updateField,
  onOpenQr,
  onOpenLayouts,
  updateSlot,
}) => {
  return (
    <div
      className="w-full h-full p-4 flex flex-col lg:flex-row gap-4 relative overflow-y-auto lg:overflow-hidden"
      style={{
        background:
          "radial-gradient(circle at 15% 20%, rgba(56,189,248,0.16), transparent 45%), radial-gradient(circle at 85% 80%, rgba(99,102,241,0.18), transparent 45%), #07080D",
      }}
    >
      {/* Main preview + floating bottom dock */}
      <div className="relative flex-1 min-h-[260px] rounded-2xl overflow-hidden border border-white/15 bg-black/40 backdrop-blur-xl">
        <VideoViewport canvasRef={canvasRef} config={config} telemetry={telemetry} className="w-full h-full" />

        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 px-4 py-2 rounded-2xl bg-white/10 backdrop-blur-2xl border border-white/20 shadow-2xl">
          <button
            onClick={() => updateField("mic_enabled", !config.mic_enabled)}
            aria-label={config.mic_enabled ? "Mute microphone" : "Unmute microphone"}
            title={config.mic_enabled ? "Mute mic (Ctrl+M)" : "Unmute mic (Ctrl+M)"}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            {config.mic_enabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4 text-red-400" />}
          </button>
          <button
            onClick={() => updateField("mirror", !config.mirror)}
            aria-label="Toggle mirror"
            title="Mirror (Ctrl+F)"
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <FlipHorizontal className="w-4 h-4" />
          </button>
          <button
            onClick={onOpenQr}
            aria-label="Open QR pairing"
            title="Pairing (Ctrl+Q)"
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <QrCode className="w-4 h-4" />
          </button>
          <button
            onClick={onOpenLayouts}
            aria-label="Switch layout"
            title="Switch layout"
            className="p-2 rounded-xl bg-sky-400/20 hover:bg-sky-400/30 text-sky-300 cursor-pointer"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Right glass sidebar */}
      <aside className="w-full lg:w-64 shrink-0 rounded-2xl bg-white/[0.06] backdrop-blur-2xl border border-white/15 p-4 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AerocamLogo className="w-5 h-5" />
              <span className="font-semibold text-white text-sm">Aerocam</span>
            </div>
            <span className="flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
              <Wifi className="w-3 h-3" />
              LAN
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] text-slate-300">Quality</div>
            <div className="grid grid-cols-2 gap-1.5">
              {(["1080p", "4k"] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => updateField("resolution", r)}
                  className={`py-2 rounded-xl text-xs font-semibold cursor-pointer border ${
                    config.resolution === r
                      ? "bg-sky-400/25 border-sky-300/60 text-white"
                      : "bg-white/5 border-white/10 text-slate-300"
                  }`}
                >
                  {r.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-black/25 border border-white/10 space-y-2">
            <div className="text-[11px] text-slate-300 flex justify-between">
              <span>Mic Input</span>
              <span>{audioLevel}%</span>
            </div>
            <div className="flex items-end gap-1 h-8">
              {[0.4, 0.7, 1, 0.8, 0.5, 0.9, 0.6, 0.4].map((m, i) => (
                <div
                  key={i}
                  className="flex-1 rounded-full bg-sky-400/80 transition-all"
                  style={{ height: `${Math.max(15, audioLevel * m)}%` }}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs text-slate-400 font-mono">
          <span>
            {telemetry.fps || config.fps} FPS · {telemetry.deviceName}
          </span>
          {updateSlot}
        </div>
      </aside>
    </div>
  );
};
