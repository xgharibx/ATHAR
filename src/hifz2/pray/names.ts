/** The prayers by name, and what they are given, in words. */
import { arDigits } from "@/quran2/data/arabic";
import { spansName } from "../tend/names";
import type { Tend } from "../tend/useTend";
import type { Quran } from "../words";
import { minuteOf, windowOf, type Prayer } from "./share";
import { timesOf } from "./times";

export const PRAYER_NAMES: Record<Prayer, string> = { fajr: "سنة الفجر", duha: "الضحى", dhuhr: "سنة الظهر", maghrib: "سنة المغرب", isha: "سنة العشاء", qiyam: "قيام الليل", witr: "الوتر" };
/** In Ramadan the night prayer is the tarawih too. */
export const prayerName = (p: Prayer, ramadan: boolean): string => (p === "qiyam" && ramadan ? "القيام أو التراويح" : PRAYER_NAMES[p]);
/** The surahs that are narrated for these two, and where. */
export const NARRATED: Partial<Record<Prayer, { why: string; book: string }>> = { witr: { why: "كما كان ﷺ يوتر", book: "سنن النسائي" }, fajr: { why: "كما قرأ ﷺ فيهما", book: "صحيح مسلم" } };

/** The next prayers and what they are given, for the first page. */
export function prayLine(quran: Quran, tend: Tend, now: number): string | null {
  const left = tend.prayers.filter((p) => p.at === null);
  if (!left.length) return tend.prayers.length ? (tend.prayers.length === 1 ? "صليتَ بما ثبت من وردك" : `صليتَ بوردك في ${tend.prayers.length === 2 ? "صلاتين" : `${arDigits(tend.prayers.length)} صلوات`}`) : null;
  const times = timesOf(new Date(now));
  const minute = minuteOf(now, times);
  const ahead = left.filter((p) => windowOf(p.prayer, times)[1] > minute);
  return (ahead.length ? ahead : left).slice(0, 2).map((p) => `${prayerName(p.prayer, tend.ramadan.now)}: ${spansName(quran, p.spans, 3)}`).join("، و");
}
