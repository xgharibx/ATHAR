/**
 * A quiet word on the day a kept answer comes back, on phones, only for whoever
 * asked for it. It is set for one day alone, the next on which something is
 * due: a day with nothing brings nothing. It never shows the question itself,
 * for a locked screen is seen by others. Its id (9703) sits beside the
 * memorising reminder's (9701) and the hadith plan's (9702).
 */
import { Capacitor } from "@capacitor/core";
import { accountScopedLocalStorage, getAccountStorageOwner } from "@/lib/accountStorageScope";
import { localDayKey } from "@/lib/reviewToday";
import { parseTime } from "@/quran2/native/reminder";
import { type Keep, listKeeps } from "./keeps";
import { questions } from "./revise";

export const REVISE_REMINDER_ID = 9703;
const CHANNEL_ID = "athar2-revise", KEY = "athar2_revise_v1";
export type Wish = { on: boolean; time: string };
const NONE: Wish = { on: false, time: "20:00" };
export function readWish(): Wish { try { const v = JSON.parse(accountScopedLocalStorage.getItem(KEY) ?? "null") as Partial<Wish> | null; return { on: v?.on === true, time: parseTime(v?.time ?? "") ? v!.time! : NONE.time }; } catch { return NONE; } }
export function saveWish(wish: Wish): void { try { accountScopedLocalStorage.setItem(KEY, JSON.stringify(wish)); } catch { /* it stays as it was */ } }

/** The next moment it should ring, and how many are due by then. Null when nothing is kept. */
export function nextRing(keeps: Keep[], time: string, now = new Date()): { at: Date; due: number } | null {
  const t = parseTime(time), first = keeps.map((k) => k.due).sort()[0];
  if (!t || !first) return null;
  const [y, m, d] = first.split("-").map(Number), at = new Date(y!, m! - 1, d!, t.hour, t.minute);
  if (at <= now) { at.setFullYear(now.getFullYear(), now.getMonth(), now.getDate()); if (at <= now) at.setDate(at.getDate() + 1); }
  const day = localDayKey(at.getTime());
  return { at, due: keeps.filter((k) => k.due <= day).length };
}

/** When the app opens: a word that was set for another account is taken away, and this one's is set in its place. */
export async function tidyReviseReminder(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications"), set = (await LocalNotifications.getPending()).notifications.find((n) => n.id === REVISE_REMINDER_ID);
    if (set && (set.extra as { accountOwner?: string } | undefined)?.accountOwner !== getAccountStorageOwner()) await syncReviseReminder(await listKeeps());
  } catch { /* it is set anew when Athar is opened */ }
}

let last = "";
/** Sets it anew, or takes it away. `ask`: they have just turned it on, so the phone may ask them. False when the phone refuses. */
export async function syncReviseReminder(keeps: Keep[], options: { ask?: boolean; off?: boolean } = {}): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  const owner = getAccountStorageOwner(), wish = readWish(), ring = wish.on && !options.off ? nextRing(keeps, wish.time) : null, plan = JSON.stringify([owner, ring?.at.getTime(), ring?.due]);
  if (plan === last && !options.ask) return true;
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    await LocalNotifications.cancel({ notifications: [{ id: REVISE_REMINDER_ID }] });
    let may = await LocalNotifications.checkPermissions();
    if (may.display !== "granted" && options.ask) may = await LocalNotifications.requestPermissions();
    if (!ring) { last = plan; return may.display === "granted" || !options.ask; }
    if (may.display !== "granted") return false;
    if (Capacitor.getPlatform() === "android") await LocalNotifications.createChannel({ id: CHANNEL_ID, name: "راجعها لاحقًا", description: "تذكير هادئ يوم تعود الأجوبة التي حفظتها", importance: 3, visibility: 1 }).catch(() => undefined);
    await LocalNotifications.schedule({ notifications: [{
      id: REVISE_REMINDER_ID, title: `${questions(ring.due)} للمراجعة`, body: "مما حفظته في «اسأل أثر» لتتذكّره.",
      ...(Capacitor.getPlatform() === "android" ? { channelId: CHANNEL_ID } : {}), smallIcon: "ic_stat_athar_notification", iconColor: "#2F4F37",
      schedule: { at: ring.at, allowWhileIdle: true }, extra: { route: "/ask?review=1", reminderKey: "athar2-revise", accountOwner: owner },
    }] });
    last = plan;
    return true;
  } catch { return false; }
}
