/**
 * «صحّني»: a reminder that wakes, for the suhoor, the night prayer or a
 * medicine. It rings like the phone's own alarm, through silent mode and Focus,
 * until it is stopped or put off. Only a reminder the person asked to be woken
 * by is one (notification.wake); every other stays a notification.
 *
 *  - Android: WakeAlarms.java sets the phone's alarm clock for the next of them.
 *  - iPhone: AlarmKit, from iOS 26 (WakeAlarmKit.swift).
 *
 * The phone gets the whole list each time and keeps to it while the app stays
 * closed. Where the phone can't ring, or was not allowed to, the reminder comes
 * as a notification like the others, and the app says so.
 */
import { Capacitor } from "@capacitor/core";
import type { CustomReminder } from "@/data/reminderTypes";
import { getAccountStorageOwner, isAccountStorageOwnerTransitionInProgress } from "@/lib/accountStorageScope";
import { adhanAlarmStatus, type NativeWake, requestAdhanAlarmPermission, ringsWakes, setNativeWakes } from "@/lib/adhanAlarm";
import { nextOccurrences, type PrayerTimesSource } from "@/lib/reminderRecurrence";

export const isWake = (r: Pick<CustomReminder, "notification"> | null | undefined): boolean => r?.notification?.wake === true;

/** How far the phone knows a reminder that follows the prayers, or the moon: about two months of days. */
const MOMENTS = 60;
const clockOf = (time: string | undefined): string | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec((time ?? "").trim().replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 0xf)));
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1]!.padStart(2, "0")}:${m[2]}` : null;
};

/** The reminders that wake, as the phone keeps them: an hour it can count by itself, or the moments themselves. */
export function wakesOf(reminders: CustomReminder[], { prayerTimes, now = new Date(), zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "" }: { prayerTimes?: PrayerTimesSource; now?: Date; zone?: string } = {}): NativeWake[] {
  return reminders.flatMap((r): NativeWake[] => {
    if (!r?.enabled || !isWake(r)) return [];
    const base = { id: r.id, title: r.title }, clock = clockOf(r.atTimeOfDay), open = !r.startDate && !r.endDate;
    if (clock && open && r.repeat === "daily") return [{ ...base, clock }];
    if (clock && open && r.repeat === "weekly" && typeof r.dayOfWeek === "number") return [{ ...base, clock, days: [r.dayOfWeek] }];
    if (clock && r.repeat === "once" && r.startDate) return [{ ...base, clock, date: r.startDate.slice(0, 10) }];
    const at = nextOccurrences(r, { count: MOMENTS, now, prayerTimes }).map((d) => d.getTime());
    return at.length ? [{ ...base, at, zone }] : [];
  });
}

/** `can`: this phone is able to ring an alarm for Athar. `may`: it was also allowed to. */
export type WakeStatus = { can: boolean; may: boolean };
export async function wakeStatus(): Promise<WakeStatus> {
  const { available, authorized } = await adhanAlarmStatus(), can = available && ringsWakes();
  if (!can || !authorized) return { can, may: false };
  // On Android the button that stops it is in a notification: without that leave, it could not be stopped.
  if (Capacitor.getPlatform() !== "android") return { can: true, may: true };
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    return { can: true, may: (await LocalNotifications.checkPermissions()).display === "granted" };
  } catch { return { can: true, may: false }; }
}
/** Asks the phone for leave to ring: a question on the iPhone, a page of the settings on Android. */
export async function askToRing(): Promise<void> { await requestAdhanAlarmPermission(); }

const SET = "athar_wakes_set";
const wereSet = (): boolean => { try { return localStorage.getItem(SET) === "1"; } catch { return true; } };
let line: Promise<unknown> = Promise.resolve(), given = "";
/** Whether the phone took the list, and has something to ring. */
function hand(list: NativeWake[]): Promise<boolean> {
  const next = line.then(async () => {
    const same = JSON.stringify(list);
    if (list.length && same === given) return true;
    // Whoever never asked to be woken costs the phone nothing.
    if (!list.length && !wereSet()) return false;
    const took = await setNativeWakes(list);
    given = took ? same : "";
    if (took) try { if (list.length) localStorage.setItem(SET, "1"); else localStorage.removeItem(SET); } catch { /* set again next time */ }
    return took && list.length > 0;
  });
  line = next.catch(() => false);
  return next;
}
/**
 * Gives the phone the reminders that wake, in place of those it had. True only
 * when the phone took them: until then they must come as notifications, or they
 * would neither ring nor be seen.
 */
export async function syncWakes(reminders: CustomReminder[], prayerTimes?: PrayerTimesSource): Promise<boolean> {
  if (!Capacitor.isNativePlatform() || isAccountStorageOwnerTransitionInProgress()) return false;
  const owner = getAccountStorageOwner(), asked = reminders.some((r) => r?.enabled && isWake(r)), may = asked && (await wakeStatus()).may;
  if (isAccountStorageOwnerTransitionInProgress() || getAccountStorageOwner() !== owner) return false;
  return hand(may ? wakesOf(reminders, { prayerTimes }) : []);
}
/** When the person leaves their account, its alarms go with it. */
export async function clearWakes(): Promise<void> { if (Capacitor.isNativePlatform()) await hand([]); }
