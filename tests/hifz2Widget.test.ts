// @vitest-environment jsdom
/**
 * «الحفظ والتسميع» while its pages are closed: what the widget «حفظك اليوم» says on each day, what the
 * rest of the app tells of the day's wird, and the daily word of the section before it, taken over once
 * (src/hifz2/native.ts, wirdToday.ts).
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseTime } from "@/lib/clockTime";
import { takeOver, widgetData, WIDGET_KEY, type WidgetData } from "@/hifz2/native";
import { byHome, readGo, wayHere } from "@/hifz2/enter";
import type { Note } from "@/hifz2/ring";
import { DEFAULTS, getSettings, setSettings } from "@/hifz2/settings";
import { wirdToday } from "@/hifz2/wirdToday";
import { useQ2Store } from "@/quran2/store";

const phone = vi.hoisted(() => ({ cancelled: [] as number[], broken: false }));
vi.mock("@capacitor/local-notifications", () => ({
  LocalNotifications: {
    cancel: async ({ notifications }: { notifications: Array<{ id: number }> }) => {
      if (phone.broken) throw new Error("no plugin");
      phone.cancelled.push(...notifications.map((n) => n.id));
    },
  },
}));

const NOW = new Date(2026, 11, 26, 9).getTime();
const FAJR = new Date(2026, 11, 27, 5, 1).getTime();
const note: Note = { day: 1, done: false, today: "x", later: "y", until: FAJR, left: 742, from: "البقرة ١٤٢", pages: 23.4 };
/** What a widget shows at a moment, as both phones choose it. */
const face = (d: WidgetData, at: number) => (at < d.until ? d.today : d.later);

describe("the widget «حفظك اليوم»", () => {
  it("today says how long the wird is and where it begins; from the next Fajr on, that it waits", () => {
    const d = widgetData(note, true, ["2026-12-26"]);
    expect(face(d, NOW)).toEqual({ big: "١٢ دقيقة", line: "يبدأ من البقرة ١٤٢" });
    expect(face(d, FAJR - 1)).toEqual(face(d, NOW));
    expect(face(d, FAJR)).toEqual({ big: "وِردك", line: "ينتظرك من حيث وقفت" });
    expect(d).toMatchObject({ version: 2, pages: 23, hadithDues: ["2026-12-26"] });
  });

  it("a wird that is done is done until the next day begins", () => {
    const d = widgetData({ ...note, done: true, left: 0, from: "" }, true, []);
    expect(face(d, NOW)).toEqual({ big: "تمّ ✓", line: "وِرد اليوم" });
    expect(face(d, FAJR + 5).big).toBe("وِردك");
  });

  it("without a plan, and in days of excuse, nothing is asked for and nothing is told of them", () => {
    const d = widgetData(note, false, []);
    for (const at of [NOW, FAJR + 5]) expect(face(d, at)).toEqual({ big: "٢٣ صفحة", line: "من القرآن في حفظك" });
    expect(JSON.stringify(d)).not.toContain("عذر");
    expect(face(widgetData(null, false, []), NOW)).toEqual({ big: "اتلُ", line: "وأثر يسمعك كلمةً كلمة" });
    // A plan was made, and the section was not opened since.
    expect(face(widgetData(null, true, []), NOW).big).toBe("وِردك");
  });

  it("is read by both phones as it is written", () => {
    const android = readFileSync("android/app/src/main/java/com/athar/adhkar/NoorQ2HifzWidgetProvider.java", "utf8");
    const ios = readFileSync("ios/App/AtharWidgets/AtharMoreWidgets.swift", "utf8");
    for (const src of [android, ios]) {
      expect(src).toContain(WIDGET_KEY);
      for (const field of ["until", "today", "later", "big", "line", "pages", "hadithDues"]) expect(src, field).toMatch(new RegExp(`\\b${field}\\b`));
      expect(src).not.toContain("/quran/hifz/session");
    }
  });
});

describe("the day's wird, told elsewhere in the app", () => {
  it("in a few words, from what the last visit knew", () => {
    expect(wirdToday(null, false, false, NOW)).toBeNull();
    expect(wirdToday(note, true, false, NOW)).toEqual({ state: "waits", short: "١٢ دقيقة", from: "البقرة ١٤٢", pages: 23.4 });
    expect(wirdToday(note, true, false, FAJR)).toMatchObject({ state: "waits", short: "وردك ينتظرك" });
    expect(wirdToday({ ...note, done: true }, true, false, NOW)).toMatchObject({ state: "done", short: "تمّ اليوم" });
    expect(wirdToday(note, false, false, NOW)).toMatchObject({ state: "open", short: "اختر دقائقك" });
    expect(wirdToday(note, true, true, NOW)).toMatchObject({ state: "away", short: "لا شيء الآن" });
  });
});

describe("the daily word of the section before", () => {
  beforeEach(() => {
    localStorage.clear();
    Object.assign(phone, { cancelled: [], broken: false });
    setSettings({ ...DEFAULTS });
  });
  const had = (enabled: boolean, time = "06:30") => useQ2Store.setState((s) => ({ prefs: { ...s.prefs, hifzReminder: { enabled, time } } }));

  it("goes on at the same hour, and does not ring twice", async () => {
    had(true, "7:05");
    await takeOver();
    expect(getSettings().ring).toEqual({ at: "07:05" });
    expect(phone.cancelled).toEqual([9701]);
    // Once: whoever turns it off afterwards keeps it off.
    setSettings({ ring: null });
    await takeOver();
    expect(getSettings().ring).toBeNull();
    expect(phone.cancelled).toEqual([9701]);
  });

  it("is not begun for whoever had none, and a choice made here stands", async () => {
    had(false);
    await takeOver();
    expect(getSettings().ring).toBeNull();
    localStorage.clear();
    had(true);
    setSettings({ ...DEFAULTS, ring: { after: "Isha" } });
    await takeOver();
    expect(getSettings().ring).toEqual({ after: "Isha" });
  });

  it("is tried again when the phone did not answer", async () => {
    had(true);
    phone.broken = true;
    await takeOver();
    phone.broken = false;
    await takeOver();
    expect(phone.cancelled).toEqual([9701]);
  });
});

describe("from a page of the mushaf into reciting", () => {
  it("by the first page when something is to be read or brought first, and only to the section's own pages", () => {
    const to = "/quran/hifz/recite?way=front&s=2&from=255&to=257";
    expect(readGo(byHome(to).split("?").slice(1).join("?"))).toBe(to);
    expect(readGo("go=%2Fquran%2Fhifz%2Flesson%3Fa%3D10-15")).toBe("/quran/hifz/lesson?a=10-15");
    for (const bad of ["go=https%3A%2F%2Fevil.example", "go=%2Fsettings", "go=%2Fquran%2Fhifz%2Frecitex", "go=", ""]) expect(readGo(bad), bad).toBeNull();
  });

  it("aloud, or in the mind for whoever recites so", () => {
    setSettings({ ...DEFAULTS, way: "pocket" });
    expect(wayHere()).toBe("front");
    setSettings({ way: "silent" });
    expect(wayHere()).toBe("silent");
  });
});

describe("a time of the day", () => {
  it("is read, or is none", () => {
    expect(parseTime("06:30")).toEqual({ hour: 6, minute: 30 });
    expect(parseTime("21:05")).toEqual({ hour: 21, minute: 5 });
    expect(parseTime("24:00")).toBeNull();
    expect(parseTime("6.30")).toBeNull();
  });
});
