/**
 * The person's own day, as the app keeps it: a card for them, and one line of
 * the same facts for Athar when they let it go. Both are written here by code,
 * from the same sums that the app's own pages use. The line holds no name, no
 * place, and nothing the card does not show.
 */
import type { RecordName } from "../../supabase/functions/athar2/phone";
import type { CustomReminder } from "@/data/reminderTypes";
import type { Prayer } from "./names";
import { getLocalDateKey } from "@/lib/dayBoundaries";
import { arCount, arNum } from "@/lib/formatNumber";
import { buildPrayerSchedule, format12h, parseClockToMinutes, PRAYER_LABELS, type PrayerTimings, type PrimaryPrayerName } from "@/lib/prayerSchedule";
import { addDays, daysBetween, PRAYER_LABELS as QADAA_LABELS } from "@/lib/qadaa";
import { buildQadaaSummary } from "@/lib/qadaaSummary";
import { countOn, dueOn, ratio, type WirdAuto } from "@/lib/wird";
import { isWake } from "@/lib/wakeAlarm";
import { loadQuran2Meta } from "@/quran2/data/meta";
import { countBits, decodeBits, khatmaPace, pageShares, planStart } from "@/quran2/reading/khatma";
import { useQ2Store } from "@/quran2/store";
import { ibadahDayKeyOf, useNoorStore } from "@/store/noorStore";
import { durationLabel } from "@/components/ufuq/ufuqTime";

/** One prayer of one day: recorded, not recorded, of a day that says nothing, or yet to come. */
export type Cell = "done" | "open" | "silent" | "later";
export type Week = { days: string[]; rows: Array<{ name: string; cells: Cell[] }> };
/** What a card draws besides its words: the week in dots, a bar, several bars, the day's prayers. */
export type Drawn = { lead?: string; week?: Week; share?: number; parts?: Array<{ name: string; have: number; of: number; unit: string }>; strip?: Array<{ name: string; at: string; next: boolean }>; missed?: Partial<Record<Prayer, number>> };
export type DayCard = { record: RecordName; title: string; rows: Array<[name: string, value: string]>; line: string; to: string; more: string; /** What is said of it aloud, when it is not its rows. */ told?: string[] } & Drawn;
export type DayWorld = { timings?: PrayerTimings; now?: Date };

export const RECORD_NAMES: Record<RecordName, { title: string; to: string; more: string }> = {
  prayers: { title: "صلواتك في آخر ٧ أيام", to: "/insights", more: "افتح الإحصاءات" }, khatma: { title: "ختمتك", to: "/quran/khatma", more: "افتح الختمة" }, wird: { title: "وِردك اليوم", to: "/wird", more: "افتح وِردي" },
  qadaa: { title: "ما بقي من القضاء", to: "/qadaa", more: "افتح القضاء" }, reminders: { title: "تذكيراتك", to: "/reminders", more: "افتح التذكيرات" }, times: { title: "مواقيت اليوم", to: "/prayer-times", more: "افتح المواقيت" },
};
const PRAYERS: PrimaryPrayerName[] = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];
const WEEK = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const weekday = (iso: string): string => { const [y, m, d] = iso.split("-").map(Number); return WEEK[new Date(y!, m! - 1, d!).getDay()]!; };
export const days = (n: number, two = "يومان"): string => (n % 100 >= 11 || (n > 10 && n % 100 < 3) ? `${arNum(n)} يومًا` : arCount(n, { one: "يوم", two, few: "أيام" }));
const pages = (n: number): string => (n === 0 ? "لا شيء" : arCount(n, { one: "صفحة", two: "صفحتان", few: "صفحات" }));
const ayahs = (n: number): string => (n === 0 ? "لا شيء بعد" : arCount(n, { one: "آية", two: "آيتان", few: "آيات" }));
const some = (list: string[], most: number): string => (list.length > most ? `${list.slice(0, most).join("، ")}، و${arNum(list.length - most)} غيرها` : list.join("، "));

