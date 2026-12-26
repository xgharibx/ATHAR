/**
 * What «الحفظ والتسميع» keeps, in a database of its own for each account of the device: the old section's
 * data is never written. It goes along with the account (rows.ts, travel.ts), but for a sitting that is still
 * going on. No sound is in it: whoever keeps their voice has it apart (mine/store.ts).
 */
import Dexie, { type Table } from "dexie";
import { accountScopedDatabaseName, getAccountStorageOwner, type AccountStorageOwner } from "@/lib/accountStorageScope";
import type { Habits } from "./ear/evidence";
import type { QuranSounds } from "./ear/quran";
import type { Sent } from "./letter/letters";
import type { Portion, Prayer } from "./pray/share";
import { learned, measured, waysOf, without, type SittingRecord, type Told } from "./record";
import { dayOf } from "./tend/day";
import { newlyHeld, type Held, type Source } from "./tend/held";
import { slipped, type Spot } from "./tend/spots";
import { teach, undo } from "./tend/teach";
import { listed, type Span, type Wird } from "./tend/wird";

export type { Spot } from "./tend/spots";
/** Two places that were mixed up: «2:58:6|7:161:7». */
export type ForkRow = { key: string; here: string; there: string; count: number; last: number };
/** A day's wird as it was made in the morning: it stays so until the next day. */
export type Day = {
  day: number;
  wird: Wird;
  /** What it was made for: the plan in force, and how many ayahs were held. */
  wish: string;
  held: number;
  /** What was left of last night when this day began: until when (ms) it may be recited as if in the night, and the moment it then counts for. */
  night?: { spans: Span[]; until: number; at: number } | null;
  /** How many of its ayahs had been recited when the wird was made. */
  caught?: number;
  /** «ما تصلي به»: what each prayer was given, and for which choice of prayers. */
  prayers?: Portion[];
  praying?: string;
  /** When it was made (ms): of two devices' wirds for one day, the first one stands. */
  made?: number;
};

export const BOOKS = "athar-hifz2-v1";
class Hifz2DB extends Dexie {
  sittings!: Table<SittingRecord, number>;
  spots!: Table<Spot, string>;
  forks!: Table<ForkRow, string>;
  kept!: Table<{ key: string; value: unknown }, string>;
  held!: Table<Held, number>;
  constructor(name: string) {
    super(name);
    this.version(1).stores({ sittings: "at", spots: "key, last", forks: "key, last", kept: "key" });
    this.version(2).stores({ held: "id" });
  }
}

const all = new Map<string, Hifz2DB>();
export function database(owner: AccountStorageOwner = getAccountStorageOwner()): Hifz2DB | null {
  if (typeof indexedDB === "undefined") return null;
  const name = accountScopedDatabaseName(BOOKS, owner);
  let d = all.get(name);
  if (!d) all.set(name, (d = new Hifz2DB(name)));
  return d;
}
const open = (): Hifz2DB | null => database();

async function kept<T>(key: string): Promise<T | null> {
  try {
    return ((await open()?.kept.get(key))?.value as T | undefined) ?? null;
  } catch {
    return null;
  }
}

// ——— The sittings ———

/** The sittings of this visit: their pages keep them by themselves. */
const ours = new Set<number>();

/** A sitting that is still going on. If the phone closes the app in the middle, this is what is left of it. */
export async function keepDraft(r: SittingRecord): Promise<void> {
  ours.add(r.at);
  await open()?.kept.put({ key: "draft", value: r });
}
/** It ended with nothing to keep. */
export async function dropDraft(): Promise<void> {
  await open()?.kept.delete("draft");
}
/** What was cut off in an earlier visit becomes a record like the others. */
export async function recoverDraft(q: QuranSounds): Promise<void> {
  const r = await kept<SittingRecord>("draft");
  if (r && !ours.has(r.at)) await saveSitting(q, r);
}

/** So many of the latest sittings, prayers among them, can still be taken back whole. */
const CAN_GO_BACK = 30;

const memory = (d: Hifz2DB) => [d.sittings, d.spots, d.forks, d.kept, d.held] as const;

