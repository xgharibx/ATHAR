/**
 * The names and numbers people say aloud: surahs, prayers, days, amounts and
 * the hours of a clock, in Arabic, in everyday Egyptian and in English. All
 * of it is compared folded (words.ts): by its letters, whatever its marks.
 */
import { SURAHS } from "../../supabase/functions/athar2/texts";
import { fold } from "../../supabase/functions/athar2/words";

export type Prayer = "fajr" | "dhuhr" | "asr" | "maghrib" | "isha";
export type Weekday = "sunday" | "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday";
export const PRAYER_NAMES: Record<Prayer, string> = { fajr: "الفجر", dhuhr: "الظهر", asr: "العصر", maghrib: "المغرب", isha: "العشاء" };
export const DAY_NAMES: Record<Weekday, string> = { sunday: "الأحد", monday: "الاثنين", tuesday: "الثلاثاء", wednesday: "الأربعاء", thursday: "الخميس", friday: "الجمعة", saturday: "السبت" };
export const surahName = (n: number): string => SURAHS[n - 1] ?? "";

const table = <T>(rows: Array<[T, string]>): Map<string, T> => new Map(rows.flatMap(([v, names]) => names.split("|").map((n) => [fold(n), v] as [string, T])));

// ---- surahs
const ALSO: Array<[number, string]> = [
  [1, "الحمد|أم الكتاب|فاتحة الكتاب|فاتحة"], [2, "بقرة"], [9, "براءة"], [17, "بني إسرائيل|الإسراء والمعراج"], [32, "الم السجدة"], [36, "ياسين|يا سين"], [38, "صاد"], [40, "المؤمن"], [41, "حم السجدة"], [47, "القتال|سيدنا محمد"], [50, "قاف"], [55, "الرحمان"], [58, "قد سمع"],
  [67, "تبارك|تبارك الملك|تبارك الذي بيده الملك"], [68, "نون|ن|ن والقلم"], [76, "الدهر|هل أتى"], [78, "عم|عم يتساءلون"], [94, "الانشراح|ألم نشرح"], [96, "اقرأ باسم ربك"], [98, "لم يكن"], [99, "الزلزال|إذا زلزلت"], [105, "ألم تر"], [106, "لإيلاف قريش"], [110, "إذا جاء نصر الله"],
  [111, "اللهب|تبت|تبت يدا|أبي لهب"], [112, "الصمد|قل هو الله أحد|الاخلاص"], [113, "قل أعوذ برب الفلق"], [114, "قل أعوذ برب الناس"],
];
const ENGLISH = "faatiha|baqara|aal i imraan|nisaa|maaida|anaam|aaraaf|anfaal|tawba|yunus|hud|yusuf|raad|ibrahim|hijr|nahl|israa|kahf|maryam|taa haa|anbiyaa|hajj|muminoon|noor|furqaan|shuaraa|naml|qasas|ankaboot|room|luqman|sajda|ahzaab|saba|faatir|yaseen|saaffaat|saad|zumar|ghaafir|fussilat|shura|zukhruf|dukhaan|jaathiya|ahqaf|muhammad|fath|hujuraat|qaaf|dhaariyat|tur|najm|qamar|rahmaan|waaqia|hadid|mujaadila|hashr|mumtahana|saff|jumua|munaafiqoon|taghaabun|talaaq|tahrim|mulk|qalam|haaqqa|maaarij|nooh|jinn|muzzammil|muddaththir|qiyaama|insaan|mursalaat|naba|naaziaat|abasa|takwir|infitaar|mutaffifin|inshiqaaq|burooj|taariq|alaa|ghaashiya|fajr|balad|shams|lail|dhuhaa|sharh|tin|alaq|qadr|bayyina|zalzala|aadiyaat|qaaria|takaathur|asr|humaza|fil|quraish|maaun|kawthar|kaafiroon|nasr|masad|ikhlaas|falaq|naas".split("|");
/** «Ya-Seen», «Yaseen» and «Yasin» are one name. */
const latin = (s: string): string => s.toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim().replace(/^(?:al|an|ar|as|ash|at|az|ad|adh|el) /, "").replace(/ /g, "").replace(/aa+/g, "a").replace(/ee|ii/g, "i").replace(/oo|ou/g, "u").replace(/(.)\1/g, "$1").replace(/(?<=..)h$/, "");
const SURAH_BY_NAME = new Map<string, number>([...SURAHS.map((n, i): [string, number] => [fold(n), i + 1]), ...ALSO.flatMap(([n, names]) => names.split("|").map((x): [string, number] => [fold(x), n]))]);
const SURAH_BY_LATIN = new Map<string, number>([...ENGLISH.map((n, i): [string, number] => [latin(n), i + 1]), ["fatiha", 1], ["imran", 3], ["aliimran", 3], ["yasin", 36], ["taha", 20], ["duha", 93], ["layl", 92], ["mumin", 40], ["wakia", 56]]);
/** Names that are prayers, days or people too: they are surahs only after the word «سورة». */
const NEEDS_SURAH = new Set([89, 103, 62, 47, 93, 91, 92, 54]);

