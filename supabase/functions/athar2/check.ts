/**
 * «تحقّق قبل أن تنشر»: a message someone received, taken apart into the sayings
 * it carries, and each held against the Quran and the books of hadith, word by
 * word. No AI takes part, so the phone does it alone, with no internet, and
 * nothing of the message leaves it.
 *
 * What it says is only what the comparison shows. A saying that is not found is
 * «not found», never «false»: there are more books than these.
 */
import type { Ayah, Hadith, Library } from "./library.ts";
import { arabicDigits, plainAyah, SURAHS } from "./texts.ts";
import { COMMON, fold, stem } from "./words.ts";

// ---- how scholars' rulings are read

const SOUND = /(?:صحيح|حسن|متفق عليه|رواه البخاري|رواه مسلم|متواتر)/, WEAK = /(?:ضعيف|موضوع|منكر|شاذ|باطل|مكذوب|لا اصل|متروك|معلول)/;
export type Grade = "sound" | "weak" | "other";
/** Sound, weak, or neither («موقوف»). The scholar's own word is always what is written. */
export const gradeOf = (ruling: string): Grade => { const r = fold(ruling), sound = SOUND.test(r), weak = WEAK.test(r); return sound === weak ? "other" : sound ? "sound" : "weak"; };
export type Standing = "sound" | "weak" | "differ" | "ungraded";
/** Where a hadith stands by those who graded it. Al-Bukhari and Muslim are sound as books, but for the introduction of Muslim's. */
export function standingOf(h: Pick<Hadith, "book" | "number" | "rulings">): Standing {
  if (h.book === "bukhari" || (h.book === "muslim" && !h.number.startsWith("i"))) return "sound";
  // «صحيح دون قوله كذا، فإنه ضعيف» is neither the one nor the other.
  if (h.rulings.some((r) => { const f = fold(r.ruling); return SOUND.test(f) && WEAK.test(f); })) return "differ";
  const grades = h.rulings.map((r) => gradeOf(r.ruling)), sound = grades.includes("sound"), weak = grades.includes("weak");
  return sound && weak ? "differ" : sound ? "sound" : weak ? "weak" : "ungraded";
}

/** «موقوف»، «مقطوع»: the words are a companion's, or of one who came after them, by most of those who graded it. */
export function speakerOf(h: Pick<Hadith, "rulings">): "companion" | "follower" | null {
  const stops = h.rulings.map((r) => fold(r.ruling)).flatMap((r) => (/موقوف/.test(r) ? ["companion" as const] : /مقطوع/.test(r) ? ["follower" as const] : []));
  return stops.length * 2 > h.rulings.length ? stops[0]! : null;
}
/** Made up, or without origin: worse than weak. */
export const isMadeUp = (ruling: string): boolean => /(?:موضوع|مكذوب|باطل|لا اصل|كذب)/.test(fold(ruling));

// ---- words

const MARKS = "[\\u064B-\\u065F\\u0670\\u0640]*";
const key = (w: string): string => fold(w.normalize("NFKC"));
/** The words of a text as they stand, each with its key; what is only a sign or a flower has none, and is left out of the count. */
export type Word = { text: string; key: string };
export function wordsOf(text: string): Word[] {
  const out: Word[] = [];
  let and = "";
  for (const raw of text.split(/\s+/)) {
    if (!raw) continue;
    const keys = key(raw).split(" ").filter(Boolean);
    // «و انما»: an «و» typed apart belongs to the word after it.
    if (keys.length === 1 && keys[0] === "و") { out.push({ text: raw, key: "" }); and = "و"; continue; }
    if (and && keys.length) { keys[0] = and + keys[0]; and = ""; }
    // «ومن/الى» typed without a space is two words, and shown as the one it was.
    keys.forEach((k, i) => out.push({ text: i ? "" : raw, key: k }));
    if (!keys.length && out.length) out.push({ text: raw, key: "" });
  }
  return out;
}
/** «صلّى الله عليه وسلّم», «رضي الله عنه»: said or left out, a saying is the same. */
const RESPECT = /(?:^| )(?:صلي الله (?:تعالي )?عليه (?:وعلي اله |واله )?(?:وصحبه )?وسلم(?: تسليما)?|صلي الله عليه|عليه (?:افضل )?(?:الصلاه و(?:ازكي )?)?السلام|رضي الله (?:تعالي )?(?:عنهما|عنهم|عنها|عنه)|عز وجل|سبحانه وتعالي|صلعم)(?= |$)/g;
function withoutRespect(keys: string[]): boolean[] {
  const kept = keys.map(() => true), at: number[] = []; let line = "";
  keys.forEach((k) => { at.push(line.length); line += `${k} `; });
  for (const m of line.matchAll(RESPECT)) { const from = m.index + (m[0].startsWith(" ") ? 1 : 0), to = m.index + m[0].length; at.forEach((p, i) => { if (p >= from && p < to) kept[i] = false; }); }
  return kept;
}
const lead = (w: string): string => (w.length > 3 ? w.replace(/^[وف]/, "") : w === "ومن" || w === "فمن" ? "من" : w === "ولا" || w === "فلا" ? "لا" : w === "وان" || w === "فان" ? "ان" : w);
/** The same word of a hadith, whether or not an «و» joins it to what was before it. */
const sameWord = (a: string, b: string): boolean => a === b || lead(a) === lead(b) || (Math.min(a.length, b.length) >= 4 && stem(a) === stem(b));

/** How a saying lies on a text: for each of its words the word of the text that it is, or -1. */
export type Laid = { at: number[]; held: number; from: number; to: number };
/** The best place of a saying in a text: a run of the same words in the same order, with small gaps on either side. */
export function lay(said: string[], there: string[], same: (a: string, j: number, i: number) => boolean = (a, j) => sameWord(a, there[j]!), joined?: { two: (a: string, j: number) => boolean; split: (a: string, j: number) => boolean }): Laid {
  const n = said.length, m = there.length, w = m + 1, score = new Float32Array((n + 1) * w), how = new Uint8Array((n + 1) * w);
  let best = 0, end = 0;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const k = i * w + j, hit = same(said[i - 1]!, j - 1, i - 1), across = score[k - w - 1]! + (hit ? 3 : -1.5), up = score[k - w]! - 1, back = score[k - 1]! - 1;
    let s = 0, h = 0;
    if (across > s) { s = across; h = hit ? 1 : 2; }
    if (up > s) { s = up; h = 3; }
    if (back > s) { s = back; h = 4; }
    if (joined && !hit) {
      if (i > 1 && score[k - 2 * w - 1]! + 5 > s && joined.two(said[i - 2]! + said[i - 1]!, j - 1)) { s = score[k - 2 * w - 1]! + 5; h = 5; }
      if (j > 1 && score[k - w - 2]! + 5 > s && joined.split(said[i - 1]!, j - 1)) { s = score[k - w - 2]! + 5; h = 6; }
    }
    score[k] = s; how[k] = h;
    if (s > best) { best = s; end = k; }
  }
  const at = new Array<number>(n).fill(-1);
  let k = end, from = m, to = 0, held = 0;
  while (k > 0 && how[k]) {
    const i = Math.floor(k / w), j = k % w;
    if (how[k] === 1 || how[k]! > 4) { at[i - 1] = j - 1; held++; from = Math.min(from, how[k] === 6 ? j - 2 : j - 1); to = Math.max(to, j - 1); if (how[k] === 5) { at[i - 2] = j - 1; held++; } }
    k -= [0, w + 1, w + 1, w, 1, 2 * w + 1, w + 2][how[k]!]!;
  }
  return { at, held, from: held ? from : 0, to };
}

