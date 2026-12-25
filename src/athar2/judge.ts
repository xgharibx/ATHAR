/**
 * «تحقّق قبل أن تنشر»: what a comparison with the books means, in words
 * (Verdict.tsx draws it). It says only what was found and where, and who judged
 * it. What was not found is «لم أجده», never «لا يصح».
 */
import { type checkMessage, type Finding, isMadeUp, type Standing } from "../../supabase/functions/athar2/check";
import { sharedWords } from "../../supabase/functions/athar2/weigh";
import { fold, stem, stems } from "../../supabase/functions/athar2/words";
import { STANDS } from "../../supabase/functions/athar2/weigh";
import type { Ayah, Hadith, Item, Piece } from "./types";

/** `source`: the hadith that the advice rests on, when it rests on one, with its words. */
export type Check = Awaited<ReturnType<typeof checkMessage>> & { source?: Hadith; sourceLit?: Finding["lit"] };
/** Good to pass on with its source; not as it stands; read this first; not known; and `said`: somebody's own words, to be taken for what they are. */
export type Tone = "ok" | "no" | "mind" | "unknown" | "said";
export type Judged = { tone: Tone; head: string; notes: string[] };

const hadithOf = (f: Finding): Hadith | null => { const i = f.items[0]; return i?.kind === "hadith" ? i : null; };
const BASE: Record<Standing, string> = { sound: "حديث ثابت", weak: "حديث ضعيف", differ: "حديث اختلف العلماء في صحته", ungraded: "حديث لم أجد حكمًا عليه" };
const TONE: Record<Standing, Tone> = { sound: "ok", weak: "no", differ: "mind", ungraded: "mind" };
const missing = (f: Finding, where: "before" | "inside" | "after"): string[] => (f.lost ?? []).filter((l) => l.where === where).map((l) => l.words);
const unmarked = (w: string): string => w.replace(/[\u064B-\u0652\u0670]/g, "");
const quoted = (list: string[]): string => list.map((w) => `«${w}»`).join("، و");
/** «قال الله تعالى» is rightly said of a hadith qudsi: the Prophet ﷺ tells it from his Lord. */
const isQudsi = (h: Hadith, at: number): boolean => /(?:قال|يقول|قول) (?:الله|ربكم|ربنا)|عن ربه|ان الله (?:عز وجل )?(?:قال|يقول)/.test(fold(h.text.slice(0, at)).replace(/ (?:تبارك وتعالي|عز وجل|تعالي)/g, "")) || h.book === "qudsi";

function ofQuran(f: Finding): Judged {
  const before = missing(f, "before"), inside = missing(f, "inside"), after = missing(f, "after"), odd = f.words.some((w) => w.odd), called = f.as === "hadith" ? ["الرسالة تذكرها على أنها حديث، وهي من القرآن."] : [];
  if (f.found === "not a verse") return { tone: "no", head: "لم أجدها في القرآن", notes: ["قارنتُ كلماتها بالمصحف كله، ولم أجد آية بها."] };
  if (f.found === "misquoted") return { tone: "no", head: "ليست كما في المصحف", notes: [odd ? "الكلمات المعلّمة ليست في هذا الموضع من المصحف، برواية حفص عن عاصم." : "", inside.length ? `سقط من الرسالة: ${quoted(inside)}.` : "", ...called].filter(Boolean) };
  if (before.length) return { tone: "no", head: `سقطت من أولها ${quoted(before.map(unmarked))}`, notes: ["هكذا يتغيّر معناها. اقرأها كما في المصحف:", ...called] };
  const name = new Set(f.lit.map((l) => l.id)).size > 1 ? "آيات من القرآن" : "آية من القرآن";
  if (f.beside) return { tone: "mind", head: `${name}، ومعها كلام ليس منها`, notes: ["الكلمات المعلّمة ليست من الآية.", ...called] };
  if (after.length) return { tone: "mind", head: `${name}، ولم تكتمل`, notes: ["ما بعدها من تمام الكلام، فاقرأه معها:", ...called] };
  return { tone: called.length ? "mind" : "ok", head: name, notes: called };
}

