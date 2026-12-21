import React from "react";
import { useAerocamEngine } from "./hooks/useAerocamEngine";
import { useUpdater } from "./hooks/useUpdater";
import { UpdateButton } from "./components/UpdateButton";
import { QrOnboardingView } from "./components/QrOnboardingView";
import { LayoutSwitcherModal } from "./components/LayoutSwitcherModal";
import { ContinuityMinimalLayout } from "./components/layouts/ContinuityMinimalLayout";
import { CompactHudLayout } from "./components/layouts/CompactHudLayout";
import { BentoGridLayout } from "./components/layouts/BentoGridLayout";
import { HybridOledLayout } from "./components/layouts/HybridOledLayout";
import { GlassAuroraLayout } from "./components/layouts/GlassAuroraLayout";

export function App() {
  const engine = useAerocamEngine();
  const updater = useUpdater(engine.appInfo.version);

  const updateButton = (
    <UpdateButton
      status={updater.status}
      currentVersion={updater.currentVersion}
      latestVersion={updater.latestVersion}
      errorMsg={updater.errorMsg}
      onCheck={() => updater.checkForUpdate(false)}
      onInstall={updater.installUpdate}
    />
  );

  const compactUpdateButton = (
    <UpdateButton
      compact
      status={updater.status}
      currentVersion={updater.currentVersion}
      latestVersion={updater.latestVersion}
      errorMsg={updater.errorMsg}
      onCheck={() => updater.checkForUpdate(false)}
      onInstall={updater.installUpdate}
    />
  );

  const renderActiveLayout = () => {
    if (!engine.telemetry.connected && !engine.showQrModal && engine.config.ui_preset !== "bento") {
      return (
        <QrOnboardingView
          qrDataUrl={engine.qrDataUrl}
          connectUrl={engine.connectUrl}
          interfaces={engine.interfaces}
          selectedIp={engine.selectedIp}
          onSelectIp={engine.setSelectedIp}
          config={engine.config}
          appInfo={engine.appInfo}
          onRegisterVcam={engine.registerVcam}
          onFixFirewall={engine.fixFirewall}
          onToggleTestSignal={engine.toggleTestSignal}
          usbStatus={engine.usbStatus}
          usbBusy={engine.usbBusy}
          usbMessage={engine.usbMessage}
          onRefreshUsb={engine.refreshUsb}
          onConnectAndroidUsb={engine.connectAndroidUsb}
          onInstallAdb={engine.installAdbTool}
          updateSlot={updateButton}
        />
      );
    }

    switch (engine.config.ui_preset) {
      case "continuity":
        return (
          <ContinuityMinimalLayout
            canvasRef={engine.canvasRef}
            config={engine.config}
            telemetry={engine.telemetry}
            audioLevel={engine.audioLevel}
            qrDataUrl={engine.qrDataUrl}
            connectUrl={engine.connectUrl}
            vcamRegistered={engine.appInfo.vcam_registered}
            updateField={engine.updateField}
            onOpenQr={() => engine.setShowQrModal(true)}
            onOpenLayouts={() => engine.setShowPresetModal(true)}
            onRegisterVcam={engine.registerVcam}
            updateSlot={updateButton}
          />
        );
      case "hud":
        return (
          <CompactHudLayout
            canvasRef={engine.canvasRef}
            config={engine.config}
            telemetry={engine.telemetry}
            updateField={engine.updateField}
            onOpenQr={() => engine.setShowQrModal(true)}
            onOpenLayouts={() => engine.setShowPresetModal(true)}
            updateSlot={compactUpdateButton}
          />
        );
      case "bento":
        return (
          <BentoGridLayout
            canvasRef={engine.canvasRef}
            config={engine.config}
            telemetry={engine.telemetry}
            audioLevel={engine.audioLevel}
            qrDataUrl={engine.qrDataUrl}
            connectUrl={engine.connectUrl}
            vcamRegistered={engine.appInfo.vcam_registered}
            updateField={engine.updateField}
            onOpenQr={() => engine.setShowQrModal(true)}
            onOpenLayouts={() => engine.setShowPresetModal(true)}
            onRegisterVcam={engine.registerVcam}
            updateSlot={updateButton}
          />
        );
      case "aurora":
        return (
          <GlassAuroraLayout
            canvasRef={engine.canvasRef}
            config={engine.config}
            telemetry={engine.telemetry}
            audioLevel={engine.audioLevel}
            updateField={engine.updateField}
            onOpenQr={() => engine.setShowQrModal(true)}
            onOpenLayouts={() => engine.setShowPresetModal(true)}
            updateSlot={updateButton}
          />
        );
      case "hybrid":
      default:
        return (
          <HybridOledLayout
            canvasRef={engine.canvasRef}
            config={engine.config}
            telemetry={engine.telemetry}
            audioLevel={engine.audioLevel}
            vcamRegistered={engine.appInfo.vcam_registered}
            updateField={engine.updateField}
            onOpenQr={() => engine.setShowQrModal(true)}
            onOpenLayouts={() => engine.setShowPresetModal(true)}
            onRegisterVcam={engine.registerVcam}
            updateSlot={updateButton}
          />
        );
    }
  };

  return (
    <main className="w-screen h-screen overflow-hidden bg-[#0A0A0C]">
      <video ref={engine.videoRef} className="hidden" playsInline muted />
      <audio ref={engine.audioRef} className="hidden" />

      {renderActiveLayout()}

      {engine.showQrModal && (
        <div className="fixed inset-0 z-40">
          <QrOnboardingView
            qrDataUrl={engine.qrDataUrl}
            connectUrl={engine.connectUrl}
            interfaces={engine.interfaces}
            selectedIp={engine.selectedIp}
            onSelectIp={engine.setSelectedIp}
            config={engine.config}
            appInfo={engine.appInfo}
            onRegisterVcam={engine.registerVcam}
            onFixFirewall={engine.fixFirewall}
            onToggleTestSignal={engine.toggleTestSignal}
            usbStatus={engine.usbStatus}
            usbBusy={engine.usbBusy}
            usbMessage={engine.usbMessage}
            onRefreshUsb={engine.refreshUsb}
            onConnectAndroidUsb={engine.connectAndroidUsb}
            onInstallAdb={engine.installAdbTool}
            updateSlot={updateButton}
            onClose={() => engine.setShowQrModal(false)}
          />
        </div>
      )}

      {engine.showPresetModal && (
        <LayoutSwitcherModal
          current={engine.config.ui_preset}
          onSelect={engine.setUiPreset}
          onClose={() => engine.setShowPresetModal(false)}
        />
      )}
    </main>
  );
}

export default App;
