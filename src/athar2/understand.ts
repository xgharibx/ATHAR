/**
 * The front door. A clear command, or a plain question about the person's own
 * day, is understood here on the phone and answered at once: no AI takes part
 * and nothing is sent. Every word must be accounted for. When one is not, this
 * steps aside, and the question goes on to Athar untouched.
 */
import { type Args, type Order, readOrder, type RecordName } from "../../supabase/functions/athar2/phone";
import { fold } from "../../supabase/functions/athar2/words";
import { showsDistress } from "@/lib/companionDistress";
import { ADHKAR_BY_NAME, byPrayerAt, type Clock, clock, clockAt, dateAt, dayAway, type Found, lastDay, numberAt, orderAt, type Part, partAt, PLACE_BY_NAME, PRAYER_NAMES, prayerAt, spanAt, speaksOfTime, surahAt, type Weekday, whenAt } from "./names";

export type World = {
  /** Whether the app has a reciter of this name. */
  reciter: (said: string) => boolean;
  /** The person's own wird items and reminders, by title. */
  wird: string[]; reminders: string[]; /** Those of them that wake (src/lib/wakeAlarm.ts). */ wakes?: string[];
  playing: boolean; paused: boolean;
  /** Something was listened to before, so there is a place to go on from. */
  heard?: boolean;
  /** What was done last in this talk. */
  last?: Order;
  now?: Date;
};
/** Each option is the whole request, said again with what was missing; its label is only what was missing. */
export type Understood = { do: Order[] } | { see: RecordName[] } | { ask: string; options: string[]; labels: string[] } | { undo: true } | { own: Own };
/** What Athar has of its own: to be asked again about what was kept, to keep the last answer, and the week looked back on. */
export type Own = "review" | "keep" | "week";

/** Ayahs in each surah. */
const SIZES = "7 286 200 176 120 165 206 75 129 109 123 111 43 52 99 128 111 110 98 135 112 78 118 64 77 227 93 88 69 60 34 30 73 54 45 83 182 88 75 85 54 53 89 59 37 35 38 29 18 45 60 49 62 55 78 96 29 22 24 13 14 11 11 18 12 12 30 52 52 44 28 28 20 56 40 31 50 40 46 42 29 19 36 25 22 17 19 26 30 20 15 21 11 8 8 19 5 8 8 11 11 8 3 9 5 4 7 3 6 3 5 4 5 6".split(" ").map(Number);
export const surahSize = (s: number): number => SIZES[s - 1] ?? 0;
/** Where each juz begins. */
const JUZ = "1:1 2:142 2:253 3:93 4:24 4:148 5:82 6:111 7:88 8:41 9:93 11:6 12:53 15:1 17:1 18:75 21:1 23:1 25:21 27:56 29:46 33:31 36:28 39:32 41:47 46:1 51:31 58:1 67:1 78:1".split(" ").map((r) => r.split(":").map(Number) as [number, number]);
const DHIKR = ["سبحان الله وبحمده سبحان الله العظيم", "سبحان الله والحمد لله ولا إله إلا الله والله أكبر", "سبحان الله وبحمده", "سبحان الله العظيم", "سبحان الله", "الحمد لله", "لا إله إلا الله وحده لا شريك له", "لا إله إلا الله", "الله أكبر", "أستغفر الله العظيم وأتوب إليه", "أستغفر الله وأتوب إليه", "أستغفر الله العظيم", "أستغفر الله", "لا حول ولا قوة إلا بالله", "اللهم صل وسلم على نبينا محمد", "اللهم صل على محمد", "حسبنا الله ونعم الوكيل"].map((d) => [fold(d), d] as const);

/** The words as they are compared, each with the word it came from, as it was written. */
type Said = { words: string[]; from: number[]; written: string[] };
function hear(text: string): Said {
  const written = text.trim().split(/\s+/), words: string[] = [], from: number[] = [];
  written.forEach((w, i) => { for (const f of fold(w).split(" ").filter(Boolean)) { words.push(f); from.push(i); } });
  return { words, from, written };
}
const folded = new Map<string, string[][]>();
/** The phrases of a list, folded, the longest first. */
const phrases = (list: string): string[][] => { let f = folded.get(list); if (!f) folded.set(list, (f = [...new Set(list.split("|").map(fold))].map((p) => p.split(" ")).sort((a, b) => b.length - a.length))); return f; };

class Cursor {
  at = 0;
  readonly words: string[];
  constructor(words: string[]) { this.words = words; }
  get done(): boolean { return this.at >= this.words.length; }
  eat(list: string): boolean { const p = phrases(list).find((x) => x.every((w, k) => this.words[this.at + k] === w)); if (p) this.at += p.length; return Boolean(p); }
  take<T>(look: (words: string[], i: number) => Found<T> | null): T | null { const f = look(this.words, this.at); if (f) this.at = f.to; return f ? f.value : null; }
}
const one = (action: Order["action"], args: Args = {}): Understood => ({ do: [{ action, args }] });

const LEAD = "يا أثر|أثر|لو سمحت|من فضلك|بالله عليك|ممكن|لو ممكن|هل يمكنك|هل يمكنك أن|عايز|عايزة|عاوز|عاوزة|عايزك|عاوزك|أريد|أريد أن|أريدك أن|أبي|أبغى|أبغي|بدي|محتاج|محتاجة|بليز|طيب|يلا|please|can you|could you|would you|i want to|i want you to|i would like to|hey athar|athar|ok";
const TAIL = "لو سمحت|من فضلك|شكرا|شكرا لك|جزاك الله خيرا|بليز|دلوقتي|الآن|حالا|بقى|كده|يا أثر|لو ممكن|please|now|thanks|thank you|for me";
/** Politeness carries no command. */
function trim(s: Said): Said {
  let { words, from } = s;
  for (let moved = true; moved && words.length;) {
    moved = false;
    for (const p of phrases(LEAD)) if (words.length > p.length && p.every((w, k) => words[k] === w)) { words = words.slice(p.length); from = from.slice(p.length); moved = true; break; }
    for (const p of phrases(TAIL)) if (words.length > p.length && p.every((w, k) => words[words.length - p.length + k] === w)) { words = words.slice(0, -p.length); from = from.slice(0, -p.length); moved = true; break; }
  }
  return { words, from, written: s.written };
}

