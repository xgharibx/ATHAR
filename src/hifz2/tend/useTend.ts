/**
 * The day's wird on the page: what is held and what slipped are read, what the old section
 * learned meanwhile is brought in, and the day's plan is made once, in its morning. What
 * has been recited since then is ticked by itself, wherever it was recited from.
 *
 * In Ramadan, once the person has said yes to it, the night's part of the ʿarda takes the
 * cycle's place. And what was missed of the night may be caught up until Dhuhr.
 */
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useQ2Store } from "@/quran2/store";
import { useNoorStore } from "@/store/noorStore";
import { getBrought, getDay, getHeld, getProgress, getSpots, keepBrought, keepDay, lastSittings, recoverDraft, sittingsBetween, type Day } from "../db";
import { fromPhone } from "../fromPhone";
import { minuteOf, PRAYERS, share, type Portion, type Praying } from "../pray/share";
import { timesOf } from "../pray/times";
import { boundsOf, follow, heardIn, LAST, type Arda, type Heard } from "../ramadan/arda";
import { ramadans, type Month } from "../ramadan/when";
import { takeRecords } from "../pocket";
import { aloud, type SittingRecord } from "../record";
import { useSettings, type Settings } from "../settings";
import { stops } from "../silent";
import type { Quran } from "../words";
import { backOf, type Back } from "./back";
import { bring } from "./bring";
import { beginOf, clock, dayOf, noonOf } from "./day";
import type { Held } from "./held";
import { isWeak, placesDue, wordOf, type Spot } from "./spots";
import { listed, plan, shapeOf, spans, USUAL_PACE, type Place, type Shape, type Span, type Wird, type Wish } from "./wird";

export type Part = "fresh" | "near" | "cycle" | "weak";
export type Row = {
  part: Part;
  /** The ayahs, or for the weak places their words, [from, to). */
  all: Span[];
  left: Span[];
  seconds: number;
  /** How much of it is done, 0 to 1. */
  done: number;
  /** Among the weak places is one that never slipped: it is there beside the one it was mixed up with. */
  twins?: true;
};
/** What a prayer was given; the record that says it was prayed, if it was; and whether all of it was recited today anyway. */
export type Prayed = Portion & { at: number | null; read: boolean };
export type Tend = {
  shape: Shape;
  held: Held[];
  spots: Spot[];
  pace: number;
  today: number;
  /** None until there is something held or something new to learn. */
  wird: Wird | null;
  rows: Row[];
  /** The plan was changed after today's wird had begun: the change is for tomorrow. */
  later: boolean;
  /** What was missed of last night and is still open (ms): what is left of it, and the seconds that takes. */
  night: { left: Span[]; until: number; seconds: number } | null;
  prayers: Prayed[];
  /** What was learned today, and when it comes back. */
  back: Back | null;
  arda: Arda | null;
  /** The Ramadan we are in, or the one that comes. */
  ramadan: { month: Month; now: boolean };
};

let shape: Shape | null = null;
export const shapeFor = ({ q, meta }: Pick<Quran, "q" | "meta">): Shape => (shape ??= shapeOf(q, meta));

/** Seconds a word, from this person's own latest sittings: the middle one of them, when there are three or more. */
export function paceOf(sittings: SittingRecord[]): number {
  const all = sittings.filter((r) => aloud(r) && r.words >= 20 && r.ms > 0).map((r) => r.ms / r.words / 1000).sort((a, b) => a - b);
  return all.length < 3 ? USUAL_PACE : Math.min(2.5, Math.max(0.35, all[all.length >> 1]!));
}

/**
 * What of a day's wird has been recited, and what is left. `told`: the ayahs that a listener heard
 * that night; the ʿarda goes by these, and not by what was recited in a prayer.
 */
