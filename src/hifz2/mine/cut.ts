/**
 * From a sitting's sound to a page as one would keep it: its words one after the other, each as it is, without the slip
 * that was put right, the knock, and the long silence while a word was looked for. What was said in one breath stays as
 * it was, and so does going back a few words after a breath: that belongs to reciting.
 *
 * Whole ayahs only, and never across a page. Rules only: the same sitting always gives the same pieces.
 */
import { MISSED, SAID, VAGUE, WAS_MENDED, type Recited, type Walk } from "../ear/listener";
import { BASMALA, ISTIADHA, type QuranSounds } from "../ear/quran";
import type { Mark } from "../record";
import { pageOfWord } from "../words";

/** Words [from, to) of one page, whole ayahs, and the entries of the walk that say them: [first, last], one part after the other. */
export type Piece = {
  page: number;
  from: number;
  to: number;
  walk: Walk;
  parts: Array<[number, number]>;
  /** How far it is from a recitation without a word of help; 0 is that. By ayah, from the piece's first. */
  dear: number[];
  /** How often the reciter was helped in it. */
  helps: number;
};

/** What it costs: a word given, an alert, a pause, a word not heard well, and a place where the sound was joined. */
const DEAR: Partial<Record<Mark["kind"], number>> = { opened: 6, alert: 4, pause: 1.5, vague: 2, aside: 1 };
const JOINED = 1;

/**
 * Of the ways through the walk: a cut; each side of it where there was no breath, but the middle of the voice; a word more,
 * a word said again, one that is not known to be right, a surah begun without its basmala.
 */
const CUT = 1.5;
const ROUGH = 1.5;
const STEP = 0.02;
const AGAIN = 0.05;
const UNSURE = 0.3;
const BARE = 1;

/** A stretch of the sitting: how each of its words stands in the end. */
type Standing = {
  /** Said, and as it is as far as anybody knows. */
  good: (w: number) => boolean;
  /** Said, as the listener found out later, or as the person says: it does not stand in the walk. */
  unseen: (w: number) => boolean;
  /** May this entry be kept, and at what cost? */
  entry: (i: number) => number;
};

const slips = (marks: Mark[]): Set<number> => new Set(marks.flatMap((m) => (m.kind === "alert" || m.kind === "opened" ? m.words : [])));

/** `told` are the marks as they were at first: what is not among `marks` any more, the person said rightly, as they say. */
function standing(r: Recited, walk: Walk, marks: Mark[], told: Mark[]): Standing {
  const spoken = slips(marks);
  const once = slips(told);
  const state = new Map<number, number>();
  r.words.forEach((w, i) => state.set(w, r.state[i]!));
  const entries = new Map<number, number[]>();
  walk.word.forEach((w, i) => entries.set(w, [...(entries.get(w) ?? []), i]));
  const right = (w: number) => (entries.get(w) ?? []).some((i) => walk.verdict[i] === 1);
  const good = (w: number) => {
    const s = state.get(w);
    if (!s || spoken.has(w)) return s === WAS_MENDED || s === SAID;
    // Of a word that was not heard well, and does not stand in the walk either, nobody knows that it was said.
    return s === MISSED ? once.has(w) : s !== VAGUE || entries.has(w);
  };
  return {
    good,
    unseen: (w) => good(w) && !entries.has(w),
    entry: (i) => {
      const w = walk.word[i]!;
      const v = walk.verdict[i]!;
      if (v === 1) return 0;
      if (v === 0) return UNSURE / 3;
      return right(w) || state.get(w) === WAS_MENDED ? Infinity : UNSURE;
    },
  };
}