// ---- places in the Quran
type Ref = { surah: number; ayah?: number };
/** «سورة الكهف», «آية ٢٠ من الكهف», «البقرة آية ٢٨٦», «آخر آية من البقرة», «آية الكرسي», «٢:٢٥٥». */
function refAt(words: string[], i: number): Found<Ref> | null {
  const c = new Cursor(words); c.at = i;
  if (c.eat("آية الكرسي|ayat al kursi|ayatul kursi|ayat ul kursi")) return { value: { surah: 2, ayah: 255 }, to: c.at };
  const last = c.eat("آخر آية|the last ayah");
  const n = last ? null : c.eat("آية|الآية|آية رقم|الآية رقم|ayah|verse") ? c.take(numberAt) : null;
  if (last || n) {
    if (!c.eat("من|في|of|in")) return null;
    const surah = c.take(surahAt);
    return surah && (last || n! <= surahSize(surah)) ? { value: { surah, ayah: last ? surahSize(surah) : n! }, to: c.at } : null;
  }
  if (/^\d{1,3}$/.test(words[i] ?? "") && /^\d{1,3}$/.test(words[i + 1] ?? "")) { const [s, a] = [Number(words[i]), Number(words[i + 1])]; return s >= 1 && a >= 1 && a <= surahSize(s) ? { value: { surah: s, ayah: a }, to: i + 2 } : null; }
  const surah = c.take(surahAt);
  if (!surah) return null;
  const before = c.at;
  c.eat("من");
  if (c.eat("آية|الآية|آية رقم|الآية رقم|من آية|ayah|verse")) { const a = c.take(numberAt); if (a && a <= surahSize(surah)) return { value: { surah, ayah: a }, to: c.at }; }
  return { value: { surah }, to: before };
}
const refArgs = (r: Ref): Args => ({ surah: r.surah, ...(r.ayah ? { ayah: r.ayah } : {}) });

// ---- what can be asked for
const LOG = "سجل|سجلي|سجللي|سجل لي|سجلي لي|دون|دون لي|اكتب لي|علم لي|log|record|mark";
const PLAY = "شغل|شغلي|شغللي|شغل لي|شغلي لي|شغلنا|سمعني|أسمعني|أسمع|اسمع|أستمع إلى|أستمع لـ|اقرأ لي|اقرألي|رتل لي|play|play me|listen to|recite|put on";
const OPEN = "افتح|افتحي|افتحلي|افتح لي|وريني|ورني|خدني على|خذني إلى|خدني لـ|وديني|اذهب إلى|روح|روح على|اعرض|اعرض لي|open|show me|show|go to|take me to";
const STOP = "وقف|وقفي|أوقف|اوقف|اسكت|سكت|اطفي|اقفل|pause|stop";
const SOUND = "التلاوة|الصوت|المشغل|الراديو|الإذاعة|التشغيل|it|the recitation|the radio|the player";
/** Said of what is playing, or of something else altogether («وقف المصحف»). */
const MAYBE_SOUND = "القرآن|السورة|the quran|the surah";
const VOICE = "بصوت|بصوت الشيخ|بصوت القارئ|للشيخ|للقارئ|بتلاوة|بتلاوة الشيخ|by|by sheikh|recited by";

/** `led`: something before it already spoke of playing, so «للمنشاوي» can only be a reciter. By itself, any sentence may begin with «لـ». */
function voice(c: Cursor, world: World, led = true): string | null | undefined {
  const named = (words: string[]): string | null => { for (let n = Math.min(4, words.length - c.at); n > 0; n--) { const name = words.slice(c.at, c.at + n).join(" "); if (world.reciter(name)) { c.at += n; return name; } } return null; };
  if (c.eat(VOICE)) { c.eat("الشيخ|القارئ|sheikh"); return named(c.words); }
  if (!led) return undefined;
  // «للمنشاوي», «لماهر المعيقلي»
  const w = c.words[c.at] ?? "", bare = /^لل../.test(w) ? `ال${w.slice(2)}` : /^ل../.test(w) ? w.slice(1) : null;
  return (bare && named([...c.words.slice(0, c.at), bare, ...c.words.slice(c.at + 1)])) ?? undefined;
}
const minutesOf = (s: { n: number; unit: string } | null): number | null => (s ? Math.min(300, s.unit === "hours" ? s.n * 60 : s.n) : null);

