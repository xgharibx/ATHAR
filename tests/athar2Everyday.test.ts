// @vitest-environment jsdom
import "fake-indexeddb/auto";
import fs from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readDay } from "@/athar2/day";
import { type Deed, doIt, takeBack } from "@/athar2/hand";
import { understand, wayToSay, type World } from "@/athar2/understand";
import { nextOccurrences } from "@/lib/reminderRecurrence";
import { emptyBits } from "@/quran2/reading/khatma";
import { useQ2Store } from "@/quran2/store";
import { useNoorStore } from "@/store/noorStore";
import { fold } from "../supabase/functions/athar2/words";

/**
 * What people really say, followed to the end: from their words, through the
 * hand, to the app's own clock, which tells the day and the hour it will come.
 */
vi.mock("@/lib/customReminderNotifications", () => ({ requestCustomReminderPermission: async () => true }));
vi.mock("@/lib/reminders", () => ({ cancelPrayerFollowUp: async () => undefined }));
vi.stubGlobal("fetch", async (url: string) => new Response(fs.readFileSync(`public/${String(url).replace(/^.*?(?=data\/)/, "")}`)));

/** A Wednesday, ten past two in the afternoon. */
const now = new Date("2026-12-23T14:10:00"), timings = { Fajr: "05:15", Sunrise: "06:46", Dhuhr: "11:54", Asr: "14:42", Maghrib: "17:00", Isha: "18:24" };
const world = (more: Partial<World> = {}): World => ({ reciter: () => true, wird: [], reminders: useNoorStore.getState().customReminders.map((r) => r.title), playing: false, paused: false, now, ...more });
const noor = useNoorStore.getInitialState(), quran = useQ2Store.getInitialState();
beforeEach(() => {
  vi.useFakeTimers({ now, toFake: ["Date"] }); localStorage.clear();
  useNoorStore.setState({ ...noor, lastIbadahResetISO: "2026-12-23", lastCivilResetISO: "2026-12-23", lastDailyResetISO: "2026-12-23", lastKnownFajrTime: "05:15", customReminders: [] } as never);
  useQ2Store.setState({ ...quran, khatma: { bits: emptyBits(), startedAt: new Date("2026-06-01T10:00:00").getTime(), goalDays: null, finished: [] }, readLog: {} });
});
const stamp = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
/** Says it, taps the numbered choices it is offered, and does what it asks for. */
async function say(text: string, ...taps: number[]): Promise<{ asked: string[]; deed: Deed | null }> {
  const asked: string[] = [];
  let heard = understand(text, world());
  while (heard && "ask" in heard) { asked.push(heard.ask); const tap = taps.shift(); if (tap === undefined) return { asked, deed: null }; heard = understand(heard.options[tap]!, world()); }
  if (!heard || !("do" in heard)) return { asked, deed: null };
  let deed: Deed | null = null;
  for (const order of heard.do) deed = await doIt("d", order, { now, timings });
  return { asked, deed };
}
/** When the app will really remind them, by its own clock: the first two times. */
const comes = (): string => useNoorStore.getState().customReminders.flatMap((r) => nextOccurrences(r, { now, count: 2, prayerTimes: timings })).sort((a, b) => +a - +b).slice(0, 2).map(stamp).join(", ");
const titles = (): string => [...new Set(useNoorStore.getState().customReminders.map((r) => r.title))].join(" + ");

