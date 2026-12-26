/**
 * How strongly a word's sounds speak against it. A sound counts only when another
 * was clearly heard in its place, and then by two questions. How often does that
 * happen to people who recite rightly? Many say غ near خ, nobody says ر as س. And
 * would it make another word of the Quran? Memory slips from «فكلوا» to «وكلوا»;
 * «يوميذ» for «يومئذ» is only a way of speaking. While someone recites, their own way
 * of speaking is learned too.
 */
import { CLASSES as C, HIDDEN_NOON, kind, letter, LETTER, LONG, MARK, soundOf, TURNED_NOON, VOWEL } from "./sounds";
import type { Heard } from "./judge";
import type { QuranSounds } from "./quran";

/** What was wrong with a word. */
export const SKIPPED = 1;
export const ANOTHER = 2;
export const LETTER_CHANGED = 3;
export const VOWEL_CHANGED = 4;

export type Finding = {
  reason: number;
  sound: number;
  heard: number;
  weight: number;
  /** Every sound that was heard as another, and as what. */
  sounds: number[];
  heards: number[];
  /** Does what was heard make another word of the Quran? */
  word: boolean;
  /** The word's sounds as they were said. */
  as: number[];
};

/** What each kind of change costs before it counts: how unlikely it is even in a slip (natural log). */
const PRIOR = { usual: 1.2, word: 2, vowel: 3, alike: 4.5, noWord: 5.5, more: 3, most: 8, opening: 3 };
/** For what memory swaps most, how faintly the right sound may still have been heard (natural log). */
const SOFTLY = 3.5;

const WAW = soundOf("و");
const FA = soundOf("ف");
const YA = soundOf("ي");
const TA = soundOf("ت");
const NOON = soundOf("ن");
const HAMZA = soundOf("ء");
const HA = soundOf("ه");
const KAF = soundOf("ك");
const FATHA = soundOf("َ");
const DAMMA = soundOf("ُ");

/** Letters that one ear takes for another, and that people of different countries say in each other's place. */
const ALIKE = ["تطدض", "سصزث", "ذظزضدث", "هحخ", "هفثذ", "ءعه", "كق", "غخحع", "منں۾", "بم", "نل"];
const NEAR = new Uint8Array(C * C);
for (const g of ALIKE) for (const a of g) for (const b of g) NEAR[soundOf(a) * C + soundOf(b)] = 1;
const alike = (a: number, b: number) => a === b || NEAR[a * C + b] === 1;

const verb = (s: number) => s === YA || s === TA || s === NOON || s === HAMZA;

/** What memory swaps most: a joining و and ف, a verb's opening letter, «هم» and «كم». */
function usual(h: Heard[], i: number): boolean {
  const c = h[i]!.sound;
  const o = h[i]!.other;
  const n = h.length;
  if (i === 0 && (c === WAW || c === FA) && (o === WAW || o === FA)) return true;
  if (i < 4 && verb(c) && verb(o) && i + 1 < n && (h[i + 1]!.sound === FATHA || h[i + 1]!.sound === DAMMA)) return true;
  return i >= n - 5 && i > 1 && ((c === HA && o === KAF) || (c === KAF && o === HA));
}

/** Is the other sound only a neighbour of this one, heard early or late? Never past an edge that was clearly heard. */
function leaks(h: Heard[], i: number, before: number[] | null, after: number[] | null): boolean {
  const o = h[i]!.other;
  const n = h.length;
  if (before) for (let j = 0; j < before.length && i + j < 2; j++) if (before[j] === o && !(i > 0 && h[0]!.sure > -3)) return true;
  if (after) for (let j = 0; j < after.length && n - 1 - i + j < 2; j++) if (after[j] === o && !(i < n - 1 && h[n - 1]!.sure > -3)) return true;
  for (let d = -1; d <= 1; d += 2) {
    for (let j = i + d, k = 0; k < 3 && j >= 0 && j < n; j += d, k++) {
      if (h[j]!.sound === o) return true;
      if (h[j]!.sure > -3) break;
    }
  }
  return false;
}

const bits = (x: number) => {
  let n = 0;
  for (; x; x &= x - 1) n++;
  return n;
};

/**
 * A word by its sounds, to look it up. Two words are the same when only what the
 * next word decides is different: a long vowel dropped at the end, or how a noon is said.
 */
export function canon(b: ArrayLike<number>, from: number, n: number): string {
  if (n > 4 && kind(b[from + n - 1]!) === LONG) n--;
  let s = "";
  for (let i = 0; i < n; i++) {
    let c = b[from + i]!;
    if (kind(c) === MARK) continue;
    if (c === HIDDEN_NOON || c === TURNED_NOON) c = NOON;
    s += String.fromCharCode(c + 32);
  }
  return s;
}

/** The sounds of a word in whose place another was clearly heard. */
type Changed = { at: number[]; bad: number; letters: number };

