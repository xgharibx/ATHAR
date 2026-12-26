/**
 * Where is the reciter? A walk over a map of what a reciter may do: go on, stop
 * and go on, go back, leave words out, or say something that is not there. It
 * takes the model's sounds one frame at a time (50 a second) and keeps the
 * likeliest walk. It looks at a stretch of words that slides along the mushaf, so
 * it can go on for hours.
 */
import { CLASSES, SOFT } from "./sounds";
import type { QuranSounds } from "./quran";

/** What each thing costs. Tuned on real recitations. */
export const COSTS = {
  floor: -7,
  back: 7,
  backWord: 0.03,
  skip: 8,
  perWord: 0.7,
  ayah: 9,
  fill: 13,
  fillFrame: 1.2,
  abrupt: 1.5,
  soft: 2.2,
  join: 1,
  beam: 90,
  /** Words of the opening (isti'adha, basmala) and between surahs may be left out for nothing. */
  freeOpening: true,
  /** Next to nothing for each of them that is said: what could be either («بسم الله الرحمن الرحيم» where al-Fatiha's first ayah is asked for, or «الرحمن الرحيم») is the passage itself. */
  opening: 0.01,
};
export type Costs = typeof COSTS;

/** How a word was reached. */
export const START = 0;
export const ON = 1;
export const BACK = 2;
export const BACK_FROM_OTHER = 3;
export const AFTER_OTHER = 4;
export const LEFT_OUT = 5;
export const REPLACED = 6;

const NONE = -1e9;

function wider(a: Int32Array, n: number): Int32Array<ArrayBuffer> {
  const b = new Int32Array(n);
  b.set(a);
  return b;
}

export class Follower {
  private readonly quran: QuranSounds;
  private readonly o: Costs;

  // The words in sight. A slot is a word's place on the whole road; slot = base + its place here.
  count = 0;
  base = 0;
  private word = new Int32Array(0);
  private free = new Uint8Array(0);
  private opens = new Uint8Array(0);
  // Each word's four forms, their sounds, and for every sound a voiced state (A) and a silent one after it (B).
  private start = new Int32Array(0);
  private len = new Int32Array(0);
  private label = new Int32Array(0);
  private soft = new Uint8Array(0);
  private A = new Float64Array(0);
  private B = new Float64Array(0);
  private hA = new Int32Array(0);
  private hB = new Int32Array(0);
  private states = 0;
  // Between words: silent after word k-1 (pause[k]), or saying something else there (fill[k]).
  private pause = new Float64Array(0);
  private fill = new Float64Array(0);
  private hP = new Int32Array(0);
  private hF = new Int32Array(0);
  private go = new Float64Array(0);
  private st = new Float64Array(0);
  private hgo = new Int32Array(0);
  private hst = new Int32Array(0);
  private inG = new Float64Array(0);
  private inS = new Float64Array(0);
  private hG = new Int32Array(0);
  private hS = new Int32Array(0);
  private wG = new Uint8Array(0);
  private wS = new Uint8Array(0);
  private best = 0;
  private frame = 0;
  private readonly heard = new Float64Array(CLASSES);

  // What was walked: one record for each word begun, pointing to the one before it.
  private rSlot = new Int32Array(1 << 14);
  private rTime = new Int32Array(1 << 14);
  private rPrev = new Int32Array(1 << 14);
  private rId = new Int32Array(1 << 14);
  private rForm = new Int32Array(1 << 14);
  private rHow = new Int32Array(1 << 14);
  records = 0;
  private nextId = 0;

  private kept: {
    A: Float64Array; B: Float64Array; hA: Int32Array; hB: Int32Array;
    pause: Float64Array; fill: Float64Array; hP: Int32Array; hF: Int32Array;
    best: number; frame: number; records: number;
  } | null = null;

  /** By the last look: is the reciter saying something that is not on this road? Is he silent after a finished word? */
  offText = false;
  resting = false;

