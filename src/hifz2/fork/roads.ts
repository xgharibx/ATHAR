/**
 * «المفترق» as two roads: two places of the Quran that are nearly the same, laid beside each other. Where both say the
 * same they are one road; where they part, each has words of its own.
 */
import type { Alike } from "./alike";

type Span = [number, number];
/**
 * Words of the first place, [from, to), and of the second. `one`: they say the same here, and it is written the same;
 * `alike`: the same words, written a little otherwise, as a neighbour asks for it («مَا», «مَآ»); `part`: each its own.
 */
export type Piece = { kind: "one" | "alike" | "part"; a: Span; b: Span };
export type Roads = {
  /** What is shown of the first place, and of the second. */
  a: Span;
  b: Span;
  pieces: Piece[];
  /** The first piece only leads there: the two have not met yet. */
  lead: boolean;
  /** The words of either that the other does not say there. */
  own: Set<number>;
  /** They are alike beyond what is shown: from where to where. */
  wider: { a: Span; b: Span } | null;
};

/** So many words to each side of the point are laid beside each other. */
const REACH = 45;
const NEXT = 5;
/** Two words that are not the same: nearly («فكلوا» and «وكلوا»), or not at all; and a word that only one has. */
const NEARLY = -0.25;
const APART = -0.9;
const GAP = -0.55;
const GAP_OPENS = -0.65;
/** So much must be the same for two places to be mixed up: two words that are not everywhere, or three. */
const LEAST = 1.9;
/** A word that stands everywhere is no meeting of the roads when it stands there alone. */
const COMMON = 300;
/** More than this on a side, and only the ayahs around the point are shown. */
const LONG = 38;
/** What comes before the first shared word and after the last one: so many words, or to the ayah's own end when it is near. */
const AROUND = 5;
const TO_THE_END = 8;

/** How much it says that a word is the same: «من» little, a word that stands twice in the Quran a lot. */
const worth = (k: Alike, w: number): number => Math.min(2, Math.max(0.45, Math.log2(77_430 / k.often(w)) / 6));

/** The sounds of a word, and which of them it has, a bit for each. */
type Heard = { sounds: Uint8Array; low: number; high: number; kinds: number };
const bits = (n: number): number => {
  let c = 0;
  for (; n; n &= n - 1) c++;
  return c;
};
function heard({ q }: Alike, w: number): Heard {
  const sounds = q.sounds.subarray(q.formAt[w * 4]!, q.formAt[w * 4]! + q.formLength[w * 4]!);
  let low = 0;
  let high = 0;
  for (const c of sounds) c < 32 ? (low |= 1 << c) : (high |= 1 << (c - 32));
  return { sounds, low, high, kinds: bits(low) + bits(high) };
}
const NEAR = 0.45;
const above = new Uint8Array(64);
/** Are two words nearly the same? */
function nearly(a: Heard, b: Heard): boolean {
  const x = a.sounds;
  const y = b.sounds;
  const most = Math.max(x.length, y.length);
  if (Math.abs(x.length - y.length) > NEAR * most || Math.max(a.kinds, b.kinds) - bits(a.low & b.low) - bits(a.high & b.high) > NEAR * most) return false;
  for (let j = 0; j <= y.length; j++) above[j] = j;
  for (let i = 1; i <= x.length; i++) {
    let corner = above[0]!;
    above[0] = i;
    for (let j = 1; j <= y.length; j++) {
      const was = above[j]!;
      above[j] = Math.min(above[j - 1]! + 1, was + 1, corner + (x[i - 1] === y[j - 1] ? 0 : 1));
      corner = was;
    }
  }
  return above[y.length]! <= NEAR * most;
}

/** Words as they sound one after the other. */
const spoken = ({ q }: Alike, words: Span): string => {
  const all = range(...words).flatMap((w) => [...q.sounds.subarray(q.formAt[w * 4]!, q.formAt[w * 4]! + q.formLength[w * 4]!)]);
  return all.filter((c, i) => c !== all[i - 1]).join();
};

const surahOf = ({ q }: Alike, w: number): Span => {
  const s = q.surahOfAyah(q.ayahOf(w));
  return [q.first(s, 1), q.ayahAt[q.surahAt[s]!]!];
};

type Pair = [number, number];