function ofHadith(f: Finding, h: Hadith): Judged {
  const standing = f.standing ?? "ungraded", before = missing(f, "before"), inside = missing(f, "inside"), after = missing(f, "after"), odd = f.words.some((w) => w.odd);
  const madeUp = standing === "weak" && h.rulings.some((r) => isMadeUp(r.ruling)), base = madeUp ? "حديث لا يصح" : BASE[standing];
  const weak = standing === "weak" && !madeUp ? ["هذا حكمهم على هذه الرواية. وقد يصح بعضها، أو معناها، من طريق آخر."] : [];
  // Whose words they are comes before how sound they are.
  if (f.whose === "companion" || f.whose === "follower") return { tone: "mind", head: f.whose === "companion" ? "من كلام صحابي، لا من كلام النبي ﷺ" : "من كلام من جاء بعد الصحابة، لا من كلام النبي ﷺ", notes: [`هكذا حكم عليه من نظر فيه من العلماء${standing === "weak" ? "، وضعّفوا نسبته إليه أيضًا" : ""}.`, ...(odd ? ["الكلمات المعلّمة ليست في لفظه."] : [])] };
  if (f.found === "part") return { tone: "no", head: `بعضه ${base}، وفيه زيادة لم أجدها`, notes: ["الكلمات المعلّمة لم أجدها في هذا الحديث.", ...weak] };
  if (before.length) return { tone: "no", head: `سقطت من أوله ${quoted(before.map(unmarked))}`, notes: ["هكذا يتغيّر معناه. وهذا لفظه في الكتاب:", ...weak] };
  if (f.order) return { tone: standing === "weak" ? "no" : "mind", head: `قريب من ${base}، بترتيب آخر`, notes: [`${odd ? "الكلمات المعلّمة ليست في لفظه. " : ""}وهذا لفظه في الكتاب:`, ...weak] };
  if (odd) return { tone: standing === "weak" ? "no" : "mind", head: `قريب من ${base}`, notes: [`الكلمات المعلّمة ليست في لفظه${inside.length ? `، وسقط منه: ${quoted(inside)}` : ""}. وهذا لفظه:`, ...weak] };
  if (inside.length) return { tone: standing === "weak" ? "no" : "mind", head: `${base}، سقطت منه كلمات`, notes: [`سقط من الرسالة: ${quoted(inside)}.`, ...weak] };
  if (after.length) return { tone: standing === "weak" ? "no" : "mind", head: `${base}، ولم يكتمل`, notes: [`بعده في الكتاب: ${quoted(after)}.`, ...weak] };
  if (f.whose === "unclear") return { tone: standing === "weak" ? "no" : "mind", head: "في كتب الحديث، فانظر من قاله", notes: ["لم أجد قبل هذه الكلمات ذكر النبي ﷺ، فقد تكون من كلام غيره.", ...weak] };
  if (f.as === "quran") return isQudsi(h, f.lit[0]?.at ?? 0) ? { tone: TONE[standing], head: `${base}، وليس آية`, notes: ["يرويه النبي ﷺ عن ربه، ويسمّى حديثًا قدسيًّا.", ...weak] } : { tone: standing === "sound" ? "mind" : TONE[standing], head: `ليست آية، بل ${base}`, notes: weak };
  return { tone: TONE[standing], head: base, notes: weak };
}