// ---- the Quran as one line of words, so that a quote may run over several ayahs

/** The ways a word of the mushaf is spelled today. */
function typed(word: string): string[] {
  const w = word.replace(/\u0640[\u064B-\u0652]*\u0654/g, "\u0626").replace(/\u06E7/g, "\u064A");
  const keys = [fold(w), fold(word), fold(plainAyah(w)), fold(w.replace(/\u0648\u0670\u0627?/g, "\u0627").replace(/\u0649\u0670(?=[\u0621-\u064A])/g, "\u0627").replace(/\u0670/g, "\u0627")), fold(w.replace(/\u0648\u0670\u0627?/g, "\u0627").replace(/\u0649\u0670(?=[\u0621-\u064A])/g, "\u0627"))];
  // «ٱلَّيْل» is written with one lam, «رَحْمَت» in some places with an open ta, «أُو۟لُوا۟» and «جَآءُو» with and without a last alif.
  for (const k of [...keys]) { if (/..وا$/.test(k)) keys.push(k.slice(0, -1)); else if (/..و$/.test(k)) keys.push(`${k}ا`); if (/^[وفبكل]*اليل/.test(k)) keys.push(k.replace("اليل", "الليل")); if (/^(?:و|ف|ب)?(?:نعمت|رحمت|امرات|سنت|لعنت|معصيت|كلمت|شجرت|جنت|قرت|بقيت|فطرت|ابنت)$/.test(k)) keys.push(`${k.slice(0, -1)}ه`); }
  return [...new Set(keys)].filter(Boolean);
}
const bones = (w: string): string => w.replace(/[اوي]/g, "");
export class Mushaf {
  readonly ayahs: Ayah[]; keys: string[][] = []; verse: number[] = []; at: number[] = []; end: number[] = []; private where = new Map<string, number[]>();
  constructor(ayahs: Ayah[]) {
    this.ayahs = ayahs;
    // The same word stands in many places: its spellings are worked out once.
    const known = new Map<string, string[]>(), spelled = (word: string): string[] => { let k = known.get(word); if (!k) known.set(word, (k = typed(word))); return k; };
    ayahs.forEach((v, i) => { for (const m of v.text.matchAll(/\S+/g)) { const k = spelled(m[0]); if (!k.length) continue; const p = this.keys.push(k) - 1; this.verse.push(i); this.at.push(m.index); this.end.push(m.index + m[0].length); for (const one of k) { const l = this.where.get(one); if (l) l.push(p); else this.where.set(one, [p]); } } });
  }
  /** Whether a word as typed is this word of the mushaf: in one of its spellings, or in a spelling that is no other word of the Quran's. A quote may leave out the «و» it begins with. */
  is(word: string, p: number, first = false): boolean { const k = this.keys[p]!; return k.includes(word) || (first && k.some((x) => /^[وف]./.test(x) && x.slice(1) === word)) || (word.length > 3 && !this.where.has(word) && k.some((x) => bones(x).length > 1 && bones(x) === bones(word))); }
  /** One word as typed, where the mushaf has two: «ألا» for «أَن لَّا». */
  split(word: string, p: number): boolean { return (this.keys[p - 1] ?? []).some((a) => this.keys[p]!.some((b) => a + b === word || (a.endsWith("ن") && a.slice(0, -1) + b === word))); }
  /** Two words as typed, where the mushaf has one: «يا أيها», «أن لا». */
  two(words: string, p: number): boolean { return this.keys[p]!.some((k) => k === words || k === words.replace(/ن(?=[لم])/, "")); }
  /** Whether the words between are only halves of what was typed as one. */
  close(words: string[], laid: Laid, start: number): boolean { return laid.at.every((p, i) => i === 0 || p - laid.at[i - 1]! <= 1 || (p - laid.at[i - 1]! === 2 && this.split(words[i]!, start + p))); }
  /** Every stretch of at least this many words that the mushaf has in this very order, the longest wherever two meet. */
  runs(words: string[], least: number): Array<{ from: number; to: number; at: number; end: number }> {
    const found = words.map((_, i) => {
      let best = { from: i, to: i, at: -1, end: -1 };
      const starts = [...(this.where.get(words[i]!) ?? []), ...(words[i + 1] !== undefined ? this.where.get(words[i]! + words[i + 1]!) ?? [] : [])];
      for (const p of starts) {
        let a = i, b = p;
        while (a < words.length && b < this.keys.length) { if (this.keys[b]!.includes(words[a]!)) a++; else if (a + 1 < words.length && this.two(words[a]! + words[a + 1]!, b)) a += 2; else break; b++; }
        if (a - 1 > best.to || best.at < 0) best = { from: i, to: a - 1, at: p, end: b - 1 };
      }
      return best;
    }).filter((r) => r.at >= 0 && r.to - r.from + 1 >= least);
    const out: typeof found = [];
    for (const r of [...found].sort((a, b) => b.to - b.from - (a.to - a.from) || a.from - b.from)) if (!out.some((o) => o.from <= r.to && o.to >= r.from)) out.push(r);
    return out.sort((a, b) => a.from - b.from);
  }
  /** Which word of its ayah a word is, counted from one. */
  numberIn(p: number): number { let first = p; while (first > 0 && this.verse[first - 1] === this.verse[p]) first--; return p - first + 1; }
  /** How many words the ayah of this word has. */
  many(p: number): number { let last = p; while (this.verse[last + 1] === this.verse[p]) last++; return this.numberIn(last); }
  /** The place that has most of these words in a row. */
  find(words: string[]): { laid: Laid; start: number } | null {
    const votes = new Map<number, number>();
    words.forEach((w, i) => { const places = this.where.get(w); if (!places || places.length > 1_800) return; const weight = 1 / Math.sqrt(places.length); for (const p of places) { const d = (p - i) >> 2; votes.set(d, (votes.get(d) ?? 0) + weight); } });
    const top = [...votes].sort((a, b) => b[1] - a[1]).slice(0, 6);
    let best: { laid: Laid; start: number } | null = null, most = 0;
    for (const [d] of top) {
      const start = Math.max(0, d * 4 - 8), end = Math.min(this.keys.length, d * 4 + words.length + 14), there = new Array<string>(end - start).fill("");
      const laid = lay(words, there, (a, j, i) => this.is(a, start + j, i === 0), { two: (a, j) => this.two(a, start + j), split: (a, j) => start + j > 0 && this.split(a, start + j) });
      const exact = laid.at.filter((p, i) => p >= 0 && this.keys[start + p]!.includes(words[i]!)).length, better = laid.held * 100 + exact;
      if (!best || better > most) { best = { laid, start }; most = better; }
    }
    return best;
  }
  /** The same words in one place that is named, when all of them are there. */
  within(words: string[], place: NonNullable<Claim["place"]>): { laid: Laid; start: number } | null {
    const from = this.verse.findIndex((v) => this.ayahs[v]!.surah === place.surah && (!place.ayah || this.ayahs[v]!.ayah >= place.ayah)), last = place.ayah ? place.to ?? place.ayah : Infinity;
    if (from < 0) return null;
    let end = from; while (end < this.keys.length && this.ayahs[this.verse[end]!]!.surah === place.surah && this.ayahs[this.verse[end]!]!.ayah <= last) end++;
    const laid = lay(words, new Array<string>(end - from).fill(""), (a, j, i) => this.is(a, from + j, i === 0), { two: (a, j) => this.two(a, from + j), split: (a, j) => from + j > 0 && this.split(a, from + j) });
    return laid.held === words.length ? { laid, start: from } : null;
  }
}
const mushafs = new WeakMap<Library, Promise<Mushaf>>();
export const mushafOf = (library: Library): Promise<Mushaf> => { let m = mushafs.get(library); if (!m) mushafs.set(library, (m = library.quran().then((all) => new Mushaf(all)))); return m; };

