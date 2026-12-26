/**
 * What people say around their recitation: the isti'adha, the basmala, and «صدق الله
 * العظيم». None of it tells where they are, and each has a near twin inside the Quran
 * («أعوذ بالله أن أكون من الجاهلين»), so it is set aside before the place is looked for.
 * The words come from the Quran's own file, never typed here.
 */
import { ECHO } from "./sounds";
import { ENDING, GOING, STARTING, type QuranSounds } from "./quran";
import type { Place } from "./atlas";

/** The share of each phrase's sounds that may be heard otherwise: both together, the isti'adha, the basmala, the closing words. */
const NEAR = [0.36, 0.36, 0.33, 0.28];

export class Aside {
  private readonly phrases: Uint8Array[];
  // The same words where they are Quran: hearing only them says nothing about the place.
  private readonly twinFrom: number[];
  private readonly twinTo: number[];
  /** After `in`: a phrase is still being said. */
  still = false;

  constructor(q: QuranSounds) {
    const o = q.words;
    const seek = [o, o + 1, o + 2, o + 3, o + 4];
    const name = [o + 5, o + 6, o + 7, o + 8];
    // «صَدَقَ ٱللَّهُ» of Al Imran 95, and the last word of al-Baqarah 255.
    const t = q.first(3, 95) + 1;
    const end = [t, t + 1, q.after(2, 255) - 1];
    this.phrases = [[...seek, ...name], seek, name, end].map((words) => {
      const out: number[] = [];
      words.forEach((w, i) => {
        const f = w * 4 + (i === words.length - 1 ? ENDING : i === 0 ? STARTING : GOING);
        for (let j = 0; j < q.formLength[f]!; j++) {
          const c = q.sounds[q.formAt[f]! + j]!;
          if (c !== ECHO && out[out.length - 1] !== c) out.push(c);
        }
      });
      return Uint8Array.from(out);
    });
    this.twinFrom = [q.first(16, 98) + 3, q.first(27, 30) + 3, q.first(1, 1)];
    this.twinTo = [q.after(16, 98), q.after(27, 30), q.after(1, 1)];
  }

  /** Is this place hardly more than one of these phrases where the Quran has it? */
  twin(p: Place): boolean {
    return this.twinFrom.some((from, i) => p.from >= from && p.from < this.twinTo[i]! && p.to < this.twinTo[i]! + 4);
  }

  /** How many of these sounds, from the first on, to set aside. */
  in(heard: Uint8Array, n: number): number {
    let from = 0;
    this.still = false;
    for (let again = 0; again < 4 && from < n; again++) {
      let best = from;
      let fits = 1;
      let going = false;
      for (let x = 0; x < this.phrases.length; x++) {
        const p = this.phrases[x]!;
        const m = p.length;
        const z = Math.min(n - from, m + 16);
        let a = new Float64Array(z + 1);
        let b = new Float64Array(z + 1);
        // The end of an earlier word may come before the phrase.
        for (let j = 0; j <= z; j++) a[j] = j <= 10 ? j * 0.3 : 1e6;
        let partly = 1e6;
        let tail = 0;
        for (let i = 1; i <= m; i++) {
          b[0] = i;
          for (let j = 1; j <= z; j++) b[j] = Math.min(a[j - 1]! + (p[i - 1] === heard[from + j - 1] ? 0 : 1), Math.min(a[j]!, b[j - 1]!) + 1);
          if (z === n - from && i < m) partly = Math.min(partly, b[z]! / Math.max(1, Math.min(i, z)));
          const u = a;
          a = b;
          b = u;
          if (i === m - 4) tail = a[z]!;
        }
        let e = 0;
        for (let j = 1; j <= z; j++) if (a[j]! < a[e]!) e = j;
        // Its last sounds are still to come: cut here, and they would be taken for the recitation.
        const cut = e === z && z === n - from && a[z]! - tail >= 2;
        if (cut && a[e]! / m <= NEAR[x]!) going = true;
        const c = a[e]! / m;
        if (!cut && c <= NEAR[x]! && (from + e > best || (from + e === best && c < fits))) {
          best = from + e;
          fits = c;
        }
        if (partly <= NEAR[x]! && n - from >= 3) going = true;
      }
      if (best === from) {
        this.still = going;
        return from;
      }
      from = best;
    }
    return from;
  }
}
