/**
 * «الحفظ والتسميع» on Android: what must stay true of the app around the listener (its answers
 * are held by ListenerTest.java and tests/hifz2Ear.test.ts).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as listener from "@/hifz2/ear/listener";
import { EAR_MODEL_SHA256 } from "@/hifz2/ear/model";
import * as evidence from "@/hifz2/ear/evidence";
import { MemoryTape } from "@/hifz2/mine/tape";
import { countAlerts, countTimes } from "@/hifz2/say";
import { JOINED } from "@/quran2/data/text";
import { LINK_PATHS } from "../tools/scripts/app-links.mjs";

const APP = "android/app/src/main/java/com/athar/adhkar";
const read = (path: string) => readFileSync(path, "utf8");
const manifest = read("android/app/src/main/AndroidManifest.xml");

describe("nothing leaves the phone", () => {
  it("ONNX Runtime's own reports to Microsoft are taken out of the app, and turned off", () => {
    const provider = /<provider\s[^>]*ai\.onnxruntime\.TelemetryInitializer[^>]*>/.exec(manifest)?.[0];
    expect(provider).toContain('tools:node="remove"');
    expect(provider).toContain("${applicationId}.onnxruntime_telemetry_initializer");
    expect(read(`${APP}/EarModel.java`)).toContain("env.setTelemetry(false)");
  });

  it("a recording can take the microphone's place only in the tests' own build", () => {
    // Nothing in the app's own sources ever puts one there, nor hears back what is played.
    for (const f of readdirSync(APP).filter((x) => x.endsWith(".java"))) expect(read(`${APP}/${f}`), f).not.toMatch(/EarSitting\.cable\s*=|PocketVoice\.tape\s*=|implements[^{]*\bCable\b/);
    expect(manifest).not.toContain("EarCable");
    expect(read(`${APP}/EarSitting.java`)).not.toMatch(/LocalServerSocket|LocalSocket/);
    // On the website the same, by a switch that no build turns on.
    expect(read("src/hifz2/ear/microphone.ts")).toMatch(/import\.meta\.env\.VITE_HIFZ2_CABLE === "on"/);
    for (const f of [".github/workflows/deploy-pages.yml", ".github/workflows/android-release.yml", ".github/workflows/ios-build.yml", "package.json"]) if (existsSync(f)) expect(read(f), f).not.toMatch(/VITE_HIFZ2/);
  });

  it("no sound is written to the phone, but for whoever has begun a mushaf in their voice", () => {
    for (const f of ["EarSitting", "EarPlugin", "EarService", "PocketPlugin"]) expect(read(`${APP}/${f}.java`), f).not.toMatch(/FileOutputStream|MediaRecorder\(|MediaStore/);
    expect(read("src/hifz2/db.ts")).not.toMatch(/clips|pcm/);
    // What «في جيبي» writes down is words and times; and the files it fetches are the reciter's own.
    expect(read(`${APP}/PocketStore.java`)).not.toMatch(/short\[\]|clips/i);
    expect(read(`${APP}/PocketSound.java`)).not.toMatch(/EarSitting|EarService|AudioRecord/);
    // Only the tape writes sound, and only where it was asked for: with the phone locked by the person's own choice…
    const writes = readdirSync(APP).filter((f) => f.endsWith(".java") && /Tape\.on\(/.test(read(`${APP}/${f}`)));
    expect(writes).toEqual(["EarPlugin.java", "EarService.java"]);
    expect(read(`${APP}/EarService.java`)).toContain("wish.mine ? Tape.on(PocketStore.tape(this, 0)) : null");
    expect(read("src/hifz2/pocket.ts")).toContain("mine: mine.on");
    // …and with the page open too; otherwise it is held in memory until the record is closed.
    expect(read(`${APP}/EarPlugin.java`)).toMatch(/Tape tape = "file"\.equals\(kind\) \? Tape\.on\(PocketStore\.frontTape\(getContext\(\), number\)\) : null;\s+if \(tape == null && !kind\.isEmpty\(\)\) tape = Tape\.inMemory\(\);/);
    // One that was left when the phone closed the app goes when it is opened again.
    expect(read(`${APP}/EarPlugin.java`)).toMatch(/@Override\s+public void load\(\) \{\s+turn\.execute\(\(\) -> PocketStore\.dropFrontTapes\(getContext\(\)\)\);/);
    expect(read("src/hifz2/parts/Aloud.tsx")).toContain('tape: settings.mine.on ? "file" : "memory"');
    expect(read("src/hifz2/pages/Lesson.tsx")).not.toMatch(/tape/);
    // Where the phone's own backup does not look.
    expect(read(`${APP}/PocketStore.java`)).toContain("context.getNoBackupFilesDir()");
  });
});

describe("a sheikh's answer", () => {
  it("opens the installed app from its link, on both phones, and nothing else of the site does", () => {
    expect(manifest).toMatch(/android:autoVerify="true">[\s\S]*?android:pathPrefix="\/hadith\/" \/>\s*<data android:pathPrefix="\/radd\/" \/>\s*<\/intent-filter>/);
    expect(LINK_PATHS).toEqual(["/hadith/*", "/radd/*"]);
    const activity = read(`${APP}/AtharActivity.java`);
    expect(activity).toContain('if (path != null && path.matches("/radd/?")) return answer(uri.getFragment());');
    expect(activity).toContain('data.matches("[A-Za-z0-9_-]{8,20000}") ? ANSWER + "?d=" + data : null');
    const ios = read("ios/App/App/AppDelegate.swift");
    expect(ios).toContain('return "/quran/hifz/radd?d=" + answer');
    expect(ios).toContain('answer.range(of: "^[A-Za-z0-9_-]{8,}$", options: .regularExpression)');
    // Opened from closed: the page begins on it.
    const start = /if \(launchRoute && (\/.*?\/)\.test\(launchRoute\)/.exec(read("src/main.tsx"))![1]!;
    const pattern = new RegExp(start.slice(1, -1));
    expect([pattern.test("/quran/hifz/radd?d=Ab_-9"), pattern.test("/quran/hifz"), pattern.test("/x?d=<b>"), pattern.test("//evil.example")]).toEqual([true, true, false, false]);
  });

  it("and the page on which he marks is the website's own, apart from the app's shell", () => {
    expect(read("src/sw.ts")).toContain("/^\\/(?:ard|radd)(?:\\/|$)/");
    expect(read(".github/workflows/deploy-pages.yml")).toContain("node tools/scripts/hifz2/ard.mjs dist");
    // It is written apart, and nothing of the app waits for it.
    for (const f of readdirSync("src/ard")) if (/\.tsx?$/.test(f)) expect(read(`src/ard/${f}`), f).not.toMatch(/@\/(store|components|lib|hooks|pages)|dexie|react-router|capacitor/);
  });
});

describe("«في جيبي»: listening with the phone locked", () => {
  const service = read(`${APP}/EarService.java`);
  /** A part of the app as the manifest tells of it, up to its end. */
  const part = (tag: string, name: string) => new RegExp(`<${tag}\\s[^>]*android:name="\\.${name}"[^>]*>`).exec(manifest)?.[0] ?? "";

  it("is a service of its own that nobody outside the app can begin, and that says it uses the microphone", () => {
    expect(manifest).toContain("android.permission.FOREGROUND_SERVICE_MICROPHONE");
    expect(part("service", "EarService")).toContain('android:exported="false"');
    expect(part("service", "EarService")).toContain('android:foregroundServiceType="microphone"');
    // It shows itself for as long as it listens, and is not begun anew by the phone.
    expect(service).toMatch(/startForeground\(PocketCard\.ID, n, ServiceInfo\.FOREGROUND_SERVICE_TYPE_MICROPHONE\)/);
    expect(service).toContain("return START_NOT_STICKY;");
  });

  it("begins only from what the person has touched: the page, «سمّع لي» and its tile", () => {
    const begins = ["PocketPlugin", "SammiActivity"];
    for (const f of readdirSync(APP)) if (f.endsWith(".java") && !begins.includes(f.replace(".java", ""))) expect(read(`${APP}/${f}`), f).not.toMatch(/EarService\.begin\(/);
    // The name on the home screen and the tile are there only when they were asked for.
    expect(part("activity", "SammiActivity")).toContain('android:exported="false"');
    expect(part("activity-alias", "Sammi")).toContain('android:enabled="false"');
    expect(part("service", "SammiTileService")).toContain('android:enabled="false"');
  });

  it("waits when the adhan rings, when another app plays, and when one recites before the page", () => {
    expect(read(`${APP}/AdhanAlarmService.java`)).toContain("EarService.ask(EarService.HOLD);");
    expect(read(`${APP}/EarPlugin.java`)).toContain("EarService.ask(EarService.HOLD);");
    expect(read(`${APP}/EarSitting.java`)).toContain('page.trouble("others");');
  });

  it("the plugin is there under the name the page asks for, with what it asks for and nothing else", () => {
    const java = read(`${APP}/PocketPlugin.java`);
    expect(java).toContain('name = "AtharPocket"');
    expect(read(`${APP}/AtharActivity.java`)).toContain("registerPlugin(PocketPlugin.class);");
    const page = read("src/hifz2/pocket.ts");
    expect(page).toContain('registerPlugin<PocketPlugin>("AtharPocket")');
    const asked = /type PocketPlugin = \{([\s\S]*?)\n\};/.exec(page)![1]!;
    const names = [...asked.matchAll(/^ {2}(\w+)\(/gm)].map((m) => m[1]!).filter((x) => x !== "addListener");
    const has = [...java.matchAll(/@PluginMethod\s+public void (\w+)\(PluginCall/g)].map((m) => m[1]!);
    expect([...new Set(names)].sort()).toEqual(has.sort());
  });

  it("what is said twice, here in Java and there in TypeScript, is the same", () => {
    const sound = read(`${APP}/PocketSound.java`);
    const joined = Object.fromEntries([...(/JOINED = \{([\s\S]*?)\};/.exec(sound)![1]!).matchAll(/\{(\d+), (\d+), (\d+)\}/g)].map(([, s, a, n]) => [`${s}:${a}`, Number(n)]));
    expect(joined).toEqual(JOINED);
    // The reciter's words come from the same recordings as on the page.
    const source = /SOURCE = "([^"]+)"/.exec(sound)![1]!.replace("%d", "7").replace("%d", "67");
    expect(read("src/quran2/data/timings.ts").replace(/\$\{\w+\}/g, (x) => (/reciter/i.test(x) ? "7" : "67"))).toContain(source);
    // The card counts as the page does.
    const store = read(`${APP}/PocketStore.java`);
    const words = (name: RegExp) => [...name.exec(store)![1]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
    const [one, two, few, many, hundred] = words(/static String alerts\(int n\) \{\s*return count\(n, ([^;]+)\);/);
    expect([1, 2, 3, 11, 100].map(countAlerts)).toEqual([one, two, `٣ ${few}`, `١١ ${many}`, `١٠٠ ${hundred}`]);
    const times = words(/فُتح عليك " \+ count\(n\[1\], ([^)]+)\)/);
    expect([1, 2, 3, 11, 100].map(countTimes)).toEqual([times[0], times[1], `٣ ${times[2]}`, `١١ ${times[3]}`, `١٠٠ ${times[4]}`]);
  });

  it("the tap reaches the watch under one name on both sides", () => {
    const wear = "android/wear/src/main";
    const phone = read(`${APP}/WearTap.java`);
    const path = /PATH = "([^"]+)"/.exec(phone)![1]!;
    const can = /CAN = "([^"]+)"/.exec(phone)![1]!;
    expect(read(`${wear}/java/com/athar/adhkar/wear/TapService.java`)).toContain(`PATH = "${path}"`);
    expect(read(`${wear}/AndroidManifest.xml`)).toContain(`android:pathPrefix="${path}"`);
    expect(read(`${wear}/res/values/wear.xml`)).toContain(`<item>${can}</item>`);
  });
});

