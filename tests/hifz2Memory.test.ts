/** What «الحفظ والتسميع» remembers (src/hifz2/db.ts): the words that slip, and the places that are mixed up; and how it is all said (say.ts). */
import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import Dexie from "dexie";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { dropDraft, getHabits, keepDraft, lastSittings, learnWays, recoverDraft, removeSitting, saidRight, saveSitting } from "@/hifz2/db";
import { LETTER_CHANGED } from "@/hifz2/ear/evidence";
import { QuranSounds } from "@/hifz2/ear/quran";
import type { Mark, SittingRecord } from "@/hifz2/record";
import { countAlerts, countAside, countOthers, countTimes, countWords, howLong } from "@/hifz2/say";

let q: QuranSounds;
beforeAll(() => void (q = new QuranSounds(new Uint8Array(gunzipSync(readFileSync("public/data/hifz2/words.bin.gz"))))));

const mark = (more: Partial<Mark>): Mark => ({ kind: "alert", words: [q.first(2, 58) + 5], reason: LETTER_CHANGED, sound: 0, heard: 0, there: q.first(7, 161) + 6, fork: true, at: 0, ...more });
const record = (at: number, marks: Mark[]): SittingRecord => ({ at, ms: 60_000, way: "front", level: "sheikh", stretches: [[q.first(2, 58), q.after(2, 59)]], words: 30, marks, caught: [] });

/** The database as it is, read beside the app's own code. */
const kept = async (table: string) => {
  const d = await new Dexie("athar-hifz2-v1").open();
  const rows = (await d.table(table).toArray()) as Array<{ key: string; count: number; last: number }>;
  d.close();
  return rows.map((r) => [r.key, r.count]);
};

describe("the memory of slips", () => {
  beforeEach(async () => {
    for (const r of await lastSittings(50)) await removeSitting(q, r);
  });

  it("counts how often a word slipped, and with which place it was mixed up", async () => {
    await saveSitting(q, record(1, [mark({}), mark({ kind: "pause", words: [q.first(2, 59)], there: undefined })]));
    await saveSitting(q, record(2, [mark({ kind: "opened" })]));
    // The place it was mixed up with comes back beside it, though nothing slipped there.
    expect(await kept("spots")).toEqual([["2:58:6", 2], ["7:161:7", 0]]);
    expect(await kept("forks")).toEqual([["2:58:6|7:161:7", 2]]);
  });

  it("a record that is deleted takes back what it said, and no more", async () => {
    const [a, b] = [record(1, [mark({})]), record(2, [mark({})])];
    await saveSitting(q, a);
    await saveSitting(q, b);
    await removeSitting(q, b);
    expect(await kept("spots")).toEqual([["2:58:6", 1], ["7:161:7", 0]]);
    expect(await kept("forks")).toEqual([["2:58:6|7:161:7", 1]]);
    // A record that is not there any more takes nothing.
    await removeSitting(q, b);
    expect(await kept("spots")).toEqual([["2:58:6", 1], ["7:161:7", 0]]);
    await removeSitting(q, a);
    expect(await kept("spots")).toEqual([]);
    expect(await kept("forks")).toEqual([]);
    expect(await lastSittings(5)).toEqual([]);
  });

  it("«قلتُها صحيحة» takes back this one time, and deleting the record afterwards does not take it twice", async () => {
    await saveSitting(q, record(1, [mark({})]));
    await saveSitting(q, record(2, [mark({})]));
    const after = await saidRight(q, (await lastSittings(1))[0]!, 0);
    expect(after.marks).toEqual([]);
    expect(await kept("spots")).toEqual([["2:58:6", 1], ["7:161:7", 0]]);
    await removeSitting(q, after);
    expect(await kept("spots")).toEqual([["2:58:6", 1], ["7:161:7", 0]]);
    expect(await kept("forks")).toEqual([["2:58:6|7:161:7", 1]]);
  });
});

