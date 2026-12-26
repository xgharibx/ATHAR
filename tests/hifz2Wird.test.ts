/** «التعاهُد» (src/hifz2/tend): the day's wird. The promise it makes is tested by living a whole year with it, as several kinds of people would. */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { QuranSounds } from "@/hifz2/ear/quran";
import { newlyHeld, type Held } from "@/hifz2/tend/held";
import { lesson, PAGE, plan, shapeOf, USUAL_PACE, type Wird, type Wish } from "@/hifz2/tend/wird";
import type { Q2Meta } from "@/quran2/data/meta";

const q = new QuranSounds(new Uint8Array(gunzipSync(readFileSync("public/data/hifz2/words.bin.gz"))));
const meta = JSON.parse(readFileSync("public/data/quran2/tanzil-meta.json", "utf8")) as Q2Meta;
const shape = shapeOf(q, meta);
const DAY = 86_400_000;
const dayOf = (ms: number) => Math.floor(ms / DAY);
/** The ayahs of juz a to b. */
const juz = (a: number, b = a): number[] => {
  const at = (n: number) => (n > 30 ? shape.ayahs : q.surahAt[meta.juz[n - 1]![0] - 1]! + meta.juz[n - 1]![1] - 1);
  return Array.from({ length: at(b + 1) - at(a) }, (_, i) => at(a) + i);
};
const minutes = (w: Wird) => (w.time.near + w.time.cycle + w.time.weak + w.time.fresh) / 60;

const WISH: Wish = { minutes: 60, cycle: null, fresh: "none", order: "front" };
const listed = (list: Array<[number, number]>) => list.flatMap(([a, b]) => Array.from({ length: b - a }, (_, i) => a + i));

type Life = {
  start: number[];
  wish: Wish;
  /** How much of a day's wird is recited: 1 all of it, 0 nothing. */
  does?: (day: number) => number;
  /** Ayahs recited that day outside the plan. */
  also?: (day: number) => number[];
  change?: (day: number, wish: Wish) => Wish;
  days?: number;
};
/** Lives with the plan day after day, and holds it to its promise. */
function live({ start, wish, does = () => 1, also = () => [], change, days = 365 }: Life) {
  const held = new Map<number, Held>(start.map((id) => [id, newlyHeld(id, "told", 100 * DAY)]));
  /** The longest cycle promised to each ayah since it was last recited; and how much of the days since then was missed. */
  const promised = new Map<number, number>();
  const missed: number[] = [0];
  let was: { days: number; since: number } | null = null;
  /** When the cycle last had each ayah recited. */
  const round = new Map<number, number>();
  const out = { late: 0, over: 0, most: 0, longest: 0, pieces: 0, cycles: [] as number[], short: 0, lightened: 0, again: 0 };
  for (let d = 0; d < days; d++) {
    const today = 100 + d;
    const at = today * DAY + 3_600_000;
    if (change) wish = change(d, wish);
    const w = plan({ shape, held: [...held.values()], weak: [], today, dayOf, pace: USUAL_PACE, wish, was });
    was = { days: w.days, since: w.since };
    out.cycles.push(w.days);
    out.most = Math.max(out.most, minutes(w));
    if (minutes(w) > wish.minutes + 1) out.over++;
    if (w.over) out.short++;
    if (w.lightened) out.lightened++;
    out.pieces = Math.max(out.pieces, w.cycle.length);
    const near = new Set(listed(w.near));
    for (const h of held.values()) {
      if (near.has(h.id)) continue;
      promised.set(h.id, Math.max(promised.get(h.id) ?? 0, w.days));
      const since = dayOf(h.read || h.since) - 100;
      out.longest = Math.max(out.longest, d - since);
      if (d - since - (missed[d]! - missed[since]!) > promised.get(h.id)! + 1e-6) out.late++;
    }
    const say = (id: number) => {
      held.set(id, { ...held.get(id)!, read: at });
      promised.set(id, w.days);
    };
    for (const id of also(d)) if (held.has(id)) say(id);
    const part = does(d);
    missed.push(missed[d]! + (1 - part));
    if (part <= 0) continue;
    for (const id of near) say(id);
    const ids = listed(w.cycle);
    for (const id of ids.slice(0, Math.ceil(ids.length * part))) {
      if (d - (round.get(id) ?? -1e3) < w.days / 2) out.again++;
      round.set(id, d);
      say(id);
    }
    if (part === 1) for (const id of w.fresh ? listed([w.fresh]) : []) held.set(id, { ...newlyHeld(id, "lesson", at), read: at });
  }
  return { ...out, pages: [...held.keys()].reduce((n, id) => n + shape.words(id), 0) / PAGE, held };
}

