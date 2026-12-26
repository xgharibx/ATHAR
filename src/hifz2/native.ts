/**
 * «الحفظ والتسميع» on phones while its pages are closed: the widget «حفظك اليوم» and the daily word,
 * from what the last visit knew of the day's wird (ring.ts), so that they are right on days on which
 * it is not opened. The widget draws itself, also when the next day begins: it is told what to say then.
 */
import { Capacitor } from "@capacitor/core";
import { accountScopedLocalStorage } from "@/lib/accountStorageScope";
import { useQ2Store } from "@/quran2/store";
import { useNoorStore } from "@/store/noorStore";
import { onNote, readNote, syncRing, type Note } from "./ring";
import { countPages, minutes } from "./say";
import { getSettings, onSettings, setSettings } from "./settings";

/** Its name is from the section before this one: the widgets on people's home screens read it. */
export const WIDGET_KEY = "noor_widget_q2_hifz_v1";
type Face = { big: string; line: string };
/** What the widget says, in the app's own words: the widget only knows the hour. */
export type WidgetData = {
  version: 2;
  /** Until when `today` holds (ms): then the day of the next wird begins. 0: it does not. */
  until: number;
  today: Face;
  later: Face;
  /** Printed pages held, of 604. */
  pages: number;
  /** When each hadith card is due (YYYY-MM-DD): the widget counts them on its own day. */
  hadithDues: string[];
};

/** Anyone may see a home screen: days of excuse look there as any day without a plan does. `before`: pages that were held in the section before, for whoever has not opened this one yet. */
export function widgetData(note: Note | null, asked: boolean, hadithDues: string[], before = 0): WidgetData {
  const pages = Math.round(note?.pages ?? before);
  const idle: Face = pages ? { big: countPages(pages), line: "من القرآن في حفظك" } : { big: "اتلُ", line: "وأثر يسمعك كلمةً كلمة" };
  const today: Face = !note ? idle : note.done ? { big: "تمّ ✓", line: "وِرد اليوم" } : { big: minutes(note.left), line: note.from ? `يبدأ من ${note.from}` : "وِرد اليوم" };
  return {
    version: 2,
    until: asked && note ? note.until : 0,
    today,
    later: asked ? { big: "وِردك", line: "ينتظرك من حيث وقفت" } : idle,
    pages,
    hadithDues,
  };
}

let written = "";
async function syncWidget(): Promise<void> {
  const { plan, away } = getSettings();
  const dues = Object.values(useNoorStore.getState().hadithMemoCards).map((c) => c.due).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().slice(0, 500);
  const value = JSON.stringify(widgetData(readNote(), plan !== null && !away, dues, Object.keys(useQ2Store.getState().hifz).length));
  if (value === written) return;
  written = value;
  try {
    const { Preferences } = await import("@capacitor/preferences");
    await Preferences.set({ key: WIDGET_KEY, value });
    const { refreshHomeWidgets } = await import("@/lib/widgetRefresh");
    await refreshHomeWidgets();
  } catch {
    written = "";
  }
}

/** The daily word of the section before this one, by its number. */
const OLD_REMINDER = 9701;
const TOOK = "athar_hifz2_took_v1";
/** Whoever had it keeps a word a day, at the same hour; and it does not ring twice. */
export async function takeOver(): Promise<void> {
  if (accountScopedLocalStorage.getItem(TOOK)) return;
  const { enabled, time } = useQ2Store.getState().prefs.hifzReminder;
  if (enabled && getSettings().ring === null && /^\d{1,2}:\d{2}$/.test(time)) setSettings({ ring: { at: time.padStart(5, "0") } });
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    await LocalNotifications.cancel({ notifications: [{ id: OLD_REMINDER }] });
    accountScopedLocalStorage.setItem(TOOK, "1");
  } catch {
    // The next time the app is opened.
  }
}

let started = false;
/** Once, from the app's shell. */
export function startHifzNative(): () => void {
  if (!Capacitor.isNativePlatform() || started) return () => undefined;
  started = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      void syncWidget();
      void syncRing();
    }, 1500);
  };
  const stops = [onNote(soon), onSettings(soon), useNoorStore.subscribe((s, was) => s.hadithMemoCards !== was.hadithMemoCards && soon())];
  const onVisible = () => document.visibilityState === "visible" && soon();
  document.addEventListener("visibilitychange", onVisible);
  void takeOver().then(soon);
  return () => {
    started = false;
    clearTimeout(timer);
    stops.forEach((f) => f());
    document.removeEventListener("visibilitychange", onVisible);
  };
}
