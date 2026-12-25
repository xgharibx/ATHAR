/** What the page has for the person before the first question, from their phone alone (Welcome.tsx shows it). */
import { BookOpenText, CalendarDays, Clock3, type LucideIcon, ShieldCheck } from "lucide-react";
import { format12h, parseClockToMinutes, PRAYER_LABELS, type PrayerTimings, type PrimaryPrayerName } from "@/lib/prayerSchedule";

const PRAYERS: PrimaryPrayerName[] = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];
export type Offer = { icon: LucideIcon; name: string; note: string; say: string };
/** Opens the sheet where a message is pasted, or a picture of it chosen. */
export const CHECK_THIS = "تحقّق من رسالة وصلتني";

/** What there is for them now. Every «say» is one the phone can do by itself, and the check opens a sheet of its own. */
export function offersFor(world: { timings?: PrayerTimings; prayed: Partial<Record<PrimaryPrayerName, boolean>>; heard: string | null; /** Their week waits above already, on its Friday. */ told?: boolean; now?: Date }): Offer[] {
  const now = world.now ?? new Date(), minute = now.getHours() * 60 + now.getMinutes(), due = PRAYERS.filter((p) => (parseClockToMinutes(world.timings?.[p] ?? "") ?? Infinity) <= minute).at(-1), friday = now.getDay() === 5;
  return [
    ...(world.told ? [] : [{ icon: CalendarDays, name: "كيف كان أسبوعك؟", note: "صلواتك وقراءتك، على هاتفك وحده", say: "كيف كان أسبوعي؟" }]),
    due && !world.prayed[due] ? { icon: Clock3, name: `سجّل أني صليت ${PRAYER_LABELS[due]}`, note: `دخل وقتها ${format12h(world.timings![due])}`, say: `سجّل أني صليت ${PRAYER_LABELS[due]}` } : { icon: Clock3, name: "متى الصلاة القادمة؟", note: "بمواقيت المكان الذي أنت فيه", say: "متى الصلاة القادمة؟" },
    !friday && world.heard ? { icon: BookOpenText, name: `أكمل ${world.heard}`, note: "من حيث توقّفت", say: "كمّل التلاوة" } : { icon: BookOpenText, name: "شغّل سورة الكهف", note: friday ? "اليوم الجمعة" : "بصوت القارئ الذي تحب", say: "شغّل سورة الكهف" },
    { icon: ShieldCheck, name: "تحقّق قبل أن تنشر", note: "رسالة أو منشور أو صورة، أيًّا كان كلامها", say: CHECK_THIS },
  ];
}