export type Found<T> = { value: T; to: number };
/** The surah named at this place among the words, the longest name first. */
export function surahAt(words: string[], i: number): Found<number> | null {
  const said = words[i] === "سوره" || words[i] === "surah" || words[i] === "surat" || words[i] === "sura", at = said ? i + 1 : i;
  for (let n = Math.min(5, words.length - at); n > 0; n--) {
    const name = words.slice(at, at + n).join(" ");
    const value = SURAH_BY_NAME.get(name) ?? (/^[a-z ]+$/.test(name) && (said || n > 1 || name.length > 3) ? SURAH_BY_LATIN.get(latin(name)) : undefined);
    if (value && (said || !NEEDS_SURAH.has(value)) && (said || name.length > 1)) return { value, to: at + n };
  }
  return null;
}

// ---- prayers and days
const PRAYERS = table<Prayer>([["fajr", "الفجر|فجر|الصبح|fajr"], ["dhuhr", "الظهر|ظهر|الضهر|ضهر|dhuhr|zuhr|duhr"], ["asr", "العصر|عصر|asr"], ["maghrib", "المغرب|مغرب|maghrib"], ["isha", "العشاء|عشاء|العشا|isha"]]);
export function prayerAt(words: string[], i: number): Found<Prayer> | null {
  const at = words[i] === "صلاه" || words[i] === "اذان" ? i + 1 : i, value = PRAYERS.get(words[at] ?? "");
  return value ? { value, to: at + 1 } : null;
}
const DAYS = table<Weekday>([
  ["sunday", "الأحد|أحد|الحد|sunday|sundays"], ["monday", "الاثنين|اثنين|الإثنين|الاتنين|اتنين|monday|mondays"], ["tuesday", "الثلاثاء|ثلاثاء|التلات|tuesday|tuesdays"], ["wednesday", "الأربعاء|أربعاء|الاربع|wednesday|wednesdays"],
  ["thursday", "الخميس|خميس|thursday|thursdays"], ["friday", "الجمعة|جمعة|friday|fridays"], ["saturday", "السبت|سبت|saturday|saturdays"],
]);
const dayOf = (w: string | undefined): Weekday | undefined => (w ? DAYS.get(w) ?? (/^و/.test(w) ? DAYS.get(w.slice(1)) : undefined) : undefined);
const WEEK: Weekday[] = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = table<number>([
  [1, "يناير|كانون الثاني|january|jan"], [2, "فبراير|شباط|february|feb"], [3, "مارس|آذار|march"], [4, "أبريل|إبريل|نيسان|april"], [5, "مايو|أيار|may"], [6, "يونيو|يونيه|حزيران|june"],
  [7, "يوليو|يوليه|تموز|july"], [8, "أغسطس|آب|august"], [9, "سبتمبر|أيلول|september"], [10, "أكتوبر|تشرين الأول|october"], [11, "نوفمبر|تشرين الثاني|november"], [12, "ديسمبر|كانون الأول|december"],
]);
/** The months of the hijri year are not counted here: Athar reads those dates. */
const HIJRI = new Set(["محرم", "المحرم", "صفر", "ربيع", "جمادى", "رجب", "شعبان", "رمضان", "شوال", "القعدة", "الحجة", "ذو", "ذي"].map(fold));
const COMING = new Set(["الجاي", "الجاية", "القادم", "القادمة", "المقبل", "المقبلة", "next"].map(fold));
const monthAt = (words: string[], i: number): Found<number> | null => { const two = MONTHS.get(`${words[i]} ${words[i + 1]}`), one = MONTHS.get(words[i] ?? ""); return two ? { value: two, to: i + 2 } : one ? { value: one, to: i + 1 } : null; };
const from = (now: Date, days: number): Date => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
const iso = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** A day as the app writes it: today, or some days from it. */
export const dayAway = (now: Date, days = 0): string => iso(from(now, days));
/** The last such day, today included: «الجمعة», said on a Sunday, is the Friday that was. */
export const lastDay = (day: Weekday, now: Date): string => dayAway(now, -((now.getDay() - WEEK.indexOf(day) + 7) % 7));

