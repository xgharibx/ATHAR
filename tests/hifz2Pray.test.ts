/** «عَرْضة رمضان» and «ما تصلي به» (src/hifz2/ramadan, src/hifz2/pray): when the nights are, what each carries, and what each prayer is given. */
import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { QuranSounds } from "@/hifz2/ear/quran";
import hadith from "@/hifz2/hadith.json";
import { FIRST_PRAYING, minuteOf, PRAYERS, share, windowOf, type Praying } from "@/hifz2/pray/share";
import { minutesOf, timesOf, type Times } from "@/hifz2/pray/times";
import { ahead, follow, LAST, openedBy, type Heard } from "@/hifz2/ramadan/arda";
import { dayOfNight, nightOf, ramadans, type Month } from "@/hifz2/ramadan/when";
import { beginOf, clock, dateOf, dayOf, noonOf, numberOf } from "@/hifz2/tend/day";
import { listed, PAGE, shapeOf, USUAL_PACE, type Shape, type Span } from "@/hifz2/tend/wird";
import { setHijriOffsetDays } from "@/lib/hijri";
import type { Q2Meta } from "@/quran2/data/meta";

let q: QuranSounds;
let meta: Q2Meta;
let shape: Shape;
beforeAll(() => {
  q = new QuranSounds(new Uint8Array(gunzipSync(readFileSync("public/data/hifz2/words.bin.gz"))));
  meta = JSON.parse(readFileSync("public/data/quran2/tanzil-meta.json", "utf8")) as Q2Meta;
  shape = shapeOf(q, meta);
});
afterEach(() => {
  setHijriOffsetDays(0);
  Object.assign(clock, { fajr: "04:00", dhuhr: "12:00" });
});
const ayah = (s: number, a: number) => q.surahAt[s - 1]! + a - 1;
const juz = (...list: number[]) => {
  const at = (n: number) => (n > 30 ? shape.ayahs : ayah(...meta.juz[n - 1]!));
  return list.flatMap((n) => Array.from({ length: at(n + 1) - at(n) }, (_, i) => at(n) + i));
};
const words = (list: number[] | Span[]) => (Array.isArray(list[0]) ? listed(list as Span[]) : (list as number[])).reduce((n, id) => n + shape.words(id), 0);
const name = (list: Span[]) => list.map(([a, b]) => `${q.key(q.ayahAt[a]!).split(":").slice(0, 2).join(":")}-${q.key(q.ayahAt[b]! - 1).split(":").slice(0, 2).join(":")}`).join(" ");

describe("the hadiths", () => {
  it("stand in the app's own books, letter for letter", () => {
    for (const h of Object.values(hadith)) {
      const book = JSON.parse(readFileSync(`public/data/hadith/books/${h.file}`, "utf8")) as { hadiths: Array<{ n: number; t: string }> };
      expect(book.hadiths.find((x) => x.n === h.n)!.t.replace(/[\u200e\u200f]/g, ""), h.text).toContain(h.text);
    }
  });
});

describe("when Ramadan is", () => {
  const day = (y: number, m: number, d: number) => numberOf(new Date(y, m - 1, d));
  it("goes by the Umm al-Qura calendar, and a night comes before its day", () => {
    const { now, next, last } = ramadans(day(2026, 12, 25));
    expect(now).toBeNull();
    expect(next).toMatchObject({ year: 1448, first: day(2027, 2, 8) });
    expect(last).toMatchObject({ year: 1447, first: day(2026, 2, 18) });
    expect(nightOf(next, day(2027, 2, 7))).toBe(1);
    expect(dayOfNight(next, 1)).toBe(day(2027, 2, 7));
    // From the day whose evening is the first night, to the last day's evening, which is the feast's.
    expect(ramadans(day(2027, 2, 6)).now).toBeNull();
    expect(ramadans(day(2027, 2, 7)).now).toEqual(next);
    expect(ramadans(next.first + next.days - 1).now).toEqual(next);
    expect(ramadans(next.first + next.days)).toMatchObject({ now: null, last: next, next: { year: 1449 } });
  });

  it("moves with the day or two the person has set for their country", () => {
    setHijriOffsetDays(-1);
    expect(ramadans(day(2026, 12, 25)).next.first).toBe(day(2027, 2, 9));
    setHijriOffsetDays(1);
    expect(ramadans(day(2026, 12, 25)).next.first).toBe(day(2027, 2, 7));
  });

  it("the wird's day and its hours: from Fajr to Fajr, and the night can be caught up until Dhuhr", () => {
    Object.assign(clock, { fajr: "05:10", dhuhr: "11:57" });
    const d = day(2027, 2, 7);
    expect(new Date(beginOf(d))).toEqual(new Date(2027, 1, 7, 5, 10));
    expect(new Date(noonOf(d))).toEqual(new Date(2027, 1, 7, 11, 57));
    expect(dayOf(new Date(2027, 1, 8, 5, 9).getTime())).toBe(d);
    expect(dateOf(d, "00:30")).toEqual(new Date(2027, 1, 7, 0, 30));
  });
});

