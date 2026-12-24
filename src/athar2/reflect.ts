/**
 * «خاطرة الجمعة»: the week as the person recorded it, one text that fits it,
 * and one small step for the next. It is made on the phone by code, from the
 * app's own sums; no AI takes part and nothing is sent. It counts only what was
 * recorded, never calls the rest a fault, and says when a week is better than
 * the one before it but not when it is less. A text comes from the app's own
 * books by its number, and is never written here.
 */
import { getLocalDateKey } from "@/lib/dayBoundaries";
import { arCount, arNum } from "@/lib/formatNumber";
import { PRAYER_LABELS, type PrayerTimings, type PrimaryPrayerName } from "@/lib/prayerSchedule";
import { addDays } from "@/lib/qadaa";
import { completionRate } from "@/lib/wird";
import { useQ2Store } from "@/quran2/store";
import { useNoorStore } from "@/store/noorStore";
import { type DayCard, readDay, seenByApp, type Week } from "./day";
import { openLibrary } from "./librarian";
import type { Shown } from "./talks";
import type { Item } from "./types";
import { understand, type World } from "./understand";

type Name = "fajr" | "dhuhr" | "asr" | "maghrib" | "isha";
const PRAYERS: Array<[Name, PrimaryPrayerName]> = [["fajr", "Fajr"], ["dhuhr", "Dhuhr"], ["asr", "Asr"], ["maghrib", "Maghrib"], ["isha", "Isha"]];
/** What a week was, in numbers. `counts`: how many days each prayer was recorded, of those on which anything was. */
export type Sums = {
  prayers: { recorded: number; of: number; days: number; counts: Record<Name, number>; week: Week } | null;
  quran: { ayahs: number; days: number } | null; adhkar: { morning: number; evening: number } | null; wird: number | null; qadaa: number;
};

const prayers = (n: number): string => arCount(n, { one: "صلاة", two: "صلاتين", few: "صلوات" }), ayahs = (n: number): string => arCount(n, { one: "آية", two: "آيتين", few: "آيات" }), inDays = (n: number): string => arCount(n, { one: "يوم", two: "يومين", few: "أيام" });

/** On a Friday, the seven days that ended with Thursday: a whole week, with all its prayers. On any other day, the seven up to now. */
export const endOfWeek = (now: Date): Date => (now.getDay() === 5 ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59) : now);

export async function sumsOf(end: Date, timings?: PrayerTimings): Promise<Sums> {
  const s = useNoorStore.getState(), log = useQ2Store.getState().readLog, last = getLocalDateKey(end), days = Array.from({ length: 7 }, (_, i) => addDays(last, i - 6));
  const [card] = await readDay(["prayers"], { timings, now: end }), cells = (i: number) => card?.week?.rows[i]?.cells ?? [], counts = Object.fromEntries(PRAYERS.map(([name], i) => [name, cells(i).filter((c) => c === "done").length])) as Record<Name, number>;
  // A day on which nothing was recorded says nothing of whether they prayed, and there may be a good reason for it: it is not counted.
  const recorded = Object.values(counts).reduce((a, b) => a + b, 0), told = days.flatMap((_, d) => (PRAYERS.some((_p, i) => cells(i)[d] === "done") ? [d] : [])), kept = told.length, of = PRAYERS.reduce((n, _, i) => n + told.filter((d) => cells(i)[d] !== "later").length, 0);
  // Read in the app, or told to it in pages: the larger of the two is what was read that day.
  const read = days.map((d) => Math.max(log[d] ?? 0, s.quranDailyAyahs[d] ?? 0)), total = read.reduce((a, b) => a + b, 0), on = (id: string) => days.filter((d) => (s.sectionCompletions[id] ?? []).includes(d)).length, morning = on("morning"), evening = on("evening"), items = Object.values(s.wirdItems);
  return {
    prayers: recorded && card?.week ? { recorded, of, days: kept, counts, week: card.week } : null, quran: total ? { ayahs: total, days: read.filter(Boolean).length } : null, adhkar: morning || evening ? { morning, evening } : null,
    wird: items.length ? completionRate(s.wirdLog, items, last, 7, seenByApp) : null, qadaa: days.reduce((n, d) => n + (s.qadaaDayTotals[d] ?? 0), 0),
  };
}