/** The best stretch the two have in common near words `a` and `b`: pairs of words, -1 where one stands alone (Smith and Waterman, with Gotoh's gaps). */
export function laid(k: Alike, a: number, b: number, reach = REACH): { pairs: Pair[]; score: number } {
  const window = (w: number): Span => {
    const [from, to] = surahOf(k, w);
    return [Math.max(from, w - reach), Math.min(to, w + reach + 1)];
  };
  const [a0, a1] = window(a);
  const [b0, b1] = window(b);
  const n = a1 - a0;
  const m = b1 - b0;
  const W = m + 1;
  const [xs, ys] = [range(a0, a1), range(b0, b1)].map((list) => list.map((w) => heard(k, w))) as [Heard[], Heard[]];
  const best = new Float64Array((n + 1) * W);
  const inA = new Float64Array((n + 1) * W).fill(-1e9);
  const inB = new Float64Array((n + 1) * W).fill(-1e9);
  // Where the two places are near each other the one stays before the other: not a word with itself, nor the two the other way round.
  const near = a0 < b1 && b0 < a1;
  /** How it was reached: 0 begins here, 1 beside each other, 2 a word of the first alone, 3 of the second. */
  const from = new Uint8Array((n + 1) * W);
  let end = 0;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const c = i * W + j;
      const x = a0 + i - 1;
      const y = b0 + j - 1;
      if (near && (a < b ? x >= y : x <= y)) {
        inA[c] = inB[c] = -1e9;
        continue;
      }
      const step = k.one(x, y) ? worth(k, x) : nearly(xs[i - 1]!, ys[j - 1]!) ? NEARLY : APART;
      inA[c] = Math.max(best[c - W]! + GAP_OPENS, inA[c - W]!) + GAP;
      inB[c] = Math.max(best[c - 1]! + GAP_OPENS, inB[c - 1]!) + GAP;
      const beside = best[c - W - 1]! + step;
      const top = Math.max(0, beside, inA[c]!, inB[c]!);
      best[c] = top;
      from[c] = top <= 0 ? 0 : top === beside ? 1 : top === inA[c] ? 2 : 3;
      if (top > best[end]!) end = c;
    }
  }
  const pairs: Pair[] = [];
  let state = 1;
  for (let c = end; c > 0 && (state !== 1 || from[c]); ) {
    const i = Math.floor(c / W);
    const j = c % W;
    if (state === 1) state = from[c]!;
    if (state === 1) {
      pairs.push([a0 + i - 1, b0 + j - 1]);
      c -= W + 1;
    } else if (state === 2) {
      pairs.push([a0 + i - 1, -1]);
      if (best[c - W]! + GAP_OPENS >= inA[c - W]!) state = 1;
      c -= W;
    } else {
      pairs.push([-1, b0 + j - 1]);
      if (best[c - 1]! + GAP_OPENS >= inB[c - 1]!) state = 1;
      c--;
    }
  }
  return { pairs: pairs.reverse(), score: best[end]! };
}

const extent = (pairs: Pair[], side: 0 | 1): Span => {
  const own = pairs.map((p) => p[side]).filter((w) => w >= 0);
  return [own[0]!, own[own.length - 1]! + 1];
};

/** The point must be in what is alike, or right after it. */
const goesBy = (pairs: Pair[], a: number, b: number): boolean => {
  if (!pairs.some(([x, y]) => x >= 0 && y >= 0)) return false;
  const [x, y] = [extent(pairs, 0), extent(pairs, 1)];
  return a >= x[0] - 1 && a <= x[1] + 1 && b >= y[0] - 1 && b <= y[1] + 1;
};

/**
 * The two places around words `a` and `b`; null when they have too little in common there to be mixed up. `whole`: all
 * that is alike, and not only the ayahs around the point.
 */
