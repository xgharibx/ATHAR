/** One unbroken recitation: a part of the road and everything known of it. */
import { BASMALA, ISTIADHA, type QuranSounds } from "./quran";
import type { Finding } from "./evidence";
import type { Follower } from "./follower";
import type { Heard } from "./judge";

/** The first nine slots of every stretch are the opening (isti'adha and basmala), which may be left out. */
export const OPENING = ISTIADHA + BASMALA;
/** Words the follower sees behind the reciter and ahead of him. */
const BEHIND = 260;
const AHEAD = 380;

/** The mushaf as one road, with the basmala between surahs. */
export class Road {
  readonly quran: QuranSounds;
  readonly words: Int32Array;
  readonly free: Uint8Array;
  /** Where each word stands on it. */
  readonly placeOf: Int32Array;

  constructor(quran: QuranSounds) {
    this.quran = quran;
    const n = quran.words + 112 * BASMALA;
    this.words = new Int32Array(n);
    this.free = new Uint8Array(n);
    this.placeOf = new Int32Array(quran.words);
    let p = 0;
    for (let w = 0; w < quran.words; w++) {
      if (quran.opensAyah(w)) {
        const a = quran.ayahOf(w);
        const su = quran.surahOfAyah(a);
        if (quran.surahAt[su - 1] === a && su !== 1 && su !== 9) {
          for (let b = 0; b < BASMALA; b++) {
            this.words[p] = quran.words + ISTIADHA + b;
            this.free[p++] = 1;
          }
        }
      }
      this.placeOf[w] = p;
      this.words[p++] = w;
    }
  }
}

function grown(a: Int32Array): Int32Array<ArrayBuffer> {
  const b = new Int32Array(a.length * 2);
  b.set(a);
  return b;
}

export class Stretch {
  private readonly road: Road;
  /** The words asked for, or null for the mushaf itself from `lo` on. */
  private readonly own: Int32Array | null;
  private readonly lo: number;
  readonly total: number;

  // The walk: one entry for each word begun.
  n = 0;
  slot = new Int32Array(256);
  form = new Int32Array(256);
  time = new Int32Array(256);
  how = new Int32Array(256);
  id = new Int32Array(256);
  /** The furthest slot reached so far, at each entry. */
  far = new Int32Array(256);
  /** How many frames of sound there had been when it was said. */
  sounds = new Int32Array(256);
  /** 0 not judged, 1 right, 1 + reason wrong. */
  verdict = new Int32Array(256);
  finding: Array<Finding | null> = [];
  kept: Array<Heard[] | null> = [];

  // Each slot: how often it was said, and rightly; what was told of it; how long a gap has been waiting.
  readonly said: Uint8Array;
  readonly right: Uint8Array;
  readonly told: Uint8Array;
  readonly held: Uint8Array;
  readonly cleared: Uint8Array;
  readonly mended: Uint8Array;
  /** Heard too poorly to say anything of it. */
  readonly vague: Uint8Array;
  /** Each of its sounds was heard: the page may show it before it is judged. */
  readonly plain: Uint8Array;
  /** Judged not to be as it is, and nothing told of it yet. */
  readonly doubted: Uint8Array;
  /** When it was first said, or -1. */
  readonly saidAt: Int32Array;
  off = false;
  rest = false;
  since = -1;
  /** Called when a slot is heard right. */
  onRight: (slot: number) => void = () => undefined;

  constructor(road: Road, own: Int32Array | null, lo: number, hi: number) {
    this.road = road;
    this.own = own;
    this.lo = lo;
    this.total = hi - lo + OPENING;
    this.said = new Uint8Array(this.total);
    this.right = new Uint8Array(this.total);
    this.told = new Uint8Array(this.total);
    this.held = new Uint8Array(this.total);
    this.cleared = new Uint8Array(this.total);
    this.mended = new Uint8Array(this.total);
    this.vague = new Uint8Array(this.total);
    this.plain = new Uint8Array(this.total);
    this.doubted = new Uint8Array(this.total);
    this.saidAt = new Int32Array(this.total).fill(-1);
  }

