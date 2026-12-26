// @vitest-environment jsdom
/**
 * «الحفظ والتسميع» goes along with its person: its data as lines and back (src/hifz2/rows.ts), what two devices know put
 * together line by line (src/lib/syncMerge.ts), and the copy that the sync and the backup take, kept in step with the
 * database (src/hifz2/travel.ts). Another account of this browser stands in for another device.
 */
import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getAccountStorageOwner, setAccountStorageOwner, type AccountStorageOwner } from "@/lib/accountStorageScope";
import { kindForField, mergeDoc } from "@/lib/syncMerge";
import { dropDraft, getDay, getForks, getHabits, getHeld, getLetters, getNotes, getProgress, getSitting, getSpots, hold, keepDay, keepDraft, keepLetter, keepNote, keepProgress, lastSittings, learnWays, release, removeSitting, saveSitting, type Day } from "@/hifz2/db";
import { LETTER_CHANGED } from "@/hifz2/ear/evidence";
import { QuranSounds } from "@/hifz2/ear/quran";
import { numbersOf, type Mark, type SittingRecord } from "@/hifz2/record";
import { keepNote as keepWord, readNote } from "@/hifz2/ring";
import { MOST, NOTHING, pack, pickRow, readTravel, unpack, WHOLE, type Kept, type Travel } from "@/hifz2/rows";
import { DEFAULTS, getSettings, setSettings } from "@/hifz2/settings";
import { adoptHifz2, exportHifz2, onArrival, onTravel, travelReady } from "@/hifz2/travel";
import type { Held } from "@/hifz2/tend/held";

let q: QuranSounds;
beforeAll(() => void (q = new QuranSounds(new Uint8Array(gunzipSync(readFileSync("public/data/hifz2/words.bin.gz"))))));

const T = Date.UTC(2026, 11, 20, 5);
const DAY = 86_400_000;
const mark = (more: Partial<Mark> = {}): Mark => ({ kind: "alert", words: [q.first(2, 58) + 5], reason: LETTER_CHANGED, sound: 3, heard: 4, there: q.first(7, 161) + 6, fork: true, at: 1200.4, ending: "mended", ...more });
const sitting = (at: number, marks: Mark[] = [], more: Partial<SittingRecord> = {}): SittingRecord => ({ at, ms: 60_000, way: "front", level: "sheikh", stretches: [[q.first(2, 58), q.after(2, 59)]], words: 30, marks, caught: [], ...more });
const day = (n: number, made: number): Day => ({ day: n, wish: "20,,none,back", held: 2, made, night: null, caught: 0, wird: { near: [[1, 3]], cycle: [[10, 20], [30, 31]], weak: [{ ayah: 4, words: [60, 64], likely: 0.5 }], fresh: null, time: { near: 12.5, cycle: 80.25, weak: 3, fresh: 0 }, days: 14, since: n - 3, round: 14, lightened: false, over: null } });
/** Random, and the same every time. */
let seed = 11;
const random = (n: number) => (seed = (seed * 16807) % 2147483647) % n;

const kept = (more: Partial<Kept>): Kept => ({ ...NOTHING, ...more });
const again = (rows: Record<string, string>) => pack(unpack(JSON.parse(JSON.stringify(rows)) as Record<string, string>));

