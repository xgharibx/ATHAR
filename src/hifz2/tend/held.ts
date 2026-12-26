/**
 * What a person holds, ayah by ayah, and what a recitation says of it. Nobody is asked
 * for a grade: an ayah that came in the reciter's usual flow is strong, a long pause
 * says a little less, an alert less again, and a word that had to be given says that
 * it must come back soon. What was not heard well says nothing.
 *
 * The strength is FSRS's (src/quran2/hifz/fsrs.ts), for ayahs and for the steps between
 * them. It only decides what comes back sooner. It is never shown as a number, and it
 * never makes an ayah wait longer than the cycle (wird.ts).
 */
import { recall, review, type Grade } from "@/quran2/hifz/fsrs";
import type { QuranSounds } from "../ear/quran";
import { measured, type Mark, type SittingRecord } from "../record";

export type { Grade } from "@/quran2/hifz/fsrs";

/** How it came to be held: the person said so, the old section had it, it was recited here from memory, or it was a lesson. */
export type Source = "told" | "old" | "recited" | "lesson";

/** One memory: strength in days, difficulty, when it was last judged (ms), and how. */
export type Memory = { s: number; d: number; last: number; grade: Grade };

export type Held = {
  /** The ayah's place in the mushaf, 0 to 6235. */
  id: number;
  /** Since when the cycle counts it (ms): when it was told, or brought in, or learned. */
  since: number;
  from: Source;
  /** When it was learned (ms), if that is known. */
  learned?: number;
  /** When it was last recited, whatever was heard of it (ms); 0: not since it is held. The cycle goes by this. */
  read: number;
  /** Its own memory, and that of the step into it from the ayah before. None until it has been heard. */
  own?: Memory;
  join?: Memory;
};

/** Days in milliseconds. */
export const DAY = 86_400_000;

/**
 * The first time something long held is heard. FSRS starts at a new lesson's strength
 * (from half a day to a fortnight); here the memory is an old one.
 */
const LONG_HELD: Record<Grade, number> = { 1: 1, 2: 5, 3: 14, 4: 30 };

/** A memory after it was judged once more. */
export function judged(m: Memory | undefined, grade: Grade, at: number, longHeld: boolean): Memory {
  const card = m ? { s: m.s, d: m.d, last: m.last, due: 0, reps: 1, lapses: 0 } : null;
  const next = review(card, grade, Math.max(at, m?.last ?? 0));
  return { s: !m && longHeld ? LONG_HELD[grade] : next.s, d: next.d, last: at, grade };
}

/** How likely it still is, 0 to 1. Only for putting things in order. */
export const likely = (m: Memory, now: number): number => recall(m.s, (now - m.last) / DAY);

/** What one sitting says of one ayah. */
export type Heard = {
  id: number;
  /** Was the whole ayah recited? */
  whole: boolean;
  /** 0: recited, and nothing can be said of it. */
  grade: Grade | 0;
  /** The step into it from the ayah before; 0 when it was not made, or not heard well. */
  join: Grade | 0;
};

/** What a mark says; pauses are already measured by the reciter's own usual silence. */
const SAYS: Partial<Record<Mark["kind"], Grade>> = { opened: 1, alert: 2, pause: 3 };

/** What a recitation says of each ayah it touched. */
export function hear(q: QuranSounds, r: Pick<SittingRecord, "stretches" | "marks" | "way" | "sheikh">): Heard[] {
  // Reciting in the mind, the person is their own judge: «as I said it» is good, not perfect.
  // In a prayer, or before somebody who marked nothing down, nothing was measured. What a sheikh wants to hear again is not firm yet.
  const best: Grade | 0 = !measured(r) ? 0 : r.way === "silent" ? 3 : r.sheikh && !r.sheikh.accepted ? 2 : 4;
  const out = new Map<number, Heard>();
  for (const [from, to] of r.stretches) {
    for (let id = q.ayahOf(from); id <= q.ayahOf(to - 1); id++) {
      const a = q.ayahAt[id]!;
      const b = q.ayahAt[id + 1]!;
      const heard: Heard = { id, whole: from <= a && to >= b, grade: best, join: from < a ? best : 0 };
      let unclear = false;
      for (const m of r.marks) {
        const mine = m.words.filter((w) => w >= a && w < b);
        if (!mine.length) continue;
        if (m.kind === "vague") unclear = true;
        const says = SAYS[m.kind];
        if (!says) continue;
        // A stop before the first word is about the step into the ayah, not about the ayah.
        if (!m.reason && mine[0] === a) {
          heard.join = Math.min(heard.join || says, says) as Grade;
          if (m.kind !== "opened" || mine.length === 1) continue;
        }
        heard.grade = Math.min(heard.grade, says) as Grade;
      }
      if (unclear && heard.grade > 2) heard.grade = 0;
      const before = out.get(id);
      out.set(id, before ? { id, whole: before.whole || heard.whole, grade: worse(before.grade, heard.grade), join: worse(before.join, heard.join) } : heard);
    }
  }
  return [...out.values()];
}

const worse = (a: Grade | 0, b: Grade | 0): Grade | 0 => (a && b ? (Math.min(a, b) as Grade) : a || b);

/**
 * A held ayah after a sitting. A part of an ayah counts only for what slipped in it, or
 * when the part that had slipped before was recited (`mended`): it is not the ayah recited.
 * `read` is when it counts as recited, if that is not when it was (what was missed of the night).
 */
export function after(h: Held, x: Heard, at: number, mended: boolean, read = at): Held {
  const longHeld = h.from === "told" || h.from === "recited";
  const next: Held = { ...h };
  if (x.whole) next.read = Math.max(h.read, read);
  const grade = x.whole || x.grade === 1 || x.grade === 2 ? x.grade : mended && x.grade ? 3 : 0;
  if (grade && !(h.own && h.own.last > at)) next.own = judged(h.own, grade, at, longHeld);
  if (x.join && !(h.join && h.join.last > at)) next.join = judged(h.join, x.join, at, longHeld);
  return next;
}

/** Something newly held. */
export const newlyHeld = (id: number, from: Source, since: number): Held => ({ id, since, from, read: 0, ...(from === "lesson" ? { learned: since } : {}) });
