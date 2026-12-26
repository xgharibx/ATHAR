/**
 * «ميزان الجديد»: what a pace of learning costs in a month, in three, in six and in a year,
 * told before it is chosen. Each new page adds to what must be recited again.
 */
import { LEARNING, LEAST_CYCLE, MOST_CYCLE, NEAR_DAYS, PAGE, type Fresh } from "./wird";

/** Words learned in a day, on the whole. */
export const A_DAY: Record<Fresh, number> = { none: 0, five: 45, half: PAGE / 2, page: PAGE };
/** The whole mushaf. */
const ALL = 77_433;
const MONTH = 30.4;

/** Minutes a day. */
export type Cost = { months: number; lesson: number; near: number; cycle: number };
export const sum = (c: Cost): number => c.lesson + c.near + c.cycle;

/** What this pace asks for after so many months, with everything coming back within `cycle` days. */
export function costAfter(months: number, o: { held: number; pace: number; fresh: Fresh; cycle: number }): Cost {
  const a = A_DAY[o.fresh];
  const days = months * MONTH;
  const learned = Math.min(ALL - o.held, a * days);
  const still = learned < ALL - o.held;
  const near = Math.min(learned, a * NEAR_DAYS);
  const m = (words: number) => (words * o.pace) / 60;
  return { months, lesson: still ? m(a * LEARNING) : 0, near: still ? m(near) : 0, cycle: m((o.held + learned - (still ? near : 0)) / o.cycle + (still && days > NEAR_DAYS ? a : 0)) };
}

/** For how many months the minutes carry this pace: Infinity when they always do, 0 when they do not even now. */
export function lasts(minutes: number, o: { held: number; pace: number; fresh: Fresh; cycle: number }): number {
  for (let m = 0; m <= 120; m++) if (sum(costAfter(m, o)) > minutes) return Math.max(0, m - 1);
  return Infinity;
}

/** The shortest cycle that these minutes carry with this pace of new, today; null when even the longest is too much. */
export function shortestCycle(minutes: number, o: { held: number; pace: number; fresh: Fresh }): number | null {
  for (let days = LEAST_CYCLE; days <= MOST_CYCLE; days++) if (sum(costAfter(0, { ...o, cycle: days })) <= minutes) return days;
  return null;
}