describe("thirty nights", () => {
  const MONTH: Month = { year: 1448, first: numberOf(new Date(2027, 1, 8)), days: 30 };
  type Life = { ids: number[]; times?: 1 | 2; /** Is this night's part recited? */ does?: (n: number) => boolean; /** Also recited to the listener on that night. */ also?: (n: number) => number[]; days?: number };
  /** Lives through the month, and writes down what each night asked for. */
  function live({ ids, times = 1, does = () => true, also = () => [], days = 30 }: Life) {
    const month = { ...MONTH, days };
    const heard: Heard[] = [];
    const asked: number[] = [];
    const pieces: number[] = [];
    let end = 0;
    for (let n = 1; n <= days; n++) {
      const today = dayOfNight(month, n);
      const evening = noonOf(today) + 8 * 3_600_000;
      const extra = also(n);
      if (extra.length) heard.push({ at: evening - 60_000, ids: extra, opened: 0 });
      const a = follow({ shape, ids, times, month, today, heard });
      asked.push(words(a.next));
      pieces.push(a.next.length);
      if (does(n)) heard.push({ at: evening, ids: listed(a.next), opened: n % 3 ? 0 : 1 });
      const after = follow({ shape, ids, times, month, today, heard });
      if (!end && after.left === 0) end = n;
    }
    return { asked, pieces, end, heard, month, over: follow({ shape, ids, times, month, today: dayOfNight(month, days) + 1, heard }) };
  }
  const page = (w: number) => w / PAGE;

  const PEOPLE: Array<[string, () => Life]> = [
    ["the whole Quran, once", () => ({ ids: juz(...Array.from({ length: 30 }, (_, i) => i + 1)) })],
    ["the whole Quran, twice", () => ({ ids: juz(...Array.from({ length: 30 }, (_, i) => i + 1)), times: 2 })],
    ["seven juz, once", () => ({ ids: juz(1, 2, 26, 27, 28, 29, 30) })],
    ["seven juz, twice", () => ({ ids: juz(1, 2, 26, 27, 28, 29, 30), times: 2 })],
    ["juz 'Amma, twice", () => ({ ids: juz(30), times: 2 })],
    ["al-Mulk alone", () => ({ ids: Array.from({ length: 30 }, (_, i) => ayah(67, 1) + i) })],
    ["seven juz, in a month of twenty-nine", () => ({ ids: juz(1, 2, 26, 27, 28, 29, 30), days: 29 })],
    ["seven juz, and al-Kahf every seventh night besides", () => ({ ids: [...juz(1, 2, 26, 27, 28, 29, 30), ...Array.from({ length: 110 }, (_, i) => ayah(18, 1) + i)], also: (n) => (n % 7 === 0 ? Array.from({ length: 110 }, (_, i) => ayah(18, 1) + i) : []) })],
  ];
  it.each(PEOPLE)("%s: it is all recited by the twenty-ninth night, and no night is much longer than another", (_, life) => {
    const l = life();
    const r = live(l);
    expect(r.end).toBeGreaterThan(0);
    expect(r.end).toBeLessThanOrEqual(LAST);
    const equal = (words(l.ids) * (l.times ?? 1)) / LAST;
    expect(Math.max(...r.asked)).toBeLessThanOrEqual(equal + 1.3 * PAGE);
    // One stretch a night, or two where what is held has a gap.
    expect(Math.max(...r.pieces)).toBeLessThanOrEqual(3);
    expect(r.over).toMatchObject({ left: 0, next: [] });
  });

  it("goes through the mushaf from its beginning, and the second time only when the first is done", () => {
    const month = MONTH;
    const once = ahead({ shape, ids: juz(28, 29, 30), times: 1, month, today: month.first - 40, heard: [] });
    expect(once.size).toBe(LAST);
    expect(name(once.get(1)!).startsWith("58:1-")).toBe(true);
    const order = [...once.values()].flatMap(listed);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order).toHaveLength(juz(28, 29, 30).length);
    const twice = [...ahead({ shape, ids: juz(28, 29, 30), times: 2, month, today: month.first - 40, heard: [] }).values()].flatMap(listed);
    expect(twice).toEqual([...juz(28, 29, 30), ...juz(28, 29, 30)]);
  });

  it("missed nights make the others a little longer, and are never owed as a whole", () => {
    const ids = juz(1, 2, 26, 27, 28, 29, 30);
    const equal = words(ids) / LAST;
    // Every fourth night missed.
    const some = live({ ids, does: (n) => n % 4 !== 0 });
    expect(some.end).toBeLessThanOrEqual(30);
    expect(Math.max(...some.asked.slice(0, 26))).toBeLessThan(equal * 1.6 + PAGE);
    // The first ten missed: what is left is shared over the nineteen that remain, and not doubled on the eleventh.
    const late = live({ ids, does: (n) => n > 10 });
    expect(late.asked[10]).toBeLessThan(words(ids) / 19 + 1.2 * PAGE);
    expect(late.end).toBeLessThanOrEqual(LAST);
    // Nothing at all until the last night: it does not pretend.
    expect(live({ ids, does: () => false }).over.left).toBe(words(ids));
  });

  it("what is recited of it from anywhere counts, and in one night only once", () => {
    const ids = juz(30);
    const today = dayOfNight(MONTH, 3);
    const at = noonOf(today) + 3_600_000;
    const amma = Array.from({ length: 40 }, (_, i) => ayah(78, 1) + i);
    const a = follow({ shape, ids, times: 2, month: MONTH, today, heard: [{ at, ids: amma, opened: 2 }, { at: at + 1, ids: amma, opened: 1 }] });
    expect(a.all - a.left).toBe(words(amma));
    expect(a.opened).toBe(3);
    expect(a.told).toEqual(new Set(amma));
    expect(a.nights[0]).toMatchObject({ said: 0 });
    expect(listed(a.next).some((id) => amma.includes(id))).toBe(false);
  });

  it("a night that was missed may be caught up until Dhuhr, as if it had been in the night", () => {
    const ids = juz(1, 2, 26, 27, 28, 29, 30);
    const second = dayOfNight(MONTH, 2);
    const first = follow({ shape, ids, times: 1, month: MONTH, today: second - 1, heard: [] });
    const morning: Heard = { at: noonOf(second) - 3_600_000, ids: listed(first.next), opened: 0 };
    const a = follow({ shape, ids, times: 1, month: MONTH, today: second, heard: [morning] });
    expect(a.nights[0]!.said).toBe(words(first.next));
    expect(a.nights[1]!.said).toBe(0);
    // So tonight asks for its own part still, from where that one ended.
    expect(a.next[0]![0]).toBe(first.next.at(-1)![1]);
    // After Dhuhr it is tonight's.
    const later = follow({ shape, ids, times: 1, month: MONTH, today: second, heard: [{ ...morning, at: noonOf(second) + 60_000 }] });
    expect(later.nights.map((n) => n.said > 0)).toEqual([false, true]);
    // And with a full night behind it, the morning belongs to the coming one.
    const full = follow({ shape, ids, times: 1, month: MONTH, today: second, heard: [{ ...morning, at: noonOf(second - 1) + 3_600_000 }, { ...morning, ids: juz(30).slice(0, 5) }] });
    expect(full.nights[1]!.said).toBe(words(juz(30).slice(0, 5)));
  });

  it("lays this year beside the last: up to the same night, and in all", () => {
    const month: Month = { year: 1447, first: numberOf(new Date(2026, 1, 18)), days: 30 };
    const on = (n: number, opened: number): Heard => ({ at: noonOf(dayOfNight(month, n)) + 3_600_000, ids: [1], opened });
    expect(openedBy(month, [on(1, 4), on(5, 3), on(20, 9)], 5)).toEqual({ upTo: 7, all: 16 });
    expect(openedBy(month, [], 5)).toBeNull();
    expect(page(PAGE)).toBe(1);
  });
});

