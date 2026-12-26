/**
 * When are two words of the Quran the same word? As they are said when one reads on, letter by letter with their vowels.
 * What the word beside it brings does not count («مِنْ», «مِنَ ٱلسَّمَآءِ», «مِنۢ بَعْدِ», a letter doubled after a nun), nor
 * how the mushaf spells it («إِبْرَٰهِـۧمَ», «ٱلْمَلَؤُا۟», «رَحْمَتَ»). All else does: «إِن» is not «إِنَّ», nor «رَسُولُ» «رَسُولَ».
 * It is read from the text, for the sounds that the ear goes by do not tell a doubled letter from a single one.
 */
import type { QuranSounds } from "../ear/quran";
import type { Forks } from "../forks";
import { written, type Quran } from "../words";

/** What only some words have: the small signs and letters, and the letters that carry others. */
const RARE = /\u0640|\u0670|[\u06D6-\u06ED]|ى/u;
const plain = (word: string): string =>
  word
    // A letter with a small ring over it is not said: «كَفَرُوا۟», «أُو۟لَـٰٓئِكَ». A sad with a small sin is a sin: «بَصْۜطَةً».
    .replace(/[اوىي]\u06DF/gu, "")
    .replace(/ص([\u064B-\u0652]*)\u06DC/gu, "س$1")
    // Where to stop, how long, how a nun is said.
    .replace(/[\u06D6-\u06DE]|[\u06E0-\u06E4]|[\u06E9-\u06ED]/gu, "")
    // The small letters: at the end they lengthen a pronoun, inside a word they are its own.
    .replace(/[\u06E5\u06E6]$/u, "")
    .replace(/\u06E5/gu, "و")
    .replace(/\u06E6|\u06E7/gu, "ي")
    .replace(/\u06E8/gu, "ن")
    // A hamza on nothing, before its own vowel.
    .replace(/\u0640([\u064B-\u0652]*)\u0654/gu, "ء$1")
    // One alif, small or not, and on a waw or a yeh that is not said.
    .replace(/ى(?=[\u064B-\u0652])/gu, "ي")
    .replace(/[وى]?\u0670/gu, "ا")
    .replace(/\u064Eى/gu, "\u064Eا")
    .replace(/ى/gu, "ي");

/** A written word as it is said, without its last vowel; and that vowel, "" where a letter rests or is long. */
export function saidAs(word: string): [string, string] {
  const bare = word.replace(/\u0653/gu, "");
  const x = (RARE.test(bare) ? plain(bare) : bare)
    .replace(/[أإؤئ]/gu, "ء")
    .replace(/ة/gu, "ت")
    .replace(/\u0640|\u0652/gu, "")
    // An alif that is not said when one reads on, after another letter.
    .replace(/^لء/u, "ٱلء")
    .replace(/(?!^)ٱ/gu, "")
    // The word before it doubled its first letter.
    .replace(/^(.)\u0651/u, "$1");
  return /[\u064E-\u0650]$/u.test(x) ? [x.slice(0, -1), x.slice(-1)] : [x, ""];
}

/** The vowel that a resting letter is given before an alif that is not said: «قُلِ ٱللَّهُ», «هُمُ ٱلَّذِينَ», «مِنَ ٱلسَّمَآءِ». */
const lent = (stem: string, end: string): boolean => end === "\u0650" || (end === "\u064F" ? /(?:[هكت][\u064F\u0650]م|و)$/u.test(stem) : end === "\u064E" && stem.endsWith("مِن"));

export class Alike {
  readonly q: QuranSounds;
  private readonly quran: Pick<Quran, "q" | "text">;
  private readonly forks: Forks;
  /** Every word of the Quran by a number: two words that are the same have the same one, whatever their last vowel. */
  private readonly stem: Int32Array;
  /** Its last vowel; and one that is only lent to it, for that of a resting letter. */
  private readonly end: Uint8Array;
  private readonly places: number[][] = [];

  constructor(quran: Pick<Quran, "q" | "text">, forks: Forks) {
    this.quran = quran;
    this.q = quran.q;
    this.forks = forks;
    const { words } = quran.q;
    this.stem = new Int32Array(words);
    this.end = new Uint8Array(words);
    const known = new Map<string, [number, number, boolean]>();
    const stems = new Map<string, number>();
    /** The words that end in a resting letter somewhere; and where one of them may have been lent its vowel. */
    const rests = new Set<number>();
    const maybe: number[] = [];
    let next = "";
    for (let w = words - 1; w >= 0; w--) {
      const word = this.written(w);
      let x = known.get(word);
      if (!x) {
        const [stem, end] = saidAs(word);
        let n = stems.get(stem);
        if (n === undefined) {
          stems.set(stem, (n = this.places.length));
          this.places.push([]);
        }
        if (!end) rests.add(n);
        known.set(word, (x = [n, end ? end.charCodeAt(0) - 0x64d : 0, lent(stem, end)]));
      }
      this.stem[w] = x[0];
      this.end[w] = x[1];
      if (x[2] && next.startsWith("ٱ")) maybe.push(w);
      this.places[x[0]]!.push(w);
      next = word;
    }
    for (const w of maybe) if (rests.has(this.stem[w]!)) this.end[w] = 0;
    for (const list of this.places) list.reverse();
  }

  written(w: number): string {
    return written(this.quran, w);
  }

  /** Are they the same word? */
  one(a: number, b: number): boolean {
    return this.stem[a] === this.stem[b] && this.end[a] === this.end[b];
  }
  /** And are they written the same too? */
  sameLetters(a: number, b: number): boolean {
    return this.written(a) === this.written(b);
  }
  often(w: number): number {
    return this.forks.often(w);
  }

  /** Every place where these words stand one after the other inside a surah, by the first of them. */
  standing(words: number[]): number[] {
    const { q, places, stem } = this;
    const many = (w: number) => places[stem[w]!]!.length;
    const rare = words.reduce((x, w, i) => (many(w) < many(words[x]!) ? i : x), 0);
    return places[stem[words[rare]!]!]!
      .map((w) => w - rare)
      .filter((at) => at >= 0 && at + words.length <= q.words && words.every((w, i) => this.one(at + i, w)) && q.surahOfAyah(q.ayahOf(at)) === q.surahOfAyah(q.ayahOf(at + words.length - 1)));
  }
}
