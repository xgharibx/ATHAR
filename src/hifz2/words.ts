/** The Quran's words on the page's own side: which word is where, and how it is written (the app's Tanzil text). */
import { SURAH_NAMES } from "@/lib/surahNames";
import { arDigits } from "@/quran2/data/arabic";
import { juzName } from "@/quran2/data/divisions";
import { layoutPage } from "@/quran2/data/layout";
import type { Q2Meta } from "@/quran2/data/meta";
import { JOINED, type Q2Text } from "@/quran2/data/text";
import { ourN } from "@/quran2/tasmee/glyphWords";
import { loadWords } from "./ear/data";
import { QuranSounds } from "./ear/quran";
import { Forks } from "./forks";

/** What every page of the section needs of the Quran: its words by sound, its structure, its text, and where the 604 printed pages begin. */
export type Quran = { q: QuranSounds; meta: Q2Meta; text: Q2Text; pages: Int32Array };

let quran: Promise<QuranSounds> | null = null;
let forks: Promise<Forks> | null = null;

export function loadSounds(): Promise<QuranSounds> {
  quran ??= loadWords().then(
    (b) => new QuranSounds(b),
    (error) => {
      quran = null;
      throw error;
    },
  );
  return quran;
}

export function loadForks(): Promise<Forks> {
  forks ??= loadSounds().then(
    (q) => new Forks(q),
    (error) => {
      forks = null;
      throw error;
    },
  );
  return forks;
}

export const sameSurah = (q: QuranSounds, a: number, b: number): boolean => a >= 0 && b >= 0 && a < q.words && b < q.words && q.ref(a)[0] === q.ref(b)[0];
/** The ayahs of a surah, [from, to), by their place in the mushaf. */
export const ayahsOf = (q: QuranSounds, s: number): [number, number] => [q.surahAt[s - 1]!, q.surahAt[s]!];
export const endsSurah = (q: QuranSounds, w: number): boolean => q.endsAyah(w) && (w + 1 >= q.words || q.ref(w + 1)[1] === 1);

/** A surah by its name, as the app writes it. */
export const surahName = (s: number): string => SURAH_NAMES[s - 1] ?? "";

/** «البقرة ٥٨». */
export function placeName(q: QuranSounds, w: number): string {
  const [s, a] = q.ref(w);
  return `${surahName(s)} ${arDigits(a)}`;
}

/** «البقرة ٥٨، الحج ٢٨ و٣٦»: places in the order of the mushaf, each surah named once. */
export function placesName(q: QuranSounds, list: number[]): string {
  const by = new Map<number, number[]>();
  for (const w of [...list].sort((a, b) => a - b)) {
    const [s, a] = q.ref(w);
    const mine = by.get(s) ?? [];
    if (!mine.includes(a)) by.set(s, [...mine, a]);
  }
  return [...by].map(([s, ayahs]) => `${surahName(s)} ${ayahs.map((a) => arDigits(a)).join(" و")}`).join("، ");
}

/** Words [from, to) as one says it: «الملك ١–١٤», «الملك ١ إلى القلم ٣», «سورة الملك», «الجزء الثلاثون». */
export function rangeName(q: QuranSounds, meta: Q2Meta, from: number, to: number): string {
  const juz = meta.juz.findIndex(([s, a], i) => q.first(s, a) === from && (i === 29 ? q.words : q.first(...meta.juz[i + 1]!)) === to);
  if (juz >= 0) return juzName(juz + 1);
  const [s0, a0] = q.ref(from);
  const [s1, a1] = q.ref(Math.max(from, to - 1));
  const name = surahName(s0);
  if (s0 !== s1) return `${name} ${arDigits(a0)} إلى ${surahName(s1)} ${arDigits(a1)}`;
  if (a0 === 1 && a1 === meta.surahs[s0 - 1]!.ayahs && from === q.first(s0, 1) && to === q.after(s1, a1)) return `سورة ${name}`;
  return a0 === a1 ? `${name} ${arDigits(a0)}` : `${name} ${arDigits(a0)}–${arDigits(a1)}`;
}