/** The way through the walk that says words [from, to) one after the other: with the fewest cuts, and then the shortest; of two alike, the later. */
function through(q: QuranSounds, walk: Walk, from: number, to: number, s: Standing, x: Sense): Array<[number, number]> | null {
  const { word } = walk;
  const n = word.length;
  const opens = q.words + ISTIADHA;
  const isBasmala = (w: number) => w >= opens && w < opens + BASMALA;
  const cost = new Float64Array(n).fill(Infinity);
  /** Where the way came from: the entry before it, another one (a cut), or -1 where it begins. */
  const came = new Int32Array(n).fill(-1);
  /** The furthest word said on it. */
  const top = new Int32Array(n);
  /** By word: the entry with the best way up to it, and what it costs to leave there. */
  const ends = new Map<number, number>();
  const left = (i: number) => cost[i]! + (x.pausesAfter(i) ? 0 : ROUGH);
  /** Is every word of [a, b) one that was said and does not stand in the walk? */
  const unseen = (a: number, b: number) => {
    for (let w = a; w < b; w++) if (!s.unseen(w)) return false;
    return true;
  };
  const surahs = (w: number) => q.opensAyah(w) && q.ref(w)[1] === 1 && q.ref(w)[0] !== 1 && q.ref(w)[0] !== 9;
  /** How many words of the basmala were said right before entry `i`: its last ones, or all four. */
  const basmalaBefore = (i: number) => {
    let k = 0;
    while (k < BASMALA && i - 1 - k >= 0 && word[i - 1 - k] === opens + BASMALA - 1 - k) k++;
    return k;
  };
  for (let i = 0; i < n; i++) {
    const w = word[i]!;
    const basmala = isBasmala(w);
    if (!basmala && (w < from || w >= to)) continue;
    const own = basmala ? 0 : s.entry(i);
    if (own === Infinity) continue;
    let best = Infinity;
    let at = -1;
    let far = w;
    // It may begin here. A basmala is only ever gone through: whether one opens the first surah is seen from its first word.
    if (!basmala && unseen(from, w)) best = !surahs(from) || basmalaBefore(i) ? 0 : BARE;
    const before = i > 0 ? cost[i - 1]! : Infinity;
    if (before < Infinity) {
      const t = top[i - 1]!;
      const previous = word[i - 1]!;
      // Between two surahs, and nowhere else.
      const goes = basmala ? (isBasmala(previous) ? w === previous + 1 : w === opens && t + 1 < to && surahs(t + 1)) : w <= t + 1 || unseen(t + 1, w);
      const c = before + (basmala || w > t ? 0 : AGAIN) + (!basmala && w === t + 1 && surahs(w) && !isBasmala(previous) ? BARE : 0);
      if (goes && c <= best) {
        best = c;
        at = i - 1;
        far = basmala ? t : Math.max(t, w);
      }
    }
    if (!basmala && w > from) {
      const here = CUT + (x.pausesBefore(i) ? 0 : ROUGH);
      // From the word before it, wherever that was said; the words in between may be some the listener has no moment of.
      for (let k = w - 1; k >= from; k--) {
        const j = ends.get(k);
        if (j !== undefined && j < i - 1 && left(j) + here < best) {
          best = left(j) + here;
          at = j;
          far = Math.max(top[j]!, w);
        }
        if (!s.unseen(k)) break;
      }
    }
    if (best === Infinity) continue;
    cost[i] = best + own + STEP;
    came[i] = at;
    top[i] = far;
    if (!basmala) {
      const had = ends.get(w);
      if (had === undefined || left(i) <= left(had)) ends.set(w, i);
    }
  }
  let last = -1;
  for (let k = to - 1; k >= from; k--) {
    const j = ends.get(k);
    if (j !== undefined && (last < 0 || cost[j]! < cost[last]!)) last = j;
    if (!s.unseen(k)) break;
  }
  if (last < 0) return null;
  const parts: Array<[number, number]> = [[last, last]];
  for (let i = last; came[i]! >= 0; i = came[i]!) {
    if (came[i] === i - 1) parts[0]![0] = i - 1;
    else parts.unshift([came[i]!, came[i]!]);
  }
  if (surahs(from)) parts[0]![0] -= basmalaBefore(parts[0]![0]);
  return parts;
}

