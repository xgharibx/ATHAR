/**
 * «الحفظ والتسميع» as it travels with a person: to their other devices with their account (lib/syncClient.ts), and into
 * the backup file. One short line for each thing that is kept: an ayah that is held, a word that slipped, a recitation.
 * So what two devices know is put together line by line (lib/syncMerge.ts), and each writes only what is new to it.
 *
 * What never travels: the voice, a sitting that is still going on, and what belongs to one device.
 */
import type { Habits } from "./ear/evidence";
import type { Brought, Day, ForkRow, Progress } from "./db";
import type { Sent } from "./letter/letters";
import type { Mark, MarkKind, Numbers, SittingRecord } from "./record";
import type { Note } from "./ring";
import type { Settings } from "./settings";
import type { Held, Memory, Source } from "./tend/held";
import type { Spot } from "./tend/spots";

/** `born`: when it began to be kept (ms). It is the same on every device of the person, and another one where it was begun anew: there nothing is missing because it was taken away. */
export type Travel = { born: number; rows: Record<string, string> };

/** So many of the latest recitations travel with their marks, and so many without: when, where and how much. */
export const WHOLE = 60;
export const MOST = 500;

const KINDS: MarkKind[] = ["alert", "opened", "pause", "vague", "moved", "aside"];
const ENDINGS = ["mended", "given", "passed", "moved"] as const;
const WAYS = ["front", "pocket", "silent", "prayed", "person"] as const;
const LEVELS = ["gentle", "sheikh", "contest"] as const;
const PRAYERS = ["fajr", "duha", "dhuhr", "maghrib", "isha", "qiyam", "witr"] as const;
const FROM: Source[] = ["told", "old", "recited", "lesson"];
/** What a person chose, and not what this device can do: the way of reciting, the knock in the ear and their own recordings stay with it. */
export const CHOICES = ["level", "voice", "reciter", "noticed", "plan", "away", "praying", "arda", "ring", "teacher", "taught", "back", "names"] as const satisfies ReadonlyArray<keyof Settings>;

const t = (ms: number): string => Math.max(0, Math.round(ms)).toString(36);
const time = (s: string | undefined): number | null => (s && /^[0-9a-z]{1,10}$/.test(s) ? parseInt(s, 36) : null);
const whole = (s: string | undefined): number | null => (s && /^\d{1,9}$/.test(s) ? Number(s) : null);
const short = (x: number): string => String(Math.round(x * 100) / 100);
const trim = (parts: string[]): string => parts.join("|").replace(/\|+$/, "");
const isInt = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
const ints = (x: unknown): x is number[] => Array.isArray(x) && x.every(isInt);
const pair = (x: unknown): x is [number, number] => ints(x) && x.length === 2 && x[0]! <= x[1]!;
/** An array without the empty places at its end. */
function brief(list: unknown[]): unknown[] {
  let n = list.length;
  while (n && (list[n - 1] === null || list[n - 1] === undefined)) n--;
  return list.slice(0, n).map((x) => x ?? null);
}
function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// ——— An ayah that is held ———

const memory = (m: Memory | undefined, read: number): string => (m ? [short(Math.max(0.01, m.s)), short(m.d), m.last === read ? "" : t(m.last), m.grade].join() : "");
function readMemory(s: string | undefined, read: number): Memory | null | undefined {
  if (!s) return undefined;
  const [strong, hard, last, grade] = s.split(",");
  const at = last ? time(last) : read;
  const m = { s: Number(strong), d: Number(hard), last: at ?? -1, grade: Number(grade) as Memory["grade"] };
  return m.s > 0 && m.d >= 0 && m.last >= 0 && [1, 2, 3, 4].includes(m.grade) ? m : null;
}
/** A moment, or «=» where it is the one it was held since. */
const at = (ms: number, since: number): string => (ms === since ? "=" : t(ms));
const readAt = (s: string | undefined, since: number): number | null => (s === "=" ? since : time(s));

