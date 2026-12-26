/**
 * A mark in words. What was said is shown only as the Quran's own text (the word as it
 * stands in the place it came from); when it is no word of the Quran, the letter that
 * was heard is named instead. Nobody is told that he forgot, or failed.
 */
import { arDigits } from "@/quran2/data/arabic";
import type { Trouble } from "./ear/ear";
import { ANOTHER, SKIPPED, VOWEL_CHANGED } from "./ear/evidence";
import { NAMES } from "./ear/sounds";
import { SELF, SHEIKH, SHEIKH_TAJWEED, type Mark } from "./record";
import { line as inWords, placeName, written, type Quran } from "./words";

const LETTERS: Record<string, string> = {
  "ء": "الهمزة", "ب": "الباء", "ت": "التاء", "ث": "الثاء", "ج": "الجيم", "ح": "الحاء", "خ": "الخاء", "د": "الدال", "ذ": "الذال", "ر": "الراء", "ز": "الزاي", "س": "السين",
  "ش": "الشين", "ص": "الصاد", "ض": "الضاد", "ط": "الطاء", "ظ": "الظاء", "ع": "العين", "غ": "الغين", "ف": "الفاء", "ق": "القاف", "ك": "الكاف", "ل": "اللام", "م": "الميم",
  "ن": "النون", "ه": "الهاء", "و": "الواو", "ي": "الياء", "ں": "النون", "۾": "الميم", "ا": "المدّ بالألف", "ۦ": "المدّ بالياء", "ۥ": "المدّ بالواو", "َ": "الفتح", "ُ": "الضم", "ِ": "الكسر",
};
export const soundName = (c: number): string | null => LETTERS[NAMES[c] ?? ""] ?? null;