/** What a sitting has for the mushaf in one's own voice: of each page it touched, the ayahs that were said as they are. `loud`: how loud its frames were (tape.ts). */
export function pieces(q: QuranSounds, pages: Int32Array, recited: Recited[], marks: Mark[], loud: Float32Array, told = marks): Piece[] {
  const out: Piece[] = [];
  for (const r of recited) {
    const { walk } = r;
    if (!walk?.word.length || !r.words.length) continue;
    const s = standing(r, walk, marks, told);
    const x = new Sense(walk, loud, 0, walk.word.length - 1);
    // The words of a passage may lie apart: each run of them by itself.
    for (let i = 0; i < r.words.length; ) {
      let k = i + 1;
      while (k < r.words.length && r.words[k] === r.words[k - 1]! + 1) k++;
      const [a, z] = [r.words[i]!, r.words[k - 1]! + 1];
      i = k;
      if (z > q.words) continue;
      let run = -1;
      for (let id = q.ayahOf(a); id <= q.ayahOf(z - 1) + 1; id++) {
        const [first, next] = id < q.ayahAt.length - 1 ? [q.ayahAt[id]!, q.ayahAt[id + 1]!] : [q.words, q.words];
        const whole = first >= a && next <= z && next > first && Array.from({ length: next - first }, (_, j) => first + j).every(s.good);
        const turns = run >= 0 && (first >= q.words || pageOfWord(pages, first) !== pageOfWord(pages, run));
        if (run >= 0 && (!whole || turns)) {
          out.push(...said(q, pageOfWord(pages, run), run, first, walk, s, x, marks));
          run = -1;
        }
        if (whole && run < 0) run = first;
      }
    }
  }
  return out;
}

/** These ayahs in one piece; or, if no way leads through all of them, in as few as there are. */
function said(q: QuranSounds, page: number, from: number, to: number, walk: Walk, s: Standing, x: Sense, marks: Mark[]): Piece[] {
  const parts = through(q, walk, from, to, s, x);
  const made = (z: number, way: Array<[number, number]>): Piece => ({ page, from, to: z, walk, parts: way, dear: dearness(q, from, z, walk, way, marks), helps: helpsIn(marks, from, z) });
  if (parts) return [made(to, parts)];
  const ids = [q.ayahOf(from), q.ayahOf(to - 1) + 1];
  if (ids[1]! - ids[0]! < 2) return [];
  // Said in another order: the longest run from here that holds, and then the rest.
  for (let id = ids[1]! - 1; id > ids[0]!; id--) {
    const cut = q.ayahAt[id]!;
    const head = through(q, walk, from, cut, s, x);
    if (head) return [made(cut, head), ...said(q, page, cut, to, walk, s, x, marks)];
  }
  return said(q, page, q.ayahAt[ids[0]! + 1]!, to, walk, s, x, marks);
}

const helpsIn = (marks: Mark[], from: number, to: number): number => marks.filter((m) => (m.kind === "alert" || m.kind === "opened") && m.words.some((w) => w >= from && w < to)).length;

function dearness(q: QuranSounds, from: number, to: number, walk: Walk, parts: Array<[number, number]>, marks: Mark[]): number[] {
  const base = q.ayahOf(from);
  const out = Array<number>(q.ayahOf(to - 1) + 1 - base).fill(0);
  for (const m of marks) {
    const w = m.words.find((x) => x >= from && x < to);
    if (w !== undefined) out[q.ayahOf(w) - base]! += DEAR[m.kind] ?? 0;
  }
  for (const [first] of parts.slice(1)) out[q.ayahOf(Math.min(to - 1, Math.max(from, walk.word[first]!))) - base]! += JOINED;
  return out;
}

// ——— From words to sound ———

