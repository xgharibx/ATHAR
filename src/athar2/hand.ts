/**
 * «يد أثر»: what Athar does in the app. Each action is done by the app's own
 * functions, and what is said of it is written here, by code, from what really
 * happened. Each keeps what is needed to take it back, as plain data, so it
 * can be undone even after the app was closed. Undoing puts back only what the
 * action changed, never what came after it.
 */
import type { Args, Order } from "../../supabase/functions/athar2/phone";
import { fold } from "../../supabase/functions/athar2/words";
import type { CustomReminder } from "@/data/reminderTypes";
import { requestCustomReminderPermission } from "@/lib/customReminderNotifications";
import { getLocalDateKey } from "@/lib/dayBoundaries";
import { arCount, arNum } from "@/lib/formatNumber";
import { type ListenCatalog, type ListenTrack, loadListenCatalog, parseSurahList, surahTrack } from "@/lib/listen/catalog";
import { getListenState, pauseListen, playTrack, resumeListen, setSleepTimer, stopListen } from "@/lib/listen/player";
import { useListenStore } from "@/lib/listen/store";
import { format12h, parseClockToMinutes, type PrayerTimings, type PrimaryPrayerName } from "@/lib/prayerSchedule";
import { addDays, daysBetween } from "@/lib/qadaa";
import { isKhatmaDayRead } from "@/lib/khatmaReminder";
import { isKhatmaDateWithinPlan } from "@/lib/quranKhatma";
import { getRadioState, playRadio, stopRadio } from "@/lib/radioPlayer";
import { nextOccurrences } from "@/lib/reminderRecurrence";
import { isWake } from "@/lib/wakeAlarm";
import { countOn } from "@/lib/wird";
import { loadQuran2Meta, pageOf, pageRange } from "@/quran2/data/meta";
import { decodeBits, encodeBits, firstUnread, hasBit, pageShares } from "@/quran2/reading/khatma";
import { markKey, type Q2Mark, useQ2Store } from "@/quran2/store";
import { addCustomReminder, deleteCustomReminder, restoreCustomReminder, toggleCustomReminder } from "@/store/customReminderActions";
import { ibadahDayKeyOf, type Preferences, useNoorStore } from "@/store/noorStore";
import { addNote, NOTES_MOST, readAbout, removeNote } from "./about";
import { byPrayer, dayLabel, days, everyWeek, reminderWhen, seenByApp } from "./day";
import { forgetHeld, heldSound, letSound } from "./held";
import { ADHKAR_NAMES, DAY_NAMES, PLACES, type Prayer, PRAYER_NAMES, surahName, type Weekday } from "./names";
import { surahSize } from "./understand";
import { findVoice, initialVoice } from "./voices";

type Plan = { startISO: string | null; days: number | null; version: 1 | 2 | null; done: Record<string, boolean>; goal: number | null };
type Undo =
  | { kind: "played"; was: ListenTrack | null; radio: number | null }
  | { kind: "radio"; was: ListenTrack | null }
  | { kind: "paused"; radio: number | null }
  | { kind: "resumed" }
  | { kind: "sleep" }
  | { kind: "mark"; s: number; a: number; was: Q2Mark | null }
  | { kind: "pages"; bits: number[]; day: string; finished: number; ticked: string | null; streak: { was: number; date: string | null; ibadah: string; ayahs: number | null } }
  | { kind: "khatma"; was: Plan; startISO: string; days: number }
  | { kind: "portion"; day: string }
  | { kind: "prayer"; day: string; prayer: PrimaryPrayerName; had: boolean; rung?: { id: string; was: number | null; now: number } }
  | { kind: "qadaa"; key: string; n: number; day: string }
  | { kind: "owed"; key: string; n: number }
  | { kind: "wird"; id: string; day: string; n: number }
  | { kind: "sebha"; selected: string; target: number; custom: { phrase: string; target: number } | null; now: string }
  | { kind: "added"; ids: string[] }
  | { kind: "removed"; was: Array<{ reminder: CustomReminder; place: number }> }
  | { kind: "turned off"; ids: string[] }
  | { kind: "look"; ufuqPalette: Preferences["ufuqPalette"]; theme: Preferences["theme"]; now: string }
  | { kind: "size"; was: number; now: number }
  | { kind: "note"; id: string };

export type Deed = {
  id: string; order: Order; at: number;
  state: "doing" | "done" | "undone" | "failed";
  /** What was done, or why it was not, in the app's own words. */
  says: string; note?: string; rows?: Array<[string, string]>;
  /** Where in the app it can be seen, or, for an «open», where it goes. */
  open?: { label: string; to: string };
  undo?: Undo;
  /** Its card shows the player, or the radio, as it is now. */
  live?: "surah" | "radio" | "wake";
};
type Did = Omit<Deed, "id" | "order" | "at" | "state"> & { failed?: true };
export type HandWorld = { timings?: PrayerTimings; now?: Date };

