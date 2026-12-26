/**
 * A word a day, on phones, for whoever asks for it: a little after the prayer they chose, or at
 * an hour of their own. It says where the day's wird begins. A day whose wird is done is left in
 * peace, and so are the days of excuse.
 *
 * Prayers move from day to day, so each day has its own notification, some days ahead; they are
 * set anew whenever Athar is opened. The ids (9711 on) sit beside those of the app's other
 * single reminders (9701 to 9703).
 */
import { Capacitor } from "@capacitor/core";
import { accountScopedLocalStorage, getAccountStorageOwner, onAccountStorageOwner } from "@/lib/accountStorageScope";
import { hadithDueOn, localDayKey } from "@/lib/reviewToday";
import { useNoorStore } from "@/store/noorStore";
import { timesOf } from "./pray/times";
import { countCards, minutes, nightName } from "./say";
import { getSettings, type Ring } from "./settings";
import { beginOf, dateOf, dayOf, noonOf } from "./tend/day";
import { nameOf, spansName } from "./tend/names";
import type { Tend } from "./tend/useTend";
import { spans } from "./tend/wird";
import { placeName, type Quran } from "./words";

const FIRST_ID = 9711;
/** Fourteen days ahead; on an iPhone, which keeps only its next 64 notifications, five. */
const AHEAD = 14;
const AHEAD_IOS = 5;
/** So long after the prayer's time has come (minutes). */
const AFTER = 15;
const CHANNEL = { id: "athar-hifz2", name: "ورد الحفظ والتسميع", description: "تذكير يومي بوردك، بعد الصلاة التي تختارها", importance: 4, visibility: 1 } as const;
const KEY = "athar_hifz2_ring_v1";

/**
 * What the last visit knew of the wird: for which day, and the words for that day and for those after it. For the
 * widget and the Quran's home (native.ts, wirdToday.ts) also until when that day is (ms), what was left of it (seconds), where
 * it begins, and how much is held (printed pages).
 */
export type Note = { day: number; done: boolean; today: string; later: string; until: number; left: number; from: string; pages: number };

export function noteOf(quran: Quran, tend: Tend): Note | null {
  const pages = Math.round(tend.held.reduce((n, h) => n + tend.shape.page(h.id), 0) * 10) / 10;
  // No plan yet: only how much is held.
  if (!tend.wird) return pages ? { day: tend.today, done: false, today: WAITS, later: WAITS, until: 0, left: 0, from: "", pages } : null;
  const row = tend.rows.find((r) => r.left.length > 0 && r.part !== "fresh" && r.part !== "weak") ?? tend.rows.find((r) => r.left.length > 0);
  const left = tend.rows.reduce((n, r) => n + r.seconds * (1 - r.done), 0);
  const { q } = quran;
  // The weak places are told by their words, the rest by their ayahs.
  const from = row ? placeName(q, row.part === "weak" ? row.left[0]![0] : q.ayahAt[row.left[0]![0]]!) : "";
  const { night } = tend.wird;
  return {
    day: tend.today,
    done: !row,
    today: !row ? "" : night && row.part === "cycle" ? `${nightName(night)} من رمضان: ${nameOf(quran, row)}، ${minutes(row.seconds * (1 - row.done))}.` : `وردك اليوم ${minutes(left)}، يبدأ من ${from}.`,
    later: night ? "عَرْضة الليلة تنتظرك." : row ? `وردك من حيث وقفت: ${from}.` : "وردك ينتظرك، من حيث وقفت.",
    until: beginOf(tend.today + 1),
    left: Math.round(left),
    from,
    pages,
  };
}
/** For whoever wants a word a day, and has not said yet how many minutes they have. */
const WAITS = "محفوظك ينتظرك.";
const NO_PLAN = "محفوظك ينتظرك. قل لأثر كم دقيقة في يومك، ويرتّب لك الباقي.";

/** The moments it rings from now on, and what it says then. `cards`: how many hadith cards are due by a day: one habit, one word. */
export function ringsFrom(ring: Ring, note: Pick<Note, "day" | "done" | "today" | "later">, now: number, days: number, cards: (day: number) => number = () => 0): Array<{ at: Date; body: string }> {
  const out: Array<{ at: Date; body: string }> = [];
  for (let i = 0; i < days; i++) {
    const date = dateOf(dayOf(now) + i);
    const at = dateOf(dayOf(now) + i, "at" in ring ? ring.at : timesOf(date)[ring.after]);
    if ("after" in ring) at.setMinutes(at.getMinutes() + AFTER);
    // An hour between midnight and Fajr belongs to the day before.
    if ("at" in ring && dayOf(at.getTime()) < dayOf(now) + i) at.setDate(at.getDate() + 1);
    const today = dayOf(now) + i === note.day;
    if (at.getTime() <= now || (today && note.done)) continue;
    const due = cards(dayOf(now) + i);
    out.push({ at, body: `${today ? note.today : note.later}${due ? ` ومعه ${countCards(due)}.` : ""}` });
  }
  return out;
}

/** Two a day at most: the ids after the daily word's. */
const BACK_ID = FIRST_ID + AHEAD;
let lastBack = "";