/** «عشاء الجمعة» */
const bare = (p: PrimaryPrayerName): string => PRAYER_LABELS[p].replace(/^ال/, "");

/** The days of a week by their letters, as a calendar writes them. */
const LETTERS = ["ح", "ن", "ث", "ر", "خ", "ج", "س"];
const NAME_OF: Record<PrimaryPrayerName, Prayer> = { Fajr: "fajr", Dhuhr: "dhuhr", Asr: "asr", Maghrib: "maghrib", Isha: "isha" };
const prayersSaid = (n: number): string => arCount(n, { one: "صلاة", two: "صلاتين", few: "صلوات" });

type Made = { rows: DayCard["rows"]; line: string } & Drawn;

function prayers({ timings, now = new Date() }: DayWorld): Made {
  const log = useNoorStore.getState().prayerLog, today = getLocalDateKey(now), minute = now.getHours() * 60 + now.getMinutes();
  let recorded = 0, due = 0, silent = 0;
  const not: string[] = [], grid = PRAYERS.map((p) => ({ name: PRAYER_LABELS[p], cells: [] as Cell[] })), letters: string[] = [], missed: Partial<Record<Prayer, number>> = {};
  for (let i = 6; i >= 0; i--) {
    const day = addDays(today, -i), of = log[day] ?? {}, done = PRAYERS.filter((p) => of[p] === true), nothing = !done.length && !Object.values(of).some((v) => v === false);
    const [y, m, d] = day.split("-").map(Number);
    letters.push(LETTERS[new Date(y!, m! - 1, d!).getDay()]!);
    // Today, only the prayers whose time has come are asked about.
    const asked = i ? PRAYERS : PRAYERS.filter((p) => done.includes(p) || (parseClockToMinutes(timings?.[p] ?? "") ?? Infinity) <= minute);
    PRAYERS.forEach((p, k) => {
      const cell: Cell = of[p] === true ? "done" : !asked.includes(p) ? "later" : nothing && i ? "silent" : "open";
      grid[k]!.cells.push(cell);
      if (cell === "open") missed[NAME_OF[p]] = (missed[NAME_OF[p]] ?? 0) + 1;
    });
    // A day on which nothing was recorded says nothing about whether they prayed.
    if (nothing) { if (i) silent++; else if (asked.length) not.push(...asked.map((p) => `${bare(p)} اليوم`)); if (!i) due += asked.length; continue; }
    recorded += done.length; due += asked.length;
    not.push(...asked.filter((p) => !done.includes(p)).map((p) => `${bare(p)} ${i ? weekday(day) : "اليوم"}`));
  }
  if (!recorded && silent === 6) return { lead: "لم تُسجَّل صلاة في آخر ٧ أيام.", rows: [["السجل", "لا صلاة مسجّلة في آخر ٧ أيام"]], line: "صلواتي في آخر ٧ أيام: لم أسجّل منها شيئًا في أثر." };
  return {
    lead: `سُجّلت ${prayersSaid(recorded).replace("صلاتين", "صلاتان")} من ${arNum(due)} في آخر ٧ أيام.`, week: { days: letters, rows: grid }, missed,
    rows: [["سُجّل منها", `${arNum(recorded)} من ${arNum(due)}`], ...(not.length ? [["لم تُسجَّل", some(not, 6)] as [string, string]] : [["لم تُسجَّل", "لا شيء، ما شاء الله"] as [string, string]]), ...(silent ? [["أيام بلا تسجيل", days(silent)] as [string, string]] : [])],
    line: `صلواتي في آخر ٧ أيام كما سجّلتها في أثر: سُجّل منها ${arNum(recorded)} من ${arNum(due)}.${not.length ? ` لم تُسجَّل ${arNum(not.length)}: ${some(not, 10)}.` : " كلها مسجّلة."}${silent ? ` وفي ${arNum(silent)} من الأيام لم أسجّل شيئًا، فلا تُحسب.` : ""}`,
  };
}