/** What a sitting says goes into the memory of what is held, of the words that slip, and of the places that are mixed up. */
async function apply(d: Hifz2DB, q: QuranSounds, r: SittingRecord): Promise<void> {
  const from = r.stretches.map(([a, b]) => [q.ayahOf(a), q.ayahOf(b - 1)] as const);
  const rows = (await Promise.all(from.map(([a, b]) => d.held.where("id").between(a, b, true, true).toArray()))).flat();
  const day = (await d.kept.get("day"))?.value as Day | undefined;
  const night = day?.night && dayOf(r.at) === day.day && r.at < day.night.until ? { ids: new Set(listed(day.night.spans)), at: day.night.at } : null;
  const t = teach(q, r, new Map(rows.map((h) => [h.id, h])), new Map((await d.spots.toArray()).map((x) => [x.key, x])), r.lesson ?? day?.wird.fresh ?? null, dayOf, night);
  await d.held.bulkPut(t.held);
  await d.spots.bulkPut(t.spots);
  await d.sittings.put({ ...r, before: t.before });
  for (const m of r.marks.filter(slipped)) {
    if (!m.fork) continue;
    const here = q.key(m.words[0]!);
    const there = q.key(m.there!);
    const before = await d.forks.get(`${here}|${there}`);
    await d.forks.put({ key: `${here}|${there}`, here, there, count: (before?.count ?? 0) + 1, last: r.at });
  }
}

async function takeBack(d: Hifz2DB, q: QuranSounds, r: SittingRecord): Promise<void> {
  const held = new Map((await d.held.bulkGet([...(r.before?.held ?? []).map((h) => h.id), ...(r.before?.learned ?? [])])).flatMap((h) => (h ? [[h.id, h] as const] : [])));
  const spots = new Map((await d.spots.toArray()).map((x) => [x.key, x]));
  const u = undo(r, held, spots);
  await d.held.bulkPut(u.held);
  await d.held.bulkDelete(u.gone);
  await d.spots.bulkPut(u.spots);
  await d.spots.bulkDelete(u.lost);
  const done = new Set([...u.spots.map((x) => x.key), ...u.lost]);
  for (const m of r.marks.filter(slipped)) {
    for (const w of m.words) {
      // Touched again since then, or too long ago to know what was before: one slip less.
      const spot = spots.get(q.key(w));
      if (!spot || done.has(spot.key)) continue;
      if (spot.count > 1) await d.spots.put({ ...spot, count: spot.count - 1 });
      else await d.spots.delete(spot.key);
    }
    if (!m.fork) continue;
    const [here, there] = [q.key(m.words[0]!), q.key(m.there!)];
    const fork = await d.forks.get(`${here}|${there}`);
    if (fork && fork.count > 1) {
      await d.forks.put({ ...fork, count: fork.count - 1 });
      continue;
    }
    if (fork) await d.forks.delete(fork.key);
    // The other place came back only for this one's sake.
    const twin = spots.get(there);
    if (twin && !twin.count && twin.with === here && !done.has(there)) await d.spots.delete(there);
  }
}

export async function saveSitting(q: QuranSounds, r: SittingRecord): Promise<void> {
  const d = open();
  if (!d) return;
  await d.transaction("rw", memory(d), async () => {
    const again = await d.sittings.get(r.at);
    if (again) await takeBack(d, q, again);
    await apply(d, q, r);
    if (((await d.kept.get("draft"))?.value as SittingRecord | undefined)?.at === r.at) await d.kept.delete("draft");
    for (const old of await d.sittings.orderBy("at").reverse().offset(CAN_GO_BACK).limit(3).toArray()) {
      if (!old.before) continue;
      const { before: _, ...rest } = old;
      await d.sittings.put(rest);
    }
  });
}

/** The latest sittings that were measured, the newest first. */
export async function lastSittings(n: number): Promise<SittingRecord[]> {
  return (await open()?.sittings.orderBy("at").reverse().filter(measured).limit(n).toArray()) ?? [];
}
/** Everything recited from one moment to another, in prayer and to people too, the oldest first. */
export async function sittingsBetween(from: number, to: number): Promise<SittingRecord[]> {
  return (await open()?.sittings.where("at").between(from, to, true, false).sortBy("at")) ?? [];
}

