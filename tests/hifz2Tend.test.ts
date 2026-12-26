/** «التعاهُد» (src/hifz2/tend): what a recitation says of what is held, the places that come back, what is brought from the old section, and how all of it is taken back. */
import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getHeld, getSpots, hold, holdRecited, keepDay, lastSittings, release, removeSitting, saidRight, saveSitting } from "@/hifz2/db";
import { LETTER_CHANGED, SKIPPED } from "@/hifz2/ear/evidence";
import { QuranSounds } from "@/hifz2/ear/quran";
import type { Mark, SittingRecord } from "@/hifz2/record";
import { costAfter, lasts, sum } from "@/hifz2/tend/balance";
import { bring, pageAyahs } from "@/hifz2/tend/bring";
import { clock, dayOf } from "@/hifz2/tend/day";
import { after, hear, judged, newlyHeld, type Held } from "@/hifz2/tend/held";
import { ayahLight, pageLights, UNHEARD } from "@/hifz2/tend/light";
import { isWeak, placesDue, spotsAfter, wordOf, type Spot } from "@/hifz2/tend/spots";
import { paceOf, rowsOf, signOf, today } from "@/hifz2/tend/useTend";
import { shapeOf, USUAL_PACE, type Shape, type Wish } from "@/hifz2/tend/wird";
import { howMuch, inOne, minutes, newAyahs, nightName } from "@/hifz2/say";
import type { Quran } from "@/hifz2/words";
import type { Q2Meta } from "@/quran2/data/meta";
import { parseTanzil } from "@/quran2/data/text";
import type { Q2HifzPage } from "@/quran2/store";

let q: QuranSounds;
let meta: Q2Meta;
let shape: Shape;
beforeAll(() => {
  q = new QuranSounds(new Uint8Array(gunzipSync(readFileSync("public/data/hifz2/words.bin.gz"))));
  meta = JSON.parse(readFileSync("public/data/quran2/tanzil-meta.json", "utf8")) as Q2Meta;
  shape = shapeOf(q, meta);
});
const DAY = 86_400_000;
/** Noon of a day, so that no hour of Fajr matters. */
const noon = (d: number) => new Date(2027, 0, 1 + d, 12).getTime();
const ayah = (s: number, a: number) => q.surahAt[s - 1]! + a - 1;
const mark = (key: string, more: Partial<Mark> = {}): Mark => ({ kind: "alert", words: [wordOf(q, key)], reason: LETTER_CHANGED, sound: 0, heard: 0, at: 0, ...more });
/** A sitting over ayahs [a, b] of a surah. */
const sitting = (at: number, s: number, a: number, b: number, marks: Mark[] = [], way: "front" | "silent" = "front"): SittingRecord => ({ at, ms: 60_000, way, level: "sheikh", stretches: [[q.first(s, a), q.after(s, b)]], words: 50, marks, caught: [] });