export type Part = "morning" | "evening";
/** Days that repeat, or one day (a date is written YYYY-MM-DD), and the part of the day when it was said with it. */
export type When = { days?: Array<Weekday | "daily">; day?: string; part?: Part };
const MORNING = new Set(["الصبح", "صباحا", "الصباح", "صباح", "morning"].map(fold)), EVENING = new Set(["بالليل", "الليل", "ليلا", "المساء", "مساء", "evening", "night"].map(fold));
/** «بكرة الصبح», «النهارده بالليل»: a part of the day, with no hour. */
export function partAt(words: string[], i: number): Found<Part> | null {
  const at = words[i] === "في" || words[i] === "at" ? i + 1 : words[i] === "in" && words[i + 1] === "the" ? i + 2 : i, w = words[at] ?? "";
  return MORNING.has(w) ? { value: "morning", to: at + 1 } : EVENING.has(w) ? { value: "evening", to: at + 1 } : null;
}
/** «كل يوم», «كل صباح», «كل اثنين وخميس», «بكرة». */
export function whenAt(words: string[], i: number): Found<When> | null {
  const w = words[i];
  if (w === "يوميا" || w === "daily") return { value: { days: ["daily"] }, to: i + 1 };
  if (w === "بكره" || w === "بكرا" || w === "غدا" || w === "tomorrow") return { value: { day: "tomorrow" }, to: i + 1 };
  if (w === "الليله" || w === "tonight") return { value: { day: "today", part: "evening" }, to: i + 1 };
  if (w === "النهارده" || w === "اليوم" || w === "today") return { value: { day: "today" }, to: i + 1 };
  const every = w === "كل" || w === "every" || w === "each" || w === "ايام" || w === "on";
  let at = every ? i + 1 : i;
  const next = words[at] ?? "";
  if (every && w !== "on" && ["ليله", "صباح", "مسا", "day", "night", "morning", "evening"].includes(next)) {
    // «كل ليلة جمعة» is the eve of the Friday: that is not «every night».
    if (dayOf(words[at + 1])) return null;
    return { value: { days: ["daily"], ...(next === "day" ? {} : { part: next === "صباح" || next === "morning" ? "morning" : "evening" }) }, to: at + 1 };
  }
  const named = next === "يوم";
  if (every && named && !dayOf(words[at + 1])) return { value: { days: ["daily"] }, to: at + 1 };
  if (named) at++;
  if (!every && !named) return null;
  const list: Weekday[] = [];
  for (;;) {
    const j = words[at] === "و" || words[at] === "and" ? at + 1 : at, k = /^و?يوم$/.test(words[j] ?? "") ? j + 1 : j, d = dayOf(words[k]);
    if (!d) break;
    if (!list.includes(d)) list.push(d);
    at = k + 1;
  }
  // One day by its name, not said to repeat, is a date: dateAt reads it.
  return list.length && (every || list.length > 1) ? { value: { days: list }, to: at } : null;
}
/**
 * One day that is not today or tomorrow: «بعد بكرة», «بعد أسبوع», «يوم ١٥ يناير»,
 * «يوم ١٥», «يوم الجمعة», «الخميس القادم». The next one to come, when no year is
 * said. «week» tells that it was a day of the week. A day of the week by itself
 * is a date only as the first thing said: elsewhere it may belong to the words
 * around it («صلاة الجمعة»).
 */