describe("everything as lines, and back", () => {
  it("what is held, whatever is known of each ayah", () => {
    const held = Array.from({ length: 1500 }, (_, i): Held => {
      const since = T - random(400) * DAY - random(1000);
      const read = random(3) ? since + random(300) * DAY : 0;
      const memory = () => ({ s: 0.4 + random(90_000) / 997, d: 1 + random(9000) / 1001, last: random(2) ? read || since : since + random(200) * DAY, grade: (1 + random(4)) as 1 | 2 | 3 | 4 });
      return { id: i * 4, since, from: (["told", "old", "recited", "lesson"] as const)[random(4)]!, read, ...(random(4) ? {} : { learned: random(2) ? since : since + 5 }), ...(random(3) ? { own: memory() } : {}), ...(random(2) ? { join: memory() } : {}) };
    });
    const rows = pack(kept({ held }));
    expect(Object.keys(rows)).toHaveLength(1500);
    const back = unpack(rows).held;
    for (const [i, h] of held.entries()) {
      const b = back[i]!;
      expect({ ...b, own: b.own && { ...b.own, s: 0, d: 0 }, join: b.join && { ...b.join, s: 0, d: 0 } }).toEqual({ ...h, own: h.own && { ...h.own, s: 0, d: 0 }, join: h.join && { ...h.join, s: 0, d: 0 } });
      if (h.own) expect(b.own!.s).toBeCloseTo(h.own.s, 1);
    }
    // Written and read once more, not a letter is different: two devices never send each other the same thing for ever.
    expect(again(rows)).toEqual(rows);
    // The whole Quran, every ayah of it heard, is some 250 KB; the server takes 4 MB.
    expect((JSON.stringify(rows).length / 1500) * 6236).toBeLessThan(400_000);
  });

  it("the rest: slips, forks, notes, habits, lessons, letters, the day, recitations and choices", () => {
    const all = kept({
      spots: [{ key: "2:58:6", kind: "alert", reason: 3, count: 2, last: T, well: 1, seen: T + DAY, with: "7:161:7" }, { key: "7:161:7", kind: "alert", reason: 3, count: 0, last: T }],
      forks: [{ key: "2:58:6|7:161:7", here: "2:58:6", there: "7:161:7", count: 2, last: T }],
      notes: [["2:58|7:161", "في البقرة: ادخلوا | وفي الأعراف: اسكنوا"]],
      habits: { said: [[4, 2]], took: [[4, 9, 3]] },
      lessons: [{ span: [6231, 6235], done: 2, day: 20_800, through: true }],
      letters: [{ id: T, from: 10, to: 20, sheikh: "أبو بكر", record: T - 5, takes: [], answer: { accepted: true, marks: 1, record: T + 5, text: "x" } }],
      brought: { at: T, pages: { 604: T, 603: T - DAY } },
      day: day(20_801, T),
      sittings: [sitting(T, [mark(), mark({ kind: "pause", words: [q.first(2, 59)], there: undefined, fork: undefined, ending: undefined, ms: 4200, at: 9000 })], { caught: [5, 9], lesson: [6231, 6235] }), sitting(T - 5, [mark({ note: "أعدها" })], { way: "person", sheikh: { name: "أبو بكر", accepted: false, letter: T } }), sitting(T - 9, [], { way: "prayed", prayer: "witr" })],
      word: { day: 20_801, done: false, today: "وردك", later: "غدًا", until: T, left: 300, from: "البقرة ٥٨", pages: 2.4 },
      choices: { plan: { minutes: 25, cycle: 30, fresh: "half", order: "front" }, away: true },
    });
    const rows = pack(all);
    const back = unpack(rows);
    const round = (r: SittingRecord): SittingRecord => ({ ...r, marks: r.marks.map((m) => JSON.parse(JSON.stringify({ ...m, at: Math.round(m.at) })) as Mark) });
    expect(back).toEqual({ ...all, sittings: all.sittings.map(round) });
    expect(again(rows)).toEqual(rows);
  });

  it("a line that means nothing is left out, and nothing else with it", () => {
    const rows = pack(kept({ held: [{ id: 5, since: T, from: "told", read: 0 }] }));
    const bad = { h9999: "0|abc", h7: "9|abc", hx: "0|abc", "s1:1": "0|0|1|abc", "s2:58:6": "0|0", f1: "1|abc", r1: "[]", rzzz: "{", d: "{\"day\":3}", w: "null", oplan: "nonsense", otheme: "1", l1: "[1]", p5: "1|2|3", b999: "abc", zz: "?" };
    const read = readTravel({ born: 3, rows: { ...rows, ...bad, h8: 7 } });
    expect(read).toEqual({ born: 3, rows });
    for (const no of [null, undefined, 3, [], { rows: {} }, { born: "x", rows: {} }, { born: 1, rows: [] }]) expect(readTravel(no)).toBeNull();
  });

  it("the latest recitations whole, those before them without their marks, and no more than so many", () => {
    const sittings = Array.from({ length: MOST + 20 }, (_, i) => sitting(T - i * 1000, [mark(), mark({ kind: "opened" })]));
    const back = unpack(pack(kept({ sittings }))).sittings;
    expect(back).toHaveLength(MOST);
    expect(back[WHOLE - 1]!.marks).toHaveLength(2);
    expect(back[WHOLE]!).toMatchObject({ marks: [], light: { alerts: 1, opened: 1, pauses: 0, vague: 0 }, words: 30 });
    expect(numbersOf(back[WHOLE]!)).toEqual({ alerts: 1, opened: 1, pauses: 0, vague: 0 });
    // One in which nothing was marked is as it is: nothing of it stayed anywhere.
    expect(unpack(pack(kept({ sittings: sittings.map((r) => ({ ...r, marks: [] })) }))).sittings.at(-1)!.light).toBeUndefined();
  });
});