const packHeld = (h: Held): string => trim([String(FROM.indexOf(h.from)), t(h.since), h.learned === undefined ? "" : at(h.learned, h.since), h.read ? at(h.read, h.since) : "", memory(h.own, h.read), memory(h.join, h.read)]);
function readHeld(id: number, s: string): Held | null {
  const [f, a, l, r, o, j] = s.split("|");
  const from = FROM[whole(f) ?? -1];
  const since = time(a);
  if (!from || since === null || id > 6235) return null;
  const learned = l ? readAt(l, since) : undefined;
  const read = r ? readAt(r, since) : 0;
  if (learned === null || read === null) return null;
  const own = readMemory(o, read);
  const join = readMemory(j, read);
  if (own === null || join === null) return null;
  return { id, since, from, ...(learned === undefined ? {} : { learned }), read, ...(own ? { own } : {}), ...(join ? { join } : {}) };
}

// ——— A word that slipped, and two places that were mixed up ———

const WORD = /^\d{1,3}:\d{1,3}:\d{1,3}$/;
const packSpot = (x: Spot): string => trim([String(KINDS.indexOf(x.kind)), String(x.reason), String(x.count), t(x.last), x.well ? String(x.well) : "", x.seen ? t(x.seen) : "", x.with ?? ""]);
function readSpot(key: string, s: string): Spot | null {
  const [k, r, c, l, w, n, other] = s.split("|");
  const kind = KINDS[whole(k) ?? -1];
  const [reason, count, last] = [whole(r), whole(c), time(l)];
  if (!WORD.test(key) || !kind || reason === null || count === null || last === null || (other && !WORD.test(other))) return null;
  return { key, kind, reason, count, last, ...(whole(w) ? { well: whole(w)! } : {}), ...(time(n) ? { seen: time(n)! } : {}), ...(other ? { with: other } : {}) };
}
function readFork(key: string, s: string): ForkRow | null {
  const [here, there] = key.split("|") as [string, string | undefined];
  const [count, last] = [whole(s.split("|")[0]), time(s.split("|")[1])];
  return WORD.test(here) && there && WORD.test(there) && count && last !== null ? { key, here, there, count, last } : null;
}

// ——— A recitation ———

const packMark = (m: Mark): unknown[] =>
  brief([KINDS.indexOf(m.kind), m.words, m.reason, m.sound, m.heard, Math.round(m.at), m.there, m.fork ? 1 : null, m.like, m.ms === undefined ? null : Math.round(m.ms), m.ending ? ENDINGS.indexOf(m.ending) : null, m.note]);
function readMark(raw: unknown): Mark | null {
  if (!Array.isArray(raw)) return null;
  const [k, words, reason, sound, heard, when, there, fork, like, ms, ending, note] = raw as unknown[];
  const kind = isInt(k) ? KINDS[k] : undefined;
  const none = (x: unknown) => x === null || x === undefined;
  if (!kind || !ints(words) || !words.length || ![reason, sound, heard, when].every(isInt) || ![there, like, ms, ending].every((x) => none(x) || isInt(x)) || !(none(note) || typeof note === "string")) return null;
  return {
    kind,
    words,
    reason: reason as number,
    sound: sound as number,
    heard: heard as number,
    at: when as number,
    ...(none(there) ? {} : { there: there as number }),
    ...(fork ? { fork: true as const } : {}),
    ...(none(like) ? {} : { like: like as number }),
    ...(none(ms) ? {} : { ms: ms as number }),
    ...(none(ending) || !ENDINGS[ending as number] ? {} : { ending: ENDINGS[ending as number]! }),
    ...(note ? { note: note as string } : {}),
  };
}

