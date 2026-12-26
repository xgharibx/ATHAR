/**
 * A lesson comes back the same day: after the next prayer, and before sleep. The next morning
 * it is there again, first in «القريب» (wird.ts). Three short returns, hours apart and with a
 * night's sleep between them, keep more than the same minutes in one sitting.
 *
 * Nothing is stored: a return is done when its ayahs were recited after its time had come,
 * wherever that was from, in a prayer too.
 */
import { minutesOf, type Times } from "../pray/times";
import { dateOf, dayOf } from "./day";
import type { Held } from "./held";

export type When = "Dhuhr" | "Asr" | "Maghrib" | "Isha" | "sleep";
export type Return = { at: number; when: When };

const MINUTE = 60_000;
/** Sooner than this it has not been away (minutes). */
const AWAY = 60;
/** «قبل النوم»: ten in the evening, or so long after the night prayer (minutes). */
const EVENING = 22 * 60;
const AFTER_ISHA = 75;

/** When what was learned at this moment comes back on the same day. */
export function returnsOf(learned: number, times: Times): Return[] {
  const midnight = dateOf(dayOf(learned), "00:00").getTime();
  const at = (minutes: number) => midnight + minutes * MINUTE;
  const sleep = at(Math.max(EVENING, minutesOf(times.Isha) + AFTER_ISHA));
  const out: Return[] = [];
  const next = (["Dhuhr", "Asr", "Maghrib", "Isha"] as const).find((p) => at(minutesOf(times[p])) >= learned + AWAY * MINUTE);
  if (next && at(minutesOf(times[next])) <= sleep - AWAY * MINUTE) out.push({ at: at(minutesOf(times[next])), when: next });
  if (sleep >= learned + AWAY * MINUTE) out.push({ at: sleep, when: "sleep" });
  return out;
}

export type Back = {
  /** The ayahs learned today. */
  ids: number[];
  /** The return whose time has come, if they were not recited since. */
  due: Return | null;
  /** Those that are still to come. */
  next: Return[];
};

/** Today's lesson and its returns; null when nothing was learned today. */
export function backOf(held: Held[], times: Times, now: number): Back | null {
  const mine = held.filter((h) => h.from === "lesson" && h.learned && dayOf(h.learned) === dayOf(now));
  if (!mine.length) return null;
  const all = returnsOf(Math.max(...mine.map((h) => h.learned!)), times);
  const come = all.filter((r) => r.at <= now).at(-1);
  return {
    ids: mine.map((h) => h.id),
    due: come && mine.some((h) => h.read < come.at) ? come : null,
    next: all.filter((r) => r.at > now),
  };
}

const NAMES: Record<When, string> = { Dhuhr: "بعد الظهر", Asr: "بعد العصر", Maghrib: "بعد المغرب", Isha: "بعد العشاء", sleep: "قبل النوم" };
/** «بعد المغرب، ثم قبل النوم، ثم صباح الغد». */
export const comesBack = (next: Return[]): string => [...next.map((r) => NAMES[r.when]), "صباح الغد"].join("، ثم ");
