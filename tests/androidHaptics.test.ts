import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({
  pulse: vi.fn(async (_options: { intensities: number[]; gapMs: number }) => {}),
  prepare: vi.fn(async () => {}),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "android", isNativePlatform: () => true },
  registerPlugin: () => ({ pulse: native.pulse, prepare: native.prepare }),
}));
vi.mock("@capacitor/haptics", () => ({
  Haptics: { impact: vi.fn() },
  ImpactStyle: { Light: "LIGHT", Medium: "MEDIUM", Heavy: "HEAVY" },
}));

describe("Android count vibration", () => {
  let webVibrate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules();
    native.pulse.mockClear();
    native.pulse.mockResolvedValue(undefined);
    webVibrate = vi.fn();
    vi.stubGlobal("navigator", { vibrate: webVibrate });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends the whole pulse to the phone at the chosen strength, in one call", async () => {
    const { countHaptic } = await import("@/lib/haptics");
    countHaptic({ enableHaptics: true }, 1, 0, 33);
    countHaptic({ enableHaptics: true, hapticStrength: "strong" }, 33, 32, 33);
    expect(native.pulse.mock.calls.map(([options]) => options)).toEqual([
      { intensities: [0.45], gapMs: 100 },
      { intensities: [1, 1, 1], gapMs: 100 },
    ]);
    expect(webVibrate).not.toHaveBeenCalled();
  });

  it("sends nothing when vibration is off", async () => {
    const { countHaptic } = await import("@/lib/haptics");
    countHaptic({ enableHaptics: false }, 1, 0, 33);
    countHaptic({ enableHaptics: true, hapticStrength: "off" }, 1, 0, 33);
    expect(native.pulse).not.toHaveBeenCalled();
  });

  it("falls back to the Vibration API on an app build without the plugin", async () => {
    native.pulse.mockRejectedValue(new Error("not implemented"));
    const { countHaptic } = await import("@/lib/haptics");
    countHaptic({ enableHaptics: true, hapticStrength: "medium" }, 1, 0, 33);
    await vi.waitFor(() => expect(webVibrate).toHaveBeenCalledTimes(1));
    countHaptic({ enableHaptics: true, hapticStrength: "medium" }, 2, 1, 33);
    expect(webVibrate).toHaveBeenCalledTimes(2);
    expect(native.pulse).toHaveBeenCalledTimes(1);
  });
});
