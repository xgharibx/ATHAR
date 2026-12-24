/**
 * When a kept answer comes back. The first time is the next day; after that
 * the person says how well they knew it, and the same engine that brings back
 * the pages they memorise (quran2/hifz/fsrs.ts) sets the day. What is known
 * goes further away each time, and what was forgotten returns the next day.
 */
import * as React from "react";
import { arCount, arNum } from "@/lib/formatNumber";
import { localDayKey } from "@/lib/reviewToday";
import { addDays, daysBetween } from "@/lib/qadaa";
import { type Grade, preview, review } from "@/quran2/hifz/fsrs";
import { type Keep, KEEPS_CHANGED, listKeeps } from "./keeps";
import type { Turn } from "./talks";

/** More than anyone can go through; each one carries its texts with it. */
export const KEEPS_MOST = 300;
/** An answer from Athar, or a text from the phone's own books. Not a request, not what rests on their own record, and never the words said to someone in danger. */
export const mayKeep = (turn: Turn): boolean => turn.by !== "phone" && turn.state === "done" && turn.shown.length > 0 && !turn.care && !turn.request && !turn.sent?.day.length;
export const keepOf = (turn: Turn, now = Date.now()): Keep => ({ id: turn.id, question: turn.question, at: now, by: turn.by, shown: turn.shown, items: turn.items, card: null, due: addDays(localDayKey(now), 1) });

/** Those whose day has come, the longest waiting first. */
export const dueOf = (keeps: Keep[], now = Date.now()): Keep[] => { const today = localDayKey(now); return keeps.filter((k) => k.due <= today).sort((a, b) => a.due.localeCompare(b.due) || a.at - b.at); };
/** All of them, the soonest first. */
export const listOf = (keeps: Keep[]): Keep[] => [...keeps].sort((a, b) => a.due.localeCompare(b.due) || a.at - b.at);
/** After it was read again: how well it was known sets the day it returns. */
export function graded(keep: Keep, grade: Grade, now = Date.now()): Keep { const card = review(keep.card, grade, now); return { ...keep, card, due: localDayKey(card.due) }; }
export const GRADES: Array<[Grade, string]> = [[1, "نسيتها"], [2, "بصعوبة"], [3, "جيد"], [4, "متقنة"]];

/** «غدًا», «بعد ٤ أيام», «بعد أسبوعين», «بعد ٣ أشهر» */
export function afterDays(n: number): string {
  if (n <= 0) return "اليوم";
  if (n === 1) return "غدًا";
  const of = (k: number, one: string, two: string, few: string, many: string) => `بعد ${k > 10 ? `${arNum(k)} ${many}` : arCount(k, { one, two, few })}`;
  if (n < 14) return of(n, "يوم", "يومين", "أيام", "يومًا");
  if (n < 60) return of(Math.round(n / 7), "أسبوع", "أسبوعين", "أسابيع", "أسبوعًا");
  return n < 350 ? of(Math.round(n / 30), "شهر", "شهرين", "أشهر", "شهرًا") : "بعد سنة";
}
export const whenBack = (due: string, now = Date.now()): string => afterDays(daysBetween(localDayKey(now), due));
/** What each choice would do, to stand under it. */
export const wouldReturn = (keep: Keep, now = Date.now()): Record<Grade, string> => { const days = preview(keep.card, now); return { 1: afterDays(days[1]), 2: afterDays(days[2]), 3: afterDays(days[3]), 4: afterDays(days[4]) }; };
/** «سؤال واحد», «سؤالان», «٥ أسئلة», «١٢ سؤالًا» */
export const questions = (n: number): string => (n === 1 ? "سؤال واحد" : n > 10 ? `${arNum(n)} سؤالًا` : arCount(n, { one: "سؤال", two: "سؤالان", few: "أسئلة" }));

/** The kept answers as they are now. `null` until they were read. */
export function useKeeps(): Keep[] | null {
  const [list, setList] = React.useState<Keep[] | null>(null);
  React.useEffect(() => {
    let here = true;
    const read = () => void listKeeps().then((l) => { if (here) setList(l); });
    // A phone left open overnight: what is due is counted anew when it is looked at again.
    const seen = () => { if (!document.hidden) read(); };
    read(); window.addEventListener(KEEPS_CHANGED, read); document.addEventListener("visibilitychange", seen);
    return () => { here = false; window.removeEventListener(KEEPS_CHANGED, read); document.removeEventListener("visibilitychange", seen); };
  }, []);
  return list;
}
