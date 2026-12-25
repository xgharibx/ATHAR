/**
 * The iPhone's parts of «اسأل أثر». They can't be compiled on every machine, so
 * what can be checked without a Mac is checked here: the project holds together,
 * and both phones speak the same language as the app.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import xcode from "xcode";

const read = (f: string) => fs.readFileSync(f, "utf8").replaceAll("\r\n", "\n"), made = read("ios/App/App.xcodeproj/project.pbxproj");
type Table = Record<string, Record<string, unknown> | string>;
const objects = (text: string): Record<string, Table> => { const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "athar2-")), "project.pbxproj"); fs.writeFileSync(file, text); return xcode.project(file).parseSync().hash.project.objects; };

describe("the project", () => {
  const all = objects(made), ids = new Set(Object.values(all).flatMap((t) => Object.keys(t).filter((k) => !k.endsWith("_comment"))));
  const target = (name: string) => Object.values(all.PBXNativeTarget!).find((t) => typeof t !== "string" && t.name === name) as { buildPhases: Array<{ value: string; comment: string }>; dependencies: unknown[]; productType: string };
  const files = (name: string, kind: string) => { const phase = target(name).buildPhases.find((b) => b.comment === kind)!; const table = { ...all.PBXSourcesBuildPhase, ...all.PBXCopyFilesBuildPhase, ...all.PBXResourcesBuildPhase } as Table; return (table[phase.value] as { files: Array<{ comment: string }> }).files.map((f) => f.comment.split(" in ")[0]); };
  it("names nothing that is not in it", () => {
    const named = [...made.matchAll(/(?:fileRef|target|targetProxy|productReference|buildConfigurationList|remoteGlobalIDString) = ([0-9A-F]{24})/g), ...made.matchAll(/^\t+([0-9A-F]{24}) \/\* [^*]+ \*\/,$/gm)].map((m) => m[1]!);
    expect(named.length).toBeGreaterThan(200); expect(named.filter((id) => !ids.has(id))).toEqual([]);
    // Every file it names is on the disk.
    for (const f of ["App/AskDoors.swift", "App/AskIntents.swift", "App/AskVoice.swift", "App/PrayerLogStore.swift", "App/WakeAlarmKit.swift", "AtharWatch/WatchPrayerLog.swift", "AtharShare/ShareViewController.swift"]) expect(fs.existsSync(`ios/App/${f}`), f).toBe(true);
  });
  it("gives each target its own files, and the app its new part", () => {
    expect(files("App", "Sources")).toEqual(expect.arrayContaining(["AskDoors.swift", "AskIntents.swift", "AskVoice.swift", "PrayerLogStore.swift", "WakeAlarmKit.swift"])); expect(files("AtharWatch", "Sources")).toContain("WatchPrayerLog.swift"); expect(files("AtharShare", "Sources")).toEqual(["ShareViewController.swift"]);
    // Apple asks each part that keeps something on the phone to say so.
    expect(files("AtharShare", "Resources")).toEqual(["PrivacyInfo.xcprivacy"]); expect(read("ios/App/AtharShare/PrivacyInfo.xcprivacy")).toContain("NSPrivacyAccessedAPICategoryUserDefaults");
    expect(files("App", "Embed Foundation Extensions")).toEqual(["AtharWidgets.appex", "AtharShare.appex"]); expect(target("App").dependencies).toHaveLength(3); expect(target("AtharShare").productType).toContain("app-extension");
  });
  it("gives the share sheet's part the widgets' settings and version, under its own name", () => {
    const configs = Object.values(all.XCBuildConfiguration!).filter((c): c is { buildSettings: Record<string, string> } => typeof c !== "string").map((c) => c.buildSettings), of = (id: string) => configs.filter((s) => s.PRODUCT_BUNDLE_IDENTIFIER === id);
    const share = of("com.athar.adhkar.AtharShare"), widgets = of("com.athar.adhkar.AtharWidgets"); expect(share).toHaveLength(2);
    for (const [i, s] of share.entries()) { expect(s.MARKETING_VERSION).toBe(widgets[i]!.MARKETING_VERSION); expect(s.CURRENT_PROJECT_VERSION).toBe(widgets[i]!.CURRENT_PROJECT_VERSION); expect(s.INFOPLIST_FILE).toBe("AtharShare/Info.plist"); expect(s.CODE_SIGN_ENTITLEMENTS).toBe("AtharShare/AtharShare.entitlements"); }
    // They write where the app reads.
    for (const f of ["App/App.entitlements", "AtharShare/AtharShare.entitlements", "AtharWidgets/AtharWidgets.entitlements"]) expect(read(`ios/App/${f}`), f).toContain("group.com.athar.adhkar");
  });
  it("has nothing left that waits for a switch", () => {
    for (const dir of ["App", "AtharWidgets", "AtharWatch", "AtharShare"]) for (const f of fs.readdirSync(`ios/App/${dir}`).filter((f) => f.endsWith(".swift"))) expect(read(`ios/App/${dir}/${f}`), f).not.toMatch(/ATHAR2/);
    expect(made).not.toMatch(/ATHAR2/); for (const f of fs.readdirSync(".github/workflows")) expect(read(`.github/workflows/${f}`), f).not.toMatch(/VITE_ATHAR2|ios-athar2/);
    expect(read("ios/App/App/AdhanAlarmPlugin.swift")).toMatch(/CAPPluginMethod\(name: "setWakes"/);
  });
});

describe("a picture on an iPhone", () => {
  it("has a reason for the camera: iOS offers «Take Photo» in every picture picker, and closes an app that gives none", () => {
    const pickers = fs.readdirSync("src/athar2").filter((f) => f.endsWith(".tsx") && read(`src/athar2/${f}`).includes('accept="image/*"')); expect(pickers).toContain("Received.tsx");
    expect(read("ios/App/App/Info.plist")).toMatch(/<key>NSCameraUsageDescription<\/key>\n\t<string>[^<]{40,}<\/string>/);
    expect(read("ios/App/App/ar.lproj/InfoPlist.strings")).toMatch(/^"NSCameraUsageDescription" = "[^"]{40,}";$/m);
  });
});

describe("one language on both phones", () => {
  const doors = read("ios/App/App/AskDoors.swift"), store = read("ios/App/App/PrayerLogStore.swift"), java = (f: string) => read(`android/app/src/main/java/com/athar/adhkar/${f}.java`), app = read("src/lib/outsidePrayers.ts");
  it("the same names for what they keep and what they say", () => {
    for (const text of [store, java("PrayerLog"), app]) expect(text).toContain("noor_widget_prayer_log_v1");
    for (const text of [store, java("PrayerLog"), read("src/lib/reminders.ts")]) expect(text).toContain('"prayer_set"');
    for (const name of ["prayerName", "dateISO", "done", "from", "accountOwner"]) for (const text of [store, java("PrayerLog")]) expect(text, name).toContain(`"${name}"`);
    expect(store).toContain(/queueKey = "([^"]+)"/.exec(read("ios/App/App/NotificationActionsPlugin.swift"))![1]!);
    // The share sheet's part can't read the app's code: its box has the same name.
    const share = read("ios/App/AtharShare/ShareViewController.swift"); expect(/key = "([^"]+)"/.exec(share)![1]).toBe(/key = "([^"]+)"/.exec(doors)![1]); expect(share).toContain(/widgetAppGroup = "([^"]+)"/.exec(read("ios/App/App/AppDelegate.swift"))![1]!);
    expect(/key = "([^"]+)"/.exec(read("ios/App/AtharWatch/WatchPrayerLog.swift"))![1]).toBe(/watchKey = "([^"]+)"/.exec(store)![1]);
  });
  it("Siri has the ten commands that Apple allows, and each new phrase in Arabic", () => {
    const provider = read("ios/App/App/AtharIntents.swift"); expect(provider.match(/\bAppShortcut\(/g)).toHaveLength(10);
    const phrases = read("ios/App/App/ar.lproj/AppShortcuts.strings"), added = [...provider.matchAll(/"((?:Ask|Log)[^\n]*)",/g)].map((m) => m[1]!.replace("\\(.applicationName)", "${applicationName}").replace("\\(\\.$prayer)", "${prayer}")); expect(added).toHaveLength(4); for (const p of added) expect(phrases).toContain(`"${p}" = "`);
  });
  it("takes a text or one picture from the share sheet, and never the network", () => { const plist = read("ios/App/AtharShare/Info.plist"); expect(plist).toMatch(/NSExtensionActivationSupportsText<\/key>\s*<true\/>/); expect(plist).toMatch(/NSExtensionActivationSupportsImageWithMaxCount<\/key>\s*<integer>1<\/integer>/); expect(plist.match(/NSExtensionActivationSupports/g)).toHaveLength(2); for (const text of [doors, store, read("ios/App/AtharShare/ShareViewController.swift"), java("AskEntryActivity"), java("AskInbox"), java("AskPicture")]) expect(text).not.toMatch(/URLSession|URLConnection|https?:\/\/(?!schemas)/); });
  it("Apple's form names pictures, and never a sound: none is taken", () => {
    const form = read("ios/App/App/PrivacyInfo.xcprivacy"); expect(form.match(/<string>NSPrivacyCollectedDataTypePhotosorVideos<\/string>/g)).toHaveLength(1); expect(form).not.toContain("AudioData"); expect(form.match(/<dict>/g)!.length).toBe(form.match(/<\/dict>/g)!.length);
  });
  it("the iPhone says who writes down what is heard before it asks, in both languages", () => {
    for (const [file, sent] of [["App/Info.plist", /Only the written words are sent, never your voice/], ["App/ar.lproj/InfoPlist.strings", /ولا يُرسل إلا الكلام المكتوب، لا صوتك/]] as const) { const text = read(`ios/App/${file}`); expect(text).not.toMatch(/OpenAI/); expect(text).toMatch(sent); }
  });
  it("the ear speaks one language on both phones: the same calls and the same events", () => {
    const swift = read("ios/App/App/AskVoice.swift"), kotlin = java("AskVoicePlugin"), page = read("src/athar2/askVoice.ts");
    for (const call of ["can", "listen", "hush", "drop"]) { expect(swift, call).toContain(`CAPPluginMethod(name: "${call}"`); expect(kotlin, call).toMatch(new RegExp(`public void ${call}\\(PluginCall call\\)`)); expect(page, call).toMatch(new RegExp(`\\b${call}\\(`)); }
    for (const event of ["heard", "level", "ear"]) { expect(swift, event).toContain(`notifyListeners("${event}"`); expect(kotlin, event).toContain(`notifyListeners("${event}"`); }
    for (const state of ["listening", "ended", "silence", "denied", "interrupted"]) { expect(swift, state).toContain(`"${state}"`); expect(kotlin, state).toContain(`"${state}"`); }
    // The sound of a question is kept nowhere: only when the page asks, and then the file goes as soon as its words are handed over.
    expect(swift).toMatch(/keepSound: call\.getBool\("keepSound"\) \?\? false/); expect(swift).toMatch(/tape = !keepSound \? nil : /);
    expect(swift.match(/removeItem\(at: Self\.tapeFile\(\)\)/g)!.length).toBeGreaterThanOrEqual(3); expect(kotlin).not.toMatch(/MediaRecorder|openFileOutput/);
  });
  it("a picture is made small and drawn anew on both, and an iPhone puts nothing right in what it reads", () => {
    const share = read("ios/App/AtharShare/ShareViewController.swift"), outside = read("src/athar2/outside.ts"); expect(share).toMatch(/kCGImageSourceThumbnailMaxPixelSize: 1600/); expect(java("AskPicture")).toMatch(/LONGEST = 1_600/); expect(read("src/athar2/pictures.ts")).toMatch(/LONGEST = 1_600/);
    // One file, by the same name on both sides, and gone once it is taken.
    expect(/"(athar-ask-picture\.jpg)"/.exec(share)![1]).toBe(/"(athar-ask-picture\.jpg)"/.exec(doors)![1]); expect(doors).toMatch(/picture = try\? Data\(contentsOf: file\)\s+try\? FileManager\.default\.removeItem\(at: file\)/);
    expect(doors).toMatch(/usesLanguageCorrection = false/); for (const method of ["ready", "take", "paste", "reads", "readPicture"]) { expect(doors, method).toContain(`CAPPluginMethod(name: "${method}"`); expect(outside, method).toMatch(new RegExp(`\\b${method}\\(`)); }
    // Android lends only what another app shared, never a file of Athar's own.
    expect(java("AskEntryActivity")).toMatch(/owner\.startsWith\(getPackageName\(\)\) \? null/); expect(java("AskEntryActivity")).toMatch(/"content"\.equals\(uri\.getScheme\(\)\)/);
  });
});
