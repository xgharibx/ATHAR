/** What the cards of an answer draw, worked out in plain values (Cards.tsx draws it). */
import { fold } from "../../supabase/functions/athar2/words";
import { arNum } from "@/lib/formatNumber";
import type { Turn } from "./talks";
import type { Row } from "./types";

// ---- what stands behind the answer
/** «آيتين», «٣ آيات»: a count in the form the verbs before it need. */
export const some = (n: number, one: string, two: string, few: string, many: string): string => (n === 1 ? one : n === 2 ? two : `${arNum(n)} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`);
const SUMS: Record<string, string> = { zakat: "حسب الزكاة", inheritance: "حسب الأنصبة", date: "حسب الأيام", arithmetic: "حسب بالكود", share: "قسم على الأيام" };
/** «قرأ فتويين»، «حسب الزكاة»، «راجع ٣ جمل»: counted from the texts the answer really rests on. */
export function tracesOf(turn: Turn): string[] {
  const items = Object.values(turn.items), count = (kind: string) => items.filter((i) => i.kind === kind).length, books = new Set(items.flatMap((i) => (i.kind === "book" ? [i.id.split("/")[0]] : []))).size;
  const own = turn.shown.some((s) => (s.piece.from ?? []).includes("my_day")), sums = [...new Set(items.flatMap((i) => (i.kind === "sum" ? [SUMS[i.sum.what] ?? SUMS.arithmetic!] : [])))];
  const verses = count("verse"), hadiths = count("hadith"), fatwas = count("fatwa");
  const read = [own ? "نظر في سجلّك" : "", verses ? `فتح ${some(verses, "آية", "آيتين", "آيات", "آية")}` : "", hadiths ? `قرأ ${some(hadiths, "حديثًا", "حديثين", "أحاديث", "حديثًا")}` : "", fatwas ? `قرأ ${some(fatwas, "فتوى", "فتويين", "فتاوى", "فتوى")}` : "", books ? `فتح ${some(books, "كتابًا", "كتابين", "كتب", "كتابًا")}` : "", ...sums].filter(Boolean);
  return [...read.slice(0, 3), ...(turn.weighed ? [`راجع ${some(turn.weighed, "جملة", "جملتين", "جمل", "جملة")}`] : [])];
}

// ---- the map of opinions
export type Stop = { view: string; who: string[] };
/** Those who hold the same stand together, in the order the answer gave them. Nothing to draw when a view is missing, or all agree. */
export function stopsOf(rows: Row[]): Stop[] {
  if (rows.some((r) => !r.view)) return [];
  const stops: Stop[] = [];
  for (const r of rows) { const same = stops.find((s) => fold(s.view) === fold(r.view!)); if (same) same.who.push(r.who); else stops.push({ view: r.view!, who: [r.who] }); }
  return stops.length > 1 && stops.length < 5 ? stops : [];
}
/** The person's own school first, when they have chosen one. It stays on the phone, and changes no words. */
export const mineFirst = (rows: Row[], school: string | null): number[] => { const all = rows.map((_, i) => i), at = school ? rows.findIndex((r) => fold(r.who).includes(fold(school))) : -1; return at > 0 ? [at, ...all.filter((i) => i !== at)] : all; };

// ---- who graded a hadith, and how
/** Read the same way on the server and here (check.ts). */
export { type Grade, gradeOf } from "../../supabase/functions/athar2/check";