/** «ذكّرني به»: today's lesson at its two returns; none for one that has been recited, or when it was not asked for. False when the phone refuses. */
export async function syncBack(quran: Quran, tend: Tend, ask = false): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  const { back: on, away } = getSettings();
  const { back } = tend;
  const list = on && !away && back ? back.next : [];
  const name = back ? spansName(quran, spans(back.ids)) : "";
  const plans = JSON.stringify([getAccountStorageOwner(), name, list]);
  if (plans === lastBack && !ask) return true;
  const android = Capacitor.getPlatform() === "android";
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    if (on && ask) {
      let may = await LocalNotifications.checkPermissions();
      if (may.display !== "granted") may = await LocalNotifications.requestPermissions();
      if (may.display !== "granted") return false;
    }
    await LocalNotifications.cancel({ notifications: [{ id: BACK_ID }, { id: BACK_ID + 1 }] });
    if (list.length) {
      if ((await LocalNotifications.checkPermissions()).display !== "granted") return false;
      if (android) await LocalNotifications.createChannel(CHANNEL).catch(() => undefined);
      await LocalNotifications.schedule({
        notifications: list.slice(0, 2).map((r, i) => ({
          id: BACK_ID + i,
          title: "درس اليوم يعود إليك",
          body: `${name} من حفظك${r.when === "sleep" ? "، قبل أن تنام" : ""}.`,
          ...(android ? { channelId: CHANNEL.id } : {}),
          smallIcon: "ic_stat_athar_notification",
          iconColor: "#2F4F37",
          // A little after the prayer, as the daily word.
          schedule: { at: new Date(r.at + (r.when === "sleep" ? 0 : AFTER * 60_000)), allowWhileIdle: true },
          extra: { route: "/quran/hifz", reminderKey: "hifz2", accountOwner: getAccountStorageOwner() },
        })),
      });
    }
    lastBack = plans;
    return true;
  } catch {
    return false;
  }
}

export const readNote = (): Note | null => {
  try {
    const n = JSON.parse(accountScopedLocalStorage.getItem(KEY) ?? "null") as Partial<Note> | null;
    if (!n || typeof n.day !== "number" || typeof n.today !== "string" || typeof n.later !== "string") return null;
    return { day: n.day, done: n.done === true, today: n.today, later: n.later, until: Number(n.until) || 0, left: Number(n.left) || 0, from: typeof n.from === "string" ? n.from : "", pages: Number(n.pages) || 0 };
  } catch {
    return null;
  }
};
/** Two devices in two places do not agree to the minute on when the day ends: for that alone nothing is written, or they would write in turns for ever. */
const alike = (a: Note, b: Note | null): boolean => b !== null && Math.abs(a.until - b.until) < 3 * 3_600_000 && JSON.stringify({ ...a, until: 0 }) === JSON.stringify({ ...b, until: 0 });
/** The page has just seen the day's wird. Known on the website too: the Quran's home tells of it. */
export function keepNote(note: Note | null): void {
  if (!note || alike(note, readNote())) return;
  try {
    accountScopedLocalStorage.setItem(KEY, JSON.stringify(note));
  } catch {
    // Storage is full or closed: for this visit it is known anyway.
  }
  listeners.forEach((f) => f());
}
const listeners = new Set<() => void>();
export const onNote = (f: () => void): (() => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
onAccountStorageOwner(() => listeners.forEach((f) => f()));

let last = "";

/**
 * Sets the coming days' notifications, or takes them away. `ask`: they have just asked for it, so
 * the phone may ask them. False when the phone refuses.
 */
export async function syncRing({ note, ask = false }: { note?: Note | null; ask?: boolean } = {}): Promise<boolean> {
  if (note) keepNote(note);
  if (!Capacitor.isNativePlatform()) return false;
  const { ring, plan, away } = getSettings();
  const known = plan ? (note ?? readNote()) : { day: -1, done: false, today: NO_PLAN, later: NO_PLAN };
  const android = Capacitor.getPlatform() === "android";
  const cards = useNoorStore.getState().hadithMemoCards;
  const rings = ring && !away && known ? ringsFrom(ring, known, Date.now(), android ? AHEAD : AHEAD_IOS, (day) => hadithDueOn(cards, localDayKey(noonOf(day)))) : [];
  const owner = getAccountStorageOwner();
  const plans = JSON.stringify([owner, rings.map((r) => [r.at.getTime(), r.body])]);
  if (plans === last && !ask) return true;
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    if (ring && ask) {
      let may = await LocalNotifications.checkPermissions();
      if (may.display !== "granted") may = await LocalNotifications.requestPermissions();
      if (may.display !== "granted") return false;
    }
    await LocalNotifications.cancel({ notifications: Array.from({ length: AHEAD }, (_, i) => ({ id: FIRST_ID + i })) });
    if (rings.length) {
      if ((await LocalNotifications.checkPermissions()).display !== "granted") return false;
      if (android) await LocalNotifications.createChannel(CHANNEL).catch(() => undefined);
      await LocalNotifications.schedule({
        notifications: rings.map((r, i) => ({
          id: FIRST_ID + i,
          title: "وردك من القرآن",
          body: r.body,
          ...(android ? { channelId: CHANNEL.id } : {}),
          smallIcon: "ic_stat_athar_notification",
          iconColor: "#2F4F37",
          schedule: { at: r.at, allowWhileIdle: true },
          extra: { route: "/quran/hifz", reminderKey: "hifz2", accountOwner: owner },
        })),
      });
    }
    last = plans;
    return true;
  } catch {
    return false;
  }
}