describe("the two listeners speak of the same things", () => {
  const java = read("android/app/src/main/java/org/athark/ear/Listener.java");
  const number = (name: string) => Number(new RegExp(`\\b${name} = (\\d+)`).exec(java)?.[1]);

  it("events, states and reasons have the same numbers", () => {
    for (const name of ["PLACE", "SLIP", "MENDED", "ELSEWHERE", "WAITING", "DONE", "SPARED", "HIMSELF", "UNCLEAR", "FIRST", "ANEW", "ASTRAY", "COMING", "SAID", "SAID_JUST_NOW", "WRONG", "MISSED", "WAS_MENDED", "VAGUE"] as const) {
      expect(number(name), name).toBe(listener[name]);
    }
    expect([number("LEFT_OUT"), number("ANOTHER"), number("LETTER"), number("VOWEL")]).toEqual([evidence.SKIPPED, evidence.ANOTHER, evidence.LETTER_CHANGED, evidence.VOWEL_CHANGED]);
  });

  it("the model on the phone is the one the page makes", () => {
    expect(read(`${APP}/EarParts.java`)).toContain(EAR_MODEL_SHA256);
  });

  it("the app and the website run the same version of ONNX Runtime", () => {
    const web = (JSON.parse(read("package.json")) as { dependencies: Record<string, string> }).dependencies["onnxruntime-web"]!.replace(/^[^\d]*/, "");
    expect(read("android/app/build.gradle")).toContain(`com.microsoft.onnxruntime:onnxruntime-android:${web}`);
  });

  it("the plugin is there under the name the page asks for", () => {
    expect(read(`${APP}/EarPlugin.java`)).toContain('name = "AtharEar"');
    expect(read(`${APP}/AtharActivity.java`)).toContain("registerPlugin(EarPlugin.class);");
    expect(read("src/hifz2/ear/nativeEar.ts")).toContain('registerPlugin<EarPlugin>("AtharEar")');
  });

  it("how loud a frame was is the same byte in both, so that a page is cut alike (TapeTest.java)", async () => {
    const t = new MemoryTape(1);
    t.add(Float32Array.from({ length: 320 * 6 }, (_, i) => (((i * 7919) % 2001) - 1000) / 32768 * [0, 0.02, 0.3, 1, 6, 32][Math.floor(i / 320)]!));
    const java = /LEVELS = \{([^}]+)\}/.exec(read("android/app/src/test/java/com/athar/adhkar/TapeTest.java"))![1]!.split(",").map(Number);
    expect([...(await t.levels())].map((db) => (db + 100) * 2)).toEqual(java);
  });

  it("the plugin has what the page asks of it, and nothing else", () => {
    const asked = /type EarPlugin = \{([\s\S]*?)\n\};/.exec(read("src/hifz2/ear/nativeEar.ts"))![1]!;
    const names = [...asked.matchAll(/^ {2}(\w+)\(/gm)].map((m) => m[1]!).filter((x) => x !== "addListener");
    const has = [...read(`${APP}/EarPlugin.java`).matchAll(/@PluginMethod\s+public void (\w+)\(PluginCall/g)].map((m) => m[1]!);
    expect([...new Set(names)].sort()).toEqual(has.sort());
  });

  it("the microphone is let go of when the page begins anew: nobody there knows of the sitting that was going on", () => {
    // Capacitor's shell tells its plugins so, when a page begins.
    const shell = "node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor";
    expect(read(`${shell}/BridgeWebViewClient.java`)).toMatch(/void onPageStarted\([^)]*\) \{[^}]*bridge\.reset\(\);/);
    expect(read(`${shell}/Bridge.java`)).toMatch(/void reset\(\) \{[^}]*removeAllListeners\(\);/);
    expect(read(`${APP}/EarPlugin.java`)).toMatch(/@Override\s+public void removeAllListeners\(\) \{[\s\S]{0,200}?dropAll\(\);[\s\S]{0,100}?shut\(\);/);
  });
});
