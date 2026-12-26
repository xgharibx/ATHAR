/**
 * What was sent to the sheikh, and his answer taken in. His word stands over the listener's: what he marked is a slip,
 * whatever was heard; what he found right was right, and the app's own mark goes; what he accepted stays in the mushaf
 * as it is.
 */
import type { QuranSounds } from "../ear/quran";
import { getLetters, getSitting, keepLetter, removeSitting, saidRight, saveSitting } from "../db";
import { getTakes, mark } from "../mine/store";
import { SHEIKH, SHEIKH_TAJWEED, type Mark, type SittingRecord } from "../record";
import { RIGHT, SLIP, type Answer, type SheikhMark } from "./post";

export type Sent = {
  /** The letter's number: when it was sent (ms). */
  id: number;
  from: number;
  to: number;
  sheikh: string;
  /** The recitation's record, if it was sent from there; and the pieces of the mushaf that were. */
  record?: number;
  takes: number[];
  /** His answer, and the record it became. */
  answer?: { accepted: boolean; marks: number; record: number; text: string };
};

/** What the sheikh marked, as a record of its own. */
export function recordBy(x: { at: number; from: number; to: number; name: string; accepted: boolean; note: string; marks: SheikhMark[]; letter?: number }): SittingRecord {
  const marks = x.marks
    .filter((m) => m.says !== RIGHT)
    .map((m): Mark => ({ kind: m.says === SLIP ? "alert" : "aside", words: [m.word], reason: m.says === SLIP ? SHEIKH : SHEIKH_TAJWEED, sound: 0, heard: 0, at: 0, ...(m.note ? { note: m.note } : {}) }));
  return {
    at: x.at,
    ms: 0,
    way: "person",
    level: "sheikh",
    stretches: [[x.from, x.to]],
    words: x.to - x.from,
    marks,
    caught: [],
    sheikh: { name: x.name, accepted: x.accepted, ...(x.note ? { note: x.note } : {}), ...(x.letter ? { letter: x.letter } : {}) },
  };
}

/** The app's marks that he found right are taken back, in the record of the recitation he heard. */
export async function overrule(q: QuranSounds, at: number, marks: SheikhMark[]): Promise<void> {
  const right = new Set(marks.filter((m) => m.says === RIGHT).map((m) => m.word));
  let r = right.size ? await getSitting(at) : undefined;
  while (r) {
    const i = r.marks.findIndex((m) => (m.reason > 0 || m.kind === "vague") && m.kind !== "moved" && m.words.some((w) => right.has(w)));
    if (i < 0) return;
    r = await saidRight(q, r, i);
  }
}

/** An answer has come: the number of the record it became, or null when it answers nothing that was sent from here. `anyway`: taken in all the same. */
export async function takeIn(q: QuranSounds, a: Answer, text: string, anyway = false, now = Date.now()): Promise<number | null> {
  const sent = (await getLetters()).find((l) => l.id === a.id && l.from === a.from && l.to === a.to);
  if (!sent && !anyway) return null;
  // Opened again: it is there already.
  if (sent?.answer?.text === text && (await getSitting(sent.answer.record))) return sent.answer.record;
  // He has thought better of it, and sent another.
  const old = sent?.answer && (await getSitting(sent.answer.record));
  if (old) await removeSitting(q, old);
  const name = a.sheikh || sent?.sheikh || "";
  await saveSitting(q, recordBy({ at: now, from: a.from, to: a.to, name, accepted: a.accepted, note: a.note, marks: a.marks, letter: a.id }));
  if (sent?.record) await overrule(q, sent.record, a.marks);
  // Those he heard: after everything was deleted, others may have come by the same numbers.
  const heard = sent?.takes.length ? (await getTakes()).filter((t) => sent.takes.includes(t.id) && t.at <= sent.id && t.from < sent.to && t.to > sent.from) : [];
  for (const t of heard) await mark(t.id, { sheikh: a.accepted ? { name, at: now } : null });
  await keepLetter({ ...(sent ?? { id: a.id, from: a.from, to: a.to, sheikh: name, takes: [] }), answer: { accepted: a.accepted, marks: a.marks.filter((m) => m.says !== RIGHT).length, record: now, text } });
  return now;
}
