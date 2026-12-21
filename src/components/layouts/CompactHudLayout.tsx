import React from "react";
import { FlipHorizontal, LayoutGrid, Mic, MicOff, QrCode } from "lucide-react";
import type { AerocamConfig, TelemetryStats } from "../../types";
import { VideoViewport } from "../VideoViewport";
import { AerocamLogo } from "../AerocamLogo";

interface Props {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  config: AerocamConfig;
  telemetry: TelemetryStats;
  updateField: <K extends keyof AerocamConfig>(key: K, value: AerocamConfig[K]) => void;
  onOpenQr: () => void;
  onOpenLayouts: () => void;
  updateSlot?: React.ReactNode;
}

export const CompactHudLayout: React.FC<Props> = ({
  canvasRef,
  config,
  telemetry,
  updateField,
  onOpenQr,
  onOpenLayouts,
  updateSlot,
}) => {
  return (
    <div className="w-full h-full bg-[#0C0D10] p-2.5 flex flex-col gap-2">
      <div className="flex items-center justify-between px-1 text-xs">
        <div className="flex items-center gap-1.5 font-semibold text-white">
          <AerocamLogo className="w-4 h-4" />
          <span className={`w-2 h-2 rounded-full ${telemetry.connected ? "bg-emerald-400" : "bg-slate-500"}`} />
          <span>Aerocam</span>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          <span>
            {config.resolution.toUpperCase()} · {telemetry.fps || config.fps}fps
          </span>
          {updateSlot}
        </div>
      </div>

      <div className="relative flex-1 rounded-xl overflow-hidden border border-white/10">
        <VideoViewport canvasRef={canvasRef} config={config} telemetry={telemetry} className="w-full h-full" />
      </div>

      {/* Slim control deck */}
      <div className="flex items-center justify-between gap-1.5 bg-[#16181F] border border-white/10 rounded-xl px-2.5 py-1.5">
        <div className="flex items-center gap-1">
          <button
            onClick={() => updateField("mic_enabled", !config.mic_enabled)}
            aria-label={config.mic_enabled ? "Mute microphone" : "Unmute microphone"}
            title={config.mic_enabled ? "Mute mic (Ctrl+M)" : "Unmute mic (Ctrl+M)"}
            className={`p-1.5 rounded-lg cursor-pointer ${
              config.mic_enabled ? "text-white hover:bg-white/10" : "text-red-400 bg-red-500/15"
            }`}
          >
            {config.mic_enabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>
          <button
            onClick={() => updateField("mirror", !config.mirror)}
            aria-label="Toggle mirror"
            title="Mirror (Ctrl+F)"
            className={`p-1.5 rounded-lg cursor-pointer ${
              config.mirror ? "text-sky-400 bg-sky-500/15" : "text-slate-300 hover:bg-white/10"
            }`}
          >
            <FlipHorizontal className="w-4 h-4" />
          </button>
          <button
            onClick={onOpenLayouts}
            aria-label="Switch layout"
            title="Switch layout"
            className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 cursor-pointer"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
        </div>

        <button
          onClick={onOpenQr}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold cursor-pointer hover:bg-sky-400 transition"
        >
          <QrCode className="w-3.5 h-3.5" />
          <span>Pair</span>
        </button>
      </div>
    </div>
  );
};