function play(w: string[], world: World): Understood | null {
  const c = new Cursor(w);
  if (!c.eat(PLAY)) return null;
  if (c.eat("الراديو|راديو|الإذاعة|إذاعة|radio|the radio|quran radio")) { c.eat("القرآن الكريم|القرآن|quran"); return c.done ? one("play_radio") : null; }
  if (c.eat("قرآن|القرآن|شيء من القرآن|quran|some quran") && c.done) return one(world.heard ? "resume" : "play_radio");
  const surah = c.take(surahAt);
  if (!surah) return null;
  c.eat("كاملة|كاملا|full");
  const reciter = voice(c, world);
  if (reciter === null) return null;
  const orders: Order[] = [{ action: "play_surah", args: { surah, ...(reciter ? { reciter } : {}) } }];
  if (c.eat("لمدة|for")) { const m = minutesOf(c.take((x, i) => spanAt(x, i, ["minutes", "hours"]))); if (!m) return null; orders.push({ action: "sleep_timer", args: { minutes: m } }); }
  return c.done ? { do: orders } : null;
}
/** «خليها بصوت الحصري», after a surah was played. */
function otherVoice(w: string[], world: World): Understood | null {
  if (world.last?.action !== "play_surah") return null;
  const c = new Cursor(w);
  c.eat("لا|لأ|بس|no");
  const reciter = voice(c, world, c.eat("خليها|خليه|غيرها|غير القارئ|اجعلها|اجعله|شغلها|make it|change it to|play it"));
  return reciter && c.done ? one("play_surah", { surah: world.last.args.surah!, reciter }) : null;
}
function stop(w: string[], world: World): Understood | null {
  const c = new Cursor(w);
  if (c.eat("مؤقت النوم|اضبط مؤقت النوم|sleep timer|set a sleep timer")) { c.eat("على|بعد|لمدة|for|of"); const m = minutesOf(c.take((x, i) => spanAt(x, i, ["minutes", "hours"]))); return m && c.done ? one("sleep_timer", { minutes: m }) : null; }
  if (!c.eat(STOP)) return null;
  const named = c.eat(SOUND);
  if (!named) c.eat(MAYBE_SOUND);
  if (c.eat("بعد|كمان|after|in")) { const m = minutesOf(c.take((x, i) => spanAt(x, i, ["minutes", "hours"]))); return m && c.done ? one("sleep_timer", { minutes: m }) : null; }
  return c.done && (named || world.playing) ? one("pause") : null;
}
function goOn(w: string[], world: World): Understood | null {
  const c = new Cursor(w);
  if (!c.eat("كمل|أكمل|اكمل|كملي|كملها|كمليها|استكمل|واصل|تابع|resume|continue")) return null;
  // «كمّل» by itself is about the recitation only when that is what was last spoken of: otherwise it is «go on with your answer».
  if (c.done) return world.paused && /^(?:play_surah|pause|resume|sleep_timer)$/.test(world.last?.action ?? "") ? one("resume") : null;
  if (c.eat("التلاوة|التشغيل|السماع|الاستماع|the recitation|playing|listening") || (world.paused && c.eat("السورة|the surah"))) return c.done ? one("resume") : null;
  if (c.eat("القراءة|المصحف|قراءة القرآن|ختمتي|الختمة|reading|my reading")) { c.eat("من حيث وقفت|من حيث توقفت|where i stopped"); return c.done ? one("continue_reading") : null; }
  if (c.eat("من حيث وقفت|من حيث توقفت|where i stopped")) return c.done ? one(world.paused ? "resume" : "continue_reading") : null;
  return null;
}
function open(w: string[]): Understood | null {
  const c = new Cursor(w), said = c.eat(OPEN), read = !said && c.eat("اقرأ|أقرأ|read");
  if (!said && !read) {
    // Only a page's own name, and nothing else.
    const name = w.join(" "), group = ADHKAR_BY_NAME.get(name);
    return group ? one("open_adhkar", { group }) : null;
  }
  const mushaf = c.eat("المصحف على|المصحف عند|المصحف|مصحف المدينة على|the mushaf at|the quran at");
  if (c.eat("صفحة|الصفحة|page")) { const n = c.take(numberAt); return n && n <= 604 && c.done ? one("open_page", { page: n }) : null; }
  if (c.eat("جزء عم|juz amma")) return c.done ? one("open_surah", { surah: 78 }) : null;
  if (c.eat("جزء تبارك")) return c.done ? one("open_surah", { surah: 67 }) : null;
  if (c.eat("الجزء|جزء|juz")) { const n = c.take(orderAt), at = n ? JUZ[n - 1] : undefined; return at && c.done ? one("open_surah", { surah: at[0], ayah: at[1] }) : null; }
  if (c.eat("تفسير|the tafsir of|tafsir")) { const r = c.take(refAt); return r && c.done ? one("open_tafsir", { surah: r.surah, ayah: r.ayah ?? 1 }) : null; }
  const rest = w.slice(c.at).join(" ");
  if (!read && !mushaf) {
    const group = ADHKAR_BY_NAME.get(rest) ?? ADHKAR_BY_NAME.get(rest.replace(/^(?:صفحه|the|قسم) /, "")), section = PLACE_BY_NAME.get(rest) ?? PLACE_BY_NAME.get(rest.replace(/^(?:صفحه|قسم) /, ""));
    if (group) return one("open_adhkar", { group });
    if (section) return one("open_section", { section });
  }
  if (read && ADHKAR_BY_NAME.has(rest)) return one("open_adhkar", { group: ADHKAR_BY_NAME.get(rest)! });
  if (mushaf && c.done) return one("open_section", { section: "quran" });
  const ref = c.take(refAt);
  return ref && c.done ? one("open_surah", refArgs(ref)) : null;
}
const HOW: Array<[string, string]> = [["jamaa", "في جماعة|جماعة|مع الجماعة|في المسجد|بالمسجد|in congregation|in jamaah|in jamaa|at the mosque"], ["in_time", "في وقتها|على وقتها|في أول وقتها|on time"], ["late", "متأخرة|متأخر|بعد وقتها|late"]];
function logPrayer(w: string[], world: World): Understood | null {
  const c = new Cursor(w), orders: Order[] = [], now = world.now ?? new Date();
  if (!c.eat(LOG)) return null;
  c.eat("أني|اني|إني|أنني|that i|i");
  c.eat("صليت|أديت|أدركت|prayed");
  let how: string | undefined, day: string | undefined;
  // «الجمعة» is kept in the place of the Dhuhr of its day, as the app keeps it: today's, or the last one.
  const friday = c.eat("صلاة الجمعة|الجمعة|the friday prayer|friday prayer|jumuah|jumua|jummah|jumah") ? lastDay("friday", now) : null;
  if (friday) orders.push({ action: "log_prayer", args: { prayer: "dhuhr" } });
  for (;!friday;) {
    const at = c.at, joined = c.words[at] === "و" || c.words[at] === "and";
    if (joined) c.at++;
    const word = c.words[c.at] ?? "", bare = !joined && orders.length && /^و/.test(word) ? [...c.words.slice(0, c.at), word.slice(1), ...c.words.slice(c.at + 1)] : c.words, p = prayerAt(bare, c.at);
    if (!p || (orders.length && !joined && bare === c.words)) { c.at = at; break; }
    orders.push({ action: "log_prayer", args: { prayer: p.value } });
    c.at = p.to;
  }
  for (let i = 0; i < 2; i++) {
    how ??= HOW.find(([, names]) => c.eat(names))?.[0];
    if (!day) { if (c.eat("اليوم|النهارده|today")) day = "today"; else if (c.eat("أمس|امبارح|إمبارح|البارحة|yesterday")) day = "yesterday"; }
  }
  if (!orders.length || !c.done) return null;
  if (friday) { if (day && friday !== dayAway(now, day === "today" ? 0 : -1)) return null; day = friday === dayAway(now) ? "today" : friday; }
  return { do: orders.map((o) => ({ ...o, args: { ...o.args, ...(how ? { how } : {}), ...(day ? { day } : {}) } })) };
}
function logQadaa(w: string[]): Understood | null {
  const c = new Cursor(w);
  c.eat(LOG); c.eat("أني|اني|إني|أنني");
  if (!c.eat("قضيت|made up")) return null;
  const n = c.take(numberAt) ?? 1;
  c.eat("صلوات|صلاة|مرات");
  const p = c.take(prayerAt);
  if (c.eat("فائتة|فايتة|من القضاء|من الفوائت")) { /* said twice */ }
  return p && c.done ? one("log_qadaa", { prayer: p, count: n }) : null;
}
function logPages(w: string[]): Understood | null {
  const c = new Cursor(w);
  let log = c.eat(LOG);
  c.eat("أني|اني|إني|أنني|that i");
  const read = c.eat("قرأت|قريت|i read|read");
  const s = c.take((x, i) => spanAt(x, i, ["pages", "parts"]));
  if (!s) return null;
  c.eat("من القرآن|من المصحف|of quran|of the quran");
  c.eat("اليوم|النهارده|today");
  c.eat("في الختمة|من الختمة|في ختمتي|لختمتي|in my khatma");
  log = c.eat("سجلهم|سجلها|سجله|سجلهم لي|سجلها لي|سجل ده|سجلهم في الختمة|log it|log them") || log;
  const pages = s.unit === "parts" ? s.n * 20 : s.n;
  return log && c.done && (read || w.length < 7) && pages <= 604 ? one("log_pages", { pages }) : null;
}
function khatma(w: string[]): Understood | null {
  const c = new Cursor(w);
  const set = c.eat("اضبط|اضبطلي|اضبط لي|اعمل|اعملي|اعمل لي|اعمللي|حط|حطلي|حط لي|ابدأ|ابدألي|ابدأ لي|خطط|خطط لي|رتب لي|set|set up|start|plan");
  if (set) { c.eat("لي|خطة|my|me|a"); if (!c.eat("ختمة|الختمة|ختمتي|ختمة القرآن|ختمة جديدة|خطة ختمة|خطة الختمة|khatma|a khatma")) return null; }
  else if (c.eat("أختم|اختم|finish")) c.eat("القرآن|المصحف|the quran");
  // The wish itself was taken off the front: «أريد ختمة في ٣٠ يومًا».
  else if (!c.eat("خطة ختمة|خطة لختمة|ختمة كاملة|ختمة جديدة|ختمة|a khatma|khatma")) return null;
  if (!c.eat("في|خلال|على|كل|مدتها|لمدة|in|for|over")) return null;
  const s = c.take((x, i) => spanAt(x, i, ["days", "weeks", "months"]));
  if (!s) return null;
  const days = s.n * (s.unit === "months" ? 30 : s.unit === "weeks" ? 7 : 1);
  c.eat("واحد|واحدة");
  const starts = c.eat("من بكرة|من الغد|ابتداء من الغد|تبدأ غدا|from tomorrow") ? "tomorrow" : undefined;
  return c.done && days >= 1 && days <= 730 ? one("set_khatma", { in_days: days, ...(starts ? { starts } : {}) }) : null;
}
function sebha(w: string[]): Understood | null {
  const c = new Cursor(w), dhikrAt = (words: string[], i: number): Found<string> | null => { const rest = words.slice(i).join(" "), d = DHIKR.find(([f]) => rest === f || rest.startsWith(`${f} `)); return d ? { value: d[1], to: i + d[0].split(" ").length } : null; };
  const count = () => { const n = c.take(numberAt); if (n) c.eat("مرة|مرات|times"); return n; };
  if (c.eat(OPEN)) { if (!c.eat("السبحة على|السبحة بـ|السبحة|سبحة|المسبحة على|the counter on")) return null; } else if (!c.eat("أسبح|اسبح|سبح|سبحة")) return null;
  const before = count(), dhikr = c.take(dhikrAt), target = before ?? count();
  if (c.eat("افتح|افتحلي|افتح لي|و افتح")) { if (!c.eat("السبحة عليها|السبحة عليه|السبحة")) return null; }
  if (!dhikr || !c.done) return null;
  return one("open_sebha", { dhikr, ...(target ? { target } : {}) });
}
function mark(w: string[]): Understood | null {
  const c = new Cursor(w);
  // «احفظ آية الكرسي» is to learn it by heart, and «علّم» is to teach: the mark itself must be named.
  if (!c.eat("bookmark|علم على|علملي على|علم لي على")) {
    if (!c.eat("ضع|ضع لي|حط|حطلي|حط لي|أضف|أضف لي|احفظ|احفظ لي|put|add") || !c.eat("علامة|العلامة|إشارة|فاصل|فاصلة|a bookmark|a mark")) return null;
    c.eat("على|عند|في|at|on");
  }
  const r = c.take(refAt);
  return r?.ayah && c.done ? one("bookmark_ayah", { surah: r.surah, ayah: r.ayah }) : null;
}
function wird(w: string[], world: World): Understood | null {
  const c = new Cursor(w);
  if (!c.eat(LOG)) return null;
  if (c.eat("ورد الختمة|أني خلصت ورد الختمة|أني أتممت ورد الختمة|أني قرأت ورد الختمة")) { c.eat("اليوم|النهارده"); return c.done ? one("finish_wird") : null; }
  c.eat("أني عملت|أني خلصت|أني أتممت|أني"); c.eat("وردي من|ورد");
  const rest = w.slice(c.at).join(" "), item = [...world.wird].sort((a, b) => b.length - a.length).find((t) => { const f = fold(t); return f && (rest === f || rest.startsWith(`${f} `)); });
  if (!item) return null;
  c.at += fold(item).split(" ").length;
  const n = c.take(numberAt); if (n) c.eat("مرة|مرات|صفحة|صفحات|آية|آيات");
  return c.done ? one("log_wird", { item, ...(n ? { count: n } : {}) }) : null;
}
function looks(w: string[]): Understood | null {
  const c = new Cursor(w);
  c.eat("شغل|شغلي|فعل|حول إلى|حول لـ|خلي|اعمل|turn on|switch to");
  if (c.eat("الوضع الليلي|الليلي|الوضع المظلم|الوضع الغامق|دارك مود|النمط الليلي|night mode|dark mode")) return c.done ? one("look", { mode: "night" }) : null;
  if (c.eat("الوضع النهاري|النهاري|الوضع الفاتح|لايت مود|day mode|light mode")) return c.done ? one("look", { mode: "day" }) : null;
  const size = c.at ? null : c.eat("كبر|كبري|كبرلي|كبر لي|make bigger|increase") ? "bigger" : c.eat("صغر|صغري|صغرلي|صغر لي|make smaller|decrease") ? "smaller" : null;
  if (!size || !c.eat("الخط|النص|الكلام|حجم الخط|حجم النص|the text|the text size|text size")) return null;
  c.eat("شوية|قليلا|أكثر|أكتر|جدا|كمان|كمان شوية|a little|more");
  return c.done ? one("text_size", { size }) : null;
}