  constructor(quran: QuranSounds, costs: Costs) {
    this.quran = quran;
    this.o = costs;
  }

  /** Begin at these words. `first` is where the reciter most likely starts; `slot` is the first word's place on the road. */
  open(words: Int32Array, isFree: Uint8Array, slot: number, first: number, atFrame: number): void {
    this.count = words.length;
    this.base = slot;
    this.frame = atFrame;
    this.best = 0;
    this.records = 0;
    this.lay(words, isFree);
    this.A.fill(NONE, 0, this.states);
    this.B.fill(NONE, 0, this.states);
    this.pause.fill(NONE, 0, this.count + 1);
    this.fill.fill(NONE, 0, this.count + 1);
    this.hP.fill(-1, 0, this.count + 1);
    this.hF.fill(-1, 0, this.count + 1);
    this.pause[first] = 0;
  }

  /** Let the walk also start before word `i` of the stretch, at a cost. Only before the first frame. */
  mayStart(i: number, cost: number): void {
    if (-cost > this.pause[i]!) this.pause[i] = -cost;
  }
  /** Let it also start there after something that is not on the road. */
  mayStartLate(i: number, cost: number): void {
    if (-cost > this.fill[i]!) this.fill[i] = -cost;
  }

  private lay(words: Int32Array, isFree: Uint8Array): void {
    const n = words.length;
    const q = this.quran;
    if (this.word.length < n) {
      const c = n + 64;
      this.word = new Int32Array(c);
      this.free = new Uint8Array(c);
      this.opens = new Uint8Array(c);
      this.start = new Int32Array(c * 4);
      this.len = new Int32Array(c * 4);
      this.inG = new Float64Array(c);
      this.inS = new Float64Array(c);
      this.hG = new Int32Array(c);
      this.hS = new Int32Array(c);
      this.wG = new Uint8Array(c);
      this.wS = new Uint8Array(c);
    }
    if (this.pause.length < n + 1) {
      const c = n + 65;
      this.pause = new Float64Array(c);
      this.fill = new Float64Array(c);
      this.hP = new Int32Array(c);
      this.hF = new Int32Array(c);
      this.go = new Float64Array(c);
      this.st = new Float64Array(c);
      this.hgo = new Int32Array(c);
      this.hst = new Int32Array(c);
    }
    this.word.set(words);
    this.free.set(isFree);
    let s = 0;
    for (let k = 0; k < n; k++) for (let v = 0; v < 4; v++) s += q.formLength[words[k]! * 4 + v]!;
    if (this.label.length < s) {
      const c = s + 512;
      this.label = new Int32Array(c);
      this.soft = new Uint8Array(c);
      this.A = new Float64Array(c);
      this.B = new Float64Array(c);
      this.hA = new Int32Array(c);
      this.hB = new Int32Array(c);
    }
    s = 0;
    for (let k = 0; k < n; k++) {
      this.opens[k] = q.opensAyah(words[k]!) ? 1 : 0;
      for (let v = 0; v < 4; v++) {
        const f = words[k]! * 4 + v;
        const at = q.formAt[f]!;
        const l = q.formLength[f]!;
        this.start[k * 4 + v] = s;
        this.len[k * 4 + v] = l;
        for (let i = 0; i < l; i++) {
          const c = q.sounds[at + i]!;
          this.label[s] = c;
          this.soft[s] = SOFT[c]!;
          s++;
        }
      }
    }
    this.states = s;
  }

