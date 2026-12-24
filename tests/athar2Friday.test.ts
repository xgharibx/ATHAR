// @vitest-environment jsdom
/** «خاطرة الجمعة»: what it says of a week, what it never says, the text it brings and the step it offers. */
import { Blob as NodeBlob } from "node:buffer";
import fs from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fridayDue, fridayOn, fridayRings, sawFriday, setFridayOn, setFridayRings } from "@/athar2/fridays";
import { endOfWeek, everyText, rarest, reflect, sentencesOf, STEPS, type Sums, type Theme, themesOf } from "@/athar2/reflect";
import { understand, type World } from "@/athar2/understand";
import { getLocalDateKey } from "@/lib/dayBoundaries";
import { addDays } from "@/lib/qadaa";
import { useQ2Store } from "@/quran2/store";
import { useNoorStore } from "@/store/noorStore";
import { Library } from "../supabase/functions/athar2/library";

const shelf = vi.hoisted(() => ({ library: null as unknown, granted: true }));
vi.mock("@/athar2/librarian", () => ({ openLibrary: async () => shelf.library }));
vi.mock("@/lib/customReminderNotifications", async (load) => ({ ...(await load<typeof import("@/lib/customReminderNotifications")>()), requestCustomReminderPermission: async () => shelf.granted }));

const world = (reminders: string[] = []): World => ({ reciter: () => false, wird: [], reminders, wakes: [], playing: false, paused: false, heard: true });
const T = { Fajr: "05:15", Sunrise: "06:46", Dhuhr: "11:54", Asr: "14:42", Maghrib: "17:00", Isha: "18:24" } as never, P = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];
/** Seven days that end with `end`, each of five digits: 1 is recorded. An empty one was not opened at all. */
const weekLog = (end: string, w: string[]) => Object.fromEntries(w.flatMap((d, i) => (/1/.test(d) ? [[addDays(end, i - 6), Object.fromEntries(P.map((p, k) => [p, d[k] === "1"]))]] : [])));
const FRIDAY = new Date("2026-12-25T10:00"), bare = (t: string) => t.replace(/\p{M}/gu, "");
const told = async (week: string[], options: { before?: string[]; now?: Date; reminders?: string[]; more?: Record<string, unknown> } = {}) => {
  const now = options.now ?? FRIDAY, end = getLocalDateKey(endOfWeek(now));
  useNoorStore.setState({ prayerLog: { ...weekLog(addDays(end, -7), options.before ?? []), ...weekLog(end, week) }, ...options.more });
  return reflect(world(options.reminders), { timings: T, now });
};
beforeAll(async () => { globalThis.Blob = NodeBlob as unknown as typeof Blob; shelf.library = await Library.open(async (n) => new Uint8Array(await fs.promises.readFile(`public/data/${n}`))); }, 30_000);
beforeEach(() => { localStorage.clear(); shelf.granted = true; useQ2Store.setState({ readLog: {} }); useNoorStore.setState({ prayerLog: {}, quranDailyAyahs: {}, sectionCompletions: {}, wirdItems: {}, wirdLog: {}, qadaaDayTotals: {}, customReminders: [] }); });