describe("what a recitation says of each ayah", () => {
  it("in one's flow it is strong; a pause, an alert and a word given say less and less", () => {
    const r = sitting(1, 67, 1, 6, [mark("67:2:3"), mark("67:3:4", { kind: "opened" }), mark("67:4:2", { kind: "pause", reason: 0 }), mark("67:5:2", { kind: "vague", reason: 0 })]);
    expect(hear(q, r).map((x) => [x.id - ayah(67, 1) + 1, x.grade])).toEqual([[1, 4], [2, 2], [3, 1], [4, 3], [5, 0], [6, 4]]);
    expect(hear(q, r).every((x) => x.whole)).toBe(true);
    // In the mind, the person is their own judge.
    expect(hear(q, { ...r, marks: [], way: "silent" }).map((x) => x.grade)).toEqual([3, 3, 3, 3, 3, 3]);
  });

  it("a stop before the first word is about the step into the ayah, not about the ayah", () => {
    const [one, two] = hear(q, sitting(1, 67, 1, 2, [mark("67:2:1", { reason: 0 })]));
    expect(one).toMatchObject({ grade: 4, join: 0 });
    expect(two).toMatchObject({ grade: 4, join: 2 });
    // Three words had to be given: then the ayah too.
    const w = wordOf(q, "67:2:1");
    expect(hear(q, sitting(1, 67, 1, 2, [mark("67:2:1", { kind: "opened", reason: 0, words: [w, w + 1, w + 2] })]))[1]).toMatchObject({ grade: 1, join: 1 });
  });

  it("a part of an ayah is not the ayah: only a slip in it counts, or a weak word that was mended", () => {
    const r: SittingRecord = { ...sitting(1, 2, 282, 282), stretches: [[q.first(2, 282) + 10, q.first(2, 282) + 30]] };
    const [x] = hear(q, r);
    expect(x!.whole).toBe(false);
    const h = newlyHeld(x!.id, "told", 0);
    expect(after(h, x!, 1, false)).toEqual(h);
    expect(after(h, x!, 1, true)).toMatchObject({ read: 0, own: { grade: 3 } });
    expect(after(h, { ...x!, grade: 1 }, 1, false)).toMatchObject({ read: 0, own: { grade: 1 } });
  });

  it("strength grows with each good recitation and falls when a word is given; something long held begins stronger than a lesson", () => {
    const first = judged(undefined, 4, 0, true);
    expect(first.s).toBe(30);
    expect(judged(undefined, 4, 0, false).s).toBeLessThan(20);
    const again = judged(first, 4, 14 * DAY, true);
    expect(again.s).toBeGreaterThan(first.s);
    expect(judged(again, 1, 28 * DAY, true).s).toBeLessThan(10);
  });
});

describe("the places that slipped", () => {
  const spot = (key: string, more: Partial<Spot> = {}): Spot => ({ key, kind: "alert", reason: LETTER_CHANGED, count: 1, last: noon(0), ...more });
  const due = (spots: Spot[], d: number) => placesDue(q, spots, () => true, (w) => q.endsAyah(w), dayOf(noon(d)), dayOf);

  it("come back the next day, and once more after three; then they are left to the cycle", () => {
    let x = spot("67:3:4");
    expect(due([x], 0)).toEqual([]);
    expect(due([x], 1)).toHaveLength(1);
    const say = (d: number) => (x = spotsAfter(q, sitting(noon(d), 67, 1, 5), new Map([[x.key, x]]), dayOf)[0] ?? x);
    say(1);
    expect(due([x], 3)).toEqual([]);
    expect(due([x], 4)).toHaveLength(1);
    expect(isWeak(x)).toBe(true);
    // Twice on one day is once.
    say(1);
    expect(x.well).toBe(1);
    say(4);
    expect(isWeak(x)).toBe(false);
    expect(due([x], 30)).toEqual([]);
    // Slipped again: from the beginning, and it is remembered how often.
    [x] = spotsAfter(q, sitting(noon(9), 67, 1, 5, [mark("67:3:4")]), new Map([[x.key, x]]), dayOf) as [Spot];
    expect(x).toMatchObject({ count: 2, last: noon(9) });
    expect(x.well).toBeUndefined();
    expect(due([x], 10)).toHaveLength(1);
  });

  it("have a little before and after them, and the words of one ayah are one place", () => {
    const places = due([spot("67:3:4"), spot("67:3:6"), spot("2:58:6", { count: 3 })], 1);
    expect(places.map((p) => p.ayah)).toEqual([ayah(2, 58), ayah(67, 3)]);
    expect(places[0]!.words[0]).toBeLessThan(wordOf(q, "2:58:6") - 2);
    expect(places[0]!.words[1]).toBeGreaterThan(wordOf(q, "2:58:6") + 2);
  });

  it("are not asked for when their ayah is not held", () => {
    expect(placesDue(q, [spot("67:3:4")], () => false, () => false, dayOf(noon(5)), dayOf)).toEqual([]);
  });
});

