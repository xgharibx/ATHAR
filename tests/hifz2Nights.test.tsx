// @vitest-environment jsdom
/**
 * «ما تصلي به» and «عَرْضة رمضان» on their pages, on days that have not come yet: a prayer that is
 * ticked and unticked, a night that is caught up before Dhuhr, and Ramadan from its first night to the feast.
 */
import "fake-indexeddb/auto";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDay, getHeld, hold, lastSittings, saveSitting, sittingsBetween } from "@/hifz2/db";
import type { QuranSounds } from "@/hifz2/ear/quran";
import { noteOf, ringsFrom, type Note } from "@/hifz2/ring";
import type { SittingRecord } from "@/hifz2/record";
import { DEFAULTS, getSettings, setSettings } from "@/hifz2/settings";
import { timesOf } from "@/hifz2/pray/times";
import { beginOf, dayOf } from "@/hifz2/tend/day";
import { listed, type Span, type Wish } from "@/hifz2/tend/wird";
import { loadSounds } from "@/hifz2/words";
import { loadQuran2Meta, type Q2Meta } from "@/quran2/data/meta";
import { useNoorStore } from "@/store/noorStore";
import { clear, setUp, Stage } from "./hifz2Stage";

vi.setConfig({ testTimeout: 20_000 });
vi.mock("@/hifz2/ear/ear", () => ({ theEar: async () => ({ prepare: async () => undefined }) }));
vi.mock("@/hifz2/ear/install", () => ({ earSupported: () => true, earFilesHere: async () => true, earInstalled: async () => true, earMegabytes: () => 23, installEar: async () => undefined }));
vi.mock("@/hifz2/voice", () => ({ allowSound: () => undefined, playBack: () => ({ done: Promise.resolve(), stop: () => undefined }), ReciterVoice: class { near() {} hush() {} tap() {} async say() { return true; } } }));

const WISH: Wish = { minutes: 20, cycle: null, fresh: "none", order: "back" };
let q: QuranSounds;
let meta: Q2Meta;
let stage: Stage;
const at = (when: string) => new Date(when).getTime();
const now = (when: string) => vi.setSystemTime(at(when));
const ayah = (s: number, a: number) => q.surahAt[s - 1]! + a - 1;
const juz = (...list: number[]) => {
  const from = (k: number) => (k > 30 ? 6236 : ayah(...meta.juz[k - 1]!));
  return list.flatMap((n) => Array.from({ length: from(n + 1) - from(n) }, (_, i) => from(n) + i));
};
/** Recited aloud from memory at a moment: these stretches of ayahs. */
const recited = (list: Span[], when: string, opened = 0): Promise<void> => {
  const stretches = list.map(([a, b]): Span => [q.ayahAt[a]!, q.ayahAt[b]!]);
  const words = stretches.reduce((n, [a, b]) => n + b - a, 0);
  const marks: SittingRecord["marks"] = Array.from({ length: opened }, (_, i) => ({ kind: "opened", words: [stretches[0]![0] + 2 + i * 3], reason: 0, sound: 0, heard: 0, at: 1 }));
  return saveSitting(q, { at: at(when), ms: words * 900, way: "front", level: "sheikh", stretches, words, marks, caught: [] });
};
const rows = () => stage.all(".hz-today .hz-row");
const held = async (id: number) => (await getHeld()).find((h) => h.id === id)!;

beforeAll(async () => {
  setUp();
  q = await loadSounds();
  meta = await loadQuran2Meta();
}, 30_000);
beforeEach(async () => {
  // Only the date is another; the page's own timers run.
  vi.useFakeTimers({ toFake: ["Date"], now: at("2026-12-26T08:10:00") });
  useNoorStore.setState({ lastKnownFajrTime: "05:10" });
  setSettings({ ...DEFAULTS, noticed: true, plan: WISH });
  await clear(q);
  stage = new Stage();
});
afterEach(async () => {
  await stage.close();
  vi.useRealTimers();
});

