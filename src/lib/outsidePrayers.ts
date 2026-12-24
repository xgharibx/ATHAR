/**
 * Prayers recorded without opening Athar: from the «صلواتي اليوم» widget, from
 * the watch, and by Siri. The phone shows the app's record of the last two days,
 * and keeps each press in the queue of «صلّيتُ» until the app is open
 * (notificationActionQueue.ts). What came this way is told on the page of
 * «اسأل أثر», with a way back.
 */
import * as React from "react";
import { Capacitor } from "@capacitor/core";
import { accountScopedLocalStorage, getAccountStorageOwner } from "@/lib/accountStorageScope";
import { getLocalDateKey } from "@/lib/dayBoundaries";
import type { PrimaryPrayerName } from "@/lib/prayerSchedule";
import { addDays } from "@/lib/qadaa";
import { refreshHomeWidgets } from "@/lib/widgetRefresh";
import { useNoorStore } from "@/store/noorStore";

/** Read by PrayerLog.java, and by PrayerLogStore.swift. */
const RECORD = "noor_widget_prayer_log_v1";
const PRAYERS: PrimaryPrayerName[] = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];
const FROM = ["widget", "watch", "siri"] as const;
export type OutsidePrayer = { at: number; from: (typeof FROM)[number]; day: string; prayer: PrimaryPrayerName; done: boolean };

/** Yesterday is with it: between midnight and Fajr, the day of the prayers is still yesterday's. */
export function recordFor(now = new Date()) {
  const { prayerLog } = useNoorStore.getState(), today = getLocalDateKey(now);
  return { on: true, owner: getAccountStorageOwner(), days: Object.fromEntries([addDays(today, -1), today].map((d) => [d, PRAYERS.filter((p) => prayerLog[d]?.[p] === true)])) };
}
async function write(): Promise<void> {
  const { Preferences } = await import("@capacitor/preferences");
  await Preferences.set({ key: RECORD, value: JSON.stringify(recordFor()) });
  await refreshHomeWidgets();
}
let following = false;
/** Keeps the phone's copy of the record as the app has it. */
export function followPrayers(): void {
  if (!Capacitor.isNativePlatform()) return;
  if (!following) useNoorStore.subscribe((s, before) => { if (s.prayerLog !== before.prayerLog) void write().catch(() => undefined); });
  following = true;
  void write().catch(() => undefined);
}

const KEPT = "athar2_outside_v1", CHANGED = "athar2:outside", FOR = 48 * 3_600_000;
let last: { text: string | null; list: OutsidePrayer[] } = { text: null, list: [] };
function kept(): OutsidePrayer[] {
  let text: string | null = null;
  try { text = accountScopedLocalStorage.getItem(KEPT); } catch { /* none */ }
  if (text !== last.text) { let list: unknown = []; try { list = JSON.parse(text ?? "[]"); } catch { /* none */ } last = { text, list: Array.isArray(list) ? (list as OutsidePrayer[]) : [] }; }
  return last.list;
}
function keep(list: OutsidePrayer[]): void { try { accountScopedLocalStorage.setItem(KEPT, JSON.stringify(list.slice(0, 10))); } catch { /* it is not told, that is all */ } window.dispatchEvent(new Event(CHANGED)); }

/** A press on the widget, the watch, or a word to Siri, once the app hears of it. */
export function applyOutside(extra: Record<string, unknown> | undefined): boolean {
  const { prayerName, dateISO, done, from, at } = extra ?? {}, prayer = PRAYERS.find((p) => p === prayerName);
  if (!prayer || typeof dateISO !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateISO) || typeof done !== "boolean") return false;
  const rest = kept().filter((x) => x.day !== dateISO || x.prayer !== prayer);
  if ((useNoorStore.getState().prayerLog[dateISO]?.[prayer] === true) !== done) {
    useNoorStore.getState().setPrayerLogged(dateISO, prayer, done);
    // Recorded and taken back from outside, there is nothing left to tell of.
    keep(done ? [{ at: typeof at === "number" ? at : Date.now(), from: FROM.find((f) => f === from) ?? "widget", day: dateISO, prayer, done }, ...rest] : rest);
  }
  return true;
}
/** Takes one back, here and on the widget and the watch. */
export function undoOutside(one: OutsidePrayer): void { useNoorStore.getState().setPrayerLogged(one.day, one.prayer, !one.done); keep(kept().filter((x) => x !== one)); }

/** What was recorded from outside in the last two days, and still stands. */
export function useOutsidePrayers(): OutsidePrayer[] {
  const [now] = React.useState(() => Date.now());
  const list = React.useSyncExternalStore((changed) => { window.addEventListener(CHANGED, changed); return () => window.removeEventListener(CHANGED, changed); }, kept, () => []), log = useNoorStore((s) => s.prayerLog);
  return list.filter((x) => now - x.at < FOR && (log[x.day]?.[x.prayer] === true) === x.done);
}
