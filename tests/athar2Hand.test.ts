// @vitest-environment jsdom
import "fake-indexeddb/auto";
import fs from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addNote, changeNote, forgetAll, leaveOf, NOTES_MOST, readAbout, setLeave } from "@/athar2/about";
import { readDay } from "@/athar2/day";
import { type Deed, doIt, leadsTo, takeBack } from "@/athar2/hand";
import { findVoice } from "@/athar2/voices";
import type { ListenCatalog } from "@/lib/listen/catalog";
import { emptyBits } from "@/quran2/reading/khatma";
import { useQ2Store } from "@/quran2/store";
import { useNoorStore } from "@/store/noorStore";
import { type ActionName, ACTIONS, type Args, type RecordName, RECORDS } from "../supabase/functions/athar2/phone";

const player = vi.hoisted(() => { const p = { state: { current: null as null | { id: string; title: string; artist: string }, status: "idle", sleep: { mode: "off" } as object }, log: [] as string[] }; return p; });
vi.mock("@/lib/listen/player", () => ({
  getListenState: () => player.state,
  playTrack: (t: { id: string; title: string; artist: string }) => { player.state = { ...player.state, current: t, status: "playing" }; player.log.push(`play ${t.id}`); },
  pauseListen: () => { player.state = { ...player.state, status: "paused" }; player.log.push("pause"); },
  resumeListen: () => { player.state = { ...player.state, status: "playing" }; player.log.push("resume"); },
  stopListen: () => { player.state = { current: null, status: "idle", sleep: { mode: "off" } }; player.log.push("stop"); },
  setSleepTimer: (n: number) => { player.state = { ...player.state, sleep: n ? { mode: "time", minutes: n } : { mode: "off" } }; player.log.push(`sleep ${n}`); },
}));
const radio = vi.hoisted(() => ({ playing: false }));
vi.mock("@/lib/radioPlayer", () => ({ getRadioState: () => ({ playing: radio.playing, loading: false, stationIdx: 0, stations: [{ label: "راديو القرآن الكريم", url: "" }] }), playRadio: () => { radio.playing = true; }, stopRadio: () => { radio.playing = false; } }));
const leave = vi.hoisted(() => ({ notifications: true }));
vi.mock("@/lib/customReminderNotifications", () => ({ requestCustomReminderPermission: async () => leave.notifications }));
vi.mock("@/lib/reminders", () => ({ cancelPrayerFollowUp: async () => undefined }));
vi.stubGlobal("fetch", async (url: string) => new Response(fs.readFileSync(`public/${String(url).replace(/^.*?(?=data\/)/, "")}`)));
const catalog = JSON.parse(fs.readFileSync("public/data/listen/catalog.json", "utf8")) as ListenCatalog;

