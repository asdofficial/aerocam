import React from "react";
import { CheckCircle2, QrCode, ShieldCheck, Video, Wifi, X } from "lucide-react";
import type { AerocamConfig, AppInfo, NetworkInterfaceInfo } from "../types";

interface Props {
  qrDataUrl: string;
  connectUrl: string;
  interfaces: NetworkInterfaceInfo[];
  selectedIp: string;
  onSelectIp: (ip: string) => void;
  config: AerocamConfig;
  appInfo: AppInfo;
  onRegisterVcam: () => void;
  onFixFirewall: () => void;
  onToggleTestSignal: () => void;
  updateSlot?: React.ReactNode;
  onClose?: () => void;
}

export const QrOnboardingView: React.FC<Props> = ({
  qrDataUrl,
  connectUrl,
  interfaces,
  selectedIp,
  onSelectIp,
  config,
  appInfo,
  onRegisterVcam,
  onFixFirewall,
  onToggleTestSignal,
  updateSlot,
  onClose,
}) => {
  return (
    <div className="w-full h-full bg-[#0A0A0C] text-slate-100 flex items-center justify-center p-6 overflow-y-auto">
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 gap-5">
        {/* Left: QR Pairing Card (#10) */}
        <div className="md:col-span-7 rounded-2xl bg-[#121318] border border-white/10 p-6 flex flex-col justify-between relative">
          {onClose && (
            <button
              onClick={onClose}
              aria-label="Close QR"
              className="absolute top-4 right-4 p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer transition"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <div>
            <div className="flex items-center gap-2 text-sky-400 text-xs font-semibold uppercase tracking-wider mb-2">
              <QrCode className="w-4 h-4" />
              <span>Wireless LAN Pairing</span>
            </div>
            <h2 className="text-xl font-semibold text-white">Connect iPhone or Android</h2>
            <p className="text-xs text-slate-400 mt-1">
              Zero-install WebRTC over local Wi-Fi. No watermark, no cloud.
            </p>
          </div>

          <div className="my-5 flex flex-col sm:flex-row items-center gap-6">
            <div className="p-3 bg-white rounded-2xl shadow-lg shrink-0">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="Aerocam QR" className="w-44 h-44 block" />
              ) : (
                <div className="w-44 h-44 bg-slate-200 animate-pulse rounded-xl" />
              )}
            </div>
            <div className="space-y-3 text-sm">
              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-sky-500/20 text-sky-400 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <span className="text-slate-200">Scan QR with iPhone Camera or Android</span>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-sky-500/20 text-sky-400 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <span className="text-slate-200">
                  Open in Safari/Chrome, tap <strong className="text-white">Allow Camera</strong>
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-sky-500/20 text-sky-400 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <span className="text-slate-200">Select Aerocam Virtual Camera in Zoom / OBS</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10 text-xs">
            <div className="flex items-center gap-2 text-slate-400">
              <Wifi className="w-3.5 h-3.5 text-emerald-400" />
              <select
                value={selectedIp}
                onChange={(e) => onSelectIp(e.target.value)}
                className="bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-slate-200 focus:outline-none focus:border-sky-400"
              >
                {interfaces.map((i) => (
                  <option key={i.ip} value={i.ip} className="bg-[#121318]">
                    {i.name}: {i.ip}
                  </option>
                ))}
              </select>
            </div>
            <code className="text-sky-400 bg-sky-500/10 px-2.5 py-1 rounded-lg">{connectUrl}</code>
          </div>
        </div>

        {/* Right: Output & System Readiness */}
        <div className="md:col-span-5 rounded-2xl bg-[#121318] border border-white/10 p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Output &amp; System</h3>
              {updateSlot}
            </div>

            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Video className="w-4 h-4 text-sky-400" />
                <div>
                  <div className="text-xs font-medium text-white">Aerocam Virtual Camera</div>
                  <div className="text-[11px] text-slate-400">
                    {appInfo.vcam_registered ? "Registered in Windows" : "Not registered yet"}
                  </div>
                </div>
              </div>
              {appInfo.vcam_registered ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <button
                  onClick={onRegisterVcam}
                  className="px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold cursor-pointer transition"
                >
                  Install
                </button>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between text-xs">
              <span className="text-slate-300">Target Quality</span>
              <span className="font-semibold text-white">
                {config.resolution.toUpperCase()} · {config.fps} FPS
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between text-xs">
              <span className="text-slate-300">Microphone Bridge</span>
              <span className={config.mic_enabled ? "text-emerald-400 font-semibold" : "text-slate-500"}>
                {config.mic_enabled ? "ON" : "MUTED"}
              </span>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-white/10">
            <button
              onClick={onFixFirewall}
              className="w-full py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 flex items-center justify-center gap-2 cursor-pointer transition"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
              <span>Allow Port {appInfo.https_port} in Windows Firewall</span>
            </button>
            <button
              onClick={onToggleTestSignal}
              className="w-full py-2 px-3 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-xs font-medium text-sky-300 cursor-pointer transition"
            >
              Preview Test Signal (Without Phone)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