/** What the message says of its source, when the source does not have it. «لم أجده فيه»: that book is on the phone, and was looked through. */
function ofClaim(f: Finding): string[] {
  const away = (f.claimed ?? []).filter((c) => !c.there).map((c) => c.name);
  if (!away.length) return [];
  return f.items[0]?.kind === "verse" ? [`الرسالة تذكر موضعًا آخر: ${away.join("، ")}.`] : [`الرسالة تقول إنه في ${away.join(" و")}، ولم أجده ${away.length > 1 ? "فيهما، ولا قريبًا منه" : "فيه، ولا قريبًا منه"}.`];
}
/** What one saying of the message comes to. */
export function judge(f: Finding): Judged {
  const j = judgeText(f), claim = ofClaim(f), cut = f.cut ? ["نظرتُ في أوله فقط، لأنه طويل."] : [];
  // A false source is a fault in the message, even where the words are sound.
  return { ...j, tone: claim.length ? (j.tone === "ok" ? "mind" : j.tone === "unknown" ? "no" : j.tone) : j.tone, notes: [...claim, ...j.notes, ...cut] };
}
function judgeText(f: Finding): Judged {
  if (f.found === "verse" || f.found === "misquoted" || f.found === "not a verse") return ofQuran(f);
  const h = hadithOf(f);
  if (h) return ofHadith(f, h);
  return f.as === "hadith" ? { tone: "unknown", head: "لم أجده في كتب الحديث التي على هاتفك", notes: ["بحثتُ في الكتب التسعة. وهذا وحده لا يعني أنه لا يصح: قد يكون في كتاب آخر."] }
    : { tone: "unknown", head: "لم أجده في القرآن ولا في كتب الحديث التسعة", notes: ["قد يكون من كلام الناس، وقد يكون في كتاب آخر."] };
}

/** «كفى بالمرء إثمًا أن يحدّث بكل ما سمع»: the advice has its source too. */
export const ADVICE_FROM = { id: "abudawud:4992", words: "كفى بالمرء إثما أن يحدث بكل ما سمع" };
/** One line for the whole message. `cited`: it rests on that hadith. */
export function adviceOf(check: Pick<Check, "findings" | "rest" | "foreign">): { tone: Tone; text: string; cited: boolean } {
  if (check.foreign) return { tone: "unknown", text: "ليست بالعربية، فلا أستطيع أن أقارنها بكتب التطبيق", cited: false };
  const tones = check.findings.map((f) => judge(f).tone), brought = check.findings.some((f) => judge(f).tone === "unknown" && f.as !== "plain");
  if (!tones.length) return { tone: "unknown", text: "ليس فيها آية ولا حديث أعرفه", cited: false };
  if (tones.includes("no")) return { tone: "no", text: "لا تنشرها كما هي", cited: true };
  if (brought) return { tone: "unknown", text: "لا تنشرها قبل أن تعرف مصدرها", cited: true };
  if (tones.includes("mind")) return { tone: "mind", text: "اقرأ هذا قبل أن تنشرها", cited: false };
  if (tones.includes("unknown")) return { tone: "unknown", text: "لا أعرف مصدر هذا الكلام", cited: false };
  return { tone: "ok", text: check.rest ? "ما وجدته فيها ثابت، ولم أنظر في غيره" : tones.length > 1 ? "ما فيها ثابت، فانشرها بمصادره" : "ثابت، فانشره بمصدره", cited: false };
}