export function rowsOf({ q }: Pick<Quran, "q">, sh: Shape, day: Pick<Day, "day" | "wird" | "night">, held: Held[], spots: Spot[], told: Set<number> | null = null): Row[] {
  const w = day.wird;
  const by = new Map(held.map((h) => [h.id, h]));
  const row = (part: Part, all: Span[], seconds: number, isDone: (id: number) => boolean): Row | null => {
    const ids = listed(all);
    if (!ids.length) return null;
    const left = ids.filter((id) => !isDone(id));
    const words = (list: number[]) => list.reduce((n, id) => n + sh.words(id), 0);
    return { part, all, left: spans(left), seconds, done: 1 - words(left) / words(ids) };
  };
  /** Recited this morning for the night before: it is not asked for again today. */
  const caught = (h: Held) => Boolean(day.night) && h.read === day.night!.at;
  const recited = (id: number) => {
    const h = by.get(id);
    // What is no longer held is no longer asked for.
    return !h || (h.read > 0 && dayOf(h.read) >= day.day) || caught(h);
  };
  const heard = (id: number) => {
    const h = by.get(id);
    return !h || Boolean(told?.has(id)) || caught(h);
  };
  const spotsIn = (p: Place) => spots.filter((x) => wordOf(q, x.key) >= p.words[0] && wordOf(q, x.key) < p.words[1]);
  const tried = (p: Place) => spotsIn(p).every((x) => dayOf(Math.max(x.last, x.seen ?? 0)) >= day.day);
  const weak = w.weak.filter((p) => !tried(p)).map((p) => p.words);
  return [
    row("fresh", w.fresh ? [w.fresh] : [], w.time.fresh, (id) => by.has(id)),
    row("near", w.near, w.time.near, recited),
    row("cycle", w.cycle, w.time.cycle, w.night ? heard : recited),
    w.weak.length ? { part: "weak" as const, all: w.weak.map((p) => p.words), left: weak, seconds: w.time.weak, done: 1 - weak.length / w.weak.length, ...(w.weak.some((p) => spotsIn(p).every((x) => !x.count)) ? { twins: true as const } : {}) } : null,
  ].filter((r): r is Row => r !== null);
}

/** A plan as it is remembered with the day that was made for it. */
export const signOf = (w: Wish): string => [w.minutes, w.cycle ?? "", w.fresh, w.order].join();

/** Has any of it been recited today? What was caught up of the night is not of today. */
const begun = (quran: Pick<Quran, "q">, sh: Shape, d: Day, held: Held[], spots: Spot[], told: Set<number> | null = null): boolean => rowsOf(quran, sh, { ...d, night: null }, held, spots, told).some((r) => r.done > 0);

export type Morning = {
  quran: Quran;
  shape: Shape;
  wish: Wish;
  held: Held[];
  spots: Spot[];
  pace: number;
  /** The last day that was made. */
  before: Day | null;
  now: number;
  /** The ʿarda, when there is one: as it stands tonight, and what a listener had heard by the end of last night. */
  arda?: { state: Arda; year: number; lastNight: Set<number> } | null;
};

/** Today's plan: the one made this morning, or a new one when the day is new, or when something was changed before anything was recited. */
export function today({ quran, shape: sh, wish, held, spots, pace, before, now, arda = null }: Morning): Day | null {
  const day = dayOf(now);
  const going = arda !== null && arda.state.left > 0 && arda.state.tonight >= 1;
  const sign = signOf(wish) + (going ? `|${arda.year}x${arda.state.times}` : "");
  // What today's own lesson added is no change.
  const count = held.filter((h) => !h.learned || dayOf(h.learned) < day).length;
  // «من نام عن حزبه…»: until Dhuhr, what was left of last night is still open.
  const night = before?.day === day ? (before.night ?? null) : before?.day === day - 1 && now < noonOf(day) ? leftOf(quran, sh, before, held, spots, arda?.lastNight ?? null) : null;
  const caught = night ? caughtOf(night, held) : 0;
  if (before?.day === day) {
    const same = before.wish === sign && before.held === count && (before.caught ?? 0) === caught;
    if (same || begun(quran, sh, before, held, spots, arda?.state.told)) return before;
  }
  const ids = new Set(held.map((h) => h.id));
  const wird = plan({
    shape: sh,
    held,
    weak: placesDue(quran.q, spots, (id) => ids.has(id), stops(quran.q, quran.text), day, dayOf),
    today: day,
    dayOf,
    pace,
    wish,
    // A plan that was changed is a new promise: its cycle is not held to the old one.
    was: before && !before.wird.night && before.wish.split("|")[0] === signOf(wish) ? { days: before.wird.days, since: before.wird.since } : null,
    night: going ? { spans: arda.state.next, number: arda.state.tonight, days: Math.ceil(LAST / arda.state.times) } : null,
  });
  return wird.near.length || wird.cycle.length || wird.fresh || wird.weak.length ? { day, wird, wish: sign, held: count, night, caught, made: now } : null;
}