/** A word as the app's text writes it (Tanzil's). Four of the mushaf's words stand there together with the one before; each is given alone. */
export function written({ q, text }: Pick<Quran, "q" | "text">, w: number): string {
  if (w < 0 || w >= q.words) return "";
  const [s, a, n] = q.ref(w);
  const word = text.surahs[s - 1]?.ayahs[a - 1]?.words[ourN({ s, a, n }) - 1]?.text ?? "";
  const j = JOINED[`${s}:${a}`];
  return j && (n === j || n === j + 1) ? (word.split(" ")[n - j] ?? word) : word;
}
/** What the mushaf writes after a word: a sign of where to stop, or of a sajdah. */
export function signAfter({ q, text }: Pick<Quran, "q" | "text">, w: number): string | undefined {
  if (w < 0 || w >= q.words) return undefined;
  const [s, a, n] = q.ref(w);
  // Where two of the mushaf's words stand together it belongs to the second.
  return n === JOINED[`${s}:${a}`] ? undefined : text.surahs[s - 1]?.ayahs[a - 1]?.words[ourN({ s, a, n }) - 1]?.after;
}
/**
 * In four ayahs the printed page draws two of the words as one («بَعْدَ مَا», «إِلْ يَاسِينَ»): the word that a glyph
 * shows, by the glyph's number in its ayah, and how many it shows.
 */
export function ofGlyph(q: QuranSounds, s: number, a: number, n: number): [word: number, count: 1 | 2] {
  const j = JOINED[`${s}:${a}`];
  const w = q.first(s, a) + n - 1;
  return !j || n < j ? [w, 1] : n === j ? [w, 2] : [w + 1, 1];
}
/** And the glyph that shows a word, as the page names it: «2:58:6». */
export function glyphOf(q: QuranSounds, w: number): string {
  const [s, a, n] = q.ref(w);
  const j = JOINED[`${s}:${a}`];
  return `${s}:${a}:${j && n > j ? n - 1 : n}`;
}
/** Words with their times: the word's number in its ayah, and when it begins and ends (ms). */
type Timed = Array<[number, number, number]>;
/** In three ayahs («بَعْدَ مَا») the timings of a recitation count two of the mushaf's words as one: the first of the two, or 0. */
function timedAsOne(q: QuranSounds, s: number, a: number, words: Timed): number {
  const j = JOINED[`${s}:${a}`];
  return j && Math.max(...words.map((w) => w[0])) < q.after(s, a) - q.first(s, a) ? j : 0;
}
/** An ayah's words as they are timed, by the mushaf's own numbers. */
export function byPrint(q: QuranSounds, s: number, a: number, words: Timed): Timed {
  const j = timedAsOne(q, s, a, words);
  return j ? words.map(([n, from, to]) => [n > j ? n + 1 : n, from, to]) : words;
}
/** And the other way: the number under which a word of the mushaf is timed. */
export function timedAs(q: QuranSounds, [s, a, n]: [number, number, number], words: Timed): number {
  const j = timedAsOne(q, s, a, words);
  return j && n > j ? n - 1 : n;
}
/** Words one after the other. */
export const line = (quran: Pick<Quran, "q" | "text">, words: number[]): string => words.map((w) => written(quran, w)).join(" ");

let pages: Promise<Int32Array> | null = null;

/** The first word of each of the 604 pages of the Madina mushaf, and the end of the last: from the printed layout itself, word by word. */
export function loadPages(): Promise<Int32Array> {
  pages ??= (async () => {
    const q = await loadSounds();
    const starts = new Int32Array(605);
    starts[604] = q.words;
    for (let p = 1; p <= 604; p++) {
      const ayah = (await layoutPage(p)).find((v) => v.words.some((w) => w.position > 0));
      if (!ayah) throw new Error(`page ${p} has no words`);
      const [s, a] = ayah.verse_key.split(":").map(Number) as [number, number];
      starts[p - 1] = q.first(s, a) + ayah.words.find((w) => w.position > 0)!.position - 1;
    }
    return starts;
  })().catch((error) => {
    pages = null;
    throw error;
  });
  return pages;
}

/** The printed page a word stands on, 1 to 604. */
export function pageOfWord(starts: Int32Array, w: number): number {
  let lo = 0;
  let hi = 603;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= w) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}
