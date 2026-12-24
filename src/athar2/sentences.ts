/**
 * «اختبار السمع»: how well this phone hears one real voice. The person reads
 * thirty sentences, and their own phone counts the words it got wrong. No
 * sound and no words are kept or sent: only the numbers, if they copy them.
 * It is in the test app alone.
 */
import { fold } from "../../supabase/functions/athar2/words";
import { type Heard, whatWasMeant } from "./mishear";
import { understand, type World } from "./understand";

export type Asked = { say: string; kind: "command" | "question" };
const all = (kind: Asked["kind"], list: string): Asked[] => list.trim().split("\n").map((say) => ({ say: say.trim(), kind }));
/** Half of them are asked of the app, half are asked about religion; most are in the Egyptian of every day. */
export const SENTENCES: Asked[] = [
  ...all("command", `
شغّل سورة الكهف بصوت المنشاوي
سمّعني سورة الملك
وقّف التلاوة بعد نص ساعة
افتح أذكار الصباح
وريني القبلة
سجّل إني صليت العصر
سجّل إني صليت الفجر جماعة
كيف يومي؟
متى أذان المغرب؟
فاضل كام على العشا؟
عايز أختم في شهر
ذكّرني أتصل بأمي بكرة الساعة ٥ العصر
فكّرني آخد الدوا كل يوم الساعة ٨ الصبح
صحّيني للسحور
كبّر الخط`),
  ...all("question", `
ينفع أطلع زكاة الفطر فلوس؟
أنا نمت عن الفجر النهارده، أعمل إيه؟
أبويا مات وعليه صيام من رمضان، ينفع نصوم عنه؟
قطرة العين بتفطر في رمضان؟
يعني إيه غيبة بالظبط؟
أنا متضايق ومش عارف أعمل إيه
نسيت التشهد الأوسط، أكمّل ولا أرجع؟
حديث حب الوطن من الإيمان صحيح؟
كام ركعة الوتر؟
ما دعاء الاستخارة؟ ومتى يُقال؟
كم يمسح المقيم على الخفين؟
المذاهب الأربعة قالوا إيه في القنوت في الفجر؟
حلفت إني مش هكلم أخويا وكلمته، عليّ كفارة؟
معايا ميتين ألف جنيه ومرّ عليهم سنة، زكاتهم كام؟
ليه بنصلي الضحى؟`),
];

const NUMBER: Record<string, string> = { خمسه: "5", تمانيه: "8", ثمانيه: "8", النهار: "النهارده" };
const plain = (t: string): string[] => fold(t.replace(/:00/g, "")).split(" ").filter(Boolean).map((w) => NUMBER[w] ?? w).filter((w, i, l) => !(w === "ده" && l[i - 1] === "النهارده"));
/** The words that were said and not heard, or heard as others; and how many were heard that nobody said. */
export function heardOf(said: string, heard: string): { words: number; wrong: number; missed: string[] } {
  const a = plain(said), b = plain(heard), row = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) row[i]![j] = Math.min(row[i - 1]![j]! + 1, row[i]![j - 1]! + 1, row[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  const missed: string[] = [];
  for (let i = a.length, j = b.length; i > 0;) { if (j > 0 && a[i - 1] === b[j - 1] && row[i]![j] === row[i - 1]![j - 1]) { i--; j--; } else if (j > 0 && row[i]![j] === row[i - 1]![j - 1]! + 1) { missed.unshift(a[i - 1]!); i--; j--; } else if (j > 0 && row[i]![j] === row[i]![j - 1]! + 1) j--; else { missed.unshift(a[i - 1]!); i--; } }
  return { words: a.length, wrong: row[a.length]![b.length]!, missed };
}
/** Whether the request was understood as if it had been typed. A reminder's own words may have been heard a little otherwise. */
export function understood(said: string, heard: Heard, world: World): boolean {
  const core = (t: string | undefined) => (t ? JSON.stringify(understand(t, world))?.replace(/"title":"[^"]*"/g, "") : undefined), want = core(said);
  return want !== undefined && want !== "null" && core(whatWasMeant(heard, world)?.say) === want;
}

export type Marked = { asked: Asked; heard: string | null; words: number; wrong: number; understood?: boolean };
export type Score = { read: number; words: number; right: number; commands: number; understood: number };
export function scoreOf(list: Marked[]): Score {
  const words = list.reduce((n, m) => n + m.words, 0), wrong = list.reduce((n, m) => n + Math.min(m.wrong, m.words), 0), commands = list.filter((m) => m.asked.kind === "command");
  return { read: list.length, words, right: words ? Math.round((100 * (words - wrong)) / words) : 0, commands: commands.length, understood: commands.filter((m) => m.understood).length };
}
/** What they may send to whoever makes the app: numbers, and each sentence that was heard wrongly, as it was heard. */
export function reportOf(list: Marked[], ear: string): string {
  const s = scoreOf(list);
  return [`اختبار سمع أثر (${ear})`, `${s.right}٪ من ${s.words} كلمة سُمعت صحيحة`, `${s.understood} من ${s.commands} طلبًا فُهم`, ...list.filter((m) => m.wrong).map((m) => `• ${m.asked.say} ← ${m.heard ?? "لم يُسمع شيء"}`)].join("\n");
}
