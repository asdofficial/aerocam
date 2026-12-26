import React from "react";
import { AlertCircle, Check, Download, RefreshCw, ShieldAlert } from "lucide-react";
import type { PreparedUpdateInfo, UpdateStatus } from "../hooks/useUpdater";

interface Props {
  status: UpdateStatus;
  currentVersion: string;
  latestVersion: string;
  hasSha256Sidecar: boolean;
  preparedInfo: PreparedUpdateInfo | null;
  errorMsg?: string;
  onCheck: () => void;
  onInstall: () => void;
  onConfirmUnsigned: () => void;
  onCancelUnsigned: () => void;
}

export const UpdateButton: React.FC<Props> = ({
  status,
  currentVersion,
  latestVersion,
  hasSha256Sidecar,
  preparedInfo,
  errorMsg,
  onCheck,
  onInstall,
  onConfirmUnsigned,
  onCancelUnsigned,
}) => {
  return (
    <>
      {status === "available" && (
        <button
          type="button"
          onClick={onInstall}
          title={
            hasSha256Sidecar
              ? `Unduh & verifikasi AeroCam v${latestVersion}`
              : `AeroCam v${latestVersion} tersedia (tanpa file .sha256 — akan diblokir fail-closed)`
          }
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold cursor-pointer ac-btn-accent"
        >
          <Download className="w-3 h-3" />
          <span>Update v{latestVersion}</span>
        </button>
      )}

      {status === "downloading" && (
        <button
          type="button"
          disabled
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium cursor-wait ac-btn opacity-80"
        >
          <RefreshCw className="w-3 h-3 animate-spin" />
          <span>Memverifikasi...</span>
        </button>
      )}

      {status === "checking" && (
        <button
          type="button"
          disabled
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium ac-btn opacity-80"
        >
          <RefreshCw className="w-3 h-3 animate-spin" />
          <span>Cek...</span>
        </button>
      )}

      {status === "latest" && (
        <button
          type="button"
          onClick={onCheck}
          title="Versi sudah paling baru"
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium text-emerald-400 border border-emerald-500/30 bg-emerald-500/10 cursor-pointer"
        >
          <Check className="w-3 h-3" />
          <span>Terbaru</span>
        </button>
      )}

      {status === "error" && (
        <button
          type="button"
          onClick={onCheck}
          title={errorMsg || "Gagal cek update. Klik untuk coba lagi."}
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium text-rose-400 border border-rose-500/30 bg-rose-500/10 cursor-pointer"
        >
          <AlertCircle className="w-3 h-3" />
          <span>Coba Lagi</span>
        </button>
      )}

      {(status === "idle" || status === "confirm_unsigned") && (
        <button
          type="button"
          onClick={onCheck}
          title="Cek pembaruan AeroCam"
          className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-mono ac-btn cursor-pointer text-[var(--ac-text-muted)]"
        >
          <RefreshCw className="w-3 h-3 text-[var(--ac-accent)]" />
          <span>v{currentVersion}</span>
        </button>
      )}

      {status === "confirm_unsigned" && preparedInfo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Installer Tanpa Tanda Tangan Digital"
        >
          <div className="ac-glass rounded-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="text-sm font-semibold">
                  Installer v{preparedInfo.version} belum bertanda tangan digital
                </h2>
                <p className="text-xs text-[var(--ac-text-muted)] leading-relaxed">
                  File <span className="font-mono">{preparedInfo.installer_name}</span> sudah lolos
                  verifikasi checksum <span className="font-semibold">SHA-256 resmi</span>, namun
                  status Authenticode Windows masih{" "}
                  <span className="font-mono text-amber-400">{preparedInfo.authenticode_status}</span>.
                </p>
              </div>
            </div>

            <div className="rounded-lg bg-black/25 border border-[var(--ac-border)] p-2.5 text-[11px] font-mono break-all text-[var(--ac-text-muted)]">
              SHA-256: {preparedInfo.sha256}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onCancelUnsigned}
                className="px-3 py-1.5 rounded-lg text-xs font-medium ac-btn cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={onConfirmUnsigned}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold ac-btn-accent cursor-pointer"
              >
                Tetap Jalankan
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
