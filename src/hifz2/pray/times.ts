/** The prayers of a day as the app reckons them on the device: the person's place, method and minutes. */
import { computeLocalPrayerTimings, type LocalPrayerTimings } from "@/lib/localPrayerTimes";
import { adjustTimings } from "@/lib/prayerAdjust";
import { DEFAULT_PRAYER_COORDINATES, readCachedPrayerCoordinates } from "@/lib/prayerLocation";
import { useNoorStore } from "@/store/noorStore";

export type Times = LocalPrayerTimings;

/** Where the sun does not set or rise as elsewhere there may be no answer: the usual hours then. */
const USUAL: Times = { Fajr: "04:30", Sunrise: "06:00", Dhuhr: "12:00", Asr: "15:20", Maghrib: "18:00", Isha: "19:20" };
const good = (t: string) => /^\d{2}:\d{2}$/.test(t);

export function timesOf(date: Date): Times {
  try {
    const at = readCachedPrayerCoordinates() ?? DEFAULT_PRAYER_COORDINATES;
    const { prayerCalcMethod, asrMadhab, prayerTimeAdjust } = useNoorStore.getState().prefs;
    const t = adjustTimings(computeLocalPrayerTimings(at.lat, at.lng, date, prayerCalcMethod ?? 5, asrMadhab ?? 0), prayerTimeAdjust);
    return Object.values(t).every(good) ? t : USUAL;
  } catch {
    return USUAL;
  }
}

/** «17:05» in minutes from midnight. */
export const minutesOf = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