  /** Move along: forget the first `drop` words and see these after the last. */
  slide(drop: number, more: Int32Array, moreFree: Uint8Array): void {
    const keep = this.count - drop;
    const from = drop < this.count ? this.start[drop * 4]! : this.states;
    const n = keep + more.length;
    const kept = this.states - from;
    const a = this.A.slice(from, this.states);
    const b = this.B.slice(from, this.states);
    const ha = this.hA.slice(from, this.states);
    const hb = this.hB.slice(from, this.states);
    const pa = this.pause.slice(drop, this.count + 1);
    const fi = this.fill.slice(drop, this.count + 1);
    const hp = this.hP.slice(drop, this.count + 1);
    const hf = this.hF.slice(drop, this.count + 1);
    const w = new Int32Array(n);
    const f = new Uint8Array(n);
    w.set(this.word.subarray(drop, drop + keep));
    w.set(more, keep);
    f.set(this.free.subarray(drop, drop + keep));
    f.set(moreFree, keep);
    this.lay(w, f);
    this.count = n;
    this.base += drop;
    this.A.set(a);
    this.B.set(b);
    this.hA.set(ha);
    this.hB.set(hb);
    this.A.fill(NONE, kept, this.states);
    this.B.fill(NONE, kept, this.states);
    this.pause.set(pa);
    this.fill.set(fi);
    this.hP.set(hp);
    this.hF.set(hf);
    this.pause.fill(NONE, keep + 1, n + 1);
    this.fill.fill(NONE, keep + 1, n + 1);
  }

  private record(k: number, v: number, prev: number, how: number): number {
    if (this.records === this.rSlot.length) {
      const c = this.records * 2;
      this.rSlot = wider(this.rSlot, c);
      this.rTime = wider(this.rTime, c);
      this.rPrev = wider(this.rPrev, c);
      this.rId = wider(this.rId, c);
      this.rForm = wider(this.rForm, c);
      this.rHow = wider(this.rHow, c);
    }
    const r = this.records;
    this.rSlot[r] = this.base + k;
    this.rForm[r] = v;
    this.rTime[r] = this.frame;
    this.rPrev[r] = prev;
    this.rHow[r] = how;
    this.rId[r] = this.nextId++;
    return this.records++;
  }

