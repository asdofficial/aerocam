import React from "react";
import type { AerocamConfig, TelemetryStats } from "../types";
import { AerocamLogo } from "./AerocamLogo";

interface Props {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  config: AerocamConfig;
  telemetry: TelemetryStats;
  className?: string;
}

export const VideoViewport: React.FC<Props> = ({ canvasRef, config, telemetry, className = "" }) => {
  return (
    <div className={`relative overflow-hidden bg-[#050608] flex items-center justify-center ${className}`}>
      <canvas
        ref={canvasRef}
        className={`w-full h-full object-contain ${telemetry.connected ? "block" : "hidden"}`}
      />

      {!telemetry.connected && (
        <div className="flex flex-col items-center justify-center text-center p-6 gap-2 text-slate-400">
          <AerocamLogo className="w-12 h-12" />
          <p className="text-sm font-medium text-slate-200">Waiting for Camera</p>
          <p className="text-xs text-slate-500">Scan QR code with iPhone or Android</p>
        </div>
      )}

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
    </div>
  );
};
