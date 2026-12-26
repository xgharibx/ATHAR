/**
 * The day of a wird begins at Fajr, as the app's other days do: what is recited in the
 * night after midnight belongs to the day before. What was missed of the night may still
 * be recited until Dhuhr, as if it had been in the night (Muslim, from ʿUmar).
 */
import { getIbadahDateKey, parseDateKey } from "@/lib/dayBoundaries";

/** The hours of Fajr and Dhuhr, set by the pages from the app's prayer times (useTend.ts). */
export const clock = { fajr: "04:00", dhuhr: "12:00" };

/** A date as a number: tomorrow's is one more. */
export const numberOf = (d: Date): number => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
/** And the date of a number, at some hour of it. */
export function dateOf(day: number, hhmm = "12:00"): Date {
  const u = new Date(day * 86_400_000);
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), h, m);
}

/** A moment's day, as a number. */
export const dayOf = (ms: number): number => numberOf(parseDateKey(getIbadahDateKey(new Date(ms), clock.fajr))!);
/** The moment a day begins, and the one until which the night before it may be caught up. */
export const beginOf = (day: number): number => dateOf(day, clock.fajr).getTime();
export const noonOf = (day: number): number => dateOf(day, clock.dhuhr).getTime();