/** Recited in a prayer, or to a person: one tap says so, and taking the record away takes it back. */
export async function tellOf(q: QuranSounds, way: Told, spans: Span[], prayer?: Prayer, at = Date.now()): Promise<SittingRecord> {
  const stretches = spans.map(([a, b]): [number, number] => [q.ayahAt[a]!, q.ayahAt[b]!]);
  const r: SittingRecord = { at, ms: 0, way, level: "sheikh", stretches, words: stretches.reduce((n, [a, b]) => n + b - a, 0), marks: [], caught: [], ...(prayer ? { prayer } : {}) };
  await saveSitting(q, r);
  return r;
}
export async function untell(q: QuranSounds, at: number): Promise<void> {
  const r = await getSitting(at);
  if (r) await removeSitting(q, r);
}

export async function getSitting(at: number): Promise<SittingRecord | undefined> {
  return open()?.sittings.get(at);
}

/** The record goes, and with it what it said of the memory. */
export async function removeSitting(q: QuranSounds, r: SittingRecord): Promise<void> {
  const d = open();
  await d?.transaction("rw", memory(d), async () => {
    const old = await d.sittings.get(r.at);
    await d.sittings.delete(r.at);
    if (old) await takeBack(d, q, old);
  });
}

export const getHabits = (): Promise<Habits | null> => kept<Habits>("habits");

/** «قلتُها صحيحة»: the mark leaves the record and the memory, as if it had never been there, and the way this person says that sound is learned. */
export async function saidRight(q: QuranSounds, r: SittingRecord, mark: number): Promise<SittingRecord> {
  const m = r.marks[mark];
  if (!m) return r;
  const after = without(r, mark);
  const d = open();
  if (!d) return after;
  await d.transaction("rw", memory(d), async () => {
    const old = (await d.sittings.get(r.at)) ?? r;
    const latest = old.before !== undefined && (await d.sittings.orderBy("at").last())?.at === r.at;
    if (latest) {
      await takeBack(d, q, old);
      await apply(d, q, { ...after, before: undefined });
    } else {
      // Later sittings have built on it: only the slip itself is taken back.
      await takeBack(d, q, { ...r, marks: [m], before: undefined });
      await d.sittings.put({ ...after, ...(old.before ? { before: old.before } : {}) });
    }
    await learnWays(waysOf({ ...r, marks: [m] }));
  });
  return after;
}

/** «قلتُها صحيحة»: how this person says these sounds, [the sound, what is heard], for every listening after this one. */
export async function learnWays(ways: Array<[number, number]>): Promise<void> {
  const d = open();
  if (!ways.length) return;
  await d?.transaction("rw", d.kept, async () => {
    const before = (await d.kept.get("habits"))?.value as Habits | undefined;
    await d.kept.put({ key: "habits", value: ways.reduce<Habits | null>((h, [sound, heard]) => learned(h, sound, heard), before ?? null) });
  });
}

// ——— The lessons ———

/** How far a lesson has come: so many of its pieces are learned (lesson/pieces.ts), and on which day; `through`: that day's part was gone through to its end. */
export type Progress = { span: Span; done: number; day: number; through: boolean };
/** So many lessons can lie open at once. */
const OPEN = 6;

export async function getProgress(): Promise<Progress[]> {
  return (await kept<Progress[]>("lessons")) ?? [];
}
export async function keepProgress(p: Progress): Promise<void> {
  const d = open();
  await d?.transaction("rw", d.kept, async () => {
    const all = ((await d.kept.get("lessons"))?.value as Progress[] | undefined) ?? [];
    await d.kept.put({ key: "lessons", value: [p, ...all.filter((x) => x.span.join() !== p.span.join())].slice(0, OPEN) });
  });
}

// ——— The forks ———

