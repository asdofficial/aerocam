import { useAerocamEngine } from "./hooks/useAerocamEngine";
import { useUpdater } from "./hooks/useUpdater";
import { useTheme } from "./hooks/useTheme";
import { TitleBar } from "./components/TitleBar";
import { UpdateButton } from "./components/UpdateButton";
import { QrOnboardingView } from "./components/QrOnboardingView";
import { WorkspaceView } from "./components/WorkspaceView";

export function App() {
  const engine = useAerocamEngine();
  const updater = useUpdater(engine.appInfo.version);
  const { theme, toggleTheme } = useTheme();

  const updateSlot = (
    <UpdateButton
      status={updater.status}
      currentVersion={updater.currentVersion}
      latestVersion={updater.latestVersion}
      hasSha256Sidecar={updater.hasSha256Sidecar}
      preparedInfo={updater.preparedInfo}
      errorMsg={updater.errorMsg}
      onCheck={() => void updater.checkForUpdate(false)}
      onInstall={() => void updater.installUpdate()}
      onConfirmUnsigned={() => void updater.confirmUnsignedInstall()}
      onCancelUnsigned={updater.cancelUnsignedInstall}
    />
  );

  return (
    <main className="w-screen h-screen flex flex-col overflow-hidden bg-[var(--ac-bg)] text-[var(--ac-text)]">
      <video ref={engine.videoRef} className="hidden" playsInline muted />
      <audio ref={engine.audioRef} className="hidden" />

      <TitleBar
        telemetry={engine.telemetry}
        preset={engine.config.ui_preset}
        alwaysOnTop={engine.config.always_on_top}
        theme={theme}
        onTogglePreset={() =>
          engine.setUiPreset(engine.config.ui_preset === "full" ? "compact" : "full")
        }
        onTogglePin={() =>
          engine.updateField("always_on_top", !engine.config.always_on_top)
        }
        onToggleTheme={toggleTheme}
        onOpenQr={() => engine.setShowQrModal(true)}
        updateSlot={updateSlot}
      />

      <WorkspaceView
        canvasRef={engine.canvasRef}
        config={engine.config}
        telemetry={engine.telemetry}
        audioLevel={engine.audioLevel}
        audioOutputs={engine.audioOutputs}
        vcamRegistered={engine.appInfo.vcam_registered}
        torchEnabled={engine.torchEnabled}
        blackoutEnabled={engine.blackoutEnabled}
        lastError={engine.lastError}
        onClearError={engine.clearError}
        updateField={engine.updateField}
        onResetOptics={engine.resetOpticalAdjustments}
        onToggleTorch={engine.toggleRemoteTorch}
        onToggleBlackout={engine.toggleRemoteBlackout}
        onToggleTestSignal={engine.toggleTestSignal}
        onRegisterVcam={() => void engine.registerVcam()}
        onFixFirewall={() => void engine.fixFirewall()}
        onOpenQr={() => engine.setShowQrModal(true)}
        onExpandPanel={() => engine.setUiPreset("full")}
      />

      {engine.showQrModal && (
        <QrOnboardingView
          qrDataUrl={engine.qrDataUrl}
          displayConnectUrl={engine.displayConnectUrl}
          interfaces={engine.interfaces}
          selectedIp={engine.selectedIp}
          onSelectIp={engine.setSelectedIp}
          appInfo={engine.appInfo}
          onRegisterVcam={() => void engine.registerVcam()}
          onFixFirewall={() => void engine.fixFirewall()}
          onToggleTestSignal={engine.toggleTestSignal}
          usbStatus={engine.usbStatus}
          usbBusy={engine.usbBusy}
          usbMessage={engine.usbMessage}
          onRefreshUsb={() => void engine.refreshUsb()}
          onConnectAndroidUsb={() => void engine.connectAndroidUsb()}
          onInstallAdb={() => void engine.installAdbTool()}
          onClose={() => engine.setShowQrModal(false)}
        />
      )}
    </main>
  );
}

export default App;
