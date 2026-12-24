/**
 * A recogniser writes down what a word sounded like: «سليت» for «صليت», «سورة
 * فيس» for «سورة يس». Here a command that came out crooked is put straight, by
 * the sounds that are mistaken for one another, and only into words that the
 * front door knows. What changes something in the app is asked about first.
 */
import type { Order } from "../../supabase/functions/athar2/phone";
import { SURAHS } from "../../supabase/functions/athar2/texts";
import { fold } from "../../supabase/functions/athar2/words";
import { showsDistress } from "@/lib/companionDistress";
import { clockAt, numberAt } from "./names";
import { type Understood, understand, type World } from "./understand";

/** What was heard, and what else it may have been. */
export type Heard = { text: string; others: string[] };

// ---- how near two words sound

const KIN = ["سصث", "تطه", "دضظ", "زذظ", "حهخ", "كق", "اع", "غخ", "نم", "يى"], WEAK = new Set("اوي");
const kin = (a: string, b: string): boolean => KIN.some((k) => k.includes(a) && k.includes(b));
/** 0 for the same sound, 1 for nothing alike. Long vowels are easily lost, and one is easily added. */
export function apartBy(a: string, b: string): number {
  if (a === b) return 0;
  const n = a.length, m = b.length, row = Array.from({ length: m + 1 }, (_, j) => j), cost = (c: string) => (WEAK.has(c) ? 0.4 : c === "ه" || c === "ن" ? 0.7 : 1);
  row[0] = 0; for (let j = 1; j <= m; j++) row[j] = row[j - 1]! + cost(b[j - 1]!);
  for (let i = 1; i <= n; i++) { let before = row[0]!; row[0] = before + cost(a[i - 1]!); for (let j = 1; j <= m; j++) { const up = row[j]!, x = a[i - 1]!, y = b[j - 1]!; row[j] = Math.min(up + cost(x), row[j - 1]! + cost(y), before + (x === y ? 0 : kin(x, y) ? 0.3 : WEAK.has(x) && WEAK.has(y) ? 0.3 : 1)); before = up; } }
  return row[m]! / Math.max(n, m);
}
const bare = (w: string): string => w.replace(/^(?:وال|بال|لل|ال)(?=..)/, "");
const near = (heard: string, word: string): number => Math.min(apartBy(heard, word), apartBy(bare(heard), bare(word)) + 0.02);

// ---- the words the front door knows

const split = (t: string): string[] => fold(t.replace(/\|/g, " ")).split(" ");
/** Said at the beginning: what to do. */
const VERBS = split("شغل شغلي سمعني وقف أوقف كمل أكمل افتح وريني سجل صليت قريت قرأت ذكرني فكرني نبهني صحيني احذف الغ شيل تراجع سبح كبر صغر علم اعرض");
const NAMES = split("سورة آية التلاوة الراديو الإذاعة الأذكار أذكار الصباح المساء النوم الاستيقاظ القبلة المصحف القرآن الختمة ختمة القضاء قضاء الورد وردي التذكيرات تذكيراتي تذكير الدوا المواقيت مواقيت الصلاة صلاة أذان تفسير صفحة صفحات جزء أجزاء الخط الوضع الليلي النهاري الفجر الظهر العصر المغرب العشاء العشا الضحى الوتر السحور القيام التهجد الصيام بالصيام للسحور جماعة النهارده بكرة امبارح اليوم غدا أمس كل يوم الأسبوع الشهر الساعة ساعة نص نصف ربع دقيقة دقائق الصبح صباحا مساء بالليل بصوت بعد قبل متى كم كام فاضل باقي فين وصلت عندي عليا فاتتني إني أني كيف يومي في من على لي مرة مية إلى سبحان الله الحمد لله أكبر أستغفر لا إله إلا");
const DAYS = split("الأحد الاثنين الثلاثاء الأربعاء الخميس الجمعة السبت"), HOUR = /^\d+$/;
const KNOWN = [...new Set([...VERBS, ...NAMES, ...DAYS])], KNOWS = new Set(KNOWN), SURAH = SURAHS.map(fold);
/** Two words heard where one was said, or one where there were two. */
const JOINED: Array<[RegExp, string]> = [[/(^| )النهار ?ده(?= |$)/g, "$1النهارده"], [/(^| )(?:نصير|نصر|نص ه) ساعه(?= |$)/g, "$1نص ساعه"], [/(^| )لسحور(?:ي|ه|ك)?(?= |$)/g, "$1للسحور"], [/(^| )التذكيرات (?=ال)/g, "$1تذكير "], [/(\d{1,2}) 00(?= |$)/g, "$1"], [/(^| )يوميا$/g, "$1كيف يومي"]];
/** What people ask to be reminded of. A lone word that sounds like one of these, and is not a word they would mean, is it. */
const TOPICS = ["الضحى", "الوتر", "السحور", "الصيام", "الدوا", "القيام", "الأذكار", "الورد"].map((t) => ({ said: t, key: fold(t) }));

