/** What can be sent to a sheikh: a page as it stands in the mushaf, or a recitation as it was, with everything in it. */
import { cutOf, join } from "../mine/cut";
import type { Heard } from "../mine/gather";
import type { Placed } from "../mine/best";
import { speech, type Speech } from "../mine/speak";
import { RATE } from "../mine/tape";
import type { Mark } from "../record";
import type { Quran } from "../words";
import { NOTICED, type Letter, type Noticed } from "./post";

export type What = {
  /** Words [from, to). */
  from: number;
  to: number;
  raw: boolean;
  noticed: Letter["noticed"];
  /** The recitation's record, or the pieces of the mushaf. */
  record?: number;
  takes: number[];
  sound: () => Promise<Speech | null>;
};

/** What Athar noticed, for the sheikh to look at. */
export function noticedIn(marks: Mark[], from: number, to: number): Letter["noticed"] {
  const out = new Map<number, Noticed>();
  for (const m of marks) {
    const what = NOTICED[m.kind as keyof typeof NOTICED];
    if (what) for (const w of m.words) if (w >= from && w < to && !(out.get(w)! <= what)) out.set(w, what);
  }
  return [...out].sort((a, b) => a[0] - b[0]);
}

/** A page of the mushaf in their voice: its first unbroken part. */
export function ofPage({ q }: Pick<Quran, "q">, placed: Placed[]): What | null {
  if (!placed.length) return null;
  const parts = placed.filter((p, i) => i === 0 || placed.slice(0, i).every((x, k) => (placed[k + 1] ?? p).from === x.to));
  return {
    from: parts[0]!.from,
    to: parts.at(-1)!.to,
    raw: false,
    noticed: parts.flatMap((p) => p.take.vague.filter((w) => w >= p.from && w < p.to).map((w): [number, Noticed] => [w, NOTICED.vague])),
    takes: [...new Set(parts.map((p) => p.take.id))],
    sound: () => speech(q, parts.map((p) => ({ take: p.take, from: p.from, to: p.to }))),
  };
}

/** The recitation of a record, while its sound is there: its longest stretch, whole. */
export function ofSitting({ q }: Pick<Quran, "q">, h: Heard, marks: Mark[]): What | null {
  const said = (r: Heard["recited"][number]) => r.words.filter((_, i) => r.state[i]! > 0);
  const r = h.recited.filter((x) => x.walk?.word.length && said(x).length > 2).sort((a, b) => said(b).length - said(a).length)[0];
  if (!r) return null;
  const words = said(r).filter((w) => w < q.words);
  // From an ayah's beginning to its end: so it is shown, and what was not said of it is seen.
  const [from, to] = [q.ayahAt[q.ayahOf(words[0]!)]!, q.ayahAt[q.ayahOf(words.at(-1)!) + 1]!];
  const walk = r.walk!;
  return {
    from,
    to,
    raw: true,
    noticed: noticedIn(marks, from, to),
    record: h.at,
    takes: [],
    sound: async () => {
      const cut = cutOf({ page: 0, from, to, walk, parts: [[0, walk.word.length - 1]], dear: [], helps: 0 }, await h.tape.levels());
      const parts: Int16Array[] = [];
      for (const [a, b] of cut.parts) {
        const x = await h.tape.read(a, b);
        if (!x) return null;
        parts.push(x);
      }
      return { sound: await join(cut, parts), rate: RATE, words: [...cut.word].flatMap((w, i): Speech["words"] => (w < q.words ? [[w, cut.at[i]! / 50]] : [])) };
    },
  };
}

/** When each word of [from, to) is first heard (seconds): one that is not, with the one before it. */
export function timesOf(s: Speech, from: number, to: number): number[] {
  const at = new Map<number, number>();
  for (const [w, t] of s.words) if (!at.has(w)) at.set(w, t);
  let had = 0;
  return Array.from({ length: to - from }, (_, i) => (had = Math.max(had, at.get(from + i) ?? had)));
}