/** A Wednesday, a quarter past three in the afternoon. */
const now = new Date("2026-12-23T15:15:00"), timings = { Fajr: "05:15", Sunrise: "06:46", Dhuhr: "11:54", Asr: "14:42", Maghrib: "17:00", Isha: "18:24" }, world = { now, timings }, TODAY = "2026-12-23";
const noor = useNoorStore.getInitialState(), quran = useQ2Store.getInitialState();
const reminder = (id: string, title: string, more: object = {}) => ({ id, title, category: "custom", enabled: true, repeat: "daily", atTimeOfDay: "10:00", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", ...more });
beforeEach(() => {
  vi.useFakeTimers({ now, toFake: ["Date"] }); localStorage.clear(); forgetAll(); leave.notifications = true; radio.playing = false; player.log.length = 0; player.state = { current: null, status: "idle", sleep: { mode: "off" } };
  useNoorStore.setState({
    ...noor, lastIbadahResetISO: TODAY, lastCivilResetISO: TODAY, lastKnownFajrTime: "05:15", lastDailyResetISO: TODAY,
    prayerLog: { "2026-12-21": { Fajr: true, Dhuhr: true, Asr: true, Maghrib: true }, "2026-12-22": { Fajr: true, Dhuhr: true, Asr: true, Maghrib: true, Isha: true }, [TODAY]: { Fajr: true } },
    muhasabaGender: "male", muhasabaLog: { "2026-12-22|fajr": 3 }, quranDailyAyahs: { "2026-12-22": 40 }, quranStreak: 4, quranLastReadDate: "2026-12-22",
    khatmaStartISO: "2026-12-13", khatmaDays: 30, khatmaScheduleVersion: 2, khatmaDone: { "2026-12-13": true, "2026-12-14": true }, qadaaOwed: { "p:fajr": 12, "p:isha": 3 }, qadaaDone: { "p:fajr": 2 },
    wirdItems: { w1: { id: "w1", title: "الاستغفار", kind: "dhikr", unit: "مرة", target: 100, slot: "any", days: [], createdISO: "2026-12-01" }, w2: { id: "w2", title: "وجه من القرآن", kind: "quran", unit: "وجه", target: 2, slot: "fajr", days: [], createdISO: "2026-12-01" } }, wirdLog: { [`${TODAY}|w1`]: 40, [`${TODAY}|w2`]: 2 },
    sebhaSelected: "alhamdulillah", sebhaTarget: 33, sebhaCustom: { phrase: "سبحان الله العظيم", target: 100 },
    customReminders: [reminder("r1", "صلاة الضحى"), reminder("r2", "السحور", { repeat: "weekly", dayOfWeek: 1, atTimeOfDay: "04:00" }), reminder("r3", "السحور", { repeat: "weekly", dayOfWeek: 4, atTimeOfDay: "04:00" }), reminder("r4", "دواء الضغط", { enabled: false })],
    prefs: { ...noor.prefs, designMode: "ufuq", ufuqPalette: "day", fontScale: 1.05 },
  } as never);
  useQ2Store.setState({ ...quran, marks: { "2:255": { bookmark: true, at: 1 }, "18:10": { color: "gold", note: "ملاحظتي", at: 1 } }, khatma: { bits: emptyBits(), startedAt: new Date("2026-12-13T10:00:00").getTime(), goalDays: 30, finished: [] }, readLog: {}, lastRead: { s: 3, a: 7, at: 1 } });
  useQ2Store.getState().markRead(Array.from({ length: 300 }, (_, i) => i), "2026-12-22");
});
/** Everything the person has in the app, as plain data. */
const all = () => JSON.stringify([useNoorStore.getState(), useQ2Store.getState(), readAbout()], (k, v) => (k === "at" || k === "updatedAt" ? undefined : v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
/** The first field that differs, for reading a failure. */
const differ = (a: string, b: string): unknown => { const [x, y] = [JSON.parse(a), JSON.parse(b)] as Array<Array<Record<string, unknown>>>; return x!.flatMap((o, i) => Object.keys({ ...o, ...y![i] }).filter((k) => JSON.stringify(o[k]) !== JSON.stringify(y![i]![k])).map((k) => [k, JSON.stringify(o[k])?.slice(-120), JSON.stringify(y![i]![k])?.slice(-120)])); };
const act = (action: ActionName, args: Args = {}, w: object = world) => doIt("d", { action, args }, w);

const CHANGES: Array<[ActionName, Args, RegExp]> = [
  ["bookmark_ayah", { surah: 18, ayah: 20 }, /^وُضعت علامة على سورة الكهف، الآية ٢٠/], ["bookmark_ayah", { surah: 18, ayah: 10 }, /الآية ١٠/],
  ["log_pages", { pages: 12 }, /^سُجّلت ١٢ صفحة في ختمتك/], ["log_pages", { pages: 604 }, /^سُجّلت \S+ صفحة/], ["set_khatma", { in_days: 60 }, /ختمة في ٦٠ يوم/], ["set_khatma", { in_days: 7, starts: "tomorrow" }, /تبدأ غدًا/], ["finish_wird", {}, /ورد الختمة لليوم/],
  ["log_prayer", { prayer: "asr", how: "jamaa" }, /^سُجّلت صلاة العصر اليوم في جماعة/], ["log_prayer", { prayer: "isha", day: "2026-12-21" }, /العشاء يوم الاثنين/], ["log_prayer", { prayer: "fajr", how: "in_time" }, /الفجر اليوم في وقتها/], ["log_prayer", { prayer: "dhuhr", day: "2026-12-15" }, /الظهر/],
  ["log_qadaa", { prayer: "fajr", count: 3 }, /قضاء ٣ صلوات فجر/], ["owe_qadaa", { prayer: "asr", count: 2 }, /صلاتا عصر/], ["log_wird", { item: "الاستغفار", count: 60 }, /الاستغفار/], ["log_wird", { item: "استغفار" }, /الاستغفار/],
  ["open_sebha", { dhikr: "سبحان الله وبحمده", target: 100 }, /والهدف ١٠٠/], ["open_sebha", { dhikr: "الله أكبر", target: 33 }, /والهدف ٣٣/],
  ["add_reminder", { title: "صلاة الوتر", time: "22:30", days: ["daily"] }, /^سأذكّرك: صلاة الوتر/], ["add_reminder", { title: "صيام", time: "04:00", days: ["monday", "thursday"] }, /صيام/], ["add_reminder", { title: "أتصل بأمي", time: "09:00" }, /أتصل بأمي/], ["add_reminder", { title: "أذكار المساء", prayer: "maghrib", offset: -15 }, /أذكار المساء/],
  ["pause_reminder", { title: "الضحى" }, /أُوقف تذكير «صلاة الضحى»/], ["remove_reminder", { title: "السحور" }, /أُلغي تذكير «السحور»/],
  ["look", { mode: "night" }, /الليل/], ["text_size", { size: "bigger" }, /٪/], ["remember", { note: "أنا شافعي" }, /سأتذكّر: «أنا شافعي»/],
];
describe("every change", () => {
  it.each(CHANGES)("%s %o is told truly, and undone to the last letter", async (action, args, says) => {
    const before = all(), deed = await act(action, args);
    expect(deed).toMatchObject({ state: "done", says: expect.stringMatching(says) });
    expect(all()).not.toBe(before);
    // The way back survives closing the app: it is plain data.
    expect(takeBack(JSON.parse(JSON.stringify(deed)) as Deed)).toBeNull();
    expect(differ(before, all())).toEqual([]);
  });
  it("is tested here, or opens a page, or plays", () => {
    const tested = new Set(CHANGES.map(([a]) => a)), rest = Object.keys(ACTIONS).filter((a) => !tested.has(a as ActionName));
    expect(rest.sort()).toEqual(["continue_reading", "open_adhkar", "open_page", "open_section", "open_surah", "open_tafsir", "pause", "play_radio", "play_surah", "resume", "sleep_timer"]);
  });
  it("undoes only its own part when more was done after it", async () => {
    const first = await act("log_pages", { pages: 2 }), second = await act("log_pages", { pages: 3 }), read = () => useQ2Store.getState().readLog[TODAY] ?? 0, all5 = read();
    expect(takeBack(first)).toBeNull();
    expect(read()).toBeGreaterThan(0); expect(read()).toBeLessThan(all5); expect(useNoorStore.getState().quranStreak).toBe(5);
    expect(takeBack(second)).toBeNull();
    expect(read()).toBe(0);
  });
  it("counts pages told of in the khatma, its plan and the days in a row, and never in the leaderboard", async () => {
    const deed = await act("log_pages", { pages: 25 }), s = useNoorStore.getState();
    expect(s.quranDailyAyahs[TODAY] ?? 0).toBe(0); expect(s.quranStreak).toBe(5); expect(s.khatmaDone[TODAY]).toBe(true); expect(deed.note).toMatch(/المتصدرون/);
    takeBack(deed); expect(useNoorStore.getState().khatmaDone[TODAY]).toBeUndefined();
  });
  it("won't undo over something newer, and says so", async () => {
    const plan = await act("set_khatma", { in_days: 60 }); await act("set_khatma", { in_days: 90 });
    expect(takeBack(plan)).toMatch(/تغيّر هذا بعد ذلك/); expect(useNoorStore.getState().khatmaDays).toBe(90);
    const mark = await act("bookmark_ayah", { surah: 1, ayah: 1 }); useQ2Store.getState().setMark(1, 1, { bookmark: false });
    expect(takeBack(mark)).toMatch(/تغيّر/);
    expect(takeBack({ ...mark, state: "undone" })).toMatch(/لا شيء/);
  });
});

describe("what it will not do", () => {
  const quiet = async (action: ActionName, args: Args, why: RegExp, w?: object) => { const before = all(), deed = await act(action, args, w); expect(deed.says).toMatch(why); expect(deed.undo).toBeUndefined(); expect(all()).toBe(before); return deed; };
  it("records no prayer before its time, nor on a day to come", async () => {
    await quiet("log_prayer", { prayer: "isha" }, /لم يدخل وقت العشاء اليوم بعد/); await quiet("log_prayer", { prayer: "fajr", day: "tomorrow" }, /لم يأتِ بعد/); await quiet("log_prayer", { prayer: "fajr", day: "2026-09-01" }, /٣٠ يومًا/); await quiet("log_prayer", { prayer: "fajr" }, /مسجّلة من قبل/);
  });
  it("knows that after midnight the night's prayer is yesterday's", async () => {
    const deed = await act("log_prayer", { prayer: "isha" }, { now: new Date("2026-12-24T00:40:00"), timings });
    expect(deed.says).toMatch(/العشاء أمس/); expect(useNoorStore.getState().prayerLog[TODAY]).toEqual({ Fajr: true, Isha: true });
  });
  it("never guesses that someone is a man or a woman", async () => {
    for (const g of [null, "female"] as const) {
      useNoorStore.setState({ muhasabaGender: g });
      const deed = await act("log_prayer", { prayer: "asr", how: "jamaa" });
      expect(deed.says).not.toMatch(/جماعة/); expect(deed.note).toMatch(/المحاسبة/); expect(useNoorStore.getState().muhasabaLog[`${TODAY}|asr`]).toBeUndefined();
      takeBack(deed);
    }
  });
  it("touches no reminder when it is not sure which is meant", async () => {
    await quiet("remove_reminder", { title: "الدواء والضغط" }, /لا تذكير باسم/);
    useNoorStore.setState((s) => ({ customReminders: [...s.customReminders, reminder("r5", "صلاة الضحى والوتر") as never] }));
    await quiet("remove_reminder", { title: "الضحى" }, /أكثر من تذكير/); await quiet("pause_reminder", { title: "دواء الضغط" }, /متوقف من قبل/);
  });
  it("adds no reminder twice, nor for an hour that has passed today, and says when notifications are off", async () => {
    await quiet("add_reminder", { title: "صلاة الضحى", time: "10:00", days: ["daily"] }, /من قبل/); await quiet("add_reminder", { title: "درس", time: "09:00", day: "today" }, /مضت/);
    leave.notifications = false;
    expect((await act("add_reminder", { title: "درس", time: "09:00" })).note).toMatch(/الإشعارات مقفلة/);
    // Nine in the morning has passed: it is tomorrow's.
    expect(useNoorStore.getState().customReminders[0]).toMatchObject({ repeat: "once", startDate: "2026-12-24", atTimeOfDay: "09:00" });
  });
  it("logs no wird that is not theirs, and finishes no plan that is not there", async () => {
    await quiet("log_wird", { item: "صلاة التسابيح" }, /ليس في وِردك/);
    useNoorStore.setState({ khatmaStartISO: null, khatmaDays: null });
    await quiet("finish_wird", {}, /لا خطة/); await quiet("open_surah", { surah: 1, ayah: 9 }, /٧ آيات فقط/); await quiet("bookmark_ayah", { surah: 112, ayah: 9 }, /٤ آيات فقط/);
  });
});

describe("listening", () => {
  it("plays the reciter that was asked for, and the undo gives back what was playing", async () => {
    const first = await act("play_surah", { surah: 36, reciter: "عبد الباسط" }), track = player.state.current!;
    expect(first).toMatchObject({ state: "done", says: "سورة يس بصوت عبدالباسط عبدالصمد", live: "surah" });
    const second = await act("play_surah", { surah: 18, reciter: "المنشاوي" });
    expect(second.says).toBe("سورة الكهف بصوت محمد صديق المنشاوي");
    takeBack(second); expect(player.state.current).toEqual(track);
    takeBack(first); expect(player.state.current).toBeNull();
    expect((await act("play_surah", { surah: 18 })).says).toBe("سورة الكهف بصوت مشاري العفاسي");
    expect(await act("play_surah", { surah: 18, reciter: "أم كلثوم" })).toMatchObject({ state: "failed", says: "لا قارئ في أثر باسم «أم كلثوم»." });
  });
  it("finds a reciter by the name people call him", () => {
    const who = (s: string) => findVoice(catalog, s)?.reciter.n ?? null;
    expect(["المنشاوي", "الشيخ الحصري", "عبد الباسط", "عبد الباسط عبد الصمد", "العفاسي", "الغامدي", "الدوسري", "السديس", "abdul basit", "Mishary Alafasy", "minshawi", "مصطفى اسماعيل", "جميل", "ال", "علي"].map(who)).toEqual([
      "محمد صديق المنشاوي", "محمود خليل الحصري", "عبدالباسط عبدالصمد", "عبدالباسط عبدالصمد", "مشاري العفاسي", "سعد الغامدي", "ياسر الدوسري", "عبدالرحمن السديس", "عبدالباسط عبدالصمد", "مشاري العفاسي", "محمد صديق المنشاوي", "مصطفى إسماعيل", null, null, expect.anything()]);
  });
  it("pauses, goes on, and sleeps, and says when nothing is playing", async () => {
    expect((await act("pause")).says).toMatch(/لا شيء يعمل/); expect((await act("sleep_timer", { minutes: 20 })).state).toBe("failed");
    await act("play_surah", { surah: 1 });
    const sleep = await act("sleep_timer", { minutes: 20 }); expect(player.state.sleep).toEqual({ mode: "time", minutes: 20 }); takeBack(sleep); expect(player.state.sleep).toEqual({ mode: "off" });
    const pause = await act("pause"); expect(player.state.status).toBe("paused"); takeBack(pause); expect(player.state.status).toBe("playing");
    await act("pause"); expect((await act("resume")).says).toMatch(/سورة الفاتحة/);
    const r = await act("play_radio"); expect(radio.playing).toBe(true); takeBack(r); expect(radio.playing).toBe(false);
  });
});

describe("opening", () => {
  it("leads somewhere in the app, and changes nothing", async () => {
    const before = all(), to = async (a: ActionName, args: Args = {}) => leadsTo(await act(a, args));
    expect(await Promise.all([to("open_surah", { surah: 67 }), to("open_surah", { surah: 2, ayah: 255 }), to("open_page", { page: 300 }), to("open_tafsir", { surah: 2, ayah: 255 }), to("open_adhkar", { group: "morning" }), to("open_section", { section: "qibla" }), to("open_section", { section: "data" }), to("continue_reading"), to("open_sebha")])).toEqual(["/quran/read/67", "/quran/read/2?a=255", "/quran/page/300", "/quran/tafsir/2/255", "/c/morning", "/qibla", "/settings/data", "/quran/read/3?a=7", "/sebha"]);
    expect(all()).toBe(before);
  });
});

describe("the person's day", () => {
  it("is told in a card and in one line, and the line holds nothing the card does not", async () => {
    const cards = await readDay(Object.keys(RECORDS) as RecordName[], world), of = Object.fromEntries(cards.map((c) => [c.record, c]));
    expect(of.prayers!.line).toBe("صلواتي في آخر ٧ أيام كما سجّلتها في أثر: سُجّل منها ١٠ من ١٣. لم تُسجَّل ٣: عشاء الاثنين، ظهر اليوم، عصر اليوم. وفي ٤ من الأيام لم أسجّل شيئًا، فلا تُحسب.");
    expect(of.khatma!.line).toMatch(/قرأت \S+ صفحة من ٦٠٤، وبقي \S+\. بقي من أيام الخطة ٢٠، فاللازم \S+ صفحة كل يوم، والختمة الآن متأخرة عنها\. ولم أقرأ اليوم بعد\./);
    expect(of.wird!.line).toBe("وردي اليوم في أثر: أتممت ١ من ٢. بقي: الاستغفار (٤٠ من ١٠٠).");
    expect(of.qadaa!.line).toBe("القضاء في أثر: بقي عليّ ١٣ من الصلوات (الفجر ١٠، العشاء ٣)، وقضيت ٢.");
    expect(of.reminders!.line).toMatch(/صلاة الضحى \(كل يوم، ١٠:٠٠ ص\)، السحور \(كل اثنين، ٤:٠٠ ص\)/);
    expect(of.reminders!.line).not.toMatch(/الضغط/);
    expect(of.times!.rows[0]).toEqual(["القادمة", "المغرب بعد ساعة و٤٥ دقيقة"]);
    for (const c of cards) { expect(c.line.length, c.record).toBeLessThan(900); expect(c.line, c.record).not.toMatch(/[0-9\u2066-\u2069]|undefined|NaN/); }
  });
  it("counts a plan's days from the plan's own first day, however old the khatma is", async () => {
    useQ2Store.setState((q) => ({ khatma: { ...q.khatma, startedAt: new Date("2026-06-01T10:00:00").getTime() } }));
    await act("set_khatma", { in_days: 30 });
    expect((await readDay(["khatma"], world))[0]!.line).toMatch(/بقي من أيام الخطة ٣٠، فاللازم ١٩ صفحة كل يوم، والختمة الآن على الخطة/);
  });
  it("says plainly when there is nothing", async () => {
    useNoorStore.setState({ prayerLog: {}, wirdItems: {}, wirdLog: {}, qadaaOwed: {}, qadaaDone: {}, customReminders: [] });
    const cards = await readDay(["prayers", "wird", "qadaa", "reminders", "times"], { now });
    for (const c of cards) expect(c.rows).toHaveLength(1);
    expect(cards.map((c) => c.line).join(" ")).toMatch(/لم أسجّل منها شيئًا[\s\S]*لا شيء مطلوب[\s\S]*لم أكتب قضاءً[\s\S]*لا شيء[\s\S]*لم تصل/);
  });
});

describe("what it knows about the person", () => {
  it("is only what they asked, up to a dozen things, and can be changed and wiped", () => {
    expect(addNote("  أنا   شافعي ")!.text).toBe("أنا شافعي"); expect(addNote("أنا شافعيّ")).toBeNull();
    changeNote(readAbout().notes[0]!.id, "أنا مالكي"); expect(readAbout().notes[0]!.text).toBe("أنا مالكي");
    for (let i = 0; i < 20; i++) addNote(`ملاحظة ${i}`);
    expect(readAbout().notes).toHaveLength(NOTES_MOST);
    setLeave("prayers", "always"); setLeave("qadaa", "never"); expect([leaveOf("prayers"), leaveOf("qadaa"), leaveOf("khatma")]).toEqual(["always", "never", "ask"]); setLeave("prayers", "ask"); expect(leaveOf("prayers")).toBe("ask");
    forgetAll(); expect(readAbout()).toEqual({ notes: [], leave: {}, school: null }); expect(Object.keys(localStorage).filter((k) => k.startsWith("athar2_about"))).toEqual([]);
    localStorage.setItem("athar2_about_v1", "{broken"); expect(readAbout()).toEqual({ notes: [], leave: {}, school: null });
  });
});