  /** One frame of the model: 43 log-probabilities from `lp[at]`. */
  step(lp: Float32Array, at: number): void {
    const { o, A, B, hA, hB, pause, fill, hP, hF, go, st, hgo, hst, inG, inS, hG, hS, wG, wS, start, len, label, soft, free, opens } = this;
    const N = this.count;
    const em = this.heard;
    const floor = o.floor;
    let topmost = -1e9;
    for (let c = 0; c < CLASSES; c++) {
      const v = lp[at + c]!;
      if (v > topmost) topmost = v;
      em[c] = v > floor ? v : floor;
    }
    const blank = em[0]!;
    const cut = this.best - o.beam;
    const quiet = lp[at]! >= topmost - 1e-6;

    // From where may each word be reached, as of the frame before: going on, or having stopped?
    for (let k = 0; k <= N; k++) {
      go[k] = NONE;
      hgo[k] = -1;
      st[k] = pause[k]!;
      hst[k] = hP[k]!;
    }
    for (let k = 0; k < N; k++) {
      for (let v = 0; v < 4; v++) {
        const q = k * 4 + v;
        const z = start[q]! + len[q]! - 1;
        let x = A[z]!;
        let h = hA[z]!;
        if (B[z]! > x) {
          x = B[z]!;
          h = hB[z]!;
        }
        if (soft[z] && len[q]! > 1) {
          const voiced = A[z - 1]! >= B[z - 1]!;
          const y = (voiced ? A[z - 1]! : B[z - 1]!) - o.soft;
          if (y > x) {
            x = y;
            h = voiced ? hA[z - 1]! : hB[z - 1]!;
          }
        }
        if (x <= cut) continue;
        if (v < 2) {
          if (x > go[k + 1]!) {
            go[k + 1] = x;
            hgo[k + 1] = h;
          }
          if (x - o.abrupt > st[k + 1]!) {
            st[k + 1] = x - o.abrupt;
            hst[k + 1] = h;
          }
        } else if (x > st[k + 1]!) {
          st[k + 1] = x;
          hst[k + 1] = h;
        }
      }
    }
    if (o.freeOpening) {
      for (let k = 0; k < N; k++) {
        if (!free[k]) continue;
        if (st[k]! > st[k + 1]!) {
          st[k + 1] = st[k]!;
          hst[k + 1] = hst[k]!;
        }
        if (go[k]! > go[k + 1]!) {
          go[k + 1] = go[k]!;
          hgo[k + 1] = hgo[k]!;
        }
      }
    }

    // Into each word: from the one before, from further on (going back), from further before (words left out), or out of other words.
    let bk = NONE;
    let hbk = -1;
    let bkF = false;
    for (let j = N - 1; j >= 0; j--) {
      bk -= o.backWord;
      if (st[j + 1]! > bk) {
        bk = st[j + 1]!;
        hbk = hst[j + 1]!;
        bkF = false;
      }
      if (fill[j + 1]! > bk) {
        bk = fill[j + 1]!;
        hbk = hF[j + 1]!;
        bkF = true;
      }
      if (go[j + 1]! - o.join > bk) {
        bk = go[j + 1]! - o.join;
        hbk = hgo[j + 1]!;
        bkF = false;
      }
      inS[j] = bk - o.back;
      hS[j] = hbk;
      wS[j] = bkF ? BACK_FROM_OTHER : BACK;
      inG[j] = NONE;
      hG[j] = -1;
      wG[j] = START;
    }
    let fw = NONE;
    let hfw = -1;
    let fwF = false;
    for (let j = 0; j < N; j++) {
      let s = inS[j]!;
      let g = inG[j]!;
      let hs = hS[j]!;
      let hg = hG[j]!;
      let ws = wS[j]!;
      let wg = wG[j]!;
      if (st[j]! > s) {
        s = st[j]!;
        hs = hst[j]!;
        ws = ON;
      }
      if (go[j]! > g) {
        g = go[j]!;
        hg = hgo[j]!;
        wg = ON;
      }
      if (fill[j]! > s) {
        s = fill[j]!;
        hs = hF[j]!;
        ws = AFTER_OTHER;
      }
      if (fill[j]! - o.join > g) {
        g = fill[j]! - o.join;
        hg = hF[j]!;
        wg = AFTER_OTHER;
      }
      if (opens[j] && go[j]! - o.join > s) {
        s = go[j]! - o.join;
        hs = hgo[j]!;
        ws = ON;
      }
      if (fw > NONE) {
        const x = fw - o.skip;
        const w = fwF ? REPLACED : LEFT_OUT;
        if (x > s) {
          s = x;
          hs = hfw;
          ws = w;
        }
        if (x > g) {
          g = x;
          hg = hfw;
          wg = w;
        }
        if (opens[j] && fw - o.ayah > s) {
          s = fw - o.ayah;
          hs = hfw;
          ws = w;
        }
      }
      const said = o.freeOpening && free[j] ? o.opening : 0;
      inS[j] = s - said;
      hS[j] = hs;
      wS[j] = ws;
      inG[j] = g - said;
      hG[j] = hg;
      wG[j] = wg;
      // From now on word j-1's end is a place to leave words out from.
      const c = st[j]! > go[j]! ? st[j]! : go[j]!;
      const y = c > fill[j]! ? c : fill[j]!;
      if (!(o.freeOpening && free[j])) fw -= o.perWord;
      if (fw < NONE) fw = NONE;
      if (y > fw) {
        fw = y;
        if (fill[j]! >= c) {
          hfw = hF[j]!;
          fwF = true;
        } else {
          hfw = st[j]! >= go[j]! ? hst[j]! : hgo[j]!;
          fwF = false;
        }
      }
    }

    // Inside the words.
    let nb = NONE;
    for (let k = 0; k < N; k++) {
      for (let v = 0; v < 4; v++) {
        const q = k * 4 + v;
        const a = start[q]!;
        const z = a + len[q]!;
        const fresh = (v & 1) === 1;
        const en = fresh ? inS[k]! : inG[k]!;
        for (let i = z - 1; i >= a; i--) {
          const stay = A[i]!;
          const sil = B[i]!;
          let x = stay;
          let h = hA[i]!;
          if (sil > x) {
            x = sil;
            h = hB[i]!;
          }
          if (i > a) {
            const voiced = A[i - 1]! >= B[i - 1]!;
            const y = voiced ? A[i - 1]! : B[i - 1]!;
            if (y > x) {
              x = y;
              h = voiced ? hA[i - 1]! : hB[i - 1]!;
            }
            if (i > a + 1 && soft[i - 1]) {
              const loud = A[i - 2]! >= B[i - 2]!;
              const g = (loud ? A[i - 2]! : B[i - 2]!) - o.soft;
              if (g > x) {
                x = g;
                h = loud ? hA[i - 2]! : hB[i - 2]!;
              }
            }
          }
          let begun = false;
          if (i === a && en > x) {
            x = en;
            begun = true;
          }
          const b = stay > sil ? stay : sil;
          const bh = stay > sil ? hA[i]! : hB[i]!;
          if (b > cut) {
            B[i] = b + blank;
            hB[i] = bh;
            if (B[i]! > nb) nb = B[i]!;
          } else B[i] = NONE;
          if (x > cut) {
            A[i] = x + em[label[i]!]!;
            hA[i] = begun ? this.record(k, v, fresh ? hS[k]! : hG[k]!, fresh ? wS[k]! : wG[k]!) : h;
            if (A[i]! > nb) nb = A[i]!;
          } else A[i] = NONE;
        }
      }
    }

    // Silence after a word, and words that are not on the road.
    const other = topmost - (quiet ? 0.06 : o.fillFrame);
    for (let k = 0; k <= N; k++) {
      let f = fill[k]!;
      let fh = hF[k]!;
      const x = (st[k]! > go[k]! ? st[k]! : go[k]!) - o.fill;
      if (x > f) {
        f = x;
        fh = st[k]! >= go[k]! ? hst[k]! : hgo[k]!;
      }
      fill[k] = f > cut ? f + other : NONE;
      hF[k] = fh;
      pause[k] = st[k]! > cut ? st[k]! + blank : NONE;
      hP[k] = hst[k]!;
      if (pause[k]! > nb) nb = pause[k]!;
      if (fill[k]! > nb) nb = fill[k]!;
    }
    this.best = nb;
    this.frame++;
  }

