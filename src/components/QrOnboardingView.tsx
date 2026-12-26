import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Cable,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FlaskConical,
  RefreshCw,
  Shield,
  Smartphone,
  Video,
  Wifi,
  X,
} from "lucide-react";
import type { AppInfo, NetworkInterfaceInfo, UsbStatus } from "../types";

interface Props {
  qrDataUrl: string;
  displayConnectUrl: string;
  interfaces: NetworkInterfaceInfo[];
  selectedIp: string;
  onSelectIp: (ip: string) => void;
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
  onClose?: () => void;
}

export const QrOnboardingView: React.FC<Props> = ({
  qrDataUrl,
  displayConnectUrl,
  interfaces,
  selectedIp,
  onSelectIp,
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
  onClose,
}) => {
  const [tab, setTab] = useState<"wifi" | "usb">("wifi");
  const [showCertGuide, setShowCertGuide] = useState<boolean>(false);

  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const card = (
    <div
      className="ac-glass rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4"
      role={onClose ? "dialog" : undefined}
      aria-modal={onClose ? true : undefined}
      aria-label="Sambungkan Kamera HP"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold tracking-tight">Sambungkan Kamera HP</h1>
          <p className="text-xs text-[var(--ac-text-muted)]">
            Scan QR lewat browser HP di Wi-Fi yang sama, atau colok kabel USB.
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            title="Tutup"
            aria-label="Tutup jendela sambungkan"
            className="h-7 w-7 rounded-md flex items-center justify-center ac-btn text-[var(--ac-text-muted)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* HTTPS Bind Failure Banner */}
      {!appInfo.https_ready && appInfo.https_error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/12 p-3 flex items-start gap-2.5 text-xs text-rose-300"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
          <div className="space-y-1">
            <p className="font-semibold">Server HTTPS lokal tidak aktif</p>
            <p className="text-rose-200/90 leading-relaxed">{appInfo.https_error}</p>
          </div>
        </div>
      )}

      {/* Mode Tabs */}
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--ac-bg)] border border-[var(--ac-border)]">
        <button
          type="button"
          onClick={() => setTab("wifi")}
          className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors duration-150 ${
            tab === "wifi" ? "ac-btn-accent" : "text-[var(--ac-text-muted)] hover:text-[var(--ac-text)]"
          }`}
        >
          <Wifi className="w-3.5 h-3.5" />
          <span>Wi-Fi (QR)</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("usb");
            onRefreshUsb();
          }}
          className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors duration-150 ${
            tab === "usb" ? "ac-btn-accent" : "text-[var(--ac-text-muted)] hover:text-[var(--ac-text)]"
          }`}
        >
          <Cable className="w-3.5 h-3.5" />
          <span>Kabel USB</span>
        </button>
      </div>

      {/* Tab Content */}
      {tab === "wifi" ? (
        <div className="grid grid-cols-1 md:grid-cols-[210px_1fr] gap-4 items-start">
          {/* QR Box */}
          <div className="flex flex-col items-center gap-2 p-3 rounded-xl ac-card">
            {appInfo.https_ready && qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="QR Code untuk menyambungkan kamera HP"
                className="w-44 h-44 rounded-lg bg-white p-1.5"
              />
            ) : (
              <div className="w-44 h-44 rounded-lg border border-dashed border-[var(--ac-border-strong)] flex items-center justify-center text-center p-3 text-xs text-[var(--ac-text-muted)]">
                {appInfo.https_ready ? "Membuat QR..." : "QR dinonaktifkan (port 8443 gagal dibuka)"}
              </div>
            )}
            <div className="text-[11px] font-mono text-[var(--ac-text-muted)] truncate max-w-full">
              {displayConnectUrl}
            </div>
            <p className="text-[10px] text-[var(--ac-text-subtle)] text-center">
              Token pairing otomatis tersisip di dalam QR
            </p>
          </div>

          {/* Steps & Network Picker */}
          <div className="space-y-3">
            {interfaces.length > 0 && (
              <div className="space-y-1.5">
                <label
                  htmlFor="ac-iface-select"
                  className="text-[11px] font-medium text-[var(--ac-text-muted)]"
                >
                  Jaringan PC
                </label>
                <select
                  id="ac-iface-select"
                  value={selectedIp}
                  onChange={(e) => onSelectIp(e.target.value)}
                  className="w-full rounded-lg px-2.5 py-2 text-xs ac-btn focus:outline-none focus:border-[var(--ac-accent)]"
                >
                  {interfaces.map((iface) => (
                    <option key={`${iface.name}-${iface.ip}`} value={iface.ip}>
                      {iface.name} — {iface.ip}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <ol className="text-xs text-[var(--ac-text-muted)] space-y-1.5 list-decimal list-inside leading-relaxed">
              <li>Pastikan HP dan PC ada di Wi-Fi yang sama.</li>
              <li>Scan QR pakai kamera HP, lalu buka link-nya di Safari / Chrome.</li>
              <li>Ketuk <span className="font-semibold text-[var(--ac-text)]">Mulai Kamera</span> dan izinkan kamera &amp; mic.</li>
            </ol>

            {/* Collapsible Local Certificate Guide */}
            <div className="rounded-xl border border-[var(--ac-border)] bg-[var(--ac-surface)] overflow-hidden">
              <button
                type="button"
                onClick={() => setShowCertGuide((v) => !v)}
                className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-left cursor-pointer hover:bg-[var(--ac-surface-hover)] transition-colors duration-150"
              >
                <span>Muncul peringatan &ldquo;Tidak Aman&rdquo; di HP?</span>
                {showCertGuide ? (
                  <ChevronUp className="w-3.5 h-3.5 text-[var(--ac-text-muted)]" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--ac-text-muted)]" />
                )}
              </button>
              {showCertGuide && (
                <div className="px-3 pb-3 pt-1 text-[11.5px] text-[var(--ac-text-muted)] space-y-1.5 border-t border-[var(--ac-border)] leading-relaxed">
                  <p>
                    Ini normal karena AeroCam berjalan di HTTPS lokal PC kamu sendiri (tanpa cloud).
                  </p>
                  <p>
                    <span className="font-semibold text-[var(--ac-text)]">Cara cepat:</span> Ketuk{" "}
                    <span className="font-medium">Lanjutan (Advanced)</span> lalu lanjutkan ke alamat{" "}
                    <span className="font-mono">{selectedIp}</span> (pastikan IP sama persis dengan di layar PC ini).
                  </p>
                  <p>
                    <span className="font-semibold text-[var(--ac-text)]">Opsional (sekali saja):</span>{" "}
                    Buka <span className="font-mono">{displayConnectUrl}/ca.crt</span> di HP untuk
                    memasang sertifikat lokal PC kamu sendiri (di iPhone: Pengaturan → Profil Diunduh →
                    Umum → Mengenai → Pengaturan Kepercayaan Sertifikat). Jangan pasang sertifikat dari PC orang lain.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Android ADB Section */}
          <div className="rounded-xl ac-card p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-[var(--ac-accent)]" />
                <span className="text-xs font-semibold">Android via Kabel USB (ADB)</span>
              </div>
              <button
                type="button"
                onClick={onRefreshUsb}
                disabled={usbBusy}
                className="px-2 py-1 rounded-md text-[11px] ac-btn flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${usbBusy ? "animate-spin" : ""}`} />
                <span>Cek Ulang</span>
              </button>
            </div>

            {!usbStatus.adb_found ? (
              <div className="space-y-2">
                <p className="text-xs text-[var(--ac-text-muted)]">
                  Pasang Android Platform-Tools sekali saja (resmi Google, terverifikasi SHA-256) agar HP Android bisa langsung tersambung.
                </p>
                <button
                  type="button"
                  onClick={onInstallAdb}
                  disabled={usbBusy}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold ac-btn-accent flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{usbBusy ? "Memasang..." : "Pasang ADB Resmi"}</span>
                </button>
              </div>
            ) : usbStatus.adb_unauthorized ? (
              <p className="text-xs text-amber-400">
                Buka kunci layar HP Android, lalu ketuk <strong>Izinkan USB Debugging</strong>.
              </p>
            ) : usbStatus.adb_devices.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Terdeteksi: {usbStatus.adb_devices.join(", ")}
                </span>
                <button
                  type="button"
                  onClick={onConnectAndroidUsb}
                  disabled={usbBusy || !appInfo.https_ready}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold ac-btn-accent cursor-pointer"
                >
                  {usbBusy ? "Menyambungkan..." : "Buka di Android"}
                </button>
              </div>
            ) : (
              <p className="text-xs text-[var(--ac-text-muted)]">
                Colok kabel USB, aktifkan <strong>USB Debugging</strong> di Opsi Pengembang HP, lalu klik <strong>Cek Ulang</strong>.
              </p>
            )}

            {usbMessage && (
              <p className="text-[11px] text-[var(--ac-text-muted)] border-t border-[var(--ac-border)] pt-2">
                {usbMessage}
              </p>
            )}

            <p className="text-[11px] text-[var(--ac-text-subtle)] leading-relaxed">
              Catatan: ADB meneruskan halaman &amp; sinyal lewat kabel, tetapi video WebRTC tetap butuh jalur jaringan lokal (Wi-Fi yang sama atau Penambatan USB).
            </p>
          </div>

          {/* iPhone & Android USB Tethering */}
          <div className="rounded-xl ac-card p-3.5 space-y-1.5 text-xs text-[var(--ac-text-muted)] leading-relaxed">
            <div className="font-semibold text-[var(--ac-text)]">iPhone &amp; Android (Penambatan USB)</div>
            <p>
              <strong>iPhone:</strong> Colok kabel USB, nyalakan <em>Hotspot Pribadi</em>, ketuk{" "}
              <em>Percayai PC</em>, lalu pilih IP <span className="font-mono">172.20.10.x</span> di tab Wi-Fi (QR).
            </p>
            <p>
              <strong>Android:</strong> Colok kabel USB, nyalakan <em>Penambatan USB</em> di pengaturan Hotspot, lalu pilih jaringan USB yang muncul.
            </p>
          </div>
        </div>
      )}

      {/* Bottom Quick Utilities */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--ac-border)]">
        <div className="flex flex-wrap items-center gap-1.5">
          {!appInfo.vcam_registered ? (
            <button
              type="button"
              onClick={onRegisterVcam}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium ac-btn-active flex items-center gap-1.5 cursor-pointer"
            >
              <Video className="w-3.5 h-3.5" />
              <span>Pasang Virtual Cam</span>
            </button>
          ) : (
            <span className="px-2.5 py-1.5 rounded-lg text-xs text-emerald-400 border border-emerald-500/30 bg-emerald-500/10 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Virtual Cam Aktif</span>
            </span>
          )}

          <button
            type="button"
            onClick={onFixFirewall}
            title="Tambahkan aturan firewall Windows (1x izin admin)"
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium ac-btn flex items-center gap-1.5 cursor-pointer"
          >
            <Shield className="w-3.5 h-3.5 text-[var(--ac-accent)]" />
            <span>Izinkan Firewall</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onToggleTestSignal();
            onClose?.();
          }}
          className="px-2.5 py-1.5 rounded-lg text-xs font-medium ac-btn flex items-center gap-1.5 cursor-pointer"
        >
          <FlaskConical className="w-3.5 h-3.5 text-[var(--ac-accent)]" />
          <span>Sinyal Tes</span>
        </button>
      </div>
    </div>
  );

  if (onClose) {
    return (
      <div
        className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        onClick={onClose}
      >
        {card}
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex items-center justify-center p-4 overflow-y-auto">
      {card}
    </div>
  );
};