describe("the week", () => {
  it("on a Friday it is the one that ended with Thursday; on another day, the seven up to now", async () => {
    expect(getLocalDateKey(endOfWeek(FRIDAY))).toBe("2026-12-24"); expect(getLocalDateKey(endOfWeek(new Date("2026-12-23T15:10")))).toBe("2026-12-23");
    // What is recorded on the Friday itself belongs to the next one.
    const r = await told(["01111", "11111", "01111", "01111", "11111", "01111", "11111"]); const same = r.card!.lead; useNoorStore.setState((s) => ({ prayerLog: { ...s.prayerLog, "2026-12-25": { Fajr: true } as never } })); expect((await reflect(world(), { timings: T, now: FRIDAY })).card!.lead).toBe(same);
    expect(r.card!.title).toBe("من الجمعة ١٨ ديسمبر إلى الخميس ٢٤ ديسمبر"); expect(same).toContain("سجّلت هذا الأسبوع ٣١ صلاة من ٣٥."); expect(same).toContain("وأقلّها تسجيلًا الفجر.");
    expect(r.card!.week!.rows.map((x) => x.cells.length)).toEqual([7, 7, 7, 7, 7]);
  });
  it("prayers whose time has not come are not counted, nor days on which nothing was recorded", async () => {
    const today = await told(["11111", "11111", "11111", "11111", "11111", "11111", "110"], { now: new Date("2026-12-23T13:00") }); expect(today.card!.lead).toContain("سجّلت صلواتك كلها هذا الأسبوع");
    const few = await told(["11111", "", "", "11011", "", "", ""]); expect(few.card!.lead).toContain("سجّلت هذا الأسبوع ٩ صلوات من ١٠، في يومين.");
  });
  it("all that was recorded of the rest, each in its own words", async () => {
    const r = await told(Array(7).fill("11111"), { more: { quranDailyAyahs: { "2026-12-20": 40, "2026-12-21": 30, "2026-12-17": 900 }, sectionCompletions: { morning: ["2026-12-19", "2026-12-20", "2026-12-21"], evening: ["2026-12-20"] }, qadaaDayTotals: { "2026-12-22": 3 } } });
    expect(r.card!.told).toEqual(["سجّلت صلواتك كلها هذا الأسبوع، ما شاء الله.", "وقرأت ٧٠ آية من القرآن في يومين.", "وأتممت أذكار الصباح في ٣ أيام، وأذكار المساء في يوم واحد.", "وقضيت ٣ صلوات من الفوائت."]);
    // The Quran section's own log and the older count are the same reading: the larger is taken, never the sum.
    useQ2Store.setState({ readLog: { "2026-12-20": 50 } }); expect((await reflect(world(), { timings: T, now: FRIDAY })).card!.lead).toContain("وقرأت ٨٠ آية");
  });
  it("says that a week is more than the one before it, and is silent when it is less", async () => {
    const low = ["11011", "01010", "01111", "11110", "", "11111", "11111"], high = Array(6).fill("11111").concat("11110");
    expect((await told(high, { before: low })).card!.lead).toContain("وهذا أكثر من الأسبوع الذي قبله"); const less = (await told(low, { before: high })).card!.lead; expect(less).not.toMatch(/قبله|أقل من/);
    // A week in which hardly anything was recorded is no measure: «أكثر بـ٣٠ صلاة» would only mean that they began.
    expect((await told(high, { before: ["", "", "", "", "", "11111", "11111"] })).card!.lead).not.toMatch(/قبله/);
  });
  it("where nothing was recorded it says so, and does not call it a fault", async () => {
    const r = await told([]); expect(r).toMatchObject({ empty: true, card: null }); expect(r.shown).toHaveLength(1); expect(r.shown[0]!.piece.text).toContain("لم يُسجَّل شيء في أثر هذا الأسبوع، فلا أعرف كيف كان.");
  });
});

