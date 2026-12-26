import { describe, expect, it } from "vitest";
import type { AerocamConfig } from "../types";
import {
  buildConnectUrl,
  buildDisplayConnectUrl,
  encodeFramePacket,
  FRAME_HEADER_BYTES,
  normalizeQualityChange,
} from "./protocol";

const baseConfig: AerocamConfig = {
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
  zoom: 1,
  color_preset: "natural",
  guides: false,
  always_on_top: false,
  aspect_mode: "cover",
};

describe("protocol helpers", () => {
  it("builds pairing URL with fragment #token= instead of query string", () => {
    const url = buildConnectUrl("192.168.1.10", 8443, "abc123");
    expect(url).toBe("https://192.168.1.10:8443/#token=abc123");
    expect(url).not.toContain("?token=");
    expect(buildConnectUrl("172.20.10.2", 8443, "")).toBe("https://172.20.10.2:8443");
    expect(buildDisplayConnectUrl("192.168.1.10", 8443)).toBe("https://192.168.1.10:8443");
  });

  it("caps 4K frame rate to 30 fps", () => {
    const to4k = normalizeQualityChange(baseConfig, "resolution", "4k");
    expect(to4k.resolution).toBe("4k");
    expect(to4k.fps).toBe(30);

    const try60 = normalizeQualityChange(to4k, "fps", 60);
    expect(try60.fps).toBe(30);
  });

  it("encodes binary frame packet header and reuses buffer", () => {
    const rgba = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255]);
    const pkt1 = encodeFramePacket(2, 1, 30, rgba);
    expect(pkt1.byteLength).toBe(FRAME_HEADER_BYTES + rgba.length);
    const dv = new DataView(pkt1.buffer);
    expect(dv.getUint32(0, true)).toBe(2);
    expect(dv.getUint32(4, true)).toBe(1);
    expect(dv.getUint32(8, true)).toBe(30);
    expect(pkt1[FRAME_HEADER_BYTES]).toBe(10);

    const pkt2 = encodeFramePacket(2, 1, 24, rgba, pkt1);
    expect(pkt2).toBe(pkt1);
    expect(new DataView(pkt2.buffer).getUint32(8, true)).toBe(24);
  });
});