describe("the memory on the phone", () => {
  beforeEach(async () => {
    for (const r of await lastSittings(50)) await removeSitting(q, r);
    await release((await getHeld()).map((h) => h.id));
    await keepDay({ day: 0, wish: "", wird: { near: [], cycle: [], weak: [], fresh: null, time: { near: 0, cycle: 0, weak: 0, fresh: 0 }, days: 7, since: 0, round: 7, lightened: false, over: null } });
  });
  const held = async (s: number, a: number) => (await getHeld()).find((h) => h.id === ayah(s, a));

  it("every recitation counts by itself, for what is held and for nothing else", async () => {
    await hold([ayah(67, 1), ayah(67, 2)], "told", noon(0));
    await saveSitting(q, sitting(noon(1), 67, 1, 4, [mark("67:2:3")]));
    expect(await held(67, 1)).toMatchObject({ read: noon(1), own: { grade: 4, s: 30 } });
    expect(await held(67, 2)).toMatchObject({ read: noon(1), own: { grade: 2 } });
    expect(await held(67, 3)).toBeUndefined();
    expect((await getSpots()).map((x) => x.key)).toEqual(["67:2:3"]);
  });

  it("a record that is deleted takes everything back; a mark that was wrong, only what it said", async () => {
    await hold([ayah(67, 1), ayah(67, 2)], "told", noon(0));
    await saveSitting(q, sitting(noon(1), 67, 1, 2));
    const before = await getHeld();
    await saveSitting(q, sitting(noon(9), 67, 1, 2, [mark("67:2:3"), mark("67:1:2", { kind: "opened" })]));
    expect((await held(67, 1))!.own!.grade).toBe(1);
    const [r] = await lastSittings(1);
    const right = await saidRight(q, r!, 1);
    expect(right.marks).toHaveLength(1);
    expect(await held(67, 1)).toMatchObject({ read: noon(9), own: { grade: 4 } });
    expect(await held(67, 2)).toMatchObject({ own: { grade: 2 } });
    expect((await getSpots()).map((x) => x.key)).toEqual(["67:2:3"]);
    await removeSitting(q, right);
    expect(await getHeld()).toEqual(before);
    expect(await getSpots()).toEqual([]);
  });

  it("what a later sitting has built on is not undone by deleting an earlier one", async () => {
    await hold([ayah(67, 1)], "told", noon(0));
    await saveSitting(q, sitting(noon(1), 67, 1, 1, [mark("67:1:2")]));
    const [first] = await lastSittings(1);
    await saveSitting(q, sitting(noon(5), 67, 1, 1));
    const now = await held(67, 1);
    await removeSitting(q, first!);
    expect(await held(67, 1)).toEqual(now);
    expect(await getSpots()).toEqual([]);
  });

  it("saved twice, it counts once", async () => {
    await hold([ayah(67, 1)], "told", noon(0));
    await saveSitting(q, sitting(noon(1), 67, 1, 1, [mark("67:1:2")]));
    const once = [await getHeld(), await getSpots()];
    await saveSitting(q, sitting(noon(1), 67, 1, 1, [mark("67:1:2")]));
    expect([await getHeld(), await getSpots()]).toEqual(once);
  });

  it("today's lesson is learned when it was said from memory without a word given", async () => {
    await keepDay({ day: dayOf(noon(3)), wish: "", wird: { near: [], cycle: [], weak: [], fresh: [ayah(112, 1), ayah(112, 4) + 1], time: { near: 0, cycle: 0, weak: 0, fresh: 0 }, days: 7, since: 0, round: 7, lightened: false, over: null } });
    await saveSitting(q, sitting(noon(3), 112, 1, 4, [mark("112:3:2", { kind: "opened" })]));
    expect((await getHeld()).map((h) => h.id - ayah(112, 1) + 1)).toEqual([1, 2, 4]);
    expect(await held(112, 1)).toMatchObject({ from: "lesson", learned: noon(3), read: noon(3) });
    await removeSitting(q, (await lastSittings(1))[0]!);
    expect(await getHeld()).toEqual([]);
  });

  it("what was recited and was not held can be added, with what was heard of it", async () => {
    const r = sitting(noon(2), 67, 1, 3, [mark("67:2:3")]);
    await saveSitting(q, r);
    await holdRecited(q, r, [ayah(67, 1), ayah(67, 2), ayah(67, 3)]);
    expect((await getHeld()).map((h) => [h.from, h.read, h.own!.grade])).toEqual([["recited", noon(2), 4], ["recited", noon(2), 2], ["recited", noon(2), 4]]);
  });
});