  word(k: number): number {
    return k < OPENING ? this.road.quran.words + k : this.own ? this.own[k - OPENING]! : this.road.words[this.lo + k - OPENING]!;
  }
  free(k: number): boolean {
    return k < OPENING || (!this.own && this.road.free[this.lo + k - OPENING] === 1);
  }
  words(a: number, b: number): Int32Array {
    const w = new Int32Array(b - a);
    for (let i = a; i < b; i++) w[i - a] = this.word(i);
    return w;
  }
  frees(a: number, b: number): Uint8Array {
    const w = new Uint8Array(b - a);
    for (let i = a; i < b; i++) w[i - a] = this.free(i) ? 1 : 0;
    return w;
  }

  /** Set the follower at the beginning. */
  open(f: Follower, frame: number): void {
    const c = Math.min(this.total, OPENING + AHEAD);
    f.open(this.words(0, c), this.frees(0, c), 0, 0, frame);
  }

  /**
   * Set the follower near a place of the road: the reciter began there or a few words
   * away, likeliest at an ayah's beginning, perhaps after saying something else; or further back.
   */
  openNear(f: Follower, frame: number, at: number, back: boolean): void {
    const q = this.road.quran;
    const here = OPENING + at - this.lo;
    const c = Math.min(this.total, here + 130);
    let first = here;
    let least = 1e9;
    const cost = new Float64Array(c).fill(1e9);
    for (let i = Math.max(OPENING, here - 4); i <= Math.min(c - 1, here + 4); i++) {
      const w = this.word(i);
      const d = Math.abs(i - here);
      cost[i] = (w < q.words && q.opensAyah(w) ? 0 : 2) + 0.3 * d;
      if (cost[i]! < least) {
        least = cost[i]!;
        first = i;
      }
    }
    if (back) for (let i = OPENING; i < here - 4; i++) cost[i] = 3 + 0.1 * (here - i);
    f.open(this.words(0, c), this.frees(0, c), 0, first, frame);
    for (let i = OPENING; i < c; i++) {
      if (cost[i]! >= 1e8) continue;
      f.mayStart(i, cost[i]!);
      if (Math.abs(i - here) <= 4) f.mayStartLate(i, cost[i]! + 3);
    }
  }

  /** The place is certain: the recitation begins after the last leap before it. */
  holds(): void {
    const { slot, far, time } = this;
    let i = this.n - 1;
    while (i > 0 && slot[i]! - far[i - 1]! <= 3 && slot[i]! - slot[i - 1]! >= -40) i--;
    this.since = i < 0 ? 0 : time[i]!;
  }

  /** The entry the recitation begins with, or -1. Before the place is certain: the first from which three words follow each other. */
  begun(): number {
    const { slot, time, since, n } = this;
    for (let i = 0; i < n; i++) {
      if (since >= 0 ? time[i]! >= since - 5 : i + 2 < n && slot[i + 1] === slot[i]! + 1 && slot[i + 2] === slot[i]! + 2) return i;
      if (since < 0 && i > 400) break;
    }
    return -1;
  }

  /**
   * The first word of what was recited from entry `b` on: where it began, or further back
   * if the reciter went there since and said three words in a row (one alone may be a
   * stammer, or another voice). -1 before it has begun.
   */
  first(b: number): number {
    const { slot, n } = this;
    if (b < 0 || b >= n) return -1;
    let k = slot[b]!;
    for (let i = b + 1; i + 2 < n; i++) if (slot[i]! < k && slot[i + 1] === slot[i]! + 1 && slot[i + 2] === slot[i]! + 2) k = slot[i]!;
    return k;
  }

  /** Every word as it was said from entry `b` on, with the isti'adha and the basmala right before it. */
  walk(b: number): { word: Int32Array; time: Int32Array; verdict: Uint8Array } {
    let i = b < 0 ? this.n : b;
    while (i > 0 && this.free(this.slot[i - 1]!)) i--;
    const n = this.n - i;
    return {
      word: Int32Array.from({ length: n }, (_, k) => this.word(this.slot[i + k]!)),
      time: this.time.slice(i, this.n),
      verdict: Uint8Array.from({ length: n }, (_, k) => this.verdict[i + k]!),
    };
  }

