import fs from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => fs.readFileSync(path, "utf8");
const javaStrings = (source: string, name: string) =>
  [...(new RegExp(`${name}\\s*=\\s*\\{([^}]*)\\}`).exec(source)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const javaInts = (source: string, name: string) =>
  (new RegExp(`${name}\\s*=\\s*\\{([^}]*)\\}`).exec(source)?.[1] ?? "").split(",").map((v) => Number(v.trim()));

describe("Athar on Wear OS", () => {
  const watch = read("android/wear/src/main/java/com/athar/adhkar/wear/TasbeehActivity.java");
  const widget = read("android/app/src/main/java/com/athar/adhkar/NoorTasbeehWidgetProvider.java");

  it("counts the same phrases to the same targets as the phone's tasbeeh widget", () => {
    expect(javaStrings(watch, "PHRASES")).toEqual(javaStrings(widget, "DHIKR_AR"));
    expect(javaInts(watch, "TARGETS")).toEqual(javaInts(widget, "DHIKR_TARGET"));
  });

  it("talks to the phone app over the Wearable Data Layer", () => {
    const wearBuild = read("android/wear/build.gradle");
    expect(wearBuild).toContain('applicationId "com.athar.adhkar"');
    expect(read("android/app/build.gradle")).toContain('applicationId "com.athar.adhkar"');
    expect(watch).toContain('"/athar/prayer"');
    expect(watch).toContain('"/athar/tasbeeh"');
    const sync = read("android/app/src/main/java/com/athar/adhkar/WearSync.java");
    expect(sync).toContain('"/athar/prayer"');
    expect(sync).toContain('"/athar/tasbeeh"');
    expect(read("android/app/src/main/java/com/athar/adhkar/WearTasbeehService.java")).toContain("NoorTasbeehWidgetProvider.bumpDailyTotal(this, phrase, day)");
    expect(read("android/app/src/main/AndroidManifest.xml")).toMatch(/WearTasbeehService[\s\S]*?MESSAGE_RECEIVED[\s\S]*?pathPrefix="\/athar\/tasbeeh"/);
  });

  it("is a standalone watch app, built in CI with the phone app", () => {
    const manifest = read("android/wear/src/main/AndroidManifest.xml");
    expect(manifest).toContain('android:name="android.hardware.type.watch"');
    expect(manifest).toContain('android:name="com.google.android.wearable.standalone"');
    expect(read("android/settings.gradle")).toContain("include ':wear'");
    expect(read(".github/workflows/android-validate.yml")).toContain(":wear:assembleDebug :wear:lintDebug");
  });

  it("shows the next prayer as a tile and on the watch face, kept fresh from the phone", () => {
    const manifest = read("android/wear/src/main/AndroidManifest.xml");
    expect(manifest).toMatch(/PrayerTileService[\s\S]*?BIND_TILE_PROVIDER/);
    expect(manifest).toMatch(/PrayerComplicationService[\s\S]*?SHORT_TEXT,LONG_TEXT[\s\S]*?UPDATE_PERIOD_SECONDS/);
    expect(manifest).toMatch(/PhoneDataService[\s\S]*?DATA_CHANGED[\s\S]*?pathPrefix="\/athar\/prayer"/);
    const store = read("android/wear/src/main/java/com/athar/adhkar/wear/PrayerStore.java");
    expect(store).toContain("TileService.getUpdater(context).requestUpdate(PrayerTileService.class)");
    expect(store).toContain("requestUpdateAll()");
  });

  it("opens on the prayer screen, like the Apple Watch app: next prayer, countdown, today's times, then the tasbeeh", () => {
    const manifest = read("android/wear/src/main/AndroidManifest.xml");
    expect(manifest).toMatch(/\.PrayerActivity"[\s\S]*?android\.intent\.category\.LAUNCHER/);
    expect(manifest).not.toMatch(/\.TasbeehActivity"[^>]*>\s*<intent-filter>/);
    const screen = read("android/wear/src/main/java/com/athar/adhkar/wear/PrayerActivity.java");
    expect(screen).toContain("NextPrayer.millisUntil(slots, now)");
    expect(screen).toContain("new Intent(this, TasbeehActivity.class)");
    // Round faces: the content stays inside the largest square that fits.
    expect(screen).toContain("isScreenRound()");
    // The crown or bezel scrolls it.
    expect(screen).toContain("scroll.requestFocus()");
    expect(read("android/wear/src/main/res/values-ar/strings.xml")).toContain("افتح «أثر» على الهاتف");
    // The tile and the watch-face complication open it.
    expect(read("android/wear/src/main/java/com/athar/adhkar/wear/PrayerTileService.java")).toContain("PrayerActivity.class.getName()");
    expect(read("android/wear/src/main/java/com/athar/adhkar/wear/PrayerComplicationService.java")).toContain(".setTapAction(open(context))");
  });

  it("is published with the phone app: same version, same key, the watch's own Play track", () => {
    const wearBuild = read("android/wear/build.gradle");
    expect(wearBuild).toContain("versionCode 900000 + phoneCode");
    expect(wearBuild).toContain("signingConfig signingConfigs.atharRelease");
    const upload = read("tools/scripts/play-upload.mjs");
    expect(upload).toContain("const WEAR_VERSION_OFFSET = 900000;");
    const release = read(".github/workflows/android-release.yml");
    expect(release).toContain(":app:bundleRelease :wear:bundleRelease");
    expect(release).toContain('internal) wear_track="wear:internal" ;;');
    // A missing watch track is listed and, where Play allows, made through the API.
    expect(upload).toContain('JSON.stringify({ track: made, type: "CLOSED_TESTING", formFactor: "WEAR" })');
    // It never holds up the phone's release.
    expect(release).toMatch(/Upload the watch app to Google Play[\s\S]*?continue-on-error: true/);
  });

  it("has its Play screenshots taken on a Wear OS emulator: square, no transparency, the app only", () => {
    const shots = read("tools/scripts/wear-screenshots.sh");
    expect(shots).toContain("android-wear");
    expect(shots).toContain("-pix_fmt rgb24");
    const workflow = read(".github/workflows/wear-screenshots.yml");
    expect(workflow).toContain("node tools/scripts/play-upload.mjs --images wearScreenshots wear-screenshots");
    for (const uses of workflow.match(/uses: \S+/g) ?? []) expect(uses).toMatch(/@[0-9a-f]{40}$/);
  });

  it("draws the «أفق» night sky behind both screens, only while they are in front", () => {
    const sky = read("android/wear/src/main/java/com/athar/adhkar/wear/StarsView.java");
    expect(sky).toContain("private static final long FRAME_MS = 33;");
    // With the phone's animations off, the stars stay still.
    expect(sky).toContain("Settings.Global.ANIMATOR_DURATION_SCALE");
    for (const screen of ["PrayerActivity", "TasbeehActivity"]) {
      const code = read(`android/wear/src/main/java/com/athar/adhkar/wear/${screen}.java`);
      expect(code, screen).toContain("stars = new StarsView(this);");
      expect(code, screen).toContain("stars.start();");
      expect(code, screen).toContain("stars.stop();");
    }
    // A GIF of the sky with the screenshots, never sent to Play (only .png are).
    expect(read("tools/scripts/wear-screenshots.sh")).toContain('-loop 0 "$OUT/sky.gif"');
  });
});
