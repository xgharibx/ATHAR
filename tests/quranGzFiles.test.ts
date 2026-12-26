// @vitest-environment node
/**
 * The Quran's own gzipped files (madina-layout.json.gz: the printed pages;
 * tajweed/NNN.json.gz: the sounds of every word) are found in every app with
 * no connection. Until 1.2.152 the Android app never found them: a printed
 * page needed the internet, and the tajweed check could not judge at all.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * What each place answers for a file of public/ (null: it is not there). There
 * is no connection: anything else is refused, as in airplane mode.
 */
const file = (p: string) => (existsSync(`public${p}`) ? readFileSync(`public${p}`) : null);
const PLACES = {
  // Android's build unpacks every *.gz file and drops the suffix (seen in the APK of 1.2.152:
  // madina-layout.json and tajweed/001.json … 114.json, and not one .gz).
  "the Android app": (p: string) => {
    if (p.endsWith(".gz")) return null;
    const packed = file(`${p}.gz`);
    return packed ? gunzipSync(packed) : file(p);
  },
  "the iPhone app and the website": file,
  "a server that unpacks as it sends": (p: string) => {
    const packed = p.endsWith(".gz") ? file(p) : null;
    return packed ? gunzipSync(packed) : file(p);
  },
};

describe("the Quran's gzipped files are found with no connection", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** The section's readers, just loaded, in one of the places; and what they ask for. */
  async function open(place: keyof typeof PLACES) {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      if (!url.startsWith("/")) throw new TypeError("Failed to fetch");
      const body = PLACES[place](url);
      return body ? new Response(new Uint8Array(body)) : new Response(null, { status: 404 });
    });
    vi.resetModules();
    const [madina, lines, pieces] = await Promise.all([import("@/quran2/data/madina"), import("@/quran2/data/lines"), import("@/quran2/tajweed/pieces")]);
    return { asked, ...madina, ...lines, ...pieces };
  }

  it.each(Object.keys(PLACES) as Array<keyof typeof PLACES>)("%s: a printed page never opened before, in both views", async (place) => {
    const { loadMadinaPage, loadSurahLines, asked } = await open(place);
    // The last page: al-Ikhlas, al-Falaq and an-Nas, 15 ayahs.
    const page = await loadMadinaPage(604, () => undefined);
    expect(new Set(page.glyphs.map((g) => `${g.s}:${g.a}`)).size).toBe(15);
    expect(new Set(page.glyphs.map((g) => g.s))).toEqual(new Set([112, 113, 114]));
    const lines = await loadSurahLines(112, [4, 2, 4, 5]);
    expect(lines.map((l) => l?.length)).toEqual([4, 2, 4, 5]);
    expect(asked.filter((url) => !url.startsWith("/"))).toEqual([]);
  });

  it.each(Object.keys(PLACES) as Array<keyof typeof PLACES>)("%s: the tajweed check has every surah's sounds", async (place) => {
    const { loadSurahPieces } = await open(place);
    const surahs = await Promise.all(Array.from({ length: 114 }, (_, i) => loadSurahPieces(i + 1)));
    expect(surahs.reduce((n, ayahs) => n + ayahs.length, 0)).toBe(6236);
    expect(surahs[111]).toHaveLength(4);
  });

  it("the iPhone app and the website ask once: the file is there under its own name", async () => {
    const { loadSurahPieces, asked } = await open("the iPhone app and the website");
    await loadSurahPieces(112);
    expect(asked).toEqual(["/data/quran2/tajweed/112.json.gz"]);
  });

  it("a file that is nowhere is an error that names it, and is asked for again next time", async () => {
    const { loadSurahPieces } = await open("the Android app");
    vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
    await expect(loadSurahPieces(112)).rejects.toThrow("/data/quran2/tajweed/112.json.gz: HTTP 404");
    vi.stubGlobal("fetch", async () => new Response("[1]"));
    expect(await loadSurahPieces(112)).toEqual([1]);
  });

  it("no screen asks for a .gz by itself: it would never be found on Android", () => {
    const code = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dir, e.name);
        return e.isDirectory() ? code(p) : /\.tsx?$/.test(e.name) ? [p] : [];
      });
    const alone = code("src").filter((p) => {
      const text = readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      return /\.gz\b/.test(text) && !/\bfetchGz(Json)?\b/.test(text);
    });
    // packedData.ts reads what the iPhone's build packed, on the iPhone only.
    expect(alone.map((p) => p.split(path.sep).join("/"))).toEqual(["src/lib/packedData.ts"]);
  });
});