export function roadsOf(k: Alike, a: number, b: number, whole = false): Roads | null {
  const { q } = k;
  let { pairs: all, score } = laid(k, a, b);
  if (score < LEAST || !goesBy(all, a, b)) {
    // Two words may be all they share, and something else near by may be more alike: then only what is right beside the point counts.
    ({ pairs: all, score } = laid(k, a, b, NEXT));
    if (score < LEAST - 0.6 || !goesBy(all, a, b)) return null;
  }
  // Only so many words around the point were laid beside each other. Where the two say the same beyond them, they go on together.
  const [[a0, a1], [b0, b1]] = [surahOf(k, a), surahOf(k, b)];
  for (let [x, y] = all[all.length - 1]!; ++x < a1 && ++y < b1 && k.one(x, y); ) all.push([x, y]);
  for (let [x, y] = all[0]!; --x >= a0 && --y >= b0 && k.one(x, y); ) all.unshift([x, y]);
  const wide = { a: extent(all, 0), b: extent(all, 1) };
  let pairs = all;
  if (!whole && Math.max(wide.a[1] - wide.a[0], wide.b[1] - wide.b[0]) > LONG) {
    // The ayahs of the point; and when it is an ayah's first word, the end of the one before, for that is where they part.
    const [ax, bx] = [q.ayahOf(a), q.ayahOf(b)];
    const mine = all.flatMap(([x, y], i) => ((x >= 0 && q.ayahOf(x) === ax) || (y >= 0 && q.ayahOf(y) === bx) ? [i] : []));
    if (mine.length) pairs = all.slice(Math.max(0, mine[0]! - (q.opensAyah(a) || q.opensAyah(b) ? AROUND : 0)), mine[mine.length - 1]! + 1);
    // It begins and ends where both have a word.
    while (pairs.length && (pairs[0]![0] < 0 || pairs[0]![1] < 0)) pairs.shift();
    while (pairs.length && (pairs[pairs.length - 1]![0] < 0 || pairs[pairs.length - 1]![1] < 0)) pairs.pop();
    if (!pairs.length) pairs = all;
  }
  const [from, to] = [extent(pairs, 0), extent(pairs, 1)];
  /** How each of them is reached, and what comes after: to the ayah's own beginning or end where that is near. */
  const before = (w: number): number => {
    const [first] = surahOf(k, w);
    if (w === first) return w;
    const ayah = q.ayahAt[q.ayahOf(w - 1)]!;
    return w - ayah <= TO_THE_END ? ayah : w - AROUND;
  };
  const after = (w: number): number => {
    const [, last] = surahOf(k, w - 1);
    if (w === last) return w;
    const ayah = q.ayahAt[q.ayahOf(w) + 1]!;
    return ayah - w <= TO_THE_END ? ayah : w + AROUND;
  };
  const lead: [number, number] = pairs[0] === all[0] ? [before(from[0]), before(to[0])] : [from[0], to[0]];
  // The slip may be right before the first words that both share («وَلَلدَّارُ ٱلْـَٔاخِرَةُ», «وَٱلدَّارُ ٱلْـَٔاخِرَةُ»): then they part there, and only what is before that leads to it.
  const slip: [number, number] = [Math.max(lead[0], Math.min(a, from[0])), Math.max(lead[1], Math.min(b, to[0]))];
  const led = lead[0] < slip[0] || lead[1] < slip[1];
  const own = new Set<number>();
  const steps: Piece[] = [];
  const add = (kind: Piece["kind"], na: Span, nb: Span) => void (na[0] < na[1] || nb[0] < nb[1] ? steps.push({ kind, a: na, b: nb }) : 0);
  add("part", [lead[0], slip[0]], [lead[1], slip[1]]);
  add("part", [slip[0], from[0]], [slip[1], to[0]]);
  let [x0, y0] = [from[0], to[0]];
  for (const [x, y] of pairs) {
    const same = x >= 0 && y >= 0 && k.one(x, y);
    if (!same) for (const w of [x, y]) if (w >= 0) own.add(w);
    const [x1, y1] = [x >= 0 ? x + 1 : x0, y >= 0 ? y + 1 : y0];
    const kind = !same ? "part" : k.sameLetters(x, y) ? "one" : "alike";
    const last = steps[steps.length - 1];
    if (last?.kind === kind && x0 > from[0]) [last.a[1], last.b[1]] = [x1, y1];
    else add(kind, [x0, x1], [y0, y1]);
    [x0, y0] = [x1, y1];
  }
  const tail: [number, number] = pairs[pairs.length - 1] === all[all.length - 1] ? [after(x0), after(y0)] : [x0, y0];
  add("part", [x0, tail[0]], [y0, tail[1]]);
  const pieces: Piece[] = [];
  steps.forEach((p, i) => {
    // «من» between two partings is no meeting.
    const [was, next] = [steps[i - 1], steps[i + 1]];
    const alone = p.kind !== "part" && p.a[1] - p.a[0] === 1 && was?.kind === "part" && next?.kind === "part" && !(led && i === 1) && k.often(p.a[0]) > COMMON;
    const last = pieces[pieces.length - 1];
    if (last?.kind === "part" && (p.kind === "part" || alone) && !(led && pieces.length === 1)) [last.a[1], last.b[1]] = [p.a[1], p.b[1]];
    else pieces.push({ ...p });
  });
  // «لِكَىْ لَا» and «لِكَيْلَا»: written otherwise, and to the ear the same.
  for (const p of pieces) {
    if (p.kind !== "part" || width(p.a) === width(p.b) || !width(p.a) || !width(p.b) || spoken(k, p.a) !== spoken(k, p.b)) continue;
    p.kind = "alike";
    for (const w of [...range(...p.a), ...range(...p.b)]) own.delete(w);
  }
  for (const [x, y] of [[lead[0], from[0]], [lead[1], to[0]], [x0, tail[0]], [y0, tail[1]]] as Span[]) for (const w of range(x, y)) own.add(w);
  return { a: [lead[0], tail[0]], b: [lead[1], tail[1]], pieces, lead: led, own, wider: pairs === all ? null : wide };
}

const width = ([from, to]: Span): number => to - from;
const range = (from: number, to: number): number[] => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