describe("two devices changed the same line", () => {
  const line = (more: Partial<Kept>) => Object.entries(pack(kept(more)))[0]!;
  const both = (a: Partial<Kept>, b: Partial<Kept>) => {
    const [[key, x], [other, y]] = [line(a), line(b)];
    expect(other).toBe(key);
    const one = pickRow(key, x, y);
    // Whichever of them asks.
    expect(pickRow(key, y, x)).toBe(one);
    return one === null ? null : unpack({ [key]: one });
  };

  it("an ayah: what was recited last says how firm it is, of the ayah and of the step into it apart", () => {
    const base = { id: 5, since: T, from: "told" as const };
    const own = (s: number, last: number) => ({ s, d: 5, last, grade: 3 as const });
    const one = both({ held: [{ ...base, read: T + 9, own: own(2, T + 9), join: own(7, T + 1) }] }, { held: [{ ...base, read: T + 5, own: own(9, T + 5), join: own(8, T + 5) }] })!.held[0]!;
    expect(one).toMatchObject({ read: T + 9, own: { s: 2 }, join: { s: 8 } });
  });

  it("a slip, a fork, a lesson, an answer, a day and its word", () => {
    const spot = { key: "2:58:6", kind: "alert" as const, reason: 3, count: 1, last: T };
    expect(both({ spots: [{ ...spot, well: 1, seen: T + 9 }] }, { spots: [{ ...spot, count: 2, last: T + 5 }] })!.spots[0]).toMatchObject({ well: 1 });
    const fork = { key: "2:58:6|7:161:7", here: "2:58:6", there: "7:161:7" };
    expect(both({ forks: [{ ...fork, count: 2, last: T }] }, { forks: [{ ...fork, count: 1, last: T + 9 }] })!.forks[0]).toMatchObject({ count: 2, last: T + 9 });
    expect(both({ lessons: [{ span: [1, 4], done: 2, day: 8, through: false }] }, { lessons: [{ span: [1, 4], done: 1, day: 9, through: true }] })!.lessons[0]!.done).toBe(2);
    const letter = { id: T, from: 1, to: 2, sheikh: "س", takes: [] };
    expect(both({ letters: [letter] }, { letters: [{ ...letter, answer: { accepted: true, marks: 0, record: 1, text: "x" } }] })!.letters[0]!.answer).toBeDefined();
    // Two wirds for one day: the one that was made first is the one that was begun.
    expect(both({ day: day(5, T + 9) }, { day: day(5, T) })!.day!.made).toBe(T);
    expect(both({ day: day(6, T + 9) }, { day: day(5, T) })!.day!.day).toBe(6);
    const word = { day: 5, done: false, today: "", later: "", until: 1, left: 60, from: "", pages: 1 };
    expect(both({ word }, { word: { ...word, done: true, left: 0 } })!.word!.done).toBe(true);
  });

  it("for a choice or a note the newer writer decides", () => {
    expect(both({ choices: { away: true } }, { choices: { away: false } })).toBeNull();
    expect(both({ notes: [["a", "x"]] }, { notes: [["a", "y"]] })).toBeNull();
  });
});

describe("what the account carries", () => {
  const h = (id: number, read = 0) => ({ [`h${id}`]: pack(kept({ held: [{ id, since: T, from: "told", read }] }))[`h${id}`]! });
  const doc = (rows: Record<string, string>, born = 7): Travel => ({ born, rows });
  const merge = (local: unknown, remote: unknown, base?: unknown) =>
    mergeDoc(local === undefined ? {} : { hifz2: local }, remote === undefined ? {} : { hifz2: remote }, { base: base === undefined ? null : { hifz2: base }, remoteNewer: true }).hifz2 as Travel | undefined;

  it("lies with what seldom changes, not with the settings, which are sent at every page read", () => {
    expect(kindForField("hifz2")).toBe("favorites");
  });

  it("the first time everything of both; later what one took away is gone on both", () => {
    expect(Object.keys(merge(doc(h(1), 9), doc(h(2), 8))!.rows).sort()).toEqual(["h1", "h2"]);
    expect(merge(doc(h(1), 9), doc(h(2), 8))!.born).toBe(8);
    const base = doc({ ...h(1), ...h(2) });
    expect(merge(doc(h(1)), base, base)!.rows).toEqual(h(1));
    // Recited there meanwhile: then it stays.
    expect(Object.keys(merge(doc(h(1)), doc({ ...h(1), ...h(2, T + 5) }), base)!.rows)).toEqual(["h1", "h2"]);
  });

  it("a device that lost its database, or an older version without it, takes nothing away", () => {
    const base = doc({ ...h(1), ...h(2) });
    expect(merge(doc({}, 99), base, base)!.rows).toEqual(base.rows);
    expect(merge(undefined, base, base)).toEqual(base);
    expect(merge(base, undefined, base)).toEqual(base);
    expect(merge(undefined, undefined, base)).toBeUndefined();
  });

  it("after any exchange both have the same, and the next one brings nothing", () => {
    let [a, b, cloud] = [doc({}, 5), doc({}, 5), doc({}, 5)];
    let [baseA, baseB] = [cloud, cloud];
    const act = (d: Travel): Travel => {
      const rows = { ...d.rows };
      for (let i = 0; i < 6; i++) {
        const id = random(12);
        if (random(3)) Object.assign(rows, h(id, T + random(50) * DAY));
        else delete rows[`h${id}`];
      }
      return { ...d, rows };
    };
    for (let turn = 0; turn < 200; turn++) {
      [a, b] = [act(a), act(b)];
      cloud = a = merge(a, cloud, baseA)!;
      baseA = cloud;
      cloud = b = merge(b, cloud, baseB)!;
      baseB = cloud;
      cloud = a = merge(a, cloud, baseA)!;
      baseA = cloud;
      expect(a).toEqual(b);
      expect(merge(b, cloud, baseB)).toEqual(b);
    }
  });
});

