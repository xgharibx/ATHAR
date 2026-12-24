/**
 * The Adhan as a real alarm (AdhanAlarmPlugin): it rings even when the phone
 * is on silent or in a Focus, full screen, with a Stop button, so Fajr is not
 * missed.
 *
 *   - iPhone (iOS 26+): an AlarmKit alarm with the Adhan sound.
 *   - Android: an exact system alarm (the alarm-clock icon in the status bar)
 *     that plays the whole Adhan as an alarm sound and shows a Stop screen
 *     over the lock screen.
 *
 * Opt in, per prayer (Fajr by default). For a prayer that rings as an alarm,
 * its notification stays silent so the Adhan does not sound twice. The phone
 * keeps the alarms coming with the same plan as the prayer alerts
 * (src/lib/prayerTopUp.ts), so they continue while the app stays closed.
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import type { AdhanAlarmPreferences, PrayerAlertPrayer, Reminders } from "@/store/noorStore";

export const DEFAULT_ADHAN_ALARM: AdhanAlarmPreferences = {
  enabled: false,
  prayers: { Fajr: true, Dhuhr: false, Asr: false, Maghrib: false, Isha: false },
};

export function adhanAlarmPreferences(reminders: Pick<Reminders, "adhanAlarm">): AdhanAlarmPreferences {
  const saved = reminders.adhanAlarm;
  return {
    enabled: saved?.enabled === true,
    prayers: { ...DEFAULT_ADHAN_ALARM.prayers, ...(saved?.prayers ?? {}) },
  };
}

export type AdhanAlarmStatus = {
  /** This phone can ring the Adhan as an alarm (iPhone: iOS 26 or later). */
  available: boolean;
  /** Allowed: iPhone alarm permission; Android exact alarms. */
  authorized: boolean;
  /** Android 14+: whether the Stop screen may cover the lock screen. */
  fullScreen?: boolean;
};

/** A reminder that wakes (src/lib/wakeAlarm.ts): at an hour the phone counts by itself, or at known moments. Sunday is 0. */
export type NativeWake = { id: string; title: string } & ({ clock: string; days?: number[]; date?: string } | { at: number[]; zone: string });

type AdhanAlarmPlugin = {
  status(): Promise<AdhanAlarmStatus>;
  requestPermission(): Promise<AdhanAlarmStatus>;
  test(options: { title: string }): Promise<void>;
  setWakes(options: { wakes: NativeWake[] }): Promise<void>;
  /** Android: plays a sound the app carries (res/raw) once; "previewEnded" when it ends. */
  preview(options: { sound: string; volume: number }): Promise<void>;
  stopPreview(): Promise<void>;
  addListener(eventName: "previewEnded", listener: () => void): Promise<PluginListenerHandle>;
};

const UNAVAILABLE: AdhanAlarmStatus = { available: false, authorized: false };

let plugin: AdhanAlarmPlugin | null = null;

function native(): AdhanAlarmPlugin | null {
  if (!Capacitor.isNativePlatform()) return null;
  plugin ??= registerPlugin<AdhanAlarmPlugin>("AdhanAlarm");
  return plugin;
}

export async function adhanAlarmStatus(): Promise<AdhanAlarmStatus> {
  try {
    return (await native()?.status()) ?? UNAVAILABLE;
  } catch {
    return UNAVAILABLE;
  }
}

export async function requestAdhanAlarmPermission(): Promise<AdhanAlarmStatus> {
  try {
    return (await native()?.requestPermission()) ?? UNAVAILABLE;
  } catch {
    return UNAVAILABLE;
  }
}

/** Whether this app was built with the part that rings them: an older one was not. */
export function ringsWakes(): boolean {
  if (!Capacitor.isNativePlatform()) return false;
  const headers = (Capacitor as unknown as { PluginHeaders?: Array<{ name: string; methods?: Array<{ name: string }> }> }).PluginHeaders;
  return !headers || headers.some((h) => h.name === "AdhanAlarm" && h.methods?.some((m) => m.name === "setWakes"));
}

/** The reminders that wake, all of them, in place of those the phone had. */
export async function setNativeWakes(wakes: NativeWake[]): Promise<boolean> {
  try {
    const target = native();
    if (!target) return false;
    await target.setWakes({ wakes });
    return true;
  } catch {
    return false;
  }
}

/** Ring the alarm now, to hear it once. */
export async function testAdhanAlarm(): Promise<boolean> {
  try {
    const target = native();
    if (!target) return false;
    await target.test({ title: "تجربة منبّه الأذان" });
    return true;
  } catch {
    return false;
  }
}

/**
 * The prayers that ring as an alarm on this phone now: chosen, with their
 * prayer alert on, and the phone able and allowed to ring alarms.
 */
export function alarmPrayers(
  reminders: Pick<Reminders, "adhanAlarm" | "prayerAlertsEnabled" | "prayerAlerts">,
  status: AdhanAlarmStatus,
): PrayerAlertPrayer[] {
  const preferences = adhanAlarmPreferences(reminders);
  if (!preferences.enabled || !reminders.prayerAlertsEnabled || !status.available || !status.authorized) return [];
  return (Object.keys(preferences.prayers) as PrayerAlertPrayer[])
    .filter((prayer) => preferences.prayers[prayer] && reminders.prayerAlerts?.[prayer] !== false);
}

let previewDone: (() => void) | null = null;
let previewListening: Promise<unknown> | null = null;

/**
 * The settings' preview of a sound the Android app carries natively (the adhan,
 * the reminder's birds): its web copy is left out of the app
 * (tools/scripts/prepare-native-web.mjs). False where there is no native copy
 * to play (the iPhone, the website): play the web file instead.
 */
export async function playNativeSoundPreview(sound: string, volume: number, onDone: () => void): Promise<boolean> {
  if (Capacitor.getPlatform() !== "android") return false;
  const plugin = native();
  if (!plugin) return false;
  previewListening ??= plugin.addListener("previewEnded", () => {
    const done = previewDone;
    previewDone = null;
    done?.();
  });
  await previewListening;
  previewDone = onDone;
  await plugin.preview({ sound, volume });
  return true;
}

export function stopNativeSoundPreview(): void {
  if (Capacitor.getPlatform() !== "android") return;
  previewDone = null;
  void native()?.stopPreview().catch(() => undefined);
}