const store = () => useNoorStore.getState(), q2 = () => useQ2Store.getState();
const no = (says: string, open?: Deed["open"]): Did => ({ failed: true, says, ...(open ? { open } : {}) });
const ayahsOf = (n: number) => arCount(n, { one: "آية", two: "آيتان", few: "آيات" }), pagesOf = (n: number) => arCount(n, { one: "صفحة", two: "صفحتان", few: "صفحات" }), daysOf = (n: number) => days(n, "يومين");
const PRAYER: Record<Prayer, PrimaryPrayerName> = { fajr: "Fajr", dhuhr: "Dhuhr", asr: "Asr", maghrib: "Maghrib", isha: "Isha" };
const WEEKDAY: Record<Weekday, number> = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
const at = (l: string, to: string) => ({ label: l, to });
/** What was hushed for the voice counts as playing: it is, to the person. */
const radioNow = (): number | null => { const r = getRadioState(); return heldSound()?.radio ?? (r.playing || r.loading ? r.stationIdx : null); };
const listening = () => { const s = getListenState(); return heldSound()?.track || s.status === "playing" || s.status === "loading" ? s.current : null; };

// ---- listening
async function playSurah(args: Args): Promise<Did> {
  const surah = Number(args.surah), name = surahName(surah);
  let catalog: ListenCatalog;
  try { catalog = await loadListenCatalog(); } catch { return no("تعذّر فتح قائمة القرّاء الآن."); }
  const asked = args.reciter ? String(args.reciter) : null, has = (list: string) => parseSurahList(list).includes(surah);
  const voice = asked ? findVoice(catalog, asked) : initialVoice(catalog, useListenStore.getState().preferred);
  if (!voice) return no(`لا قارئ في أثر باسم «${asked}».`, at("كل القرّاء", "/listen/reciters"));
  const moshaf = has(voice.moshaf.l) ? voice.moshaf : voice.reciter.m.find((m) => has(m.l));
  if (!moshaf) return no(`ليست لسورة ${name} تلاوة في أثر بصوت ${voice.reciter.n}.`, at("السورة بأصوات القرّاء", `/listen/surah/${surah}`));
  const undo: Undo = { kind: "played", was: listening(), radio: radioNow() };
  forgetHeld();
  playTrack(surahTrack(voice.reciter, moshaf, surah));
  return { says: `سورة ${name} بصوت ${voice.reciter.n}`, live: "surah", undo, open: at("كل القرّاء لهذه السورة", `/listen/surah/${surah}`) };
}
function startRadio(): Did {
  const r = getRadioState(), says = r.stations[r.stationIdx]?.label ?? "راديو القرآن الكريم", was = listening();
  if (r.playing || r.loading) return { says, live: "radio" };
  if (heldSound()?.radio != null) { letSound(); return { says, live: "radio" }; }
  forgetHeld();
  playRadio(r.stationIdx);
  return { says, live: "radio", undo: { kind: "radio", was } };
}
function pause(): Did {
  const radio = radioNow(), hushed = heldSound();
  if (hushed) { forgetHeld(); return { says: hushed.track ? "أُوقفت التلاوة مؤقتًا." : "أُوقف الراديو.", undo: { kind: "paused", radio: hushed.track ? null : hushed.radio } }; }
  if (listening()) { pauseListen(); return { says: "أُوقفت التلاوة مؤقتًا.", undo: { kind: "paused", radio: null } }; }
  if (radio !== null) { stopRadio(); return { says: "أُوقف الراديو.", undo: { kind: "paused", radio } }; }
  return no("لا شيء يعمل الآن.");
}
function resume(): Did {
  if (heldSound()?.track) letSound();
  const s = getListenState();
  if (s.current && s.status === "playing") return { says: `${s.current.title} بصوت ${s.current.artist}`, live: "surah" };
  const last = s.current ?? useListenStore.getState().history[0]?.track;
  if (!last) return no("لا تلاوة سابقة لتُكمل.", at("السماع", "/listen"));
  if (s.current) resumeListen(); else playTrack(last, { resume: true });
  return { says: `${last.title} بصوت ${last.artist}`, note: "من حيث توقّفت", live: "surah", undo: { kind: "resumed" } };
}
function sleep(args: Args): Did {
  const n = Number(args.minutes);
  if (!getListenState().current) return no(radioNow() !== null ? "مؤقّت النوم يعمل مع التلاوات، لا مع الراديو." : "لا تلاوة تعمل الآن لتوقَف.");
  letSound();
  setSleepTimer(n);
  return { says: `تتوقف التلاوة بعد ${arCount(n, { one: "دقيقة", two: "دقيقتين", few: "دقائق" })}.`, undo: { kind: "sleep" } };
}

