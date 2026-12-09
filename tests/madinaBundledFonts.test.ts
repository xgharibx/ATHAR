/** The iPhone and Android apps carry the 604 page fonts: read from the app, never downloaded. */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios" } }));

afterEach(() => vi.unstubAllGlobals());

describe("bundled Madina page fonts", () => {
  it("are found by their manifest, counted as all on the device, and need no download", async () => {
    const fetched: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      fetched.push(url);
      if (url.endsWith("/madina-fonts/manifest.json")) return new Response(JSON.stringify({ kind: "plain", count: 604 }));
      return new Response("nope", { status: 404 });
    }));
    const { madinaFontsBundled, madinaFontsSaved, saveMadinaFonts } = await import("@/quran2/data/madina");
    expect(await madinaFontsBundled()).toBe(true);
    expect(await madinaFontsSaved("plain")).toBe(604);
    const progress: number[] = [];
    expect(await saveMadinaFonts("plain", (d) => progress.push(d))).toEqual({ saved: 604, total: 604 });
    expect(progress).toEqual([604]);
    expect(fetched.some((u) => u.includes("qurancdn"))).toBe(false);
  });
});