describe("how someone says a sound", () => {
  it("is learned from «قلتُها صحيحة», in a record and in a lesson, and kept for every listening after it", async () => {
    expect(await getHabits()).toBeNull();
    await saveSitting(q, record(1, [mark({ sound: 4, heard: 3 }), mark({ sound: 0, heard: 0 })]));
    const after = await saidRight(q, (await lastSittings(1))[0]!, 0);
    expect(await getHabits()).toEqual({ said: [[4, 30]], took: [[4, 3, 25]] });
    // A slip in which no single sound was another says nothing of the tongue.
    await saidRight(q, after, 0);
    expect(await getHabits()).toEqual({ said: [[4, 30]], took: [[4, 3, 25]] });
    await learnWays([[4, 3], [10, 19]]);
    await learnWays([]);
    expect(await getHabits()).toEqual({ said: [[4, 60], [10, 30]], took: [[4, 3, 50], [10, 19, 25]] });
  });
});

describe("a sitting that was cut off", () => {
  beforeEach(async () => {
    for (const r of await lastSittings(50)) await removeSitting(q, r);
    await dropDraft();
  });
  /** The app was closed and opened again: the code knows nothing of the last visit. */
  const nextVisit = async () => {
    vi.resetModules();
    return import("@/hifz2/db");
  };

  it("becomes a record at the next visit, once, with its slips", async () => {
    await keepDraft(record(7, [mark({})]));
    // Still going on: its own page will keep it.
    await recoverDraft(q);
    expect(await lastSittings(5)).toEqual([]);
    const db = await nextVisit();
    await db.recoverDraft(q);
    await db.recoverDraft(q);
    expect((await db.lastSittings(5)).map((r) => r.at)).toEqual([7]);
    expect(await kept("spots")).toEqual([["2:58:6", 1], ["7:161:7", 0]]);
  });

  it("is gone once the sitting has ended as it should, or left nothing", async () => {
    await keepDraft(record(8, [mark({})]));
    await saveSitting(q, record(8, [mark({}), mark({ words: [q.first(2, 59)] })]));
    let db = await nextVisit();
    await db.recoverDraft(q);
    expect((await db.lastSittings(5))[0]!.marks).toHaveLength(2);
    expect(await kept("spots")).toEqual([["2:58:6", 1], ["2:59:1", 1], ["7:161:7", 0]]);
    await db.keepDraft(record(9, []));
    await db.dropDraft();
    db = await nextVisit();
    await db.recoverDraft(q);
    expect((await db.lastSittings(5)).map((r) => r.at)).toEqual([8]);
  });
});

describe("numbers as Arabic counts", () => {
  it("one, two, three to ten, eleven and more, and the hundreds", () => {
    expect([1, 2, 3, 10, 11, 99, 100, 103, 211].map((n) => countWords(n))).toEqual(["كلمة", "كلمتان", "٣ كلمات", "١٠ كلمات", "١١ كلمة", "٩٩ كلمة", "١٠٠ كلمة", "١٠٣ كلمات", "٢١١ كلمة"]);
    expect([1, 2, 5, 12, 100].map(countAlerts)).toEqual(["تنبيه واحد", "تنبيهان", "٥ تنبيهات", "١٢ تنبيهًا", "١٠٠ تنبيه"]);
    expect([1, 2, 4, 20].map(countTimes)).toEqual(["مرة", "مرتين", "٤ مرات", "٢٠ مرة"]);
    expect([1, 2, 3].map(countOthers)).toEqual(["موضع آخر", "موضعان آخران", "٣ مواضع أخرى"]);
    expect([1, 2, 3].map(countAside)).toEqual(["ملاحظة لا تُحسب", "ملاحظتان لا تُحسبان", "٣ ملاحظات لا تُحسب"]);
    expect([1000, 2000, 9000, 40_000, 60_000, 120_000, 300_000, 3_800_000].map(howLong)).toEqual(["ثانية", "ثانيتين", "٩ ثوانٍ", "٤٠ ثانية", "دقيقة", "دقيقتين", "٥ دقائق", "٦٣ دقيقة"]);
  });
});