const LABEL = Object.fromEntries(PRAYERS.map(([name, p]) => [name, PRAYER_LABELS[p]])) as Record<Name, string>;
const and = (list: string[]): string => list.join(" و");
/** The one prayer that was recorded least, when it stands clearly apart from the rest. */
export function rarest(p: Sums["prayers"]): Name | null {
  if (!p || p.days < 3) return null;
  const list = PRAYERS.map(([name]) => ({ name, n: p.counts[name] })).sort((a, b) => a.n - b.n);
  return list[0]!.n <= p.days - 2 && list[1]!.n > list[0]!.n ? list[0]!.name : null;
}
/** The week in two to five sentences. */
export function sentencesOf(now: Sums, before: Sums): string[] {
  const out: string[] = [], p = now.prayers, rare = rarest(p);
  if (p) {
    const every = PRAYERS.map(([name]) => name).filter((name) => p.counts[name] === 7), all = p.recorded === p.of && p.days === 7;
    out.push(all ? "سجّلت صلواتك كلها هذا الأسبوع، ما شاء الله." : `سجّلت هذا الأسبوع ${prayers(p.recorded)} من ${arNum(p.of)}${p.days < 7 ? `، في ${inDays(p.days)}` : ""}.`);
    if (!all && every.length && every.length < 4) out.push(`وسُجّلت ${every.length > 1 ? "صلوات" : "صلاة"} ${and(every.map((name) => LABEL[name]))} كل يوم.`);
    if (rare) out.push(`وأقلّها تسجيلًا ${LABEL[rare]}.`);
    // Held only against a week that was recorded too: one that was hardly opened says nothing.
    const more = p.recorded - (before.prayers && before.prayers.days >= 5 ? before.prayers.recorded : Infinity);
    if (more >= 3) out.push(`وهذا أكثر من الأسبوع الذي قبله بـ${prayers(more)}.`);
  }
  const w = p ? "و" : "";
  if (now.quran) out.push(`${w}قرأت ${ayahs(now.quran.ayahs)} من القرآن في ${inDays(now.quran.days)}${before.quran && now.quran.ayahs >= before.quran.ayahs * 1.2 + 5 ? "، أكثر من الأسبوع الذي قبله" : ""}.`);
  if (now.adhkar) { const { morning: m, evening: e } = now.adhkar, first = out.length ? "و" : ""; out.push(`${first}أتممت ${[m ? `أذكار الصباح في ${inDays(m)}` : "", e ? `أذكار المساء في ${inDays(e)}` : ""].filter(Boolean).join("، و")}.`); }
  if (now.wird !== null && now.wird >= 0.5) out.push(`${out.length ? "و" : ""}أتممت ${arNum(Math.round(now.wird * 100))}٪ من وِردك.`);
  if (now.qadaa) out.push(`${out.length ? "و" : ""}قضيت ${prayers(now.qadaa)} من الفوائت.`);
  return out;
}

// ---- one text that fits, and one step

