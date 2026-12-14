// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import config from "../capacitor.config";

const resources = new DOMParser().parseFromString(
  readFileSync("android/app/src/main/res/values/colors.xml", "utf8"),
  "application/xml",
);
const themes = new DOMParser().parseFromString(
  readFileSync("android/app/src/main/res/values/styles.xml", "utf8"),
  "application/xml",
);

function themeColor(theme: string, attribute: string): string | undefined {
  const resource = themes.querySelector(
    `style[name="${theme}"] > item[name="${attribute}"]`,
  )?.textContent?.trim();
  if (!resource?.startsWith("@color/")) return resource;
  return resources.querySelector(`color[name="${resource.slice(7)}"]`)
    ?.textContent?.trim().toLowerCase();
}

describe("Android startup background continuity", () => {
  it("uses the original brand intro background before the WebView paints", () => {
    expect(config.android?.backgroundColor?.toLowerCase()).toBe("#2f4f37");
  });

  it.each([
    ["AppTheme.NoActionBar", "android:windowBackground"],
    ["AppTheme.NoActionBarLaunch", "windowSplashScreenBackground"],
  ])("keeps %s %s continuous with the intro", (theme, attribute) => {
    expect(themeColor(theme, attribute)).toBe("#2f4f37");
  });

  it("paints only the window green, not every view and dialog (the time picker and the copy/paste bar came out green)", () => {
    // Not in the splash theme either: Android keeps the splash theme's attributes
    // under the app's theme after start-up, so a background there still painted
    // the selection menu and its handles green. The app's theme clears it.
    expect(themeColor("AppTheme.NoActionBarLaunch", "android:background")).toBeUndefined();
    const styles = readFileSync("android/app/src/main/res/values/styles.xml", "utf8");
    const app = /<style name="AppTheme\.NoActionBar"[\s\S]*?<\/style>/.exec(styles)?.[0] ?? "";
    expect(app).toContain('<item name="android:background">@null</item>');
    // The emulator check photographs the selection menu, so it is seen on a real Android.
    expect(readFileSync("tools/scripts/big-text-check/check.mjs", "utf8")).toContain("selection.png");
  });

  it("leaves what the system draws over the page to the phone: Material 3, its colours, light or dark as it is set", () => {
    const styles = readFileSync("android/app/src/main/res/values/styles.xml", "utf8");
    expect(styles).toContain('<style name="AppTheme.NoActionBar" parent="Theme.Material3.DayNight.NoActionBar">');
    // No app colour for the selection menu, its handles and highlight, the cursor or popups.
    for (const attribute of ["colorPrimary", "colorPrimaryDark", "colorAccent", "colorControlActivated", "android:textColorHighlight", "android:colorBackgroundFloating"]) {
      expect(themeColor("AppTheme.NoActionBar", attribute), attribute).toBeUndefined();
    }
    // The status bar keeps its dark ink on Android 14 and older (not Material 3's primary).
    expect(themeColor("AppTheme.NoActionBar", "android:statusBarColor")).toBe("#0d0e13");
    // The wallpaper's colours on Android 12 and later.
    expect(readFileSync("android/app/src/main/java/com/athar/adhkar/AtharActivity.java", "utf8")).toContain("DynamicColors.applyToActivityIfAvailable(this);");
  });

  it("opens the time and date pickers in the phone's own colours (no app picker theme)", () => {
    expect(existsSync("android/app/src/main/res/values/pickers.xml")).toBe(false);
    expect(readFileSync("android/app/src/main/java/com/athar/adhkar/NativeUIPlugin.java", "utf8")).not.toMatch(/\.setTheme\(/);
  });
});
