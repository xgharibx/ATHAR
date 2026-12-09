import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const RES = "android/app/src/main/res";
const SIZES: Record<string, number> = { mdpi: 24, hdpi: 36, xhdpi: 48, xxhdpi: 72, xxxhdpi: 96 };

/** Width and height from a PNG's header. */
function pngSize(path: string): [number, number] {
  const b = readFileSync(path);
  expect(b.subarray(1, 4).toString()).toBe("PNG");
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

describe("the notification icon is Athar's real fingerprint", () => {
  it("ships as a picture of the print at every density, not the old drawn arcs", () => {
    expect(existsSync(`${RES}/drawable/ic_stat_athar_notification.xml`)).toBe(false);
    for (const [density, size] of Object.entries(SIZES)) {
      const path = `${RES}/drawable-${density}/ic_stat_athar_notification.png`;
      expect(existsSync(path), path).toBe(true);
      expect(pngSize(path)).toEqual([size, size]);
    }
    const script = readFileSync("tools/scripts/generate_notification_icon.py", "utf8");
    expect(script).toMatch(/public\/brand\/athar-print\.png/);
  });

  it("is the small icon of every notification the app posts", () => {
    const java = "android/app/src/main/java/com/athar/adhkar";
    for (const file of readdirSync(java).filter((f) => f.endsWith(".java"))) {
      const src = readFileSync(join(java, file), "utf8");
      for (const m of src.matchAll(/setSmallIcon\(([^)]*)\)/g)) {
        expect(m[1], `${file}: ${m[0]}`).toBe("R.drawable.ic_stat_athar_notification");
      }
    }
    expect(readFileSync("capacitor.config.ts", "utf8")).toMatch(/smallIcon: "ic_stat_athar_notification"/);
  });
});