// ---- reminders
const HINTS: Array<[Part, RegExp]> = [["morning", /(?:ضحي|سحور|تهجد|قيام|صباح|فجر|الصبح|suhoor|duha|morning)/], ["evening", /(?:مسا|نوم|عشا|تراويح|افطار|evening|sleep|iftar)/]];
const ASKS = new Set(["ما", "ماذا", "هل", "كيف", "لماذا", "ليه", "ازاي", "متي", "امتي", "اين", "فين", "كم", "what", "how", "why", "when"]);
const HOURS_FOR: Record<Part | "any", string[]> = { morning: ["٦ صباحًا", "٨ صباحًا", "٩ صباحًا", "١٠ صباحًا"], evening: ["٦ مساءً", "٨ مساءً", "٩ مساءً", "١٠ مساءً"], any: ["٥ فجرًا", "٩ صباحًا", "٥ مساءً", "٩ مساءً"] };
/** «الساعة ٩» in a part of the day: twelve at night is midnight, and two at night is after it. */
const hourIn = (part: Part, { hour, minute }: Clock): string => { const h = hour % 12; return clock({ hour: part === "morning" ? h : h <= 3 ? h : h + 12, minute }); };
/** A date in figures: «١٥/١», «15/1/2027», «15-1-2027». */
const STROKE = /^(\d{1,2})(?:\/(\d{1,2})|[/\-.](\d{1,2})[/\-.](20\d\d))$/;
/** «١/٢ حبة» is half a pill, and not the first of February. */
const MEASURED = /^(?:حب|قرص|اقراص|كوب|كاس|كيلو|لتر|متر|مل|ملعق|معلق|جرع|امبول|ساع|صفح|جزء|حزب|جنيه|رغيف|pill|tablet|cup|spoon|glass|a$|of$)/;
/** Mostly for every day: a dose that comes once is worse than a question. */
const HABIT = /(?:^| )(?:ال)?(?:دوا|ادويه|علاج|حقنه|حبه|حبايه|حبوب|قرص|برشام|فيتامين|انسولين|medicine|medication|pills?|insulin|vitamins?|اذكار|ضحي|وتر|ورد|وردي|تهجد|قيام الليل|استغفار|القران|adhkar)(?: |$)/;
/** What follows an «و», whether it is written with its word or by itself. «واحد» has no «و» of that kind. */
function andThen(words: string[], i: number): { words: string[]; at: number } | null {
  const w = words[i] ?? "";
  return w === "و" || w === "and" ? { words, at: i + 1 } : /^و..?/.test(w) && !/^واحد/.test(w) ? { words: [...words.slice(0, i), w.slice(1), ...words.slice(i + 1)], at: i } : null;
}
/**
 * Whether a time was left among the words of the name: «… وبعد المغرب», «… ٢ الظهر».
 * It may be a dose of medicine, so none is dropped: Athar reads the whole of it instead.
 * `left` are the places of the words that no time took.
 */
