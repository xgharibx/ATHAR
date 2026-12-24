/** Whether «خاطرة الجمعة» is offered, and the weekly word of it: one of the person's own reminders, which they can see, move and remove like any other. */
import { accountScopedLocalStorage } from "@/lib/accountStorageScope";
import { requestCustomReminderPermission } from "@/lib/customReminderNotifications";
import { getLocalDateKey } from "@/lib/dayBoundaries";
import { addDays } from "@/lib/qadaa";
import { useQ2Store } from "@/quran2/store";
import { addCustomReminder, deleteCustomReminder } from "@/store/customReminderActions";
import { useNoorStore } from "@/store/noorStore";

const KEY = "athar2_friday_v1", ROUTE = "/ask?friday=1", HOUR = "10:00";
/** What is said to have it: a request that the phone answers alone. */
export const FRIDAY = "خاطرة الجمعة";
type Kept = { off?: boolean; seen?: string };
const read = (): Kept => { try { return (JSON.parse(accountScopedLocalStorage.getItem(KEY) ?? "null") as Kept | null) ?? {}; } catch { return {}; } };
const write = (k: Kept): void => { try { accountScopedLocalStorage.setItem(KEY, JSON.stringify(k)); } catch { /* it stays as it was */ } };
export const fridayOn = (): boolean => read().off !== true;
export const setFridayOn = (on: boolean): void => write({ ...read(), off: !on });

/** The Friday that this moment belongs to: the day itself, or the Saturday after it. */
const fridayOf = (now: Date): string | null => { const day = now.getDay(), today = getLocalDateKey(now); return day === 5 ? today : day === 6 ? addDays(today, -1) : null; };
export const sawFriday = (now = new Date()): void => { const f = fridayOf(now); if (f) write({ ...read(), seen: f }); };
/** Offered on Friday, and on Saturday to whoever missed it; never to someone who recorded nothing, for there is nothing to tell. */
export function fridayDue(now = new Date()): boolean {
  const f = fridayOf(now), kept = read();
  if (!f || kept.off || (now.getDay() === 6 && kept.seen === f)) return false;
  const s = useNoorStore.getState(), log = useQ2Store.getState().readLog;
  return Array.from({ length: 7 }, (_, i) => addDays(f, -1 - i)).some((d) => Object.values(s.prayerLog[d] ?? {}).some(Boolean) || (s.quranDailyAyahs[d] ?? 0) > 0 || (log[d] ?? 0) > 0 || (["morning", "evening"] as const).some((id) => (s.sectionCompletions[id] ?? []).includes(d)));
}

const mine = () => useNoorStore.getState().customReminders.find((r) => r.deeplink?.route === ROUTE);
export const fridayRings = (): boolean => mine()?.enabled === true;
/** The hour it rings: they may have moved it, among their reminders. */
export const fridayHour = (): string => mine()?.atTimeOfDay ?? HOUR;
/** False when the phone does not let Athar remind. */
export async function setFridayRings(on: boolean): Promise<boolean> {
  const was = mine();
  if (!on) { if (was) deleteCustomReminder(was.id); return true; }
  if (!(await requestCustomReminderPermission())) return false;
  if (was) deleteCustomReminder(was.id);
  addCustomReminder({ category: "general", title: FRIDAY, body: "أسبوعك كما سجّلته، وخطوة صغيرة للقادم.", repeat: "weekly", dayOfWeek: 5, atTimeOfDay: HOUR, deeplink: { route: ROUTE } });
  return true;
}