describe("the day", () => {
  it("begins at Fajr: the night belongs to the day before", () => {
    clock.fajr = "05:10";
    const at = (h: number, m: number) => new Date(2027, 0, 10, h, m).getTime();
    expect(dayOf(at(2, 0))).toBe(dayOf(at(12, 0)) - 1);
    expect(dayOf(at(5, 10))).toBe(dayOf(at(23, 59)));
    clock.fajr = "04:00";
  });
});

describe("the old section's data", () => {
  const card = (more: Partial<Q2HifzPage> = {}): Q2HifzPage => ({ s: 200, d: 5, last: noon(-20), due: noon(180), reps: 5, lapses: 0, learnedAt: noon(-100), ...more });
  const nothing = { pages: {}, at: 0 };

  it("a page becomes its ayahs, never stronger than a month, and the cycle counts them from now", () => {
    const b = bring(q, meta, { hifz: { 604: card() }, tasmeeLog: [] }, new Map(), nothing, noon(0));
    expect(b.pages).toBe(1);
    expect(b.rows).toHaveLength(15);
    const [from, to] = pageAyahs(q, meta, 604);
    expect([from, to]).toEqual([ayah(112, 1), 6236]);
    expect(b.rows[0]).toMatchObject({ from: "old", since: noon(0), learned: noon(-100), read: 0, own: { s: 30, last: noon(-20) } });
  });

  it("is brought once: what was removed here stays removed, and a revision there counts here", () => {
    const first = bring(q, meta, { hifz: { 604: card(), 603: card() }, tasmeeLog: [] }, new Map(), nothing, noon(0));
    const held = new Map(first.rows.filter((h) => h.id < pageAyahs(q, meta, 604)[0]).map((h) => [h.id, h]));
    const later = bring(q, meta, { hifz: { 604: card(), 603: card({ last: noon(2) }), 602: card() }, tasmeeLog: [] }, held, first.done, noon(3));
    expect(later.pages).toBe(1);
    const pages = new Set(later.rows.map((h) => (h.id >= pageAyahs(q, meta, 604)[0] ? 604 : h.id >= pageAyahs(q, meta, 603)[0] ? 603 : 602)));
    expect(pages).toEqual(new Set([602, 603]));
    expect(later.rows.filter((h) => h.id >= pageAyahs(q, meta, 603)[0]).every((h) => h.read === noon(2))).toBe(true);
  });

  it("a recitation in the old «التسميع» counts, as far as it went; a word is weak only when it was missed twice", () => {
    const held = new Map([1, 2, 3].map((a) => [ayah(112, a), newlyHeld(ayah(112, a), "told", noon(-5))] as const));
    const all = [1, 2, 3, 4, 5].map((w) => `112:3:${w}`);
    const e = (at: number, missed: string[]) => ({ at, label: "", target: "/quran/tasmee/session?s=112&from=1&to=3&mode=hidden", said: 1, total: 1, missed });
    const b = bring(q, meta, { hifz: {}, tasmeeLog: [e(noon(-1), ["112:1:2", ...all]), e(noon(-2), ["112:1:2", "112:2:1"])] }, held, nothing, noon(0));
    expect(b.rows.map((h) => [h.id - ayah(112, 1) + 1, h.read])).toEqual([[1, noon(-1)], [2, noon(-1)], [3, noon(-2)]]);
    expect(b.spots.map((x) => [x.key, x.count, x.reason])).toEqual([["112:1:2", 2, SKIPPED]]);
    expect(bring(q, meta, { hifz: {}, tasmeeLog: [e(noon(-1), all)] }, held, b.done, noon(1))).toMatchObject({ rows: [], spots: [] });
  });

  it("an entry that is not as it should be never keeps the rest away", () => {
    const good = (n: number) => ({ at: noon(-n), label: "", target: "/quran/tasmee/session?page=604", said: 1, total: 1, missed: ["112:1:2", "112:1:90", "999:1:1", null] });
    const old = { hifz: { 604: card(), 603: null, 602: { s: "x" }, 700: card(), x: card() }, tasmeeLog: [null, { at: noon(-1), target: { page: 604 }, missed: [] }, { at: noon(-1), target: "/quran/tasmee/session?page=604" }, good(2), good(3)] } as unknown as Parameters<typeof bring>[2];
    const b = bring(q, meta, old, new Map(), nothing, noon(0));
    expect(b.pages).toBe(1);
    expect(b.rows).toHaveLength(15);
    expect(b.spots.map((x) => x.key)).toEqual(["112:1:2"]);
  });
});