  /** The record of the last word of the likeliest walk, or -1. With `ended`, only walks that finished their word count. */
  look(ended: boolean): number {
    const { A, B, hA, hB, pause, fill, hP, hF, start, len } = this;
    let e = NONE;
    let h = -1;
    let off = false;
    let rest = false;
    if (ended) {
      for (let k = 0; k <= this.count; k++) {
        if (pause[k]! > e) {
          e = pause[k]!;
          h = hP[k]!;
          off = false;
        }
        if (fill[k]! > e) {
          e = fill[k]!;
          h = hF[k]!;
          off = true;
        }
      }
      for (let q = 0; q < this.count * 4; q++) {
        const z = start[q]! + len[q]! - 1;
        if (A[z]! > e) {
          e = A[z]!;
          h = hA[z]!;
          off = false;
        }
        if (B[z]! > e) {
          e = B[z]!;
          h = hB[z]!;
          off = false;
        }
      }
    } else {
      for (let i = 0; i < this.states; i++) {
        if (A[i]! > e) {
          e = A[i]!;
          h = hA[i]!;
        }
        if (B[i]! > e) {
          e = B[i]!;
          h = hB[i]!;
        }
      }
      for (let k = 0; k <= this.count; k++) {
        if (pause[k]! > e) {
          e = pause[k]!;
          h = hP[k]!;
          off = false;
          rest = true;
        }
        if (fill[k]! > e) {
          e = fill[k]!;
          h = hF[k]!;
          off = true;
          rest = false;
        }
      }
    }
    this.offText = off;
    this.resting = rest;
    return h;
  }

