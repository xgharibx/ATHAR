/**
 * A lesson in pieces: an ayah each, or a part of a long one, always at the end of one of the
 * teacher's own phrases. Five of them are one «خمسة», as ʿAsim taught his students.
 */
import type { QuranSounds } from "../ear/quran";
import type { Span } from "../tend/wird";
import type { Breaths } from "./breaths";

export type Piece = {
  /** The ayah's place in the mushaf, and which part of it this is, of how many (1 of 1: the whole ayah). */
  ayah: number;
  part: number;
  parts: number;
  /** Its words, [from, to), by their place in the Quran, and the teacher's phrases in them. */
  from: number;
  to: number;
  breaths: Span[];
};

/** As much as is learned at once (words), what is aimed at in a long ayah, and the most phrases. */
const MOST = 18;
const AIM = 12;
const PHRASES = 3;
export const FIVE = 5;

/** The parts of a long ayah: each some of its phrases, near twelve words, ending where one may stop when it can. */
function partsOf(breaths: Span[], mayStop: (word: number) => boolean): Span[][] {
  const n = breaths.length;
  const best = new Float64Array(n + 1).fill(Infinity);
  const from = new Int32Array(n + 1);
  best[0] = 0;
  for (let j = 1; j <= n; j++) {
    for (let i = Math.max(0, j - PHRASES); i < j; i++) {
      const words = breaths[j - 1]![1] - breaths[i]![0];
      const cost = best[i]! + (words - AIM) ** 2 / 10 + (words > MOST && j - i > 1 ? 50 : 0) - (mayStop(breaths[j - 1]![1] - 1) ? 3 : 0);
      if (cost < best[j]!) {
        best[j] = cost;
        from[j] = i;
      }
    }
  }
  const out: Span[][] = [];
  for (let j = n; j > 0; j = from[j]!) out.unshift(breaths.slice(from[j]!, j));
  return out;
}

export function piecesOf(q: QuranSounds, breaths: Breaths, [from, to]: Span, mayStop: (word: number) => boolean): Piece[] {
  const out: Piece[] = [];
  for (let ayah = from; ayah < to; ayah++) {
    const all = breaths.of(q, ayah);
    const words = q.ayahAt[ayah + 1]! - q.ayahAt[ayah]!;
    const parts = words <= MOST && all.length <= PHRASES ? [all] : partsOf(all, mayStop);
    parts.forEach((b, i) => out.push({ ayah, part: i + 1, parts: parts.length, from: b[0]![0], to: b[b.length - 1]![1], breaths: b }));
  }
  return out;
}

export const wordsIn = (pieces: Piece[]): number => pieces.reduce((n, p) => n + p.to - p.from, 0);

/** From this piece on, as much as is learned in a day: a long ayah takes several. A few words are not left for tomorrow. */
export function todays(pieces: Piece[], from: number, most: number): number {
  let words = 0;
  let to = from;
  while (to < pieces.length && (to === from || words + wordsIn(pieces.slice(to, to + 1)) <= most)) words += wordsIn(pieces.slice(to, ++to));
  return wordsIn(pieces.slice(to)) <= MOST / 2 ? pieces.length : to;
}

/** Pieces [from, to) in fives, each nearly as many: six are three and three. */
export function fivesOf(from: number, to: number): Span[] {
  const n = to - from;
  const groups = Math.ceil(n / FIVE);
  const out: Span[] = [];
  let at = from;
  for (let g = 0; g < groups; g++) {
    const size = Math.floor(n / groups) + (g < n % groups ? 1 : 0);
    out.push([at, at + size]);
    at += size;
  }
  return out;
}