const counted = (r: SittingRecord): Numbers => {
  if (r.light) return r.light;
  const n = (kind: MarkKind) => r.marks.filter((m) => m.kind === kind).length;
  return { alerts: n("alert"), opened: n("opened"), pauses: n("pause"), vague: n("vague") };
};
/** With its marks, or without them: only how many of each. */
export function packSitting(r: SittingRecord, light = false): string {
  const plain = Boolean(r.light) || (light && r.marks.length + r.caught.length > 0);
  const n = counted(r);
  const sheikh = r.sheikh ? brief([r.sheikh.name, r.sheikh.accepted ? 1 : 0, r.sheikh.note, r.sheikh.letter]) : null;
  const what = [Math.round(r.ms), WAYS.indexOf(r.way), LEVELS.indexOf(r.level), r.stretches, r.words, r.prayer ? PRAYERS.indexOf(r.prayer) : null, sheikh, r.lesson ?? null];
  return JSON.stringify(plain ? [...what, [n.alerts, n.opened, n.pauses, n.vague]] : brief([...what, null, r.marks.length ? r.marks.map(packMark) : null, r.caught.length ? r.caught : null]));
}
function readSitting(when: number, s: string): SittingRecord | null {
  const raw = parse(s);
  if (!Array.isArray(raw)) return null;
  const [ms, w, l, stretches, words, p, by, lesson, numbers, marks, caught] = raw as unknown[];
  const way = isInt(w) ? WAYS[w] : undefined;
  const level = isInt(l) ? LEVELS[l] : undefined;
  if (!isInt(ms) || !way || !level || !Array.isArray(stretches) || !stretches.every(pair) || !isInt(words)) return null;
  if (lesson && !pair(lesson)) return null;
  const prayer = isInt(p) ? PRAYERS[p] : undefined;
  const read = Array.isArray(marks) ? marks.map(readMark) : [];
  if (read.some((m) => !m) || (caught && !ints(caught))) return null;
  const [name, accepted, note, letter] = Array.isArray(by) ? (by as unknown[]) : [];
  return {
    at: when,
    ms,
    way,
    ...(prayer ? { prayer } : {}),
    level,
    stretches: stretches as Array<[number, number]>,
    words,
    marks: read as Mark[],
    caught: (caught as number[] | undefined) ?? [],
    ...(typeof name === "string" ? { sheikh: { name, accepted: accepted === 1, ...(typeof note === "string" ? { note } : {}), ...(isInt(letter) ? { letter } : {}) } } : {}),
    ...(lesson ? { lesson: lesson as [number, number] } : {}),
    ...(ints(numbers) && numbers.length === 4 ? { light: { alerts: numbers[0]!, opened: numbers[1]!, pauses: numbers[2]!, vague: numbers[3]! } } : {}),
  };
}

// ——— What went to the sheikh ———

/** The pieces of the mushaf that were sent lie on the phone they were recited on. */
const packLetter = (x: Sent): string => JSON.stringify(brief([x.from, x.to, x.sheikh, x.record, x.answer ? [x.answer.accepted ? 1 : 0, x.answer.marks, x.answer.record, x.answer.text] : null]));
function readLetter(id: number, s: string): Sent | null {
  const raw = parse(s);
  if (!Array.isArray(raw)) return null;
  const [from, to, sheikh, record, answer] = raw as unknown[];
  if (!isInt(from) || !isInt(to) || typeof sheikh !== "string") return null;
  const [accepted, marks, became, text] = Array.isArray(answer) ? (answer as unknown[]) : [];
  return {
    id,
    from,
    to,
    sheikh,
    ...(isInt(record) ? { record } : {}),
    takes: [],
    ...(isInt(marks) && isInt(became) && typeof text === "string" ? { answer: { accepted: accepted === 1, marks, record: became, text } } : {}),
  };
}

// ——— The day ———

const spansIn = (x: unknown): boolean => Array.isArray(x) && x.every(pair);
function readDay(s: string): Day | null {
  const d = parse(s) as Partial<Day> | undefined;
  const w = d?.wird;
  const good =
    d && typeof d === "object" && isInt(d.day) && typeof d.wish === "string" && isInt(d.held) && w && typeof w === "object" && spansIn(w.near) && spansIn(w.cycle) && (w.fresh === null || pair(w.fresh)) &&
    Array.isArray(w.weak) && w.weak.every((x) => isInt(x?.ayah) && pair(x.words)) && typeof w.time === "object" && [w.days, w.since, w.round].every((n) => typeof n === "number") &&
    (!d.night || (spansIn(d.night.spans) && isInt(d.night.until) && isInt(d.night.at))) && (!d.prayers || (Array.isArray(d.prayers) && d.prayers.every((p) => PRAYERS.includes(p?.prayer) && spansIn(p.spans))));
  return good ? (d as Day) : null;
}
function readWord(s: string): Note | null {
  const n = parse(s) as Partial<Note> | undefined;
  return n && isInt(n.day) && typeof n.done === "boolean" && [n.today, n.later, n.from].every((x) => typeof x === "string") && [n.until, n.left, n.pages].every((x) => typeof x === "number" && x >= 0) ? (n as Note) : null;
}