/** `about`: what the text is about, said before it. All of them are glad tidings: nothing here warns. */
type Text = { id: string; about: string };
const VERSE = "وهذه آية", HADITH = "وهذا حديث";
const TEXTS = {
  fajr: [{ id: "muslim:656/1", about: `${HADITH} في صلاة العشاء والصبح في جماعة` }, { id: "17:78", about: `${VERSE} تذكر صلاة الفجر` }, { id: "muslim:634/1", about: `${HADITH} في الفجر والعصر` }],
  asr: [{ id: "muslim:634/1", about: `${HADITH} في الفجر والعصر` }, { id: "bukhari:527", about: `${HADITH} في الصلاة على وقتها` }],
  isha: [{ id: "muslim:656/1", about: `${HADITH} في صلاة العشاء والصبح في جماعة` }, { id: "bukhari:527", about: `${HADITH} في الصلاة على وقتها` }],
  prayer: [{ id: "bukhari:528", about: `${HADITH} في الصلوات الخمس` }, { id: "bukhari:527", about: `${HADITH} في الصلاة على وقتها` }],
  steady: [{ id: "muslim:783/2", about: `${HADITH} في المداومة` }, { id: "bukhari:528", about: `${HADITH} في الصلوات الخمس` }],
  quran: [{ id: "muslim:798/1", about: `${HADITH} فيمن يقرأ القرآن` }, { id: "bukhari:5027", about: `${HADITH} في تعلّم القرآن وتعليمه` }],
  dhikr: [{ id: "bukhari:6406", about: `${HADITH} في كلمتين خفيفتين` }, { id: "13:28", about: `${VERSE} في ذكر الله` }, { id: "bukhari:6407", about: `${HADITH} فيمن يذكر ربه` }],
  little: [{ id: "muslim:783/2", about: `${HADITH} في المداومة على القليل` }, { id: "bukhari:39", about: `${HADITH} في يسر الدين` }],
  friday: [{ id: "bukhari:935", about: `${HADITH} في ساعة يوم الجمعة` }, { id: "muslim:854/1", about: `${HADITH} في يوم الجمعة` }],
} satisfies Record<string, Text[]>;
export type Theme = keyof typeof TEXTS;
export const everyText = (): string[] => [...new Set(Object.values(TEXTS).flat().map((t) => t.id))];

/** What the week speaks of. More than one may fit: they take turns, week after week. */
export function themesOf(now: Sums, before: Sums, friday: boolean): Theme[] {
  const p = now.prayers, rare = rarest(p), out: Theme[] = [];
  if (rare) out.push(rare === "fajr" || rare === "asr" || rare === "isha" ? rare : "prayer");
  if (p && p.of >= 20 && p.recorded >= p.of * 0.9) out.push("steady");
  if (p && before.prayers && before.prayers.days >= 5 && p.recorded - before.prayers.recorded >= 3) out.push("little");
  if (!now.quran || now.quran.days <= 1) out.push("quran");
  if (now.adhkar && now.adhkar.morning + now.adhkar.evening <= 5) out.push("dhikr");
  if (friday) out.push("friday");
  return out.length ? out : ["little"];
}
type Step = { say: string; label: string; /** What a reminder of theirs would be called, if they have it already. */ about?: RegExp };
const after = (name: Name): Step => ({ say: `ذكّرني بصلاة ${LABEL[name]} كل يوم بعد ${LABEL[name]} بربع ساعة`, label: `ذكّرني ب${LABEL[name]} بعد الأذان بربع ساعة`, about: new RegExp(LABEL[name]) });
const KAHF: Step = { say: "شغّل سورة الكهف", label: "شغّل سورة الكهف" };
/** Said as anyone would say them: the front door does the rest, asks nobody, and can take it back. */
export const STEPS: Record<Theme, (rare: Name | null) => Step[]> = {
  fajr: () => [{ say: "صحّني قبل الفجر بربع ساعة كل يوم", label: "أيقظني قبل الفجر بربع ساعة", about: /الفجر|الاستيقاظ/ }, { say: "ذكّرني أن أنام مبكرًا كل يوم الساعة ١٠ مساءً", label: "ذكّرني أن أنام مبكرًا", about: /أنام|النوم/ }],
  asr: () => [after("asr")], isha: () => [after("isha")], prayer: (rare) => [after(rare ?? "dhuhr")],
  steady: () => [{ say: "ذكّرني بصلاة الضحى كل يوم الساعة ١٠ صباحًا", label: "ذكّرني بالضحى كل يوم", about: /الضحى/ }],
  little: () => [{ say: "ذكّرني بصلاة الوتر كل يوم بعد العشاء بساعة", label: "ذكّرني بالوتر كل ليلة", about: /الوتر/ }],
  quran: () => [{ say: "ذكّرني بقراءة صفحتين كل يوم بعد العصر", label: "ذكّرني بصفحتين كل يوم", about: /صفحتين/ }, { say: "كمّل القراءة", label: "افتح المصحف حيث توقّفت" }],
  dhikr: () => [{ say: "ذكّرني بأذكار المساء كل يوم بعد العصر", label: "ذكّرني بأذكار المساء", about: /المساء/ }, { say: "افتح أذكار المساء", label: "افتح أذكار المساء" }],
  friday: () => [KAHF],
};
/** The number of the week, so that the turn passes on from one to the next. */
const turnOf = (day: string): number => Math.floor(Date.parse(`${day}T12:00:00Z`) / 604_800_000);