// ---- the Quran
async function markAyah(args: Args): Promise<Did> {
  const s = Number(args.surah), a = Number(args.ayah);
  if (a > surahSize(s)) return no(`سورة ${surahName(s)} ${ayahsOf(surahSize(s))} فقط.`);
  const was = q2().marks[markKey(s, a)] ?? null;
  if (was?.bookmark) return { says: `على سورة ${surahName(s)}، الآية ${arNum(a)} علامة من قبل.`, open: at("علاماتي", "/quran/marks") };
  q2().setMark(s, a, { bookmark: true });
  return { says: `وُضعت علامة على سورة ${surahName(s)}، الآية ${arNum(a)}.`, undo: { kind: "mark", s, a, was }, open: at("افتحها", `/quran/read/${s}?a=${a}`) };
}
async function logPages(args: Args, { now = new Date() }: HandWorld): Promise<Did> {
  const want = Number(args.pages), meta = await loadQuran2Meta(), bits = decodeBits(q2().khatma.bits), next = firstUnread(meta, bits);
  if (!next) return no("ختمتك مكتملة. ابدأ ختمة جديدة لتُسجَّل فيها.", at("الختمة", "/quran/khatma"));
  // The next pages not read yet, in the order of the mushaf, from where the khatma stands.
  const shares = pageShares(meta, bits), from = pageOf(meta, next[0], next[1]), list = Array.from({ length: 604 }, (_, i) => i + 1).filter((p) => p >= from && shares[p - 1]! < 1).slice(0, want);
  const fresh = list.flatMap((p) => { const [a, b] = pageRange(meta, p); return Array.from({ length: b - a + 1 }, (_, i) => a + i); }).filter((i) => !hasBit(bits, i));
  const day = getLocalDateKey(now), before = store(), ibadah = ibadahDayKeyOf(before);
  const undo: Undo = { kind: "pages", bits: fresh, day, finished: q2().khatma.finished.length, ticked: null, streak: { was: before.quranStreak, date: before.quranLastReadDate, ibadah, ayahs: before.quranDailyAyahs[ibadah] ?? null } };
  q2().markRead(fresh, day);
  // They count in the khatma, its plan and the days in a row. The ayahs of «المتصدرون» are only those read in the app itself.
  before.recordQuranRead(0);
  const plan = { startISO: before.khatmaStartISO, days: before.khatmaDays, version: before.khatmaScheduleVersion, done: before.khatmaDone, dailyAyahs: { [day]: q2().readLog[day] ?? 0 } };
  // The plan counts ayahs; whoever tells of pages has done the day when the pages are the day's.
  if (before.khatmaStartISO && before.khatmaDays && !before.khatmaDone[day] && (isKhatmaDayRead(plan, day) || list.length >= Math.ceil(604 / before.khatmaDays))) { before.setKhatmaDone(day, true); if (store().khatmaDone[day]) undo.ticked = day; }
  const left = pageShares(meta, decodeBits(q2().khatma.bits)).filter((x) => x < 1).length, [first, last] = [list[0]!, list.at(-1)!];
  return { says: `سُجّلت ${pagesOf(list.length)} في ختمتك.`, rows: [["الصفحات", first === last ? arNum(first) : last - first + 1 === list.length ? `من ${arNum(first)} إلى ${arNum(last)}` : `بين ${arNum(first)} و${arNum(last)}`], ["بقي", left ? pagesOf(left) : "لا شيء: تمّت الختمة، تقبّل الله"]], note: "تُحسب في ختمتك. أما «المتصدرون» فيحسب ما قُرئ داخل التطبيق.", undo, open: at("الختمة", "/quran/khatma") };
}
async function setKhatma(args: Args, { now = new Date() }: HandWorld): Promise<Did> {
  const left = pageShares(await loadQuran2Meta(), decodeBits(q2().khatma.bits)).filter((x) => x < 1).length, length = Number(args.in_days), today = getLocalDateKey(now), startISO = args.starts === "tomorrow" ? addDays(today, 1) : today, s = store();
  const undo: Undo = { kind: "khatma", was: { startISO: s.khatmaStartISO, days: s.khatmaDays, version: s.khatmaScheduleVersion, done: s.khatmaDone, goal: q2().khatma.goalDays }, startISO, days: length };
  s.setKhatmaPlan({ startISO, days: length });
  q2().setKhatmaGoal(length);
  return { says: `خطة ختمة في ${daysOf(length)}${startISO === today ? "، تبدأ اليوم" : "، تبدأ غدًا"}.`, rows: [["كل يوم", `نحو ${pagesOf(Math.ceil((left || 604) / length))}`], ...(left && left < 604 ? [["بقي من ختمتك", pagesOf(left)] as [string, string]] : [])], ...(!left ? { note: "ختمتك السابقة تمّت، تقبّل الله. ابدأ الجديدة من صفحة الختمة." } : undo.was.days ? { note: `كانت خطتك ${daysOf(undo.was.days)}، والتراجع يعيدها.` } : {}), undo, open: at("الختمة", "/quran/khatma") };
}
function finishPortion({ now = new Date() }: HandWorld): Did {
  const s = store(), day = getLocalDateKey(now);
  if (!s.khatmaStartISO || !s.khatmaDays || !isKhatmaDateWithinPlan(day, s.khatmaStartISO, s.khatmaDays)) return no("لا خطة ختمة تعمل اليوم.", at("ضع خطة", "/quran/khatma"));
  if (s.khatmaDone[day]) return { says: "ورد الختمة لليوم مسجّل من قبل.", open: at("الختمة", "/quran/khatma") };
  s.setKhatmaDone(day, true);
  return { says: "سُجّل ورد الختمة لليوم. تقبّل الله.", undo: { kind: "portion", day }, open: at("الختمة", "/quran/khatma") };
}

