import { useEffect, useRef, useState, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import QRCode from "qrcode";
import type {
  AerocamConfig,
  AppInfo,
  NetworkInterfaceInfo,
  TelemetryStats,
  UiPreset,
  UsbStatus,
} from "../types";
import {
  buildConnectUrl,
  buildDisplayConnectUrl,
  encodeFramePacket,
  normalizeQualityChange,
} from "../lib/protocol";
import pkg from "../../package.json";

const DEFAULT_CONFIG: AerocamConfig = {
  ui_preset: "full",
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

type SinkCapableAudio = HTMLAudioElement & {
  setSinkId?: (id: string) => Promise<void>;
};

export function computeCanvasFilter(cfg: AerocamConfig): string {
  let bright = 100 + cfg.exposure;
  let cont = 100 + cfg.contrast;
  let sat = 100 + cfg.saturation;

  if (cfg.color_preset === "mono") {
    sat = 0;
  } else if (cfg.color_preset === "vivid") {
    sat += 35;
    cont += 6;
  } else if (cfg.color_preset === "studio") {
    bright += 5;
    cont += 12;
    sat -= 8;
  }

  bright = Math.max(20, bright);
  cont = Math.max(20, cont);
  sat = Math.max(0, sat);
  return `brightness(${bright}%) contrast(${cont}%) saturate(${sat}%)`;
}

export function useAerocamEngine() {
  const [config, setConfig] = useState<AerocamConfig>(DEFAULT_CONFIG);
  const [appInfo, setAppInfo] = useState<AppInfo>({
    version: pkg.version,
    ipc_port: 0,
    https_port: 8443,
    https_ready: true,
    https_error: null,
    pairing_token: "",
    vcam_registered: false,
  });
  const [interfaces, setInterfaces] = useState<NetworkInterfaceInfo[]>([]);
  const [selectedIp, setSelectedIp] = useState<string>("127.0.0.1");
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [showQrModal, setShowQrModal] = useState<boolean>(false);
  const [torchEnabled, setTorchEnabled] = useState<boolean>(false);
  const [blackoutEnabled, setBlackoutEnabled] = useState<boolean>(false);
  const [lastError, setLastError] = useState<string>("");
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
    deviceName: "Belum tersambung",
    width: 1920,
    height: 1080,
    fps: 0,
    latencyMs: null,
    bitrateMbps: null,
    battery: null,
    sourceMode: "none",
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const wsAuthedRef = useRef<boolean>(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioRafRef = useRef<number>(0);
  const sessionIdRef = useRef<string>("");
  const configRef = useRef<AerocamConfig>(DEFAULT_CONFIG);
  const testPatternActiveRef = useRef<boolean>(false);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  const clearError = useCallback(() => setLastError(""), []);

  const cleanupAudioAnalyser = useCallback(() => {
    if (audioRafRef.current) {
      cancelAnimationFrame(audioRafRef.current);
      audioRafRef.current = 0;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch((err) => {
        console.warn("AudioContext close failed:", err);
      });
      audioCtxRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const applyAudioSink = useCallback(async (sinkId: string) => {
    const el = audioRef.current as SinkCapableAudio | null;
    if (!el || typeof el.setSinkId !== "function") return;
    try {
      await el.setSinkId(sinkId || "default");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn("Failed to set audio output sink:", err);
      setLastError(`Gagal mengganti output audio: ${msg}`);
    }
  }, []);

  useEffect(() => {
    void applyAudioSink(config.audio_sink_id);
  }, [config.audio_sink_id, applyAudioSink]);

  useEffect(() => {
    getCurrentWindow()
      .setAlwaysOnTop(config.always_on_top)
      .catch((err) => {
        console.warn("Failed to apply always_on_top:", err);
      });
  }, [config.always_on_top]);

  const saveConfig = useCallback((next: AerocamConfig) => {
    setConfig(next);
    invoke("update_config", { cfg: next }).catch((err) => {
      console.warn("Failed to save config:", err);
    });
  }, []);

  const sendDataChannelCommand = useCallback((payload: Record<string, unknown>) => {
    const dc = dcRef.current;
    if (dc && dc.readyState === "open") {
      try {
        dc.send(JSON.stringify(payload));
        return true;
      } catch (err) {
        console.warn("DataChannel send failed:", err);
      }
    }
    return false;
  }, []);

  const updateField = useCallback(
    <K extends keyof AerocamConfig>(key: K, value: AerocamConfig[K]) => {
      const next = normalizeQualityChange(configRef.current, key, value);
      saveConfig(next);

      if (key === "resolution" || key === "fps") {
        sendDataChannelCommand({ type: "set_quality", res: next.resolution, fps: next.fps });
      } else if (key === "mic_enabled") {
        sendDataChannelCommand({ type: "set_mic", enabled: next.mic_enabled });
      }
    },
    [saveConfig, sendDataChannelCommand]
  );

  const resetOpticalAdjustments = useCallback(() => {
    const next: AerocamConfig = {
      ...configRef.current,
      exposure: 0,
      contrast: 0,
      saturation: 0,
      zoom: 1.0,
      color_preset: "natural",
    };
    saveConfig(next);
  }, [saveConfig]);

  const toggleRemoteTorch = useCallback(() => {
    setTorchEnabled((prev) => {
      const next = !prev;
      const sent = sendDataChannelCommand({ type: "set_torch", enabled: next });
      if (!sent) {
        setLastError("Flash hanya bisa diatur saat kamera HP tersambung.");
        return prev;
      }
      return next;
    });
  }, [sendDataChannelCommand]);

  const toggleRemoteBlackout = useCallback(() => {
    setBlackoutEnabled((prev) => {
      const next = !prev;
      const sent = sendDataChannelCommand({ type: "set_blackout", enabled: next });
      if (!sent) {
        setLastError("Mode redup layar hanya bisa diatur saat kamera HP tersambung.");
        return prev;
      }
      return next;
    });
  }, [sendDataChannelCommand]);

  const setUiPreset = useCallback(
    (preset: UiPreset) => {
      const isCompact = preset === "compact";
      updateField("ui_preset", preset);
      invoke("set_hud_mode", { enabled: isCompact }).catch((err) => {
        console.warn("Failed to set compact mode:", err);
      });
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
      if (!info.https_ready && info.https_error) {
        setLastError(info.https_error);
      } else {
        setLastError("");
      }
      if (cfg.ui_preset === "compact") {
        invoke("set_hud_mode", { enabled: true }).catch((err) => {
          console.warn("Failed to restore compact mode:", err);
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("Failed to refresh system info:", err);
      setLastError(msg);
    }
  }, []);

  useEffect(() => {
    void refreshSystem();
    navigator.mediaDevices
      ?.enumerateDevices()
      .then((devs) => setAudioOutputs(devs.filter((d) => d.kind === "audiooutput")))
      .catch((err) => {
        console.warn("Could not enumerate audio devices:", err);
      });
  }, [refreshSystem]);

  // Generate QR Code with #token= fragment (never expose raw token in display URL)
  const connectUrl = buildConnectUrl(selectedIp, appInfo.https_port, appInfo.pairing_token);
  const displayConnectUrl = buildDisplayConnectUrl(selectedIp, appInfo.https_port);

  useEffect(() => {
    if (!appInfo.https_ready || !appInfo.pairing_token) {
      setQrDataUrl("");
      return;
    }
    QRCode.toDataURL(connectUrl, {
      width: 240,
      margin: 2,
      color: { dark: "#0E1014", light: "#FFFFFF" },
    })
      .then(setQrDataUrl)
      .catch((err) => {
        console.warn("QR generation failed:", err);
      });
  }, [connectUrl, appInfo.https_ready, appInfo.pairing_token]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey) return;
      if (e.key === "1") setUiPreset("full");
      else if (e.key === "2") setUiPreset("compact");
      else if (e.key.toLowerCase() === "m") updateField("mic_enabled", !configRef.current.mic_enabled);
      else if (e.key.toLowerCase() === "f") updateField("mirror", !configRef.current.mirror);
      else if (e.key.toLowerCase() === "g") updateField("guides", !configRef.current.guides);
      else if (e.key.toLowerCase() === "q") setShowQrModal((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setUiPreset, updateField]);

  // WebSocket frame bridge (first-frame auth, no ?token= in URL) + IPC signaling poll
  useEffect(() => {
    if (!appInfo.ipc_port || !appInfo.pairing_token) return;
    const ipcBase = `http://127.0.0.1:${appInfo.ipc_port}`;
    const token = appInfo.pairing_token;
    const ipcHeaders = {
      "Content-Type": "application/json",
      "X-Aerocam-Token": token,
    };

    let disposed = false;
    let wsRetryDelay = 500;
    let wsRetryTimer = 0;

    const openFrameSocket = () => {
      if (disposed) return;
      wsAuthedRef.current = false;
      const ws = new WebSocket(`ws://127.0.0.1:${appInfo.ipc_port}/ipc/frames`);
      ws.binaryType = "arraybuffer";
      wsRef.current = ws;

      ws.onopen = () => {
        wsRetryDelay = 500;
        try {
          ws.send(JSON.stringify({ type: "auth", token }));
        } catch (err) {
          console.warn("WS auth frame send failed:", err);
        }
      };
      ws.onmessage = (ev) => {
        if (typeof ev.data === "string") {
          try {
            const msg = JSON.parse(ev.data);
            if (msg.type === "auth_ok") {
              wsAuthedRef.current = true;
            } else if (msg.type === "auth_err") {
              wsAuthedRef.current = false;
              ws.close();
            }
          } catch {
            // ignore non-JSON control text
          }
        }
      };
      ws.onerror = (ev) => {
        console.warn("Frame WebSocket error:", ev);
      };
      ws.onclose = () => {
        wsAuthedRef.current = false;
        if (disposed) return;
        wsRetryTimer = window.setTimeout(() => {
          wsRetryDelay = Math.min(4000, wsRetryDelay * 2);
          openFrameSocket();
        }, wsRetryDelay);
      };
    };
    openFrameSocket();

    const pendingRemoteIce: RTCIceCandidateInit[] = [];
    let statsTimer = 0;
    let lastBytesReceived: number | null = null;
    let lastStatsTs = 0;

    const waitIceGather = (peer: RTCPeerConnection, timeoutMs = 450) =>
      new Promise<void>((resolve) => {
        if (peer.iceGatheringState === "complete") {
          resolve();
          return;
        }
        const onState = () => {
          if (peer.iceGatheringState === "complete") {
            clearTimeout(timer);
            peer.removeEventListener("icegatheringstatechange", onState);
            resolve();
          }
        };
        const timer = setTimeout(() => {
          peer.removeEventListener("icegatheringstatechange", onState);
          resolve();
        }, timeoutMs);
        peer.addEventListener("icegatheringstatechange", onState);
      });

    const startStatsPolling = (peer: RTCPeerConnection) => {
      if (statsTimer) clearInterval(statsTimer);
      lastBytesReceived = null;
      lastStatsTs = performance.now();
      statsTimer = window.setInterval(async () => {
        if (pcRef.current !== peer) return;
        try {
          const stats = await peer.getStats();
          let rttMs: number | null = null;
          let bytes: number | null = null;
          stats.forEach((report) => {
            if (report.type === "inbound-rtp" && report.kind === "video") {
              if (typeof report.bytesReceived === "number") {
                bytes = (bytes ?? 0) + report.bytesReceived;
              }
            } else if (
              report.type === "candidate-pair" &&
              report.state === "succeeded" &&
              typeof report.currentRoundTripTime === "number"
            ) {
              rttMs = Math.round(report.currentRoundTripTime * 1000);
            }
          });
          const now = performance.now();
          const dtSec = Math.max(0.001, (now - lastStatsTs) / 1000);
          let bitrateMbps: number | null = null;
          if (bytes !== null && lastBytesReceived !== null && bytes >= lastBytesReceived) {
            bitrateMbps = Number((((bytes - lastBytesReceived) * 8) / (dtSec * 1_000_000)).toFixed(1));
          }
          if (bytes !== null) {
            lastBytesReceived = bytes;
          }
          lastStatsTs = now;
          setTelemetry((prev) => ({
            ...prev,
            latencyMs: rttMs,
            bitrateMbps,
          }));
        } catch (err) {
          console.warn("WebRTC stats poll failed:", err);
        }
      }, 1500);
    };

    const handleOffer = async (offer: {
      session_id: string;
      sdp: string;
      device_name?: string;
    }) => {
      sessionIdRef.current = offer.session_id;
      pendingRemoteIce.length = 0;
      cleanupAudioAnalyser();
      if (statsTimer) {
        clearInterval(statsTimer);
        statsTimer = 0;
      }
      if (pcRef.current) {
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.close();
      }

      setLastError("");
      setTelemetry((prev) => ({
        ...prev,
        deviceName: `Menyambung (${offer.device_name || "HP"})...`,
        latencyMs: null,
        bitrateMbps: null,
      }));

      const pc = new RTCPeerConnection({ iceServers: [] });
      pcRef.current = pc;

      const iceTimeout = window.setTimeout(() => {
        if (
          pcRef.current === pc &&
          pc.connectionState !== "connected" &&
          pc.iceConnectionState !== "connected" &&
          pc.iceConnectionState !== "completed"
        ) {
          setLastError(
            "Sinyal HP diterima, tapi video WebRTC gagal tersambung (kemungkinan diblokir Windows Firewall). Klik tombol Firewall lalu coba lagi."
          );
        }
      }, 6500);

      pc.oniceconnectionstatechange = () => {
        if (pcRef.current !== pc) return;
        if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
          clearTimeout(iceTimeout);
          setLastError("");
        } else if (pc.iceConnectionState === "failed") {
          clearTimeout(iceTimeout);
          setLastError(
            "Koneksi video WebRTC gagal (ICE failed). Klik tombol Firewall atau pastikan HP & PC di jaringan yang sama."
          );
        }
      };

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
          } catch (err) {
            console.warn("Invalid DataChannel telemetry message:", err);
          }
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
          videoRef.current.play().catch((err) => {
            console.warn("Video play failed:", err);
          });
          setShowQrModal(false);
          setTelemetry((prev) => ({
            ...prev,
            connected: true,
            deviceName: offer.device_name || "Kamera HP",
            sourceMode: "phone",
            latencyMs: null,
            bitrateMbps: null,
          }));
          invoke("set_vcam_streaming", { active: true }).catch((err) => {
            console.warn("set_vcam_streaming failed:", err);
          });
          startStatsPolling(pc);
        }
        if (ev.track.kind === "audio" && audioRef.current) {
          audioRef.current.srcObject = stream;
          void applyAudioSink(configRef.current.audio_sink_id);
          audioRef.current.play().catch((err) => {
            console.warn("Audio play failed:", err);
          });
          cleanupAudioAnalyser();
          try {
            const ctx = new AudioContext();
            audioCtxRef.current = ctx;
            const src = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 64;
            src.connect(analyser);
            const buf = new Uint8Array(analyser.frequencyBinCount);
            const tick = () => {
              if (disposed || pcRef.current !== pc || audioCtxRef.current !== ctx) return;
              analyser.getByteFrequencyData(buf);
              const avg = buf.reduce((a, b) => a + b, 0) / buf.length;
              setAudioLevel(Math.min(100, Math.round((avg / 128) * 100)));
              audioRafRef.current = requestAnimationFrame(tick);
            };
            tick();
          } catch (err) {
            console.warn("Audio analyser init failed:", err);
          }
        }
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          fetch(`${ipcBase}/ipc/ice`, {
            method: "POST",
            headers: ipcHeaders,
            body: JSON.stringify({ session_id: offer.session_id, candidate: ev.candidate }),
          }).catch((err) => {
            console.warn("Failed to post desktop ICE candidate:", err);
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pcRef.current !== pc) return;
        if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
          if (statsTimer) {
            clearInterval(statsTimer);
            statsTimer = 0;
          }
          setTelemetry((prev) => ({
            ...prev,
            connected: false,
            deviceName: "Belum tersambung",
            fps: 0,
            latencyMs: null,
            bitrateMbps: null,
            battery: null,
            sourceMode: "none",
          }));
          setTorchEnabled(false);
          setBlackoutEnabled(false);
          cleanupAudioAnalyser();
          invoke("set_vcam_streaming", { active: false }).catch((err) => {
            console.warn("set_vcam_streaming(false) failed:", err);
          });
        }
      };

      await pc.setRemoteDescription({ type: "offer", sdp: offer.sdp });
      while (pendingRemoteIce.length > 0) {
        const c = pendingRemoteIce.shift();
        if (c) {
          try {
            await pc.addIceCandidate(c);
          } catch (err) {
            console.warn("Failed to add queued phone ICE candidate:", err);
          }
        }
      }
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitIceGather(pc, 450);

      if (pcRef.current !== pc || !pc.localDescription) return;
      const ansRes = await fetch(`${ipcBase}/ipc/answer`, {
        method: "POST",
        headers: ipcHeaders,
        body: JSON.stringify({ session_id: offer.session_id, sdp: pc.localDescription.sdp }),
      });
      if (!ansRes.ok) {
        setLastError(`Gagal mengirim balasan WebRTC ke server lokal (HTTP ${ansRes.status}).`);
      }
    };

    const pollId = window.setInterval(async () => {
      try {
        const res = await fetch(`${ipcBase}/ipc/poll`, {
          headers: { "X-Aerocam-Token": token },
        });
        if (!res.ok) {
          console.warn("IPC poll rejected:", res.status);
          return;
        }
        const data = await res.json();
        if (data.offer) {
          await handleOffer(data.offer);
        }
        if (Array.isArray(data.ice)) {
          for (const c of data.ice) {
            if (pcRef.current && pcRef.current.remoteDescription) {
              try {
                await pcRef.current.addIceCandidate(c);
              } catch (err) {
                console.warn("Failed to add phone ICE candidate:", err);
              }
            } else {
              pendingRemoteIce.push(c);
            }
          }
        }
      } catch (err) {
        console.warn("IPC poll error:", err);
      }
    }, 300);

    return () => {
      disposed = true;
      clearInterval(pollId);
      if (statsTimer) clearInterval(statsTimer);
      if (wsRetryTimer) clearTimeout(wsRetryTimer);
      cleanupAudioAnalyser();
      wsAuthedRef.current = false;
      wsRef.current?.close();
      wsRef.current = null;
      pcRef.current?.close();
      pcRef.current = null;
    };
  }, [appInfo.ipc_port, appInfo.pairing_token, applyAudioSink, cleanupAudioAnalyser]);

  // P2: Canvas render + Virtual Camera binary frame pump.
  // ONLY runs while actively streaming (phone or test signal) — zero idle 60Hz RAF burn when standby!
  const isStreamingActive = telemetry.sourceMode !== "none";
  useEffect(() => {
    if (!isStreamingActive) return;

    let rafId = 0;
    let vfcId = 0;
    let cancelled = false;
    let lastFrameTime = 0;
    let frameCount = 0;
    let fpsTimer = performance.now();
    let pktBuf: Uint8Array<ArrayBuffer> | null = null;

    const drawAndSend = (now: number) => {
      const cfg = configRef.current;
      const interval = 1000 / cfg.fps;
      if (now - lastFrameTime < interval * 0.85) return;
      lastFrameTime = now;

      const canvas = canvasRef.current;
      const video = videoRef.current;
      if (!canvas) return;

      const hasVideo = Boolean(video && video.readyState >= 2 && video.videoWidth > 0);
      if (!hasVideo && !testPatternActiveRef.current) return;

      const targetW = cfg.resolution === "4k" ? 3840 : cfg.resolution === "720p" ? 1280 : 1920;
      const targetH = cfg.resolution === "4k" ? 2160 : cfg.resolution === "720p" ? 720 : 1080;

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;

      ctx.fillStyle = "#0E1014";
      ctx.fillRect(0, 0, targetW, targetH);

      ctx.save();
      ctx.filter = computeCanvasFilter(cfg);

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
        grad.addColorStop(0, "#171A21");
        grad.addColorStop(1, "#0B0D11");
        ctx.fillStyle = grad;
        ctx.fillRect(-targetW / 2, -targetH / 2, targetW, targetH);
        ctx.fillStyle = "#F59E0B";
        ctx.font = `700 ${Math.round(targetH * 0.045)}px Inter, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("AEROCAM · SINYAL TES", 0, 0);
      }
      ctx.restore();

      // Backpressure check BEFORE expensive getImageData readback
      const ws = wsRef.current;
      if (ws && wsAuthedRef.current && ws.readyState === WebSocket.OPEN && ws.bufferedAmount === 0) {
        const img = ctx.getImageData(0, 0, targetW, targetH);
        pktBuf = encodeFramePacket(targetW, targetH, cfg.fps, img.data, pktBuf);
        ws.send(pktBuf);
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
      const v = videoRef.current as
        | (HTMLVideoElement & {
            requestVideoFrameCallback?: (cb: (now: number) => void) => number;
          })
        | null;
      if (
        !testPatternActiveRef.current &&
        v &&
        v.readyState >= 2 &&
        typeof v.requestVideoFrameCallback === "function"
      ) {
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
      if (rafId) cancelAnimationFrame(rafId);
      const v = videoRef.current as
        | (HTMLVideoElement & {
            cancelVideoFrameCallback?: (id: number) => void;
          })
        | null;
      if (v && vfcId && typeof v.cancelVideoFrameCallback === "function") {
        v.cancelVideoFrameCallback(vfcId);
      }
    };
  }, [isStreamingActive]);

  const toggleTestSignal = useCallback(() => {
    const next = !testPatternActiveRef.current;
    testPatternActiveRef.current = next;
    setTelemetry((prev) => ({
      ...prev,
      connected: next,
      deviceName: next ? "Sinyal Tes" : "Belum tersambung",
      fps: next ? prev.fps : 0,
      latencyMs: null,
      bitrateMbps: null,
      battery: null,
      sourceMode: next ? "test" : "none",
    }));
    invoke("set_vcam_streaming", { active: next }).catch((err) => {
      console.warn("set_vcam_streaming failed:", err);
    });
  }, []);

  const registerVcam = useCallback(async () => {
    try {
      await invoke("register_vcam");
      setTimeout(() => void refreshSystem(), 1200);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("register_vcam failed:", err);
      setLastError(msg);
    }
  }, [refreshSystem]);

  const fixFirewall = useCallback(async () => {
    try {
      await invoke("fix_firewall");
      setLastError("");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("fix_firewall failed:", err);
      setLastError(msg);
    }
  }, []);

  const refreshUsb = useCallback(async () => {
    try {
      const [status, ifaces] = await Promise.all([
        invoke<UsbStatus>("get_usb_status"),
        invoke<NetworkInterfaceInfo[]>("get_network_info"),
      ]);
      setUsbStatus(status);
      setInterfaces(ifaces);
    } catch (err) {
      console.warn("refreshUsb failed:", err);
    }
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
    setUsbMessage("Mengunduh & memverifikasi SHA-256 Android Platform-Tools...");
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
    void refreshUsb();
  }, [refreshUsb]);

  return {
    config,
    updateField,
    resetOpticalAdjustments,
    setUiPreset,
    appInfo,
    interfaces,
    selectedIp,
    setSelectedIp,
    connectUrl,
    displayConnectUrl,
    qrDataUrl,
    telemetry,
    audioLevel,
    audioOutputs,
    canvasRef,
    videoRef,
    audioRef,
    showQrModal,
    setShowQrModal,
    toggleTestSignal,
    registerVcam,
    fixFirewall,
    usbStatus,
    usbBusy,
    usbMessage,
    refreshUsb,
    connectAndroidUsb,
    installAdbTool,
    torchEnabled,
    blackoutEnabled,
    toggleRemoteTorch,
    toggleRemoteBlackout,
    lastError,
    clearError,
  };
}
