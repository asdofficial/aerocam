import React, { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Copy,
  Minus,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Pin,
  PinOff,
  QrCode,
  Square,
  Sun,
  X,
} from "lucide-react";
import { AerocamLogo } from "./AerocamLogo";
import type { TelemetryStats, UiPreset } from "../types";
import type { ThemeMode } from "../hooks/useTheme";

interface Props {
  telemetry: TelemetryStats;
  preset: UiPreset;
  alwaysOnTop: boolean;
  theme: ThemeMode;
  onTogglePreset: () => void;
  onTogglePin: () => void;
  onToggleTheme: () => void;
  onOpenQr: () => void;
  updateSlot: React.ReactNode;
}

export const TitleBar: React.FC<Props> = ({
  telemetry,
  preset,
  alwaysOnTop,
  theme,
  onTogglePreset,
  onTogglePin,
  onToggleTheme,
  onOpenQr,
  updateSlot,
}) => {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const win = getCurrentWindow();
    win.isMaximized().then(setMaximized).catch(() => {});
    const unlistenPromise = win.onResized(() => {
      win.isMaximized().then(setMaximized).catch(() => {});
    });
    return () => {
      unlistenPromise.then((fn) => fn()).catch(() => {});
    };
  }, []);

  const handleMinimize = () => {
    getCurrentWindow().minimize().catch(() => {});
  };

  const handleMaximize = () => {
    getCurrentWindow()
      .toggleMaximize()
      .then(() => getCurrentWindow().isMaximized().then(setMaximized))
      .catch(() => {});
  };

  const handleClose = () => {
    getCurrentWindow().close().catch(() => {});
  };

  const statusText =
    telemetry.sourceMode === "phone"
      ? `LIVE · ${telemetry.height}p ${telemetry.fps}fps`
      : telemetry.sourceMode === "test"
        ? "Sinyal Tes"
        : "Siap";

  const statusDotClass =
    telemetry.sourceMode === "phone"
      ? "bg-emerald-500"
      : telemetry.sourceMode === "test"
        ? "bg-amber-500"
        : "bg-[var(--ac-text-subtle)]";

  return (
    <header className="h-[38px] shrink-0 flex items-center justify-between px-2.5 border-b border-[var(--ac-border)] bg-[var(--ac-bg)] select-none">
      {/* Left: Brand + Status (draggable) */}
      <div
        data-tauri-drag-region
        className="flex items-center gap-2.5 min-w-0 flex-1 h-full pr-3"
      >
        <div
          data-tauri-drag-region
          className="flex items-center gap-1.5 text-[var(--ac-accent)] shrink-0"
        >
          <AerocamLogo className="w-[17px] h-[17px]" />
          <span
            data-tauri-drag-region
            className="text-[12.5px] font-semibold tracking-tight text-[var(--ac-text)]"
          >
            AeroCam
          </span>
        </div>

        <span
          data-tauri-drag-region
          className="inline-flex items-center gap-1.5 text-[11px] text-[var(--ac-text-muted)] px-2 py-0.5 rounded-full border border-[var(--ac-border)] bg-[var(--ac-surface)] truncate"
        >
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDotClass}`} />
          <span className="truncate">{statusText}</span>
        </span>
      </div>

      {/* Right: Quick Actions + Window Controls */}
      <div className="flex items-center gap-1 shrink-0">
        {updateSlot}

        <button
          type="button"
          onClick={onOpenQr}
          title="Sambungkan HP (Ctrl+Q)"
          aria-label="Sambungkan HP"
          className="h-7 px-2 rounded-md text-[11px] font-medium flex items-center gap-1.5 ac-btn cursor-pointer"
        >
          <QrCode className="w-3.5 h-3.5 text-[var(--ac-accent)]" />
          <span className="hidden sm:inline">Sambungkan</span>
        </button>

        <button
          type="button"
          onClick={onTogglePin}
          title={alwaysOnTop ? "Matikan Selalu di Atas" : "Selalu di Atas"}
          aria-label={alwaysOnTop ? "Matikan Selalu di Atas" : "Selalu di Atas"}
          className={`h-7 w-7 rounded-md flex items-center justify-center cursor-pointer transition-colors duration-150 ${
            alwaysOnTop ? "ac-btn-active" : "ac-btn text-[var(--ac-text-muted)]"
          }`}
        >
          {alwaysOnTop ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={onTogglePreset}
          title={preset === "full" ? "Mode Ringkas (Ctrl+2)" : "Mode Lengkap (Ctrl+1)"}
          aria-label={preset === "full" ? "Tutup panel pengaturan" : "Buka panel pengaturan"}
          className="h-7 w-7 rounded-md flex items-center justify-center ac-btn text-[var(--ac-text-muted)] cursor-pointer"
        >
          {preset === "full" ? (
            <PanelRightClose className="w-3.5 h-3.5" />
          ) : (
            <PanelRightOpen className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === "dark" ? "Ganti ke Light Mode" : "Ganti ke Dark Mode"}
          aria-label={theme === "dark" ? "Ganti ke Light Mode" : "Ganti ke Dark Mode"}
          className="h-7 w-7 rounded-md flex items-center justify-center ac-btn text-[var(--ac-text-muted)] cursor-pointer"
        >
          {theme === "dark" ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>

        <div className="w-px h-4 bg-[var(--ac-border)] mx-1" />

        <button
          type="button"
          onClick={handleMinimize}
          title="Perkecil"
          aria-label="Perkecil jendela"
          className="h-7 w-8 rounded-md flex items-center justify-center text-[var(--ac-text-muted)] hover:text-[var(--ac-text)] hover:bg-[var(--ac-surface-hover)] active:bg-[var(--ac-border)] transition-colors duration-150 cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5 stroke-[1.75]" />
        </button>

        <button
          type="button"
          onClick={handleMaximize}
          title={maximized ? "Kembalikan ukuran" : "Perbesar"}
          aria-label={maximized ? "Kembalikan ukuran jendela" : "Perbesar jendela"}
          className="h-7 w-8 rounded-md flex items-center justify-center text-[var(--ac-text-muted)] hover:text-[var(--ac-text)] hover:bg-[var(--ac-surface-hover)] active:bg-[var(--ac-border)] transition-colors duration-150 cursor-pointer"
        >
          {maximized ? (
            <Copy className="w-3 h-3 stroke-[1.75]" />
          ) : (
            <Square className="w-3 h-3 stroke-[1.75]" />
          )}
        </button>

        <button
          type="button"
          onClick={handleClose}
          title="Tutup"
          aria-label="Tutup aplikasi"
          className="h-7 w-8 rounded-md flex items-center justify-center text-[var(--ac-text-muted)] hover:text-white hover:bg-rose-600 active:bg-rose-700 transition-colors duration-150 cursor-pointer"
        >
          <X className="w-3.5 h-3.5 stroke-[1.75]" />
        </button>
      </div>
    </header>
  );
};