const MONTH = (iso: string): string => { const [y, m, d] = iso.split("-").map(Number); return new Date(y!, m! - 1, d!).toLocaleDateString("ar-EG-u-nu-arab", { weekday: "long", day: "numeric", month: "long" }).replace("،", ""); };
export type Reflection = { card: DayCard | null; shown: Shown[]; items: Record<string, Item>; empty: boolean };
/** All of it, as a turn of the talk shows it. `empty`: nothing was recorded, so there is nothing to tell. */
export async function reflect(world: World, options: { timings?: PrayerTimings; now?: Date } = {}): Promise<Reflection> {
  const now = options.now ?? new Date(), friday = now.getDay() === 5, end = endOfWeek(now), last = getLocalDateKey(end), week = await sumsOf(end, options.timings), earlier = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 7, 23, 59, 59), before = await sumsOf(earlier, options.timings), said = sentencesOf(week, before);
  if (!said.length) return { empty: true, card: null, items: {}, shown: [{ n: 1, marks: [], piece: { type: "say", text: "لم يُسجَّل شيء في أثر هذا الأسبوع، فلا أعرف كيف كان. سجّل ما تحب من صلواتك وقراءتك، وأخبرك به الجمعة القادمة إن شاء الله." } }] };
  const themes = themesOf(week, before, friday), turn = turnOf(last), theme = themes[turn % themes.length]!, text = TEXTS[theme][Math.floor(turn / themes.length) % TEXTS[theme].length]!;
  const [item] = await openLibrary().then((l) => l.get(text.id), () => []), has = (about: RegExp | undefined) => about !== undefined && world.reminders.some((r) => about.test(r));
  // Only steps the phone itself can take, and none that they have taken already.
  const steps = [...STEPS[theme](rarest(week.prayers)), ...(friday && theme !== "friday" ? [KAHF] : [])].filter((s) => !has(s.about) && understand(s.say, world) !== null);
  const pieces: Array<Omit<Shown, "n" | "marks">> = [
    ...(item ? [{ piece: { type: "say", text: `${text.about}:` } }, { piece: { type: item.kind, id: item.id } }] : []),
    ...(steps.length ? [{ piece: { type: "ask", text: "خطوة صغيرة للأسبوع القادم؟", options: steps.map((s) => s.say) }, labels: steps.map((s) => s.label) }] : []),
  ];
  return {
    empty: false, items: item ? { [item.id]: item } : {}, shown: pieces.map((p, i) => ({ ...p, n: i + 1, marks: [] })),
    card: { record: "prayers", title: `من ${MONTH(addDays(last, -6))} إلى ${MONTH(last)}`, lead: said.join(" "), told: said, rows: [], line: "", to: "/insights", more: "افتح الإحصاءات", ...(week.prayers ? { week: week.prayers.week } : {}) },
  };
}