function losesATime(words: string[], left: number[], start: number, byPrayer: boolean, now: Date): boolean {
  const rest = left.map((i) => words[i]!);
  return rest.some((_, k) => clockAt(rest, k)) || left.some((i, k) => {
    const then = andThen(words, i);
    if (byPrayer && (byPrayerAt(words, i) ?? (then && prayerAt(then.words, then.at)))) return true;
    if (!then) return false;
    const { words: w, at } = then;
    if (partAt(w, at)) return !(words[i - 1] === "الصباح" && words[i - 2]?.endsWith("اذكار"));
    // Right after a time, an «و» goes on with it.
    return i > start && left[k - 1] !== i - 1 && (/^(?:قبل|بعد|عند|مع|كل|يوم|before|after|on|every)$/.test(w[at] ?? "") || Boolean(prayerAt(w, at) ?? dateAt(w, at, now, true) ?? whenAt(w, at)));
  });
}
/** «صحّني», «اضبط منبّهًا»: to be woken, by what rings until it is stopped. */
const WAKE = "صحيني من النوم|صحني من النوم|صحيني|صحني|أيقظني من النوم|أيقظني|أيقظيني|قومني من النوم|قومني|قوميني|اضبط لي المنبه|اضبط لي منبه|اضبط لي منبها|اضبط المنبه|اضبط منبه|اضبط منبها|اضبطلي المنبه|اضبطلي منبه|اظبط المنبه|ظبط المنبه|ظبط منبه|ظبطلي المنبه|ظبطلي منبه|ظبط لي المنبه|ظبط لي منبه|اعمل لي منبه|اعملي منبه|اعملي المنبه|اعمل منبه|حط لي منبه|حطلي منبه|حطلي المنبه|حط منبه|حط المنبه|شغل المنبه|wake me up|wake me|set an alarm for|set an alarm|set the alarm for|set the alarm|set alarm";
/** «صحّني للفجر», «صحّيني لصلاة العصر»: at its adhan. */
const FOR_PRAYER = /^(?:لصلاه |صلاه |ل)?(?:ال|ل)?(فجر|ظهر|ضهر|عصر|مغرب|عشا)$/;
const BY_NAME: Record<string, "fajr" | "dhuhr" | "asr" | "maghrib" | "isha"> = { فجر: "fajr", ظهر: "dhuhr", ضهر: "dhuhr", عصر: "asr", مغرب: "maghrib", عشا: "isha" };
/** For what: «عشان السحور», «للسحور», «لقيام الليل», «من النوم». */
const wakeFor = (title: string): string => title.replace(/^من (?:ال)?نوم\S*\s*/, "").replace(/^(?:عشان|علشان|لأجل|لاجل|من أجل|من اجل|كي|for|to)\s+/i, "").replace(/^لل(?=\S{3})/, "ال").replace(/^ل(?=(?:ال|صلا|قيام|سحور|ورد|أذكار|اذكار|موعد|ميعاد|معاد|دوا|علاج|عمل|شغل|درس|امتحان|مدرس|جامع|سفر|رحل))/, "").trim();

