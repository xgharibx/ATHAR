import { Capacitor } from "@capacitor/core";
import { getNotificationPermission } from "@/lib/reminders";
import { locationPermissionGranted } from "@/lib/deviceLocation";
import { getExactAlarmPermissionState } from "@/lib/customReminderNotifications";

/**
 * The permissions Athar asks for once on a new phone, in the app:
 *
 *   notifications  the adhan alerts and the reminders
 *   location       the prayer times and the Qibla where you are
 *   exactAlarm     Android 12+: the adhan alert at its minute, not minutes late
 *
 * Each is asked once per phone (kept on the phone, not in the account or a
 * backup: a new phone asks again). Onboarding asks for the ones it covers and
 * marks them; skipping onboarding, or a restored account that has finished it,
 * still gets asked here.
 */
export type PermissionKind = "notifications" | "location" | "exactAlarm";

const KEY = "athar:permissions-asked:v1";
const KINDS: readonly PermissionKind[] = ["notifications", "location", "exactAlarm"];

export function askedPermissions(): Set<PermissionKind> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return new Set(Array.isArray(raw) ? raw.filter((k): k is PermissionKind => KINDS.includes(k as PermissionKind)) : []);
  } catch {
    return new Set();
  }
}

export function markPermissionsAsked(kinds: readonly PermissionKind[]): void {
  try {
    const asked = askedPermissions();
    for (const kind of kinds) asked.add(kind);
    localStorage.setItem(KEY, JSON.stringify([...asked]));
  } catch {
    /* storage unavailable: asked again next time, which is harmless */
  }
}

export type PermissionReads = {
  notifications: "granted" | "denied" | "prompt";
  location: boolean;
  exactAlarm: "granted" | "denied" | "not-applicable" | "unsupported";
};

/** Which permissions to ask for now, in the order they are asked. */
export function permissionsToAsk(reads: PermissionReads, asked: Set<PermissionKind>): PermissionKind[] {
  const out: PermissionKind[] = [];
  const notificationsPossible = reads.notifications === "granted" || !asked.has("notifications");
  if (reads.notifications !== "granted" && !asked.has("notifications")) out.push("notifications");
  if (!reads.location && !asked.has("location")) out.push("location");
  // Exact alarms only matter once notifications can be shown.
  if (reads.exactAlarm === "denied" && notificationsPossible && !asked.has("exactAlarm")) out.push("exactAlarm");
  return out;
}

/** Reads the phone's permissions (app only); an empty list outside the app. */
export async function pendingPermissions(): Promise<PermissionKind[]> {
  if (!Capacitor.isNativePlatform()) return [];
  const [notifications, location, exactAlarm] = await Promise.all([
    getNotificationPermission().catch(() => "prompt" as const),
    locationPermissionGranted().catch(() => false),
    getExactAlarmPermissionState().catch(() => "unsupported" as const),
  ]);
  return permissionsToAsk({ notifications, location, exactAlarm }, askedPermissions());
}
