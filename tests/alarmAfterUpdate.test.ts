import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("the Adhan alarm comes back after anything that can clear it", () => {
  it("re-arms after a reboot, a clock or time-zone change, and an app update", () => {
    const manifest = readFileSync("android/app/src/main/AndroidManifest.xml", "utf8");
    const receiver = manifest.slice(manifest.indexOf('android:name=".AdhanAlarmReceiver"'), manifest.indexOf('android:name=".AdhanAlarmService"'));
    for (const action of ["BOOT_COMPLETED", "TIME_SET", "TIMEZONE_CHANGED", "MY_PACKAGE_REPLACED"]) {
      expect(receiver, action).toContain(`android.intent.action.${action}`);
    }
    const java = readFileSync("android/app/src/main/java/com/athar/adhkar/AdhanAlarmReceiver.java", "utf8");
    // Every event other than the ring itself re-arms the alarm, the prayer silence and the week's alerts.
    expect(java).toMatch(/AdhanAlarm\.sync\(context\);/);
    expect(java).toMatch(/PrayerSilence\.sync\(context\);/);
    expect(java).toMatch(/PrayerTopUp\.runSoon\(context\);/);
  });
});