/** «المفترقات»: the places that were mixed up, as the sittings told them. */
export async function getForks(): Promise<ForkRow[]> {
  return (await open()?.forks.toArray()) ?? [];
}
/** What the person wrote beside a fork, by its two ayahs. */
export const NOTE = "note:";
export async function getNotes(): Promise<Map<string, string>> {
  const rows = (await open()?.kept.where("key").startsWith(NOTE).toArray()) ?? [];
  return new Map(rows.map((r) => [r.key.slice(NOTE.length), String(r.value)]));
}
export async function keepNote(fork: string, note: string): Promise<void> {
  if (note.trim()) await open()?.kept.put({ key: NOTE + fork, value: note.trim() });
  else await open()?.kept.delete(NOTE + fork);
}

// ——— What went to the sheikh ———

/** So many of what was sent are remembered. */
const LETTERS = 40;
export const getLetters = async (): Promise<Sent[]> => (await kept<Sent[]>("letters")) ?? [];
/** It was sent, or something has become of it. */
export async function keepLetter(x: Sent): Promise<void> {
  const d = open();
  await d?.transaction("rw", d.kept, async () => {
    const all = ((await d.kept.get("letters"))?.value as Sent[] | undefined) ?? [];
    await d.kept.put({ key: "letters", value: [x, ...all.filter((l) => l.id !== x.id)].sort((a, b) => b.id - a.id).slice(0, LETTERS) });
  });
}

// ——— What is held ———

export async function getHeld(): Promise<Held[]> {
  return (await open()?.held.toArray()) ?? [];
}
export async function getSpots(): Promise<Spot[]> {
  return (await open()?.spots.toArray()) ?? [];
}

/** These ayahs are held from now on; those that already were stay as they are. */
export async function hold(ids: number[], from: Source, at = Date.now()): Promise<void> {
  const d = open();
  await d?.transaction("rw", d.held, async () => {
    const known = new Set((await d.held.bulkGet(ids)).flatMap((h) => (h ? [h.id] : [])));
    await d.held.bulkPut(ids.filter((id) => !known.has(id)).map((id) => newlyHeld(id, from, at)));
  });
}
/** And these are not. */
export async function release(ids: number[]): Promise<void> {
  await open()?.held.bulkDelete(ids);
}

/** What was recited in this sitting and was not held is held from now on, with what the sitting said of it. */
export async function holdRecited(q: QuranSounds, r: SittingRecord, ids: number[]): Promise<void> {
  const d = open();
  await d?.transaction("rw", memory(d), async () => {
    const old = (await d.sittings.get(r.at)) ?? r;
    const known = new Set((await d.held.bulkGet(ids)).flatMap((h) => (h ? [h.id] : [])));
    await hold(ids, "recited", r.at);
    const { before, ...plain } = old;
    // If the record is deleted they stay held, but not as recited then.
    if (before) await d.sittings.put({ ...old, before: { ...before, held: [...before.held, ...ids.filter((id) => !known.has(id)).map((id) => newlyHeld(id, "recited", r.at))] } });
    const rows = new Map((await d.held.bulkGet(ids)).flatMap((h) => (h ? [[h.id, h] as const] : [])));
    const t = teach(q, plain, rows, new Map(), null, dayOf);
    await d.held.bulkPut(t.held);
  });
}

export const getDay = (): Promise<Day | null> => kept<Day>("day");
export async function keepDay(day: Day): Promise<void> {
  await open()?.kept.put({ key: "day", value: day });
}

/** What was brought in from the old section, so that nothing is brought twice (tend/bring.ts). */
export type Brought = { pages: Record<number, number>; at: number };
export const getBrought = async (): Promise<Brought> => (await kept<Brought>("brought")) ?? { pages: {}, at: 0 };
export async function keepBrought(rows: Held[], spots: Spot[], done: Brought): Promise<void> {
  const d = open();
  await d?.transaction("rw", d.held, d.spots, d.kept, async () => {
    await d.held.bulkPut(rows);
    await d.spots.bulkPut(spots);
    await d.kept.put({ key: "brought", value: done });
  });
}

export type { Span };
