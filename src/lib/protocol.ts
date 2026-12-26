import type { AerocamConfig } from "../types";

export const FRAME_HEADER_BYTES = 16;

export function buildConnectUrl(ip: string, port: number, token: string): string {
  const base = `https://${ip}:${port}`;
  return token ? `${base}/#token=${encodeURIComponent(token)}` : base;
}

export function buildDisplayConnectUrl(ip: string, port: number): string {
  return `https://${ip}:${port}`;
}

export function normalizeQualityChange<K extends keyof AerocamConfig>(
  current: AerocamConfig,
  key: K,
  value: AerocamConfig[K]
): AerocamConfig {
  const next: AerocamConfig = { ...current, [key]: value };
  if (key === "resolution" && value === "4k" && next.fps === 60) {
    next.fps = 30;
  } else if (key === "fps" && value === 60 && next.resolution === "4k") {
    next.fps = 30;
  }
  return next;
}

export function encodeFramePacket(
  width: number,
  height: number,
  fps: number,
  rgba: Uint8ClampedArray,
  existing?: Uint8Array<ArrayBuffer> | null
): Uint8Array<ArrayBuffer> {
  const needed = FRAME_HEADER_BYTES + rgba.length;
  const pkt =
    existing && existing.length === needed
      ? existing
      : new Uint8Array(new ArrayBuffer(needed));
  const dv = new DataView(pkt.buffer, pkt.byteOffset, pkt.byteLength);
  dv.setUint32(0, width, true);
  dv.setUint32(4, height, true);
  dv.setUint32(8, fps, true);
  dv.setUint32(12, 0, true);
  pkt.set(rgba, FRAME_HEADER_BYTES);
  return pkt;
}