async function khatma({ now = new Date() }: DayWorld): Promise<Made> {
  const meta = await loadQuran2Meta(), q = useQ2Store.getState(), app = useNoorStore.getState(), goal = app.khatmaDays ?? q.khatma.goalDays, bits = decodeBits(q.khatma.bits);
  const read = pageShares(meta, bits).filter((x) => x >= 1).length, some = countBits(bits), today = q.readLog[getLocalDateKey(now)] ?? 0, left = 604 - read;
  const whole = some >= 6236, began = planStart(app.khatmaStartISO, q.khatma.startedAt, now.getTime()), over = Boolean(goal) && daysBetween(getLocalDateKey(new Date(began)), getLocalDateKey(now)) >= goal!;
  const pace = goal && !whole && !over ? khatmaPace({ pagesRead: read, startedAt: began, goalDays: goal, now: now.getTime() }) : null;
  const plan: Array<[string, string]> = whole ? [["الختمة", "تمّت، تقبّل الله"]] : over ? [["الخطة", "انتهت أيامها قبل أن تتم الختمة"]] : pace ? [["الخطة", `بقي ${days(pace.daysLeft)}، وتحتاج ${pages(pace.perDay)} كل يوم`], ["ختمتك الآن", pace.onTrack ? "على الخطة" : "متأخرة عن الخطة"]] : [["الخطة", "بلا موعد"]];
  // «ثلاث صفحات بعد كل صلاة»: the day's share, spread over its five prayers when there is enough of it.
  const each = pace ? Math.ceil(pace.perDay / 5) : 0, share = pace ? (pace.perDay >= 5 ? `${pages(each)} بعد كل صلاة` : `${pages(pace.perDay)} كل يوم`) : "";
  return {
    lead: whole ? "تمّت ختمتك، تقبّل الله." : pace ? `بقي من ختمتك ${pages(left)}. ${share} تُتمّها في موعدها، بعد ${days(pace.daysLeft, "يومين")}.` : `قرأت من ختمتك ${read ? pages(read) : "لا شيء بعد"}، وبقي ${pages(left)}.`, share: read / 604,
    rows: [["قرأت", `${arNum(read)} من ٦٠٤ صفحات`], ["بقي", pages(left)], ...plan, ["اليوم", ayahs(today)]],
    line: `ختمتي في أثر: قرأت ${arNum(read)} صفحة من ٦٠٤، وبقي ${arNum(left)}.${pace ? ` بقي من أيام الخطة ${arNum(pace.daysLeft)}، فاللازم ${pages(pace.perDay)} كل يوم، والختمة الآن ${pace.onTrack ? "على الخطة" : "متأخرة عنها"}.` : whole ? " وقد تمّت." : over ? " وانتهت أيام خطتها قبل أن تتم." : " ليس لها موعد."} ${today ? `قرأت اليوم ${ayahs(today)}` : "ولم أقرأ اليوم بعد"}.`,
  };
}