describe("today", () => {
  const WISH: Wish = { minutes: 20, cycle: null, fresh: "none", order: "back" };
  const text = parseTanzil(readFileSync("public/data/quran2/tanzil-uthmani.txt", "utf8"));
  const quran = () => ({ q, meta, text }) as Quran;
  const held = (from: number, to: number, since = noon(0)) => Array.from({ length: to - from }, (_, i) => newlyHeld(from + i, "told", since));
  const last = () => [ayah(78, 1), 6236] as const;

  it("is made once, in the morning; what is recited ticks it, and what is changed after that is for tomorrow", () => {
    const mine = held(...last());
    const one = today({ quran: quran(), shape, wish: WISH, held: mine, spots: [], pace: USUAL_PACE, before: null, now: noon(0) })!;
    expect(today({ quran: quran(), shape, wish: WISH, held: mine, spots: [], pace: USUAL_PACE, before: one, now: noon(0) + 5 * 3_600_000 })).toBe(one);
    // Nothing recited yet: another plan, or more that is held, makes the day anew.
    const more = { ...WISH, cycle: 20 };
    expect(today({ quran: quran(), shape, wish: more, held: mine, spots: [], pace: USUAL_PACE, before: one, now: noon(0) })!.wird.days).toBe(20);
    expect(today({ quran: quran(), shape, wish: WISH, held: held(ayah(67, 1), 6236), spots: [], pace: USUAL_PACE, before: one, now: noon(0) })!.wird).not.toEqual(one.wird);
    const [[a]] = one.wird.cycle as [[number, number]];
    const begun = mine.map((h) => (h.id === a ? { ...h, read: noon(0) } : h));
    expect(today({ quran: quran(), shape, wish: more, held: begun, spots: [], pace: USUAL_PACE, before: one, now: noon(0) })).toBe(one);
    const next = today({ quran: quran(), shape, wish: more, held: begun, spots: [], pace: USUAL_PACE, before: one, now: noon(1) })!;
    expect(next.wird.days).toBe(20);
    // It goes on from where it stopped.
    expect(next.wird.cycle[0]![0]).toBe(a + 1);
  });

  it("a plan that is changed is a new promise: the cycle is not held to the old one", () => {
    const mine = held(ayah(58, 1), 6236);
    const one = today({ quran: quran(), shape, wish: { ...WISH, minutes: 5 }, held: mine, spots: [], pace: USUAL_PACE, before: null, now: noon(0) })!;
    expect(one.wird.days).toBeGreaterThan(20);
    expect(today({ quran: quran(), shape, wish: { ...WISH, minutes: 60 }, held: mine, spots: [], pace: USUAL_PACE, before: one, now: noon(1) })!.wird).toMatchObject({ days: 7, since: dayOf(noon(1)) });
    expect(signOf(WISH)).not.toBe(signOf({ ...WISH, minutes: 25 }));
  });

  it("each part says how much of it is left, and what is no longer held is no longer asked for", () => {
    const mine = held(...last());
    const w = today({ quran: quran(), shape, wish: { ...WISH, fresh: "five" }, held: mine, spots: [], pace: USUAL_PACE, before: null, now: noon(0) })!.wird;
    const [[a, b]] = w.cycle as [[number, number]];
    const rows = (list: Held[]) => rowsOf(quran(), shape, { day: dayOf(noon(0)), wird: w }, list, []);
    expect(rows(mine).map((r) => [r.part, r.done])).toEqual([["fresh", 0], ["cycle", 0]]);
    const some = rows(mine.map((h) => (h.id === a + 1 ? { ...h, read: noon(0) } : h)))[1]!;
    expect(some.left).toEqual([[a, a + 1], [a + 2, b]]);
    expect(some.done).toBeCloseTo(shape.words(a + 1) / (q.ayahAt[b]! - q.ayahAt[a]!));
    // Recited yesterday is not today.
    expect(rows(mine.map((h) => ({ ...h, read: noon(-1) })))[1]!.done).toBe(0);
    expect(rows(mine.filter((h) => h.id < a || h.id >= b))[1]!.left).toEqual([]);
    // The lesson is done when it is held.
    const [c, d] = w.fresh!;
    expect(rows([...mine, ...held(c, d)])[0]!.done).toBe(1);
  });

  it("a weak place is done once it was tried today", () => {
    const at = noon(0);
    const spot = (seen: number): Spot => ({ key: "78:20:2", kind: "alert", reason: SKIPPED, count: 1, last: noon(-2), well: 1, seen });
    const w = { ...today({ quran: quran(), shape, wish: WISH, held: held(...last()), spots: [], pace: USUAL_PACE, before: null, now: at })!.wird, cycle: [], weak: [{ ayah: ayah(78, 20), words: [q.first(78, 20), q.after(78, 20)] as [number, number], likely: 0.5 }] };
    expect(rowsOf(quran(), shape, { day: dayOf(at), wird: w }, held(...last()), [spot(noon(-1))])).toMatchObject([{ part: "weak", done: 0, left: [[q.first(78, 20), q.after(78, 20)]] }]);
    expect(rowsOf(quran(), shape, { day: dayOf(at), wird: w }, held(...last()), [spot(at)])).toMatchObject([{ part: "weak", done: 1, left: [] }]);
  });

  it("the pace is the person's own, the middle one of their latest sittings", () => {
    const r = (ms: number, more: Partial<SittingRecord> = {}): SittingRecord => ({ ...sitting(1, 67, 1, 6), words: 100, ms, ...more });
    expect(paceOf([r(50_000), r(60_000)])).toBe(USUAL_PACE);
    expect(paceOf([r(50_000), r(70_000), r(60_000), r(1000, { way: "silent" }), r(1000, { words: 5 })])).toBe(0.6);
    expect(paceOf([r(1000), r(1000), r(1000)])).toBe(0.35);
  });

  it("pages are the printed ones: the last juz has twenty-three, though its words are fewer", () => {
    const pages = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => shape.page(from + i)).reduce((a, b) => a + b, 0);
    expect(pages(0, 6236)).toBeCloseTo(604, 2);
    expect(pages(...last())).toBeCloseTo(23, 3);
    expect([howMuch(23), howMuch(3), howMuch(604), howMuch(151)]).toEqual(["جزء", "٣ صفحات", "القرآن كله", "٧ أجزاء ونصف"]);
    expect([30, 120, 300].map((x) => minutes(x))).toEqual(["دقيقة", "دقيقتان", "٥ دقائق"]);
    expect([1, 11, 12, 20, 21, 29, 30].map(nightName)).toEqual(["الأولى", "الحادية عشرة", "الثانية عشرة", "العشرون", "الحادية والعشرون", "التاسعة والعشرون", "الثلاثون"].map((x) => `الليلة ${x}`));
    expect([10, 5, 20, 0.5, 2.6].map(inOne)).toEqual(["نصف جزء", "٥ صفحات", "جزء", "أقل من صفحة", "٣ صفحات"]);
    expect([1, 2, 5, 11].map(newAyahs)).toEqual(["آية جديدة", "آيتان جديدتان", "٥ آيات جديدة", "١١ آية جديدة"]);
  });
});