describe("what to pray with", () => {
  const TIMES: Times = { Fajr: "05:10", Sunrise: "06:35", Dhuhr: "12:05", Asr: "15:20", Maghrib: "17:35", Isha: "18:55" };
  const give = (o: Partial<Parameters<typeof share>[0]> & { praying?: Praying } = {}) =>
    share({ q, shape, wird: { near: [[ayah(76, 1), ayah(77, 1)]], cycle: [[ayah(67, 1), ayah(71, 1)]] }, held: () => true, firm: () => true, praying: FIRST_PRAYING, times: TIMES, minute: minutesOf("05:30"), ...o });

  it("the morning's prayer and the night's get the cycle, the short ones what is near, and the witr its own surahs", () => {
    const p = give();
    expect(p.map((x) => [x.prayer, x.from])).toEqual([["duha", "cycle"], ["isha", "near"], ["qiyam", "cycle"], ["witr", "sunnah"]]);
    expect(name(p[3]!.spans)).toBe("87:1-87:19 109:1-109:6 112:1-112:4");
    expect(p[0]!.spans[0]![0]).toBe(ayah(67, 1));
    // The night goes on from where the morning's ended, and nothing is given twice.
    expect(p[2]!.spans[0]![0]).toBe(p[0]!.spans[0]![1]);
    for (const x of p.slice(0, 3)) expect(x.spans).toHaveLength(1);
    expect(words(p[0]!.spans) / PAGE).toBeGreaterThan(0.6);
    expect(words(p[0]!.spans) / PAGE).toBeLessThan(1.5);
    expect(words(p[2]!.spans) / PAGE).toBeGreaterThan(3);
    expect(words(p[2]!.spans) / PAGE).toBeLessThan(5.5);
  });

  it("is longer or lighter as they like, for the prayers they chose, in the order of the day", () => {
    const all = give({ praying: { prayers: [...PRAYERS].reverse(), length: "light" } });
    expect(all.map((x) => x.prayer)).toEqual(PRAYERS);
    const size = (length: Praying["length"]) => words(give({ praying: { prayers: ["qiyam"], length } })[0]!.spans);
    expect(size("light")).toBeLessThan(size("usual"));
    expect(size("usual")).toBeLessThan(size("long"));
    expect(name(all[0]!.spans)).toBe("109:1-109:6 112:1-112:4");
  });

  it("a place that slipped is not for a prayer, and in one prayer the mushaf's order is kept", () => {
    const shaky = ayah(67, 5);
    const p = give({ firm: (id) => id !== shaky });
    expect(p.flatMap((x) => listed(x.spans))).not.toContain(shaky);
    // What is left between two such places may be a single ayah: the prayer begins after it.
    const gaps = give({ firm: (id) => id !== ayah(67, 2), praying: { prayers: ["duha"], length: "usual" } });
    expect(name(gaps[0]!.spans)).toBe("67:3-67:14");
    // A cycle that goes on from the mushaf's end to its beginning does not do so inside a prayer.
    const wrap = give({ wird: { near: [], cycle: [[ayah(113, 1), shape.ayahs], [ayah(2, 1), ayah(2, 60)]] }, praying: { prayers: ["qiyam"], length: "usual" } });
    for (const x of wrap) expect(listed(x.spans)).toEqual([...listed(x.spans)].sort((a, b) => a - b));
  });

  it("a prayer whose time has gone gets nothing, and what it would have had goes to the others", () => {
    const evening = give({ minute: minutesOf("16:00") });
    expect(evening.map((x) => x.prayer)).toEqual(["isha", "qiyam", "witr"]);
    expect(evening[1]!.spans[0]![0]).toBe(ayah(67, 1));
    // After midnight the night is still the same.
    expect(minuteOf(new Date(2027, 0, 1, 1, 30).getTime(), TIMES)).toBe(25 * 60 + 30);
    expect(give({ minute: 25 * 60 + 30 }).map((x) => x.prayer)).toEqual(["isha", "qiyam", "witr"]);
    for (const p of PRAYERS) expect(windowOf(p, TIMES)[1], p).toBeGreaterThan(windowOf(p, TIMES)[0]);
  });

  it("whoever does not hold the witr's surahs is not told to pray with them, and with nothing due nothing is made up", () => {
    expect(give({ held: (id) => id < ayah(100, 1) }).some((x) => x.prayer === "witr")).toBe(false);
    expect(give({ wird: { near: [], cycle: [] } }).map((x) => x.prayer)).toEqual(["witr"]);
  });

  it("the prayers' times come from the person's own settings, without a connection", () => {
    const t = timesOf(new Date(2027, 1, 7));
    expect(Object.values(t).every((x) => /^\d{2}:\d{2}$/.test(x))).toBe(true);
    expect(minutesOf(t.Fajr)).toBeLessThan(minutesOf(t.Dhuhr));
    expect(USUAL_PACE).toBeGreaterThan(0);
  });
});
