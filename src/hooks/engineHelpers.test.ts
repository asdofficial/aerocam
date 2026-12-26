import { describe, expect, it } from "vitest";
import type { AerocamConfig } from "../types";
import { computeCanvasFilter } from "./useAerocamEngine";
import { getShortVersion } from "./useUpdater";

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

describe("engine & updater pure helpers", () => {
  it("computes distinct canvas filters for all 4 color presets", () => {
    const natural = computeCanvasFilter(baseConfig);
    const vivid = computeCanvasFilter({ ...baseConfig, color_preset: "vivid" });
    const studio = computeCanvasFilter({ ...baseConfig, color_preset: "studio" });
    const mono = computeCanvasFilter({ ...baseConfig, color_preset: "mono" });

    expect(natural).toBe("brightness(100%) contrast(100%) saturate(100%)");
    expect(vivid).toBe("brightness(100%) contrast(106%) saturate(135%)");
    expect(studio).toBe("brightness(105%) contrast(112%) saturate(92%)");
    expect(mono).toBe("brightness(100%) contrast(100%) saturate(0%)");
  });

  it("extracts short semver without stale 1.0.5 fallback", () => {
    expect(getShortVersion("v1.1.0")).toBe("1.1.0");
    expect(getShortVersion("1.1.0 | ASD")).toBe("1.1.0");
    expect(getShortVersion("")).toBe("0.0.0");
    expect(getShortVersion("")).not.toBe("1.0.5");
  });
});
