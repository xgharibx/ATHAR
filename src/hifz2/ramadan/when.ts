/**
 * When Ramadan is, by the Umm al-Qura calendar and the day or two that the person has set
 * in the app's settings for their country's sighting. A night comes before its day: the first
 * night is the evening before the first of the month, so night `n` belongs to the wird's day
 * `first + n - 2`.
 */
import { forHijri, getHijriOffsetDays, gregorianToHijri } from "@/lib/hijri";
import { dateOf } from "../tend/day";

export type Month = {
  /** The Hijri year. */
  year: number;
  /** The day of the first of Ramadan, as a day number (tend/day.ts), and how many days it has by the calendar. */
  first: number;
  days: number;
};

type Hijri = { year: number; month: number; day: number };
let format: Intl.DateTimeFormat | null | undefined;

function hijri(day: number): Hijri {
  const date = forHijri(dateOf(day));
  if (format === undefined) {
    try {
      format = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", { year: "numeric", month: "numeric", day: "numeric" });
      if (format.resolvedOptions().calendar !== "islamic-umalqura") format = null;
    } catch {
      format = null;
    }
  }
  if (!format) return gregorianToHijri(date);
  const part = (type: string) => Number.parseInt(format!.formatToParts(date).find((p) => p.type === type)?.value ?? "", 10);
  return { year: part("year"), month: part("month"), day: part("day") };
}

const known = new Map<string, Month>();

/** Ramadan of a Hijri year: guessed from the months' mean length, then looked for day by day. */
function find(year: number, near: number, at: Hijri): Month {
  const key = `${year}:${getHijriOffsetDays()}`;
  const before = known.get(key);
  if (before) return before;
  const guess = near + Math.round(((year - at.year) * 12 + (9 - at.month)) * 29.5306 - at.day + 1);
  let first = guess;
  for (let off = 0; off <= 6; off++) {
    const day = [guess + off, guess - off].find((d) => {
      const h = hijri(d);
      return h.year === year && h.month === 9 && h.day === 1;
    });
    if (day === undefined) continue;
    first = day;
    break;
  }
  const month = { year, first, days: hijri(first + 29).month === 9 ? 30 : 29 };
  known.set(key, month);
  return month;
}

/**
 * The Ramadan that a day of the wird is in, from its first night to the night of the feast; the
 * one that comes; and the last one that is over.
 */
export function ramadans(today: number): { now: Month | null; next: Month; last: Month } {
  const at = hijri(today);
  const near = find(at.year, today, at);
  const over = today >= near.first + near.days;
  const inside = today >= near.first - 1 && !over;
  return {
    now: inside ? near : null,
    next: over || inside ? find(at.year + 1, today, at) : near,
    last: over ? near : find(at.year - 1, today, at),
  };
}

/** Which night of the month a day of the wird ends with: 1 for the evening before the first; 0 or less before that. */
export const nightOf = (month: Month, day: number): number => day - month.first + 2;
/** And the day of the wird that a night belongs to. */
export const dayOfNight = (month: Month, night: number): number => month.first + night - 2;
