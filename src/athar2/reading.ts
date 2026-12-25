/** A message that came to the person: whether there is more in it than the phone's own books can settle, and what of it is sent to be read. */
import type { Check } from "./judge";
import { pastGreetings, wordsOf } from "../../supabase/functions/athar2/check";
import { fold } from "../../supabase/functions/athar2/words";

const words = (t: string): number => wordsOf(t).filter((w) => w.key).length;
/** An ayah, or a hadith that the nine books have, is settled on the phone. A saying that was not found, an explanation, a story, an opinion: that is for Athar to read. */
export function worthReading(check: Pick<Check, "findings" | "rest" | "foreign">, message: string): boolean {
  if (check.foreign) return (message.match(/\p{L}{2,}/gu) ?? []).length >= 4;
  if (words(message) < 4) return false;
  return !check.findings.length || check.findings.some((f) => f.found === "none" || f.found === "not a verse" || f.found === "part") || words(pastGreetings(check.rest)) >= 4;
}
const ASKS = new RegExp(`(?:^|[^\\p{L}])(?:و|ف)?(?:هل|ينفع|يجوز|بيجوز|يصح|حكم|حرام|حلال|لازم|مقبوله?|صحيحه?|صح|كفاره|قضا|اعمل|افعل|ازاي|كيف|كم|معني|تفسير|ما هو|ما هي|ايه)(?![\\p{L}])`, "u");
/** «هل تعلم أن …؟» tells something, and a question that is answered in the same breath is a text like any other. */
const TELLS = /(?:هل|ا) ?(?:تعلم|تعرف|تدري|تدرون|سمعت|تعلمون)|(?:عارف|تعرف) ان|(?:الجواب|الاجابه|اجاب|رد الشيخ|قال الشيخ|انشر|شارك)/;
/** Somebody's question, and nothing beside it: «ينفع أصلي بالبنطلون القصير؟». It is answered as a question, and not weighed as a text. */
export function isAsked(check: Pick<Check, "findings" | "foreign">, message: string): boolean {
  const said = message.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "").trim(), last = said.split(/[.!\n]+|؟(?=.)/).map((s) => s.trim()).filter((s) => /\p{L}/u.test(s)).at(-1) ?? "";
  if (check.foreign || check.findings.some((f) => f.found !== "none" || f.as !== "plain") || words(said) > 70 || TELLS.test(fold(said))) return false;
  return (/[؟?]\s*$/.test(said) || /(?:ولا لا|ولا ايه|افيدوني|افيدونا|عايز اعرف|اريد ان اعرف)$/.test(fold(said))) && ASKS.test(fold(last));
}
const MAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, NUMBER = /(?:\+|00)?[\d٠-٩](?:[ \u00A0().-]?[\d٠-٩]){7,}/g, HANDLE = /(^|\s)@[\w.]{3,}/g;
/** What leaves the phone: the message, without the numbers, addresses and names of accounts of whoever wrote it. */
export const forReading = (message: string): string => message.replace(MAIL, "[بريد]").replace(NUMBER, "[رقم]").replace(HANDLE, "$1[حساب]").trim().slice(0, 6_000);