function remind(s: Said, world: World): Understood | null {
  const { words, from, written } = s, c = new Cursor(words), now = world.now ?? new Date(), named = c.eat("اعمل لي تذكير|اعملي تذكير|أضف تذكيرا|اضف تذكير|set a reminder to|set a reminder for");
  const wake = !named && Boolean(c.eat(WAKE));
  if (!named && !wake && !c.eat("ذكرني|ذكريني|فكرني|فكريني|نبهني|remind me|remind me to")) return null;
  const start = c.at, left: number[] = [], args: Args = {}, said = written.join(" ").replace(/[.،,؟!?]+$/, "");
  let days: Array<Weekday | "daily"> | undefined, day: string | undefined, ofWeek = false, at: Clock | null = null, part: Part | undefined, once = false, fromNow = false, cut = 0;
  const also: Clock[] = [], others: Array<{ prayer: Args["prayer"]; offset: number }> = [];
  while (!c.done) {
    const w = words[c.at]!, open = !at && !args.prayer, free = !days && !day;
    // «في الساعة ٥», «في يوم الجمعة»: the small word belongs to the time after it.
    if ((w === "في" || w === "ب") && ((open && clockAt(words, c.at + 1)) || (free && (dateAt(words, c.at + 1, now) ?? whenAt(words, c.at + 1))))) { c.at++; continue; }
    if (c.eat("مرة واحدة|مرة واحدة بس|just once|only once|once")) { once = true; continue; }
    // «الساعة ٨ الصبح و٨ بالليل»: the same thing, at another hour too.
    const then = andThen(words, c.at);
    if (then && at && !args.prayer) { const more = clockAt(then.words, then.at); if (more && !more.value.vague) { also.push(more.value); c.at = more.to; continue; } }
    // «بعد الفجر وبعد المغرب», «بعد الفجر والمغرب»: the second as near to its prayer as the first.
    if (then && args.prayer) {
      const by = byPrayerAt(then.words, then.at), bare = by ? null : prayerAt(then.words, then.at);
      if (by) { others.push(by.value); c.at = by.to; continue; }
      if (bare) { others.push({ prayer: bare.value, offset: Number(args.offset ?? 0) }); c.at = bare.to; continue; }
    }
    if (open) {
      const hour = clockAt(words, c.at);
      if (hour) { at = hour.value; c.at = hour.to; cut = from[hour.to - 1]! + 1; continue; }
      // «بعد نص ساعة», «in 20 minutes»: from now.
      if (/^(?:بعد|كمان|in|after)$/.test(w)) {
        const span = spanAt(words, c.at + 1, ["minutes", "hours"]);
        // «بعد ساعة من الفجر» is from the prayer, and is left to Athar.
        if (span && !/^(?:من|of|after|before|قبل|بعد)$/.test(words[span.to] ?? "")) {
          const then = new Date(now.getTime() + span.value.n * (span.value.unit === "hours" ? 3_600_000 : 60_000)), key = dayAway(then);
          at = { hour: then.getHours(), minute: then.getMinutes(), vague: false }; c.at = span.to; fromNow = true;
          if (key !== dayAway(now)) day = key === dayAway(now, 1) ? "tomorrow" : key;
          continue;
        }
      }
      const by = c.take(byPrayerAt);
      if (by) { args.prayer = by.prayer; if (by.offset) args.offset = by.offset; continue; }
    }
    if (free) {
      const stroke = STROKE.exec((written[from[c.at]!] ?? "").replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[،,.]+$/, ""));
      if (stroke) {
        const first = c.at, [d, m] = [Number(stroke[1]), Number(stroke[2] ?? stroke[3])], year = Number(stroke[4] ?? now.getFullYear()), date = new Date(year, m - 1, d);
        for (const spot = from[first]; from[c.at] === spot;) c.at++;
        // «١/٢» may be a half: it is a date only when it can't be anything else.
        if (!stroke[4] && d < m) { if (!MEASURED.test(words[c.at] ?? "")) return null; for (let i = first; i < c.at; i++) left.push(i); continue; }
        if (date.getMonth() !== m - 1) return null;
        day = dayAway(!stroke[4] && dayAway(date) < dayAway(now) ? new Date(year + 1, m - 1, d) : date);
      } else {
        const date = c.take((x, i) => dateAt(x, i, now, i === start)), when = date ? null : c.take(whenAt);
        if (date) { day = date.day; ofWeek = date.week === true; } else if (when) { days = when.days; day = when.day; part ??= when.part; }
      }
      if (days || day) {
        // «بكرة الصبح», «بكرة المغرب»: said right after the day.
        const then = c.take(partAt); if (then) part ??= then;
        const prayer = open && !then && words[c.at] !== "صلاه" ? prayerAt(words, c.at) : null;
        if (prayer) { args.prayer = prayer.value; c.at = prayer.to; }
        continue;
      }
    }
    if (!part && /^(?:صباحا|مسا|ليلا|بالليل)$/.test(w)) { part = w === "صباحا" ? "morning" : "evening"; c.at++; continue; }
    left.push(c.at++);
  }
  while (left.length && ["ان", "اني", "to", "that", "علي", "about", "ب"].includes(words[left[0]!]!)) left.shift();
  const rest = left.map((i) => words[i]!);
  // «الساعة ٨ و١٠ الصبح»: the first hour is of the same part of the day, when it comes before the other in it.
  if (at?.vague && also.length) { const hour = (at.hour % 12) + (also[0]!.hour >= 12 ? 12 : 0); if (hour >= also[0]!.hour) return null; at = { ...at, hour, vague: false }; }
  if (also.length > 3 || others.length > 4 || losesATime(words, left, start, Boolean(args.prayer), now)) return null;
  // A date that was not understood, a time that comes and goes in some other way, or a question: Athar reads it.
  if (rest.length > 10 || rest.some((w) => ASKS.has(w)) || speaksOfTime(rest, Boolean(days ?? day))) return null;
  // The title is in the person's own words, as they wrote them.
  let title = [...new Set(left.map((i) => from[i]!))].map((i) => written[i]!).join(" ").replace(/[.,،!؟?]+$/, "").trim();
  if (/^ب(?:ال|صلا|ورد|أذكار|اذكار|قراء|دعاء|سور|قيام|صيام|موعد|ميعاد|معاد|دوا|علاج|حقن|استغفار|ذكر|اجتماع|مكالم|مقابل|زيار|درس|محاضر|امتحان|تمرين|دفع|شراء|شرب|كشف|تحليل|عيد|[أا]مي$|[أا]بي$)/.test(title)) title = title.slice(1);
  if (wake) {
    args.wake = "yes";
    const prayer = at || args.prayer ? null : FOR_PRAYER.exec(rest.join(" "));
    if (prayer) { args.prayer = BY_NAME[prayer[1]!]!; title = `صلاة ${PRAYER_NAMES[args.prayer as keyof typeof PRAYER_NAMES]}`; }
    title = wakeFor(title) || "الاستيقاظ";
  }
  if (!title && (at ?? args.prayer)) title = "تذكير";
  if (title.length < 2 || title.length > 80) return null;
  if (days) args.days = days;
  const nowClock = clock({ hour: now.getHours(), minute: now.getMinutes() });
  const full = (time?: string): Understood => (args.prayer ? { do: [{ prayer: args.prayer, offset: Number(args.offset ?? 0) }, ...others].map((o) => ({ action: "add_reminder" as const, args: { title, prayer: o.prayer!, ...(o.offset ? { offset: o.offset } : {}), ...(days ? { days } : {}), ...(day ? { day } : {}), ...(wake ? { wake: "yes" } : {}) } })) } : { do: [time, ...also.map(clock)].map((t) => {
    // «يوم الأربعاء» said on a Wednesday, for an hour that has passed, is the next one.
    const on = ofWeek && day === dayAway(now) && t !== undefined && t <= nowClock ? dayAway(now, 7) : day;
    return { action: "add_reminder" as const, args: { title, ...(t ? { time: t } : {}), ...args, ...(on ? { day: on } : {}) } };
  }) });
  const often = ["مرة واحدة", "كل يوم"], again: Understood = { ask: "مرة واحدة أم كل يوم؟", options: often.map((o) => `${said} ${o}`), labels: often }, told = Boolean(days ?? day) || once;
  // A reminder tied to a prayer comes every day: nobody is given that without having said it.
  if (args.prayer) return told ? full() : again;
  // «ذكّرني بالله» asks for words, not for an alarm: with no hour and no day, Athar reads it.
  if (!at && !named && !wake && !days && !day) return null;
  // The suhoor and the night prayer go by the Fajr, not by the clock.
  if (!at && wake && /(?:سحور|تهجد|قيام|suhoor|tahajjud|qiyam)/.test(fold(title))) { const labels = ["قبل الفجر بساعة", "قبل الفجر بنصف ساعة", "الساعة ٤ صباحًا"]; return { ask: `متى أوقظك: ${title}؟`, options: labels.map((t) => `${said} ${t}`), labels }; }
  if (!at) { const labels = HOURS_FOR[part ?? "any"]; return { ask: wake ? `في أي ساعة أوقظك${title === "الاستيقاظ" ? "" : `: ${title}`}؟` : `في أي ساعة أذكّرك: ${title}؟`, options: labels.map((t) => `${said} الساعة ${t}`), labels }; }
  const hint = part ?? HINTS.find(([, r]) => r.test(fold(title)))?.[0], hour = !at.vague ? clock(at) : hint ? hourIn(hint, at) : null;
  if (hour) return told || fromNow || !HABIT.test(fold(title)) ? full(hour) : again;
  const labels = ["صباحًا", "مساءً"];
  return { ask: "صباحًا أم مساءً؟", options: labels.map((t) => [...written.slice(0, cut), t, ...written.slice(cut)].join(" ")), labels };
}
function changeReminder(w: string[], world: World): Understood | null {
  const c = new Cursor(w), remove = c.eat("ألغ|الغي|إلغي|ألغي|احذف|امسح|شيل|cancel|delete|remove"), pause = !remove && c.eat("وقف|أوقف|عطل|اطفي|turn off|pause");
  if (!remove && !pause) return null;
  const alarm = c.eat("المنبه|منبه|the alarm for|the alarm|my alarm|alarm");
  if (!alarm && !c.eat("تذكير|التذكير بـ|the reminder for|my reminder for|reminder")) return null;
  // «الغِ المنبّه» alone is about what wakes them.
  const said = w.slice(c.at).join(" "), all = new Map(world.reminders.map((t) => [fold(t), t] as const)), near = alarm && !said ? [...new Set((world.wakes ?? []).map(fold))] : said.length > 1 ? (all.has(said) ? [said] : [...all.keys()].filter((t) => t && (t.includes(said) || said.includes(t)))) : [];
  if (near.length > 1) { const labels = near.slice(0, 6).map((t) => all.get(t)!); return { ask: "أي تذكير تقصد؟", options: labels.map((t) => `${remove ? "احذف" : "أوقف"} تذكير ${t}`), labels }; }
  return near.length ? one(remove ? "remove_reminder" : "pause_reminder", { title: all.get(near[0]!)! }) : null;
}