/** A number and what it counts, as Arabic counts: one, two, 3 to 10, 11 to 99, and the hundreds. */
function count(n: number, one: string, two: string, few: string, many: string, hundreds = many): string {
  if (n === 1) return one;
  if (n === 2) return two;
  const rest = n % 100;
  return `${arDigits(n)} ${rest >= 3 && rest <= 10 ? few : rest > 10 ? many : hundreds}`;
}
/** «كلمة»، «كلمتان»، «٣ كلمات»، «١١ كلمة». */
export const countWords = (n: number, two = "كلمتان"): string => count(n, "كلمة", two, "كلمات", "كلمة");
export const countAlerts = (n: number): string => count(n, "تنبيه واحد", "تنبيهان", "تنبيهات", "تنبيهًا", "تنبيه");
export const countTimes = (n: number): string => count(n, "مرة", "مرتين", "مرات", "مرة");
export const countOthers = (n: number): string => count(n, "موضع آخر", "موضعان آخران", "مواضع أخرى", "موضعًا آخر", "موضع آخر");
/** «مقطعًا»، «مقطعين»، «٣ مقاطع»: the parts of a long ayah. */
export const countPieces = (n: number): string => count(n, "مقطعًا", "مقطعين", "مقاطع", "مقطعًا", "مقطع");
export const countPages = (n: number): string => count(n, "صفحة", "صفحتان", "صفحات", "صفحة");
/** What something weighs: «٠٫٦ م.ب»، «٢٣ م.ب». */
export const megabytes = (bytes: number): string => `${arDigits(bytes < 9_500_000 ? String(Math.max(0.1, Math.round(bytes / 100_000) / 10)).replace(".", "٫") : Math.round(bytes / 1_000_000))} م.ب`;
/** After «من»: «من تلاوتين»، «من ٣ تلاوات». */
export const countTakes = (n: number): string => count(n, "تلاوة", "تلاوتين", "تلاوات", "تلاوة");
/** «بطاقة حديث»، «بطاقتا حديث»، «٣ بطاقات حديث»: the hadith cards that are due. */
export const countCards = (n: number): string => count(n, "بطاقة حديث", "بطاقتا حديث", "بطاقات حديث", "بطاقة حديث");
export const countDays = (n: number): string => count(n, "يوم", "يومان", "أيام", "يومًا", "يوم");
export const countMonths = (n: number): string => count(n, "شهرًا", "شهرين", "أشهر", "شهرًا");
export const countJuz = (n: number): string => count(n, "جزء", "جزءان", "أجزاء", "جزءًا", "جزء");
export const countAyahs = (n: number, two = "آيتان"): string => count(n, "آية واحدة", two, "آيات", "آية");
const NIGHTS = ["الأولى", "الثانية", "الثالثة", "الرابعة", "الخامسة", "السادسة", "السابعة", "الثامنة", "التاسعة", "العاشرة"];
/** «الليلة الثانية عشرة»، «الليلة الخامسة والعشرون». */
export function nightName(n: number): string {
  const unit = n % 10 === 1 && n > 10 ? "الحادية" : NIGHTS[(n % 10) - 1];
  const name = n <= 10 ? NIGHTS[n - 1] : n < 20 ? `${unit} عشرة` : n === 20 ? "العشرون" : n < 30 ? `${unit} والعشرون` : "الثلاثون";
  return `الليلة ${name}`;
}
export const countNights = (n: number): string => count(n, "ليلة", "ليلتان", "ليالٍ", "ليلة");
/** So much of the mushaf at once, as one says it of a night: «نصف جزء», «٥ صفحات». */
export function inOne(pages: number): string {
  const quarters = Math.round(pages / 5.03);
  const near = Math.abs(pages - quarters * 5.03) < 0.75;
  if (near && quarters === 2) return "نصف جزء";
  if (near && quarters === 4) return "جزء";
  return pages < 0.75 ? "أقل من صفحة" : countPages(Math.round(pages));
}
/** «٥ آيات جديدة». */
export const newAyahs = (n: number): string => (n === 1 ? "آية جديدة" : n === 2 ? "آيتان جديدتان" : `${countAyahs(n)} جديدة`);
/** «كل يوم»، «كل يومين»، «كل ١٤ يومًا». */
export const everyDays = (n: number): string => `كل ${n === 1 ? "يوم" : n === 2 ? "يومين" : countDays(n)}`;
/** Minutes, as one plans them: never less than one. Two are «دقيقتان», or «دقيقتين» after a word like «نحو». */
export function minutes(seconds: number, two = "دقيقتان"): string {
  const m = Math.max(1, Math.round(seconds / 60));
  return m === 2 ? two : howLong(m * 60_000);
}
/** So many pages of the mushaf as one says it: «٧ أجزاء ونصف»، «١٢ صفحة»، «القرآن كله». */
export function howMuch(pages: number): string {
  if (pages > 603) return "القرآن كله";
  if (pages < 19.5) return pages < 0.75 ? "أقل من صفحة" : countPages(Math.round(pages));
  const juz = Math.round((pages / 20.13) * 2) / 2;
  const whole = Math.floor(juz);
  return `${countJuz(whole)}${juz > whole ? " ونصف" : ""}`;
}
/** «١١ صفحة في اليوم»: a day's share of a cycle. */
export const aDay = (pages: number, days: number): string => `${countPages(Math.max(1, Math.round(pages / days)))} في اليوم`;
/** «مفترق واحد»، «مفترقان»، «٣ مفترقات»؛ and after a verb «مفترقًا واحدًا»، «مفترقين». */
export const countForks = (n: number, after = false): string => count(n, after ? "مفترقًا واحدًا" : "مفترق واحد", after ? "مفترقين" : "مفترقان", "مفترقات", "مفترقًا", "مفترق");
/** «اليوم»، «أمس»، «قبل ٥ أيام». */
export const ago = (days: number): string => (days <= 0 ? "اليوم" : days === 1 ? "أمس" : `قبل ${days === 2 ? "يومين" : countDays(days)}`);
/** «اليوم»، «غدًا»، «بعد ٣ أيام». */
export const inDays = (days: number): string => (days <= 0 ? "اليوم" : days === 1 ? "غدًا" : `بعد ${days === 2 ? "يومين" : countDays(days)}`);
/** How a fork stands: «لم تعبره بعد»، «عبرتَه مرة، ويعود غدًا»، «رسخ». `back`: in how many days it comes back; null: never, for it is settled. */
export function stateOf({ well, back }: { well: number; back: number | null }): string {
  if (back === null) return "رسخ";
  if (well) return back ? `عبرتَه مرة، ويعود ${inDays(back)}` : "عبرتَه مرة، ودوره اليوم";
  return back ? `يعود إليك ${inDays(back)}` : "لم تعبره بعد";
}
/** «ملاحظة»، «ملاحظتان»، «٣ ملاحظات»: the sheikh's. */
export const countNotes = (n: number): string => count(n, "ملاحظة", "ملاحظتان", "ملاحظات", "ملاحظة");
export const countMarks = (n: number): string => count(n, "علامة", "علامتين", "علامات", "علامة");
export const somePlaces = (n: number, two = "موضعان"): string => count(n, "موضع واحد", two, "مواضع", "موضعًا", "موضع");
export const countAside = (n: number): string => count(n, "ملاحظة لا تُحسب", "ملاحظتان لا تُحسبان", "ملاحظات لا تُحسب", "ملاحظة لا تُحسب");
export function countPlaces(n: number): string {
  if (n === 1) return "الموضع وحده";
  if (n === 2) return "الموضعين وحدهما";
  const word = ["الثلاثة", "الأربعة", "الخمسة", "الستة", "السبعة", "الثمانية", "التسعة", "العشرة"][n - 3];
  return `المواضع ${word ?? `الـ${arDigits(n)}`} وحدها`;
}