describe("what it never says", () => {
  /** Every kind of week: many records of each prayer, with and without the rest. */
  const weeks = (): Sums[] => { const out: Sums[] = []; let seed = 7; const rnd = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
    for (let i = 0; i < 4_000; i++) { const days = rnd(8), counts = Object.fromEntries(["fajr", "dhuhr", "asr", "maghrib", "isha"].map((k) => [k, days ? rnd(days + 1) : 0])) as never, recorded = (Object.values(counts) as number[]).reduce((a, b) => a + b, 0);
      out.push({ prayers: recorded ? { recorded, of: days * 5, days, counts, week: { days: [], rows: [] } as never } : null, quran: rnd(3) ? { ayahs: 1 + rnd(400), days: 1 + rnd(7) } : null, adhkar: rnd(2) ? { morning: rnd(8), evening: 1 + rnd(7) } : null, wird: rnd(2) ? rnd(101) / 100 : null, qadaa: rnd(4) ? 0 : 1 + rnd(12) }); }
    return out; };
  it("no blame, no warning, no share that was missed, and never more than was recorded", () => {
    const all = weeks();
    for (const [i, now] of all.entries()) {
      const said = sentencesOf(now, all[(i + 1) % all.length]!), line = said.join(" ");
      expect(line, line).not.toMatch(/فات(?:ك|تك)|قصّر|تقصير|أهمل|ضيّع|تركت|للأسف|لم تُسجَّل|لم تصل|حرام|إثم|ذنب|عقاب|undefined|NaN|null/); expect(said.length).toBeLessThanOrEqual(8); for (const s of said) expect(s).toMatch(/\.$/);
      if (now.prayers) expect(now.prayers.recorded).toBeLessThanOrEqual(now.prayers.of);
      // «ما شاء الله، كلها» only for seven whole days.
      if (line.includes("صلواتك كلها")) expect(now.prayers).toMatchObject({ recorded: 35, of: 35, days: 7 });
      if (said.length) expect(said[0]).not.toMatch(/^و(?!هذا)(?:أ|ق|س)/);
      expect(themesOf(now, all[(i + 1) % all.length]!, i % 2 === 0).length).toBeGreaterThan(0);
    }
  });
  it("names the least recorded prayer only when it stands clearly apart, in three days or more", () => {
    const p = (counts: number[], days = 7) => ({ recorded: counts.reduce((a, b) => a + b), of: days * 5, days, counts: { fajr: counts[0]!, dhuhr: counts[1]!, asr: counts[2]!, maghrib: counts[3]!, isha: counts[4]! }, week: {} as never });
    expect(rarest(p([2, 7, 7, 7, 7]))).toBe("fajr"); expect(rarest(p([7, 7, 5, 7, 7]))).toBe("asr"); expect(rarest(p([6, 7, 7, 7, 7]))).toBeNull(); expect(rarest(p([3, 3, 7, 7, 7]))).toBeNull(); expect(rarest(p([0, 2, 2, 2, 2], 2))).toBeNull(); expect(rarest(null)).toBeNull();
  });
});

describe("the text", () => {
  it("each is in the app's own books, and each hadith is graded sound there", async () => {
    const ids = everyText(); expect(ids.length).toBeGreaterThanOrEqual(12);
    for (const id of ids) { const [item] = await (shelf.library as Library).get(id); expect(item, id).toBeDefined(); expect(item!.id).toBe(id); if (item!.kind === "hadith") expect(item.grade, id).toMatch(/^صحيح، رواه (?:البخاري|مسلم)$/); else expect((item as { tafsir: string }).tafsir.length, id).toBeGreaterThan(20); }
  });
  it("is shown by its number, with nothing of it written by the app, and only words about it before it", async () => {
    const source = fs.readFileSync("src/athar2/reflect.ts", "utf8"); expect(bare(source)).not.toMatch(/قال رسول الله|صلى الله عليه|ان الذين|الا بذكر/);
    const seen = new Set<string>();
    for (let week = 0; week < 60; week++) { const now = new Date(FRIDAY.getTime() + week * 604_800_000), r = await told(["01111", "11111", "01111", "01111", "11111", "01111", "01111"], { now, more: { sectionCompletions: { morning: [getLocalDateKey(new Date(now.getTime() - 3 * 86_400_000))] } } }), text = r.shown.find((s) => s.piece.type === "hadith" || s.piece.type === "verse")!; expect(text.piece.text).toBeUndefined(); expect(r.items[text.piece.id!]).toBeDefined(); expect(everyText()).toContain(text.piece.id); seen.add(text.piece.id!); expect(r.shown[0]!.piece.text).toMatch(/^وهذ[اه] (?:حديث|آية) .*:$/); }
    // They take turns: the same sort of week does not bring the same text every Friday.
    expect(seen.size).toBeGreaterThanOrEqual(6);
  });
});