// ---- things to remember about the person
function remember(s: Said): Understood | null {
  const { words, from, written } = s, c = new Cursor(words);
  // Not «أعرف أني مقصّر» or «أفتكر إني صليت»: without their marks these look like orders, and are confessions.
  if (!c.eat("تذكر|تذكر عني|احفظ عني|خليك فاكر|خليكي فاكرة|remember")) return null;
  const at = c.at;
  if (!c.eat("أني|إني|أنني|إنني|أن|إن|عني أن|عني أني|that|that i") || c.done || words.length - c.at < 1) return null;
  // «تذكّر أن الموت حق» is not about the person: only what they say of themselves is kept.
  if (/^(?:ان|عني ان|that)$/.test(words.slice(at, c.at).join(" ")) && !/^(?:عندي|لدي|معي|لي|انا|اسمي|عمري|مذهبي|بلدي|لغتي|عملي|شغلي|بيتي|سني|جنسي|زوج|ابن|بنت|اهلي|امي|ابي|اخ|اولاد|i|my)/.test(words[c.at]!)) return null;
  // «تذكّر أني سألتك عن الزكاة» speaks of the talk, not of the person.
  if (/^(?:سالتك|سالت|قلت|كلمتك|حكيت|ذكرت|كتبت|طلبت|اخبرتك|لا اعرف|مش عارف|نسيت|asked|told|said)/.test(words.slice(c.at).join(" "))) return null;
  const first = fold(written[from[at]!]!), rest = written.slice(from[c.at - 1]! + 1).join(" ").replace(/[.!؟?،]+$/, "").trim();
  if (!rest || rest.length > 150) return null;
  const note = /^(?:اني|انني)$/.test(words[c.at - 1]!) || first === "اني" ? `أنا ${rest}` : /^i$/.test(words[c.at - 1]!) ? `I ${rest}` : rest;
  return one("remember", { note });
}

// ---- the person's own day
const P = "(?:صلاه |اذان |اذان صلاه )?(?:الفجر|الظهر|الضهر|العصر|المغرب|العشا)", DAY = "(?: (?:اليوم|النهارده|الليله))?", WEEK = "(?: (?:هذا الاسبوع|الاسبوع ده|في الاسبوع|في الاسبوع الاخير|الاسبوع|هالاسبوع|في اسبوع|اليوم|النهارده))?";
const LEFT = "(?:بقي|باقي|فاضل|متبقي|تبقي|يتبقي)", MINE = "(?: لي| ليا| علي| لنا)?";
const SEE: Array<[RecordName[], RegExp]> = [
  [["times"], new RegExp(`^(?:(?:متي|امتي|ايمتي|امتا) (?:موعد |وقت |ميعاد )?${P}|(?:موعد|وقت|ميعاد) ${P}|${P} (?:متي|امتي|الساعه كام|الساعه كم|كم الساعه)|${P} (?:كمان|بعد|باقي عليه|باقي له|فاضل عليه|فاضله|فاضل له) (?:قد ايه|كام|كم)|كم ${LEFT} (?:علي |ل)${P}|كم ${LEFT} لل(?:فجر|ظهر|عصر|مغرب|عشا)|${LEFT} (?:كام|كم|قد ايه) (?:علي |ل)${P})${DAY}$`)],
  [["times"], /^(?:متي الصلاه (?:القادمه|التاليه|الجايه)|الصلاه (?:القادمه|الجايه) (?:امتي|متي|ايه|ما هي)|ما (?:هي )?الصلاه (?:القادمه|التاليه)|مواقيت الصلاه(?: اليوم)?|when is (?:the )?(?:next prayer|fajr|dhuhr|asr|maghrib|isha)(?: today)?)$/],
  [["khatma"], new RegExp(`^(?:كم (?:صفحه |جزء |يوم )?${LEFT}${MINE} (?:من |في |علي )?(?:الختمه|ختمتي|القران)|(?:انا )?(?:وصلت|واصل) (?:فين|لفين|الي اين|وين) (?:في )?(?:الختمه|ختمتي|القران|المصحف)|كم (?:صفحه|ايه) (?:قرات|قريت)${DAY}|هل انا (?:ماشي|سائر|سايره|ماشيه) علي (?:الخطه|خطه الختمه)|(?:كيف|اخبار) (?:ختمتي|الختمه)|ختمتي|how is my khatma|how many pages did i read today)$`)],
  [["prayers"], new RegExp(`^(?:كم صلاه (?:فاتتني|فاتني|فوتها|فوتتها|صليت|صليتها|سجلت|لم اصلها)${WEEK}|صلواتي${WEEK}|كيف صلاتي${WEEK}|how many prayers did i miss(?: this week)?)$`)],
  [["wird"], new RegExp(`^(?:(?:ماذا|ايه|ما|ما الذي|ايه اللي) ${LEFT}${MINE} (?:من |في )?(?:وردي|الورد|ورد اليوم|ورد النهارده)${DAY}|(?:اخبار |كيف )?وردي(?: اليوم| النهارده)|وردي|ما ورد اليوم|ما وردي${DAY})$`)],
  [["qadaa"], new RegExp(`^كم (?:صلاه )?(?:${LEFT} علي|علي|${LEFT} لي|${LEFT}) (?:من )?(?:القضا|قضا|الفوايت|صلوات القضا)$`)],
  [["reminders"], /^(?:ما هي تذكيراتي|ما تذكيراتي|ايه تذكيراتي|ايه هي تذكيراتي|اعرض تذكيراتي|وريني تذكيراتي|تذكيراتي|what are my reminders|show my reminders)$/],
  [["prayers", "khatma", "wird", "times"], /^(?:(?:كيف|ازاي|اخبار|ملخص|كيف كان|كيف حال|شلون) (?:يومي|حالي اليوم)|يومي|لخص يومي|ملخص اليوم|how is my day|how was my day|my day)$/],
];

