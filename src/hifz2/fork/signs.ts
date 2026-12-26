/**
 * What helps to tell two places apart, taken from the Quran's own words and nothing else. The oldest books on similar
 * ayahs say where each wording stands («لم يأت إلا في …»); the others are what teachers have their students notice:
 * the order of the letters, and a letter that the surah's name has too. They are signs for the memory, not for the meaning.
 */
import type { Alike } from "./alike";
import type { Roads } from "./roads";

type Span = [number, number];
/** One parting: the words with which each goes its own way, a few of them; none on a side that goes straight on. */
export type Parting = { a: Span; b: Span; /** The shared words before and after it, so many. */ before: number; after: number };
/** How each says it with a few words around it, and where that stands in the Quran, by its first word. */
export type Standing = { a: Span; b: Span; inA: number[]; inB: number[] };

/** Of a long way of its own, so many words tell which it is. */
const FEW = 3;

const list = ([from, to]: Span): number[] => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
const inOneAyah = (k: Alike, [from, to]: Span): boolean => from >= 0 && to <= k.q.words && k.q.ayahOf(from) === k.q.ayahOf(to - 1);

/** So many words in a row both share, from this piece on, one way or the other. */
function shared(r: Roads, i: number, step: 1 | -1): number {
  let n = 0;
  for (let p = r.pieces[(i += step)]; p && p.kind !== "part" && p.a[1] - p.a[0] === p.b[1] - p.b[0]; p = r.pieces[(i += step)]) n += p.a[1] - p.a[0];
  return n;
}

/** Where they part, in order. What only leads there is no parting: they have not met yet. */
export function partings(r: Roads): Parting[] {
  const out: Parting[] = [];
  r.pieces.forEach((p, i) => {
    if (p.kind !== "part" || (r.lead && i === 0)) return;
    const trim = ([from, to]: Span): Span => {
      while (from < to && !r.own.has(from)) from++;
      while (to > from && !r.own.has(to - 1)) to--;
      return [from, to];
    };
    const [a, b] = [trim(p.a), trim(p.b)];
    if (a[0] === a[1] && b[0] === b[1]) return;
    const next = r.pieces[i + 1];
    const long = Math.max(a[1] - a[0], b[1] - b[0]) > FEW || !next;
    // The shared words around it, those of its own piece that both say among them.
    const before = shared(r, i, -1) + Math.min(a[0] - p.a[0], b[0] - p.b[0]);
    const after = shared(r, i, 1) + Math.min(p.a[1] - a[1], p.b[1] - b[1]);
    const cut = ([from, to]: Span): Span => [from, long ? Math.min(to, from + (next ? FEW : 1)) : to];
    out.push({ a: cut(a), b: cut(b), before, after: long ? 0 : after });
  });
  return out;
}

/**
 * Where each wording stands, with as few words around it as will do. Best is one that stands in one place only while
 * the other stands in several: that is a rule one can keep.
 */
export function standing(k: Alike, { a, b, before, after }: Parting): Standing | null {
  let found: { s: Standing; worth: number } | null = null;
  const gap = a[0] === a[1] || b[0] === b[1];
  for (let size = gap ? 2 : 0; size <= 4; size++) {
    for (let l = 0; l <= Math.min(size, before, 3); l++) {
      const r = size - l;
      // Where one of them goes straight on, the joint is what tells: a word on either side.
      if (r > Math.min(after, 3) || (gap && (!l || !r))) continue;
      const x: Span = [a[0] - l, a[1] + r];
      const y: Span = [b[0] - l, b[1] + r];
      if (Math.max(x[1] - x[0], y[1] - y[0]) < 2 || !inOneAyah(k, x) || !inOneAyah(k, y)) continue;
      const [inA, inB] = [k.standing(list(x)), k.standing(list(y))];
      const [few, many] = [Math.min(inA.length, inB.length), Math.max(inA.length, inB.length)];
      const worth = few === 1 && many > 1 ? 3 : few > 1 && many <= 9 ? 2 : many === 1 ? 1 : 0;
      if (worth && (!found || worth > found.worth)) found = { s: { a: x, b: y, inA, inB }, worth };
    }
    if (found && found.worth >= 3) break;
  }
  return found?.s ?? null;
}

/** The most words in a row that both share. */
export function trunkOf(r: Roads): { a: Span; b: Span } | null {
  type Both = { a: Span; b: Span };
  let best = null as Both | null;
  let run = null as Both | null;
  for (const p of r.pieces) {
    if (p.kind === "part" || p.a[1] - p.a[0] !== p.b[1] - p.b[0]) {
      run = null;
      continue;
    }
    run = { a: [run?.a[0] ?? p.a[0], p.a[1]], b: [run?.b[0] ?? p.b[0], p.b[1]] };
    if (!best || run.a[1] - run.a[0] > best.a[1] - best.a[0]) best = run;
  }
  return best;
}

/** Other places where the longest words that both share stand too, by their first word; none when there are many: then it is an expression of the Quran, and no third road. */
export function thirds(k: Alike, r: Roads): number[] {
  const trunk = trunkOf(r);
  if (!trunk || trunk.a[1] - trunk.a[0] < 3) return [];
  const at = k.standing(list(trunk.a)).filter((w) => w !== trunk.a[0] && w !== trunk.b[0]);
  return at.length <= 5 ? at : [];
}

/** The first place beside such a third one: by the last of the words they share. */
export function withThird(r: Roads, third: number): [number, number] {
  const [from, to] = trunkOf(r)!.a;
  return [to - 1, third + to - from - 1];
}

// ——— The letters ———

const ORDER = "ابتثجحخدذرزسشصضطظعغفقكلمنهوي";
const LIKE: Record<string, string> = { "أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ء": "ا", "ئ": "ا", "ؤ": "ا", "ى": "ي", "ة": "ت", "ٰ": "ا" };
/** A word's letters, a hamza being an alif. */
export const lettersOf = (word: string): string[] => [...word].map((c) => LIKE[c] ?? c).filter((c) => ORDER.includes(c));

/** The first letters in which two words part, when they follow each other in the alphabet as their places do in the mushaf. */
export function byAlphabet(a: string, b: string): [string, string] | null {
  const [x, y] = [lettersOf(a), lettersOf(b)];
  let i = 0;
  while (i < x.length && i < y.length && x[i] === y[i]) i++;
  if (i >= x.length || i >= y.length) return null;
  return ORDER.indexOf(x[i]!) < ORDER.indexOf(y[i]!) ? [x[i]!, y[i]!] : null;
}

/** A letter that only this wording has of the two, and its surah's name has it too and the other's has not. */
export function byName(a: string, b: string, nameA: string, nameB: string): { a: string | null; b: string | null } | null {
  const [x, y, m, n] = [a, b, nameA.replace(/^ال/u, ""), nameB.replace(/^ال/u, "")].map((t) => new Set(lettersOf(t))) as [Set<string>, Set<string>, Set<string>, Set<string>];
  const only = (p: Set<string>, r: Set<string>) => [...p].filter((c) => !r.has(c) && c !== "ا");
  const [mine, theirs] = [only(x, y), only(y, x)];
  // A letter that points the wrong way helps nobody.
  if (mine.some((c) => n.has(c)) || theirs.some((c) => m.has(c))) return null;
  const [p, r] = [mine.find((c) => m.has(c)) ?? null, theirs.find((c) => n.has(c)) ?? null];
  return p || r ? { a: p, b: r } : null;
}