describe("the light", () => {
  it("an ayah held but not heard has a light of its own; one said well shines, and dims as its time comes near", () => {
    const h: Held = newlyHeld(0, "told", 0);
    expect(ayahLight(h, 0)).toBe(UNHEARD);
    const strong: Held = { ...h, own: judged(judged(undefined, 4, 0, true), 4, 14 * DAY, true) };
    expect(ayahLight(strong, 15 * DAY)).toBeGreaterThan(0.95);
    expect(ayahLight(strong, 400 * DAY)).toBeLessThan(ayahLight(strong, 15 * DAY));
    expect(ayahLight({ ...h, own: judged(undefined, 1, 0, true) }, 0)).toBeLessThan(0.25);
  });

  it("a page is as bright as its weakest quarter", () => {
    const [from, to] = pageAyahs(q, meta, 562);
    const page = (id: number) => (id >= from && id < to ? 561 : 0);
    const rows = Array.from({ length: to - from }, (_, i): Held => ({ ...newlyHeld(from + i, "told", 0), own: judged(undefined, i === 2 ? 1 : 4, 0, true) }));
    const [all, weak] = [pageLights(shape, rows.map((h) => ({ ...h, own: rows[0]!.own })), page, 0)[561]!, pageLights(shape, rows, page, 0)[561]!];
    expect(all).toMatchObject({ part: 1, heard: true });
    expect(weak.light).toBeLessThan(all.light);
    expect(pageLights(shape, rows, page, 0)[300]).toBeNull();
  });
});