export function dateAt(words: string[], i: number, now: Date, first = false): Found<{ day: string; week?: true }> | null {
  const w = words[i] ?? "", today = from(now, 0);
  if (w === "بعد" && /^(?:بكره|بكرا|غد|الغد)$/.test(words[i + 1] ?? "")) return { value: { day: dayAway(now, 2) }, to: i + 2 };
  if (/^(?:بعد|كمان|in|after)$/.test(w)) {
    const s = spanAt(words, i + 1, ["days", "weeks", "months"]);
    if (!s || s.value.n > 730) return null;
    const { n, unit } = s.value, last = new Date(now.getFullYear(), now.getMonth() + n + 1, 0);
    return { value: { day: unit === "months" ? iso(new Date(last.getFullYear(), last.getMonth(), Math.min(now.getDate(), last.getDate()))) : dayAway(now, unit === "weeks" ? n * 7 : n) }, to: s.to };
  }
  const at = w === "يوم" || w === "on" || w === "the" ? i + 1 : i, english = monthAt(words, at), n = numberAt(words, english ? english.to : at);
  if (n && n.value >= 1 && n.value <= 31) {
    const of = words[n.to] === "من" || words[n.to] === "of" ? n.to + 1 : n.to, named = english ?? monthAt(words, words[of] === "شهر" ? of + 1 : of);
    // «يوم ١٥/١»
    const digits = !named && w === "يوم" && /^(?:0?[1-9]|1[0-2])$/.test(words[n.to] ?? "") && !clockAt(words, n.to) ? { value: Number(words[n.to]), to: n.to + 1 } : null, month = named ?? digits;
    if (month) {
      let to = Math.max(n.to, month.to);
      const year = /^20\d\d$/.test(words[to] ?? "") ? Number(words[to++]) : null, on = (y: number) => new Date(y, month.value - 1, n.value), day = on(year ?? (on(now.getFullYear()) < today ? now.getFullYear() + 1 : now.getFullYear()));
      return day.getDate() === n.value ? { value: { day: iso(day) }, to } : null;
    }
    if (w !== "يوم" || HIJRI.has(words[of] ?? "")) return null;
    // «يوم ١٥», «يوم ١٥ في الشهر», «يوم ١٥ من الشهر القادم»
    const tail = /^(?:في|من)$/.test(words[n.to] ?? "") && words[n.to + 1] === "الشهر" ? n.to + 2 : words[n.to] === "الشهر" ? n.to + 1 : n.to, later = tail > n.to && COMING.has(words[tail] ?? "");
    for (let m = later ? 1 : 0; m < 14; m++) { const day = new Date(now.getFullYear(), now.getMonth() + m, n.value); if (day.getDate() === n.value && day >= today) return { value: { day: iso(day) }, to: later ? tail + 1 : tail }; }
    return null;
  }
  const next = words[at] === "next" || words[at] === "this" ? words[at] : null, spot = next ? at + 1 : at, said = words[spot] ?? "", d = /days$/.test(said) ? undefined : DAYS.get(said), end = spot + 1;
  if (!d) return null;
  // Two days together repeat, and whenAt reads them.
  const more = words[end] === "و" || words[end] === "and" ? end + 1 : end;
  if (dayOf(words[/^و?يوم$/.test(words[more] ?? "") ? more + 1 : more])) return null;
  const coming = COMING.has(words[end] ?? "");
  if (at === i && !next && !first && (!coming || /(?:صلاه|خطبه|سوره)$/.test(words[i - 1] ?? ""))) return null;
  const ahead = (WEEK.indexOf(d) - now.getDay() + 7) % 7;
  return { value: { day: dayAway(now, ahead || !(coming || next === "next") ? ahead : 7), week: true }, to: coming ? end + 1 : end };
}
/** «بعد المغرب», «قبل العصر بربع ساعة», «ربع ساعة قبل العصر», «عند الفجر»: the prayer, and the minutes from its adhan. */
export function byPrayerAt(words: string[], i: number): Found<{ prayer: Prayer; offset: number }> | null {
  const minutes = (s: Found<{ n: number; unit: string }>): number => (s.value.unit === "hours" ? s.value.n * 60 : s.value.n);
  const lead = spanAt(words, i, ["minutes", "hours"]), at = lead ? lead.to : i, w = words[at] ?? "", before = w === "قبل" || w === "before", after = w === "بعد" || w === "after";
  if (!before && !after && (lead || !/^(?:عند|مع|وقت|at)$/.test(w))) return null;
  const p = prayerAt(words, words[at + 1] === "the" ? at + 2 : at + 1);
  if (!p) return null;
  let to = p.to, far = lead ? minutes(lead) : null;
  if (far === null && (before || after)) {
    // «بربع ساعة», «ب ٢٠ دقيقة»; and after «قبل», «ربع ساعة» by itself.
    const b = words[to] ?? "", span = b === "ب" ? spanAt(words, to + 1, ["minutes", "hours"]) : /^ب./.test(b) ? spanAt([...words.slice(0, to), b.slice(1), ...words.slice(to + 1)], to, ["minutes", "hours"]) : before ? spanAt(words, to, ["minutes", "hours"]) : null;
    if (span) { far = minutes(span); to = span.to; }
  }
  // «بعد المغرب» is after its prayer, not at its adhan; «قبل المغرب», in time to be ready for it.
  return { value: { prayer: p.value, offset: before ? -(far ?? 10) : after ? far ?? 20 : 0 }, to };
}