describe("what to pray with", () => {
  it("one tap says it was prayed: it counts for the day, says nothing of how firm it is, and another tap takes it back", async () => {
    await hold(juz(28, 29, 30), "told");
    await stage.open("/quran/hifz/pray");
    await stage.until(() => stage.all(".hz-job").length === 4);
    expect(stage.all(".hz-job-name").map((x) => x.split(":")[0])).toEqual(["الضحى", "سنة العشاء", "قيام الليل", "الوتر"]);
    expect(stage.text(".hz-job")).toContain("الآن، من دورة اليوم");
    const { prayers, wird } = (await getDay())!;
    const first = prayers![0]!.spans[0]![0];
    expect(first).toBe(wird.cycle[0]![0]);

    now("2026-12-26T08:20:00");
    await stage.press("صليتُ به؟");
    await stage.until(() => document.querySelectorAll(".hz-job.is-done").length === 1);
    expect(await held(first)).toMatchObject({ read: at("2026-12-26T08:20:00") });
    expect((await held(first)).own).toBeUndefined();
    // It is none of the recitations that Athar heard.
    expect(await lastSittings(5)).toEqual([]);
    await stage.go("/quran/hifz");
    await stage.until(() => rows()[0]?.includes("بقي هذا منه"));
    expect(document.querySelector(".hz-past")).toBeNull();
    expect(stage.all(".hz-row.is-alone")[0]).toContain("سنة العشاء: ");

    await stage.go("/quran/hifz/pray");
    await stage.until(() => document.querySelector(".hz-job.is-done"));
    await stage.press("صليتُ به");
    await stage.until(() => !document.querySelector(".hz-job.is-done"));
    expect((await held(first)).read).toBe(0);
  });

  it("before the prayer: what to say in each rakʿah, and where there is a sajdah", async () => {
    await hold([...juz(30), ...Array.from({ length: 62 }, (_, i) => ayah(53, 1) + i)], "told");
    await stage.open("/quran/hifz/pray");
    await stage.press("الضحى: ");
    await stage.until(() => document.querySelector(".hz-part .hz-q"));
    expect(stage.text(".hz-part .hz-dim")).toMatch(/^في الأولى النجم ١–[٠-٩]+، وفي الثانية النجم [٠-٩]+–[٠-٩]+\.$/);
    await stage.press("إغلاق");
    await stage.press("قيام الليل: ");
    await stage.until(() => stage.text(".hz-part .hz-dim").includes("سجدة تلاوة"));
    expect(stage.text(".hz-part .hz-dim")).toContain("وفيها سجدة تلاوة عند النجم ٦٢");
  });

  it("the prayers are theirs to choose, and with none chosen nothing is made up", async () => {
    await hold(juz(29, 30), "told");
    await stage.open("/quran/hifz/pray");
    await stage.until(() => stage.all(".hz-job").length === 4);
    await stage.press("سنة المغرب");
    await stage.until(() => stage.all(".hz-job").length === 5);
    expect(getSettings().praying.prayers).toEqual(["duha", "maghrib", "isha", "qiyam", "witr"]);
    for (const p of ["الضحى", "سنة المغرب", "سنة العشاء", "قيام الليل", "الوتر"]) {
      const chip = [...document.querySelectorAll<HTMLElement>(".hz-chips .hz-chip")].find((b) => b.textContent === p)!;
      chip.click();
      await stage.wait();
    }
    await stage.until(() => document.body.textContent!.includes("اختر صلواتك بالأسفل"));
  });
});