  slotOf(r: number): number {
    return this.rSlot[r]!;
  }
  formOf(r: number): number {
    return this.rForm[r]!;
  }
  timeOf(r: number): number {
    return this.rTime[r]!;
  }
  howOf(r: number): number {
    return this.rHow[r]!;
  }
  before(r: number): number {
    return this.rPrev[r]!;
  }
  /** A number that stays the record's own, also after tidying. */
  idOf(r: number): number {
    return this.rId[r]!;
  }

  /** Forget every record that no living walk leads back to. */
  tidy(): void {
    const used = new Uint8Array(this.records);
    const mark = (r: number) => {
      while (r >= 0 && !used[r]) {
        used[r] = 1;
        r = this.rPrev[r]!;
      }
    };
    for (let i = 0; i < this.states; i++) {
      if (this.A[i]! > NONE / 2) mark(this.hA[i]!);
      if (this.B[i]! > NONE / 2) mark(this.hB[i]!);
    }
    for (let k = 0; k <= this.count; k++) {
      if (this.pause[k]! > NONE / 2) mark(this.hP[k]!);
      if (this.fill[k]! > NONE / 2) mark(this.hF[k]!);
    }
    const to = new Int32Array(this.records);
    let n = 0;
    for (let r = 0; r < this.records; r++) {
      if (!used[r]) {
        to[r] = -1;
        continue;
      }
      to[r] = n;
      this.rSlot[n] = this.rSlot[r]!;
      this.rForm[n] = this.rForm[r]!;
      this.rTime[n] = this.rTime[r]!;
      this.rHow[n] = this.rHow[r]!;
      this.rId[n] = this.rId[r]!;
      this.rPrev[n] = this.rPrev[r]! < 0 ? -1 : to[this.rPrev[r]!]!;
      n++;
    }
    const move = (h: Int32Array, m: number) => {
      for (let i = 0; i < m; i++) h[i] = h[i]! < 0 || h[i]! >= to.length ? -1 : to[h[i]!]!;
    };
    move(this.hA, this.states);
    move(this.hB, this.states);
    move(this.hP, this.count + 1);
    move(this.hF, this.count + 1);
    this.records = n;
  }

  /** Keep this moment, to try the newest sounds before they are settled. */
  save(): void {
    const s = this.states;
    const c = this.count + 1;
    let k = this.kept;
    if (!k || k.A.length < s || k.pause.length < c) {
      k = this.kept = {
        A: new Float64Array(this.A.length), B: new Float64Array(this.A.length), hA: new Int32Array(this.A.length), hB: new Int32Array(this.A.length),
        pause: new Float64Array(this.pause.length), fill: new Float64Array(this.pause.length), hP: new Int32Array(this.pause.length), hF: new Int32Array(this.pause.length),
        best: 0, frame: 0, records: 0,
      };
    }
    k.A.set(this.A.subarray(0, s));
    k.B.set(this.B.subarray(0, s));
    k.hA.set(this.hA.subarray(0, s));
    k.hB.set(this.hB.subarray(0, s));
    k.pause.set(this.pause.subarray(0, c));
    k.fill.set(this.fill.subarray(0, c));
    k.hP.set(this.hP.subarray(0, c));
    k.hF.set(this.hF.subarray(0, c));
    k.best = this.best;
    k.frame = this.frame;
    k.records = this.records;
  }

  /** Back to the moment that was kept. */
  restore(): void {
    const k = this.kept!;
    const s = this.states;
    const c = this.count + 1;
    this.A.set(k.A.subarray(0, s));
    this.B.set(k.B.subarray(0, s));
    this.hA.set(k.hA.subarray(0, s));
    this.hB.set(k.hB.subarray(0, s));
    this.pause.set(k.pause.subarray(0, c));
    this.fill.set(k.fill.subarray(0, c));
    this.hP.set(k.hP.subarray(0, c));
    this.hF.set(k.hF.subarray(0, c));
    this.best = k.best;
    this.frame = k.frame;
    this.records = k.records;
  }
}