/** What yesterday's wird still asked for of the near and the cycle, and the moment of the night it would count for. */
function leftOf(quran: Pick<Quran, "q">, sh: Shape, yesterday: Day, held: Held[], spots: Spot[], told: Set<number> | null): NonNullable<Day["night"]> | null {
  const left = rowsOf(quran, sh, yesterday, held, spots, told).filter((r) => r.part === "near" || r.part === "cycle").flatMap((r) => r.left);
  return left.length ? { spans: left, until: noonOf(yesterday.day + 1), at: beginOf(yesterday.day + 1) - 60_000 } : null;
}
function caughtOf(night: NonNullable<Day["night"]>, held: Held[]): number {
  const mine = new Set(listed(night.spans));
  return held.filter((h) => mine.has(h.id) && h.read === night.at).length;
}

/** The hours of Fajr and Dhuhr as the app knows them: a day begins with the one, and the night can be caught up until the other. */
export function readHours(): void {
  const t = timesOf(new Date());
  clock.fajr = useNoorStore.getState().lastKnownFajrTime ?? t.Fajr;
  clock.dhuhr = t.Dhuhr;
}

/** What the old section has learned since the last time. Gives back how many pages came. */
export async function bringOld({ q, meta }: Pick<Quran, "q" | "meta">): Promise<number> {
  const { hifz, tasmeeLog } = useQ2Store.getState();
  const done = await getBrought();
  if (!Object.keys(hifz).length && !tasmeeLog.length) return 0;
  const b = bring(q, meta, { hifz, tasmeeLog }, new Map((await getHeld()).map((h) => [h.id, h])), done, Date.now());
  if (b.rows.length || b.spots.length || b.done.at !== done.at || b.pages) await keepBrought(b.rows, b.spots, b.done);
  return b.pages;
}

/** The old data stays where it is, and is tried again the next time. */
export const notBrought = (e: unknown): number => {
  console.warn("[hifz2] the old section's data was not brought in", e);
  return 0;
};

/** The ayahs that a year's ʿarda is about: those that were held before its first night. */
export const ardaIds = (held: Held[], month: Month): number[] => held.filter((h) => !h.learned || dayOf(h.learned) < month.first - 1).map((h) => h.id);

/** What a listener heard in a month's nights. */
export const heardOf = async (q: Quran["q"], month: Month): Promise<Heard[]> => heardIn(q, await sittingsBetween(...boundsOf(month)));