// ---- what Athar read in it, beyond what the phone could settle
export const POINT_TONE: Record<string, Tone> = { right: "ok", wrong: "no", detail: "mind", unfounded: "unknown", unsure: "unknown", opinion: "said", outside: "said" };
type Read = Array<{ piece: Piece }>;
/** What the phone found and is still to be shown: a saying that Athar has judged by wider books, or a plain sentence that it read, does not stand there a second time as «not found». */
export function stillFound(findings: Finding[], shown: Read): Finding[] {
  const judged = shown.flatMap(({ piece: p }) => (p.said && (p.type === "verdict" || p.type === "point") ? [p.said] : []));
  return findings.filter((f) => f.found !== "none" || (f.as !== "plain" && !judged.some((s) => sharedWords(s, f.said) >= 0.6 || sharedWords(f.said, s) >= 0.6)));
}
// What stands before the word is counted letter by letter: a loose star here would hold the phone still on «لللللللل».
const HEALS = /(?:^| )[وف]?[بل]?(?:ال|ل)?(?:علاج|يعالج|تعالج|يشفي|تشفي|شفا|يقضي علي|سرطان|سكري|مريض السكر|ضغط الدم|الكبد|الكلي|فيروس|كورونا|مرض|امراض|دوا|ادويه|جلطه|جلطات|جرعه|مناعه)(?= |$)/;
/** It speaks of a cure, and the books of religion do not: whoever is ill must not go by it. */
export const speaksOfCures = (message: string, shown: Read): boolean => HEALS.test(fold(message)) && shown.some(({ piece: p }) => p.type === "point" && (p.stands === "outside" || p.stands === "unfounded" || p.stands === "unsure"));
/** One line for the whole message, once Athar has read it too. */
export function adviceAfter(check: Pick<Check, "findings">, shown: Read): { tone: Tone; text: string; cited: boolean } {
  const found = stillFound(check.findings, shown), points = shown.flatMap(({ piece: p }) => (p.type === "point" ? [POINT_TONE[p.stands ?? ""] ?? "unknown"] : [])), sayings = shown.flatMap(({ piece: p }) => (p.type === "verdict" ? [TONE_OF[p.stands ?? "unknown"] ?? "unknown"] : [])), kind = shown.find(({ piece: p }) => p.type === "gist")?.piece.kind;
  const tones: Tone[] = [...found.map((f) => judge(f).tone), ...sayings, ...points];
  if (kind === "question" && !tones.includes("no")) return { tone: "said", text: "هذا سؤال، وهذا ما وجدته فيه", cited: false };
  if (tones.includes("no")) return { tone: "no", text: "لا تنشرها كما هي", cited: true };
  if (sayings.includes("unknown") || found.some((f) => judge(f).tone === "unknown")) return { tone: "unknown", text: "لا تنشرها قبل أن تعرف مصدرها", cited: true };
  if (tones.includes("mind")) return { tone: "mind", text: "اقرأ هذا قبل أن تنشرها", cited: false };
  if (tones.includes("unknown")) return { tone: "unknown", text: "فيها كلام لم أجد له مصدرًا", cited: false };
  if (tones.includes("ok")) return { tone: "ok", text: tones.includes("said") ? "ما فيها من الدين صحيح، والباقي كلام صاحبها" : "ما فيها صحيح، فانشرها بمصادرها", cited: false };
  if (shown.some(({ piece: p }) => p.type === "point" && p.stands === "opinion")) return { tone: "said", text: "رأي صاحبها، وليس فيها حكم ولا حديث", cited: false };
  if (points.length) return { tone: "said", text: "ليس فيها كلام في الدين أزنه بكتبي", cited: false };
  return adviceOf({ findings: found, rest: "", foreign: undefined });
}

/** A message in another language can still be asked about: Athar looks for what it says in the Arabic books. */
export const askForeign = (message: string): string => `Is this an authentic hadith? «${message.replace(/\s+/g, " ").trim().slice(0, 900)}»`;
/** A text that brings neither an ayah nor a hadith that the phone knows. */
export const askWhence = (message: string): string => `ما مصدر هذا الكلام؟ «${message.replace(/\s+/g, " ").trim().slice(0, 900)}»`;
/** What Athar can be asked about it, in books wider than the phone's: only this saying goes with the question. */
export function furtherOf(f: Finding): { name: string; ask: string } | null {
  const { tone } = judge(f), said = f.said.replace(/\s+/g, " ").slice(0, 900);
  if (f.found === "none") return { name: "ابحث عن حكمه في كتب أوسع", ask: `هل يصح هذا الحديث؟ «${said}»` };
  if (f.found === "verse" || f.found === "misquoted" || f.found === "not a verse") return null;
  return tone === "ok" ? { name: "ما معنى هذا الحديث؟", ask: `ما معنى هذا الحديث؟ «${said}»` } : { name: "هل في معناه حديث ثابت؟", ask: `هل في معنى هذا الكلام حديث ثابت؟ «${said}»` };
}

