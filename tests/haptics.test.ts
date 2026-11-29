/**
 * Vibration in Athar: only a count of a dhikr or a tasbeeh vibrates, soft by
 * default, at the strength chosen in Settings, and never with the phone on silent.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_HAPTIC_STRENGTH, countStrength, intensitiesFor, pulseFor, webPatternFor } from "@/lib/haptics";

const read = (path: string) => readFileSync(path, "utf8");
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe("what a count feels like", () => {
  it("is one tap per count, two at each 33 and 100, three when the target is reached", () => {
    expect(pulseFor(1, 0, 33)).toBe("tap");
    expect(pulseFor(33, 32, 100)).toBe("round");
    expect(pulseFor(100, 99, 1000)).toBe("round");
    expect(pulseFor(33, 32, 33)).toBe("done");
    expect(pulseFor(3, 2, 3)).toBe("done");
    // Counting freely: no target.
    expect(pulseFor(66, 65, null)).toBe("round");
    expect(pulseFor(7, 6, null)).toBe("tap");
  });

  it("is nothing when the count did not go up (a finished dhikr tapped again, or a step back)", () => {
    expect(pulseFor(33, 33, 33)).toBeNull();
    expect(pulseFor(4, 5, 10)).toBeNull();
  });

  it("counts a jump to the target (swiping a dhikr complete) as reaching it", () => {
    expect(pulseFor(10, 2, 10)).toBe("done");
  });
});

describe("strength", () => {
  it("is soft unless the user chose otherwise", () => {
    expect(DEFAULT_HAPTIC_STRENGTH).toBe("light");
    expect(countStrength({ enableHaptics: true })).toBe("light");
    expect(countStrength({ enableHaptics: false, hapticStrength: "strong" })).toBeNull();
    expect(countStrength({ enableHaptics: true, hapticStrength: "off" })).toBeNull();
  });

  it("makes each level clearly stronger than the one before", () => {
    const [light, medium, strong] = (["light", "medium", "strong"] as const).map((s) => intensitiesFor("tap", s)[0]!);
    expect(light).toBeLessThan(medium);
    expect(medium).toBeLessThan(strong);
    expect(strong).toBe(1);
    expect(medium - light).toBeGreaterThanOrEqual(0.2);
  });

  it("keeps the pulse's rhythm for the browser, longer as the strength goes up", () => {
    expect(webPatternFor("tap", "light")).toHaveLength(1);
    expect(webPatternFor("round", "light")).toEqual([expect.any(Number), 100, expect.any(Number)]);
    expect(webPatternFor("done", "medium")).toHaveLength(5);
    expect(webPatternFor("tap", "strong")[0]).toBeGreaterThan(webPatternFor("tap", "light")[0]!);
  });
});

describe("only counting vibrates", () => {
  const files = sourceFiles("src");

  it("has no other way to vibrate than the count's vibration", () => {
    for (const file of files) {
      if (file.endsWith(join("lib", "haptics.ts"))) continue;
      const text = read(file);
      expect(text, file).not.toMatch(/navigator\.vibrate|@capacitor\/haptics|\bvibrate\(/);
    }
  });

  it("is used by the counters alone", () => {
    const users = files
      .filter((file) => /\bcountHaptic\(|\bplayPulse\(/.test(read(file)) && !file.endsWith(join("lib", "haptics.ts")))
      .map((file) => file.replace(/\\/g, "/"))
      .sort();
    expect(users).toEqual([
      "src/components/dhikr/DhikrCard.tsx",
      "src/components/layout/QuickTasbeehFab.tsx",
      "src/components/settings/groups/TasbeehGroup.tsx",
      "src/components/ufuq/UfuqHome.tsx",
      "src/pages/Home.tsx",
      "src/pages/HomeNew.tsx",
      "src/pages/Ruqyah.tsx",
      "src/pages/Sebha.tsx",
    ]);
  });

  it("no longer vibrates on a tab change, in menus, on favourites or when the Qibla lines up", () => {
    for (const file of [
      "src/components/layout/FloatingNav.tsx",
      "src/components/ufuq/UfuqShell.tsx",
      "src/components/layout/AppShell.tsx",
      "src/components/layout/DesignSwitch.tsx",
      "src/components/settings/DesignPicker.tsx",
      "src/pages/Qibla.tsx",
      "src/pages/Duas.tsx",
      "src/pages/AsmaAlHusna.tsx",
      "src/pages/Wird.tsx",
      "src/pages/Qadaa.tsx",
      "src/pages/Muhasaba.tsx",
      "src/pages/Shorts.tsx",
      "src/pages/PrayerGuide.tsx",
      "src/pages/WuduGuide.tsx",
      "src/components/leaderboard/SharedKhatmaCard.tsx",
    ]) {
      expect(read(file), file).not.toContain("@/lib/haptics");
    }
  });
});

describe("silent mode and strength on the phones", () => {
  it("Android: stays still on silent, and plays the strength as the motor allows", () => {
    const plugin = read("android/app/src/main/java/com/athar/adhkar/NativeHapticsPlugin.java");
    expect(plugin).toContain("getRingerMode() == AudioManager.RINGER_MODE_SILENT");
    expect(plugin).toContain("PRIMITIVE_CLICK, taps[i]");
    expect(plugin).toContain("hasAmplitudeControl()");
    expect(plugin).toContain("USAGE_MEDIA");
  });

  it("iPhone: reads the silent switch and plays the strength as the Taptic Engine's intensity", () => {
    const plugin = read("ios/App/App/AtharHapticsPlugin.swift");
    const bridge = read("ios/App/App/AtharBridgeViewController.swift");
    const project = read("ios/App/App.xcodeproj/project.pbxproj");
    expect(plugin).toContain("AudioServicesPlaySystemSoundWithCompletion");
    expect(plugin).toContain("impactOccurred(intensity:");
    expect(plugin).toContain('jsName = "AtharHaptics"');
    expect(bridge).toContain("registerPluginInstance(AtharHapticsPlugin())");
    expect(project).toContain("AtharHapticsPlugin.swift in Sources");
  });

  it("iPhone: counting by voice still vibrates while the microphone records", () => {
    expect(read("ios/App/App/VoiceTasbeehPlugin.swift")).toContain("setAllowHapticsAndSystemSoundsDuringRecording(true)");
  });

  it("watch: the tasbeeh stays still while the watch is on silent", () => {
    expect(read("android/wear/src/main/java/com/athar/adhkar/wear/TasbeehActivity.java")).toContain("RINGER_MODE_SILENT");
  });
});