describe("what was missed of the night", () => {
  it("is open until Dhuhr, and then counts as if it had been said in the night; today goes on after it", async () => {
    await hold(juz(28, 29, 30), "told");
    now("2026-12-26T20:00:00");
    await stage.open("/quran/hifz");
    await stage.until(() => rows().length);
    const part = listed((await getDay())!.wird.cycle);
    const half = part.length >> 1;
    await recited([[part[0]!, part[half]!]], "2026-12-26T21:00:00");

    now("2026-12-27T07:40:00");
    await stage.reopen("/quran/hifz");
    await stage.until(() => document.querySelector(".hz-night"));
    expect(stage.text(".hz-night")).toContain("يبقى لك إلى الظهر، ويُحسب كأنك قرأته من الليل.");
    await stage.press("اتلُه الآن");
    expect(stage.where).toBe(`/quran/hifz/recite?way=front&r=${q.ayahAt[part[half]!]}-${q.ayahAt[part.at(-1)! + 1]}`);

    await recited([[part[half]!, part.at(-1)! + 1]], "2026-12-27T07:55:00");
    const h = await held(part.at(-1)!);
    expect(h.read).toBe(beginOf(dayOf(at("2026-12-27T07:55:00"))) - 60_000);
    expect(dayOf(h.read)).toBe(dayOf(at("2026-12-26T21:00:00")));
    // What was heard of it is of this morning.
    expect(h.own!.last).toBe(at("2026-12-27T07:55:00"));
    now("2026-12-27T08:00:00");
    await stage.go("/quran/hifz");
    await stage.until(() => rows().length && !document.querySelector(".hz-night"));
    const day = (await getDay())!;
    expect(day.wird.cycle[0]![0]).toBe(part.at(-1)! + 1);
    expect(stage.text("#hz-today")).toBe("يومك");
  });

  it("whoever goes on past it into today's part has done both, and is asked for neither again", async () => {
    await hold(juz(28, 29, 30), "told");
    now("2026-12-26T20:00:00");
    await stage.open("/quran/hifz");
    await stage.until(() => rows().length);
    now("2026-12-27T06:30:00");
    await stage.reopen("/quran/hifz");
    await stage.until(() => document.querySelector(".hz-night"));
    const night = listed((await getDay())!.night!.spans);
    const end = night.at(-1)! + 1;
    await recited([[night[0]!, end + 5]], "2026-12-27T06:40:00");
    now("2026-12-27T07:10:00");
    await stage.again("/quran/hifz");
    await stage.until(() => rows().length && !document.querySelector(".hz-night"));
    // The night's is of the night, the five after it are of today, and what is asked for begins after them.
    expect([dayOf((await held(night[0]!)).read), dayOf((await held(end)).read)]).toEqual([dayOf(Date.now()) - 1, dayOf(Date.now())]);
    expect((await getDay())!.wird.cycle[0]![0]).toBe(end + 5);
  });

  it("a morning prayer may carry some of it: it stays ticked with what was prayed, and the day goes on after it", async () => {
    await hold(juz(28, 29, 30), "told");
    now("2026-12-26T20:00:00");
    await stage.open("/quran/hifz");
    await stage.until(() => rows().length);
    now("2026-12-27T08:30:00");
    await stage.reopen("/quran/hifz/pray");
    await stage.until(() => document.querySelector(".hz-night") && stage.all(".hz-job").length === 4);
    const duha = stage.all(".hz-job-name b")[0]!;
    const before = (await getDay())!;
    expect(before.prayers![0]!.spans[0]![0]).toBe(before.night!.spans[0]![0]);
    now("2026-12-27T08:50:00");
    await stage.press("صليتُ به؟");
    await stage.until(() => document.querySelector(".hz-job.is-done"));
    expect(stage.all(".hz-job-name b")[0]).toBe(duha);
    const day = (await getDay())!;
    expect(day.prayers![0]).toEqual(before.prayers![0]);
    // Of the night, not of today; and the night prayer begins after it.
    expect(dayOf((await held(before.night!.spans[0]![0])).read)).toBe(dayOf(Date.now()) - 1);
    expect(day.wird.cycle[0]![0]).toBe(before.prayers![0]!.spans.at(-1)![1]);
    expect(day.prayers!.slice(1).flatMap((p) => listed(p.spans)).some((id) => listed(before.prayers![0]!.spans).includes(id))).toBe(false);
  });

  it("after Dhuhr, or after a day without the app, nothing is said of it", async () => {
    await hold(juz(29, 30), "told");
    now("2026-12-26T20:00:00");
    await stage.open("/quran/hifz");
    await stage.until(() => rows().length);
    now("2026-12-27T13:00:00");
    await stage.reopen("/quran/hifz");
    await stage.until(() => rows().length);
    expect(document.querySelector(".hz-night")).toBeNull();
    now("2026-12-29T07:00:00");
    await stage.reopen("/quran/hifz");
    await stage.until(() => rows().length);
    expect(document.querySelector(".hz-night")).toBeNull();
    expect((await getDay())!.night).toBeNull();
  });
});