/** So long is silence, and not the closing of a letter (frames). */
const SILENT = 15;
/** So much of it before a word, and one may join there without its being heard. */
const BREATH = 6;
/** A breath kept before the voice, and after it. */
const LEAD = 10;
const TAIL = 14;
/** A silence longer than this was no breath, but the search for a word; and what stays of it, after the voice and before it. */
const LONG = 120;
const STAYS: [number, number] = [35, 25];
/** The listener knows a word a little after it began: so far back the voice may have begun. */
const BACK = 20;

const share = (sorted: Float32Array, p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;

/** Where the voice is, and where it rests, around the entries of a walk. What is quiet is measured in the entries [first, last] themselves. */
export class Sense {
  readonly room: number;
  readonly voice: number;
  private readonly quiet: number;
  private readonly time: Int32Array;
  private readonly loud: Float32Array;
  private readonly end: number;

  constructor(walk: Walk, loud: Float32Array, first: number, last: number) {
    this.time = walk.time;
    this.loud = loud;
    this.end = loud.length;
    const sorted = loud.slice(Math.max(0, walk.time[first]! - LEAD), Math.max(1, walk.time[last]! + 25)).sort();
    this.room = sorted.length ? share(sorted, 0.05) : -100;
    this.voice = sorted.length ? share(sorted, 0.9) : 0;
    this.quiet = this.room + 0.3 * (this.voice - this.room);
  }

  private level(f: number): number {
    const { loud, end } = this;
    return f < 0 || f >= end ? -100 : (loud[Math.max(0, f - 1)]! + loud[f]! + loud[Math.min(end - 1, f + 1)]!) / 3;
  }
  private still(f: number): boolean {
    return this.level(f) < this.quiet;
  }
  /** The quietest moment around a word that follows the one before it without a breath. */
  private seam(t: number): number {
    let best = Math.min(t, this.end);
    for (let f = Math.max(0, t - 10); f <= Math.min(this.end - 1, t + 1); f++) if (this.level(f) < this.level(best)) best = f;
    return best;
  }
  private next(i: number): number {
    return Math.min(this.end, i + 1 < this.time.length ? this.time[i + 1]! : Infinity);
  }
  /**
   * Where the voice begins that says entry `i`, or -1 if it was there already. The listener may tell of a word while it
   * is still silent, seconds before it is said: then the voice is looked for after that.
   */
  onset(i: number): number {
    const t = Math.min(this.end - 1, this.time[i]!);
    if (this.still(t)) {
      for (let f = t; f < this.next(i) - 1; f++) if (!this.still(f) && !this.still(f + 1)) return f;
      return t;
    }
    const least = Math.max(0, t - BACK, i > 0 ? this.time[i - 1]! + 3 : 0);
    for (let f = t; f >= least; f--) if (this.still(f)) return f + 1;
    return -1;
  }
  /** The voice after entry `i`: the first frame of the silence that follows it, or -1 when it goes straight on to the next word. */
  over(i: number): number {
    const { time, end } = this;
    const next = i + 1 < time.length ? time[i + 1]! : Infinity;
    let n = 0;
    for (let f = Math.max(time[i]!, this.onset(i)) + 6; f < Math.min(end, next); f++) {
      n = this.still(f) ? n + 1 : 0;
      if (n >= SILENT) return f - n + 1;
    }
    return n > 3 || next > end ? Math.min(end, next) - n : -1;
  }
  pausesBefore(i: number): boolean {
    const o = this.onset(i);
    if (o < 0) return false;
    for (let f = o - 1; f >= o - BREATH; f--) if (!this.still(f)) return false;
    return true;
  }
  pausesAfter(i: number): boolean {
    return this.over(i) >= 0;
  }
  /** When entry `i` is said, for whoever follows with their eyes. */
  said(i: number): number {
    return Math.max(this.time[i]!, this.onset(i) - 2);
  }
  /** Where to begin with entry `i`, and where to end after it. */
  begins(i: number): number {
    const o = this.onset(i);
    if (o < 0) return this.seam(this.time[i]!);
    // The voice itself, and a breath before it.
    let f = o;
    while (f > 0 && o - f < LEAD && this.still(f - 1)) f--;
    return f;
  }
  ends(i: number): number {
    const next = i + 1 < this.time.length ? this.time[i + 1]! : Infinity;
    const v = this.over(i);
    if (v < 0) return this.seam(next);
    let f = v;
    while (f < this.end && f < next && f - v < TAIL && this.still(f)) f++;
    return f;
  }
  /** A word was looked for between entry `i` and the next: what of that silence goes, [from, to). */
  search(i: number): [number, number] | null {
    const { time } = this;
    const v = this.over(i);
    if (v < 0 || time[i + 1]! - v <= LONG) return null;
    const o = this.onset(i + 1);
    const again = (o < 0 ? time[i + 1]! : o) - STAYS[1];
    return again - v > STAYS[0] ? [v + STAYS[0], again] : null;
  }
}

export type Cut = {
  /** Frames [from, to) of the sitting, one after the other. */
  parts: Array<[number, number]>;
  /** Each word as it is said in it, also twice, and the frame of the whole at which it begins. */
  word: Int32Array;
  at: Int32Array;
  /** How loud the voice is, and what is there when it is silent (dB). */
  voice: number;
  room: number;
};

/** Where exactly a piece is in the sitting. */
export function cutOf(p: Piece, loud: Float32Array): Cut {
  const { word } = p.walk;
  const x = new Sense(p.walk, loud, p.parts[0]![0], p.parts.at(-1)![1]);
  const parts: Array<[number, number]> = [];
  const words: number[] = [];
  const at: number[] = [];
  let had = 0;
  for (const [first, last] of p.parts) {
    let from = x.begins(first);
    const close = (to: number) => {
      parts.push([from, Math.max(from + 1, to)]);
      had += Math.max(1, to - from);
    };
    for (let i = first; i <= last; i++) {
      words.push(word[i]!);
      at.push(had + Math.max(0, x.said(i) - from));
      const gone = i < last ? x.search(i) : null;
      if (!gone) continue;
      close(gone[0]);
      from = gone[1];
    }
    close(Math.min(loud.length, x.ends(last)));
  }
  return { parts, word: Int32Array.from(words), at: Int32Array.from(at), voice: x.voice, room: x.room };
}

/** Where the sound is joined it falls and rises within so many samples: no click. */
const EDGE = 160;
/** How loud every page is to be (dB, its loud moments), and how much may be given to a quiet one. */
const LOUD = -18;
const MOST = 20;

/** So many samples are worked on at once: a page of the app is being used meanwhile, and must not stand still. */
const BITE = 160_000;
const breath = () => new Promise<void>((r) => setTimeout(r, 0));

/** The piece's sound, between -1 and 1. `sound` are its parts, as they were taken in. */
export async function join(cut: Cut, sound: Int16Array[]): Promise<Float32Array<ArrayBuffer>> {
  const out = new Float32Array(sound.reduce((n, x) => n + x.length, 0));
  let peak = 0;
  for (const x of sound) {
    for (let i = 0; i < x.length; i++) {
      if (i % BITE === BITE - 1) await breath();
      peak = Math.max(peak, Math.abs(x[i]!));
    }
  }
  const gain = Math.min(10 ** (Math.min(MOST, LOUD - cut.voice) / 20), peak ? (0.95 * 32768) / peak : 1);
  let k = 0;
  for (const x of sound) {
    const n = x.length;
    for (let i = 0; i < n; i++) {
      if (i % BITE === BITE - 1) await breath();
      out[k++] = (x[i]! / 32768) * gain * Math.min(1, (i + 1) / EDGE, (n - i) / EDGE);
    }
  }
  return out;
}

/** Words of a piece that were not heard well: whoever listens may hear for themself. */
export const vagueIn = (r: Recited[], from: number, to: number): number[] => r.flatMap((x) => [...x.words].filter((w, i) => x.state[i] === VAGUE && w >= from && w < to));
