/**
 * «ميزان التجويد»: how well the right pronunciation fits what the model heard — the
 * "goodness of pronunciation" of each expected sound, from the model's own
 * probabilities rather than from its single best guess.
 *
 * The model's best guess on an ordinary voice is noisy: a sound it was unsure
 * of comes out as another letter, or not at all, though the right one was a
 * close second. Taken as it is, that made a mistake of most words of a correct
 * recitation (tested on 110 recitations judged correct by people: a clear
 * mistake on 36% of their words). Here the expected sounds of an ayah are laid
 * over the model's frames (CTC forced alignment, Viterbi), and each sound gets:
 *   - `lp`: the log-probability the model gave it at its best frame, and
 *   - `margin`: how far it stood above the likeliest other sound at that frame.
 * A sound said rightly scores near 0 on both, even where the best guess missed it;
 * a sound left out or replaced scores far below.
 */
import { PHONEMES } from "./ctc";

/** The model's output for one piece of the recitation: log-probabilities, frames × classes (0 is the blank). */
export type Frames = {
  lp: Float32Array;
  frames: number;
  classes: number;
  /** When frame f is: t0 + (f + 0.5) × step seconds from the start of the recitation. */
  t0: number;
  step: number;
};

const INDEX = new Map<string, number>(PHONEMES.map((c, i) => [c, i + 1]));

/** The model's class for each sound of a script (spaces dropped); -1 for one it has no class for. */
export function classesOf(script: string): number[] {
  const out: number[] = [];
  for (const c of script) if (c !== " ") out.push(INDEX.get(c) ?? -1);
  return out;
}

export type SoundScore = { lp: number; margin: number; frame: number };

/**
 * Lay `labels` over frames [from, to) of `f` (CTC: blanks between, a blank needed between two
 * equal sounds) and score each sound. null when the frames are too few for the sounds.
 */
export function scoreSounds(f: Frames, labels: number[], from = 0, to = f.frames): SoundScore[] | null {
  const T = Math.max(0, Math.min(f.frames, to) - Math.max(0, from));
  const L = labels.length;
  if (!L) return [];
  if (labels.some((l) => l < 1)) return null;
  // The extended sequence: blank, l1, blank, l2, …, lL, blank.
  const S = 2 * L + 1;
  const ext = new Int32Array(S);
  for (let i = 0; i < L; i++) ext[2 * i + 1] = labels[i]!;
  const C = f.classes;
  const base = Math.max(0, from);
  const at = (t: number, c: number) => f.lp[(base + t) * C + c]!;
  let need = L;
  for (let i = 1; i < L; i++) if (labels[i] === labels[i - 1]) need++;
  if (T < need) return null;
  const NEG = -1e30;
  let prev = new Float64Array(S).fill(NEG);
  let cur = new Float64Array(S).fill(NEG);
  const back = new Uint8Array(T * S); // 0: stay, 1: from s-1, 2: from s-2
  prev[0] = at(0, 0);
  prev[1] = at(0, ext[1]!);
  for (let t = 1; t < T; t++) {
    for (let s = 0; s < S; s++) {
      let best = prev[s]!;
      let from_ = 0;
      if (s >= 1 && prev[s - 1]! > best) {
        best = prev[s - 1]!;
        from_ = 1;
      }
      // Skip a blank only between two different sounds.
      if (s >= 2 && ext[s] !== 0 && ext[s] !== ext[s - 2] && prev[s - 2]! > best) {
        best = prev[s - 2]!;
        from_ = 2;
      }
      cur[s] = best <= NEG ? NEG : best + at(t, ext[s]!);
      back[t * S + s] = from_;
    }
    [prev, cur] = [cur, prev];
  }
  let s = prev[S - 1]! >= prev[S - 2]! ? S - 1 : S - 2;
  if (prev[s]! <= NEG) return null;
  // Trace back: the frames each sound holds.
  const first = new Int32Array(L).fill(-1);
  const last = new Int32Array(L).fill(-1);
  for (let t = T - 1; t >= 0; t--) {
    if (s % 2 === 1) {
      const k = (s - 1) / 2;
      if (last[k] < 0) last[k] = t;
      first[k] = t;
    }
    if (t > 0) s -= back[t * S + s]!;
  }
  const out: SoundScore[] = [];
  for (let k = 0; k < L; k++) {
    const want = labels[k]!;
    let bestLp = -Infinity;
    let bestMargin = -Infinity;
    let bestFrame = first[k]!;
    for (let t = Math.max(0, first[k]!); t <= last[k]! && t >= 0; t++) {
      const v = at(t, want);
      let other = -Infinity;
      for (let c = 1; c < C; c++) if (c !== want) other = Math.max(other, at(t, c));
      if (v > bestLp) {
        bestLp = v;
        bestFrame = t;
      }
      bestMargin = Math.max(bestMargin, v - other);
    }
    out.push({ lp: bestLp, margin: bestMargin, frame: base + bestFrame });
  }
  return out;
}

/** The frames of all pieces that fall within [t0, t1] seconds, joined. */
export function framesBetween(pieces: Frames[], t0: number, t1: number): Frames | null {
  const parts: Array<{ f: Frames; a: number; b: number }> = [];
  for (const f of pieces) {
    const a = Math.max(0, Math.floor((t0 - f.t0) / f.step));
    const b = Math.min(f.frames, Math.ceil((t1 - f.t0) / f.step));
    if (b > a) parts.push({ f, a, b });
  }
  if (!parts.length) return null;
  const C = parts[0]!.f.classes;
  const total = parts.reduce((n, p) => n + p.b - p.a, 0);
  const lp = new Float32Array(total * C);
  let o = 0;
  for (const { f, a, b } of parts) {
    lp.set(f.lp.subarray(a * C, b * C), o * C);
    o += b - a;
  }
  const first = parts[0]!;
  return { lp, frames: total, classes: C, t0: first.f.t0 + first.a * first.f.step, step: first.f.step };
}