// ---- prayers
function dayFor(args: Args, prayer: Prayer, { now = new Date(), timings }: HandWorld): { iso: string; label: string } | string {
  const today = getLocalDateKey(now), minute = now.getHours() * 60 + now.getMinutes(), time = (p: Prayer) => parseClockToMinutes(timings?.[PRAYER[p]] ?? "");
  const said = args.day === undefined ? null : args.day === "today" ? today : args.day === "yesterday" ? addDays(today, -1) : args.day === "tomorrow" ? addDays(today, 1) : String(args.day);
  // After midnight and before the Fajr, «سجّل العشاء» is about the night that is ending.
  const iso = said ?? (minute < (time("fajr") ?? 240) && prayer !== "fajr" ? addDays(today, -1) : today), back = daysBetween(iso, today);
  if (back < 0) return "هذا اليوم لم يأتِ بعد.";
  if (back > 30) return "أسجّل الصلوات لآخر ٣٠ يومًا فقط.";
  if (!back && minute < (time(prayer) ?? 0)) return `لم يدخل وقت ${PRAYER_NAMES[prayer]} اليوم بعد.`;
  return { iso, label: back === 0 ? "اليوم" : back === 1 ? "أمس" : `يوم ${DAY_NAMES[(Object.keys(WEEKDAY) as Weekday[])[new Date(`${iso}T12:00:00`).getDay()]!]}` };
}
function logPrayer(args: Args, world: HandWorld): Did {
  const prayer = args.prayer as Prayer, day = dayFor(args, prayer, world);
  if (typeof day === "string") return no(day, at("مواقيت الصلاة", "/prayer-times"));
  const s = store(), key = PRAYER[prayer], had = s.prayerLog[day.iso]?.[key] === true, says = `سُجّلت صلاة ${PRAYER_NAMES[prayer]} ${day.label}`;
  const undo: Extract<Undo, { kind: "prayer" }> = { kind: "prayer", day: day.iso, prayer: key, had };
  if (!had) s.setPrayerLogged(day.iso, key, true);
  // The ranks of a prayer are kept in «المحاسبة», in the ladder the person chose there. Nobody is guessed to be a man or a woman.
  const rung = args.how === "in_time" && s.muhasabaGender ? 1 : args.how === "jamaa" && s.muhasabaGender === "male" ? 2 : 0, log = `${day.iso}|${prayer}`, was = s.muhasabaLog[log] ?? null;
  if (rung && (was ?? 0) < rung) { s.setMuhasaba(day.iso, prayer, rung); undo.rung = { id: prayer, was, now: rung }; }
  const how = undo.rung || (rung && was !== null) ? (args.how === "jamaa" ? " في جماعة" : " في وقتها") : "";
  if (had && !undo.rung) return { says: `صلاة ${PRAYER_NAMES[prayer]} ${day.label} مسجّلة من قبل.`, open: at("المحاسبة", "/muhasaba") };
  return { says: `${says}${how}. تقبّل الله.`, ...(args.how && args.how !== "late" && !how ? { note: "مرتبة الأداء (في وقتها، في جماعة) تُكتب في «المحاسبة»." } : prayer === "dhuhr" && new Date(`${day.iso}T12:00:00`).getDay() === 5 ? { note: "وصلاة الجمعة تُسجَّل في أثر مكان الظهر." } : {}), undo, open: args.how && !how ? at("المحاسبة", "/muhasaba") : at("الإحصاءات", "/insights") };
}
const prayersOf = (n: number, p: Prayer, two = "صلاتا") => { const name = PRAYER_NAMES[p].replace(/^ال/, ""); return n === 1 ? `صلاة ${name} واحدة` : n === 2 ? `${two} ${name}` : `${arNum(n)} ${n <= 10 ? "صلوات" : "صلاة"} ${name}`; };
function logQadaa(args: Args): Did {
  const prayer = args.prayer as Prayer, n = Number(args.count ?? 1), key = `p:${prayer}`;
  store().logQadaa(key, n);
  const s = store(), left = Math.max(0, (s.qadaaOwed[key] ?? 0) - (s.qadaaDone[key] ?? 0));
  return { says: `سُجّل قضاء ${prayersOf(n, prayer, "صلاتي")}. تقبّل الله.`, ...(s.qadaaOwed[key] ? { rows: [[`بقي من ${PRAYER_NAMES[prayer]}`, arNum(left)]] as Deed["rows"] } : {}), undo: { kind: "qadaa", key, n, day: ibadahDayKeyOf(s) }, open: at("القضاء", "/qadaa") };
}
function oweQadaa(args: Args): Did {
  const prayer = args.prayer as Prayer, n = Number(args.count ?? 1), key = `p:${prayer}`, before = store().qadaaOwed[key] ?? 0;
  store().setQadaaOwed({ [key]: before + n });
  const added = (store().qadaaOwed[key] ?? 0) - before;
  return added > 0 ? { says: `أُضيف إلى القضاء: ${prayersOf(added, prayer)}.`, undo: { kind: "owed", key, n: added }, open: at("القضاء", "/qadaa") } : no("بلغ القضاء أكبر عدد يحفظه أثر.", at("القضاء", "/qadaa"));
}