describe("Ramadan", () => {
  it("before it: what each night will carry, once or twice, and yes or no", async () => {
    await hold(juz(1, 2, 26, 27, 28, 29, 30), "told");
    now("2027-01-20T18:30:00");
    await stage.open("/quran/hifz");
    await stage.until(() => stage.all(".hz-row.is-alone").some((x) => x.includes("عَرْضة رمضان")));
    expect(stage.all(".hz-row.is-alone").at(-1)).toContain("بقي ١٨ يومًا");
    await stage.go("/quran/hifz/arda");
    await stage.until(() => document.querySelectorAll(".hz-nights button").length === 30);
    expect(stage.text(".hz-hadith small")).toBe("صحيح البخاري");
    expect(stage.text('[aria-label="ليالي الشهر"] [role="status"]')).toMatch(/^الليلة الأولى: الفاتحة ١ إلى البقرة/);
    await stage.press("الليلة الثلاثون");
    expect(stage.text('[aria-label="ليالي الشهر"] [role="status"]')).toBe("الليلة الثلاثون، إن تمّ الشهر: لما بقي");
    expect(document.body.textContent).toContain("أول رمضان ١٤٤٨ المتوقع: الاثنين، ٨ فبراير");
    await stage.press("نعم، نبدأ من أول ليلة");
    await stage.until(() => document.body.textContent!.includes("نبدأ مساء الأحد، ٧ فبراير، إن شاء الله. بقي ١٨ يومًا."));
    expect(getSettings().arda).toEqual({ year: 1448, times: 1 });
    await stage.press("مرتين");
    await stage.until(() => getSettings().arda?.times === 2);
    await stage.press("لا أريدها هذا العام");
    await stage.until(() => stage.button("نعم، نبدأ من أول ليلة"));
    expect(getSettings().arda).toBeNull();
  });

  it("in it: the night's part takes the cycle's place; a listener ticks it, and a prayer alone does not", async () => {
    await hold(juz(1, 2, 26, 27, 28, 29, 30), "told");
    setSettings({ arda: { year: 1448, times: 1 } });
    now("2027-02-07T19:30:00");
    await stage.open("/quran/hifz");
    await stage.until(() => rows().some((x) => x.startsWith("العَرْضة: ")));
    expect(rows().find((x) => x.startsWith("العَرْضة: "))).toContain("الفاتحة ١ إلى البقرة ٤٣الليلة الأولى من رمضان");
    const first = (await getDay())!.wird.cycle;
    await stage.go("/quran/hifz/pray");
    await stage.until(() => stage.all(".hz-job-name").some((x) => x.startsWith("القيام أو التراويح: ")));
    now("2027-02-07T20:10:00");
    await stage.press("صليتُ به؟");
    await stage.until(() => document.querySelector(".hz-job.is-done"));
    await stage.go("/quran/hifz");
    await stage.until(() => rows().some((x) => x.includes("الليلة الأولى من رمضان")));

    await recited(first, "2027-02-07T21:00:00", 2);
    now("2027-02-07T21:30:00");
    await stage.again("/quran/hifz");
    await stage.until(() => rows().some((x) => x.startsWith("العَرْضة: ") && x.endsWith("تمّ")));
    await stage.go("/quran/hifz/arda");
    await stage.until(() => stage.button("الليلة الأولى، عُرضت"));
    expect(stage.text(".hz-nums")).toContain("٢فُتح عليك إلى الليلة");
    expect(stage.text('[aria-label="أولى بعنايتك"]')).toContain("احتجتَ فيها إلى فتح");
  });

  it("a person may be the listener, and that can be taken back", async () => {
    await hold(juz(28, 29, 30), "told");
    setSettings({ arda: { year: 1448, times: 1 } });
    now("2027-02-09T20:00:00");
    await stage.open("/quran/hifz/arda");
    await stage.until(() => stage.text('[aria-label="الليلة"] .hz-head b') === "الليلة الثالثة");
    now("2027-02-09T20:40:00");
    await stage.press("عرضتُها على غير أثر");
    await stage.until(() => stage.text('[aria-label="الليلة"]').includes("عرضتَ ما لهذه الليلة"));
    const [r] = await sittingsBetween(at("2027-02-09T06:00:00"), at("2027-02-10T00:00:00"));
    expect(r).toMatchObject({ way: "person", marks: [] });
    expect((await held(ayah(58, 1))).own).toBeUndefined();
    await stage.press("لم أعرضها بعد");
    await stage.until(() => stage.button("اعرضها الآن"));
    expect((await held(ayah(58, 1))).read).toBe(0);
  });

  it("after it: what was recited, beside the year before; and the cycle goes on", async () => {
    await hold(juz(29, 30), "told");
    // Last year two nights, with nine words given; this year all of it, with one.
    await recited([[ayah(67, 1), ayah(68, 1)]], "2026-02-20T20:00:00", 4);
    await recited([[ayah(68, 1), ayah(69, 1)]], "2026-03-01T20:00:00", 5);
    await recited([[ayah(67, 1), 6236]], "2027-02-12T20:00:00", 1);
    setSettings({ arda: { year: 1448, times: 1 } });
    now("2027-03-14T10:00:00");
    await stage.open("/quran/hifz/arda");
    await stage.until(() => stage.text('[aria-label="تمّت"]').includes("عرضتَ محفوظك كله. تقبّل الله منك"));
    expect(stage.all(".hz-nums b")).toEqual(["١", "٩", "١٠٠٪"]);
    await stage.go("/quran/hifz");
    await stage.until(() => rows().some((x) => x.startsWith("الدورة: ")));
    // Two months on, the page looks ahead again.
    now("2027-04-20T10:00:00");
    await stage.again("/quran/hifz/arda");
    await stage.until(() => document.body.textContent!.includes("أول رمضان ١٤٤٩ المتوقع"));
  });
});