describe("the step", () => {
  const rares = ["fajr", "dhuhr", "asr", "maghrib", "isha", null] as const, steps = (Object.keys(STEPS) as Theme[]).flatMap((theme) => rares.flatMap((r) => STEPS[theme](r).map((s) => ({ theme, ...s }))));
  it("every one is understood by the phone itself, and is what it says", () => {
    for (const s of steps) { const u = understand(s.say, world()); expect(u, s.say).not.toBeNull(); expect("do" in u!, `${s.say} → ${JSON.stringify(u)}`).toBe(true); }
    const does = (say: string) => (understand(say, world()) as { do: Array<{ action: string; args: Record<string, unknown> }> }).do[0];
    expect(does("صحّني قبل الفجر بربع ساعة كل يوم")).toMatchObject({ action: "add_reminder", args: { prayer: "fajr", offset: -15, wake: "yes" } }); expect(does("ذكّرني بصلاة العصر كل يوم بعد العصر بربع ساعة")).toMatchObject({ action: "add_reminder", args: { prayer: "asr", offset: 15 } }); expect(does("شغّل سورة الكهف")).toMatchObject({ action: "play_surah", args: { surah: 18 } });
  });
  it("one that was taken is not offered again", () => {
    for (const s of steps) { const u = understand(s.say, world()) as { do: Array<{ action: string; args: { title?: string } }> }, title = u.do[0]!.args.title; if (u.do[0]!.action !== "add_reminder") { expect(s.about, s.say).toBeUndefined(); continue; } expect(title, s.say).toBeTruthy(); expect(s.about!.test(title!), `${s.say} → ${title}`).toBe(true); }
  });
  it("a week whose steps were all taken still has its text", async () => {
    const r = await told(["01111", "11111", "01111", "01111", "11111", "01111", "01111"], { reminders: ["الاستيقاظ", "أنام مبكرًا"], now: new Date("2027-01-01T10:00") }); expect(r.shown.some((s) => s.piece.type === "hadith" || s.piece.type === "verse")).toBe(true); expect(JSON.stringify(r.shown)).not.toContain("صحّني");
  });
});

describe("when it is offered", () => {
  const some = () => useNoorStore.setState({ prayerLog: weekLog("2026-12-24", ["", "", "11111", "", "", "", ""]) as never });
  it("on Friday, and on Saturday to whoever missed it; never to someone who recorded nothing", () => {
    expect(fridayDue(FRIDAY)).toBe(false); some(); expect(fridayDue(FRIDAY)).toBe(true); for (const day of ["2026-12-24", "2026-12-27", "2026-12-30"]) expect(fridayDue(new Date(`${day}T10:00`)), day).toBe(false);
    const sat = new Date("2026-12-26T09:00"); expect(fridayDue(sat)).toBe(true); sawFriday(FRIDAY); expect(fridayDue(FRIDAY)).toBe(true); expect(fridayDue(sat)).toBe(false); expect(fridayDue(new Date("2027-01-02T09:00"))).toBe(false);
  });
  it("can be turned off, and its reminder is one of their own that they can see and remove", async () => {
    some(); setFridayOn(false); expect(fridayOn()).toBe(false); expect(fridayDue(FRIDAY)).toBe(false); setFridayOn(true); expect(fridayDue(FRIDAY)).toBe(true);
    expect(fridayRings()).toBe(false); expect(await setFridayRings(true)).toBe(true); expect(await setFridayRings(true)).toBe(true); const mine = useNoorStore.getState().customReminders; expect(mine).toHaveLength(1); expect(mine[0]).toMatchObject({ title: "خاطرة الجمعة", repeat: "weekly", dayOfWeek: 5, atTimeOfDay: "10:00", enabled: true, deeplink: { route: "/ask?friday=1" } }); expect(fridayRings()).toBe(true);
    await setFridayRings(false); expect(useNoorStore.getState().customReminders).toHaveLength(0); shelf.granted = false; expect(await setFridayRings(true)).toBe(false); expect(useNoorStore.getState().customReminders).toHaveLength(0);
  });
});