// ---- amounts
const UNITS = table<number>([
  [1, "واحد|واحدة|one"], [2, "اثنين|اثنان|اثنتين|اتنين|تنتين|two"], [3, "ثلاث|ثلاثة|تلات|تلاتة|three"], [4, "أربع|أربعة|four"], [5, "خمس|خمسة|five"], [6, "ست|ستة|six"], [7, "سبع|سبعة|seven"], [8, "ثمان|ثماني|ثمانية|تمن|تمنية|تمانية|eight"], [9, "تسع|تسعة|nine"], [10, "عشر|عشرة|ten"],
  [11, "حداشر|أحد عشر|إحدى عشرة|eleven"], [12, "اتناشر|اثنا عشر|اثنتا عشرة|اثني عشر|twelve"], [13, "تلتاشر|ثلاثة عشر|ثلاث عشرة"], [14, "أربعتاشر|أربعة عشر|أربع عشرة"], [15, "خمستاشر|خمسة عشر|خمس عشرة|fifteen"], [16, "ستاشر|ستة عشر"], [17, "سبعتاشر|سبعة عشر"], [18, "تمنتاشر|ثمانية عشر"], [19, "تسعتاشر|تسعة عشر"],
  [20, "عشرين|عشرون|twenty"], [30, "ثلاثين|ثلاثون|تلاتين|thirty"], [40, "أربعين|أربعون|forty"], [50, "خمسين|خمسون|fifty"], [60, "ستين|ستون|sixty"], [70, "سبعين|سبعون"], [80, "ثمانين|ثمانون|تمانين"], [90, "تسعين|تسعون"], [100, "مية|مئة|مائة|hundred"], [200, "ميتين|مئتين|مائتين"], [1000, "ألف|thousand"],
]);
export function numberAt(words: string[], i: number): Found<number> | null {
  const w = words[i] ?? "";
  if (/^\d{1,5}$/.test(w)) return { value: Number(w), to: i + 1 };
  const two = UNITS.get(`${w} ${words[i + 1] ?? ""}`);
  if (two) return { value: two, to: i + 2 };
  const n = UNITS.get(w);
  if (!n) return null;
  // «خمسة وعشرين»
  const tens = n < 10 ? UNITS.get((words[i + 1] ?? "").replace(/^و/, "")) : undefined;
  return tens && tens >= 20 && tens < 100 && /^و/.test(words[i + 1]!) ? { value: n + tens, to: i + 2 } : { value: n, to: i + 1 };
}
const ORDER = table<number>([[1, "الأول"], [2, "الثاني|التاني"], [3, "الثالث|التالت"], [4, "الرابع"], [5, "الخامس"], [6, "السادس"], [7, "السابع"], [8, "الثامن|التامن"], [9, "التاسع"], [10, "العاشر"], [20, "العشرين|العشرون"], [30, "الثلاثين|الثلاثون|التلاتين"]]);
/** «الجزء الثلاثين», «الجزء ٣٠». */
export const orderAt = (words: string[], i: number): Found<number> | null => { const n = ORDER.get(words[i] ?? ""); return n ? { value: n, to: i + 1 } : numberAt(words, i); };
const SPANS: Record<string, [one: string, two: string, many: string]> = {
  minutes: ["دقيقه|minute", "دقيقتين", "دقيقه|دقايق|دقيقة|minutes|minute|mins|min"], hours: ["ساعه|hour|an hour", "ساعتين", "ساعات|ساعه|hours"],
  days: ["يوم|day", "يومين", "يوم|يوما|ايام|days"], weeks: ["اسبوع|week", "اسبوعين", "اسابيع|اسبوع|weeks"], months: ["شهر|month", "شهرين", "شهور|اشهر|شهر|months"], pages: ["صفحه|وجه|page", "صفحتين|وجهين", "صفحه|صفحات|وجه|اوجه|pages"], parts: ["جزء|juz", "جزين|جزئين", "جزء|اجزا|juz"],
};
/** «ساعة ونص», «ساعة إلا ربع», «ساعة وعشر دقايق»: the minutes over the hours. */
function overHours(words: string[], i: number): Found<number> | null {
  const pair = MORE.get(`${words[i]} ${words[i + 1]}`), single = MORE.get(words[i] ?? ""), w = words[i] ?? "";
  if (pair === -15 || pair === -20) return { value: pair, to: i + 2 };
  if (single === 30 || single === 15 || single === 20) return { value: single, to: i + 1 };
  const n = /^و./.test(w) ? numberAt([...words.slice(0, i), w.slice(1), ...words.slice(i + 1)], i) : null;
  return n && /^(?:دقيقه|دقايق)$/.test(words[n.to] ?? "") ? { value: n.value, to: n.to + 1 } : null;
}
/** «٢٠ دقيقة», «ساعة», «ساعة ونص», «يومين», «نصف ساعة». */
export function spanAt(words: string[], i: number, kinds: Array<keyof typeof SPANS>): Found<{ n: number; unit: string }> | null {
  const w = words[i] ?? "";
  if (kinds.includes("minutes") && /^(?:نص|نصف|half)$/.test(w) && /^(?:ساعه|hour|an)$/.test(words[i + 1] ?? "")) return { value: { n: 30, unit: "minutes" }, to: i + (words[i + 1] === "an" ? 3 : 2) };
  if (kinds.includes("minutes") && /^(?:ربع|ثلث|تلت)$/.test(w) && words[i + 1] === "ساعه") return { value: { n: w === "ربع" ? 15 : 20, unit: "minutes" }, to: i + 2 };
  const has = (list: string, word: string) => list.split("|").map(fold).includes(word);
  const whole = (n: number, unit: keyof typeof SPANS, to: number): Found<{ n: number; unit: string }> => { const over = unit === "hours" && kinds.includes("minutes") ? overHours(words, to) : null; return over ? { value: { n: n * 60 + over.value, unit: "minutes" }, to: over.to } : { value: { n, unit }, to }; };
  for (const unit of kinds) { const [one, two] = SPANS[unit]!; if (has(two, w)) return whole(2, unit, i + 1); if (has(one, w)) return whole(1, unit, i + 1); }
  const n = numberAt(words, i);
  if (!n) return null;
  for (const unit of kinds) if (has(SPANS[unit]![2], words[n.to] ?? "")) return whole(n.value, unit, n.to + 1);
  return null;
}