/** The nearest few of some words, when they are near enough. */
const nearest = (word: string, among: readonly string[], far: number): Array<{ word: string; off: number }> => among.flatMap((w) => { if (Math.abs(w.length - word.length) > 4) return []; const off = near(word, w); return off <= far ? [{ word: w, off }] : []; }).sort((a, b) => a.off - b.off).slice(0, 3);
/** A word that may have been another: where it stands, what it may have been, and how far the sounds are. */
type Slip = { at: number; ways: Array<{ word: string; off: number }> };
function slipsIn(words: string[], world: World): Slip[] {
  const out: Slip[] = []; let surah = false;
  words.forEach((w, at) => {
    // After «سورة» only the name of a surah can stand, and after «بصوت» only a reciter's.
    const named = surah; surah = w === "سوره";
    if (named && !SURAH.includes(w)) { const ways = nearest(w, SURAH.filter((n) => !n.includes(" ")), 0.42); if (ways.length) out.push({ at, ways }); return; }
    if (words[at - 1] === "بصوت" || KNOWS.has(w) || HOUR.test(w) || world.reciter(w)) return;
    const ways = nearest(w, at === 0 ? VERBS : KNOWN, w.length < 4 ? 0.26 : 0.31).filter((k) => !(at === 0 && FREE.has(k.word) && k.off > 0.2)); if (ways.length) { out.push({ at, ways }); surah ||= ways[0]!.word === "سوره"; }
  });
  return out.sort((a, b) => a.ways[0]!.off - b.ways[0]!.off).slice(0, 5);
}
/** After these anything may follow, so they prove nothing about what was said: only a word that all but is one of them is taken for it. */
const FREE = new Set(split("ذكرني فكرني نبهني صحيني")), MOST_WAYS = 160;
/** The sentence with as few of its words put straight as the front door needs. What it can already place is left as it was heard. */
function straighten(text: string, world: World): string | null {
  const first = fold(text); let line = first; for (const [r, to] of JOINED) line = line.replace(r, to);
  if (line !== first && understand(line, world)) return line;
  const words = line.split(" ").filter(Boolean), slips = slipsIn(words, world);
  let ways: Array<{ put: Array<[number, string]>; off: number }> = [{ put: [], off: 0 }];
  for (const { at, ways: may } of slips) ways = [...ways, ...ways.flatMap((w) => may.map((k) => ({ put: [...w.put, [at, k.word] as [number, string]], off: w.off + k.off })))].filter((w) => w.off <= 1.1);
  // Put straight, it must be a whole request: a guess is no ground to ask them for the rest of it.
  const tried = ways.filter((w) => w.put.length).sort((a, b) => a.put.length - b.put.length || a.off - b.off).slice(0, MOST_WAYS);
  for (const { put } of tried) { const now = [...words]; for (const [at, w] of put) now[at] = w; const say = now.join(" "), u = understand(say, world); if (u !== null && !("ask" in u)) return say; }
  return null;
}

// ---- what was meant

/** Nothing is lost by doing these at once: they play, open or show. */
const LIGHT = /^(?:play_|open_|continue_|pause|resume|sleep_timer|stop)/;
const isLight = (u: Understood): boolean => "see" in u || "ask" in u || "own" in u || ("do" in u && u.do.every((o: Order) => LIGHT.test(o.action)));
/** These take the place of something, or take it away: a word heard wrongly would cost more than a question. */
const HEAVY = /^(?:set_khatma|remove_reminder|owe_qadaa|remember)$/;
const isHeavy = (u: Understood): boolean => "do" in u && u.do.some((o: Order) => HEAVY.test(o.action));
/** `sure`: it may be done at once. Otherwise the person is asked whether this is what they said. */
export type Meant = { say: string; sure: boolean };
export function whatWasMeant(heard: Heard, world: World): Meant | null {
  const text = heard.text.trim();
  // Someone who may be in danger is not guessed at: their words go on as they were heard.
  if (!text || [text, ...heard.others].some(showsDistress)) return null;
  const topic = lonelyTopic(text, world);
  if (topic) return { say: topic, sure: false };
  const plain = understand(text, world);
  if (plain) return { say: text, sure: !isHeavy(plain) };
  // Another guess of the recogniser's own counts only when it sounds nearly the same.
  for (const other of heard.others.slice(0, 4)) { const u = understand(other, world); if (u && apartBy(fold(text).replace(/ /g, ""), fold(other).replace(/ /g, "")) <= 0.3) return { say: other, sure: isLight(u) }; }
  for (const one of [text, ...heard.others.slice(0, 2)]) { const say = straighten(one, world), u = say ? understand(say, world) : null; if (say && u) return { say, sure: isLight(u) }; }
  return null;
}
/** «ذكّرني بالضحك كل يوم»: understood, and still not what was said. */
function lonelyTopic(text: string, world: World): string | null {
  const m = /^(\S*(?:ذكر|فكر|نبه)\S*\s+(?:ب|لل|ل)?)(?:ال)?(\S+)(\s+(?:كل|يوم|بكر|الساع|قبل|بعد)[\s\S]*)$/.exec(text.trim());
  if (!m) return null;
  const said = fold(`ال${m[2]!}`); if (TOPICS.some((t) => t.key === said)) return null;
  const t = TOPICS.map((t) => ({ t, off: apartBy(said, t.key) })).sort((a, b) => a.off - b.off)[0]!;
  const again = t.off > 0 && t.off <= 0.2 ? `ذكرني ب${t.t.said}${m[3]}` : null;
  return again && understand(again, world) ? again : null;
}

