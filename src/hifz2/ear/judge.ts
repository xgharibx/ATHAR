/** The strict half: once the follower says where a word is, each of its sounds is asked for on its own. */
import { CLASSES } from "./sounds";

/** One sound of a word: how surely it was heard, and what was heard most in its place (natural logs). */
export type Heard = { sound: number; other: number; at: number; sure: number; otherSure: number };

/** What was heard there, sound by sound, just as it came. */
export function said(lp: Float32Array, a: number, b: number): Uint8Array {
  const o = new Uint8Array(Math.max(0, b - a));
  let n = 0;
  for (let t = a; t < b; t++) {
    let c = 0;
    for (let k = 1; k < CLASSES; k++) if (lp[t * CLASSES + k]! > lp[t * CLASSES + c]!) c = k;
    if (c !== 0 && (n === 0 || o[n - 1] !== c)) o[n++] = c;
  }
  return o.slice(0, n);
}

export class Judge {
  private p = new Float64Array(0);
  private q = new Float64Array(0);
  private back = new Uint8Array(0);

  /** Lay a word's sounds over frames [a, b) of `lp`, and say how each one fared. Null when there is nothing to lay. */
  sounds(lp: Float32Array, s: Uint8Array, from: number, n: number, a: number, b: number): Heard[] | null {
    const T = b - a;
    const C = CLASSES;
    const S = 2 * n + 1;
    if (T < 1 || n < 1) return null;
    // One more than needed: the row reads one past its last state.
    if (this.p.length < S + 1) {
      this.p = new Float64Array(S + 1);
      this.q = new Float64Array(S + 1);
    }
    if (this.back.length < T * S) this.back = new Uint8Array(T * S);
    let p = this.p;
    let q = this.q;
    const back = this.back;
    const none = -1e9;
    p.fill(none, 0, S + 1);
    q.fill(none, 0, S + 1);
    p[0] = Math.max(lp[a * C]!, -9);
    p[1] = Math.max(lp[a * C + s[from]!]!, -9);
    for (let t = 1; t < T; t++) {
      const row = (a + t) * C;
      for (let i = 0; i < S; i++) {
        let x = p[i]!;
        let k = 0;
        if (i > 0 && p[i - 1]! > x) {
          x = p[i - 1]!;
          k = 1;
        }
        const voiced = (i & 1) === 1;
        if (i > 1 && voiced && p[i - 2]! > x) {
          x = p[i - 2]!;
          k = 2;
        }
        // A sound that is held is reported again and again with a silence between; it is still one sound.
        if (voiced && p[i + 1]! > x) {
          x = p[i + 1]!;
          k = 3;
        }
        q[i] = x <= none / 2 ? none : x + Math.max(voiced ? lp[row + s[from + (i - 1) / 2]!]! : lp[row]!, -9);
        back[t * S + i] = k;
      }
      const z = p;
      p = q;
      q = z;
    }
    let i = p[S - 1]! >= p[S - 2]! ? S - 1 : S - 2;
    const first = new Int32Array(n).fill(-1);
    const last = new Int32Array(n).fill(-1);
    for (let t = T - 1; t >= 0; t--) {
      if ((i & 1) === 1) {
        const k = (i - 1) / 2;
        if (last[k]! < 0) last[k] = t;
        first[k] = t;
      }
      if (t > 0) {
        const k = back[t * S + i]!;
        i = k === 3 ? i + 1 : i - k;
      }
      if (i < 0) i = 0;
    }
    const out: Heard[] = [];
    for (let k = 0; k < n; k++) {
      const h: Heard = { sound: s[from + k]!, other: 0, at: -1, sure: -9, otherSure: 0 };
      out.push(h);
      if (first[k]! < 0) continue;
      let best = -99;
      let at = first[k]!;
      for (let t = first[k]!; t <= last[k]!; t++) {
        const v = lp[(a + t) * C + h.sound]!;
        if (v > best) {
          best = v;
          at = t;
        }
      }
      let o = -99;
      let oc = 0;
      const left = k > 0 ? s[from + k - 1]! : -1;
      const right = k + 1 < n ? s[from + k + 1]! : -1;
      for (let t = Math.max(0, first[k]! - 1); t <= Math.min(T - 1, last[k]! + 1); t++) {
        for (let c = 1; c < C; c++) {
          if (c !== h.sound && c !== left && c !== right && lp[(a + t) * C + c]! > o) {
            o = lp[(a + t) * C + c]!;
            oc = c;
          }
        }
      }
      h.sure = best;
      h.other = oc;
      h.otherSure = o;
      h.at = a + at;
    }
    return out;
  }
}