/** What the app itself saw done of a wird item: the ayahs read in it, and the adhkar finished in it. */
export const seenByApp = (auto: WirdAuto, day: string): number => { const s = useNoorStore.getState(); return auto === "quranAyahs" ? s.quranDailyAyahs[day] ?? 0 : (s.sectionCompletions[auto === "morningAdhkar" ? "morning" : "evening"] ?? []).includes(day) ? 1 : 0; };
function wird(): Made {
  const s = useNoorStore.getState(), today = ibadahDayKeyOf(s), due = dueOn(Object.values(s.wirdItems), today);
  if (!due.length) return { rows: [["الورد", Object.keys(s.wirdItems).length ? "لا شيء مطلوب اليوم" : "لا وِرد في أثر بعد"]], line: "وردي اليوم في أثر: لا شيء مطلوب." };
  const list = due.map((i) => ({ i, n: countOn(s.wirdLog, i, today, seenByApp) })), done = list.filter(({ i, n }) => ratio(n, i.target) >= 1), left = list.filter((x) => !done.includes(x));
  const said = ({ i, n }: (typeof list)[number]) => `${i.title} (${arNum(n)} من ${arNum(i.target)})`;
  return { lead: left.length ? `تمّ ${arNum(done.length)} من ${arNum(list.length)} في وِردك اليوم.` : "تمّ وِردك اليوم، تقبّل الله.", parts: list.slice(0, 8).map(({ i, n }) => ({ name: i.title, have: n, of: i.target, unit: i.unit })), rows: [["أتممت", `${arNum(done.length)} من ${arNum(list.length)}`], ...left.slice(0, 6).map(({ i, n }): [string, string] => [i.title, `${arNum(n)} من ${arNum(i.target)} ${i.unit}`])], line: `وردي اليوم في أثر: أتممت ${arNum(done.length)} من ${arNum(list.length)}.${left.length ? ` بقي: ${some(left.map(said), 8)}.` : " لم يبق شيء."}` };
}

function qadaa(): Made {
  const s = useNoorStore.getState(), q = buildQadaaSummary({ owed: s.qadaaOwed, done: s.qadaaDone, dayTotals: s.qadaaDayTotals, dayKinds: s.qadaaDayKinds, settings: s.qadaaSettings, today: ibadahDayKeyOf(s) });
  if (!q.configured || !q.owedTotal) return { rows: [["القضاء", "لا قضاء مكتوب في أثر"]], line: "القضاء في أثر: لم أكتب قضاءً عليّ." };
  const left = q.open.map((k) => [QADAA_LABELS[k], q.remaining[k]] as const);
  return { lead: `بقي من القضاء ${prayersSaid(q.remainingTotal).replace("صلاتين", "صلاتان")}، وتمّ منه ${arNum(q.doneTotal)}.`, share: q.owedTotal ? q.doneTotal / q.owedTotal : 0, rows: [["بقي", arCount(q.remainingTotal, { one: "صلاة", two: "صلاتان", few: "صلوات" })], ...left.map(([name, n]): [string, string] => [name, arNum(n)]), ["قضيت حتى الآن", arNum(q.doneTotal)]], line: `القضاء في أثر: بقي عليّ ${arNum(q.remainingTotal)} من الصلوات (${left.map(([name, n]) => `${name} ${arNum(n)}`).join("، ")})، وقضيت ${arNum(q.doneTotal)}.` };
}

