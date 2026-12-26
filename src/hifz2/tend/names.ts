/** The parts of a day's wird by name, and what each asks for, in words and as an address. */
import { againAddress } from "../plan";
import { everyDays, newAyahs, nightName, somePlaces } from "../say";
import type { Way } from "../settings";
import { rangeName, type Quran } from "../words";
import { comesBack, type Back } from "./back";
import type { Part, Row } from "./useTend";
import type { Span, Wird } from "./wird";

/** In Ramadan's nights the cycle is the ʿarda. */
export const partName = (part: Part, wird: Pick<Wird, "night"> | null): string => (part === "cycle" && wird?.night ? "العَرْضة" : PARTS[part]);
export const PARTS: Record<Part, string> = { fresh: "الدرس", near: "القريب", cycle: "الدورة", weak: "الضعيف" };
export const ORDER: Part[] = ["fresh", "near", "cycle", "weak"];

/** Stretches of ayahs, by their words. */
export const inWords = ({ q }: Pick<Quran, "q">, list: Span[]): Span[] => list.map(([a, b]) => [q.ayahAt[a]!, q.ayahAt[b]!]);

/** Stretches of ayahs by name: the first two or three, and how many more. */
export function spansName(quran: Quran, list: Span[], most = 2): string {
  const { q, meta } = quran;
  // A number stays on the line of its surah's name.
  const names = inWords(quran, list).map(([a, b]) => rangeName(q, meta, a, b).replace(/ (?=[٠-٩])/g, "\u00a0"));
  // Whole surahs one after the other: «الأعلى، الكافرون، الإخلاص».
  const short = names.length > 1 && names.every((x) => x.startsWith("سورة ")) ? names.map((x) => x.slice(5)) : names;
  return short.length <= most ? short.join("، ") : `${short.slice(0, most).join("، ")} و${somePlaces(short.length - most)} غيرها`;
}

/** What a row asks for. */
export function nameOf(quran: Quran, row: Row): string {
  const list = row.left.length ? row.left : row.all;
  return row.part === "weak" ? somePlaces(list.length) : spansName(quran, list);
}

/** And why it is there. */
export function whatOf(row: Row, wird: Wird, back: Back | null = null): string {
  if (!row.left.length) return row.part === "fresh" && back ? `تمّ. يعود ${comesBack(back.next)}` : "تمّ";
  if (row.done > 0) return "بقي هذا منه";
  if (row.part === "fresh") return newAyahs(row.all.reduce((n, [a, b]) => n + b - a, 0));
  if (row.part === "near") return "آخر ما حفظت، كل يوم حتى يثبت";
  if (row.part === "weak") return row.twins ? "ما تعثّرتَ فيه، ومعه ما يشبهه" : "مواضع تعثّرتَ فيها، تعود قبل دورها";
  return wird.night ? `${nightName(wird.night)} من رمضان` : `يعود محفوظك كله ${everyDays(wird.days)}`;
}

const wordsOf = (quran: Quran, row: Row): Span[] => (row.part === "weak" ? row.left : inWords(quran, row.left));
export const addressOf = (quran: Quran, row: Row, way: Way): string => againAddress(wordsOf(quran, row), way);

/** What is left of the day, but for the lesson, to be recited in one walk: a weak place that comes in the near or the cycle anyway is not asked for twice. Null when it is no more than one row. */
export function allLeft(quran: Quran, rows: Row[]): { spans: Span[]; seconds: number } | null {
  const mine = rows.filter((r) => r.part !== "fresh" && r.left.length);
  if (mine.length < 2) return null;
  const spans: Span[] = [];
  for (const r of mine) for (const [a, b] of wordsOf(quran, r)) if (!spans.some(([x, y]) => a < y && b > x)) spans.push([a, b]);
  return { spans, seconds: mine.reduce((n, r) => n + r.seconds * (1 - r.done), 0) };
}
