// @vitest-environment jsdom
import { readFileSync } from "node:fs";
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
    ["AppTheme.NoActionBarLaunch", "android:background"],
  ])("keeps %s %s continuous with the intro", (theme, attribute) => {
    expect(themeColor(theme, attribute)).toBe("#2f4f37");
  });

  it("paints only the window green, not every view and dialog (the time picker and the copy/paste bar came out green)", () => {
    expect(themeColor("AppTheme.NoActionBar", "android:background")).toBeUndefined();
  });

  it("draws what the system puts over the page in the app's ink and gold, never green", () => {
    // Handles, cursor, switches: gold.
    expect(themeColor("AppTheme.NoActionBar", "colorAccent")).toBe("#d9b568");
    expect(themeColor("AppTheme.NoActionBar", "colorControlActivated")).toBe("#d9b568");
    // Some phones paint the whole text selection menu in colorPrimary: the app's ink.
    expect(themeColor("AppTheme.NoActionBar", "colorPrimary")).toBe("#15161c");
    expect(themeColor("AppTheme.NoActionBar", "android:colorBackgroundFloating")).toBe("#1c1d24");
    expect(themeColor("AppTheme.NoActionBar", "android:textColorHighlight")).toBe("#59d9b568");
    for (const attribute of ["colorPrimary", "colorPrimaryDark", "colorAccent", "colorControlActivated"]) {
      expect(["#2f4f37", "#1a2e1e", "#7ec8a4"]).not.toContain(themeColor("AppTheme.NoActionBar", attribute));
    }
  });

  it("opens the time and date pickers in ink and gold, not green", () => {
    const pickers = readFileSync("android/app/src/main/res/values/pickers.xml", "utf8");
    for (const green of ["#2E6B4E", "#98D5B3", "#B4F1CE", "#145138"]) expect(pickers).not.toContain(green);
    expect(pickers).toContain('<item name="colorPrimary">#F2BF48</item>');
    expect(pickers).toContain('<item name="colorPrimary">#7A5900</item>');
  });
});
