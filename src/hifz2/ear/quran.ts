/**
 * Every word of the Quran with its sounds in four forms: going on, starting a
 * breath, ending one, alone. Made by code from the app's own tajweed data
 * (tools/scripts/hifz2/words.mjs), never typed. How a word is written is not here:
 * the app shows one text, Tanzil's (src/hifz2/words.ts).
 */
import { line } from "./sounds";

export const GOING = 0;
export const STARTING = 1;
export const ENDING = 2;
export const ALONE = 3;

/** After the Quran's words come the opening: five of the isti'adha and four of the basmala. */
export const ISTIADHA = 5;
export const BASMALA = 4;

export class QuranSounds {
  /** How many words, and how many after them belong to the opening. */
  readonly words: number;
  readonly opening: number;
  readonly sounds: Uint8Array;
  readonly formAt: Int32Array;
  readonly formLength: Uint8Array;
  /** The first word of each ayah (6,237 entries), and the first ayah of each surah (115). */
  readonly ayahAt: Int32Array;
  readonly surahAt: Int32Array;
  private readonly ayahOfWord: Int32Array;

  constructor(b: Uint8Array) {
    if (b[0] !== 65 || b[1] !== 84 || b[2] !== 72 || b[3] !== 50) throw new Error("not the Quran's sound file");
    const u16 = (p: number) => b[p]! | (b[p + 1]! << 8);
    let p = 4;
    this.words = u16(p) | (u16(p + 2) << 16);
    p += 4;
    this.opening = u16(p);
    p += 2;
    this.surahAt = new Int32Array(115);
    for (let s = 0; s < 114; s++, p += 2) this.surahAt[s + 1] = this.surahAt[s]! + u16(p);
    const ayahs = this.surahAt[114]!;
    this.ayahAt = new Int32Array(ayahs + 1);
    for (let a = 0; a < ayahs; a++, p += 2) this.ayahAt[a + 1] = this.ayahAt[a]! + u16(p);
    if (this.ayahAt[ayahs] !== this.words) throw new Error("the Quran's sound file: words do not add up");
    const all = this.words + this.opening;
    this.ayahOfWord = new Int32Array(this.words);
    for (let a = 0; a < ayahs; a++) this.ayahOfWord.fill(a, this.ayahAt[a]!, this.ayahAt[a + 1]!);
    this.formAt = new Int32Array(all * 4);
    this.formLength = new Uint8Array(all * 4);
    // Sounds are read in place: a form is a stretch of the file itself.
    for (let w = 0; w < all; w++) {
      const same = b[p++]!;
      for (let v = 0; v < 4; v++) {
        const j = v === 0 ? 0 : (same >> ((v - 1) * 2)) & 3;
        if (j > 0) {
          this.formAt[w * 4 + v] = this.formAt[w * 4 + j - 1]!;
          this.formLength[w * 4 + v] = this.formLength[w * 4 + j - 1]!;
        } else {
          const n = b[p++]!;
          this.formAt[w * 4 + v] = p;
          this.formLength[w * 4 + v] = n;
          p += n;
        }
      }
    }
    this.sounds = b;
  }

  /** The ayah's place in the mushaf, 0 … 6235. */
  ayahOf(w: number): number {
    return this.ayahOfWord[w]!;
  }
  surahOfAyah(a: number): number {
    let s = 0;
    while (this.surahAt[s + 1]! <= a) s++;
    return s + 1;
  }
  /** The first word of ayah `a` of surah `s`, both counted from 1. */
  first(s: number, a: number): number {
    return this.ayahAt[this.surahAt[s - 1]! + a - 1]!;
  }
  /** One past its last word. */
  after(s: number, a: number): number {
    return this.ayahAt[this.surahAt[s - 1]! + a]!;
  }
  opensAyah(w: number): boolean {
    return w >= 0 && w < this.words && this.ayahAt[this.ayahOfWord[w]!] === w;
  }
  endsAyah(w: number): boolean {
    return w < this.words && this.ayahAt[this.ayahOfWord[w]! + 1] === w + 1;
  }
  /** [surah, ayah, word], all from 1. */
  ref(w: number): [number, number, number] {
    const a = this.ayahOfWord[w]!;
    const s = this.surahOfAyah(a);
    return [s, a - this.surahAt[s - 1]! + 1, w - this.ayahAt[a]! + 1];
  }
  /** "2:58:3" for a word, or "opening:1". */
  key(w: number): string {
    return w >= this.words ? `opening:${w - this.words + 1}` : this.ref(w).join(":");
  }
  form(w: number, v: number): string {
    return line(this.sounds, this.formAt[w * 4 + v]!, this.formLength[w * 4 + v]!);
  }
}