export async function loadTend(quran: Quran, { plan: wish, away, arda: yes, praying }: Pick<Settings, "plan" | "away" | "arda" | "praying">): Promise<Tend> {
  readHours();
  await recoverDraft(quran.q).catch(() => undefined);
  await takeRecords().catch(() => undefined);
  await bringOld(quran).catch(notBrought);
  const sh = shapeFor(quran);
  const now = Date.now();
  const number = dayOf(now);
  const months = ramadans(number);
  const [held, spots, sittings, before, lessons] = await Promise.all([getHeld(), getSpots(), lastSittings(10), getDay(), getProgress()]);
  const pace = paceOf(sittings);

  let arda: Morning["arda"] = null;
  if (months.now && yes?.year === months.now.year) {
    const g = { shape: sh, ids: ardaIds(held, months.now), times: yes.times, month: months.now, heard: await heardOf(quran.q, months.now) };
    arda = { state: follow({ ...g, today: number }), year: yes.year, lastNight: follow({ ...g, today: number - 1 }).told };
  }

  let day = wish && !away ? today({ quran, shape: sh, wish, held, spots, pace, before, now, arda }) : null;
  const prayed = new Map((day ? await sittingsBetween(beginOf(number), now + 1) : []).flatMap((r) => (r.way === "prayed" && r.prayer ? [[r.prayer, r.at] as const] : [])));
  if (day && (day !== before || !day.prayers || day.praying !== prayingSign(praying))) {
    // A prayer that was prayed keeps what it was prayed with.
    const kept = before?.day === number ? (before.prayers ?? []).filter((p) => prayed.has(p.prayer)) : [];
    const rest = prayersOf(quran, sh, day, held, spots, { ...praying, prayers: praying.prayers.filter((p) => !prayed.has(p)) }, now);
    day = { ...day, prayers: PRAYERS.flatMap((p) => [...kept, ...rest].filter((x) => x.prayer === p)), praying: prayingSign(praying) };
    await keepDay(day);
  }
  const by = new Map(held.map((h) => [h.id, h]));
  const rows = day ? rowsOf(quran, sh, day, held, spots, arda?.state.told) : [];
  // A long ayah is learned in some days: today's part of it is done when it was gone through, though it is not held yet.
  const fresh = rows.find((r) => r.part === "fresh");
  if (fresh?.left.length && lessons.some((p) => p.through && p.day === number && p.span.join() === day!.wird.fresh?.join())) Object.assign(fresh, { left: [], done: 1 });
  const night = day?.night && now < day.night.until ? spans(listed(day.night.spans).filter((id) => by.has(id) && by.get(id)!.read < day.night!.at)) : [];
  return {
    shape: sh,
    held,
    spots,
    pace,
    today: number,
    wird: day?.wird ?? null,
    rows,
    later: Boolean(day && wish && day.wish.split("|")[0] !== signOf(wish)),
    night: night.length ? { left: night, until: day!.night!.until, seconds: listed(night).reduce((n, id) => n + sh.words(id), 0) * pace } : null,
    prayers: (day?.prayers ?? []).map((p) => ({ ...p, at: prayed.get(p.prayer) ?? null, read: listed(p.spans).every((id) => dayOf(by.get(id)?.read ?? 0) >= number) })),
    back: wish && !away ? backOf(held, timesOf(new Date(now)), now) : null,
    arda: arda?.state ?? null,
    ramadan: { month: months.now ?? months.next, now: months.now !== null },
  };
}

const prayingSign = (p: Praying): string => [p.length, ...p.prayers].join();

/** What the prayers that are still to come today are given. A place that slipped is for reciting to a listener, not for a prayer. */
function prayersOf(quran: Quran, sh: Shape, day: Day, held: Held[], spots: Spot[], praying: Praying, now: number): Portion[] {
  const by = new Map(held.map((h) => [h.id, h]));
  const shaky = new Set(spots.filter((x) => isWeak(x) && x.count).map((x) => quran.q.ayahOf(wordOf(quran.q, x.key))));
  const times = timesOf(new Date(now));
  return share({ q: quran.q, shape: sh, wird: day.wird, held: (id) => by.has(id), firm: (id) => !shaky.has(id) && by.get(id)?.own?.grade !== 1, praying, times, minute: minuteOf(now, times) });
}

/** What is held and this person's pace, for the page where the plan is chosen. */
export type Base = Pick<Tend, "shape" | "held" | "pace"> & {
  /** The cycle in force, the plan it was made for (signOf), and whether today's wird has begun. None in Ramadan's nights. */
  was: { days: number; since: number; wish: string; begun: boolean } | null;
};
export async function loadBase(quran: Quran): Promise<Base> {
  readHours();
  const [held, spots, sittings, day] = await Promise.all([getHeld(), getSpots(), lastSittings(10), getDay()]);
  const sh = shapeFor(quran);
  return { shape: sh, held, pace: paceOf(sittings), was: day && !day.wird.night ? { days: day.wird.days, since: day.wird.since, wish: day.wish, begun: day.day === dayOf(Date.now()) && begun(quran, sh, day, held, spots) } : null };
}

export function useTend(quran: Quran): UseQueryResult<Tend> {
  const { plan: wish, away, arda, praying } = useSettings();
  return useQuery({ queryKey: ["hifz2", "tend", wish, away, arda, praying], queryFn: () => loadTend(quran, { plan: wish, away, arda, praying }), refetchOnWindowFocus: true, ...fromPhone });
}
