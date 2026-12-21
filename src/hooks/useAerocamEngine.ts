import { useEffect, useRef, useState, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import QRCode from "qrcode";
import type {
  AerocamConfig,
  AppInfo,
  NetworkInterfaceInfo,
  TelemetryStats,
  UiPreset,
  UsbStatus,
} from "../types";

const DEFAULT_CONFIG: AerocamConfig = {
  ui_preset: "hybrid",
  resolution: "1080p",
  fps: 60,
  port: 8443,
  mic_enabled: true,
  audio_sink_id: "default",
  mirror: true,
  rotation: 0,
  exposure: 0,
  contrast: 0,
  saturation: 0,
  zoom: 1.0,
  color_preset: "natural",
  guides: false,
  always_on_top: false,
  aspect_mode: "cover",
};

export function useAerocamEngine() {
  const [config, setConfig] = useState<AerocamConfig>(DEFAULT_CONFIG);
  const [appInfo, setAppInfo] = useState<AppInfo>({
    version: "1.0.0",
    ipc_port: 0,
    https_port: 8443,
    vcam_registered: false,
  });
  const [interfaces, setInterfaces] = useState<NetworkInterfaceInfo[]>([]);
  const [selectedIp, setSelectedIp] = useState<string>("127.0.0.1");
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [showQrModal, setShowQrModal] = useState<boolean>(false);
  const [showPresetModal, setShowPresetModal] = useState<boolean>(false);
  const [usbStatus, setUsbStatus] = useState<UsbStatus>({
    adb_found: false,
    adb_devices: [],
    adb_unauthorized: false,
    usb_interfaces: [],
    https_port: 8443,
  });
  const [usbBusy, setUsbBusy] = useState<boolean>(false);
  const [usbMessage, setUsbMessage] = useState<string>("");

  const [telemetry, setTelemetry] = useState<TelemetryStats>({
    connected: false,
    deviceName: "No Device",
    width: 1920,
    height: 1080,
    fps: 0,
    latencyMs: 0,
    bitrateMbps: 0,
    battery: null,
    sourceMode: "none",
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const sessionIdRef = useRef<string>("");
  const configRef = useRef<AerocamConfig>(DEFAULT_CONFIG);
  const testPatternActiveRef = useRef<boolean>(false);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  const saveConfig = useCallback((next: AerocamConfig) => {
    setConfig(next);
    invoke("update_config", { cfg: next }).catch(() => {});
  }, []);

  const updateField = useCallback(
    <K extends keyof AerocamConfig>(key: K, value: AerocamConfig[K]) => {
      const next: AerocamConfig = { ...configRef.current, [key]: value };
      if (key === "resolution" && value === "4k" && next.fps === 60) {
        next.fps = 30;
      } else if (key === "fps" && value === 60 && next.resolution === "4k") {
        next.fps = 30;
      }
      saveConfig(next);

      if (dcRef.current && dcRef.current.readyState === "open") {
        if (key === "resolution" || key === "fps") {
          dcRef.current.send(
            JSON.stringify({ type: "set_quality", res: next.resolution, fps: next.fps })
          );
        } else if (key === "mic_enabled") {
          dcRef.current.send(JSON.stringify({ type: "set_mic", enabled: next.mic_enabled }));
        }
      }
    },
    [saveConfig]
  );

  const setUiPreset = useCallback(
    (preset: UiPreset) => {
      const isHud = preset === "hud";
      updateField("ui_preset", preset);
      invoke("set_hud_mode", { enabled: isHud }).catch(() => {});
    },
    [updateField]
  );

  const refreshSystem = useCallback(async () => {
    try {
      const [info, ifaces, cfg] = await Promise.all([
        invoke<AppInfo>("get_app_info"),
        invoke<NetworkInterfaceInfo[]>("get_network_info"),
        invoke<AerocamConfig>("get_config"),
      ]);
      setAppInfo(info);
      setInterfaces(ifaces);
      if (ifaces.length > 0) setSelectedIp(ifaces[0].ip);
      setConfig(cfg);
      if (cfg.ui_preset === "hud") {
        invoke("set_hud_mode", { enabled: true }).catch(() => {});
      }
    } catch {}
  }, []);

  useEffect(() => {
    refreshSystem();
    navigator.mediaDevices
      ?.enumerateDevices()
      .then((devs) => setAudioOutputs(devs.filter((d) => d.kind === "audiooutput")))
      .catch(() => {});
  }, [refreshSystem]);

  // Generate QR Code whenever selectedIp or https_port changes
  const connectUrl = `https://${selectedIp}:${appInfo.https_port}`;
  useEffect(() => {
    QRCode.toDataURL(connectUrl, {
      width: 240,
      margin: 2,
      color: { dark: "#0A0A0C", light: "#FFFFFF" },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [connectUrl]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey) return;
      if (e.key === "1") setUiPreset("continuity");
      else if (e.key === "2") setUiPreset("hud");
      else if (e.key === "3") setUiPreset("bento");
      else if (e.key === "4") setUiPreset("hybrid");
      else if (e.key === "5") setUiPreset("aurora");
      else if (e.key.toLowerCase() === "m") updateField("mic_enabled", !configRef.current.mic_enabled);
      else if (e.key.toLowerCase() === "f") updateField("mirror", !configRef.current.mirror);
      else if (e.key.toLowerCase() === "g") updateField("guides", !configRef.current.guides);
      else if (e.key.toLowerCase() === "q") setShowQrModal((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setUiPreset, updateField]);

  // WebSocket frame bridge + IPC signaling poll
  useEffect(() => {
    if (!appInfo.ipc_port) return;
    const ipcBase = `http://127.0.0.1:${appInfo.ipc_port}`;
    const ws = new WebSocket(`ws://127.0.0.1:${appInfo.ipc_port}/ipc/frames`);
    ws.binaryType = "arraybuffer";
    wsRef.current = ws;

    const pendingRemoteIce: RTCIceCandidateInit[] = [];

    const waitIceGather = (peer: RTCPeerConnection, timeoutMs = 450) =>
      new Promise<void>((resolve) => {
        if (peer.iceGatheringState === "complete") {
          resolve();
          return;
        }
        const timer = setTimeout(resolve, timeoutMs);
        const onState = () => {
          if (peer.iceGatheringState === "complete") {
            clearTimeout(timer);
            peer.removeEventListener("icegatheringstatechange", onState);
            resolve();
          }
        };
        peer.addEventListener("icegatheringstatechange", onState);
      });

    const handleOffer = async (offer: { session_id: string; sdp: string; device_name?: string }) => {
      sessionIdRef.current = offer.session_id;
      pendingRemoteIce.length = 0;
      if (pcRef.current) {
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.close();
      }

      const pc = new RTCPeerConnection({ iceServers: [] });
      pcRef.current = pc;

      pc.ondatachannel = (ev) => {
        const dc = ev.channel;
        dcRef.current = dc;
        dc.onmessage = (m) => {
          try {
            const msg = JSON.parse(m.data);
            if (msg.type === "telemetry") {
              setTelemetry((prev) => ({
                ...prev,
                width: msg.width || prev.width,
                height: msg.height || prev.height,
                fps: msg.fps || prev.fps,
                battery: msg.battery ?? prev.battery,
              }));
            }
          } catch {}
        };
      };

      pc.ontrack = (ev) => {
        const rec = ev.receiver as RTCRtpReceiver & {
          playoutDelayHint?: number;
          jitterBufferTarget?: number;
        };
        if (rec) {
          if ("playoutDelayHint" in rec) rec.playoutDelayHint = 0;
          if ("jitterBufferTarget" in rec) rec.jitterBufferTarget = 0;
        }
        const stream = ev.streams[0];
        if (!stream) return;
        if (ev.track.kind === "video" && videoRef.current) {
          testPatternActiveRef.current = false;
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
          setTelemetry((prev) => ({
            ...prev,
            connected: true,
            deviceName: offer.device_name || "Phone Camera",
            sourceMode: "phone",
          }));
          invoke("set_vcam_streaming", { active: true }).catch(() => {});
        }
        if (ev.track.kind === "audio" && audioRef.current) {
          audioRef.current.srcObject = stream;
          audioRef.current.play().catch(() => {});
          try {
            const ctx = new AudioContext();
            const src = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 64;
            src.connect(analyser);
            const buf = new Uint8Array(analyser.frequencyBinCount);
            const tick = () => {
              if (!pcRef.current) return;
              analyser.getByteFrequencyData(buf);
              const avg = buf.reduce((a, b) => a + b, 0) / buf.length;
              setAudioLevel(Math.min(100, Math.round((avg / 128) * 100)));
              requestAnimationFrame(tick);
            };
            tick();
          } catch {}
        }
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          fetch(`${ipcBase}/ipc/ice`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ session_id: offer.session_id, candidate: ev.candidate }),
          }).catch(() => {});
        }
      };

      pc.onconnectionstatechange = () => {
        if (pcRef.current !== pc) return;
        if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
          setTelemetry((prev) => ({ ...prev, connected: false, sourceMode: "none" }));
          invoke("set_vcam_streaming", { active: false }).catch(() => {});
        }
      };

      await pc.setRemoteDescription({ type: "offer", sdp: offer.sdp });
      while (pendingRemoteIce.length > 0) {
        const c = pendingRemoteIce.shift();
        if (c) {
          try {
            await pc.addIceCandidate(c);
          } catch {}
        }
      }
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitIceGather(pc, 450);

      if (pcRef.current !== pc || !pc.localDescription) return;
      await fetch(`${ipcBase}/ipc/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: offer.session_id, sdp: pc.localDescription.sdp }),
      });
    };

    const pollId = setInterval(async () => {
      try {
        const res = await fetch(`${ipcBase}/ipc/poll`);
        const data = await res.json();
        if (data.offer) {
          await handleOffer(data.offer);
        }
        if (Array.isArray(data.ice)) {
          for (const c of data.ice) {
            if (pcRef.current && pcRef.current.remoteDescription) {
              try {
                await pcRef.current.addIceCandidate(c);
              } catch {}
            } else {
              pendingRemoteIce.push(c);
            }
          }
        }
      } catch {}
    }, 300);

    return () => {
      clearInterval(pollId);
      ws.close();
      pcRef.current?.close();
    };
  }, [appInfo.ipc_port]);

  // Canvas render + Virtual Camera binary frame pump (aspect-preserving, zero-queue)
  useEffect(() => {
    let rafId = 0;
    let vfcId = 0;
    let cancelled = false;
    let lastFrameTime = 0;
    let frameCount = 0;
    let fpsTimer = performance.now();
    let pktBuf: Uint8Array | null = null;

    const drawAndSend = (now: number) => {
      const cfg = configRef.current;
      const interval = 1000 / cfg.fps;
      if (now - lastFrameTime < interval * 0.85) return;
      lastFrameTime = now;

      const canvas = canvasRef.current;
      const video = videoRef.current;
      if (!canvas) return;

      const targetW = cfg.resolution === "4k" ? 3840 : cfg.resolution === "720p" ? 1280 : 1920;
      const targetH = cfg.resolution === "4k" ? 2160 : cfg.resolution === "720p" ? 720 : 1080;

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;

      const hasVideo = video && video.readyState >= 2 && video.videoWidth > 0;
      if (!hasVideo && !testPatternActiveRef.current) return;

      ctx.fillStyle = "#0A0A0C";
      ctx.fillRect(0, 0, targetW, targetH);

      ctx.save();
      const bright = 100 + cfg.exposure;
      const cont = 100 + cfg.contrast;
      const sat = cfg.color_preset === "mono" ? 0 : cfg.color_preset === "vivid" ? 135 + cfg.saturation : 100 + cfg.saturation;
      ctx.filter = `brightness(${bright}%) contrast(${cont}%) saturate(${sat}%)`;

      ctx.translate(targetW / 2, targetH / 2);
      ctx.scale(cfg.mirror ? -cfg.zoom : cfg.zoom, cfg.zoom);
      ctx.rotate((cfg.rotation * Math.PI) / 180);

      if (hasVideo && video) {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        const rot90 = cfg.rotation === 90 || cfg.rotation === 270;
        const effW = rot90 ? vh : vw;
        const effH = rot90 ? vw : vh;
        const scale =
          cfg.aspect_mode === "contain"
            ? Math.min(targetW / effW, targetH / effH)
            : Math.max(targetW / effW, targetH / effH);
        const drawW = vw * scale;
        const drawH = vh * scale;
        ctx.drawImage(video, -drawW / 2, -drawH / 2, drawW, drawH);
      } else {
        const grad = ctx.createLinearGradient(-targetW / 2, -targetH / 2, targetW / 2, targetH / 2);
        grad.addColorStop(0, "#0f172a");
        grad.addColorStop(1, "#020617");
        ctx.fillStyle = grad;
        ctx.fillRect(-targetW / 2, -targetH / 2, targetW, targetH);
        ctx.fillStyle = "#38BDF8";
        ctx.font = `bold ${Math.round(targetH * 0.05)}px Inter, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("AEROCAM TEST SIGNAL", 0, 0);
      }
      ctx.restore();

      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN && ws.bufferedAmount === 0) {
        const img = ctx.getImageData(0, 0, targetW, targetH);
        const needed = 16 + img.data.length;
        if (!pktBuf || pktBuf.length !== needed) {
          pktBuf = new Uint8Array(needed);
        }
        const dv = new DataView(pktBuf.buffer);
        dv.setUint32(0, targetW, true);
        dv.setUint32(4, targetH, true);
        dv.setUint32(8, cfg.fps, true);
        dv.setUint32(12, 0, true);
        pktBuf.set(img.data, 16);
        ws.send(pktBuf.buffer);
      }

      frameCount++;
      if (now - fpsTimer >= 1000) {
        setTelemetry((prev) => ({ ...prev, fps: frameCount, width: targetW, height: targetH }));
        frameCount = 0;
        fpsTimer = now;
      }
    };

    const scheduleNext = () => {
      if (cancelled) return;
      const v = videoRef.current as (HTMLVideoElement & {
        requestVideoFrameCallback?: (cb: (now: number) => void) => number;
      }) | null;
      if (v && v.readyState >= 2 && typeof v.requestVideoFrameCallback === "function") {
        vfcId = v.requestVideoFrameCallback((now) => {
          drawAndSend(now);
          scheduleNext();
        });
      } else {
        rafId = requestAnimationFrame((now) => {
          drawAndSend(now);
          scheduleNext();
        });
      }
    };

    scheduleNext();
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      const v = videoRef.current as (HTMLVideoElement & {
        cancelVideoFrameCallback?: (id: number) => void;
      }) | null;
      if (v && vfcId && typeof v.cancelVideoFrameCallback === "function") {
        v.cancelVideoFrameCallback(vfcId);
      }
    };
  }, []);

  const toggleTestSignal = useCallback(() => {
    const next = !testPatternActiveRef.current;
    testPatternActiveRef.current = next;
    setTelemetry((prev) => ({
      ...prev,
      connected: next,
      deviceName: next ? "Test Signal" : "No Device",
      sourceMode: next ? "test" : "none",
    }));
    invoke("set_vcam_streaming", { active: next }).catch(() => {});
  }, []);

  const registerVcam = useCallback(async () => {
    await invoke("register_vcam");
    setTimeout(refreshSystem, 1200);
  }, [refreshSystem]);

  const fixFirewall = useCallback(async () => {
    await invoke("fix_firewall");
  }, []);

  const refreshUsb = useCallback(async () => {
    try {
      const [status, ifaces] = await Promise.all([
        invoke<UsbStatus>("get_usb_status"),
        invoke<NetworkInterfaceInfo[]>("get_network_info"),
      ]);
      setUsbStatus(status);
      setInterfaces(ifaces);
    } catch {}
  }, []);

  const connectAndroidUsb = useCallback(async () => {
    setUsbBusy(true);
    setUsbMessage("");
    try {
      const msg = await invoke<string>("connect_android_usb");
      setUsbMessage(msg);
    } catch (err) {
      setUsbMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setUsbBusy(false);
    }
  }, []);

  const installAdbTool = useCallback(async () => {
    setUsbBusy(true);
    setUsbMessage("Downloading Android Platform-Tools...");
    try {
      const msg = await invoke<string>("install_adb_tool");
      setUsbMessage(msg);
      await refreshUsb();
    } catch (err) {
      setUsbMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setUsbBusy(false);
    }
  }, [refreshUsb]);

  useEffect(() => {
    refreshUsb();
  }, [refreshUsb]);

  return {
    config,
    updateField,
    setUiPreset,
    appInfo,
    interfaces,
    selectedIp,
    setSelectedIp,
    connectUrl,
    qrDataUrl,
    telemetry,
    audioLevel,
    audioOutputs,
    canvasRef,
    videoRef,
    audioRef,
    showQrModal,
    setShowQrModal,
    showPresetModal,
    setShowPresetModal,
    toggleTestSignal,
    registerVcam,
    fixFirewall,
    usbStatus,
    usbBusy,
    usbMessage,
    refreshUsb,
    connectAndroidUsb,
    installAdbTool,
  };
}