// ---- one saying

export type Found = "verse" | "misquoted" | "not a verse" | "whole" | "close" | "part" | "none";
export type Finding = {
  /** The words as they stand in the message, and whether each is in the text that was found. */
  said: string; words: Array<{ text: string; odd: boolean }>;
  /** How the message brings them: as the Quran's, as the Prophet's ﷺ, or not at all. */
  as: "quran" | "hadith" | "plain";
  found: Found;
  /** The ayah or ayahs in a row, or the soundest hadith that has the words. */
  items: Array<Ayah | Hadith>;
  /** Where that hadith stands. */
  standing?: Standing;
  /** Where the message's words stand in those texts. */
  lit: Array<{ id: string; at: number; end: number }>;
  /** What the text has and the message leaves out, where it can turn the meaning: a «لا» before it, words inside it, an «إلا …» after it. */
  lost?: Array<{ where: "before" | "inside" | "after"; words: string }>;
  /** The ayah is whole, and the marked words before it or after it are not of it. */
  beside?: true;
  /** What the message says of its source, «رواه البخاري» or «البقرة: ١٥٣», and whether it is there. Only of books that are here to look in. */
  claimed?: Array<{ name: string; there: boolean }>;
  /** Only its first words were looked at. */
  cut?: true;
  /** The book has some of these words in another order. */
  order?: true;
  /** Whose words they are, when they are not known to be the Prophet's ﷺ: a companion's or a later one's by those who graded it; or nothing before them in the book names him. */
  whose?: "companion" | "follower" | "unclear";
};

const RANK: Record<Standing, number> = { sound: 3, differ: 2, ungraded: 1, weak: 0 };
const PROPHET = /^(?:[وفبلك]|ال)*(?:نبي|رسول)ه?$/;
/** The longest stretch of words in a row that the text does not have. */
const longestOdd = (odd: boolean[]): number => { let run = 0, best = 0; for (const o of odd) { run = o ? run + 1 : 0; best = Math.max(best, run); } return best; };

/** The longest stretch that stands word after word in both, when enough of it is more than common words. */
function stretch(at: number[], said: string[]): number { let best = 0, from = 0; for (let i = 1; i <= at.length; i++) if (i === at.length || at[i]! < 0 || at[i] !== at[i - 1]! + 1) { const run = at[from]! < 0 ? 0 : i - from; if (run > best && said.slice(from, i).filter((w) => w.length > 2 && !COMMON.has(w)).length >= 3) best = run; from = i; } return best; }

/** Words that stand in every other hadith, and tell nothing of which one it is. */
const FORMULA = new Set("الله رسول النبي رسوله نبي يوم القيامه يا قال قالت يقول قلت ان انه انما كان كانت هو هي هذا هذه ذلك".split(" "));
const EDGE = /[""«»“”(){}[\].,،؛:؟!]/;
/** A saying of a word or two, «لا تغضب», is that saying only where the book has it as a sentence of its own: «من قرأ» is only the beginning of many. */
function alone(text: string, said: string[]): boolean {
  const there: Array<{ key: string; opens: boolean; closes: boolean }> = []; let edge = true;
  for (const raw of text.split(/\s+/)) { const keys = key(raw).split(" ").filter(Boolean); if (EDGE.test(raw[0] ?? "")) { edge = true; const l = there.at(-1); if (l) l.closes = true; } keys.forEach((k, i) => there.push({ key: k, opens: i === 0 && edge, closes: false })); if (keys.length) { edge = EDGE.test(raw.at(-1)!); if (edge) there.at(-1)!.closes = true; } else if (EDGE.test(raw)) edge = true; }
  if (there.length) there.at(-1)!.closes = true;
  return there.some((w, i) => w.opens && there[i + said.length - 1]?.closes === true && said.every((k, j) => sameWord(k, there[i + j]!.key)));
}

/** The words that the comparison left out, and that the book has a little before or after: told in another order. `mostly`: nearly all of those that carry meaning are. */
function elsewhere(said: string[], laid: Laid, books: string[]): { at: Set<number>; mostly: boolean } {
  const around = Math.ceil(said.length * 1.5), used = new Set(laid.at), there = books.slice(Math.max(0, laid.from - around), laid.to + around + 1).filter((_, i) => !used.has(i + Math.max(0, laid.from - around))), at = new Set<number>(); let carry = 0, told = 0;
  said.forEach((w, i) => { if (laid.at[i]! >= 0) return; const has = there.some((t) => sameWord(w, t)); if (has) at.add(i); if (w.length > 2 && !COMMON.has(w)) { carry++; if (has) told++; } });
  return { at, mostly: carry > 1 && told >= carry * 0.75 };
}
const NOT = new Set("لا لم لن ما ليس ليست غير ولا ولم ولن وما وليس فلا فلم فلن فما فليس".split(" "));
/** Words after which the sentence is not over: an exception, a limit, a condition, or who is meant. */
const YET = new Set("الا حتي غير سوي لمن اذا وهو وهي وهم وانتم الذي التي الذين".split(" ")), YET_TWO = /^(?:ما لم|ان لم|ما دام|ما دامت|ما داموا|ما كان)$/;
/** Words that change nothing when they are left out. */
const LIGHT = new Set("و ان انه قال قد ثم هو هي يا اي ايها هذا قل كان كانت تعالي لك لكم له لها لهم به بها فيه فيها".split(" "));
type Gap = { where: "before" | "inside" | "after"; from: number; to: number };
/** The places where the text says more than the message, and it matters. */
function gapsOf(at: number[], word: (i: number) => string | undefined): Gap[] {
  const out: Gap[] = [], first = at[0]!, last = at.at(-1)!;
  if (first > 0 && NOT.has(word(first - 1)!)) out.push({ where: "before", from: first - 1, to: first - 1 });
  for (let i = 1; i < at.length; i++) { const a = at[i - 1]!, b = at[i]!; if (a < 0 || b - a < 2) continue; const between = Array.from({ length: b - a - 1 }, (_, k) => word(a + 1 + k) ?? ""); if (between.some((w) => !LIGHT.has(w))) out.push({ where: "inside", from: a + 1, to: b - 1 }); }
  const next = last < 0 ? undefined : word(last + 1);
  if (next && (YET.has(next) || YET_TWO.test(`${next} ${word(last + 2) ?? ""}`))) out.push({ where: "after", from: last + 1, to: last + 1 });
  return out;
}
/** The words of a book's text, each with where it stands. */
type Spot = { key: string; at: number; end: number };
const spotsOf = (text: string): Spot[] => { const out: Spot[] = []; for (const m of text.matchAll(/\S+/g)) for (const k of key(m[0]).split(" ")) if (k) out.push({ key: k, at: m.index, end: m.index + m[0].length }); return out; };
/** Neighbours in the text make one stretch. */
function stretches(id: string, at: number[], spots: ArrayLike<Pick<Spot, "at" | "end">>): Finding["lit"] {
  const out: Finding["lit"] = []; let before = -2;
  for (const p of [...new Set(at.filter((p) => p >= 0))].sort((a, b) => a - b)) { if (p === before + 1) out.at(-1)!.end = spots[p]!.end; else out.push({ id, at: spots[p]!.at, end: spots[p]!.end }); before = p; }
  return out;
}
const bareEdges = (t: string): string => t.replace(/^[\s"«»“”.,،؛:()[\]{}]+|[\s"«»“”.,،؛:()[\]{}]+$/g, "");