/** Minutes and seconds as one says them. */
export function howLong(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 60) return s === 1 ? "ثانية" : s === 2 ? "ثانيتين" : s <= 10 ? `${arDigits(s)} ثوانٍ` : `${arDigits(s)} ثانية`;
  const m = Math.round(s / 60);
  return m === 1 ? "دقيقة" : m === 2 ? "دقيقتين" : m <= 10 ? `${arDigits(m)} دقائق` : `${arDigits(m)} دقيقة`;
}

export type Said = {
  /** What was said, in the Quran's own words; or none when it can only be described. */
  said: string | null;
  /** What it is here. */
  here: string;
  /** The sentence that leads to `here`, when `said` is not known. */
  line: string;
  /** Where the words that were said stand, by a word of theirs. */
  from: number | null;
  fromName: string | null;
};

/** What was not as it is here, for the card and the record. */
export function explain(quran: Quran, m: Pick<Mark, "words" | "reason" | "sound" | "heard" | "there" | "like">): Said {
  const { q } = quran;
  const words = m.words.length > 4 ? m.words.slice(0, 3) : m.words;
  const here = inWords(quran, words) + (m.words.length > 4 ? " …" : "");
  const from = m.there ?? null;
  const fromName = from === null ? null : placeName(q, from);
  if (m.reason === 0) return { said: null, here, line: "", from, fromName };
  if (m.reason === SELF) return { said: null, here, line: "علّمتَها أنت، لم تكن كما قلتها: ", from, fromName };
  if (m.reason === SHEIKH || m.reason === SHEIKH_TAJWEED) return { said: null, here, line: m.reason === SHEIKH ? "صحّحها لك شيخك: " : "في تجويدها ملاحظة: ", from, fromName };
  if (m.reason === SKIPPED) return { said: null, here, line: `فاتتك ${countWords(m.words.length)}: `, from, fromName };
  const other = m.there ?? m.like;
  if (other !== undefined) return { said: written(quran, other), here, line: "", from, fromName };
  // Several words were not as they are here: then it was no matter of one letter.
  if (m.words.length > 1) return { said: null, here, line: "سمعتُ كلمات أخرى مكان ", from, fromName };
  if (m.reason === ANOTHER) return { said: null, here, line: "سمعتُ كلمة أخرى مكان ", from, fromName };
  const heard = soundName(m.heard);
  const asked = soundName(m.sound);
  const line = `${heard && asked ? `سمعتُ ${heard} مكان ${asked}` : m.reason === VOWEL_CHANGED ? "سمعتُ حركة أخرى" : "سمعتُ حرفًا آخر"} في `;
  return { said: null, here, line, from, fromName };
}

/** What stood in the listener's way. */
export const TROUBLES: Record<Trouble, string> = {
  denied: "لم يُسمح لأثر بالميكروفون. اسمح به من إعدادات الهاتف أو المتصفح، ثم أعد المحاولة.",
  busy: "الميكروفون مشغول بتطبيق آخر. أغلقه ثم أعد المحاولة.",
  call: "انشغل الميكروفون. أنتظرك",
  back: "",
  stopped: "توقف السمع. أعد المحاولة، وما تلوتَه محفوظ.",
};
