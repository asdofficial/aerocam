import React from "react";
import { FlipHorizontal, LayoutGrid, Maximize2, Mic, MicOff, QrCode, RotateCw } from "lucide-react";
import type { AerocamConfig, TelemetryStats } from "../../types";
import { VideoViewport } from "../VideoViewport";
import { AerocamLogo } from "../AerocamLogo";

interface LayoutProps {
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

export const ContinuityMinimalLayout: React.FC<LayoutProps> = ({
  canvasRef,
  config,
  telemetry,
  updateField,
  onOpenQr,
  onOpenLayouts,
  updateSlot,
}) => {
  return (
    <div className="relative w-full h-full bg-[#07080B] p-3 flex flex-col">
      <div className="relative flex-1 rounded-2xl overflow-hidden border border-white/10">
        <VideoViewport canvasRef={canvasRef} config={config} telemetry={telemetry} className="w-full h-full" />

        {/* Top-left minimal pill */}
        <div className="absolute top-3.5 left-3.5 flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/55 backdrop-blur-md border border-white/10 text-xs font-medium">
          <AerocamLogo className="w-4 h-4" />
          <span className={`w-2 h-2 rounded-full ${telemetry.connected ? "bg-emerald-400" : "bg-slate-500"}`} />
          <span className="text-white">Aerocam</span>
          <span className="text-slate-400">
            {config.resolution.toUpperCase()} · {telemetry.fps || config.fps}fps
          </span>
        </div>

        <div className="absolute top-3.5 right-3.5">{updateSlot}</div>

        {/* Floating bottom pill toolbar */}
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 max-w-[95%] overflow-x-auto flex items-center gap-1.5 px-3 py-2 rounded-full bg-[#121318]/80 backdrop-blur-xl border border-white/15 shadow-2xl">
          <button
            onClick={() => updateField("mic_enabled", !config.mic_enabled)}
            aria-label={config.mic_enabled ? "Mute microphone" : "Unmute microphone"}
            title="Toggle Mic (Ctrl+M)"
            className={`p-2.5 rounded-full transition cursor-pointer ${
              config.mic_enabled ? "bg-white/10 text-white" : "bg-red-500/20 text-red-400"
            }`}
          >
            {config.mic_enabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>

          <button
            onClick={() => updateField("mirror", !config.mirror)}
            title="Mirror (Ctrl+F)"
            className={`p-2.5 rounded-full transition cursor-pointer ${
              config.mirror ? "bg-sky-500/20 text-sky-300" : "bg-white/10 text-slate-300"
            }`}
          >
            <FlipHorizontal className="w-4 h-4" />
          </button>

          <button
            onClick={() => updateField("rotation", (((config.rotation + 90) % 360) as 0 | 90 | 180 | 270))}
            title="Rotate 90°"
            className="p-2.5 rounded-full bg-white/10 text-slate-200 hover:bg-white/20 transition cursor-pointer"
          >
            <RotateCw className="w-4 h-4" />
          </button>

          <div className="h-5 w-px bg-white/15 mx-1" />

          {(["720p", "1080p", "4k"] as const).map((r) => (
            <button
              key={r}
              onClick={() => updateField("resolution", r)}
              className={`px-2.5 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
                config.resolution === r ? "bg-white text-black" : "text-slate-300 hover:bg-white/10"
              }`}
            >
              {r.toUpperCase()}
            </button>
          ))}

          <div className="h-5 w-px bg-white/15 mx-1" />

          <button
            onClick={() => updateField("aspect_mode", config.aspect_mode === "cover" ? "contain" : "cover")}
            title="Fill / Fit Aspect"
            className="p-2.5 rounded-full bg-white/10 text-slate-200 hover:bg-white/20 transition cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
          </button>

          <button
            onClick={onOpenQr}
            title="QR Connect (Ctrl+Q)"
            className="p-2.5 rounded-full bg-white/10 text-slate-200 hover:bg-white/20 transition cursor-pointer"
          >
            <QrCode className="w-4 h-4" />
          </button>

          <button
            onClick={onOpenLayouts}
            title="Switch UI Layout"
            className="p-2.5 rounded-full bg-white/10 text-sky-400 hover:bg-white/20 transition cursor-pointer"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
