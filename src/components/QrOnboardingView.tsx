import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Usb,
  Video,
  Wifi,
  X,
} from "lucide-react";
import type { AerocamConfig, AppInfo, NetworkInterfaceInfo, UsbStatus } from "../types";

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
  usbStatus: UsbStatus;
  usbBusy: boolean;
  usbMessage: string;
  onRefreshUsb: () => void;
  onConnectAndroidUsb: () => void;
  onInstallAdb: () => void;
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
  usbStatus,
  usbBusy,
  usbMessage,
  onRefreshUsb,
  onConnectAndroidUsb,
  onInstallAdb,
  updateSlot,
  onClose,
}) => {
  const [mode, setMode] = useState<"wireless" | "usb">("wireless");
  const hasUsbReady =
    usbStatus.usb_interfaces.length > 0 || usbStatus.adb_devices.length > 0;

  useEffect(() => {
    if (mode !== "usb") return;
    onRefreshUsb();
    const t = setInterval(onRefreshUsb, 3000);
    return () => clearInterval(t);
  }, [mode, onRefreshUsb]);

  return (
    <div className="w-full h-full bg-[#0A0A0C] text-slate-100 flex items-center justify-center p-6 overflow-y-auto">
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 gap-5">
        {/* Left: Wireless (QR) / USB Wired Pairing Card */}
        <div className="md:col-span-7 rounded-2xl bg-[#121318] border border-white/10 p-6 flex flex-col justify-between relative">
          {onClose && (
            <button
              onClick={onClose}
              aria-label="Close pairing"
              className="absolute top-4 right-4 p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer transition"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          <div>
            {/* Mode Switcher */}
            <div className="inline-flex p-1 rounded-xl bg-black/40 border border-white/10 mb-4">
              <button
                onClick={() => setMode("wireless")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                  mode === "wireless"
                    ? "bg-sky-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Wifi className="w-3.5 h-3.5" />
                <span>Wireless (QR)</span>
              </button>
              <button
                onClick={() => setMode("usb")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                  mode === "usb"
                    ? "bg-sky-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Usb className="w-3.5 h-3.5" />
                <span>USB Wired</span>
                {hasUsbReady && (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                )}
              </button>
            </div>

            {mode === "wireless" ? (
              <>
                <div className="flex items-center gap-2 text-sky-400 text-xs font-semibold uppercase tracking-wider mb-1">
                  <QrCode className="w-4 h-4" />
                  <span>Wireless LAN Pairing</span>
                </div>
                <h2 className="text-xl font-semibold text-white">Connect iPhone or Android</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Zero-install WebRTC over local Wi-Fi. No watermark, no cloud.
                </p>
              </>
            ) : (
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 text-sky-400 text-xs font-semibold uppercase tracking-wider mb-1">
                    <Usb className="w-4 h-4" />
                    <span>USB Cable Pairing</span>
                  </div>
                  <h2 className="text-xl font-semibold text-white">Connect via USB Cable</h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Lower latency and zero Wi-Fi drops over cable.
                  </p>
                </div>
                <button
                  onClick={onRefreshUsb}
                  title="Scan USB devices"
                  className="p-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 cursor-pointer shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${usbBusy ? "animate-spin" : ""}`} />
                </button>
              </div>
            )}
          </div>

          {mode === "wireless" ? (
            <>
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
                        {i.kind === "usb" ? "[USB] " : ""}
                        {i.name}: {i.ip}
                      </option>
                    ))}
                  </select>
                </div>
                <code className="text-sky-400 bg-sky-500/10 px-2.5 py-1 rounded-lg">{connectUrl}</code>
              </div>
            </>
          ) : (
            <div className="my-5 space-y-3 text-xs">
              {/* Android Direct USB (ADB Reverse) */}
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold text-white">
                    <Smartphone className="w-4 h-4 text-sky-400" />
                    <span>Android Direct USB (ADB Reverse)</span>
                  </div>
                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                      usbStatus.adb_devices.length > 0
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-white/10 text-slate-400"
                    }`}
                  >
                    {usbStatus.adb_devices.length > 0 ? "Detected" : usbStatus.adb_found ? "Ready" : "No ADB"}
                  </span>
                </div>

                {!usbStatus.adb_found ? (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-400">
                      Install Android Platform-Tools once to launch straight over USB without tethering.
                    </span>
                    <button
                      disabled={usbBusy}
                      onClick={onInstallAdb}
                      className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{usbBusy ? "Installing..." : "Install ADB"}</span>
                    </button>
                  </div>
                ) : usbStatus.adb_unauthorized ? (
                  <p className="text-amber-300">
                    Unlock your Android phone and tap <strong>Allow USB debugging</strong>.
                  </p>
                ) : usbStatus.adb_devices.length > 0 ? (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-emerald-300 font-medium">
                      {usbStatus.adb_devices.join(", ")}
                    </span>
                    <button
                      disabled={usbBusy}
                      onClick={onConnectAndroidUsb}
                      className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {usbBusy ? "Opening..." : "Launch on Android via USB"}
                    </button>
                  </div>
                ) : (
                  <p className="text-slate-400">
                    Connect Android via USB with <strong>USB Debugging</strong> enabled, then click refresh.
                  </p>
                )}
              </div>

              {/* iPhone & Android USB Tethering */}
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold text-white">
                    <Usb className="w-4 h-4 text-emerald-400" />
                    <span>iPhone &amp; Android USB Tethering</span>
                  </div>
                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                      usbStatus.usb_interfaces.length > 0
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-white/10 text-slate-400"
                    }`}
                  >
                    {usbStatus.usb_interfaces.length > 0 ? "USB Network Ready" : "Waiting"}
                  </span>
                </div>

                {usbStatus.usb_interfaces.length > 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-300">
                      Detected: <strong className="text-white">{usbStatus.usb_interfaces[0].name}</strong>{" "}
                      ({usbStatus.usb_interfaces[0].ip})
                    </span>
                    <button
                      onClick={() => {
                        onSelectIp(usbStatus.usb_interfaces[0].ip);
                        setMode("wireless");
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold cursor-pointer"
                    >
                      Use USB QR
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1 text-slate-400">
                    <p>
                      <strong className="text-slate-200">iPhone:</strong> Plug USB cable, enable{" "}
                      <em>Personal Hotspot</em> (USB Only / Trust PC).
                    </p>
                    <p>
                      <strong className="text-slate-200">Android:</strong> Plug USB cable, enable{" "}
                      <em>USB Tethering</em> in Hotspot settings.
                    </p>
                  </div>
                )}
              </div>

              {usbMessage && (
                <div className="px-3 py-2 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-300">
                  {usbMessage}
                </div>
              )}
            </div>
          )}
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