// ---- the wird, the sebha, the adhkar
const near = <T,>(list: T[], name: (x: T) => string, said: string): T[] => { const want = fold(said), same = list.filter((x) => fold(name(x)) === want); return same.length ? same : list.filter((x) => { const f = fold(name(x)); return want.length > 2 && (f.includes(want) || want.includes(f)); }); };
function logWird(args: Args): Did {
  const s = store(), found = near(Object.values(s.wirdItems), (i) => i.title, String(args.item));
  if (found.length !== 1) return no(found.length ? `في وِردك أكثر من بند باسم «${args.item}».` : `ليس في وِردك بند باسم «${args.item}».`, at("وِردي", "/wird"));
  const item = found[0]!, day = ibadahDayKeyOf(s), have = countOn(s.wirdLog, item, day, seenByApp);
  // Asked for it whole when the app has already seen it done, there is nothing to add.
  if (args.count === undefined && have >= item.target) return { says: `أتممت «${item.title}» اليوم من قبل. تقبّل الله.`, open: at("وِردي", "/wird") };
  const n = Number(args.count ?? item.target - countOn(s.wirdLog, item, day));
  s.adjustWird(item.id, n, day);
  return { says: `سُجّل في وِردك: ${item.title}.`, rows: [["اليوم", `${arNum(countOn(store().wirdLog, item, day, seenByApp))} من ${arNum(item.target)} ${item.unit}`]], undo: { kind: "wird", id: item.id, day, n }, open: at("وِردي", "/wird") };
}
const SEBHA: Record<string, string> = Object.fromEntries([["سبحان الله", "subhanallah"], ["الحمد لله", "alhamdulillah"], ["لا إله إلا الله", "la_ilaha_illallah"], ["الله أكبر", "allahu_akbar"]].map(([d, k]) => [fold(d!), k!]));
function openSebha(args: Args): Did {
  const to = at("افتح السبحة", "/sebha");
  if (!args.dhikr) return { says: "السبحة", open: to };
  const s = store(), dhikr = String(args.dhikr), target = Number(args.target ?? 100), was = { selected: s.sebhaSelected, target: s.sebhaTarget, custom: s.sebhaCustom }, own = SEBHA[fold(dhikr)];
  if (own && [33, 100, 1000].includes(target)) { s.setSebhaSelected(own); s.setSebhaTarget(target); } else { s.setSebhaCustom({ phrase: dhikr, target }); s.setSebhaSelected("custom"); }
  return { says: `السبحة على «${dhikr}»، والهدف ${arNum(target)}.`, undo: { kind: "sebha", ...was, now: sebhaNow() }, open: to };
}
const sebhaNow = (): string => { const s = store(); return JSON.stringify([s.sebhaSelected, s.sebhaTarget, s.sebhaCustom]); }, lookNow = (): string => { const { ufuqPalette, theme } = store().prefs; return JSON.stringify([ufuqPalette, theme]); };