export class Evidence {
  /** For how many right people's sounds, and in how many another was clearly heard: by at least 4, 8 and 12 (natural log). */
  private readonly said: Float32Array;
  private readonly took: Array<Float32Array | undefined>;
  private readonly words: Set<string>;
  private readonly mySaid = new Float32Array(C);
  private readonly mine = new Float32Array(C * C);
  /** How surely the other sound must have been heard (natural log): more surely where the room is not quiet. */
  other = -2.5;

  private constructor(said: Float32Array, took: Array<Float32Array | undefined>, words: Set<string>) {
    this.said = said;
    this.took = took;
    this.words = words;
  }

  /** From lines of "sound count" and "sound sound n4 n8 n12", by class number. */
  static read(table: string, quran: QuranSounds): Evidence {
    const said = new Float32Array(C);
    const took: Array<Float32Array | undefined> = new Array(C * C);
    for (const l of table.split("\n")) {
      const f = l.trim().split(" ").map(Number);
      if (f.length === 2) said[f[0]!] = f[1]!;
      else if (f.length === 5) took[f[0]! * C + f[1]!] = new Float32Array([f[2]!, f[3]!, f[4]!]);
    }
    // Every word of the Quran as it sounds, in all its forms.
    const words = new Set<string>();
    let last = -1;
    for (let i = 0; i < quran.words * 4; i++) {
      if (quran.formAt[i] === last) continue;
      last = quran.formAt[i]!;
      words.add(canon(quran.sounds, last, quran.formLength[i]!));
    }
    return new Evidence(said, took, words);
  }

  /** The same table, for a new reciter; with what an earlier sitting learned of how they speak, when there is any. */
  fresh(habits?: Habits | null): Evidence {
    const e = new Evidence(this.said, this.took, this.words);
    if (habits) {
      // They may have come from another device of theirs: a place in the table is a whole number, whatever stands there.
      for (const [c, n] of habits.said) if (c > 0 && c < C) e.mySaid[c | 0] = n;
      for (const [c, o, n] of habits.took) if (c > 0 && c < C && o > 0 && o < C) e.mine[(c | 0) * C + (o | 0)] = n;
    }
    return e;
  }

  private has(b: ArrayLike<number>, from: number, to: number): boolean {
    return this.words.has(canon(b, from, to - from));
  }

  /** Is what was heard, just as it was heard, a word of the Quran, or two? «قرية» for «قرن» is not one letter changed. */
  private real(g: Uint8Array | null, h: Heard[], z: Changed, before: number[] | null, after: number[] | null): boolean {
    if (!g) return false;
    for (const i of z.at) if (!g.includes(h[i]!.other)) return false;
    for (let i = 0; i <= 2 && i < g.length; i++) {
      if (i > 0 && !before?.includes(g[i - 1]!)) break;
      for (let j = 0; j <= 2; j++) {
        const end = g.length - j;
        if (end - i < 4 || (j > 0 && !after?.includes(g[end]!))) break;
        if (this.has(g, i, end)) return true;
        for (let k = i + 4; k <= end - 4; k++) if (this.has(g, i, k) && this.has(g, k, end)) return true;
      }
    }
    return false;
  }

  /** How rarely someone who recites rightly makes `c` sound like `o` by `gap` (natural log, positive). */
  private rarity(c: number, o: number, gap: number, isUsual: boolean): number {
    // How often at all; then, of those, how many so strongly. A pair often heard faintly may one day be heard strongly.
    // What memory swaps is not counted: whoever did it in the recordings was not mispronouncing, and no ear confuses و with ف.
    const t = isUsual ? undefined : this.took[c * C + o];
    const n4 = t ? t[0]! : 0;
    const n8 = t ? t[1]! : 0;
    const n12 = t ? t[2]! : 0;
    let p = (n4 + 0.6) / (this.said[c]! + 300);
    if (gap >= 8) p *= (n8 + 3 * 0.45) / (n4 + 3);
    if (gap >= 12) p *= (n12 + 3 * 0.4) / (n8 + 3);
    // The reciter's own habit: after hearing it from them often enough, it says nothing.
    if (this.mySaid[c]! > 0) p = (p * 200 + this.mine[c * C + o]!) / (200 + this.mySaid[c]!);
    return -Math.log(p);
  }

  private clear(x: Heard, least: number): boolean {
    return x.other > 0 && x.sure < -least && Math.fround(x.otherSure - x.sure) > least - 1 && x.otherSure > this.other;
  }

  private changed(h: Heard[], before: number[] | null, after: number[] | null): Changed {
    const n = h.length;
    const o: Changed = { at: [], bad: 0, letters: 0 };
    let last = -1;
    for (let i = 0; i < n; i++) {
      const x = h[i]!;
      const c = x.sound;
      const y = x.other;
      const k = kind(c);
      if (letter(c)) o.letters++;
      // Not a ه heard as ك: the model does that by itself.
      const least = usual(h, i) && !(c === HA && y === KAF) ? SOFTLY : 5;
      if (!this.clear(x, least) || k === MARK || c === HIDDEN_NOON || c === TURNED_NOON || leaks(h, i, before, after)) {
        last = -1;
        continue;
      }
      // A vowel is only ever mistaken for another vowel; a length says nothing.
      if (k === LONG || (k === VOWEL && kind(y) !== VOWEL)) continue;
      if (k === LETTER && (kind(y) !== LETTER || y === HIDDEN_NOON || y === TURNED_NOON)) continue;
      // One foreign sound over two of ours is one event.
      if (y === last) continue;
      last = y;
      // The last vowel says nothing by itself: people stop as they like.
      if (k === VOWEL && i === n - 1 && o.at.length === 0) continue;
      if (k === LETTER) o.bad++;
      o.at.push(i);
    }
    return o;
  }