describe("a reminder comes when they said", () => {
  it.each<[said: string, comes: string, title: string, ...taps: number[]]>([
    // One day
    ["ذكرني أتصل بأمي بكرة الساعة ٥ العصر", "2026-12-24 17:00", "أتصل بأمي"], ["ذكرني بكرة في الساعة ٥ العصر أتصل بأمي", "2026-12-24 17:00", "أتصل بأمي"], ["ذكرني النهارده ٥ ونص العصر أنزل", "2026-12-23 17:30", "أنزل"], ["نبهني الساعة ٥ الفجر", "2026-12-24 05:00", "تذكير"],
    ["ذكرني بعد بكرة الساعة ٦ المغرب أزور خالتي", "2026-12-25 18:00", "أزور خالتي"], ["ذكرني بعد يومين الساعة ٦ مساء أزور خالتي", "2026-12-25 18:00", "أزور خالتي"], ["ذكرني بعد ٣ أيام الساعة ٦ مساء أزور خالتي", "2026-12-26 18:00", "أزور خالتي"],
    ["ذكرني بعد أسبوع الساعة ٦ مساء أزور خالتي", "2026-12-30 18:00", "أزور خالتي"], ["ذكرني بعد شهر الساعة ٦ مساء أزور خالتي", "2027-01-23 18:00", "أزور خالتي"],
    // A day of the week, once
    ["ذكرني يوم الجمعة الساعة ٩ الصبح أقرأ الكهف", "2026-12-25 09:00", "أقرأ الكهف"], ["ذكرني الجمعة الساعة ٩ الصبح أقرأ الكهف", "2026-12-25 09:00", "أقرأ الكهف"], ["ذكّرني بقراءة الكهف يوم الجمعة القادم الساعة التاسعة صباحًا", "2026-12-25 09:00", "قراءة الكهف"], ["ذكرني أزور عمتي الخميس الجاي الساعة ٧ مساء", "2026-12-24 19:00", "أزور عمتي"],
    ["ذكرني يوم الأربعاء الساعة ٨ مساء عندي موعد", "2026-12-23 20:00", "عندي موعد"], ["ذكرني يوم الأربعاء الساعة ١٠ الصبح عندي موعد", "2026-12-30 10:00", "عندي موعد"], ["remind me on friday at 9 am to read al kahf", "2026-12-25 09:00", "read al kahf"],
    // A date
    ["ذكرني يوم ١٥ يناير الساعة ٥ العصر أجدد البطاقة", "2027-01-15 17:00", "أجدد البطاقة"], ["ذكرني أجدد البطاقة ١٥ يناير ٢٠٢٧ الساعة ٥ العصر", "2027-01-15 17:00", "أجدد البطاقة"], ["ذكرني يوم ١٥/١ الساعة ٥ العصر أجدد البطاقة", "2027-01-15 17:00", "أجدد البطاقة"], ["ذكرني ١٥/١/٢٠٢٧ الساعة ٥ العصر أجدد البطاقة", "2027-01-15 17:00", "أجدد البطاقة"],
    ["ذكرني يوم ٢٨ الساعة ٩ الصبح أدفع الإيجار", "2026-12-28 09:00", "أدفع الإيجار"], ["ذكرني يوم ٥ من الشهر القادم الساعة ٩ الصبح أدفع الإيجار", "2027-01-05 09:00", "أدفع الإيجار"], ["ذكرني يوم ٣١ ديسمبر الساعة ٩ مساء أراجع السنة", "2026-12-31 21:00", "أراجع السنة"],
    // From now
    ["ذكرني أطفي الفرن بعد ٢٠ دقيقة", "2026-12-23 14:30", "أطفي الفرن"], ["ذكرني بعد نص ساعة أطلع الأكل", "2026-12-23 14:40", "أطلع الأكل"], ["ذكرني بعد ساعة ونص أطلع الأكل", "2026-12-23 15:40", "أطلع الأكل"], ["ذكرني بعد ساعة إلا ربع أطلع الأكل", "2026-12-23 14:55", "أطلع الأكل"], ["ذكرني بعد ساعة وعشر دقايق أطلع الأكل", "2026-12-23 15:20", "أطلع الأكل"], ["ذكرني بعد ساعتين", "2026-12-23 16:10", "تذكير"], ["ذكرني بعد ٣٠ ساعة أتصل بالمطار", "2026-12-24 20:10", "أتصل بالمطار"],
    // By a prayer: asked first whether it is once or every day
    ["ذكرني بعد المغرب أتصل بأمي", "2026-12-23 17:20", "أتصل بأمي", 0], ["ذكرني بعد المغرب أتصل بأمي", "2026-12-23 17:20, 2026-12-24 17:20", "أتصل بأمي", 1], ["ذكرني بالوتر بعد العشاء بساعة", "2026-12-23 19:24, 2026-12-24 19:24", "الوتر", 1], ["ذكرني قبل الظهر بربع ساعة أتوضا", "2026-12-24 11:39", "أتوضا", 0],
    ["ذكرني بكرة المغرب أتصل بأمي", "2026-12-24 17:00", "أتصل بأمي"], ["ذكرني بعد المغرب بكرة أتصل بأمي", "2026-12-24 17:20", "أتصل بأمي"], ["remind me tomorrow after maghrib to call mom", "2026-12-24 17:20", "call mom"], ["ذكرني يوم الجمعة بعد العصر أزور جدي", "2026-12-25 15:02", "أزور جدي"],
    ["ذكرني كل يوم قبل المغرب بربع ساعة أقرأ أذكار المساء", "2026-12-23 16:45, 2026-12-24 16:45", "أقرأ أذكار المساء"], ["ذكرني كل يوم قبل المغرب ربع ساعة أقرأ أذكار المساء", "2026-12-23 16:45, 2026-12-24 16:45", "أقرأ أذكار المساء"], ["ذكرني كل يوم ربع ساعة قبل المغرب أقرأ أذكار المساء", "2026-12-23 16:45, 2026-12-24 16:45", "أقرأ أذكار المساء"], ["ذكرني كل يوم قبل المغرب ب ١٥ دقيقة أقرأ أذكار المساء", "2026-12-23 16:45, 2026-12-24 16:45", "أقرأ أذكار المساء"],
    ["ذكرني كل يوم بعد الفجر أقرأ وردي", "2026-12-24 05:35, 2026-12-25 05:35", "أقرأ وردي"], ["ذكرني كل يوم المغرب أدعو", "2026-12-23 17:00, 2026-12-24 17:00", "أدعو"], ["ذكرني قبل الفجر بساعتين كل يوم أتسحر", "2026-12-24 03:15, 2026-12-25 03:15", "أتسحر"], ["remind me 15 minutes before asr every day to make wudu", "2026-12-23 14:27, 2026-12-24 14:27", "make wudu"],
    // Every day, and on days of the week
    ["ذكّرني بالضحى كل يوم الساعة ٩ صباحًا", "2026-12-24 09:00, 2026-12-25 09:00", "الضحى"], ["ذكرني كل صباح الساعة ٧ أقرأ الأذكار", "2026-12-24 07:00, 2026-12-25 07:00", "أقرأ الأذكار"], ["ذكرني كل ليلة الساعة ١٠ أقرأ الملك", "2026-12-23 22:00, 2026-12-24 22:00", "أقرأ الملك"], ["ذكرني كل ليلة الساعة ١٢ أنام", "2026-12-24 00:00, 2026-12-25 00:00", "أنام"], ["ذكرني كل ليلة الساعة ٢ أصلي التهجد", "2026-12-24 02:00, 2026-12-25 02:00", "أصلي التهجد"],
    ["ذكرني كل جمعة الساعة ٩ الصبح أقرأ الكهف", "2026-12-25 09:00, 2027-01-01 09:00", "أقرأ الكهف"], ["ذكرني كل اثنين وخميس الساعة ٤ الفجر بالسحور", "2026-12-24 04:00, 2026-12-28 04:00", "السحور"], ["ذكرني يوم الاثنين ويوم الخميس الساعة ٤ الفجر بالسحور", "2026-12-24 04:00, 2026-12-28 04:00", "السحور"], ["remind me every friday at 9 am to read al kahf", "2026-12-25 09:00, 2027-01-01 09:00", "read al kahf"], ["remind me on mondays at 5 am to fast", "2026-12-28 05:00, 2027-01-04 05:00", "fast"],
    // Asked for what is missing
    ["ذكرني بكرة الصبح أكلم المدير", "2026-12-24 09:00", "أكلم المدير", 2], ["ذكرني النهارده بالليل أراجع مع ابني", "2026-12-23 20:00", "أراجع مع ابني", 1], ["ذكرني ٥ ونص أنزل", "2026-12-23 17:30", "أنزل", 1], ["ذكرني أتصل بأمي بكرة الساعة ٥", "2026-12-24 17:00", "أتصل بأمي", 1], ["ذكرني بصيام القضاء كل خميس", "2026-12-24 05:00, 2026-12-31 05:00", "صيام القضاء", 0],
    // A name keeps its own words, even those that sound like a time
    ["ذكرني النهارده الساعة ٩ مساء عندي امتحان بكرة", "2026-12-23 21:00", "عندي امتحان بكرة"], ["ذكرني بكرة الساعة ٩ مساء أدفع ٥٠٠ جنيه", "2026-12-24 21:00", "أدفع ٥٠٠ جنيه"], ["ذكرني أمشي ٣٠ دقيقة كل يوم الساعة ٧ الصبح", "2026-12-24 07:00, 2026-12-25 07:00", "أمشي ٣٠ دقيقة"], ["ذكرني بصلاة الجمعة كل جمعة الساعة ١١ الصبح", "2026-12-25 11:00, 2027-01-01 11:00", "صلاة الجمعة"],
    ["ذكرني أصلي الصبح كل يوم الساعة ٥", "2026-12-24 05:00, 2026-12-25 05:00", "أصلي الصبح"], ["ذكرني أشتري ٥ ونص كيلو لحمة بكرة الساعة ٥ العصر", "2026-12-24 17:00", "أشتري ٥ ونص كيلو لحمة"], ["ذكرني أشتري عيش و٣ كيلو رز بكرة الساعة ٥ العصر", "2026-12-24 17:00", "أشتري عيش و٣ كيلو رز"], ["ذكرني بميعاد الدكتور بكرة الساعة ٥ العصر", "2026-12-24 17:00", "ميعاد الدكتور"],
    // Half a pill is not the first of February, and medicine is asked about: once, or every day?
    ["ذكرني آخد ١/٢ حبة بكرة الساعة ٨ الصبح", "2026-12-24 08:00", "آخد ١/٢ حبة"], ["ذكرني آخد ١/٢ حبة كل يوم الساعة ٨ الصبح", "2026-12-24 08:00, 2026-12-25 08:00", "آخد ١/٢ حبة"], ["ذكرني أدفع ١٢.٥ جنيه بكرة الساعة ٥ العصر", "2026-12-24 17:00", "أدفع ١٢.٥ جنيه"], ["ذكرني يوم ١/٢ الساعة ٥ العصر أجدد البطاقة", "2027-02-01 17:00", "أجدد البطاقة"], ["ذكرني 15-1-2027 الساعة ٥ العصر أجدد البطاقة", "2027-01-15 17:00", "أجدد البطاقة"],
    ["ذكرني آخد الدوا الساعة ٨ الصبح", "2026-12-24 08:00, 2026-12-25 08:00", "آخد الدوا", 1], ["ذكرني آخد الدوا الساعة ٨ الصبح", "2026-12-24 08:00", "آخد الدوا", 0], ["ذكرني آخد الدوا الساعة ٨", "2026-12-23 20:00, 2026-12-24 20:00", "آخد الدوا", 1, 1], ["ذكرني بأذكار الصباح الساعة ٧", "2026-12-24 07:00, 2026-12-25 07:00", "أذكار الصباح", 1], ["ذكرني آخد الدوا بعد ساعتين", "2026-12-23 16:10", "آخد الدوا"], ["ذكرني أتصل بأمي الساعة ٥ العصر", "2026-12-23 17:00", "أتصل بأمي"],
    ["ذكرني بأذكار الصباح والمساء كل يوم الساعة ٧ الصبح", "2026-12-24 07:00, 2026-12-25 07:00", "أذكار الصباح والمساء"], ["ذكرني أكلم أحمد ووالدي بكرة الساعة ٥ العصر", "2026-12-24 17:00", "أكلم أحمد ووالدي"], ["ذكرني أكلم واحد صاحبي بكرة الساعة ٥ العصر", "2026-12-24 17:00", "أكلم واحد صاحبي"], ["ذكرني آخد نص حبة كل يوم الساعة ٨ الصبح", "2026-12-24 08:00, 2026-12-25 08:00", "آخد نص حبة"], ["ذكرني الساعة ٩ مساء أقرأ الملك بعد العشاء", "2026-12-23 21:00", "أقرأ الملك بعد العشاء"],
    ["ذكرني كل أحد وأربعاء الساعة ٩ مساء بصيام الاثنين والخميس", "2026-12-23 21:00, 2026-12-27 21:00", "صيام الاثنين والخميس"],
  ])("«%s» comes %s", async (said, when, title, ...taps) => {
    const { asked, deed } = await say(said, ...taps);
    expect(asked.length).toBe(taps.length);
    expect(deed).toMatchObject({ state: "done", says: `سأذكّرك: ${title}.` });
    expect([comes(), titles()]).toEqual([when, title]);
    expect(takeBack(JSON.parse(JSON.stringify(deed)) as Deed)).toBeNull();
    expect(useNoorStore.getState().customReminders).toEqual([]);
  });

  it.each<[said: string, title: string, ...comes: string[]]>([
    // Medicine, twice a day and three times: an hour that is lost is a dose that is missed.
    ["ذكرني آخد الدوا كل يوم الساعة ٨ الصبح و٨ بالليل", "آخد الدوا", "2026-12-23 20:00", "2026-12-24 08:00"], ["ذكرني بالدوا كل يوم الساعة ٨ صباحا و ٨ مساء", "الدوا", "2026-12-23 20:00", "2026-12-24 08:00"], ["ذكرني آخد الدوا كل يوم الساعة ٨ و ١٠ الصبح", "آخد الدوا", "2026-12-24 08:00", "2026-12-24 10:00"],
    ["ذكرني آخد الدوا كل يوم الساعة ٨ الصبح والساعة ٢ ونص الظهر والساعة ٨ بالليل", "آخد الدوا", "2026-12-23 14:30", "2026-12-23 20:00", "2026-12-24 08:00"], ["remind me every day at 8 am and 8 pm to take my medicine", "take my medicine", "2026-12-23 20:00", "2026-12-24 08:00"],
    ["ذكرني آخد الدوا بعد الفجر وبعد المغرب كل يوم", "آخد الدوا", "2026-12-23 17:20", "2026-12-24 05:35"], ["ذكرني آخد الدوا كل يوم بعد الفجر والمغرب", "آخد الدوا", "2026-12-23 17:20", "2026-12-24 05:35"], ["ذكرني كل يوم قبل العصر بربع ساعة وقبل العشاء بربع ساعة أتوضا", "أتوضا", "2026-12-23 14:27", "2026-12-23 18:09"],
  ])("«%s» keeps every hour", async (said, title, ...first) => {
    await say(said);
    const all = useNoorStore.getState().customReminders;
    expect(new Set(all.map((r) => r.title))).toEqual(new Set([title]));
    expect(all.map((r) => stamp(nextOccurrences(r, { now, count: 1, prayerTimes: timings })[0]!)).sort()).toEqual(first);
  });

  it("keeps the name, the day and the hour, in whatever order they are said", () => {
    const names: Array<[string, string?]> = [["أتصل بأمي"], ["أشتري عيش ولبن"], ["آخد الدوا"], ["أقرأ سورة الكهف"], ["أدفع ٥٠٠ جنيه"], ["أكلم أحمد ووالدي"], ["أصلي الضحى"], ["بالسحور", "السحور"], ["اجتماع الشغل"], ["أراجع ٣ صفحات"]];
    const when: Array<[string, object]> = [["بكرة", { day: "tomorrow" }], ["النهارده", { day: "today" }], ["بعد بكرة", { day: "2026-12-25" }], ["يوم الجمعة", { day: "2026-12-25" }], ["يوم الأحد القادم", { day: "2026-12-27" }], ["بعد ٣ أيام", { day: "2026-12-26" }], ["بعد أسبوع", { day: "2026-12-30" }], ["يوم ٢٨", { day: "2026-12-28" }], ["يوم ١٥ يناير", { day: "2027-01-15" }], ["يوم ٢٠/٢", { day: "2027-02-20" }],
      ["كل يوم", { days: ["daily"] }], ["يوميًا", { days: ["daily"] }], ["كل جمعة", { days: ["friday"] }], ["كل اثنين وخميس", { days: ["monday", "thursday"] }]];
    const hours: Array<[string, string]> = [["الساعة ٩ الصبح", "09:00"], ["الساعة ٥ العصر", "17:00"], ["الساعة ٨ ونص بالليل", "20:30"], ["الساعة ١٠:١٥ صباحًا", "10:15"], ["٧ مساءً", "19:00"], ["الساعة التاسعة مساءً", "21:00"], ["الساعة ١٧:٣٠", "17:30"], ["الساعة ١٢ الظهر", "12:00"], ["الساعة ٣ إلا ربع العصر", "14:45"], ["الساعة ٤ بعد الظهر", "16:00"]];
    const wrong: string[] = [];
    let said = 0;
    for (const [name, title = name] of names) for (const [on, days] of when) for (const [at, time] of hours) for (const order of [[name, on, at], [on, at, name], [at, on, name], [on, name, at], [at, name, on]]) {
      const text = `ذكرني ${order.join(" ")}`, heard = understand(text, world());
      said++;
      if (JSON.stringify(heard) !== JSON.stringify({ do: [{ action: "add_reminder", args: { title, time, ...days } }] })) wrong.push(`${text} → ${JSON.stringify(heard)?.slice(0, 150)}`);
    }
    expect(said).toBe(7_000);
    expect([wrong.length, wrong.slice(0, 12)]).toEqual([0, []]);
  });

  it("says on its card when it comes, and whether it comes again", async () => {
    // Without the marks that only hold an hour together on the screen.
    const rows = async (text: string, ...taps: number[]) => (await say(text, ...taps)).deed?.rows?.map((r) => r.map((x) => x.replace(/[\u2066-\u2069]/g, "").replace(/\u00A0/g, " ")));
    expect(await rows("ذكرني بعد المغرب أتصل بأمي", 0)).toEqual([["الموعد", "اليوم، ٥:٢٠ م (بعد المغرب بـ٢٠ دقيقة)"]]);
    expect(await rows("ذكرني بعد المغرب أقرأ وردي", 1)).toEqual([["الموعد", "كل يوم، بعد المغرب بـ٢٠ دقيقة"], ["أول مرة", "اليوم، ٥:٢٠ م"]]);
    expect(await rows("ذكرني يوم ١٥ يناير الساعة ٥ العصر أجدد البطاقة")).toEqual([["الموعد", "الجمعة ١٥ يناير، ٥:٠٠ م"]]);
    expect(await rows("ذكرني كل اثنين وخميس الساعة ٤ الفجر بالسحور")).toEqual([["الموعد", "كل اثنين وخميس، ٤:٠٠ ص"], ["أول مرة", "غدًا"]]);
  });

  it("promises nothing for a time that has passed, or that it can't read", async () => {
    for (const [said, why] of [["ذكرني بعد صلاة الظهر النهارده أكلم أحمد", /مضت/], ["ذكرني النهارده الساعة ٩ الصبح أكلم أحمد", /مضت/]] as const) expect((await say(said)).deed, said).toMatchObject({ state: "failed", says: expect.stringMatching(why) });
    for (const [args, why] of [[{ title: "درس", time: "09:00", day: "yesterday" }, /مضى/], [{ title: "درس", time: "09:00", day: "2026-02-31" }, /هذا اليوم مضى|لم أفهم/], [{ title: "درس", time: "09:00", day: "2027-02-31" }, /لم أفهم/]] as const) expect(await doIt("d", { action: "add_reminder", args }, { now, timings }), args.day).toMatchObject({ state: "failed", says: expect.stringMatching(why) });
    expect(await doIt("d", { action: "add_reminder", args: { title: "درس", prayer: "maghrib" } }, { now })).toMatchObject({ state: "failed", says: expect.stringMatching(/مواقيت الصلاة/) });
    expect(useNoorStore.getState().customReminders).toEqual([]);
  });

  it.each([
    "ذكرني آخر الشهر الساعة ٥ العصر أدفع الإيجار", "ذكرني أول رمضان الساعة ٩ مساء أختم", "ذكرني يوم ١٥ رمضان الساعة ٩ مساء أتصدق", "ذكرني كل ساعة أشرب مية", "ذكرني كل ٣ أيام الساعة ٩ الصبح أسقي الزرع", "ذكرني ٣ مرات في اليوم أستغفر", "ذكرني كل يوم بعد كل صلاة أسبح",
    "ذكرني كل يوم لمدة أسبوع الساعة ٩ مساء أقرأ", "ذكرني من الأحد للخميس الساعة ٧ الصبح أصحى", "ذكرني من يوم الأحد ليوم الخميس الساعة ٧ الصبح أصحى", "ذكرني كل يوم ما عدا الجمعة الساعة ٧ الصبح أصحى", "ذكرني كل ليلة جمعة الساعة ٩ مساء أصلي على النبي", "ذكرني ليلة الجمعة الساعة ٩ مساء أقرأ الكهف",
    "ذكرني بصلاة الجمعة الساعة ١١ الصبح", "ذكرني بصيام الاثنين والخميس الساعة ٤ الفجر", "ذكرني الأسبوع الجاي الساعة ٥ العصر أزور عمي", "ذكرني بعد ساعة من الفجر أقرأ", "ذكرني من بكرة كل يوم الساعة ٩ الصبح أقرأ", "ذكرني كل يوم بعد الشروق بربع ساعة أصلي الضحى", "ذكرني قبل الفجر بأربع ساعات كل يوم أصحى",
    "ذكرني كل شهر يوم ١ الساعة ٩ الصبح أدفع الإيجار", "ذكرني يوم ٣٠ فبراير الساعة ٩ الصبح أصحى", "ذكرني بكرة من الساعة ٥ العصر إلى الساعة ٧ المغرب", "ذكرني بكرة من ٥ ل ٧ العصر أذاكر", "ذكرني ١/٢ الساعة ٥ العصر أجدد البطاقة", "ذكرني آخد الدوا الساعة ٨ و٢ و٨", "ذكرني آخد الدوا كل يوم الساعة ٨ و٢",
    // A second time that can't be kept here takes the whole request to Athar: it is never dropped.
    "ذكرني آخد الدوا بكرة وبعد بكرة الساعة ٥ العصر", "ذكرني بالدوا الصبح وبالليل كل يوم", "ذكرني كل جمعة الساعة ٩ الصبح والسبت", "ذكرني آخد الدوا كل يوم الساعة ٨ الصبح وقبل النوم", "ذكرني آخد الدوا كل يوم الساعة ٨ الصبح وبعد العشاء", "ذكرني آخد الدوا يوم الأحد الساعة ٨ الصبح ويوم التلات الساعة ٩ الصبح",
    "ذكرني آخد الدوا كل ١٢ ساعة", "ذكرني آخد الدوا كل يوم الساعة ٨ الصبح ٢ الظهر ٨ بالليل", "ذكرني آخد الدوا كل يوم ٨ الصبح و ٨ مساء لمدة أسبوع", "ذكرني آخد الدوا مرتين في اليوم الساعة ٨ الصبح", "remind me every day at 8 am and before bed to take my medicine", "remind me every hour to drink water", "remind me next week at 5 pm to call", "ذكرني بالله", "ذكرني بفضل الصدقة",
  ])("«%s» is left to Athar, whole", (said) => { expect(understand(said, world())).toBeNull(); });

  it("writes on each choice only what was missing", () => {
    const labels = (text: string) => (understand(text, world()) as { labels?: string[] }).labels;
    expect(labels("ذكرني بعد المغرب أتصل بأمي")).toEqual(["مرة واحدة", "كل يوم"]); expect(labels("ذكرني أتصل بأمي بكرة الساعة ٥")).toEqual(["صباحًا", "مساءً"]); expect(labels("ذكرني بكرة الصبح أكلم المدير")).toEqual(["٦ صباحًا", "٨ صباحًا", "٩ صباحًا", "١٠ صباحًا"]);
  });

  it("leads to the right page, or to none", async () => {
    const leads = async (text: string) => { await say(text); const r = useNoorStore.getState().customReminders[0]!; useNoorStore.setState({ customReminders: [] }); return r.deeplink?.route ?? null; };
    for (const [title, route] of [["أشتري ورد لأمي", null], ["أروح شارع الملك فهد", null], ["أدعو أحمد على الغدا", null], ["أكلم صلاح", null], ["أقرأ الملك", "/quran/read/67"], ["أقرأ سورة الملك", "/quran/read/67"], ["أقرأ سورة الكهف", "/quran/read/18"], ["أقرأ أذكار المساء", "/c/evening"], ["أقرأ وردي", "/quran/khatma"], ["بالاستغفار", "/sebha"], ["بالدعاء", "/duas"], ["أدعو الله لوالدي", "/duas"]] as const) expect(await leads(`ذكرني ${title} بكرة الساعة ٥ العصر`), title).toBe(route);
  });

  it("asks which reminder is meant when two could be", () => {
    const mine = { reminders: ["الصلاة على النبي", "الصلاة في المسجد", "الضحى", "صلاة الضحى"] }, of = (text: string) => understand(text, world(mine));
    expect(of("احذف تذكير الصلاة")).toEqual({ ask: "أي تذكير تقصد؟", options: ["احذف تذكير الصلاة على النبي", "احذف تذكير الصلاة في المسجد"], labels: ["الصلاة على النبي", "الصلاة في المسجد"] });
    expect(of("احذف تذكير الصلاة في المسجد")).toEqual({ do: [{ action: "remove_reminder", args: { title: "الصلاة في المسجد" } }] });
    expect(of("أوقف تذكير الضحى")).toEqual({ do: [{ action: "pause_reminder", args: { title: "الضحى" } }] });
    expect(of("احذف تذكير الدواء")).toBeNull();
  });
});