// ---- «نعم», «لا», or one of the choices

const COMMANDS = new Set(VERBS);
const YES = new Set(split("نعم أيوه ايوا آه اه تمام صح صحيح أكيد طبعا ماشي أوكي حاضر yes ok yeah")), NO = new Set(split("لا لأ لاء مش كده غلط بلاش no nope"));
/** Said beside a yes or a no, and changing nothing. */
const BESIDE = new Set(split("شكرا يا أثر الآن دلوقتي هلأ الحين هذا كله خلاص بعدين لاحقا ليس مو أريد عايز عايزة أبغى الله يخليك thanks thank you not now later"));
/** «الأولى», «التاني»: which of them, by its place. */
const PLACES: Array<Set<string>> = ["الأول الأولى أول الأولاني الأولانية first", "الثاني الثانية التاني التانية تاني second", "الثالث الثالثة التالت التالتة تالت third", "الرابع الرابعة fourth"].map((w) => new Set(split(w))), LAST = new Set(split("الأخير الأخيرة آخر last"));
/** The numbers in some words, in figures or spelt out: «العاشرة» and «١٠» are one, and ٩ is never near ١٠. */
function numbersIn(words: string[]): string {
  const out: string[] = [];
  for (let i = 0; i < words.length;) { const c = clockAt(words, i), n = c ? null : numberAt(words, i); if (c) out.push(`${c.value.hour % 12}:${c.value.minute}`); else if (n) out.push(String(n.value)); i = c?.to ?? n?.to ?? i + 1; }
  return out.join(" ");
}
/** What the person answered to a question of the phone's own: the number of a choice, "no", "yes" when that does not say which, or null when they said something else. */
export function answerOf(heard: Heard, labels: string[]): number | "no" | "yes" | null {
  const plain = (t: string) => fold(t).split(" ").filter(Boolean).map((w) => w.replace(/^ب(?=...)/, "").replace(/^نص$/, "نصف"));
  for (const one of [heard.text, ...heard.others]) {
    const said = fold(one).split(" ").filter(Boolean), words = plain(one);
    if (!words.length || words.length > 8) continue;
    const count = numbersIn(said), all = labels.map((l, i) => ({ i, words: plain(l), count: numbersIn(fold(l).split(" ")) }));
    // A command is a command, even where a question was waiting; unless it is one of the choices, in its own words.
    if (COMMANDS.has(said[0]!)) { const [it, other] = all.filter((l) => l.count === count).map((l) => ({ i: l.i, off: apartBy(words.join(""), l.words.join("")) })).sort((a, b) => a.off - b.off); if (it && it.off <= 0.15 && (!other || other.off - it.off > 0.08)) return it.i; continue; }
    if (words.length > 6) continue;
    if (labels.length === 2 && fold(labels[0]!) === "نعم") { if (words.some((w) => NO.has(w))) return "no"; if (words.some((w) => YES.has(w))) return 0; }
    else if (said.every((w) => NO.has(w) || YES.has(w) || BESIDE.has(w))) { if (said.some((w) => NO.has(w) || /^(?:بعدين|لاحقا|ليس|not|later)$/.test(w))) return "no"; if (said.some((w) => YES.has(w))) return labels.length === 1 ? 0 : "yes"; }
    // By its place, where the choices are not numbers themselves: there «الثانية» is an hour.
    if (words.length <= 2 && all.every((l) => !l.count)) { const at = PLACES.findIndex((p) => said.some((w) => p.has(w))), n = at >= 0 ? at : said.some((w) => LAST.has(w)) ? labels.length - 1 : -1; if (n >= 0 && n < labels.length) return n; }
    const same = count ? all.filter((l) => l.count === count) : [];
    if (same.length === 1) return same[0]!.i;
    const may = count ? same : all, inside = may.filter((l) => words.every((w) => l.words.some((x) => apartBy(w, x) <= 0.2)));
    if (inside.length === 1) return inside[0]!.i;
    const best = may.map((l) => ({ i: l.i, off: apartBy(words.join(""), l.words.join("")) })).sort((a, b) => a.off - b.off);
    if (best[0] && best[0].off <= 0.25 && (best.length === 1 || best[1]!.off - best[0].off > 0.08)) return best[0].i;
  }
  return null;
}