  /** Slide the words in sight along with the reciter. */
  along(f: Follower): void {
    if (this.n === 0) return;
    const here = this.slot[this.n - 1]!;
    const end = f.base + f.count;
    if (end >= this.total || here < end - AHEAD / 2) return;
    const drop = Math.max(0, Math.min(f.count, here - BEHIND - f.base));
    const to = Math.min(this.total, here + AHEAD);
    if (to > end) f.slide(drop, this.words(end, to), this.frees(end, to));
  }

  say(k: number, form: number, time: number, how: number, id: number, sounds: number): void {
    const n = this.n;
    if (n === this.slot.length) {
      this.slot = grown(this.slot);
      this.form = grown(this.form);
      this.time = grown(this.time);
      this.how = grown(this.how);
      this.id = grown(this.id);
      this.far = grown(this.far);
      this.sounds = grown(this.sounds);
      this.verdict = grown(this.verdict);
    }
    this.slot[n] = k;
    this.form[n] = form;
    this.time[n] = time;
    this.how[n] = how;
    this.id[n] = id;
    this.sounds[n] = sounds;
    this.verdict[n] = 0;
    this.finding[n] = null;
    this.kept[n] = null;
    this.far[n] = n === 0 ? k : Math.max(k, this.far[n - 1]!);
    this.n++;
    if (this.said[k]! < 100) this.said[k] = this.said[k]! + 1;
    if (this.saidAt[k]! < 0) this.saidAt[k] = time;
  }
  unsay(): void {
    this.n--;
    const k = this.slot[this.n]!;
    if (this.said[k]! > 0) this.said[k] = this.said[k]! - 1;
    if (this.said[k] === 0) this.saidAt[k] = -1;
    if (this.verdict[this.n] === 1 && this.right[k]! > 0) this.right[k] = this.right[k]! - 1;
  }
  judged(i: number, v: number, f: Finding | null): void {
    this.verdict[i] = v;
    this.doubted[this.slot[i]!] = v > 1 ? 1 : 0;
    this.finding[i] = f;
    const k = this.slot[i]!;
    if (v === 1 && this.right[k]! < 100) {
      this.right[k] = this.right[k]! + 1;
      this.onRight(k);
    }
  }

  /** Is this word being said again, and not judged yet? */
  pending(k: number): boolean {
    for (let i = this.n - 1; i >= Math.max(0, this.n - 60); i--) if (this.slot[i] === k && this.verdict[i] === 0) return true;
    return false;
  }
  /** When the last right word ended that was followed by its own next one: up to there the reciter was surely here. -1 when there is none. */
  solid(): number {
    for (let i = this.n - 1; i > 0; i--) if (this.slot[i] === this.slot[i - 1]! + 1 && this.verdict[i - 1] === 1 && !this.free(this.slot[i - 1]!)) return this.time[i]!;
    return -1;
  }
  /** The first entry at or after this frame. */
  firstAfter(frame: number): number {
    let i = this.n;
    while (i > 0 && this.time[i - 1]! >= frame) i--;
    return i;
  }
  /** The entry that first went past slot k, or -1. */
  firstBeyond(k: number): number {
    let i = this.n - 1;
    if (i < 0 || this.far[i]! <= k) return -1;
    while (i > 0 && this.far[i - 1]! > k) i--;
    return i;
  }
  /** How many words past slot k were said since, one after the other. */
  beyond(k: number): number {
    const i = this.firstBeyond(k);
    if (i < 0) return 0;
    let c = 0;
    let run = 0;
    for (let j = i; j < this.n; j++) {
      if (this.slot[j]! <= k) {
        run = 0;
        continue;
      }
      run = j > i && this.slot[j] === this.slot[j - 1]! + 1 ? run + 1 : 1;
      c = Math.max(c, run);
    }
    return c;
  }
  /** The last entry that has a neighbour beside it in the walk: a lone word may be only a stammer. */
  sure(): number {
    for (let i = this.n - 1; i > Math.max(0, this.n - 6); i--) if (this.slot[i - 1] === this.slot[i]! - 1) return i;
    return this.n - 1;
  }
}