// ——— All of it ———

export type Kept = {
  held: Held[];
  spots: Spot[];
  forks: ForkRow[];
  /** What was written beside a fork. */
  notes: Array<[string, string]>;
  habits: Habits | null;
  lessons: Progress[];
  letters: Sent[];
  brought: Brought | null;
  day: Day | null;
  /** The latest first. */
  sittings: SittingRecord[];
  word: Note | null;
  choices: Partial<Settings>;
};
export const NOTHING: Kept = { held: [], spots: [], forks: [], notes: [], habits: null, lessons: [], letters: [], brought: null, day: null, sittings: [], word: null, choices: {} };

/** Everything as lines. */
export function pack(k: Kept): Record<string, string> {
  const rows: Record<string, string> = {};
  for (const h of k.held) rows[`h${h.id}`] = packHeld(h);
  for (const x of k.spots) rows[`s${x.key}`] = packSpot(x);
  for (const x of k.forks) rows[`f${x.key}`] = trim([String(x.count), t(x.last)]);
  for (const [fork, note] of k.notes) rows[`n${fork}`] = note;
  for (const [c, n] of k.habits?.said ?? []) rows[`a${c}`] = String(Math.round(n));
  for (const [c, o, n] of k.habits?.took ?? []) rows[`a${c}.${o}`] = String(Math.round(n));
  for (const p of k.lessons) rows[`p${p.span.join("-")}`] = [p.done, p.day, p.through ? 1 : 0].join("|");
  for (const x of k.letters) rows[`l${t(x.id)}`] = packLetter(x);
  if (k.brought) {
    rows.b = t(k.brought.at);
    for (const [page, n] of Object.entries(k.brought.pages)) rows[`b${page}`] = t(n);
  }
  if (k.day) rows.d = JSON.stringify(k.day);
  k.sittings.slice(0, MOST).forEach((r, i) => (rows[`r${t(r.at)}`] = packSitting(r, i >= WHOLE)));
  if (k.word) rows.w = JSON.stringify(k.word);
  for (const [field, value] of Object.entries(k.choices)) rows[`o${field}`] = JSON.stringify(value);
  return rows;
}

/** And back. A line that cannot be read is left out: whatever came with it stands. */
export function unpack(rows: Record<string, string>): Kept {
  const k: Kept = { ...NOTHING, held: [], spots: [], forks: [], notes: [], lessons: [], letters: [], sittings: [], choices: {} };
  const habits: Habits = { said: [], took: [] };
  const pages: Record<number, number> = {};
  const push = <T>(list: T[], x: T | null) => void (x && list.push(x));
  for (const [key, value] of Object.entries(rows)) {
    if (typeof value !== "string") continue;
    const rest = key.slice(1);
    switch (key[0]) {
      case "h": {
        const id = whole(rest);
        push(k.held, id === null ? null : readHeld(id, value));
        break;
      }
      case "s": push(k.spots, readSpot(rest, value)); break;
      case "f": push(k.forks, readFork(rest, value)); break;
      case "n": if (rest && value.trim()) k.notes.push([rest, value]); break;
      case "a": {
        const [c, o] = rest.split(".").map((x) => whole(x)) as [number | null, number | null | undefined];
        const n = whole(value);
        if (!c || !n) break;
        if (o) habits.took.push([c, o, n]);
        else if (o === undefined) habits.said.push([c, n]);
        break;
      }
      case "p": {
        const span = rest.split("-").map((x) => whole(x));
        const [done, day, through] = value.split("|").map((x) => whole(x)) as [number | null, number | null, number | null];
        if (pair(span) && done !== null && day !== null) k.lessons.push({ span, done, day, through: through === 1 });
        break;
      }
      case "l": {
        const id = time(rest);
        push(k.letters, id === null ? null : readLetter(id, value));
        break;
      }
      case "b": {
        const when = time(value);
        const page = whole(rest);
        if (when === null) break;
        if (!rest) k.brought = { pages, at: when };
        else if (page && page <= 604) pages[page] = when;
        break;
      }
      case "d": if (!rest) k.day = readDay(value); break;
      case "r": {
        const when = time(rest);
        push(k.sittings, when === null ? null : readSitting(when, value));
        break;
      }
      case "w": if (!rest) k.word = readWord(value); break;
      case "o": {
        const field = CHOICES.find((x) => x === rest);
        const what = parse(value);
        if (field && what !== undefined) Object.assign(k.choices, { [field]: what });
        break;
      }
    }
  }
  if (habits.said.length || habits.took.length) k.habits = habits;
  k.sittings.sort((x, y) => y.at - x.at);
  return k;
}