describe("the copy that goes along, and what comes", () => {
  let n = 0;
  let [here, there]: AccountStorageOwner[] = ["local", "local"];
  beforeEach(() => {
    localStorage.clear();
    [here, there] = [`user:a${++n}`, `user:b${n}`];
    setAccountStorageOwner(here!);
    setSettings({ ...DEFAULTS });
  });
  afterEach(() => setAccountStorageOwner("local"));
  const copy = async () => {
    await travelReady();
    return exportHifz2();
  };
  /** What goes from one device comes to the other. */
  const send = async (from: AccountStorageOwner, to: AccountStorageOwner) => {
    setAccountStorageOwner(from);
    const doc = JSON.parse(JSON.stringify(await copy())) as Travel;
    setAccountStorageOwner(to);
    const mine = await copy();
    const next = mergeDoc(mine ? { hifz2: mine } : {}, { hifz2: doc }, { base: null, remoteNewer: true }).hifz2;
    await adoptHifz2(next);
    return next as Travel;
  };

  it("is nothing until something is kept", async () => {
    expect(await copy()).toBeUndefined();
    await hold([1, 2], "told", T);
    const first = await copy();
    expect(Object.keys(first!.rows).sort()).toEqual(["h1", "h2"]);
    // And when the last of it is let go, that is known elsewhere too.
    await release([1, 2]);
    expect(await copy()).toEqual({ born: first!.born, rows: {} });
  });

  it("everything a person did on one device is on the other", async () => {
    setSettings({ plan: { minutes: 30, cycle: null, fresh: "none", order: "back" }, level: "gentle", way: "pocket", mine: { ...DEFAULTS.mine, on: true } });
    await hold([64, 65, 1114], "told", T);
    await saveSitting(q, sitting(T + 5, [mark()]));
    await saveSitting(q, sitting(T + 9, [], { way: "prayed", prayer: "witr" }));
    await keepNote("2:58|7:161", "ادخلوا، واسكنوا");
    await keepProgress({ span: [6231, 6235], done: 1, day: 9, through: false });
    await keepLetter({ id: T, from: 1, to: 9, sheikh: "أبو بكر", takes: [4, 5] });
    await learnWays([[4, 9]]);
    const habits = await getHabits();
    await keepDay(day(20_801, T));
    keepWord({ day: 20_801, done: true, today: "", later: "", until: T, left: 0, from: "", pages: 3 });
    const gone = await send(here!, there!);
    expect(await copy()).toEqual(gone);
    expect((await getHeld()).map((h) => h.id)).toEqual([64, 65, 1114]);
    expect((await getSpots()).map((x) => x.key)).toEqual(["2:58:6", "7:161:7"]);
    expect(await getForks()).toHaveLength(1);
    expect((await getNotes()).get("2:58|7:161")).toBe("ادخلوا، واسكنوا");
    expect((await getProgress())[0]).toMatchObject({ span: [6231, 6235], done: 1 });
    expect(await getHabits()).toEqual(habits);
    expect(await getDay()).toEqual(day(20_801, T));
    expect(readNote()!.done).toBe(true);
    // The pieces of the voice stay where they were recited.
    expect((await getLetters())[0]!.takes).toEqual([]);
    expect((await getSitting(T + 5))!.marks[0]).toMatchObject({ kind: "alert", ending: "mended" });
    expect(await lastSittings(9)).toHaveLength(1);
    // What a person chose came; the way of reciting and their own recordings are this device's matter.
    expect(getSettings()).toMatchObject({ level: "gentle", way: "front", mine: { on: false }, plan: { minutes: 30 } });
  });

  it("a record deleted there goes here too; one that came can be deleted, and takes its slip back", async () => {
    await hold([64], "told", T);
    await saveSitting(q, sitting(T + 5, [mark()]));
    await send(here!, there!);
    await removeSitting(q, (await getSitting(T + 5))!);
    expect(await getSpots()).toEqual([]);
    const without = (await copy())!;
    setAccountStorageOwner(here!);
    const mine = (await copy())!;
    const next = mergeDoc({ hifz2: mine }, { hifz2: without }, { base: { hifz2: mine }, remoteNewer: true }).hifz2;
    await adoptHifz2(next);
    expect(await getSitting(T + 5)).toBeUndefined();
    expect(await getSpots()).toEqual([]);
    expect((await getHeld()).map((h) => h.id)).toEqual([64]);
  });

  it("what is known here and does not travel stays: before a sitting, the pieces of the voice, old records and their marks", async () => {
    await hold([64], "told", T);
    for (let i = 0; i < WHOLE + 3; i++) await saveSitting(q, sitting(T + i * 1000, [mark()]));
    await keepLetter({ id: T, from: 1, to: 9, sheikh: "س", takes: [4] });
    const mine = (await copy())!;
    // Something small comes from elsewhere.
    const more = pack(kept({ held: [{ id: 99, since: T, from: "told", read: 0 }], letters: [{ id: T, from: 1, to: 9, sheikh: "س", takes: [], answer: { accepted: true, marks: 0, record: 1, text: "x" } }] }));
    await adoptHifz2({ born: mine.born, rows: { ...mine.rows, ...more } });
    expect((await getLetters())[0]).toMatchObject({ takes: [4], answer: { accepted: true } });
    expect((await getSitting(T))!.marks).toHaveLength(1);
    expect((await getSitting(T + (WHOLE + 2) * 1000))!.before).toBeDefined();
    expect(await copy()).toEqual({ born: mine.born, rows: { ...mine.rows, ...more } });
    // More was recited elsewhere than is carried: what is older here is not deleted for that.
    const many = Object.fromEntries(Array.from({ length: MOST }, (_, i) => Object.entries(pack(kept({ sittings: [sitting(T + DAY + i * 1000)] })))[0]!));
    await adoptHifz2({ born: mine.born, rows: { ...more, ...many } });
    expect(await getSitting(T)).toBeDefined();
    expect(Object.keys((await copy())!.rows).filter((k) => k[0] === "r")).toHaveLength(MOST);
  });

  it("tells of what the person did, once, and not of what came nor of a sitting that is still going on", async () => {
    await hold([1], "told", T);
    const told = vi.fn();
    const came = vi.fn();
    const stops = [onTravel(told), onArrival(came)];
    await copy();
    const settle = async () => {
      await new Promise((r) => setTimeout(r, 750));
      await travelReady();
    };
    await settle();
    expect(told).not.toHaveBeenCalled();
    await keepDraft(sitting(T + 1));
    await dropDraft();
    setSettings({ way: "silent" });
    await settle();
    expect(told).not.toHaveBeenCalled();
    await hold([2, 3], "told", T);
    await hold([4], "told", T);
    await settle();
    expect(told).toHaveBeenCalledTimes(1);
    setSettings({ away: true });
    await settle();
    expect(told).toHaveBeenCalledTimes(2);
    const mine = exportHifz2()!;
    await adoptHifz2({ born: mine.born, rows: { ...mine.rows, ...pack(kept({ held: [{ id: 50, since: T, from: "told", read: 0 }] })) } });
    await settle();
    expect(came).toHaveBeenCalledTimes(1);
    expect(told).toHaveBeenCalledTimes(2);
    stops.forEach((f) => f());
  });

  it("another account of the device has its own", async () => {
    await hold([1], "told", T);
    setSettings({ level: "contest" });
    await copy();
    setAccountStorageOwner(there!);
    expect(exportHifz2()).toBeUndefined();
    expect(await copy()).toBeUndefined();
    expect(getSettings().level).toBe("sheikh");
    expect(await getHeld()).toEqual([]);
    setAccountStorageOwner(here!);
    expect(getSettings().level).toBe("contest");
    expect(Object.keys((await copy())!.rows).sort()).toEqual(["h1", "olevel"]);
    expect(getAccountStorageOwner()).toBe(here);
  });
});
