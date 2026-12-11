// @vitest-environment node
/**
 * The Madina mushaf's 604 pages, checked whole (1.2.126).
 *
 * Until 1.2.125 the layout file grouped ayahs by Quran.com's page lists, which
 * follow the 1405 AH printing, while every glyph is drawn with the page fonts of
 * the 1421 AH printing. On the 36 pages where the two printings break at other
 * ayahs, ayahs were drawn on the wrong page with the wrong page's font: repeated
 * lines, ayahs before the ones they follow, surahs without their title, text above
 * a basmala. These checks fail on that file, and on anything like it.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { parseTanzil } from "@/quran2/data/text";
import { madinaLines, parseMadinaPage, type MadinaPage } from "@/quran2/data/madina";
import type { Q2Meta } from "@/quran2/data/meta";

type LayoutPage = Array<[string, Array<[number, number, string]>]>;
const pages = JSON.parse(gunzipSync(readFileSync("public/data/quran2/madina-layout.json.gz")).toString("utf8")) as LayoutPage[];
const meta = JSON.parse(readFileSync("public/data/quran2/tanzil-meta.json", "utf8")) as Q2Meta;
const text = parseTanzil(readFileSync("public/data/quran2/tanzil-uthmani.txt", "utf8"));
const wordCount = (s: number, a: number) => text.surahs[s - 1]?.ayahs[a - 1]?.words.length;
const ref = (key: string) => key.split(":").map(Number) as [number, number];
const order = (s: number, a: number) => meta.surahs[s - 1]!.start + a - 1;

/** The page as the app draws it. */
function drawn(i: number): MadinaPage {
  const verses = pages[i]!.map(([verse_key, words]) => ({
    verse_key,
    words: words.map(([position, line_number, code_v2]) => ({ char_type_name: position ? "word" : "end", position, line_number, code_v2 })),
  }));
  return parseMadinaPage(i + 1, verses, wordCount);
}

describe("the Madina mushaf: every page, every line", () => {
  it("has 604 pages and every ayah once, in order, each ending its page's lines", () => {
    expect(pages).toHaveLength(604);
    const keys = pages.flatMap((page) => page.map(([key]) => key));
    expect(keys).toHaveLength(6236);
    expect(new Set(keys).size).toBe(6236);
    keys.forEach((key, i) => expect(order(...ref(key)), key).toBe(i));
  });

  it("gives every ayah all its words, then its end marker, matching the app's own text", () => {
    for (const page of pages) {
      for (const [key, words] of page) {
        const [s, a] = ref(key);
        const n = wordCount(s, a)!;
        expect(words.map(([p]) => p), key).toEqual([...Array.from({ length: n }, (_, i) => i + 1), 0]);
      }
    }
  });

  it("draws each page with its own font: the glyph codes run on from U+FC41, never back", () => {
    pages.forEach((page, i) => {
      const codes = page.flatMap(([, words]) => words.flatMap(([, , code]) => [...code].filter((c) => c !== " ").map((c) => c.codePointAt(0)!)));
      expect(codes[0], `page ${i + 1}`).toBe(0xfc41);
      for (let k = 1; k < codes.length; k++) expect(codes[k]! > codes[k - 1]!, `page ${i + 1}, glyph ${k}`).toBe(true);
    });
  });

  it("keeps the lines in reading order, 1 to 15", () => {
    pages.forEach((page, i) => {
      const lines = page.flatMap(([, words]) => words.map(([, line]) => line));
      lines.forEach((line, k) => {
        expect(line >= 1 && line <= 15, `page ${i + 1}`).toBe(true);
        if (k) expect(line >= lines[k - 1]!, `page ${i + 1}, word ${k}`).toBe(true);
      });
    });
  });

  it("fills all 15 lines: text, and each surah's title and basmala where printed (pages 1–2: 8 lines)", () => {
    const blanks: Record<number, number[]> = {};
    for (let i = 0; i < 604; i++) {
      const after = i + 1 < 604 ? drawn(i + 1) : null;
      const first = after?.glyphs[0];
      const next = first && first.a === 1 && first.n === 1 ? { s: first.s, line: first.line } : null;
      const lines = madinaLines(drawn(i), next);
      const empty = lines.flatMap((l, k) => (l.kind === "blank" ? [k + 1] : []));
      if (empty.length) blanks[i + 1] = empty;
      // Every surah that starts on the page has its title on the page or the page before.
      for (const g of drawn(i).glyphs) {
        if (g.a !== 1 || g.n !== 1) continue;
        const here = lines.some((l) => l.kind === "surah" && l.s === g.s);
        const before = i > 0 && madinaLines(drawn(i - 1), { s: g.s, line: g.line }).some((l) => l.kind === "surah" && l.s === g.s);
        expect(here || before, `surah ${g.s} title (page ${i + 1})`).toBe(true);
      }
    }
    expect(blanks).toEqual({ 1: [9, 10, 11, 12, 13, 14, 15], 2: [9, 10, 11, 12, 13, 14, 15] });
  });

  it("links every ayah's glyphs to the app's words on all 604 pages", () => {
    let linked = 0;
    for (let i = 0; i < 604; i++) linked += drawn(i).linked.length;
    expect(linked).toBe(6236);
  });

  it("numbers pages the way the page fonts print them, everywhere in the app", () => {
    expect(meta.pages).toHaveLength(604);
    pages.forEach((page, i) => expect(meta.pages[i], `page ${i + 1}`).toEqual(ref(page[0]![0])));
    // The pages the screenshots of the bug showed, as printed.
    expect(meta.pages[531]).toEqual([55, 19]);
    expect(meta.pages[532]).toEqual([55, 42]);
    expect(meta.pages[596]).toEqual([94, 3]);
    expect(meta.pages[598]).toEqual([98, 6]);
    expect(meta.notice).toContain("Tanzil");
  });

  it("keeps a word on its own page when the network gives the other printing's page lists", () => {
    const parsed = parseMadinaPage(
      532,
      [
        { verse_key: "55:18", words: [{ char_type_name: "word", position: 1, line_number: 15, code_v2: "ﲶ", page_number: 531 }] },
        { verse_key: "55:19", words: [{ char_type_name: "word", position: 1, line_number: 1, code_v2: "ﱁ", page_number: 532 }] },
      ],
      () => 1,
    );
    expect(parsed.glyphs.map((g) => `${g.s}:${g.a}`)).toEqual(["55:19"]);
    const src = readFileSync("src/quran2/data/madina.ts", "utf8");
    expect(src).toContain("word_fields=code_v2,line_number,page_number");
    expect(src).toContain("madina-v2:");
    expect(readFileSync("tools/quran2/madina_layout.py", "utf8")).toContain("w['page_number']");
    expect(readFileSync("tools/scripts/quran2/fetch-tanzil.mjs", "utf8")).toContain("PRINTED_PAGE_STARTS");
  });
});