describe("other things people say", () => {
  const NAMES = ["المنشاوي", "الحصري", "ماهر المعيقلي", "العفاسي"].map((n) => fold(n)), played = { last: { action: "play_surah", args: { surah: 18 } } } as Partial<World>;
  const does = (text: string, more: Partial<World> = {}) => { const u = understand(text, world({ reciter: (s) => NAMES.includes(fold(s)), ...more })); return u && "do" in u ? u.do.map((o) => [o.action, ...Object.values(o.args)].join(" ")).join(" + ") : u && "see" in u ? `see ${u.see.join(" ")}` : null; };
  it.each<[string, string | null, Partial<World>?]>([
    ["شغّل الكهف للمنشاوي", "play_surah 18 المنشاوي"], ["شغل سورة يس لماهر المعيقلي", "play_surah 36 ماهر المعيقلي"], ["شغل البقرة بصوت العفاسي لمدة ساعة ونص", "play_surah 2 العفاسي + sleep_timer 90"], ["شغل الكهف لأمي", null],
    ["لا، خليها بصوت الحصري", "play_surah 18 الحصري", played], ["خليها للحصري", "play_surah 18 الحصري", played], ["خليها للحصري", null], ["للحصري", null, played], ["لا، للحصري", null, played], ["كمّل", "resume", { ...played, paused: true }], ["كمّل", null, { paused: true }], ["كمّل", null, played],
    ["شغل قرآن", "play_radio"], ["شغل قرآن", "resume", { heard: true }], ["وقف بعد ساعة ونص", "sleep_timer 90"], ["وقف", null], ["وقف", "pause", { playing: true }], ["وقف الصلاة", null, { playing: true }],
    ["افتح تفسير الكهف", "open_tafsir 18 1"], ["كبّر الخط كمان شوية", "text_size bigger"], ["المغرب كمان قد إيه؟", "see times"], ["وردي", "see wird"], ["متى الفجر بكرة؟", null],
    ["سجل الظهر وشغل الكهف ووقف بعد ساعة", "log_prayer dhuhr + play_surah 18 + sleep_timer 60"],
    // What was not prayed is never written down as prayed.
    ["سجل اني مصلتش الفجر", null], ["سجل اني ما صليت العصر", null], ["سجل اني فاتني الفجر", null], ["سجل اني نسيت العصر", null], ["سجل اني صليت كل الصلوات", null], ["امسح كل حاجة", null], ["احذف سجل صلاتي", null], ["ألغِ الختمة", null],
  ])("«%s» is %s", (said, want, more) => { expect(does(said, more)).toBe(want); });

  it("keeps the Friday prayer in the place of its day's Dhuhr", async () => {
    const { deed } = await say("سجّل أني صليت الجمعة في المسجد");
    expect(deed).toMatchObject({ state: "done", says: "سُجّلت صلاة الظهر يوم الجمعة. تقبّل الله." });
    expect(useNoorStore.getState().prayerLog).toEqual({ "2026-12-18": { Dhuhr: true } });
    expect((await say("سجل اني صليت الجمعة")).deed?.note).toBeUndefined();
    const friday = new Date("2026-12-25T14:00:00"), heard = understand("سجل اني صليت الجمعة", world({ now: friday })) as { do: Array<{ args: object }> };
    expect(heard.do[0]!.args).toEqual({ prayer: "dhuhr", day: "today" });
    expect((await doIt("d", { action: "log_prayer", args: { prayer: "dhuhr", day: "today" } }, { now: friday, timings })).note).toBe("وصلاة الجمعة تُسجَّل في أثر مكان الظهر.");
    // It was not a Friday yesterday, nor is it today.
    for (const t of ["سجل اني صليت الجمعة امبارح", "سجل اني صليت الجمعة النهارده"]) expect(understand(t, world()), t).toBeNull();
  });

  it.each(["أريد ختمة في ٣٠ يومًا", "عايز ختمة في شهر", "خطة ختمة في ٣٠ يوم", "عايز أختم في شهر", "اضبط لي ختمة في ٣٠ يومًا"])("«%s» sets a plan", (said) => { expect(understand(said, world())).toEqual({ do: [{ action: "set_khatma", args: { in_days: 30 } }] }); });

  it("counts a plan set in the middle of a khatma by what is left of it", async () => {
    const whole = await say("اضبط ختمة في ٣٠ يومًا");
    expect(whole.deed?.rows).toEqual([["كل يوم", "نحو ٢١ صفحة"]]);
    await doIt("d", { action: "log_pages", args: { pages: 304 } }, { now, timings });
    expect((await say("اضبط ختمة في ٣٠ يومًا")).deed?.rows).toEqual([["كل يوم", "نحو ١٠ صفحات"], ["بقي من ختمتك", "٣٠٠ صفحة"]]);
  });

  it("tells a khatma that is done, or whose days ran out, as it is", async () => {
    const plan = async () => { const [card] = await readDay(["khatma"], { now, timings }); return [Object.fromEntries(card!.rows), card!.line] as const; };
    useNoorStore.setState({ khatmaStartISO: "2026-11-01", khatmaDays: 30, khatmaScheduleVersion: 2 } as never);
    let [rows, line] = await plan();
    expect(rows["الخطة"]).toBe("انتهت أيامها قبل أن تتم الختمة"); expect(rows["ختمتك الآن"]).toBeUndefined(); expect(line).toMatch(/انتهت أيام خطتها/);
    useNoorStore.setState({ khatmaStartISO: "2026-12-13" } as never);
    [rows, line] = await plan();
    expect(rows).toMatchObject({ "الخطة": "بقي ٢٠ يومًا، وتحتاج ٣١ صفحة كل يوم", "ختمتك الآن": "متأخرة عن الخطة" }); expect(line).toMatch(/متأخرة عنها/);
    await doIt("d", { action: "log_pages", args: { pages: 604 } }, { now, timings });
    [rows, line] = await plan();
    expect(rows).toMatchObject({ "بقي": "لا شيء", "الختمة": "تمّت، تقبّل الله" }); expect(line).toMatch(/وقد تمّت/);
  });

  it("counts of a wird what the app has already seen", async () => {
    const item = { id: "q", title: "قراءة القرآن", kind: "quran", unit: "آية", target: 50, slot: "any", days: [], createdISO: "2026-12-01", auto: "quranAyahs" };
    useNoorStore.setState({ wirdItems: { q: item }, wirdLog: {}, quranDailyAyahs: { "2026-12-23": 30 } } as never);
    const log = (args: object) => doIt("d", { action: "log_wird", args: { item: "قراءة القرآن", ...args } }, { now, timings });
    expect((await log({ count: 20 })).rows).toEqual([["اليوم", "٣٠ من ٥٠ آية"]]);
    expect((await log({})).rows).toEqual([["اليوم", "٥٠ من ٥٠ آية"]]);
    expect(await log({})).toMatchObject({ says: "أتممت «قراءة القرآن» اليوم من قبل. تقبّل الله." });
  });

  it("does not put back a look, a size or a dhikr that was changed again since", async () => {
    const size = await doIt("a", { action: "text_size", args: { size: "bigger" } }, { now }), again = await doIt("b", { action: "text_size", args: { size: "bigger" } }, { now }), start = noor.prefs.fontScale;
    expect(takeBack(size)).toMatch(/تغيّر/); expect(takeBack(again)).toBeNull(); expect(takeBack(size)).toBeNull(); expect(useNoorStore.getState().prefs.fontScale).toBe(start);
    const look = await doIt("c", { action: "look", args: { mode: "night" } }, { now });
    expect(await doIt("d", { action: "look", args: { mode: "night" } }, { now })).not.toHaveProperty("undo");
    useNoorStore.getState().setPrefs({ theme: "light" }); expect(takeBack(look)).toMatch(/تغيّر/);
    const sebha = await doIt("e", { action: "open_sebha", args: { dhikr: "الله أكبر", target: 33 } }, { now });
    useNoorStore.getState().setSebhaTarget(100); expect(takeBack(sebha)).toMatch(/تغيّر/);
  });

  it("takes none of 6,213 real questions for a command", () => {
    // Whatever was said and done before, and even if every name were a reciter's.
    const titles = fs.readFileSync("data/ask/fatwas-eg.txt", "utf8").split("\n").filter((l) => /^\d/.test(l)).map((l) => l.split("\t").at(-1)!.trim());
    const anything = world({ reciter: () => true, wird: ["الاستغفار", "صلاة الضحى"], reminders: ["صلاة الضحى"], playing: true, paused: true, heard: true, ...played });
    expect(titles.length).toBeGreaterThan(6_000);
    expect(titles.filter((t) => { const u = understand(t, anything); return (u && !("see" in u)) || wayToSay(t); })).toEqual([]);
    // «وقت صلاة الفجر» is asked of the clock, and the card offers to ask Athar instead.
    expect(titles.filter((t) => understand(t, anything))).toEqual(["وقت صلاة الفجر"]);
  });

  it("tells how a request can be said, when only Athar could have understood it", () => {
    for (const t of ["ذكرني آخر الشهر أدفع الإيجار", "ذكرني كل ساعة أشرب مية"]) expect(wayToSay(t), t).toMatch(/^ذكّرني/);
    expect(wayToSay("سجل اني خلصت كل حاجة")).toMatch(/^سجّل/); expect(wayToSay("شغل حاجة تهديني")).toMatch(/^شغّل/); expect(wayToSay("اعمل لي ختمة تناسبني")).toMatch(/^اضبط/);
    // Each way it teaches is one the phone really understands.
    for (const t of ["ذكرني آخر الشهر أدفع الإيجار", "سجل اني خلصت كل حاجة", "شغل حاجة تهديني", "اعمل لي ختمة تناسبني", "احذف تذكير الدواء"]) expect(understand(wayToSay(t)!, world({ reminders: ["الضحى"] })), t).toHaveProperty("do");
    for (const t of ["ذكرني بالله", "ذكرني بفضل الصدقة", "افتح لي باب الرزق", "ما حكم من نام عن الفجر؟", "سجود السهو"]) expect(wayToSay(t), t).toBeNull();
  });
});
