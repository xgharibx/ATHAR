// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QuranFileSchema, QuranPageMapSchema } from "@/data/quranTypes";

/** The app's Quran outside its section, built from the one text it ships (Tanzil's). */
async function loadShipped() {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const path = String(input);
    const file = path.endsWith("tanzil-uthmani.txt") ? "public/data/quran2/tanzil-uthmani.txt" : path.endsWith("tanzil-meta.json") ? "public/data/quran2/tanzil-meta.json" : null;
    if (!file) throw new Error(`unexpected fetch: ${path}`);
    const body = readFileSync(resolve(file), "utf8");
    return { ok: true, status: 200, text: async () => body, json: async () => JSON.parse(body) };
  }));
  vi.resetModules();
  const { loadQuranDB, loadQuranPageMap } = await import("@/data/quranLoad");
  return { quran: await loadQuranDB(), pages: await loadQuranPageMap() };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the Quran the whole app reads", () => {
  it("rejects empty, invalid-surah, and incomplete Quran datasets", () => {
    expect(() => QuranFileSchema.parse({ surahs: [] })).toThrow();
    expect(() => QuranFileSchema.parse({ surahs: [{ id: 999, name: "x", ayahs: ["x"] }] })).toThrow();
    expect(() => QuranFileSchema.parse({ surahs: [{ id: 1, name: "الفاتحة", ayahs: ["آية واحدة"] }] })).toThrow();
  });

  it("is the shipped Tanzil text, whole, with a page for every ayah", async () => {
    const { quran, pages } = await loadShipped();
    const parsed = QuranFileSchema.parse({ surahs: quran });
    expect(parsed.surahs).toHaveLength(114);
    expect(parsed.surahs.reduce((total, surah) => total + surah.ayahs.length, 0)).toBe(6236);
    expect(QuranPageMapSchema.parse(pages).totalPages).toBe(604);
    expect(Object.keys(pages.map)).toHaveLength(6236);
    expect(pages.map["1:1"]).toBe(1);
    expect(pages.map["2:6"]).toBe(3);
    expect(pages.map["18:1"]).toBe(293);
    expect(pages.map["114:6"]).toBe(604);
    const usedPages = new Set<number>();
    for (const surah of parsed.surahs) {
      for (let i = 1; i <= surah.ayahs.length; i++) {
        const page = pages.map[`${surah.id}:${i}`];
        expect(Number.isInteger(page), `${surah.id}:${i} has no page`).toBe(true);
        usedPages.add(page!);
      }
    }
    expect(usedPages.size).toBe(604);
  });

  it("has no stray characters, and no basmala glued to a surah's first ayah", async () => {
    const { quran } = await loadShipped();
    // Al-Fatiha's first ayah is the basmala; no invisible mark before it.
    expect(quran[0]!.ayahs[0]!.startsWith("بِسْمِ")).toBe(true);
    expect(quran.flatMap((s) => s.ayahs).some((a) => a.includes("\uFEFF"))).toBe(false);
    // Al-Baqara 1 is «الٓمٓ» alone; At-Tawbah has no basmala at all.
    expect(quran[1]!.ayahs[0]).toBe("الٓمٓ");
    for (const surah of quran.slice(1)) expect(surah.ayahs[0]!.startsWith("بِسْمِ"), `${surah.id}:1`).toBe(false);
    expect(quran[0]!.name).toBe("سورة الفاتحة");
    expect(quran[13]!.name).toBe("سورة إبراهيم");
  });
});