/** The most words of one saying that are looked at. */
const LONGEST = 260;
export async function checkSaying(library: Library, text: string, as: Finding["as"] = "plain", says: Claim = {}): Promise<Finding> {
  let found = await compare(library, text, as, says);
  // «… سورة الرعد» after an ayah is its place, and not a word that was added to it.
  if (as !== "hadith" && (found.beside || found.found === "misquoted")) { const named = placeAtEnd(text); if (named) { const again = await compare(library, named.text, as, { ...says, place: named.place }); if (again.found === "verse" && !again.beside) found = again; } }
  return wordsOf(text).length > LONGEST ? { ...found, cut: true } : found;
}
async function compare(library: Library, text: string, as: Finding["as"], says: Claim): Promise<Finding> {
  const all = wordsOf(text).slice(0, LONGEST), kept = withoutRespect(all.map((w) => w.key)), real = all.flatMap((w, i) => (w.key && kept[i] ? [i] : [])), said = real.map((i) => all[i]!.key), count = said.length, weight = said.filter((w) => w.length > 1 && !COMMON.has(w) && !FORMULA.has(w)).length;
  const shown = (odd: ReadonlySet<number>): Finding["words"] => { const out: Finding["words"] = []; all.forEach((w, i) => { if (w.text) out.push({ text: w.text, odd: odd.has(i) }); else if (odd.has(i) && out.length) out.at(-1)!.odd = true; }); return out; };
  const base = { said: text.trim(), as }, none: Finding = { ...base, words: shown(new Set()), found: as === "quran" ? "not a verse" : "none", items: [], lit: [] };
  if (count < 2) return none;

  // The Quran first: its text is one, and is known to the letter.
  const mushaf = await mushafOf(library), place = (says.place && mushaf.within(said, says.place)) || mushaf.find(said);
  let verses: Finding | null = null, verseShare = 0;
  if (place) {
    const { laid, start } = place, size = count, first = laid.at.findIndex((p) => p >= 0), last = laid.at.reduce((l, p, i) => (p >= 0 ? i : l), -1);
    verseShare = laid.held / size;
    // Words of the mushaf that the message leaves out in the middle of its quote are a mistake too.
    const skipped = laid.held ? laid.to - laid.from + 1 - new Set(laid.at.filter((p) => p >= 0)).size : 0, splits = laid.held === size ? skipped : 0, whole = laid.held === size && (skipped === 0 || (splits <= 2 && mushaf.close(said, laid, start))), inside = laid.at.slice(first, last + 1), exact = first >= 0 && skipped === 0 && inside.every((p, i) => p >= 0 && (i === 0 || p - inside[i - 1]! <= 1)), beside = !whole && exact && inside.length >= 4 && verseShare >= 0.4, near = laid.held >= (as === "quran" ? 3 : 4) && verseShare >= (as === "quran" ? 0.5 : 0.65) && last - first + 1 >= size * 0.6;
    if (whole ? (size > 2 && weight > 0) || as === "quran" : near || beside) {
      const from = mushaf.verse[start + laid.from]!, to = mushaf.verse[start + laid.to]!, odd = new Set(laid.at.flatMap((p, i) => (p < 0 ? [real[i]!] : [])));
      const spot = (p: number) => ({ at: mushaf.at[start + p]!, end: mushaf.end[start + p]! }), gaps = gapsOf(laid.at, (i) => mushaf.keys[start + i]?.[0]);
      // «فويل للمصلين»: what follows may be the next ayah, and is shown with it.
      const lost = gaps.map(({ where, from: a, to: b }) => { if (where === "after") while (b - a < 7 && mushaf.verse[start + b + 1] === mushaf.verse[start + a] && !/[ۖۗۚۛۘ]/.test(mushaf.ayahs[mushaf.verse[start + b]!]!.text.slice(spot(b).at, spot(b + 1).at))) b++; const more = where === "after" && mushaf.verse[start + b + 1] === mushaf.verse[start + b] ? " …" : ""; return { where, words: Array.from({ length: b - a + 1 }, (_, i) => mushaf.ayahs[mushaf.verse[start + a + i]!]!.text.slice(spot(a + i).at, spot(a + i).end)).join(" ") + more, verse: mushaf.verse[start + b]! }; });
      const items = mushaf.ayahs.slice(from, Math.min(Math.max(to, ...lost.map((l) => l.verse)), from + 9) + 1), lit = items.flatMap((v, i) => { const mine = laid.at.map((p) => (p >= 0 && mushaf.verse[start + p] === from + i ? p : -1)); return stretches(v.id, mine, new Proxy([] as Array<Pick<Spot, "at" | "end">>, { get: (_, p) => spot(Number(p)) })); });
      const { place: told } = says, there = told ? items.some((v) => v.surah === told.surah && (!told.ayah || v.ayah === told.ayah || (told.to !== undefined && v.ayah > told.ayah && v.ayah <= told.to))) : false;
      verses = { ...base, ...(told ? { claimed: [{ name: `${SURAHS[told.surah - 1]}${told.ayah ? `: ${arabicDigits(String(told.ayah))}` : ""}`, there }] } : {}), as, words: shown(odd), found: whole || beside ? "verse" : "misquoted", items, lit, ...(lost.length ? { lost: lost.map(({ where, words }) => ({ where, words })) } : {}), ...(beside ? { beside: true as const } : {}) };
    }
  }
  if (verses?.found === "verse" && !verses.beside) return verses;

  // The books of hadith: of all that have the words, the soundest speaks for the saying.
  let best: { h: Hadith; found: Found; standing: Standing; score: number } | null = null;
  const seek = [text, ...(count > 24 ? [said.slice(0, 18).join(" "), said.slice(-18).join(" ")] : [])], near = new Map<string, Hadith>();
  const hits = (await Promise.all(seek.map((q) => library.findHadith(q, 9)))).flat().sort((a, b) => b.cover - a.cover);
  for (const h of hits) near.set(h.item.id, h.item);
  // The same hadith told elsewhere may have the very words. Each book is read from its files, so only the nearest are followed, and all at once.
  const others = [...new Set([...new Set(hits.map((h) => h.item.id))].slice(0, 4).flatMap((id) => library.alike(id)))].filter((id) => !near.has(id));
  while (others.length && near.size < 40) for (const h of (await Promise.all(others.splice(0, 40 - near.size).map((id) => library.get(id)))).flat()) if (h.kind === "hadith") near.set(h.id, h);
  for (const h of near.values()) {
    const there = fold(h.text).split(" "), use = withoutRespect(there), books = there.filter((_, i) => use[i]), laid = lay(said, books), odd = laid.at.map((p) => p < 0), share = laid.held / count, gaps = laid.to - laid.from + 1 - laid.held;
    if ((weight < 2 && !alone(h.text, said)) || (count < 4 && gaps > 0)) continue;
    // Words scattered over a long story are not the saying: it must stand in one place.
    const dense = gaps <= Math.max(3, laid.held * 0.5);
    let found: Found | null = !dense || laid.held < 2 ? null : laid.held === count ? "whole" : share >= 0.75 && laid.held >= 4 && longestOdd(odd) < 4 ? "close" : longestOdd(odd) >= 4 && stretch(laid.at, said) >= 6 ? "part" : null;
    if (found === "part" && elsewhere(said, laid, books).mostly) found = "close";
    if (!found) continue;
    // A narration that says it to the end, with nothing left out, speaks before one that says more.
    const standing = standingOf(h), cut = found !== "part" && gapsOf(laid.at, (i) => books[i]).length > 0, score = (found === "whole" ? (cut ? 230 : 300) : found === "close" ? 200 : 100) + (found === "part" ? laid.held * 2 : 0) + RANK[standing] * 20 + share * 10 - (speakerOf(h) ? 15 : 0);
    if (!best || score > best.score) best = { h, found, standing, score };
  }
  // «رواه البخاري»: the whole of that book is here, and is looked through for these words before it is said that they are not in it.
  const claimed: NonNullable<Finding["claimed"]> = [];
  if (count >= 3 && weight >= 2) for (const book of says.books ?? []) {
    const mine = `${book}:`, want = [...new Set(said.filter((w) => w.length > 1 && !COMMON.has(w) && !FORMULA.has(w)).map(stem))], ids = new Set<string>();
    // Told in that book in nearly these words is told in it: only when nothing near them is there is it said that the book does not have it.
    let there = best !== null && best.found !== "part" && [best.h.id, ...library.alike(best.h.id)].some((id) => id.startsWith(mine));
    if (!there) for (const h of [...near.values(), ...(await library.findHadith(text, 80)).map((x) => x.item)]) for (const id of [h.id, ...library.alike(h.id)]) if (id.startsWith(mine)) ids.add(id);
    const enough = want.length <= 3 ? want.length : want.length * 0.6;
    for (const id of [...ids].slice(0, 120)) { if (there) break; for (const h of await library.get(id)) if (h.kind === "hadith") { const has = new Set(fold(h.text).split(" ").map(stem)); if (want.filter((w) => has.has(w)).length >= enough) there = true; } }
    claimed.push({ name: BOOK_NAMES[book]!, there });
  }
  const told = claimed.length ? { claimed } : {};
  const hadith = best ? { ...inHadith(best.h, best.found, best.standing), ...told } : null;
  /** The chosen narration, read again word for word: where the words stand in it, and what it has that the message has not. */
  function inHadith(h: Hadith, found: Found, standing: Standing): Finding {
    const spots = spotsOf(h.text), use = withoutRespect(spots.map((s) => s.key)), books = spots.filter((_, i) => use[i]), laid = lay(said, books.map((b) => b.key));
    const lost = found === "part" ? [] : gapsOf(laid.at, (i) => books[i]?.key).flatMap(({ where, from, to }) => {
      let more = ""; if (where === "after") { const ends = (i: number) => /["»”.؟!]/.test(h.text.slice(books[i]!.end - 1, books[i + 1]?.at ?? h.text.length)); if (ends(from - 1)) return []; while (to - from < 8 && books[to + 1] && !ends(to) && !/[،,؛]/.test(h.text.slice(books[to]!.end - 1, books[to + 1]!.at))) to++; if (books[to + 1] && !ends(to)) more = " …"; }
      return [{ where, words: bareEdges(h.text.slice(books[from]!.at, books[to]!.end)) + more }];
    });
    const moved = found === "close" ? elsewhere(said, laid, books.map((b) => b.key)) : null, order = moved !== null && moved.mostly;
    const whose = speakerOf(h) ?? (books.slice(0, laid.to + 1).some((w) => PROPHET.test(w.key)) ? null : "unclear" as const);
    return { ...base, words: shown(new Set(laid.at.flatMap((p, i) => (p < 0 && !(order && moved!.at.has(i)) ? [real[i]!] : [])))), ...(order ? { order: true as const } : {}), found: found === "whole" && lost.length ? "close" : found, items: [h], lit: stretches(h.id, laid.at, books), standing, ...(lost.length ? { lost } : {}), ...(whose ? { whose } : {}) };
  }
  // «قال تعالى» may bring a hadith qudsi. A hadith that quotes the ayah does not make it a hadith.
  const word = hadith !== null && best!.found === "whole", heldThere = hadith ? 1 - hadith.words.filter((w) => w.odd).length / Math.max(1, count) : 0;
  // A few words of an ayah inside a hadith do not make it an ayah: whichever has more of the words is what it is.
  if (hadith && verses?.beside && as !== "quran" && heldThere > verseShare) return hadith;
  if (hadith && (word || !verses) && !(as === "quran" && !word)) return hadith;
  return verses && (as === "quran" || verses.beside || verseShare >= 0.7) ? verses : hadith ?? { ...none, ...told };
}

// ---- a message, taken apart

/** What a message says of where a saying is from. */
export type Claim = { books?: string[]; place?: { surah: number; ayah?: number; to?: number } };
const BOOK_NAMES: Record<string, string> = { bukhari: "صحيح البخاري", muslim: "صحيح مسلم", abudawud: "سنن أبي داود", tirmidhi: "جامع الترمذي", nasai: "سنن النسائي", ibnmajah: "سنن ابن ماجه", malik: "موطأ مالك" };
/** «مسلم» and «مالك» are also a man who is Muslim, and the father of Anas: they count only where a book is meant. */
const BOOKS_SAID: Array<[string, RegExp]> = [["bukhari", / (?:و|لل|ب|ل)?(?:ال)?بخاري /], ["muslim", / (?:رواه|اخرجه|خرجه|روي|عند|صحيح|في|البخاري و|البخاري) ?(?:الامام )?و?مسلم /], ["abudawud", / و?(?:ابو|ابي) داو?ود /], ["tirmidhi", / و?(?:ال)?ترمذي /], ["nasai", / و?(?:ال)?نسا[يء]ي? /], ["ibnmajah", / و?(?:ابن) ماج[هة] /], ["malik", / (?:رواه|اخرجه|موطا) (?:الامام )?مالك /]];
const BOTH = / (?:متفق عليه|الشيخان|الشيخين|الصحيحين|البخاري ومسلم) /;
const PLACES = SURAHS.map((name, i) => ({ surah: i + 1, name: fold(name) })).sort((a, b) => b.name.length - a.name.length);
/** A quote that ends with the name of its surah, and that name. */
export function placeAtEnd(text: string): { text: string; place: NonNullable<Claim["place"]> } | null {
  const m = /^([\s\S]*?)[\s.،,؛:(\-–[]*((?:سورة|سوره)\s+[\s\S]{2,40})$/.exec(text.trim()), place = m && claimOf("", m[2]!).place;
  return m && place && m[1]!.trim() ? { text: m[1]!.trim(), place } : null;
}
/** The source a message gives, from the words right after a saying and right before it. */
export function claimOf(before: string, after: string): Claim {
  const tail = ` ${fold(after)} `, lead = ` ${fold(before)} `, books = new Set<string>();
  // Before it, a book counts only when the saying is brought from it: «في البخاري: …»، «روى مسلم عن …».
  for (const part of [/ (?:رواه|رواية|اخرجه|خرجه|متفق|الشيخان|صحيح|سنن|جامع|المصدر|في البخاري|البخاري|مسلم) /.test(tail) ? tail : "", / (?:في|روي|اخرج|صحيح|عند|جاء في|ورد في) (?:صحيح |سنن |جامع )?(?:ال)?(?:بخاري|مسلم|ترمذي|نساي|صحيحين|سنن|ابو داود|ابي داود|ابن ماجه) /.test(lead) ? lead : ""]) { if (!part) continue; for (const [id, said] of BOOKS_SAID) if (said.test(part)) books.add(id); if (BOTH.test(part)) { books.add("bukhari"); books.add("muslim"); } }
  let place: Claim["place"];
  for (const { surah, name } of PLACES) { const m = new RegExp(`^ (?:صدق الله العظيم )?(سوره )?(?:ال)?${name.replace(/^ال/, "")} (?:(?:الايه|ايه|الايات|رقم) ){0,2}(\\d{1,3})?(?: (\\d{1,3}))? ?`).exec(tail); if (m && (m[1] || m[2])) { place = { surah, ...(m[2] ? { ayah: Number(m[2]) } : {}), ...(m[3] ? { to: Number(m[3]) } : {}) }; break; } }
  return { ...(books.size ? { books: [...books] } : {}), ...(place ? { place } : {}) };
}

const ALT: Record<string, string> = { ا: "[اأإآٱ]", ي: "[يىی]", ه: "[هة]" };
/** A phrase as it may be written: with or without vowel marks, with any alif. */
const loose = (s: string): string => [...s].map((c) => (c === " " ? "\\s+" : `${ALT[c] ?? c}${MARKS}`)).join("");
const any = (list: string): string => `(?:${list.split("|").sort((a, b) => b.length - a.length).map(loose).join("|")})`;
/** Whole words only: «شير» is not in «بشيرًا», nor «انشر» in «الانشراح». */
const FROM = "(?<![\\p{L}\\p{M}])", TO = "(?![\\p{L}\\p{M}])";
const WHO = "رسول الله|النبي محمد|النبي الكريم|النبي الاكرم|النبي|الرسول الكريم|الرسول|نبينا محمد|نبينا الكريم|نبينا|نبي الله|المصطفي|الحبيب المصطفي|الحبيب|سيدنا محمد|سيدنا رسول الله|سيدنا النبي|حبيبنا محمد|حبيبنا المصطفي|حبيبنا|رسولنا الكريم|رسولنا";
const HONOUR = `(?:\\s*[(（]?\\s*(?:ﷺ|${any("صلي الله عليه واله وسلم|صلي الله عليه وعلي اله وسلم|صلي الله عليه وسلم|عليه الصلاه والسلام|عليه افضل الصلاه والسلام|عليه السلام|صلعم")}|ص(?=\\s*[)）]))\\s*[)）]?)?`;
const THEN = `(?:\\s*(?:${any("انه قال|قال|يقول|قوله|فيما معناه|ما معناه")}))?\\s*[:：؛،,.\\-–…]*\\s*`;
const BY_PROPHET = new RegExp(`${FROM}(?:(?:${any("قال|يقول|وقال|فقال|عن|قول|وعن|حديث|وصيه")}\\s+${any(WHO)}|${any("قال|وقال|فقال|يقول|ويقول|قوله|وقوله|لقوله")}(?=\\s*(?:[(（]\\s*)?(?:ﷺ|${any("صلي الله عليه|عليه الصلاه|عليه افضل")}|ص\\s*[)）])))${HONOUR}${THEN}|${any("ان|وان|سمعت|سمع")}\\s+${any(WHO)}${HONOUR}\\s*(?:${any("قال|يقول|كان يقول")})\\s*[:：؛،,.\\-–…]*\\s*|${any("في|وفي|جاء في|ورد في|روي|اخرج|كما في")}\\s+(?:${any("صحيح|سنن|جامع|مسند|الامام")}\\s+)?${any("البخاري|مسلم|البخاري ومسلم|الصحيحين|الصحيح|الترمذي|النسايي|ابي داود|ابو داود|ابن ماجه|ابن ماجة|احمد")}\\s*[:：]\\s*|${any("في الحديث الشريف|في الحديث القدسي|الحديث الشريف|الحديث القدسي|حديث شريف|حديث قدسي|جاء في الحديث|ورد في الحديث|وفي الحديث|في الحديث|في الاثر")}\\s*[:：،,\\-–]*\\s*(?:${any("انه قال|قال")}\\s*[:：]?\\s*)?)`, "gu");
const BY_GOD = new RegExp(`${FROM}(?:${any("قال|يقول|وقال|قوله|لقوله|بقوله|وقوله|كما قال|كقوله")}\\s+(?:${any("الله|ربنا|المولي|الحق|ربكم")}\\s*)?(?:${any("سبحانه وتعالي|تبارك وتعالي|جل وعلا|جل جلاله|عز وجل|جل شانه|سبحانه|تعالي")}|${any("في كتابه العزيز|في كتابه الكريم|في محكم التنزيل|في كتابه")})(?:\\s*(?:${any("في كتابه العزيز|في كتابه الكريم|في محكم التنزيل|في كتابه")}|${loose("في سوره")}\\s+\\S+))?\\s*[:：؛،,\\-–…]*\\s*|${any("قال الله|يقول الله|قال ربنا")}\\s*[:：]\\s*)`, "gu");
/** Where a saying ends when nothing closes it: its source, a prayer over it, or what the sender adds. */
const ENDS = new RegExp(`${FROM}${any("رواه|اخرجه|متفق عليه|صححه|حسنه|حديث صحيح|حديث حسن|صدق الله|صدق رسول الله|انشرها|انشروها|انشر|انشره|شاركها|شارك|شير|ارسلها|ارسل|ابعتها|ابعت|لا تنس|لا تنسوا|متنساش|اللهم صل|جزاكم الله|جزاك الله|منقول|امانه في عنقك|لا تجعلها تقف|تؤجروا|تؤجر|ولك الاجر")}${TO}|[\\[(（]\\s*(?:${any("رواه|اخرجه|متفق|صححه|سوره|صحيح|البخاري|مسلم|الترمذي")}|\\S{2,14}\\s*[:：]\\s*[\\d٠-٩]+)|${FROM}${loose("سوره")}\\s+\\S+(?:\\s+\\S+)?\\s*[:：،,\\-–]?\\s*(?:${any("الايه|ايه|الايات|رقم")}\\s*)?[\\d٠-٩]+|[،,.(\\-–]\\s*(?:${any("عن|الراوي|روايه")})\\s+${any("ابي هريره|انس|ابن عباس|ابن عمر|ابن مسعود|عايشه|عمر|جابر|ام سلمه|ام المومنين|عبد الله|سعد|معاذ|علي|عثمان|سهل|زيد|ابي سعيد|ابي ذر|ابي الدرداء|ابي موسي")}${TO}`, "gu");
/** What only names a source or a place: «(رواه مسلم)», «[البقرة: ٢١٦]». */
const REFERENCE = new RegExp(`^\\s*(?:${any("سوره|رواه|اخرجه|متفق|صححه|حسنه|ضعفه|صحيح|حديث صحيح|حديث حسن|البخاري|مسلم|الترمذي|رقم|المصدر")}${TO}|\\S{2,14}(?:\\s+\\S{2,14})?\\s*[:：]\\s*[\\d٠-٩])`, "u");
const QUOTES: Array<[string, string]> = [["«", "»"], ["“", "”"], ["\"", "\""], ["﴿", "﴾"], ["﴾", "﴿"], ["{", "}"], ["(", ")"], ["‹", "›"], ["”", "“"]];
/** What asks to be passed on, and says nothing itself. */
const PASS_ON = new RegExp(`${FROM}(?:و|ف)?${any("انشرها|انشروها|انشر|انشره|شاركها|شاركوها|ارسلها|ارسلوها|ابعتها|ابعتوها|لا تجعلها تقف|لا توقفها|امانه في عنقك|مرر الرساله|عمم|عمموها|شير|شيرها")}${TO}`, "u");
/** The same, with what usually stands around it: all of it is only the sender's urging. */
const URGING = new RegExp(`${FROM}(?:و|ف)?${any("انشرها|انشروها|انشر|انشره|شاركها|شاركوها|ارسلها|ارسلوها|ابعتها|ابعتوها|لا تجعلها تقف عندك|لا تجعلها تقف|لا توقفها|امانه في عنقك|مرر الرساله|عمم|عمموها|شير|شيرها|ولك الاجر|ولك اجرها|ولكم الاجر|تؤجر|تؤجروا|لا تقرا وترحل|اقراها وانشرها|عاجل|هام|هام جدا|مهم|مهم جدا|ارجو النشر|للنشر|انشر تؤجر|لوجه الله|لكل من تعرف|لكل من تحب|لاحبابك|صدقه جاريه لك")}${TO}|${FROM}(?:${any("الي|لعدد")}\\s+|ل)?(?:[\\d٠-٩]+|${any("عشره|عشرين|سبعه|خمسه|عدد")})\\s+(?:${any("اشخاص|شخص|شخصا|اصدقاء|من احبابك|من اصدقايك")})${TO}`, "gu");
/** A sentence that promises or warns in the name of religion needs a source, even when nobody is named. */
const PROMISES = new RegExp(`${FROM}(?:[وفبلكس]|ال|وال|بال|فال|لل)?${any("غفر|يغفر|ثواب|اجر|حسنه|حسنات|الجنه|النار|يوم القيامه|الملايكه|ملايكه|ملك|الجن|الشيطان|من قرا|من قال|من صلي|من صام|من قالها|دعا|ادعيه|ذكر الله|سوره|ايه|الرسول|النبي|حرام|حلال|سنه عن|بدعه|كفاره|ذنوب|خطايا|رزق|البركه")}`, "u");

/** «قال ابن القيم»: brought in someone's name, and not the Prophet's ﷺ. */
const SPOKEN = new RegExp(`^\\s*(?:${any("قال|وقال|يقول|سيل|ذكر|كتب|حكمه|مثل")})${TO}`, "u");
/** A greeting, or news of a death, brings nothing to look for. */
const GREETING = new RegExp(`^[\\s]*(?:${any("صباح|صباحكم|صباحك|مساء|مساءكم|السلام عليكم|كل عام|كل سنه|جمعه مباركه|جمعه طيبه|تصبحون|تصبح علي|عيدكم|عيد مبارك|رمضان كريم|رمضان مبارك|تهانينا|مبروك|الف مبروك|حياكم|انا لله وانا اليه راجعون|توفي|توفيت|انتقل|انتقلت|البقاء لله|ننعي")})${TO}`, "u");
/** The same, for what was not found and nobody was named for: only what claims something is worth telling of. */
const CLAIMS = new RegExp(`${FROM}(?:[وفبلكس]|ال|وال|بال|فال|لل)?${any("غفر|يغفر|ثواب|اجر|حسنات|الجنه|النار|يوم القيامه|الملايكه|ملايكه|من قرا|من قال|من صلي|من صام|من قالها|من قاله|حرام|حلال|بدعه|كفاره|ذنوب|خطايا|رزق|البركه|سنه عن|الشيطان|الجن|هل تعلم|ورد ان|يروي|النبي|الرسول|رسول الله")}`, "u");
/** What someone asks about a saying, before it or after it: «…، ده حديث؟», «ما صحة حديث …». */
const ASKED_AFTER = new RegExp(`[\\s،,.؛]*(?:${any("هل|و هل|طيب")}\\s+)?(?:(?:${any("ده|دا|دي|هذا|هذه|هو|هي|الحديث|الكلام|حديث")})\\s+){0,3}(?:${any("حديث|الحديث|صح|صحيح|صحيحه|كلام النبي|كلام الرسول|مظبوط|ثابت|يصح|مثل|ولا مثل")})[^\\n؟?«»"“”]{0,20}[؟?]\\s*$`), ASKED_BEFORE = new RegExp(`^\\s*(?:${any("ما صحه|ما درجه|ما مدي صحه|هل صح|هل يصح|هل ثبت|هل هذا|صحه|درجه|ايه صحه|يا تري")})\\s+(?:${any("هذا الحديث|الحديث ده|حديث|الحديث|قول|هذا القول")})?\\s*[؟?:：]*\\s*(?=\\S)`);

/** Links, flowers, bold marks, and the name and hour that WhatsApp puts before a copied message. */
export const tidyMessage = (text: string): string => text.normalize("NFC")
  .replace(/^\s*\[?[\d٠-٩]{1,2}[/.-][\d٠-٩]{1,2}[/.-][\d٠-٩]{2,4}[,،]?\s+[\d٠-٩]{1,2}:[\d٠-٩]{2}(?::[\d٠-٩]{2})?\s*(?:[APap]\.?[Mm]\.?|[صم])?\]?\s*(?:[-–]\s*)?[^:\n]{1,40}:\s/gm, "")
  .replace(/https?:\/\/\S+|www\.\S+/gi, " ").replace(/\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\uFE0F|\u200D|\u20E3/gu, " ").replace(/[*_~`]+(?=\S)|(?<=\S)[*_~`]+/g, " ").replace(/[•●◆◇▪★☆✿❀═─━|♡♥❥]+/g, " ")
  .replace(/[ \t\u00A0]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();

export type Saying = { text: string; as: Finding["as"]; says?: Claim };
export type Apart = {
  sayings: Saying[];
  /** The message asks to be passed on. */
  passOn: boolean;
  /** Something else is said in it that was not looked at. */
  rest: string;
  /** Not in Arabic, as the books are: it cannot be held against them. */
  foreign?: true;
};
/** Whether a text is written in Arabic letters, more or less. */
const isArabic = (text: string): boolean => { const arabic = text.match(/[\u0621-\u064A]/g)?.length ?? 0, others = text.match(/[A-Za-z\u00C0-\u024F\u0400-\u04FF]/g)?.length ?? 0; return arabic >= others * 0.6; };
/** The most sayings of one message that are looked at; what is left is said not to have been. */
const MOST_SAYINGS = 8;
const meaningful = (t: string): number => wordsOf(t).filter((w) => w.key).length;

/** The sayings of a message, as it brings them. */
export function apart(message: string): Apart {
  const text = tidyMessage(message).replace(ASKED_AFTER, "").replace(ASKED_BEFORE, "").trim(), taken = new Array<boolean>(text.length).fill(false), sayings: Array<Saying & { at: number; to: number }> = [];
  if (!isArabic(text)) return { sayings: [], passOn: false, rest: "", foreign: true };
  const take = (from: number, to: number) => taken.fill(true, from, to), clean = (t: string) => t.replace(/^[\s:：،,.\-–…"«“”»(){}﴿﴾]+|[\s:：،,.؛\-–"«“”»(){}﴿﴾]+$/g, "").trim();
  const put = (from: number, to: number, as: Finding["as"]) => { const t = clean(text.slice(from, to)); if (meaningful(t) >= 2 && !sayings.some((s) => s.at === from)) sayings.push({ text: t, as, at: from, to }); take(from, to); };
  /** From where a saying begins, to where it ends. */
  const reach = (from: number, as: Finding["as"]): number => {
    const open = QUOTES.find(([o]) => text.startsWith(o, from));
    if (open) { const end = text.indexOf(open[1], from + 1); if (end > from + 4) { put(from + 1, end, as); take(from, end + 1); return end + 1; } }
    ENDS.lastIndex = from;
    // A saying written over several lines goes on until an empty one, or until something else is brought.
    let end = text.indexOf("\n\n", from); if (end < 0) end = text.length;
    for (let m = ENDS.exec(text); m && m.index < end; m = ENDS.exec(text)) if (meaningful(text.slice(from, m.index)) >= 2) { end = m.index; break; } else if (m[0] === "") ENDS.lastIndex++;
    for (const next of [BY_PROPHET, BY_GOD]) { next.lastIndex = from; const m = next.exec(text); if (m && m[0] && m.index > from && m.index < end) end = m.index; }
    const line = text.indexOf("\n", from); if (line > 0 && line < end && meaningful(text.slice(from, line)) >= 5) end = line;
    put(from, end, as);
    return end;
  };
  // These patterns remember where they last stopped: each message starts them anew.
  BY_PROPHET.lastIndex = 0; BY_GOD.lastIndex = 0;
  const brought = [...[...text.matchAll(BY_PROPHET)].map((m) => ({ at: m.index, to: m.index + m[0].length, as: "hadith" as const })), ...[...text.matchAll(BY_GOD)].map((m) => ({ at: m.index, to: m.index + m[0].length, as: "quran" as const }))].filter((b) => b.to > b.at).sort((a, b) => a.at - b.at || b.to - a.to);
  let past = 0;
  for (const b of brought) { if (b.at < past) continue; take(b.at, b.to); past = Math.max(b.to, reach(b.to, b.as)); }
  // Quoted, with nobody named: the marks of the Quran's own say whose it is.
  for (const [open, close] of QUOTES) for (let i = text.indexOf(open); i >= 0; i = text.indexOf(open, i + 1)) {
    if (taken[i]) continue;
    const end = text.indexOf(close, i + 1);
    if (end < 0) break;
    const inside = text.slice(i + 1, end), few = open === "«" || open === "﴿" || open === "“" ? 2 : 4;
    // A quote around a whole message is not one saying: what it brings was taken already.
    if (REFERENCE.test(inside)) { take(i, end + 1); i = end; continue; }
    if (!taken.slice(i + 1, end + 1).some(Boolean) && meaningful(inside) >= few && !/\n\n/.test(inside)) put(i + 1, end, open === "﴿" || open === "﴾" || open === "{" ? "quran" : "plain");
    if (!taken[i]) i = end; else take(i, end + 1);
  }
  // What is left, line by line and sentence by sentence.
  const left: Array<{ text: string; at: number }> = []; let at = 0;
  for (const part of text.split(/(?<=[\n.؟!؛])/)) { const free = [...part].length && !taken.slice(at, at + part.length).some(Boolean); if (free) { const t = clean(part); if (meaningful(t) >= 4) left.push({ text: t, at }); } at += part.length; }
  const passOn = PASS_ON.test(text), rest: string[] = [];
  for (const l of left) {
    const lead = /^([^:：]{3,48})[:：]\s*(?=\S)/.exec(l.text);
    if (lead && SPOKEN.test(lead[1]!)) { rest.push(l.text); continue; }
    if (lead && meaningful(lead[1]!) <= 6 && meaningful(l.text.slice(lead[0].length)) >= 4) l.text = clean(l.text.slice(lead[0].length));
    // Its source, or who told it, is not of the saying.
    ENDS.lastIndex = 0; const end = ENDS.exec(l.text); if (end && end.index > 0 && meaningful(l.text.slice(0, end.index)) >= 4) l.text = clean(l.text.slice(0, end.index));
    const plain = l.text.replace(URGING, " "); if (meaningful(plain) < 3) continue; if (PROMISES.test(plain) || (!sayings.length && left.length === 1)) sayings.push({ text: l.text, as: "plain", at: l.at, to: l.at + l.text.length }); else rest.push(l.text); }
  // Nothing was brought as a text: then each line is looked at for what it is.
  if (!sayings.length) for (const l of left) { const at = rest.indexOf(l.text); if (at >= 0 && !SPOKEN.test(l.text) && sayings.length < 3) { rest.splice(at, 1); sayings.push({ text: l.text, as: "plain", at: l.at, to: l.at + l.text.length }); } }
  // A few words alone are the saying itself: «الدين النصيحة».
  if (!sayings.length && !rest.length && meaningful(text.replace(URGING, " ")) >= 2) sayings.push({ text: clean(text), as: "plain", at: 0, to: text.length });
  // One saying is not looked at twice.
  const seen = new Set<string>(), out = sayings.sort((a, b) => a.at - b.at).filter((s) => { const k = key(s.text); if (seen.has(k)) return false; seen.add(k); return true; });
  // What stands between one saying and the next tells where the first is from, or the second.
  const told = out.slice(0, MOST_SAYINGS).map((o, i) => { const next = out[i + 1]?.at ?? text.length, last = out[i - 1]?.to ?? 0, says = claimOf(text.slice(Math.max(last, o.at - 70), o.at), text.slice(o.to, Math.min(next, o.to + 90)).split("\n").slice(0, 2).join("\n")); return { text: o.text, as: o.as, ...(says.books || says.place ? { says } : {}) }; });
  return { sayings: told, passOn, rest: [...rest, ...out.slice(MOST_SAYINGS).map((o) => o.text)].join(" ") };
}

/** A whole message, checked on the phone. What was neither brought as a text nor found in one is said to be only its sender's words. */
export async function checkMessage(library: Library, message: string, between?: () => Promise<void>): Promise<{ findings: Finding[]; passOn: boolean; rest: string; foreign?: true }> {
  const { sayings, passOn, rest, foreign } = apart(message), findings: Finding[] = [], others = [rest];
  for (const s of sayings) { await between?.(); const f = await checkSaying(library, s.text, s.as, s.says); if (f.found === "none" && s.as === "plain" && !CLAIMS.test(s.text) && (sayings.length > 1 || GREETING.test(s.text))) others.push(s.text); else findings.push(f); }
  return { findings, passOn, rest: others.filter(Boolean).join(" "), ...(foreign ? { foreign } : {}) };
}

const ASKING = new RegExp(`^\\s*(?:${any("ما|ماذا|هل|كيف|لماذا|متي|اين|كم|اشرح|فسر|وضح|ايه|ليه|ازاي|اريد|عايز|ابغي|ممكن")})${TO}`, "u"), ASKED_LAST = new RegExp(`${FROM}${any("معني|معناه|شرح|تفسير|صحه|صحيح|يصح|درجه|مصدر|مصدره|اشرح|فسر")}`, "u");
/** Whether a text in the box reads like a message that was passed on, and not like a question about one. */
export function looksSent(text: string): boolean {
  const t = tidyMessage(text), words = meaningful(t);
  if (words < 8 || /[؟?]\s*$/.test(t) || ASKING.test(t) || ASKED_LAST.test(t.split(/\s+/).slice(-6).join(" "))) return false;
  return PASS_ON.test(t) || ((t.search(BY_PROPHET) >= 0 || t.search(BY_GOD) >= 0) && words >= 10);
}
