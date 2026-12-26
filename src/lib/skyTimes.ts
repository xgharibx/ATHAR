/**
 * When the sky changes today, in minutes after midnight, from the prayer times
 * the app last wrote for its widgets (prayerWidget.ts). «أفق» turns to night
 * and back by them, and the garden's light follows them (gardenHours.ts).
 */
import { accountScopedLocalStorage } from "@/lib/accountStorageScope";

export type SkyTimes = { fajr: number; sunrise: number; asr: number; maghrib: number; isha: number };

/** An ordinary day, for a phone that has no prayer times yet. */
export const ORDINARY_DAY: SkyTimes = { fajr: 300, sunrise: 385, asr: 930, maghrib: 1090, isha: 1170 };

/** "HH:MM", with or without what follows it, as minutes. */
function minutes(value: unknown): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(value ?? "").trim());
  if (!m) return null;
  const at = Number(m[1]) * 60 + Number(m[2]);
  return at < 1440 ? at : null;
}

export function readSkyTimes(): SkyTimes | null {
  try {
    const raw = accountScopedLocalStorage.getItem("noor_widget_prayer_v2");
    if (!raw) return null;
    const payload = JSON.parse(raw) as { prayers?: Array<{ name?: string; time?: string }>; sunrise?: string | null };
    const at = (name: string) => minutes(payload.prayers?.find((p) => p?.name === name)?.time);
    const [fajr, asr, maghrib, isha] = ["Fajr", "Asr", "Maghrib", "Isha"].map(at);
    if (fajr === null || asr === null || maghrib === null || isha === null) return null;
    // Written before this version, the record has no sunrise: it comes about 80 minutes after Fajr.
    return { fajr, sunrise: minutes(payload.sunrise) ?? (fajr + 80) % 1440, asr, maghrib, isha };
  } catch {
    return null;
  }
}

export const minuteOf = (now: Date) => now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;

/** Dark outside: from Maghrib until the sun rises. */
export function isDarkOutside(now = new Date(), times: SkyTimes = readSkyTimes() ?? ORDINARY_DAY): boolean {
  const since = (from: number, to: number) => (((to - from) % 1440) + 1440) % 1440;
  return since(times.maghrib, minuteOf(now)) < since(times.maghrib, times.sunrise);
}

/** The light of dusk: from Maghrib until the red has left the sky, at Isha. */
export function isDuskOutside(now = new Date(), times: SkyTimes = readSkyTimes() ?? ORDINARY_DAY): boolean {
  const since = (from: number, to: number) => (((to - from) % 1440) + 1440) % 1440;
  return since(times.maghrib, minuteOf(now)) < since(times.maghrib, times.isha);
}
