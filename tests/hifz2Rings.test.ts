// @vitest-environment jsdom
/** The reminders of «الحفظ والتسميع» on phones: a word a day after a prayer, and today's lesson at its two returns (src/hifz2/ring.ts). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ringsFrom, syncBack, type Note } from "@/hifz2/ring";
import { DEFAULTS, setSettings } from "@/hifz2/settings";
import { dayOf } from "@/hifz2/tend/day";
import type { Tend } from "@/hifz2/tend/useTend";
import type { Quran } from "@/hifz2/words";

const phone = vi.hoisted(() => ({ native: true, platform: "android", may: "granted", asked: 0, log: [] as string[], set: [] as Array<{ id: number; body: string; schedule: { at: Date }; extra: { route: string } }> }));
vi.mock("@capacitor/core", async (original) => {
  const real = await original<typeof import("@capacitor/core")>();
  return { ...real, Capacitor: { ...real.Capacitor, isNativePlatform: () => phone.native, getPlatform: () => phone.platform } };
});
vi.mock("@capacitor/local-notifications", () => ({
  LocalNotifications: {
    checkPermissions: async () => ({ display: phone.may }),
    requestPermissions: async () => (phone.asked++, { display: phone.may }),
    cancel: async ({ notifications }: { notifications: Array<{ id: number }> }) => {
      phone.log.push(`cancel ${notifications.map((n) => n.id).join(" ")}`);
      phone.set = phone.set.filter((n) => !notifications.some((x) => x.id === n.id));
    },
    createChannel: async () => undefined,
    schedule: async ({ notifications }: { notifications: typeof phone.set }) => {
      phone.log.push(`set ${notifications.map((n) => n.id).join(" ")}`);
      phone.set.push(...notifications);
    },
  },
}));

const at = (when: string) => new Date(when).getTime();
const quran = { meta: { surahs: Array.from({ length: 114 }, (_, i) => ({ id: i + 1, name: i === 113 ? "الناس" : `س${i + 1}`, ayahs: 6 })) }, q: { ayahWord: [], ref: () => [114, 1, 1], surahAt: [], ayahs: 6236 } } as unknown as Quran;
vi.mock("@/hifz2/tend/names", async (original) => ({ ...(await original<object>()), spansName: () => "سورة الناس" }));
const tend = (next: Array<{ at: number; when: "Asr" | "sleep" }>) => ({ back: { ids: [6231, 6232], due: null, next } }) as unknown as Tend;
const both = [{ at: at("2026-12-26T14:45:00"), when: "Asr" as const }, { at: at("2026-12-26T22:00:00"), when: "sleep" as const }];

describe("today's lesson comes back", () => {
  beforeEach(() => {
    Object.assign(phone, { native: true, platform: "android", may: "granted", asked: 0, log: [], set: [] });
    setSettings({ ...DEFAULTS, back: true });
  });

  it("a little after the prayer, and before sleep; and each is taken away when it was recited", async () => {
    expect(await syncBack(quran, tend(both), true)).toBe(true);
    expect(phone.set.map((n) => [n.id, n.schedule.at.toTimeString().slice(0, 5), n.body])).toEqual([
      [9725, "15:00", "سورة الناس من حفظك."],
      [9726, "22:00", "سورة الناس من حفظك، قبل أن تنام."],
    ]);
    expect(phone.set[0]!.extra.route).toBe("/quran/hifz");
    // Nothing new: the phone is left alone.
    phone.log.length = 0;
    await syncBack(quran, tend(both));
    expect(phone.log).toEqual([]);
    await syncBack(quran, tend(both.slice(1)));
    expect(phone.set.map((n) => n.schedule.at.getHours())).toEqual([22]);
    await syncBack(quran, tend([]));
    expect(phone.set).toEqual([]);
  });

  it("only for whoever asks for it, and not in the days of excuse", async () => {
    setSettings({ back: false });
    await syncBack(quran, tend(both));
    expect(phone.set).toEqual([]);
    setSettings({ back: true, away: true });
    await syncBack(quran, tend(both.slice(1)));
    expect(phone.set).toEqual([]);
  });

  it("says so when the phone refuses, and on the website there is nothing to ask", async () => {
    phone.may = "denied";
    expect(await syncBack(quran, tend(both), true)).toBe(false);
    expect(phone.asked).toBe(1);
    phone.native = false;
    expect(await syncBack(quran, tend(both), true)).toBe(false);
    expect(phone.set).toEqual([]);
  });
});

describe("the word a day", () => {
  const note: Note = { day: 0, done: false, today: "وردك اليوم", later: "وردك من حيث وقفت" };
  it("its own words for today, others for the days after; and a day that is done is left in peace", () => {
    const now = at("2026-12-26T10:00:00");
    const days = ringsFrom({ at: "20:30" }, note, now, 3);
    expect(days.map((r) => r.at.getDate())).toEqual([26, 27, 28]);
    const today = { ...note, day: dayOf(now) };
    expect(ringsFrom({ at: "20:30" }, today, now, 2).map((r) => r.body)).toEqual([note.today, note.later]);
    expect(ringsFrom({ at: "20:30" }, { ...today, done: true }, now, 2).map((r) => r.body)).toEqual([note.later]);
    // An hour that has passed today rings tomorrow.
    expect(ringsFrom({ at: "09:00" }, note, now, 2).map((r) => r.at.getDate())).toEqual([27]);
  });
});