describe("a year with it: nothing waits longer than its cycle, and no day goes over its minutes", () => {
  const PEOPLE: Array<[string, Life]> = [
    ["the whole Quran, an hour a day", { start: juz(1, 30), wish: WISH }],
    ["the whole Quran, 45 minutes", { start: juz(1, 30), wish: { ...WISH, minutes: 45 } }],
    ["the whole Quran, three hours", { start: juz(1, 30), wish: { ...WISH, minutes: 180 } }],
    ["the whole Quran, and two days missed every week", { start: juz(1, 30), wish: WISH, does: (d) => (d % 7 < 2 ? 0 : 1) }],
    ["five juz, 20 minutes", { start: juz(26, 30), wish: { ...WISH, minutes: 20 } }],
    ["five juz, and juz 'Amma every Friday besides", { start: juz(26, 30), wish: { ...WISH, minutes: 20 }, also: (d) => (d % 7 === 4 ? juz(30) : []) }],
    ["a beginner, five ayahs a day", { start: [], wish: { minutes: 15, cycle: null, fresh: "five", order: "back" } }],
    ["a beginner, a page a day", { start: [], wish: { minutes: 60, cycle: null, fresh: "page", order: "back" } }],
    ["a beginner, half a page, away for a month", { start: [], wish: { minutes: 30, cycle: null, fresh: "half", order: "back" }, does: (d) => (d >= 180 && d < 210 ? 0 : 1) }],
    ["ten juz and a page a day", { start: juz(21, 30), wish: { ...WISH, fresh: "page", order: "back" } }],
    ["ten juz with a cycle of 14 days, chosen", { start: juz(21, 30), wish: { minutes: 40, cycle: 14, fresh: "half", order: "back" } }],
  ];
  it.each(PEOPLE)("%s", (_, life) => {
    const r = live(life);
    expect(r.late).toBe(0);
    expect(r.over).toBe(0);
    expect(r.short).toBe(0);
    expect(Math.max(...r.cycles)).toBeLessThanOrEqual(30);
    expect(Math.min(...r.cycles)).toBeGreaterThanOrEqual(7);
    // Whoever holds much is not asked for the same page twice in one round.
    if (life.start.length > 500) expect(r.again).toBe(0);
    // One goes on from where one stopped: a day is not made of scraps.
    expect(r.pieces).toBeLessThanOrEqual(life.start.length > 3000 ? 2 : 8);
  });

  it("half of most days: the round is longer by as much, and nothing piles up", () => {
    const r = live({ start: juz(1, 30), wish: WISH, does: (d) => (d % 3 ? 0.5 : 1) });
    expect(r.over).toBe(0);
    expect(r.longest).toBeLessThanOrEqual(Math.ceil(Math.max(...r.cycles) / (2 / 3)) + 2);
  });

  it("what is recited outside the plan is not asked for again before its time", () => {
    const friday = live({ start: juz(26, 30), wish: { ...WISH, minutes: 20 }, also: (d) => (d % 7 === 4 ? juz(30) : []), days: 60 });
    const w = plan({ shape, held: [...friday.held.values()], weak: [], today: 160, dayOf, pace: USUAL_PACE, wish: { ...WISH, minutes: 20 }, was: { days: friday.cycles.at(-1)!, since: 100 } });
    const amma = new Set(juz(30));
    expect(listed(w.cycle).some((id) => amma.has(id))).toBe(false);
  });
});