describe("the daily word", () => {
  const note = (o: Partial<Note> = {}): Note => ({ day: dayOf(Date.now()), done: false, today: "وردك اليوم ٢٠ دقيقة", later: "وردك من حيث وقفت", ...o });
  it("comes a little after the prayer they chose, each day at its own time, and not on a day whose wird is done", () => {
    const rings = ringsFrom({ after: "Maghrib" }, note(), Date.now(), 14);
    expect(rings).toHaveLength(14);
    expect(rings.map((r) => r.body)).toEqual(["وردك اليوم ٢٠ دقيقة", ...Array.from({ length: 13 }, () => "وردك من حيث وقفت")]);
    const [h, m] = timesOf(rings[13]!.at).Maghrib.split(":").map(Number) as [number, number];
    expect(rings[13]!.at.getHours() * 60 + rings[13]!.at.getMinutes()).toBe(h * 60 + m + 15);
    expect(ringsFrom({ after: "Maghrib" }, note({ done: true }), Date.now(), 14)[0]!.body).toBe("وردك من حيث وقفت");
    // Its hour has gone today.
    expect(ringsFrom({ after: "Fajr" }, note(), Date.now(), 5)).toHaveLength(4);
  });

  it("an hour after midnight belongs to the day before; and it says where the wird begins", async () => {
    const [first] = ringsFrom({ at: "01:30" }, note(), Date.now(), 3);
    expect(first!.at).toEqual(new Date(2026, 11, 27, 1, 30));
    expect(first!.body).toBe("وردك اليوم ٢٠ دقيقة");
    await hold(juz(29, 30), "told");
    const { loadTend } = await import("@/hifz2/tend/useTend");
    const { loadQuran2Text } = await import("@/quran2/data/text");
    const quran = { q, meta, text: await loadQuran2Text(), pages: new Int32Array() };
    const n = noteOf(quran, await loadTend(quran, getSettings()))!;
    expect(n).toMatchObject({ day: dayOf(Date.now()), done: false });
    expect(n.today).toMatch(/^وردك اليوم .+، يبدأ من الملك ١\.$/);
    expect(n.later).toBe("وردك من حيث وقفت: الملك ١.");
    // In Ramadan it speaks of the night.
    now("2027-02-07T17:00:00");
    setSettings({ arda: { year: 1448, times: 1 } });
    expect(noteOf(quran, await loadTend(quran, getSettings()))!.today).toMatch(/^الليلة الأولى من رمضان: الملك\s.+، .+\.$/);
  });
});
