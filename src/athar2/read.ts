/** How Athar's results read on the page: a sum's rows, and where a text can be opened. */
import { arabicizeNumber } from "@/lib/formatNumber";
import type { Sent } from "./talks";
import type { Item, Step } from "./types";

/** Where a text can be read whole: in the app, or on its house's own page. */
export function placeOf(item: Item): { app: string } | { web: string; label: string } | null {
  if (item.kind === "verse") return { app: `/quran/read/${item.surah}?a=${item.ayah}` };
  if (item.kind === "hadith") return { app: `/hadith/${item.book}?ref=${encodeURIComponent(item.number)}` };
  if (item.kind === "fatwa") return { web: item.url, label: "الفتوى في موقع دار الإفتاء" };
  if (item.kind === "book") return { web: item.url, label: "الصفحة في المكتبة الشاملة" };
  return null;
}

export type Sum = Extract<Item, { kind: "sum" }>["sum"];
const digits = (v: unknown): string => arabicizeNumber(String(v ?? ""));
const amount = (v: unknown): string => digits(Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 })).replace(/,/g, "٬").replace(/\.(?=[٠-٩])/g, "٫");
type Share = { name: string; heads: number; share: string; each: string; amount?: number; amount_each?: number };

/** The rows of a result: a name, and what stands beside it. */
export function rowsOf(sum: Sum): Array<[string, string]> {
  if (sum.what === "inheritance") {
    const shares = sum.shares as Share[], blocked = (sum.blocked ?? []) as string[];
    return [
      ...shares.map((s): [string, string] => [s.heads > 1 ? `${s.name} (${digits(s.heads)})` : s.name, [digits(s.share), s.amount !== undefined ? amount(s.amount) : "", s.heads > 1 ? `لكل واحد ${s.amount_each !== undefined ? amount(s.amount_each) : digits(s.each)}` : ""].filter(Boolean).join(" · ")]),
      ...(blocked.length ? [["لا يرث هنا", blocked.join("، ")] as [string, string]] : []), ...(sum.note ? [["تنبيه", digits(sum.note)] as [string, string]] : []),
    ];
  }
  if (sum.what === "zakat") {
    const due = sum.due ?? sum.due_grams_of_the_same_gold ?? sum.due_grams, unit = sum.kind === "money" ? "" : sum.kind === "crops" ? " كيلو" : " جرام";
    return [
      [sum.kind === "money" ? "المال" : sum.kind === "crops" ? "المحصول" : "الوزن", `${amount(sum.counted ?? sum.grams ?? sum.amount)}${unit}`],
      ["المقدار", `${digits(sum.rate_percent).replace(".", "٫")}٪`],
      sum.reaches_nisab === false ? ["الزكاة", "لا زكاة فيه، لأنه دون النصاب"] : due !== undefined ? ["الزكاة", `${amount(due)}${unit}`] : ["الزكاة إن بلغ النصاب", amount(sum.due_if_it_reaches)],
      ["النصاب", typeof sum.nisab === "number" ? `${sum.price_note ? "نحو " : ""}${amount(sum.nisab)}، وهو ${digits(sum.nisab_rule)}` : digits(sum.nisab)],
      ...(sum.condition ? [["الشرط", String(sum.condition)] as [string, string]] : []), ...(sum.price_note ? [["السعر", digits(sum.price_note)] as [string, string]] : []),
    ];
  }
  if (sum.what === "date") return [...(sum.today ? [["اليوم", String(sum.today)] as [string, string]] : []), ...(sum.of ? [[String(sum.of), String(sum.date)] as [string, string]] : []), ["بالتاريخ الهجري", String(sum.hijri)], ...(sum.days_left !== undefined ? [["بقي", `${digits(sum.days_left)} يومًا`] as [string, string]] : []), ...(sum.note ? [["تنبيه", String(sum.note)] as [string, string]] : [])];
  if (sum.what === "share") return [["المقدار", `${amount(sum.amount)} على ${digits(sum.days)} يومًا`], ["القسمة", String(sum.in_words).replace(/^[^:]*:\s*/, "")]];
  return [[digits(sum.expression).replace(/\*/g, " × ").replace(/\//g, " ÷ "), amount(sum.result)]];
}

/** What a look was, in the person's words. */
export function stepName(step: Step): string {
  const names: Record<string, string> = { search_quran: "بحث في القرآن", search_hadith: "بحث في كتب الحديث", search_fatwas: "بحث في فتاوى دار الإفتاء", search_books: "بحث في كتب العلماء", check_text: "قارن النص بالكتب", open: "فتح النصوص", calculate: "حسب بالكود", my_day: "نظر في يومك", do: "نفّذ طلبك", four_schools: "بحث في كتب المذاهب الأربعة", muftis: "بحث في فتاوى ابن باز وابن عثيمين" };
  return names[step.tool] ?? "بحث";
}

const count = (n: number) => (n === 1 ? "شيء مما يعرفه أثر عنك" : n === 2 ? "شيئان مما يعرفه أثر عنك" : `${arabicizeNumber(String(n))} ${n <= 10 ? "أشياء" : "شيئًا"} مما يعرفه أثر عنك`);
/** «أُرسل مع سؤالك: ختمتك، وشيئان مما يعرفه أثر عنك» */
export const sentLine = (sent: Sent | undefined): string | null => { const parts = [...(sent?.day.map((d) => d.title) ?? []), ...(sent?.notes.length ? [count(sent.notes.length)] : [])]; return parts.length ? `أُرسل مع سؤالك: ${parts.join("، و")}` : null; };
