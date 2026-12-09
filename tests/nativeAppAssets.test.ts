// @vitest-environment jsdom
/**
 * Smaller phone apps:
 *  - each build leaves out what only the website uses, and Android the sounds it
 *    carries natively (their preview plays the native copy);
 *  - on the iPhone the data files are stored gzipped and unpacked as they are read.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";

const platform = vi.hoisted(() => ({ name: "ios" }));
const plugin = vi.hoisted(() => ({
  previews: [] as Array<{ sound: string; volume: number }>,
  stops: 0,
  ended: null as null | (() => void),
}));
vi.mock("@capacitor/core", async (orig) => {
  const real = await orig<typeof import("@capacitor/core")>();
  return {
    ...real,
    Capacitor: { ...real.Capacitor, getPlatform: () => platform.name, isNativePlatform: () => platform.name !== "web" },
    registerPlugin: () => ({
      preview: async (o: { sound: string; volume: number }) => void plugin.previews.push(o),
      stopPreview: async () => void plugin.stops++,
      addListener: async (_e: string, fn: () => void) => {
        plugin.ended = fn;
        return { remove: async () => undefined };
      },
    }),
  };
});

function fakeDist() {
  const dist = mkdtempSync(path.join(tmpdir(), "athar-dist-"));
  const put = (rel: string, body: string | Buffer) => {
    mkdirSync(path.dirname(path.join(dist, rel)), { recursive: true });
    writeFileSync(path.join(dist, rel), body);
  };
  put("index.html", "<!doctype html>");
  put("pwa-512x512.png", Buffer.alloc(5000));
  put("maskable-512x512.png", Buffer.alloc(5000));
  put("pwa-192x192.png", Buffer.alloc(500));
  put("icons/icon-512.png", Buffer.alloc(5000));
  put("sounds/prayer-alerts/adhan_ahmad_al_nafees.mp3", Buffer.alloc(5000));
  put("sounds/reminders/birds.mp3", Buffer.alloc(500));
  put("data/hadith/text/bukhari.json", JSON.stringify({ text: "إنما الأعمال بالنيات ".repeat(2000) }));
  put("data/quran2/tanzil-uthmani.txt", "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ\n".repeat(500));
  put("data/small.json", "{}");
  put("data/quran2/madina-layout.json.gz", gzipSync("{}"));
  return dist;
}
const run = (args: string[]) => execFileSync("node", ["tools/scripts/prepare-native-web.mjs", ...args], { encoding: "utf8" });

describe("fitting the built web app to each phone app", () => {
  it("Android: leaves out the web-only icons and the sounds it carries natively, and packs nothing", () => {
    const dist = fakeDist();
    run(["android", dist]);
    expect(existsSync(path.join(dist, "pwa-512x512.png"))).toBe(false);
    expect(existsSync(path.join(dist, "maskable-512x512.png"))).toBe(false);
    expect(existsSync(path.join(dist, "sounds/prayer-alerts/adhan_ahmad_al_nafees.mp3"))).toBe(false);
    expect(existsSync(path.join(dist, "sounds/reminders/birds.mp3"))).toBe(false);
    // Still needed: the small icon for notifications, the lock-screen artwork, every data file.
    expect(existsSync(path.join(dist, "pwa-192x192.png"))).toBe(true);
    expect(existsSync(path.join(dist, "icons/icon-512.png"))).toBe(true);
    expect(existsSync(path.join(dist, "data/hadith/text/bukhari.json"))).toBe(true);
    expect(existsSync(path.join(dist, "data/packed.json"))).toBe(false);
  });

  it("iPhone: keeps its sounds (its own copy is a 29-second alarm clip) and stores the data packed", () => {
    const dist = fakeDist();
    const out = run(["ios", dist]);
    expect(out).toMatch(/Packed 2 data files/);
    expect(existsSync(path.join(dist, "sounds/prayer-alerts/adhan_ahmad_al_nafees.mp3"))).toBe(true);
    expect(existsSync(path.join(dist, "pwa-512x512.png"))).toBe(false);
    const manifest = JSON.parse(readFileSync(path.join(dist, "data/packed.json"), "utf8"));
    expect(manifest.files).toEqual(["data/hadith/text/bukhari.json", "data/quran2/tanzil-uthmani.txt"]);
    expect(existsSync(path.join(dist, "data/hadith/text/bukhari.json"))).toBe(false);
    expect(existsSync(path.join(dist, "data/hadith/text/bukhari.json.gz"))).toBe(true);
    // Small files and files already compressed stay as they are.
    expect(existsSync(path.join(dist, "data/small.json"))).toBe(true);
    expect(existsSync(path.join(dist, "data/quran2/madina-layout.json.gz"))).toBe(true);
  });
});

describe("the iPhone app reads its packed data as plain files", () => {
  it("unpacks a listed file, and leaves everything else to the network as before", async () => {
    platform.name = "ios";
    const body = JSON.stringify({ text: "إنما الأعمال بالنيات" });
    const calls: string[] = [];
    window.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      calls.push(new URL(url, window.location.href).pathname);
      if (url.endsWith("/data/packed.json")) return new Response(JSON.stringify({ files: ["data/hadith/text/bukhari.json"] }));
      if (url.endsWith("/data/hadith/text/bukhari.json.gz")) return new Response(gzipSync(body));
      return new Response("plain");
    }) as typeof fetch;
    vi.resetModules();
    await import("@/lib/packedData");

    const res = await fetch("/data/hadith/text/bukhari.json");
    expect(await res.json()).toEqual(JSON.parse(body));
    expect(res.headers.get("content-type")).toBe("application/json");
    expect(await (await fetch("/data/adhkar.json")).text()).toBe("plain");
    expect(await (await fetch("https://api.example.com/data/hadith/text/bukhari.json")).text()).toBe("plain");
    expect(calls).toContain("/data/hadith/text/bukhari.json.gz");
    expect(calls.filter((c) => c === "/data/packed.json")).toHaveLength(1);
  });

  it("is not installed on Android or the website", async () => {
    for (const name of ["android", "web"]) {
      platform.name = name;
      const stub = (async () => new Response("x")) as typeof fetch;
      window.fetch = stub;
      vi.resetModules();
      await import("@/lib/packedData");
      expect(window.fetch).toBe(stub);
    }
  });
});

describe("the sound preview on Android plays the app's own copy", () => {
  it("asks the native player for the sound by name, and hears when it ends", async () => {
    platform.name = "android";
    vi.resetModules();
    const { playNativeSoundPreview, stopNativeSoundPreview } = await import("@/lib/adhanAlarm");
    const done = vi.fn();
    expect(await playNativeSoundPreview("adhan_ahmad_al_nafees", 0.9, done)).toBe(true);
    expect(plugin.previews.at(-1)).toEqual({ sound: "adhan_ahmad_al_nafees", volume: 0.9 });
    plugin.ended?.();
    expect(done).toHaveBeenCalledTimes(1);
    stopNativeSoundPreview();
    expect(plugin.stops).toBe(1);

    platform.name = "ios";
    expect(await playNativeSoundPreview("adhan_ahmad_al_nafees", 0.9, done)).toBe(false);
  });

  it("the settings' preview goes through it, with the file name the web app used", () => {
    const reminders = readFileSync("src/lib/reminders.ts", "utf8");
    expect(reminders).toContain('const nativeName = src.split("/").pop()?.replace(/\\.mp3$/, "") ?? "";');
    expect(reminders).toContain("if (await playNativeSoundPreview(nativeName, volume, nativeDone)) return;");
    const java = readFileSync("android/app/src/main/java/com/athar/adhkar/AdhanAlarmPlugin.java", "utf8");
    expect(java).toContain('if ("adhan_ahmad_al_nafees".equals(name)) return R.raw.adhan_ahmad_al_nafees;');
    expect(java).toContain('if ("birds".equals(name)) return R.raw.birds;');
    expect(java).toContain('notifyListeners("previewEnded", new JSObject());');
  });
});