  /** Weigh a word. `before` and `after` are the sounds next to it, which may leak into its edges. Null when nothing speaks against it. */
  weigh(h: Heard[], heard: Uint8Array | null, before: number[] | null, after: number[] | null, opensAyah: boolean, need: number): Finding | null {
    const z = this.changed(h, before, after);
    const at = z.at;
    const m = at.length;
    if (m === 0) return null;
    let made = m <= 5 ? this.another(h, at) : 0;
    if (bits(made) < m && m < 30 && this.real(heard, h, z, before, after)) made = 2 ** m - 1;
    let sum = 0;
    let most = 0;
    let which = -1;
    let strange = false;
    for (let j = 0; j < m; j++) {
      const i = at[j]!;
      const c = h[i]!.sound;
      const o = h[i]!.other;
      const vowel = kind(c) === VOWEL;
      const word = ((made >> j) & 1) === 1;
      const near = alike(c, o);
      const often = usual(h, i);
      const cost = vowel ? (word ? PRIOR.word : PRIOR.vowel) : near ? PRIOR.alike : !word ? (strange ? PRIOR.more : PRIOR.noWord) : often ? PRIOR.usual : PRIOR.word;
      let e = this.rarity(c, o, Math.fround(h[i]!.otherSure - h[i]!.sure), often) - cost;
      if (opensAyah && i === 0) e -= PRIOR.opening;
      e = Math.min(PRIOR.most, e);
      if (e <= 0) continue;
      // That a word was said which is not in the Quran at all is unlikely once, not once for each of its letters.
      if (!vowel && !word && !near) strange = true;
      sum += e;
      if (e > most) {
        most = e;
        which = i;
      }
    }
    if (which < 0 || sum < need) return null;
    const sound = h[which]!.sound;
    return {
      weight: sum,
      sound,
      heard: h[which]!.other,
      word: made !== 0,
      sounds: at.map((i) => h[i]!.sound),
      heards: at.map((i) => h[i]!.other),
      as: h.map((x, i) => (at.includes(i) ? x.other : x.sound)),
      reason: z.bad >= 2 && 2 * z.bad >= z.letters ? ANOTHER : kind(sound) === VOWEL ? VOWEL_CHANGED : LETTER_CHANGED,
    };
  }

  /** Which of the changed sounds, taken as they were heard, make another word of the Quran? The largest such set, as bits. */
  private another(h: Heard[], at: number[]): number {
    let best = 0;
    for (let set = 1; set < 1 << at.length; set++) {
      if (bits(set) <= bits(best)) continue;
      const w = h.map((x) => x.sound);
      at.forEach((i, j) => {
        if ((set >> j) & 1) w[i] = h[i]!.other;
      });
      if (this.has(w, 0, w.length)) best = set;
    }
    return best;
  }

  /** Learn how this reciter speaks: from what makes no word of the Quran at once, and only slowly from what does. */
  learn(h: Heard[], before: number[] | null, after: number[] | null): void {
    for (const x of h) this.mySaid[x.sound] = this.mySaid[x.sound]! + 1;
    const z = this.changed(h, before, after);
    if (z.at.length === 0) return;
    const made = z.at.length <= 5 ? this.another(h, z.at) : 0;
    z.at.forEach((i, j) => {
      const k = h[i]!.sound * C + h[i]!.other;
      this.mine[k] = this.mine[k]! + ((made >> j) & 1 ? Math.fround(0.1) : 1);
    });
  }

  /** They say themselves that this is how they say that sound (as much as `learned` in record.ts keeps of it for later). */
  believe(sound: number, heard: number): void {
    if (!(sound > 0 && sound < C && heard > 0 && heard < C)) return;
    const c = sound | 0;
    const k = c * C + (heard | 0);
    this.mySaid[c] = Math.min(300, this.mySaid[c]! + 30);
    this.mine[k] = Math.min(250, this.mine[k]! + 25);
  }
}

/** Does the second hearing of a word tell what the first told? If not, it was not clear. */
export function agree(a: Finding | null, b: Finding | null): boolean {
  if (!a || !b) return false;
  if (a.reason === ANOTHER && b.reason === ANOTHER) return true;
  // What was said instead may be heard otherwise the second time; that the right sound was not there is what counts.
  return b.sounds.includes(a.sound);
}

/** How one person speaks, kept from what they told us («قلتُها صحيحة»): [sound, times] and [sound, heard as, times]. */
export type Habits = { said: Array<[number, number]>; took: Array<[number, number, number]> };