// ---- the clock
const HOURS = table<number>([[1, "الواحدة|الأولى"], [2, "الثانية"], [3, "الثالثة"], [4, "الرابعة"], [5, "الخامسة"], [6, "السادسة"], [7, "السابعة"], [8, "الثامنة"], [9, "التاسعة"], [10, "العاشرة"], [11, "الحادية عشرة|الحادية عشر"], [12, "الثانية عشرة|الثانية عشر"]]);
const MORE = table<number>([[30, "ونص|ونصف|والنصف"], [15, "وربع|والربع"], [20, "وثلث|وتلت|والثلث"], [5, "وخمسة|وخمس"], [10, "وعشرة|وعشر"], [-15, "إلا ربع|إلا الربع"], [-20, "إلا ثلث|إلا تلت|إلا الثلث"], [-5, "إلا خمسة"], [-10, "إلا عشرة"]]);
const PARTS = table<"morning" | "noon" | "evening" | "night">([["morning", "صباحا|الصبح|صباح|الصباح|فجرا|الفجر|ضحى|الضحى|am|a m|in the morning"], ["noon", "ظهرا|الظهر|الضهر"], ["evening", "عصرا|العصر|المغرب|مغربا|مساء|المساء|بعد الظهر|بعد الضهر|pm|p m|in the evening|in the afternoon"], ["night", "ليلا|بالليل|الليل|العشاء|العشا|at night"]]);
export type Clock = { hour: number; minute: number; /** «الخامسة»: of the morning, or of the evening? */ vague: boolean };
/** An hour of the day. It is only believed after «الساعة», or when the part of the day is said. */
export function clockAt(words: string[], i: number): Found<Clock> | null {
  const said = words[i] === "الساعه" || words[i] === "ساعه" || words[i] === "at" || words[i] === "علي" || words[i] === "عالساعه";
  let at = said ? i + 1 : i;
  if (said && words[at] === "الساعه") at++;
  const two = HOURS.get(`${words[at]} ${words[at + 1]}`), one = HOURS.get(words[at] ?? "");
  let hour: number, plain = false;
  if (two) { hour = two; at += 2; } else if (one) { hour = one; at++; } else { const n = numberAt(words, at); if (!n || n.value > 23 || (n.value === 0 && !/^\d/.test(words[at]!))) return null; hour = n.value; plain = /^0\d$/.test(words[at]!); at = n.to; }
  let minute = 0, spoken = false;
  if (/^[0-5]\d$/.test(words[at] ?? "")) minute = Number(words[at++]);
  else { const pair = MORE.get(`${words[at]} ${words[at + 1]}`), single = MORE.get(words[at] ?? ""); if (pair !== undefined) { minute = pair; at += 2; } else if (single !== undefined) { minute = single; at++; } spoken = [30, 15, 20, -15, -20].includes(minute); }
  let part: "morning" | "noon" | "evening" | "night" | undefined;
  for (let n = 3; n > 0 && !part; n--) { const p = PARTS.get(words.slice(at, at + n).join(" ")); if (p) { part = p; at += n; } }
  // «خمسة ونص» is an hour by itself, unless it measures something: «٥ ونص كيلو».
  if (!said && !part && !(spoken && hour >= 1 && hour <= 12 && !/^(?:كيلو|متر|جنيه|ريال|دينار|درهم|الف|مليون|لتر|ساعه|ساعات|دقيقه|دقايق|سنه|سنين|شهر|شهور|يوم|ايام|صفحه|جزء)/.test(words[at] ?? ""))) return null;
  let vague = false;
  if (hour > 12 || plain) { if (part && part !== "morning" && hour < 12) hour += 12; }
  else if (part === "morning") hour %= 12;
  else if (part === "noon") hour = hour <= 4 ? hour + 12 : hour;
  else if (part === "evening") hour = hour === 12 ? 12 : hour + 12;
  else if (part === "night") hour = hour === 12 ? 0 : hour <= 4 ? hour : hour + 12;
  else vague = true;
  const total = (hour * 60 + minute + 1440) % 1440;
  return { value: { hour: Math.floor(total / 60), minute: total % 60, vague }, to: at };
}
const UNIT = "(?:دقيقه|دقايق|دقيقتين|ساعه|ساعات|ساعتين|يوم|يومين|ايام|اسبوع|اسبوعين|اسابيع|شهر|شهرين|شهور|اشهر|سنه|سنتين|سنين|سنوات|عام|minutes?|hours?|days?|weeks?|months?|years?)", any = (list: Iterable<string>): string => `(?:${[...list].join("|")})`, NAMED = [...DAYS.keys()].filter((d) => /^(?:ال|[a-z])/.test(d));
const LOOSE = new RegExp(`(?:^| )(?:${[
  `(?:كل|بعد|قبل|كمان|خلال|لمده|لحد|لغايه|حتي|اول|اخر|نهايه|بدايه|منتصف|every|each|after|before|in|within|for|until|till|next|last) (?:ال)?(?:\\S+ )?(?:ال)?${UNIT}`,
  `${any(["الاسبوع", "الشهر", "السنه", "العام", "المره", "اليوم", "week", "month", ...DAYS.keys()])} ${any([...COMING, "اللي", "التالي"])}`,
  `الساعه (?:\\d+|${[...HOURS.keys()].join("|")})`, `و?يوم \\d+`, `(?:من|ابتدا من|from|starting) (?:ال)?(?:بكره|بكرا|غد|غدا|يوم|نهارده|${UNIT}|tomorrow|today)`, `(?:الي|لحد|لغايه|حتي|until|till|to) ${any(NAMED)}`,
  `و ?\\d{1,2}(?: ${any(PARTS.keys())}|$)`, "(?:من|بين|from|between) \\d+", "(?:صباحا|مسا|فجرا|ليلا|عصرا|am|pm)", "ليوم", "مرتين", "مرات", "twice", "times", "كل (?:صلاه|اذان|ليله|صباح|مسا|prayer)", "(?:قبل|بعد|عند|مع|وقت|before|after) (?:ال)?(?:شروق|sunrise)", `(?:ما عدا|عدا|الا|except) (?:يوم )?${any(DAYS.keys())}`,
].join("|")})(?: |$)|^و ?(?:نص|نصف|ربع|ثلث|تلت|\\d|يوم |بعد |قبل |كل )`);
const DATED = new RegExp(`(?:^| )${any([...MONTHS.keys(), ...HIJRI, ...NAMED, ...["عرفة", "عاشوراء", "العيد", "عيد", "بكرة", "بكرا", "غدا", "أمس", "امبارح"].map(fold), "tomorrow", "tonight", "today", "yesterday"])}(?: |$)`);
/**
 * Whether words that were left over still speak of a time. A date that was not
 * understood must never become the name of a reminder that comes on another day.
 */
