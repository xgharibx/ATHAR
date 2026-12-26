/** «أين أنا؟»: a few seconds of sound looked for in the whole Quran. */
import { CLASSES, ECHO } from "./sounds";
import { ENDING, GOING, STARTING, type QuranSounds } from "./quran";

/** Words `from` … `to` of the Quran, and the share of the sounds that do not fit there. */
export type Place = { from: number; to: number; cost: number };

const GRAM = 4;
const BUCKETS = 1 << 18;
const PAD = 64;
const SHIFT = 4;

const key = (s: Uint8Array, i: number) => Math.imul(((s[i]! * 43 + s[i + 1]!) * 43 + s[i + 2]!) * 43 + s[i + 3]!, 0x9e3779b1) >>> 14;

export class Atlas {
  /** All the Quran as one line of sounds, and where each word begins in it. */
  private readonly all: Uint8Array;
  private readonly length: number;
  private readonly at: Int32Array;
  private readonly head = new Int32Array(BUCKETS + 1);
  private readonly list: Int32Array;
  private readonly votes: Float32Array;
  private readonly touched: Int32Array;

  constructor(q: QuranSounds) {
    const line = new Uint8Array(900_000);
    let n = 0;
    this.at = new Int32Array(q.words);
    for (let w = 0; w < q.words; w++) {
      const f = w * 4 + (q.endsAyah(w) ? ENDING : q.opensAyah(w) ? STARTING : GOING);
      const p = q.formAt[f]!;
      const l = q.formLength[f]!;
      this.at[w] = n;
      for (let i = 0; i < l; i++) {
        const c = q.sounds[p + i]!;
        if (c !== ECHO && (n === 0 || line[n - 1] !== c)) line[n++] = c;
      }
    }
    this.all = line;
    this.length = n;
    this.list = new Int32Array(n);
    const { head, list } = this;
    for (let i = 0; i + GRAM <= n; i++) head[key(line, i) + 1]!++;
    for (let b = 0; b < BUCKETS; b++) head[b + 1] = head[b + 1]! + head[b]!;
    const next = head.slice(0, BUCKETS);
    for (let i = 0; i + GRAM <= n; i++) list[next[key(line, i)]!++] = i;
    this.votes = new Float32Array(((n + PAD) >> SHIFT) + 80);
    this.touched = new Int32Array(this.votes.length);
  }

  private wordAt(p: number): number {
    const at = this.at;
    let lo = 0;
    let hi = at.length - 1;
    // The last word that begins at or before p.
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (at[mid]! <= p) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /** The likeliest places of the first `n` of these sounds, the best first. */
  find(q: Uint8Array, n: number, keep: number): Place[] {
    const { all, head, list, votes, touched } = this;
    const same = (p: number, j: number) => all[p] === q[j] && all[p + 1] === q[j + 1] && all[p + 2] === q[j + 2] && all[p + 3] === q[j + 3];
    const off = 40;
    let t = 0;
    for (let j = 0; j + GRAM <= n; j++) {
      const b = key(q, j);
      const lo = head[b]!;
      const hi = head[b + 1]!;
      if (hi - lo > 4000) continue;
      let c = 0;
      for (let i = lo; i < hi; i++) if (same(list[i]!, j)) c++;
      if (c === 0 || c > 2500) continue;
      const w = Math.fround(1 / (Math.log(2 + c) / Math.log(2)));
      for (let i = lo; i < hi; i++) {
        if (!same(list[i]!, j)) continue;
        const d = ((list[i]! - j + PAD) >> SHIFT) + off;
        if (votes[d] === 0) touched[t++] = d;
        votes[d] = votes[d]! + w;
      }
    }
    // The forty strongest, two neighbours counted together.
    const m = Math.min(40, t);
    const best = new Int32Array(m);
    const sum = new Float32Array(m);
    let held = 0;
    for (let i = 0; i < t; i++) {
      const v = Math.fround(votes[touched[i]!]! + votes[touched[i]! + 1]!);
      if (held === m && v <= sum[m - 1]!) continue;
      let k = held < m ? held++ : m - 1;
      while (k > 0 && sum[k - 1]! < v) {
        sum[k] = sum[k - 1]!;
        best[k] = best[k - 1]!;
        k--;
      }
      sum[k] = v;
      best[k] = touched[i]!;
    }
    for (let i = 0; i < t; i++) votes[touched[i]!] = 0;
    const out: Place[] = [];
    for (let k = 0; k < held; k++) {
      const s = Math.max(0, (best[k]! - off) * 16 - PAD - 6);
      const e = Math.min(this.length, s + n + 44);
      const z = e - s;
      if (z < 1) continue;
      let p = new Int32Array(z + 1);
      let c = new Int32Array(z + 1);
      let pf = new Int32Array(z + 1);
      let cf = new Int32Array(z + 1);
      for (let i = 0; i <= z; i++) pf[i] = i;
      for (let j = 1; j <= n; j++) {
        c[0] = j;
        cf[0] = 0;
        const x = q[j - 1]!;
        for (let i = 1; i <= z; i++) {
          const a = p[i - 1]! + (all[s + i - 1] === x ? 0 : 1);
          const b = p[i]! + 1;
          const d = c[i - 1]! + 1;
          if (a <= b && a <= d) {
            c[i] = a;
            cf[i] = pf[i - 1]!;
          } else if (b <= d) {
            c[i] = b;
            cf[i] = pf[i]!;
          } else {
            c[i] = d;
            cf[i] = cf[i - 1]!;
          }
        }
        let u = p;
        p = c;
        c = u;
        u = pf;
        pf = cf;
        cf = u;
      }
      let b = 0;
      for (let i = 1; i <= z; i++) if (p[i]! < p[b]!) b = i;
      const r: Place = { cost: p[b]! / Math.max(1, n), from: this.wordAt(s + pf[b]!), to: this.wordAt(Math.max(s + pf[b]!, s + b - 1)) };
      let known = false;
      for (const x of out) {
        if (r.from <= x.to && r.to >= x.from) {
          known = true;
          if (r.cost < x.cost) {
            x.cost = r.cost;
            x.from = r.from;
            x.to = r.to;
          }
        }
      }
      if (!known) out.push(r);
    }
    out.sort((x, y) => x.cost - y.cost);
    return out.slice(0, keep);
  }

  /**
   * Sure only when the best place fits well and stands clear of the second: by an
   * eighth of the `n` sounds, and by four of them at least. When it fits almost
   * wholly, four sounds are enough: that is all that parts some twins.
   */
  static sure(f: Place[], n: number): boolean {
    if (!f.length) return false;
    const c = f[0]!.cost;
    const gap = f.length < 2 ? 1 : f[1]!.cost - c;
    return c < (n < 16 ? 0.2 : 0.35) && (gap > 0.12 || c <= 0.05) && gap * n > 3.5;
  }
}

/** The sounds of frames [a, b), each once. Returns how many were written; `when` gets the frame of each. */
export function soundsOf(lp: Float32Array, a: number, b: number, out: Uint8Array, when: Int32Array | null): number {
  let n = 0;
  let last = 0;
  for (let t = a; t < b; t++) {
    let m = 0;
    for (let c = 1; c < CLASSES; c++) if (lp[t * CLASSES + c]! > lp[t * CLASSES + m]!) m = c;
    if (m !== 0 && m !== last && m !== ECHO && (n === 0 || out[n - 1] !== m) && n < out.length) {
      if (when) when[n] = t - a;
      out[n++] = m;
    }
    last = m;
  }
  return n;
}