describe("the balance of the new", () => {
  it("costs what the plan says: with a cycle of 14 days, a page a day comes to an hour and three quarters after a year", () => {
    const o = { held: 0, pace: USUAL_PACE, fresh: "page" as const, cycle: 14 };
    expect([1, 3, 6, 12].map((m) => Math.round(sum(costAfter(m, o))))).toEqual([55, 64, 77, 103]);
    expect([1, 3, 6, 12].map((m) => Math.round(sum(costAfter(m, { ...o, fresh: "half" }))))).toEqual([27, 32, 38, 51]);
    expect(costAfter(0, o)).toMatchObject({ lesson: 30, near: 0, cycle: 0 });
  });

  it("says for how long the minutes carry it, and nothing new asks for nothing new", () => {
    const o = { held: 0, pace: USUAL_PACE, fresh: "page" as const, cycle: 14 };
    expect(lasts(55, o)).toBe(1);
    expect(lasts(70, o)).toBe(4);
    expect(lasts(70, { ...o, cycle: 30 })).toBe(9);
    expect(lasts(15, o)).toBe(0);
    expect(lasts(30, { held: 77_433, pace: USUAL_PACE, fresh: "none", cycle: 30 })).toBe(0);
    expect(lasts(45, { held: 77_433, pace: USUAL_PACE, fresh: "none", cycle: 30 })).toBe(Infinity);
    // The whole Quran learned: no lesson is left to pay for.
    expect(costAfter(120, o).lesson).toBe(0);
  });
});