const isTravel = (x: unknown): x is Travel => Boolean(x) && typeof x === "object" && isInt((x as Travel).born) && typeof (x as Travel).rows === "object" && (x as Travel).rows !== null && !Array.isArray((x as Travel).rows);
/** What came from elsewhere, as it is kept here: only what can be read, and no more of it than is carried. */
export const readTravel = (raw: unknown): Travel | null => (isTravel(raw) ? { born: raw.born, rows: pack(unpack(raw.rows)) } : null);

// ——— Two devices ———

const later = (a: Memory | undefined, b: Memory | undefined): Memory | undefined => (!a ? b : !b ? a : a.last !== b.last ? (a.last > b.last ? a : b) : a.s >= b.s ? a : b);

/**
 * Both devices have changed the same line since they last met. What was recited last says how it stands, on both alike,
 * whichever of them asks; for words and choices of the person (null) the newer writer does.
 */
export function pickRow(key: string, a: string, b: string): string | null {
  const most = a > b ? a : b;
  const by = (x: number[], y: number[]): string => {
    const i = x.findIndex((n, j) => n !== y[j]);
    return i < 0 ? most : x[i]! > y[i]! ? a : b;
  };
  const numbers = (s: string) => s.split("|").map((x) => whole(x) ?? 0);
  switch (key[0]) {
    case "h": {
      const [x, y] = [readHeld(0, a), readHeld(0, b)];
      if (!x || !y) return x ? a : b;
      const first = x.since !== y.since ? (x.since < y.since ? x : y) : most === a ? x : y;
      const own = later(x.own, y.own);
      const join = later(x.join, y.join);
      return packHeld({ ...first, read: Math.max(x.read, y.read), own, join });
    }
    case "s": {
      const [x, y] = [readSpot("1:1:1", a), readSpot("1:1:1", b)];
      if (!x || !y) return x ? a : b;
      return by([Math.max(x.last, x.seen ?? 0), x.count], [Math.max(y.last, y.seen ?? 0), y.count]);
    }
    case "f": {
      const [x, y] = [a, b].map((s) => s.split("|")) as [string[], string[]];
      return trim([String(Math.max(whole(x[0]) ?? 0, whole(y[0]) ?? 0)), t(Math.max(time(x[1]) ?? 0, time(y[1]) ?? 0))]);
    }
    case "a": return by(numbers(a), numbers(b));
    case "b": return by([time(a) ?? 0], [time(b) ?? 0]);
    case "p": return by(numbers(a), numbers(b));
    // The one that has his answer.
    case "l": return by([readLetter(0, a)?.answer ? 1 : 0], [readLetter(0, b)?.answer ? 1 : 0]);
    case "d": {
      const [x, y] = [readDay(a), readDay(b)];
      if (!x || !y) return x ? a : b;
      // Of one day the wird that was made first: it is the one that was begun.
      return by([x.day, -(x.made ?? 0)], [y.day, -(y.made ?? 0)]);
    }
    case "w": {
      const [x, y] = [readWord(a), readWord(b)];
      if (!x || !y) return x ? a : b;
      return by([x.day, x.done ? 1 : 0, -x.left], [y.day, y.done ? 1 : 0, -y.left]);
    }
    default: return null;
  }
}