// ---- reminders
/** Where a reminder leads when it is touched. Only words that can mean nothing else: «ورد لأمي» is flowers, and «شارع الملك» is a street. */
const LINKS: Array<[RegExp, string, CustomReminder["category"]]> = [
  [/اذكار (?:الصباح|الصبح)/, "/c/morning", "dhikr"], [/اذكار المسا/, "/c/evening", "dhikr"], [/اذكار النوم/, "/c/sleep", "dhikr"], [/(?:^| )الكهف(?: |$)/, "/quran/read/18", "quran"], [/(?:^|سوره |اقرا |قراءه |قرايه |تبارك )(?:الملك|تبارك)(?: قبل النوم)?$/, "/quran/read/67", "quran"],
  [/(?:^| )(?:وردي|الورد|ورد (?:القران|اليوم|الختمه)|القران|قران|الختمه|ختمتي|المصحف|تلاوه|التلاوه)(?: |$)/, "/quran/khatma", "quran"], [/(?:^| )(?:ال)?(?:تسبيح|استغفار|سبحه|ذكر الله)(?: |$)/, "/sebha", "dhikr"],
  [/(?:^| )(?:ال)?(?:صيام|صوم|سحور|اصوم)(?: |$)/, "", "fast"], [/(?:^| )(?:ال)?(?:صلاه|اصلي|ضحي|وتر|تهجد|قيام الليل)(?: |$)/, "", "salat"], [/(?:^| )(?:ال)?(?:دعا|ادعيه)(?: |$)|ادعو (?:الله|ربي|ربنا)/, "/duas", "dua"],
];
const hm = (minutes: number): string => { const m = ((minutes % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
async function addReminder(args: Args, { now = new Date(), timings }: HandWorld): Promise<Did> {
  const title = String(args.title), prayer = args.prayer as Prayer | undefined, offset = Number(args.offset ?? 0), on = (args.days ?? []) as Array<Weekday | "daily">, daily = on[0] === "daily", today = getLocalDateKey(now), known = at("التذكيرات", "/reminders");
  if (prayer && on.length && !daily) return no("أربط التذكير بالصلاة كل يوم. ولأيام بعينها قل لي الساعة.");
  const link = LINKS.find(([r]) => r.test(fold(title))), wake = args.wake === "yes", base = { title, category: link?.[2] ?? ("custom" as const), ...(link?.[1] ? { deeplink: { route: link[1] } } : {}), ...(wake ? { notification: { wake: true } } : {}) };
  const said = args.day === undefined ? null : args.day === "today" ? today : args.day === "tomorrow" ? addDays(today, 1) : args.day === "yesterday" ? addDays(today, -1) : String(args.day);
  let time = args.time ? String(args.time) : undefined, day = said ?? today;
  if (!on.length) {
    // Once, by a prayer: at its hour that day. A reminder that is tied to a prayer in the app comes every day.
    if (prayer) {
      const adhan = parseClockToMinutes(timings?.[PRAYER[prayer]] ?? "");
      if (adhan === null) return no("لم تصل مواقيت الصلاة إلى أثر بعد، فقل لي الساعة.", at("مواقيت الصلاة", "/prayer-times"));
      time = hm(adhan + offset); day = addDays(day, Math.floor((adhan + offset) / 1440));
    }
    const passed = day < today || (day === today && (parseClockToMinutes(time ?? "") ?? 0) <= now.getHours() * 60 + now.getMinutes());
    // An hour that has passed today means tomorrow, unless they said which day.
    if (passed && said) return no(said < today ? "هذا اليوم مضى." : "هذه الساعة مضت.");
    if (passed) day = addDays(day, 1);
  }
  const list: Array<Parameters<typeof addCustomReminder>[0]> = !on.length ? [{ ...base, repeat: "once", atTimeOfDay: time, startDate: day }]
    : prayer ? [{ ...base, repeat: "prayer_aligned", anchorKey: prayer, anchorOffsetMinutes: offset }]
      : daily ? [{ ...base, repeat: "daily", atTimeOfDay: time }] : on.map((d) => ({ ...base, repeat: "weekly" as const, atTimeOfDay: time, dayOfWeek: WEEKDAY[d as Weekday] }));
  // The app's own clock says when it will first come. What would never come is not promised.
  const first = list.flatMap((r) => nextOccurrences({ ...r, id: "new", enabled: true, createdAt: "", updatedAt: "" } as CustomReminder, { count: 1, now, prayerTimes: timings })).sort((a, b) => a.getTime() - b.getTime())[0];
  if (!first && !(prayer && !timings)) return no("لم أفهم هذا الموعد. قل لي اليوم والساعة.", known);
  const when = on.length > 1 ? `${everyWeek(on.map((d) => WEEKDAY[d as Weekday]))}، ${format12h(time ?? "")}` : `${reminderWhen(list[0]!, now)}${prayer && !on.length ? ` (${byPrayer(prayer, offset)})` : ""}`;
  if (store().customReminders.some((r) => r.enabled && isWake(r) === wake && fold(r.title) === fold(title) && list.some((l) => reminderWhen(l, now) === reminderWhen(r, now)))) return { says: `«${title}» في تذكيراتك من قبل: ${when}.`, open: known };
  const ids = list.map((r) => addCustomReminder(r)), allowed = await requestCustomReminderPermission().catch(() => false);
  const rows: Deed["rows"] = [["الموعد", when], ...(on.length && first ? [["أول مرة", `${dayLabel(getLocalDateKey(first), now)}${prayer ? `، ${format12h(hm(first.getHours() * 60 + first.getMinutes()))}` : ""}`] as [string, string]] : [])];
  return { says: `${wake ? "سأوقظك" : "سأذكّرك"}: ${title}.`, rows, ...(wake ? { live: "wake" as const } : {}), ...(allowed ? {} : { note: "الإشعارات مقفلة لأثر. اسمح بها من إعدادات الهاتف ليصلك التذكير." }), undo: { kind: "added", ids }, open: known };
}
/** The reminder that was meant, with its other days when it comes on several. */
function meant(title: string): CustomReminder[] | string {
  const found = near(store().customReminders, (r) => r.title, title), names = new Set(found.map((r) => fold(r.title)));
  return names.size === 1 ? found : names.size ? `أكثر من تذكير فيه «${title}». اختره من صفحة التذكيرات.` : `لا تذكير باسم «${title}».`;
}
function dropReminder(args: Args, off: boolean): Did {
  const list = meant(String(args.title)), to = at("التذكيرات", "/reminders");
  if (typeof list === "string") return no(list, to);
  const on = off ? list.filter((r) => r.enabled) : list, name = list[0]!.title;
  if (!on.length) return { says: `تذكير «${name}» متوقف من قبل.`, open: to };
  if (off) { for (const r of on) toggleCustomReminder(r.id, false); return { says: `أُوقف تذكير «${name}».`, undo: { kind: "turned off", ids: on.map((r) => r.id) }, open: to }; }
  const was = store().customReminders.flatMap((reminder, place) => (on.includes(reminder) ? [{ reminder, place }] : []));
  for (const r of on) deleteCustomReminder(r.id);
  return { says: `أُلغي تذكير «${name}».`, undo: { kind: "removed", was }, open: to };
}

// ---- the app itself
function look(args: Args): Did {
  const p = store().prefs, night = args.mode === "night", before = lookNow();
  store().setPrefs(p.designMode === "ufuq" ? { ufuqPalette: night ? "night" : "day" } : { theme: night ? "dark" : "light" });
  const now = lookNow(), says = night ? "أثر الآن بمظهر الليل." : "أثر الآن بمظهر النهار.", open = at("المظهر", "/settings/appearance");
  return now === before ? { says, open } : { says, undo: { kind: "look", ufuqPalette: p.ufuqPalette, theme: p.theme, now }, open };
}
function textSize(args: Args): Did {
  const was = store().prefs.fontScale, size = Math.round(Math.min(1.6, Math.max(0.9, was + (args.size === "bigger" ? 0.15 : -0.15))) * 100) / 100;
  if (size === was) return no(args.size === "bigger" ? "هذا أكبر حجم لنص الأذكار والأحاديث." : "هذا أصغر حجم لنص الأذكار والأحاديث.");
  store().setPrefs({ fontScale: size });
  // The app's own setting: it sizes the adhkar and the hadith, and the phone's setting sizes the rest.
  return { says: `حجم نص الأذكار والأحاديث الآن ${arNum(Math.round(size * 100))}٪.`, note: "ولتكبير كل التطبيق، كبّر الخط من إعدادات الهاتف.", undo: { kind: "size", was, now: size }, open: at("المظهر", "/settings/appearance") };
}
function remember(args: Args): Did {
  const text = String(args.note), known = readAbout().notes, note = addNote(text), to = at("ما يعرفه أثر عنك", "about");
  if (note) return { says: `سأتذكّر: «${note.text}».`, note: "يُرسل مع أسئلتك ليناسبك الجواب، وتستطيع حذفه متى شئت.", undo: { kind: "note", id: note.id }, open: to };
  return known.length >= NOTES_MOST ? no("امتلأت القائمة. احذف منها شيئًا أولًا.", to) : { says: `أعرف هذا من قبل: «${text}».`, open: to };
}

function run({ action, args }: Order, world: HandWorld): Did | Promise<Did> {
  const s = Number(args.surah), a = Number(args.ayah);
  switch (action) {
    case "play_surah": return playSurah(args);
    case "play_radio": return startRadio();
    case "pause": return pause();
    case "resume": return resume();
    case "sleep_timer": return sleep(args);
    case "open_surah": return args.ayah && a > surahSize(s) ? no(`سورة ${surahName(s)} ${ayahsOf(surahSize(s))} فقط.`, at("افتح السورة", `/quran/read/${s}`)) : { says: `سورة ${surahName(s)}${args.ayah ? `، الآية ${arNum(a)}` : ""}`, open: at("افتح المصحف", `/quran/read/${s}${args.ayah ? `?a=${a}` : ""}`) };
    case "open_page": return { says: `الصفحة ${arNum(Number(args.page))} من مصحف المدينة`, open: at("افتح الصفحة", `/quran/page/${Number(args.page)}`) };
    case "continue_reading": { const last = q2().lastRead; return last ? { says: `حيث توقّفت: سورة ${surahName(last.s)}، الآية ${arNum(last.a)}`, open: at("أكمل القراءة", `/quran/read/${last.s}?a=${last.a}`) } : { says: "أول المصحف", open: at("ابدأ القراءة", "/quran/read/1") }; }
    case "open_tafsir": return a > surahSize(s) ? no(`سورة ${surahName(s)} ${ayahsOf(surahSize(s))} فقط.`) : { says: `تفسير سورة ${surahName(s)}، الآية ${arNum(a)}`, open: at("افتح التفسير", `/quran/tafsir/${s}/${a}`) };
    case "bookmark_ayah": return markAyah(args);
    case "log_pages": return logPages(args, world);
    case "set_khatma": return setKhatma(args, world);
    case "finish_wird": return finishPortion(world);
    case "log_prayer": return logPrayer(args, world);
    case "log_qadaa": return logQadaa(args);
    case "owe_qadaa": return oweQadaa(args);
    case "log_wird": return logWird(args);
    case "open_sebha": return openSebha(args);
    case "open_adhkar": { const g = ADHKAR_NAMES[String(args.group)]!; return { says: g.title, open: at("افتحها", g.to) }; }
    case "add_reminder": return addReminder(args, world);
    case "pause_reminder": return dropReminder(args, true);
    case "remove_reminder": return dropReminder(args, false);
    case "look": return look(args);
    case "text_size": return textSize(args);
    case "open_section": { const p = PLACES.find((x) => x.section === args.section)!; return { says: p.title, open: at("افتحها", p.to) }; }
    case "remember": return remember(args);
  }
}

/** Does one thing, and tells what came of it. It never throws: what fails says so. */
export async function doIt(id: string, order: Order, world: HandWorld = {}): Promise<Deed> {
  const base = { id, order, at: (world.now ?? new Date()).getTime() };
  try { const { failed, ...did } = await run(order, world); return { ...base, state: failed ? "failed" : "done", ...did }; } catch { return { ...base, state: "failed", says: "تعذّر ذلك الآن." }; }
}

/** What people often ask for after this. Each is said as the front door understands it. */
export function nextWishes({ deeds = [] }: { deeds?: Deed[] }): string[] {
  const done = deeds.filter((d) => d.state === "done"), one = done.length === 1 ? done[0]! : null;
  switch (one?.order.action) {
    case "play_surah": return [`ذكّرني بسورة ${surahName(Number(one.order.args.surah))} كل جمعة الساعة ٩ صباحًا`, one.says.includes("الحصري") ? "خليها بصوت المنشاوي" : "خليها بصوت الحصري"];
    case "log_pages": return ["كم بقي لي من الختمة؟"];
    case "set_khatma": return ["ذكّرني بورد القرآن كل يوم بعد الفجر"];
    case "log_prayer": return ["افتح أذكار بعد الصلاة"];
    case "add_reminder": return ["ما هي تذكيراتي؟"];
    default: return [];
  }
}

/** What an «open» leads to at once, when it was the whole of what was asked. */
export const leadsTo = (deed: Deed): string | null => (/^(?:open_|continue_)/.test(deed.order.action) && deed.state === "done" && deed.open ? deed.open.to : null);

const LIVING: ReadonlySet<Undo["kind"]> = new Set(["played", "radio", "paused", "resumed", "sleep"]);
/** Whether taking it back still means what it meant: two hours for what plays, two days for what was written down. */
export const mayTakeBack = (deed: Deed, now = Date.now()): boolean => deed.state === "done" && deed.undo !== undefined && now - deed.at < (LIVING.has(deed.undo.kind) ? 2 : 48) * 3_600_000;

/** Takes one thing back. Answers with null when it is done, or with why it could not be. */
export function takeBack(deed: Deed): string | null {
  const u = deed.undo, s = store(), LATER = "تغيّر هذا بعد ذلك، فعدّله من صفحته.";
  if (!u || deed.state !== "done") return "لا شيء ليُتراجع عنه.";
  switch (u.kind) {
    case "played": stopListen(); if (u.radio !== null) playRadio(u.radio); else if (u.was) playTrack(u.was, { resume: true }); return null;
    case "radio": stopRadio(); if (u.was) playTrack(u.was, { resume: true }); return null;
    case "paused": if (u.radio !== null) playRadio(u.radio); else if (getListenState().current) resumeListen(); else return LATER; return null;
    case "resumed": pauseListen(); return null;
    case "sleep": setSleepTimer(0); return null;
    case "mark": {
      const now = q2().marks[markKey(u.s, u.a)];
      if (!now?.bookmark) return LATER;
      q2().setMark(u.s, u.a, { bookmark: Boolean(u.was?.bookmark) });
      return null;
    }
    case "pages": {
      const st = q2(), bits = decodeBits(st.khatma.bits), mine = u.bits.filter((i) => hasBit(bits, i));
      if (mine.length !== u.bits.length) return LATER;
      for (const i of mine) bits[i >> 3]! &= ~(1 << (i & 7));
      const readLog = { ...st.readLog }, still = (readLog[u.day] ?? 0) - mine.length;
      if (still > 0) readLog[u.day] = still; else delete readLog[u.day];
      useQ2Store.setState({ khatma: { ...st.khatma, bits: encodeBits(bits), finished: st.khatma.finished.slice(0, Math.max(u.finished, st.khatma.finished.length - 1)) }, readLog });
      // The days in a row go back only if nothing else was read today.
      const { ibadah, ayahs, was, date } = u.streak;
      if (still <= 0 && (s.quranDailyAyahs[ibadah] ?? 0) === (ayahs ?? 0)) { const daily = { ...s.quranDailyAyahs }; if (ayahs === null) delete daily[ibadah]; useNoorStore.setState({ quranDailyAyahs: daily, quranStreak: was, quranLastReadDate: date }); }
      if (u.ticked) useNoorStore.setState((x) => { const done = { ...x.khatmaDone }; delete done[u.ticked!]; return { khatmaDone: done }; });
      return null;
    }
    case "khatma": {
      if (s.khatmaStartISO !== u.startISO || s.khatmaDays !== u.days) return LATER;
      useNoorStore.setState({ khatmaStartISO: u.was.startISO, khatmaDays: u.was.days, khatmaScheduleVersion: u.was.version, khatmaDone: u.was.done });
      q2().setKhatmaGoal(u.was.goal);
      return null;
    }
    case "portion": useNoorStore.setState((x) => { const done = { ...x.khatmaDone }; delete done[u.day]; return { khatmaDone: done }; }); return null;
    case "prayer": {
      if (!u.had) useNoorStore.setState((x) => { const log = { ...x.prayerLog }, day = { ...log[u.day] }; delete day[u.prayer]; if (Object.keys(day).length) log[u.day] = day; else delete log[u.day]; return { prayerLog: log }; });
      if (u.rung && store().muhasabaLog[`${u.day}|${u.rung.id}`] === u.rung.now) s.setMuhasaba(u.day, u.rung.id, u.rung.was);
      return null;
    }
    case "qadaa": {
      if (ibadahDayKeyOf(s) !== u.day || (s.qadaaDone[u.key] ?? 0) < u.n) return LATER;
      for (let i = 0; i < u.n; i++) store().undoQadaa(u.key);
      return null;
    }
    case "owed": s.setQadaaOwed({ [u.key]: Math.max(0, (s.qadaaOwed[u.key] ?? 0) - u.n) }); return null;
    case "wird": if (!(u.id in s.wirdItems)) return LATER; s.adjustWird(u.id, -u.n, u.day); return null;
    case "sebha": if (sebhaNow() !== u.now) return LATER; s.setSebhaCustom(u.custom); s.setSebhaTarget(u.target); s.setSebhaSelected(u.selected); return null;
    case "added": for (const id of u.ids) deleteCustomReminder(id); return null;
    case "removed": for (const { reminder, place } of u.was) restoreCustomReminder(reminder, place); return null;
    case "turned off": for (const id of u.ids) toggleCustomReminder(id, true); return null;
    case "look": if (lookNow() !== u.now) return LATER; s.setPrefs({ ufuqPalette: u.ufuqPalette, theme: u.theme }); return null;
    case "size": if (s.prefs.fontScale !== u.now) return LATER; s.setPrefs({ fontScale: u.was }); return null;
    case "note": removeNote(u.id); return null;
  }
}