const ANCHORS: Record<string, string> = { fajr: "الفجر", sunrise: "الشروق", dhuhr: "الظهر", asr: "العصر", maghrib: "المغرب", isha: "العشاء", tahajjud: "التهجد", duha: "الضحى", witr: "الوتر", friday: "الجمعة" };
/** «اليوم», «غدًا», or the day with its date: «الجمعة ٢٥ ديسمبر». */
export function dayLabel(iso: string, now: Date): string {
  const today = getLocalDateKey(now), [y, m, d] = iso.split("-").map(Number), date = new Date(y!, m! - 1, d!);
  return iso === today ? "اليوم" : iso === addDays(today, 1) ? "غدًا" : `${WEEK[date.getDay()]} ${date.toLocaleDateString("ar-EG-u-nu-arab", { day: "numeric", month: "long", ...(date.getFullYear() === now.getFullYear() || daysBetween(today, iso) < 300 ? {} : { year: "numeric" }) })}`;
}
/** «كل جمعة», «كل اثنين وخميس» */
export const everyWeek = (list: number[]): string => `كل ${list.map((d) => WEEK[d]!.replace(/^ال/, "")).join(" و")}`;
/** «بعد المغرب بربع ساعة» */
export const byPrayer = (prayer: string, minutes: number): string => `${minutes < 0 ? "قبل" : minutes > 0 ? "بعد" : "عند"} ${ANCHORS[prayer] ?? ""}${minutes ? ` بـ${durationLabel(Math.abs(minutes) * 60)}` : ""}`.trim();
/** When a reminder comes, in words: «كل يوم، ١٠:٠٠ ص», «كل اثنين», «كل يوم، قبل المغرب بـ١٥ دقيقة». */
export function reminderWhen(r: Pick<CustomReminder, "repeat" | "atTimeOfDay" | "dayOfWeek" | "anchorKey" | "anchorOffsetMinutes" | "startDate">, now = new Date()): string {
  const time = r.atTimeOfDay ? format12h(r.atTimeOfDay) : "";
  if (r.anchorKey) return `${r.repeat === "prayer_aligned" && r.anchorKey !== "friday" ? "كل يوم، " : ""}${byPrayer(r.anchorKey, r.anchorOffsetMinutes ?? 0)}`;
  const on = r.repeat === "daily" ? "كل يوم" : r.repeat === "weekly" ? everyWeek([r.dayOfWeek ?? 0]) : r.repeat === "once" ? dayLabel(r.startDate ?? getLocalDateKey(now), now) : "";
  return [on, time].filter(Boolean).join("، ");
}
function reminders({ now }: DayWorld): Made {
  const list = useNoorStore.getState().customReminders.filter((r) => r.enabled);
  if (!list.length) return { rows: [["التذكيرات", "لا تذكير يعمل الآن"]], line: "تذكيراتي في أثر: لا شيء." };
  const when = (r: CustomReminder) => `${reminderWhen(r, now)}${isWake(r) ? "، يوقظك" : ""}`;
  return { rows: list.slice(0, 8).map((r): [string, string] => [r.title, when(r)]), line: `تذكيراتي في أثر: ${some(list.map((r) => `${r.title} (${reminderWhen(r, now)}${isWake(r) ? "، منبّه" : ""})`), 10)}.` };
}

function times({ timings, now = new Date() }: DayWorld): Made {
  const plan = timings ? buildPrayerSchedule(timings, now) : null;
  if (!timings || !plan) return { rows: [["المواقيت", "لم تصل بعد. افتح صفحة المواقيت لتحميلها"]], line: "مواقيت الصلاة لم تصل إلى أثر." };
  // The plan counts to the next moment of the day, which may be the quarter hour before sunset: this counts to the prayer.
  const next = `${plan.next.label} بعد ${durationLabel((plan.next.at.getTime() - now.getTime()) / 1000)}`;
  const coming = PRAYERS.find((p) => (parseClockToMinutes(timings[p]) ?? -1) > now.getHours() * 60 + now.getMinutes()) ?? "Fajr";
  return { lead: `${next}.`, strip: PRAYERS.map((p) => ({ name: PRAYER_LABELS[p], at: format12h(timings[p]), next: p === coming })), rows: [["القادمة", next], ...PRAYERS.map((p): [string, string] => [PRAYER_LABELS[p], format12h(timings[p])])], line: `مواقيت اليوم حيث أنا: ${PRAYERS.map((p) => `${PRAYER_LABELS[p]} ${format12h(timings[p])}`).join("، ")}. الصلاة القادمة ${next}.` };
}

const MAKE: Record<RecordName, (w: DayWorld) => Made | Promise<Made>> = { prayers, khatma, wird, qadaa, reminders, times };
/** The cards of some records, each with the one line that would be sent. A record that can't be read says so. */
export function readDay(records: RecordName[], world: DayWorld = {}): Promise<DayCard[]> {
  return Promise.all(records.map(async (record) => {
    const about = RECORD_NAMES[record];
    try { const { rows, line, ...drawn } = await MAKE[record](world); return { record, ...about, ...drawn, rows, line: line.replace(/[\u2066-\u2069]/g, "").replace(/\u00A0/g, " ") }; } catch { return { record, ...about, rows: [["السجل", "تعذّرت قراءته الآن"] as [string, string]], line: `${about.title}: تعذّرت قراءته.` }; }
  }));
}