const TODAY = "(?: اليوم| النهارده| انهارده)?";
const OWNS: Array<[Own, RegExp]> = [
  ["review", new RegExp(`^(?:راجعي? (?:معي|معايا|لي)|راجعي?ني|(?:هل )?(?:عندي|في) (?:مراجعه|شي اراجعه|حاجه اراجعها)${TODAY}|(?:ماذا|ايه|ما الذي|ايش|وش) (?:اراجع|هراجع|عندي اراجعه)${TODAY}|(?:اسالني|اختبرني) (?:فيما|في اللي|في ما|عن اللي) حفظته?|review with me|quiz me)$`)],
  ["keep", /^(?:احفظ (?:لي )?(?:هذا |هذه |ال)?(?:جواب|اجابه|الجواب|الاجابه)(?: ده| دي)?(?: للمراجعه)?|احفظ(?:ها|ه) للمراجعه|راجع(?:ها|ه) لاحقا|ذكرني (?:بهذا الجواب|بهذه الاجابه|بالجواب ده|بالاجابه دي)(?: لاحقا| بعدين)?|keep this answer|save this answer)$/],
  ["week", /^(?:خاطره الجمعه|(?:كيف كان|كيف|ازاي كان|اخبار|شلون كان) (?:اسبوعي|الاسبوع)(?: ده| هذا| دا)?|(?:ملخص|لخص) (?:اسبوعي|الاسبوع)(?: ده| هذا)?|اسبوعي|how was my week|my week)$/],
];

/** One request, with nothing left over; or null. */
function single(s: Said, world: World): Understood | null {
  const { words } = s, line = words.join(" ");
  if (!words.length) return null;
  if (/^(?:تراجع|تراجع عن ذلك|الغ ذلك|الغي ده|الغيه|رجعها|undo|undo that)$/.test(line)) return { undo: true };
  for (const [records, pattern] of SEE) if (pattern.test(line)) return { see: records };
  for (const [own, pattern] of OWNS) if (pattern.test(line)) return { own };
  return looks(words) ?? changeReminder(words, world) ?? play(words, world) ?? otherVoice(words, world) ?? stop(words, world) ?? goOn(words, world) ?? sebha(words) ?? open(words)
    ?? logPages(words) ?? logPrayer(words, world) ?? logQadaa(words) ?? wird(words, world) ?? khatma(words) ?? mark(words) ?? remind(s, world) ?? remember(s);
}

/** Requests that only Athar could have understood, by how they begin, and a way of saying each that the phone can do alone. */
const SAY_IT: Array<[RegExp, string]> = [
  [/^(?:احذف|الغ|الغي|امسح|شيل|وقف|اوقف|عطل) (?:ال)?(?:تذكير|منبه)/, "ألغِ تذكير الضحى"], [/^(?:صحي?ني|ايقظي?ني|قومي?ني|wake me|set (?:an |the )?alarm|(?:اضبط|اظبط|ظبط|اعمل|حط|شغل)(?: ?لي)? (?:ال)?منبه)/, "صحّني الساعة ٤ صباحًا"], [/^(?:اضبط|اعمل|حط|ابدا|خطط|رتب)(?: ?لي)? (?:خطه )?(?:ل)?(?:ختمه|الختمه|ختمتي)/, "اضبط ختمة في ٣٠ يومًا"],
  [/^(?:شغل|شغلي|شغللي|سمعني|اسمعني|play) /, "شغّل سورة الكهف بصوت المنشاوي"], [/^(?:سجل|سجلي|سجللي) /, "سجّل أني صليت الظهر"],
  // What was kept from these talks, not what they memorise of the Quran: that has a page of its own.
  [/^(?!.*(?:قران|سوره|سور|جزء|اجزاء|ايه|ايات|صفح|حزب|محفوظ))(?:(?:عايزه?|اريد|ابغي|بدي|نفسي|ممكن|حابب|حابه)(?: ان)? )?(?:راجع|راجعي|اراجع|نراجع|تراجع|اختبرني|اسالني|تختبرني|تسالني)(?: لي| معي| معايا)? .*(?:حفظت|الاجوبه|اجوبتي|الاسيله|اسيلتي)/, "راجع معي"],
  [/^(?:(?:عايزه?|اريد|ممكن)(?:ك)?(?: ان)? )?(?:احفظ|احفظي|تحفظ|تحفظي)(?: لي)? .*(?:الجواب|الاجابه|جوابك|اجابتك)/, "احفظ هذا الجواب"], [/^(?:كيف|ازاي|شلون|احكي لي|قل لي|وريني|اعرض|لخص)(?: لي)? .*(?:اسبوعي|خاطره الجمعه)/, "كيف كان أسبوعي؟"],
  [/^(?:وريني|احكي|احكي لي|قل لي) (?:عن )?اسبوعي/, "كيف كان أسبوعي؟"],
];
/** «ذكّرني بالله» asks for words. With a time in it, it asks for a reminder. */
export function wayToSay(question: string): string | null {
  const { words } = trim(hear(question)), line = words.join(" ");
  if (/^(?:ذكرني|ذكريني|فكرني|فكريني|نبهني|remind me)(?: |$)/.test(line)) return speaksOfTime(words, false) || words.some((_, i) => clockAt(words, i) ?? byPrayerAt(words, i)) ? "ذكّرني بموعد الطبيب يوم ١٥ يناير الساعة ٥ مساءً" : null;
  return SAY_IT.find(([r]) => r.test(line))?.[1] ?? null;
}

export function understand(text: string, world: World): Understood | null {
  const heard = hearOut(text, world);
  // An order that the app itself would not take is not given.
  return heard && "do" in heard && heard.do.some((o) => typeof readOrder({ ...o.args, action: o.action }) === "string") ? null : heard;
}
function hearOut(text: string, world: World): Understood | null {
  if (text.length > 200 || showsDistress(text)) return null;
  const all = trim(hear(text)), { words, from, written } = all;
  if (!words.length || words.length > 26) return null;
  const whole = single(all, world);
  if (whole) return whole;
  // «شغّل يس، ووقّف بعد ٢٠ دقيقة»: two or three requests, each clear by itself.
  for (let i = 1; i < words.length; i++) {
    const w = words[i]!, next = w === "و" || w === "and" || w === "then" || w === "ثم" || w === "وبعدين" ? i + 1 : /^و./.test(w) ? i : 0;
    if (!next) continue;
    const head = single(trim({ words: words.slice(0, i), from: from.slice(0, i), written }), world);
    if (!head || !("do" in head || "see" in head)) continue;
    const tail = { words: words.slice(next), from: from.slice(next), written }, stripped = next === i ? { ...tail, words: [w.slice(1), ...tail.words.slice(1)] } : tail;
    const before = "do" in head ? head.do.at(-1) : undefined, rest = after(trim(stripped), before ? { ...world, last: before, playing: world.playing || before.action === "play_surah" || before.action === "play_radio" } : world);
    if (!rest) continue;
    if ("do" in head && "do" in rest && head.do.length + rest.do.length <= 4) return { do: [...head.do, ...rest.do] };
    if ("see" in head && "see" in rest) return { see: [...new Set([...head.see, ...rest.see])] };
  }
  return null;
}
const after = (s: Said, world: World): Understood | null => single(s, world) ?? (s.words.length > 3 ? hearOut(s.words.join(" "), world) : null);