// ---- the part of a long text that has the words
export type Cut = { text: string; lit: Array<{ at: number; end: number }>; before: boolean; after: boolean };
/** The words that were found with some of what stands around them, on whole words. */
export function cutAround(item: Item, lit: Finding["lit"], room = 420): Cut {
  const text = "text" in item ? item.text : "", begin = item.kind === "hadith" ? item.text.split(" ").slice(0, item.begin).join(" ").length : 0, mine = lit.filter((l) => l.id === item.id).sort((a, b) => a.at - b.at), first = mine[0]?.at ?? begin, last = mine.at(-1)?.end ?? first;
  if (text.length <= room || (first >= begin && text.length - begin <= room)) { const from = first >= begin && begin > 0 ? begin + 1 : 0; return { text: text.slice(from), lit: mine.map((l) => ({ at: l.at - from, end: l.end - from })), before: false, after: false }; }
  const spare = Math.max(60, Math.round((room - (last - first)) / 2)), back = Math.max(first >= begin ? begin : 0, first - spare), on = Math.min(text.length, last + spare);
  const from = back === 0 ? 0 : text.indexOf(" ", back) + 1 > first ? first : text.indexOf(" ", back) + 1, to = on === text.length ? on : text.lastIndexOf(" ", on) > last ? text.lastIndexOf(" ", on) : last;
  return { text: text.slice(from, to), lit: mine.map((l) => ({ at: l.at - from, end: l.end - from })), before: from > begin + 1, after: to < text.length };
}