describe("when time runs short", () => {
  it("the new is lightened first, and the cycle never goes beyond thirty days for it", () => {
    const r = live({ start: [], wish: { minutes: 45, cycle: null, fresh: "page", order: "back" } });
    expect(r.lightened).toBeGreaterThan(20);
    expect(Math.max(...r.cycles)).toBe(30);
  });

  it("minutes that do not carry even thirty days: it says so, with both ways out, and keeps to the minutes", () => {
    const held = juz(1, 30).map((id) => newlyHeld(id, "told", 100 * DAY));
    const w = plan({ shape, held, weak: [], today: 101, dayOf, pace: USUAL_PACE, wish: { ...WISH, minutes: 20, fresh: "five" }, was: null });
    expect(w.over).toMatchObject({ days: 61 });
    expect(w.over!.minutes).toBeGreaterThan(40);
    expect(w.over!.minutes).toBeLessThan(45);
    expect(w.fresh).toBeNull();
    expect(minutes(w)).toBeLessThanOrEqual(21);
    // With as many minutes as it says, it fits.
    expect(plan({ shape, held, weak: [], today: 101, dayOf, pace: USUAL_PACE, wish: { ...WISH, minutes: w.over!.minutes }, was: null })).toMatchObject({ over: null, days: 30 });
  });

  it("a day missed moves nothing: the round is said to be longer, and tomorrow is no heavier", () => {
    const held = new Map(juz(28, 30).map((id) => [id, newlyHeld(id, "told", 100 * DAY)]));
    const wish: Wish = { ...WISH, minutes: 15 };
    let was: { days: number; since: number } | null = null;
    const day = (today: number, recite: boolean) => {
      const w: Wird = plan({ shape, held: [...held.values()], weak: [], today, dayOf, pace: USUAL_PACE, wish, was });
      was = { days: w.days, since: w.since };
      if (recite) for (const id of listed(w.cycle)) held.set(id, { ...held.get(id)!, read: today * DAY });
      return w;
    };
    for (let d = 100; d < 130; d++) day(d, true);
    const before = day(130, false);
    const missed = day(131, false);
    const next = day(132, true);
    expect(next.round).toBe(before.round + 2);
    expect(listed(next.cycle)).toEqual(listed(before.cycle));
    expect(missed.time.cycle).toBe(before.time.cycle);
    expect(next.days).toBe(before.days);
  });
});

describe("the next lesson", () => {
  const known = (ids: number[]) => (id: number) => ids.includes(id);
  const name = (s: [number, number] | null) => s && `${q.key(q.ayahAt[s[0]]!).split(":").slice(0, 2).join(":")}-${q.key(q.ayahAt[s[1]]! - 1).split(":").slice(0, 2).join(":")}`;
  it("from the end of the mushaf it goes surah by surah, each from its beginning", () => {
    expect(name(lesson(shape, known([]), "back", "five"))).toBe("114:1-114:6");
    expect(name(lesson(shape, known(juz(30)), "back", "five"))).toBe("77:1-77:5");
    // At-Tahrim begins at its first ayah, not at the page's.
    expect(name(lesson(shape, known(juz(29, 30).concat(Array.from({ length: q.surahAt[66]! - q.surahAt[65]! }, (_, i) => q.surahAt[65]! + i))), "back", "page"))).toMatch(/^65:1-/);
  });
  it("from its beginning; a long ayah is a lesson alone, and nothing is asked when nothing was wished", () => {
    expect(name(lesson(shape, known([]), "front", "five"))).toBe("1:1-1:7");
    expect(name(lesson(shape, (id) => id < q.surahAt[1]! + 281, "front", "half"))).toBe("2:282-2:282");
    expect(lesson(shape, known([]), "front", "none")).toBeNull();
    expect(lesson(shape, () => true, "front", "page")).toBeNull();
  });
});

describe("the weak places", () => {
  const held = () => juz(29, 30).map((id) => newlyHeld(id, "told", 100 * DAY));
  it("take a fifth of the time at most, the weakest first, and not what today's review has anyway", () => {
    const weak = juz(30).map((id) => ({ ayah: id, words: [q.ayahAt[id]!, q.ayahAt[id + 1]!] as [number, number], likely: 0.5 }));
    const w = plan({ shape, held: held(), weak, today: 101, dayOf, pace: USUAL_PACE, wish: { ...WISH, minutes: 20 }, was: null });
    expect(w.weak.length).toBeGreaterThan(5);
    expect(w.time.weak).toBeLessThanOrEqual(4 * 60);
    expect(w.weak[0]!.ayah).toBe(weak[0]!.ayah);
    const cycle = new Set(listed(w.cycle));
    expect(w.weak.every((p) => !cycle.has(p.ayah))).toBe(true);
  });
});
