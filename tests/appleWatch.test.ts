import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The Apple Watch app (ios/App/AtharWatch + AtharWatchWidgets) can only be
// compiled on macOS, so CI's iOS job builds it; these checks keep the wiring
// that a compile would not catch.
const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");
const project = read("ios/App/App.xcodeproj/project.pbxproj");
const watchApp = read("ios/App/AtharWatch/AtharWatchApp.swift");
const phoneLink = read("ios/App/AtharWatch/PhoneLink.swift");
const watchPrayer = read("ios/App/AtharWatch/WatchPrayer.swift");
const watchTasbeeh = read("ios/App/AtharWatch/WatchTasbeeh.swift");
const complications = read("ios/App/AtharWatchWidgets/AtharWatchWidgets.swift");
const bridge = read("ios/App/App/WatchBridge.swift");
const appDelegate = read("ios/App/App/AppDelegate.swift");
const widgetTasbeeh = read("ios/App/AtharWidgets/AtharTasbeehWidget.swift");

function section(name: string): string {
  return project.match(new RegExp(`/\\* Begin ${name} section \\*/(.*?)/\\* End ${name} section \\*/`, "s"))?.[1] ?? "";
}

describe("Apple Watch app", () => {
  it("is a watchOS app embedded in the iPhone app, with its complications embedded in it", () => {
    expect(project).toContain("PRODUCT_BUNDLE_IDENTIFIER = com.athar.adhkar.watchkitapp;");
    expect(project).toContain("PRODUCT_BUNDLE_IDENTIFIER = com.athar.adhkar.watchkitapp.widgets;");
    expect(project).toContain("INFOPLIST_KEY_WKCompanionAppBundleIdentifier = com.athar.adhkar;");
    expect(project.match(/SDKROOT = watchos;/g)?.length).toBe(4);
    expect(project).toContain('dstPath = "$(CONTENTS_FOLDER_PATH)/Watch";');
    expect(project).toContain("AtharWatch.app in Embed Watch Content");
    expect(project).toContain("AtharWatchWidgets.appex in Embed Foundation Extensions");
    const deps = section("PBXTargetDependency");
    expect(deps).toContain("name = AtharWatch;");
    expect(deps).toContain("name = AtharWatchWidgets;");
  });

  it("compiles each Swift file into the right target", () => {
    const sources = section("PBXSourcesBuildPhase");
    for (const file of ["AtharWatchApp.swift", "PhoneLink.swift", "WatchTasbeeh.swift", "AtharWatchWidgets.swift", "WatchBridge.swift"]) {
      expect(sources.match(new RegExp(`${file.replace(".", "\\.")} in Sources`, "g"))?.length, file).toBe(1);
    }
    // The prayer model is shared by the watch app and its complications.
    expect(sources.match(/WatchPrayer\.swift in Sources/g)?.length).toBe(2);
  });

  it("carries the iPhone app's version, so App Store Connect accepts the pair", () => {
    expect(new Set(project.match(/MARKETING_VERSION = [^;]+;/g)).size).toBe(1);
    expect(new Set(project.match(/CURRENT_PROJECT_VERSION = [^;]+;/g)).size).toBe(1);
  });

  it("shares the App Group with the complications", () => {
    for (const file of ["ios/App/AtharWatch/AtharWatch.entitlements", "ios/App/AtharWatchWidgets/AtharWatchWidgets.entitlements"]) {
      expect(read(file)).toContain("<string>group.com.athar.adhkar</string>");
    }
    expect(watchPrayer).toContain('static let group = "group.com.athar.adhkar"');
    expect(read("ios/App/AtharWatchWidgets/Info.plist")).toContain("<string>com.apple.widgetkit-extension</string>");
  });

  it("gets the same prayer payload the iPhone widgets read", () => {
    expect(watchPrayer).toContain('static let key = "noor_widget_prayer_v2"');
    expect(bridge).toContain('"noor_widget_prayer_v2"');
    expect(bridge).toContain("updateApplicationContext");
    expect(bridge).toContain("transferCurrentComplicationUserInfo");
    expect(phoneLink).toContain("didReceiveApplicationContext");
    expect(phoneLink).toContain("WidgetCenter.shared.reloadAllTimelines()");
    // The iPhone starts the session at launch and sends whenever widget data is saved.
    expect(appDelegate).toContain("WatchBridge.shared.activate()");
    expect(appDelegate).toMatch(/static func mirrorWidgetDataToAppGroup\(\)[\s\S]*?WatchBridge\.shared\.sendPrayers\(\)/);
  });

  it("counts the same phrases as the widgets, and the counts join the app's statistics", () => {
    const phrases = (src: string) => src.match(/static let phrases = \[[^\]]+\]/)?.[0];
    const targets = (src: string) => src.match(/static let targets = \[[^\]]+\]/)?.[0];
    expect(phrases(watchTasbeeh)).toBe(phrases(widgetTasbeeh));
    expect(targets(watchTasbeeh)).toBe(targets(widgetTasbeeh));
    expect(phoneLink).toContain('transferUserInfo(["tasbeeh": counts, "day": day])');
    expect(bridge).toContain('userInfo["tasbeeh"]');
    expect(bridge).toContain('"noor_widget_tasbeeh_totals_v1"');
    expect(bridge).toContain('"noor_widget_tasbeeh_owner_v1"');
    // Counts reach the iPhone when the app leaves the screen.
    expect(watchApp).toMatch(/onChange\(of: scenePhase\)[\s\S]*?flushTasbeeh\(\)/);
  });

  it("offers the next prayer on every watch-face complication shape", () => {
    for (const family of [".accessoryCircular", ".accessoryRectangular", ".accessoryInline", ".accessoryCorner"]) {
      expect(complications).toContain(family);
    }
    expect(complications).toContain("containerBackground");
  });

  it("draws the «أفق» night sky behind both screens, still when the wrist is down or with Reduce Motion", () => {
    expect(watchApp).toContain("struct StarSky: View");
    expect(watchApp).toContain("TimelineView(.animation(minimumInterval: 1.0 / 30.0, paused: still))");
    expect(watchApp).toContain("let still = dimmed || reduceMotion");
    expect(watchApp).toContain("@Environment(\\.isLuminanceReduced) private var dimmed");
    expect(watchApp).toContain(".accessibilityHidden(true)");
    // Behind the prayers and behind the tasbeeh.
    expect(watchApp.match(/\bStarSky\(\)/g)?.length).toBe(2);
  });

  it("has its screens pictured on a watch simulator, with sample times only when asked", () => {
    expect(watchApp).toContain('ProcessInfo.processInfo.arguments.contains("-AtharDemo")');
    const workflow = read(".github/workflows/watch-design.yml");
    expect(workflow).toContain("-target AtharWatch");
    expect(workflow).toContain("bash tools/scripts/watch-screenshots.sh");
    for (const uses of workflow.match(/uses: \S+/g) ?? []) expect(uses).toMatch(/@[0-9a-f]{40}$/);
    const script = read("tools/scripts/watch-screenshots.sh");
    expect(script).toContain('xcrun simctl launch "$UDID" "$BUNDLE" -AtharDemo -AtharTasbeeh');
  });
});
