/** One printed page at a time, for the sheikh's browser: its words and where they stand, a few kilobytes, and its own font. Made by tools/scripts/hifz2/ard.mjs from the app's own files. */
import type { MadinaGlyph, MadinaPage } from "@/quran2/data/madina";
import type { Q2Meta } from "@/quran2/data/meta";

/** An ayah: surah, ayah, its glyphs [line, glyph, the word (in four places two, with a space between), the sign after it], and its end [line, glyph]. */
type Written = [s: number, a: number, words: Array<[line: number, code: string, text: string, after?: string]>, end?: [line: number, code: string]];
export type PageFile = { notice: string; first: number; ayahs: Written[]; next: [s: number, line: number] | null };

export type ArdPage = {
  page: number;
  /** The first word on it, by its place in the Quran, and the word after its last. */
  from: number;
  to: number;
  data: MadinaPage;
  next: { s: number; line: number } | null;
  /** By word: its text, the sign after it, its ayah, and the number of its glyph there. */
  words: Array<{ text: string; after: string; s: number; a: number; n: number }>;
  /** Where the words of a glyph are among them: the first, and how many. */
  at: Map<string, [first: number, count: number]>;
};
export const glyphKey = (g: { s: number; a: number; n: number }): string => `${g.s}:${g.a}:${g.n}`;

const BASE = import.meta.env.BASE_URL;
const json = async <T,>(url: string): Promise<T> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return (await res.json()) as T;
};

/** Where each page begins, and the mushaf's own divisions. */
export type Index = { pages: number[]; meta: Q2Meta };
export const loadIndex = (): Promise<Index> => json<Index>(`${BASE}pages/index.json`);

export async function loadPage(page: number): Promise<ArdPage> {
  const f = await json<PageFile>(`${BASE}pages/${page}.json`);
  const glyphs: MadinaGlyph[] = [];
  const words: ArdPage["words"] = [];
  const at: ArdPage["at"] = new Map();
  for (const [s, a, list, end] of f.ayahs) {
    list.forEach(([line, code, text, after], i) => {
      const n = i + 1;
      const own = text.split(" ");
      glyphs.push({ s, a, n, line, code });
      at.set(glyphKey({ s, a, n }), [words.length, own.length]);
      own.forEach((x, k) => words.push({ text: x, after: k === own.length - 1 ? (after ?? "") : "", s, a, n }));
    });
    // The ayah's number goes with its last word.
    at.set(glyphKey({ s, a, n: 0 }), [words.length - 1, 1]);
    if (end) glyphs.push({ s, a, n: 0, line: end[0], code: end[1] });
  }
  return { page, from: f.first, to: f.first + words.length, data: { page, glyphs, linked: f.ayahs.map(([s, a]) => `${s}:${a}`) }, next: f.next && { s: f.next[0], line: f.next[1] }, words, at };
}