export const speaksOfTime = (words: string[], dayKnown: boolean): boolean => { const said = words.join(" "); return LOOSE.test(said) || (!dayKnown && DATED.test(said)); };
export const clock = (c: { hour: number; minute: number }): string => `${String(c.hour).padStart(2, "0")}:${String(c.minute).padStart(2, "0")}`;

/** The pages of the app that can be opened by name. */
export const PLACES: Array<{ section: string; to: string; title: string; names: string }> = [
  { section: "quran", to: "/quran", title: "القرآن الكريم", names: "المصحف|القرآن|القرآن الكريم|the quran|quran|mushaf" },
  { section: "khatma", to: "/quran/khatma", title: "الختمة", names: "الختمة|ختمتي|خطة الختمة|my khatma" },
  { section: "hifz", to: "/quran/hifz", title: "الحفظ والتسميع", names: "الحفظ|حفظي|خطة الحفظ|المراجعة|الحفظ والتسميع" },
  { section: "tasmee", to: "/quran/hifz", title: "الحفظ والتسميع", names: "التسميع" },
  { section: "tafsir", to: "/quran/tafsir", title: "التفسير", names: "التفسير|التفاسير" },
  { section: "listen", to: "/listen", title: "السماع", names: "السماع|القراء|التلاوات" },
  { section: "hadith", to: "/hadith", title: "الأحاديث", names: "الأحاديث|كتب الحديث|الحديث|hadith" },
  { section: "duas", to: "/duas", title: "الأدعية", names: "الأدعية|الدعاء|duas" },
  { section: "asma", to: "/asma", title: "أسماء الله الحسنى", names: "أسماء الله الحسنى|أسماء الله" },
  { section: "adhkar", to: "/", title: "الأذكار", names: "الأذكار" },
  { section: "sebha", to: "/sebha", title: "السبحة", names: "السبحة|المسبحة|tasbeeh" },
  { section: "prayer_times", to: "/prayer-times", title: "مواقيت الصلاة", names: "مواقيت الصلاة|المواقيت|الصلاة|أوقات الصلاة|prayer times" },
  { section: "qibla", to: "/qibla", title: "القبلة", names: "القبلة|اتجاه القبلة|البوصلة|qibla|the qibla" },
  { section: "mosques", to: "/mosques", title: "المساجد القريبة", names: "المساجد|المساجد القريبة|أقرب مسجد|nearby mosques" },
  { section: "qadaa", to: "/qadaa", title: "قضاء الفوائت", names: "القضاء|قضاء الفوائت|قضاء الصلوات" },
  { section: "wird", to: "/wird", title: "وِردي", names: "وردي|الورد|جدول الورد" },
  { section: "muhasaba", to: "/muhasaba", title: "المحاسبة", names: "المحاسبة|محاسبة النفس" },
  { section: "reminders", to: "/reminders", title: "التذكيرات", names: "التذكيرات|تذكيراتي|my reminders|reminders" },
  { section: "insights", to: "/insights", title: "الإحصاءات", names: "الإحصاءات|إحصائياتي|رؤيتي|الإحصائيات" },
  { section: "seerah", to: "/seerah", title: "السيرة النبوية", names: "السيرة|السيرة النبوية" },
  { section: "stories", to: "/stories", title: "قصص الأنبياء", names: "قصص الأنبياء" },
  { section: "library", to: "/library", title: "المكتبة الإسلامية", names: "المكتبة|المكتبة الإسلامية" },
  { section: "favorites", to: "/favorites", title: "المفضلة", names: "المفضلة" },
  { section: "leaderboard", to: "/leaderboard", title: "المتصدرون", names: "المتصدرون|الترتيب" },
  { section: "settings", to: "/settings", title: "الإعدادات", names: "الإعدادات|settings" },
  { section: "data", to: "/settings/data", title: "بياناتك في الإعدادات", names: "" },
];
export const PLACE_BY_NAME = new Map(PLACES.flatMap((p) => p.names.split("|").filter(Boolean).map((n) => [fold(n), p.section] as const)));
export const ADHKAR_NAMES: Record<string, { to: string; title: string; names: string }> = {
  morning: { to: "/c/morning", title: "أذكار الصباح", names: "أذكار الصباح|أذكار الصبح|morning adhkar" }, evening: { to: "/c/evening", title: "أذكار المساء", names: "أذكار المساء|أذكار المسا|evening adhkar" },
  sleep: { to: "/c/sleep", title: "أذكار النوم", names: "أذكار النوم|أذكار قبل النوم" }, waking: { to: "/c/waking", title: "أذكار الاستيقاظ", names: "أذكار الاستيقاظ|أذكار الصحيان" }, post_prayer: { to: "/c/post_prayer", title: "أذكار بعد الصلاة", names: "أذكار بعد الصلاة|أذكار ما بعد الصلاة|ختام الصلاة" },
  home: { to: "/c/home", title: "أذكار المنزل", names: "أذكار المنزل|أذكار البيت" }, mosque: { to: "/c/mosque", title: "أذكار المسجد", names: "أذكار المسجد" }, wudu: { to: "/c/wudu", title: "أذكار الوضوء", names: "أذكار الوضوء" }, food: { to: "/c/food", title: "أذكار الطعام", names: "أذكار الطعام|أذكار الأكل" },
  istikhara: { to: "/c/istikhara", title: "دعاء الاستخارة", names: "دعاء الاستخارة" }, ruqyah: { to: "/ruqyah", title: "الرقية الشرعية", names: "الرقية|الرقية الشرعية" }, friday: { to: "/c/friday", title: "أذكار الجمعة", names: "أذكار الجمعة" }, ramadan: { to: "/c/ramadan", title: "أذكار رمضان", names: "أذكار رمضان" },
  istighfar: { to: "/c/istighfar_100", title: "الاستغفار", names: "الاستغفار|أذكار الاستغفار" }, salawat: { to: "/c/salawat", title: "الصلاة على النبي ﷺ", names: "الصلاة على النبي" },
};
export const ADHKAR_BY_NAME = new Map(Object.entries(ADHKAR_NAMES).flatMap(([k, a]) => a.names.split("|").map((n) => [fold(n), k] as const)));