// ---- the answer to whoever sent it
/** `text`: the right words, when the message has them wrong. */
/** `said` is empty where a sound saying is offered in the place of the one before it. */
export type ReplyLine = { said?: string; says: string; text?: string; verse?: boolean; name?: string };
const brief = (t: string, words = 12): string => { const w = t.replace(/[«»"“”]/g, "").replace(/\s+/g, " ").trim().split(" "); return w.length > words + 2 ? `${w.slice(0, words).join(" ")} …` : w.join(" "); };
/** «الألباني: ضعيف، أحمد شاكر: ضعيف». Al-Bukhari and Muslim need no one to vouch for them. */
const byWhom = (h: Hadith): string => h.rulings.slice(0, 3).map((r) => `${r.scholar}: ${r.ruling}`).join("، ");
const ayahName = (list: Ayah[]): string => { const first = list[0]!, last = list.at(-1)!; return list.length > 1 && last.surah === first.surah ? `${first.name}-${last.name.split("الآية ")[1] ?? ""}` : first.name; };
/** The clauses of a long ayah that have the words, from one stop of the mushaf to the next: it is never cut in the middle of what it says. */
export function clauseOf(v: Ayah, lit: Finding["lit"]): string {
  const mine = lit.filter((l) => l.id === v.id); if (v.text.length < 200 || !mine.length) return v.text;
  const stops = [...v.text.matchAll(/[ۖۗۚۘ]\s*/g)].map((m) => m.index + m[0].length), first = Math.min(...mine.map((l) => l.at)), last = Math.max(...mine.map((l) => l.end));
  return v.text.slice(stops.filter((p) => p <= first).at(-1) ?? 0, stops.find((p) => p >= last) ?? v.text.length).replace(/[\sۖۗۚۘ]+$/, "");
}
/** What was said, without the story around it: the words between the book's own quotation marks. */
export function sayingOf(h: Hadith, lit: Finding["lit"]): string {
  const at = lit[0]?.at ?? 0, end = lit.at(-1)?.end ?? at, from = Math.max(h.text.lastIndexOf("\"", at), h.text.lastIndexOf("“", at)), to = [h.text.indexOf("\"", Math.max(at + 1, end - 1)), h.text.indexOf("”", Math.max(at + 1, end - 1))].filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? -1;
  // Marks come in pairs: an odd number before it means that the words stand inside one.
  const inside = from >= 0 && to > from && (h.text.slice(0, at).match(/["“”]/g)?.length ?? 0) % 2 === 1, said = inside ? h.text.slice(from + 1, to).replace(/^[\s،.]+|[\s،.]+$/g, "") : "";
  if (said && said.length <= 420) return said;
  const c = cutAround(h, lit, 300); return `${c.before ? "… " : ""}${c.text.replace(/^[\s"،.]+|[\s"،.]+$/g, "")}${c.after ? " …" : ""}`;
}
function lineOf(f: Finding): ReplyLine {
  const said = brief(f.said), { head } = judge(f), away = (f.claimed ?? []).filter((c) => !c.there).map((c) => c.name).join(" ولا في "), h = hadithOf(f), verses = f.items.filter((i): i is Ayah => i.kind === "verse");
  if (verses.length) {
    const right = verses.map((v) => clauseOf(v, f.lit)).join(" ۝ "), place = ayahName(verses);
    return f.found === "misquoted" || f.lost?.length ? { said, says: f.found === "misquoted" ? "ليست الآية بهذا اللفظ. وهذا نصّها:" : "للآية تمام، وهذا نصّها:", text: right, verse: true, name: place } : { said, says: f.beside ? "آية من القرآن، وما زاد عليها ليس منها" : away ? "آية من القرآن، وهذا موضعها:" : "آية من القرآن", name: place };
  }
  if (h) {
    const name = [h.name, byWhom(h)].filter(Boolean).join("، "), wrong = (f.found !== "whole" && f.found !== "part") || Boolean(f.lost?.length);
    // Weak words are not written out again for others to copy.
    const before = missing(f, "before").map(unmarked), how = f.order || f.words.some((w) => w.odd) ? "ليس بهذا اللفظ" : before.length ? `سقطت من أوله ${quoted(before)}` : missing(f, "inside").length ? "سقطت منه كلمات" : "لم يكتمل";
    if (f.found === "part") return { said, says: `${head.split("،")[0]!}. أما «${brief(f.words.filter((w) => w.odd).map((w) => w.text).join(" "), 9)}» فلم أجده فيه`, name };
    return wrong && f.standing !== "weak" ? { said, says: `${how}. وهذا لفظه:`, text: sayingOf(h, f.lit), name } : { said, says: away ? `${head}. ولم أجده في ${away}` : head, name };
  }
  return f.found === "not a verse" ? { said, says: "لم أجد في المصحف آية بهذا اللفظ" } : { said, says: `لم أجده في ${away ? `${away}، ولا في غيره من كتب الحديث التسعة` : f.as === "hadith" ? "كتب الحديث التسعة" : "القرآن ولا في كتب الحديث التسعة"}. فما مصدره؟` };
}
/** Athar's own verdict (Pieces.tsx): its sign, and what goes back to the sender. */
export const TONE_OF: Record<string, Tone> = { sound: "ok", weak: "no", fabricated: "no", disputed: "mind", unknown: "unknown" };
export function replyFor(p: Piece, items: Record<string, Item>): ReplyLine[] {
  const names = [...new Set((p.from ?? []).map((id) => items[id]?.name).filter(Boolean))].join("؛ "), alt = p.alt ? items[p.alt] : undefined, stands = p.stands ?? "unknown";
  return [
    { said: brief(p.said ?? "", 16), says: stands === "unknown" ? "لم أجد له مصدرًا. فهل تعرف مصدره؟" : p.text ?? STANDS[stands]!, ...(names ? { name: names } : {}) },
    ...(alt?.kind === "hadith" ? [{ says: "والثابت في هذا المعنى:", text: sayingOf(alt, touching(alt, p.said ?? "")), name: [alt.name, byWhom(alt)].filter(Boolean).join("، ") }] : []),
  ];
}
/** What goes back about a message that Athar read: its sayings, and those of its statements that need a word. */
/** What needs a word comes first, and alone: to whoever sent it, a list of all that is right in it says little. */
export function replyAfter(check: Pick<Check, "findings">, shown: Read, items: Record<string, Item>, cures = false): ReplyLine[] {
  const name = (p: Piece): string => [...new Set((p.from ?? []).map((id) => items[id]?.name).filter(Boolean))].slice(0, 2).join("؛ ");
  const all: Array<{ tone: Tone; lines: ReplyLine[] }> = [
    ...stillFound(check.findings, shown).map((f) => ({ tone: judge(f).tone, lines: [lineOf(f)] })),
    ...shown.flatMap(({ piece: p }) => (p.type === "verdict" ? [{ tone: TONE_OF[p.stands ?? "unknown"] ?? "unknown", lines: replyFor(p, items) }] : p.type !== "point" || p.stands === "opinion" || p.stands === "outside" ? [] : [{ tone: POINT_TONE[p.stands ?? ""] ?? "unknown", lines: [{ said: brief(p.said ?? "", 14), says: p.stands === "unfounded" ? "لم أجد له مصدرًا. فهل تعرف مصدره؟" : p.stands === "unsure" ? "لم أستطع أن أتثبّت منه. فهل تعرف مصدره؟" : p.text ?? "", ...(name(p) ? { name: name(p) } : {}) }] }])),
  ];
  const word = all.filter((x) => x.tone !== "ok"), told = word.length && word.length < all.length ? [...word.flatMap((x) => x.lines).slice(0, 5), { says: "وما بقي مما نظرتُ فيه منها يوافق المصادر." }] : all.flatMap((x) => x.lines).slice(0, 5);
  return cures ? [{ says: "ما فيها عن العلاج يُسأل عنه طبيب، فلا يُترك بسببه دواء." }, ...told] : told;
}
/** Where a hadith touches the matter of a saying: a word of the same root, or else where its own words begin. A long one is shown from there. */
export function touching(h: Hadith, saying: string): Finding["lit"] {
  const begin = h.text.split(" ").slice(0, h.begin).join(" ").length, matter = stems(saying).filter((w) => w.length > 2), alike = (w: string) => w.length > 2 && matter.some((m) => w.startsWith(m) || m.startsWith(w)), quote = h.text.slice(begin).search(/["“]/), from = quote < 0 ? begin : begin + quote + 1;
  for (const m of h.text.slice(from).matchAll(/\S+/g)) if (fold(m[0]).split(" ").some((w) => alike(stem(w)))) return [{ id: h.id, at: from + m.index, end: from + m.index + m[0].length }];
  const at = from + Math.max(0, h.text.slice(from).search(/\S/));
  return [{ id: h.id, at, end: at + 1 }];
}
/** A polite answer, one line for each saying. Nothing in it tells a man from a woman. */
export const replyTo = (check: Pick<Check, "findings">): ReplyLine[] => check.findings.slice(0, 5).map(lineOf);
export const REPLY_OPENS = "جزاك الله خيرًا. نظرتُ في الرسالة قبل نشرها:";
/** The same answer in plain words, for a message or for copying. */
export const replyWords = (lines: ReplyLine[]): string => [REPLY_OPENS, ...lines.map((l) => [l.said ? `${lines.length > 1 ? "• " : ""}«${l.said}»: ${l.says}` : l.says, l.text ? (l.verse ? `﴿${l.text}﴾` : `«${l.text}»`) : "", l.name ? `(${l.name.replace(/^سورة /, "")})` : ""].filter(Boolean).join("\n"))].join("\n\n");
