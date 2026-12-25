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
import type { Known } from "./rules.ts";
import { arabicDigits, plainAyah, SURAHS } from "./texts.ts";
import { COMMON, fold, stem, stems } from "./words.ts";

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
const SMALL = new Set("ما في من عن لا لم لن لو ان هو هي هم ها قد كل قل عم كم بل ام اذ اي مع له به لك بي لي".split(" "));
const lead = (w: string): string => (w.length > 3 || (w.length === 3 && SMALL.has(w.slice(1))) ? w.replace(/^[وف]/, "") : w);
/** A word that is written in two ways today: «السموات» and «السماوات», «مئة» and «مائة», «إسحق» and «إسحاق». */
const SPELLED: Array<[RegExp, string]> = [[/سماوات/, "سموات"], [/رحمان$/, "رحمن"], [/اسحق$/, "اسحاق"], [/ابرهيم$/, "ابراهيم"], [/اسمعيل$/, "اسماعيل"], [/سليمن$/, "سليمان"], [/^(و|ف|ب|ل|ال|بال|وال)?(?:ميه|مءه)$/, "$1مايه"], [/(صل|زك|حي|مشك)وه$/, "$1اه"], [/^(و|ف|ب|ل)?ثلث(ه|ون|ين)$/, "$1ثلاث$2"], [/^(و|ف)?لاكن/, "$1لكن"], [/^هاذا$/, "هذا"]];
const spelled = new Map<string, string>();
const written = (w: string): string => { let one = spelled.get(w); if (one === undefined) { const way = SPELLED.find(([as]) => as.test(w)); one = way ? w.replace(way[0], way[1]) : w; if (spelled.size > 20_000) spelled.clear(); spelled.set(w, one); } return one; };
/** «عشرين» is not «عشرة», though they grow from one root: a number that was changed is a hadith that was changed. */
const TENS = /^(?:و|ف|ب|ل|ك|ال)*(?:عشر|ثلاث|اربع|خمس|ست|سبع|ثمان|تسع)(?:ون|ين)$/;
/** The same word of a hadith, whether or not an «و» joins it to what was before it. */
const sameWord = (x: string, y: string): boolean => { if (x === y) return true; const a = written(x), b = written(y); return a === b || lead(a) === lead(b) || (Math.min(a.length, b.length) >= 4 && stem(a) === stem(b) && TENS.test(a) === TENS.test(b)); };

/** The same question for every pair of two texts, with each word's root worked out once: a long message asks it a million times. */
function sameWords(said: string[], there: string[]): (i: number, j: number) => boolean {
  const ids = new Map<string, number>(), id = (s: string): number => { let n = ids.get(s); if (n === undefined) ids.set(s, (n = ids.size)); return n; };
  const of = (words: string[]) => { const list = words.map(written); return { word: Int32Array.from(list, id), lead: Int32Array.from(list, (w) => id(lead(w))), root: Int32Array.from(list, (w) => (w.length >= 4 ? id(`${TENS.test(w) ? "+" : "~"}${stem(w)}`) : -1)) }; }, a = of(said), b = of(there);
  return (i, j) => a.word[i] === b.word[j] || a.lead[i] === b.lead[j] || (a.root[i]! >= 0 && a.root[i] === b.root[j]);
}

/** How a saying lies on a text: for each of its words the word of the text that it is, or -1. */
export type Laid = { at: number[]; held: number; from: number; to: number };
/** The best place of a saying in a text: a run of the same words in the same order, with small gaps on either side. */
export function lay(said: string[], there: string[], same?: (a: string, j: number, i: number) => boolean, joined?: { two: (a: string, j: number) => boolean; split: (a: string, j: number) => boolean }): Laid {
  const n = said.length, m = there.length, w = m + 1, score = new Float32Array((n + 1) * w), how = new Uint8Array((n + 1) * w);
  const pair = same ? (i: number, j: number) => same(said[i]!, j, i) : sameWords(said, there);
  let best = 0, end = 0;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const k = i * w + j, hit = pair(i - 1, j - 1), across = score[k - w - 1]! + (hit ? 3 : -1.5), up = score[k - w]! - 1, back = score[k - 1]! - 1;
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
      // «وما أرسلنا قبلك» (21:7) is that ayah, and not «وما أرسلنا من قبلك» (16:43) with a word left out.
      const exact = laid.at.filter((p, i) => p >= 0 && this.keys[start + p]!.includes(words[i]!)).length, skipped = laid.held ? laid.to - laid.from + 1 - new Set(laid.at.filter((p) => p >= 0)).size : 0, better = laid.held * 100 + exact * 2 - skipped * 3;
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
  const all = wordsOf(text).slice(0, LONGEST), kept = withoutRespect(all.map((w) => w.key)), told = all.flatMap((w, i) => (w.key && kept[i] ? [i] : [])), real = told, said = real.map((i) => all[i]!.key), count = said.length, weight = said.filter((w) => w.length > 1 && !COMMON.has(w) && !FORMULA.has(w)).length;
  const shown = (odd: ReadonlySet<number>): Finding["words"] => { const out: Finding["words"] = []; all.forEach((w, i) => { if (w.text) out.push({ text: w.text, odd: odd.has(i) }); else if (odd.has(i) && out.length) out.at(-1)!.odd = true; }); return out; };
  const base = { said: text.trim(), as }, none: Finding = { ...base, words: shown(new Set()), found: as === "quran" ? "not a verse" : "none", items: [], lit: [] };
  if (count < 2) return none;

  // The Quran first: its text is one, and is known to the letter.
  // «رضي الله عنهم ورضوا عنه» is a prayer after a companion's name, and in four ayahs it is the ayah itself: there nothing is left out.
  const mushaf = await mushafOf(library), every = all.flatMap((w, i) => (w.key ? [i] : [])), lie = (words: string[]) => (says.place && mushaf.within(words, says.place)) || mushaf.find(words), full = every.length > count ? lie(every.map((i) => all[i]!.key)) : null, entire = full !== null && full.laid.held === every.length;
  const place = entire ? full : lie(said);
  let verses: Finding | null = null, verseShare = 0;
  if (place) {
    const real = entire ? every : told, said = real.map((i) => all[i]!.key), { laid, start } = place, size = said.length, first = laid.at.findIndex((p) => p >= 0), last = laid.at.reduce((l, p, i) => (p >= 0 ? i : l), -1);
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
  // Words of an ayah that are said to be the Prophet's ﷺ may be his too: the books of hadith are asked first.
  if (verses?.found === "verse" && !verses.beside && as !== "hadith") return verses;

  // The books of hadith: of all that have the words, the soundest speaks for the saying.
  let best: { h: Hadith; found: Found; standing: Standing; score: number } | null = null;
  const near = new Map<string, Hadith>(), bring = async (ids: string[]): Promise<void> => { const fresh = [...new Set(ids)].filter((id) => !near.has(id)); for (const h of (await Promise.all(fresh.map((id) => library.get(id)))).flat()) if (h.kind === "hadith") near.set(h.id, h); };
  // What a search brings, the very number that the message names, and the hadith that have its words in this order.
  const named = (says.ids ?? []).flatMap((id) => library.numbered(id)).slice(0, 12), order = library.traces(text, weight < 4 ? 24 : 10).map((t) => t.id);
  const seek = [text, ...(count > 24 ? [said.slice(0, 18).join(" "), said.slice(-18).join(" ")] : [])];
  const hits = (await Promise.all(seek.map((q) => library.findHadith(q, 9)))).flat().sort((a, b) => b.cover - a.cover);
  for (const h of hits) near.set(h.item.id, h.item);
  await bring([...named, ...order]);
  // The same hadith told elsewhere may have the very words. Each book is read from its files, so only the nearest are followed, and all at once.
  const others = [...new Set([...order.slice(0, 3), ...new Set(hits.map((h) => h.item.id))].slice(0, 6).flatMap((id) => library.alike(id)))].filter((id) => !near.has(id)), most = Math.max(40, near.size + 12);
  while (others.length && near.size < most) await bring(others.splice(0, most - near.size));
  for (const h of near.values()) {
    const there = fold(h.text).split(" "), use = withoutRespect(there), books = there.filter((_, i) => use[i]), laid = lay(said, books), odd = laid.at.map((p) => p < 0), share = laid.held / count, gaps = laid.to - laid.from + 1 - laid.held;
    if ((weight < 2 && !alone(h.text, said)) || (count < 4 && gaps > 0)) continue;
    // Words scattered over a long story are not the saying: it must stand in one place.
    const dense = gaps <= Math.max(3, laid.held * 0.5);
    let found: Found | null = !dense || laid.held < 2 ? null : laid.held === count ? "whole" : share >= 0.75 && laid.held >= 4 && longestOdd(odd) < 4 ? "close" : longestOdd(odd) >= 2 && stretch(laid.at, said) >= 6 ? "part" : null;
    if (found === "part" && elsewhere(said, laid, books).mostly) found = "close";
    if (!found) continue;
    // A narration that says it to the end, with nothing left out, speaks before one that says more. Of two that say it nearly, the nearer one: a book's name decides only between equals.
    const standing = standingOf(h), cut = found !== "part" && gapsOf(laid.at, (i) => books[i]).length > 0, score = (found === "whole" ? (cut ? 230 : 300) : found === "close" ? 215 - Math.min(5, count - laid.held) * 5 : 100) + (found === "part" ? laid.held * 2 : 0) + RANK[standing] * 20 + share * 10 - (speakerOf(h) ? 15 : 0) + (named.includes(h.id) ? 5 : says.books?.includes(h.book) ? 3 : h.book === "bukhari" || h.book === "muslim" ? 2 : 0);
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
  const claims = claimed.length ? { claimed } : {};
  const hadith = best ? { ...inHadith(best.h, best.found, best.standing), ...claims } : null;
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
  return verses && (as === "quran" || verses.beside || verseShare >= 0.7) ? verses : hadith ?? { ...none, ...claims };
}

// ---- a message, taken apart

/** What a message says of where a saying is from. */
export type Claim = { books?: string[]; /** With the number it gives, «muslim:728»: one of these, when it names two books. */ ids?: string[]; place?: { surah: number; ayah?: number; to?: number } };
const BOOK_NAMES: Record<string, string> = { bukhari: "صحيح البخاري", muslim: "صحيح مسلم", abudawud: "سنن أبي داود", tirmidhi: "جامع الترمذي", nasai: "سنن النسائي", ibnmajah: "سنن ابن ماجه", malik: "موطأ مالك" };
/** «مسلم» and «مالك» are also a man who is Muslim, and the father of Anas: they count only where a book is meant. */
const BOOKS_SAID: Array<[string, RegExp]> = [["bukhari", / (?:و|لل|ب|ل)?(?:ال)?بخاري /], ["muslim", / (?:رواه|اخرجه|خرجه|روي|عند|صحيح|في|البخاري و|البخاري) ?(?:الامام )?و?مسلم /], ["abudawud", / و?(?:ابو|ابي) داو?ود /], ["tirmidhi", / و?(?:ال)?ترمذي /], ["nasai", / و?(?:ال)?نسا[يء]ي? /], ["ibnmajah", / و?(?:ابن) ماج[هة] /], ["malik", / (?:رواه|اخرجه|موطا) (?:الامام )?مالك /]];
const BOTH = / (?:متفق عليه|الشيخان|الشيخين|الصحيحين|البخاري ومسلم) /;
const PLACES = SURAHS.map((name, i) => ({ surah: i + 1, name: fold(name) })).sort((a, b) => b.name.length - a.name.length)
  .map(({ surah, name }) => ({ surah, at: new RegExp(`^ (?:صدق الله العظيم )?(سوره )?(?:ال)?${name.replace(/^ال/, "")} (?:(?:الايه|ايه|الايات|رقم) ){0,2}(\\d{1,3})?(?: (\\d{1,3}))? ?`) }));
/** A quote that ends with the name of its surah, and that name. */
export function placeAtEnd(text: string): { text: string; place: NonNullable<Claim["place"]> } | null {
  const m = /^([\s\S]*?)[\s.،,؛:(\-–[]*((?:سورة|سوره)\s+[\s\S]{2,40})$/.exec(text.trim()), place = m && claimOf("", m[2]!).place;
  return m && place && m[1]!.trim() ? { text: m[1]!.trim(), place } : null;
}
/** The source a message gives, from the words right after a saying and right before it. */
export function claimOf(before: string, after: string): Claim {
  const tail = ` ${fold(after)} `, lead = ` ${fold(before)} `, books = new Set<string>(), ids: string[] = [];
  // Before it, a book counts only when the saying is brought from it: «في البخاري: …»، «روى مسلم عن …».
  for (const part of [/ (?:رواه|رواية|اخرجه|خرجه|متفق|الشيخان|صحيح|سنن|جامع|المصدر|في البخاري|البخاري|مسلم) /.test(tail) ? tail : "", / (?:في|روي|اخرج|صحيح|عند|جاء في|ورد في) (?:صحيح |سنن |جامع )?(?:ال)?(?:بخاري|مسلم|ترمذي|نساي|صحيحين|سنن|ابو داود|ابي داود|ابن ماجه) /.test(lead) ? lead : ""]) { if (!part) continue; for (const [id, said] of BOOKS_SAID) if (said.test(part)) books.add(id); if (BOTH.test(part)) { books.add("bukhari"); books.add("muslim"); } for (const n of (part.match(/ \d{1,5}(?= )/g) ?? []).slice(0, 3)) for (const id of books) ids.push(`${id}:${Number(n)}`); }
  let place: Claim["place"];
  for (const { surah, at } of PLACES) { const m = at.exec(tail); if (m && (m[1] || m[2])) { place = { surah, ...(m[2] ? { ayah: Number(m[2]) } : {}), ...(m[3] ? { to: Number(m[3]) } : {}) }; break; } }
  return { ...(books.size ? { books: [...books] } : {}), ...(ids.length ? { ids } : {}), ...(place ? { place } : {}) };
}

const ALT: Record<string, string> = { ا: "[اأإآٱ]ء?", ي: "[يىیئ]", و: "[وؤ]", ه: "[هة]" };
/** A phrase as it may be written: with or without vowel marks, with any alif, and a hamza where one is written: «عائشة», «الملائكة». */
const loose = (s: string): string => [...s].map((c) => (c === " " ? "\\s+" : `${ALT[c] ?? c}${MARKS}`)).join("");
const any = (list: string): string => `(?:${list.split("|").sort((a, b) => b.length - a.length).map(loose).join("|")})`;
/** Whole words only: «شير» is not in «بشيرًا», nor «انشر» in «الانشراح». */
const FROM = "(?<![\\p{L}\\p{M}])", TO = "(?![\\p{L}\\p{M}])";
const WHO = "رسول الله|النبي محمد|النبي الكريم|النبي الاكرم|النبي|الرسول الكريم|الرسول|نبينا محمد|نبينا الكريم|نبينا|نبي الله|المصطفي|الحبيب المصطفي|الحبيب|سيدنا محمد|سيدنا رسول الله|سيدنا النبي|حبيبنا محمد|حبيبنا المصطفي|حبيبنا|رسولنا الكريم|رسولنا";
const HONOUR = `(?:\\s*[(（]?\\s*(?:ﷺ|${any("صلي الله عليه واله وسلم|صلي الله عليه وعلي اله وسلم|صلي الله عليه وسلم|عليه الصلاه والسلام|عليه افضل الصلاه والسلام|عليه السلام|صلعم")}|ص(?=\\s*[)）]))\\s*[)）]?)?`;
const THEN = `(?:\\s*(?:${any("انه قال|قال|يقول|قوله|فيما معناه|ما معناه")}))?\\s*[:：؛،,.\\-–…]*\\s*`;
const BY_PROPHET = new RegExp(`${FROM}(?:(?:${any("قال|يقول|وقال|فقال|عن|قول|وعن|حديث|وصيه")}\\s+${any(WHO)}|${any("قال|وقال|فقال|يقول|ويقول|قوله|وقوله|لقوله")}(?=\\s*(?:[(（]\\s*)?(?:ﷺ|${any("صلي الله عليه|عليه الصلاه|عليه افضل")}|ص\\s*[)）])))${HONOUR}${THEN}|${any("ان|وان|سمعت|سمع")}\\s+${any(WHO)}${HONOUR}\\s*(?:${any("قال|يقول|كان يقول")})\\s*[:：؛،,.\\-–…]*\\s*|${any("في|وفي|جاء في|ورد في|روي|اخرج|كما في")}\\s+(?:${any("صحيح|سنن|جامع|مسند|الامام")}\\s+)?${any("البخاري|مسلم|البخاري ومسلم|الصحيحين|الصحيح|الترمذي|النسايي|ابي داود|ابو داود|ابن ماجه|ابن ماجة|احمد")}\\s*[:：]\\s*|${any("في الحديث الشريف|في الحديث القدسي|الحديث الشريف|الحديث القدسي|حديث شريف|حديث قدسي|جاء في الحديث|ورد في الحديث|وفي الحديث|في الحديث|في الاثر")}\\s*[:：،,\\-–]*\\s*(?:${any("انه قال|قال")}\\s*[:：]?\\s*)?)|(?<=^|[\\n.!؟?،؛:]\\s*)(?:${any("و|ف|وكمان|كمان|لان|زي ما|كما ان")}\\s*)?${any(WHO)}${HONOUR}\\s+(?:${any("قال|قالنا|قال لنا|يقول|بيقول|بيقولنا")})${TO}(?:\\s+(?:${any("ان|انه")})${TO})?\\s*[:：؛،,.\\-–…]*\\s*`, "gu");
const BY_GOD = new RegExp(`${FROM}(?:${any("قال|يقول|وقال|قوله|لقوله|بقوله|وقوله|كما قال|كقوله")}\\s+(?:${any("الله|ربنا|المولي|الحق|ربكم")}\\s*)?(?:${any("سبحانه وتعالي|تبارك وتعالي|جل وعلا|جل جلاله|عز وجل|جل شانه|سبحانه|تعالي")}|${any("في كتابه العزيز|في كتابه الكريم|في محكم التنزيل|في كتابه")})(?:\\s*(?:${any("في كتابه العزيز|في كتابه الكريم|في محكم التنزيل|في كتابه")}|${any("في الحديث القدسي|في حديث قدسي|في الحديث الالهي|في الحديث")}|${loose("في سوره")}\\s+\\S+))?\\s*[:：؛،,\\-–…]*\\s*|${any("قال الله|يقول الله|قال ربنا")}\\s*[:：]\\s*)`, "gu");
/** Where a saying ends when nothing closes it: its source, a prayer over it, or what the sender adds. «حسّنه الألباني» is a grade, and «كُتبت له حسنة» is of the saying; so are «أخرجه البخاري» and «بيتًا أخرجه الله منه». */
const GRADERS_SAID = `${any("صححه|حسنه|ضعفه")}\\s+${any("الالباني|الترمذي|الحاكم|الذهبي|النووي|السيوطي|المنذري|ابن حجر|ابن حبان|ابن|الشيخ|الامام|شعيب|احمد|غير واحد|غيره")}`;
const ENDS = new RegExp(`${FROM}${GRADERS_SAID}${TO}|${FROM}${any("اخرجه|خرجه")}\\s+(?:${any("الامام|الشيخان|الشيخين|البخاري|مسلم|الترمذي|النسايي|النساي|ابو داود|ابن ماجه|ابن|احمد|مالك|الطبراني|البيهقي|الحاكم|الدارمي|الدارقطني|البزار")})${TO}|${FROM}${any("صدق الله|ولك الاجر|جزاكم الله خيرا|جزاك الله خيرا|جزاكم الله كل خير")}(?=[\\s.!،…]*(?:\\n|$))|${FROM}${any("رواه|متفق عليه|حديث صحيح|حديث حسن|صدق الله العظيم|صدق الله العلي|صدق رسول الله|انشرها|انشروها|انشر تؤجر|انشر هذه|انشر ولك|شاركها|شاركوها|شارك تؤجر|شيرها|ارسلها|ارسلوها|ارسل هذه|ابعتها|ابعتوها|لا تنسوا نشرها|لا تنس نشرها|متنساش|منقول|امانه في عنقك|لا تجعلها تقف|تؤجروا|تؤجر")}${TO}|(?<=[\\n.!؟…])\\s*${any("انشر|شارك|شير|ابعت|لا تنسوا|اللهم صل")}${TO}|[\\[(（]\\s*(?:${any("رواه|اخرجه|متفق|صححه|سوره|صحيح|البخاري|مسلم|الترمذي")}|\\S{2,14}\\s*[:：]\\s*[\\d٠-٩]+)|${FROM}${loose("سوره")}\\s+\\S+(?:\\s+\\S+)?\\s*[:：،,\\-–]?\\s*(?:${any("الايه|ايه|الايات|رقم")}\\s*)?[\\d٠-٩]+|[،,.(\\-–]\\s*(?:${any("عن|الراوي|روايه")})\\s+${any("ابي هريره|انس|ابن عباس|ابن عمر|ابن مسعود|عايشه|عمر|جابر|ام سلمه|ام المومنين|عبد الله|سعد|معاذ|علي|عثمان|سهل|زيد|ابي سعيد|ابي ذر|ابي الدرداء|ابي موسي")}${TO}`, "gu");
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
const PLEASANT = new RegExp(`${FROM}(?:و)?(?:(?:${any("صباح|صباحكم|مسا|مساكم|اسعد الله|يسعد|جمعه|يومكم|نهاركم|ليلتكم")})\\s+\\S+(?:\\s+(?:${any("عليكم|عليك|جميعا|للجميع|سعيد|مبارك")}))?|${any("كل عام وانتم بخير|كل عام وانت بخير|كل سنه وانتم طيبين|كل سنه وانت طيب|رمضان كريم|رمضان مبارك|عيد مبارك|عيدكم مبارك|تصبحون علي خير|تصبح علي خير|تهانينا|الف مبروك|مبروك|حياكم الله|اما بعد")}|يا\\s+(?:${any("جماعه|شباب|بنات|اخوان|اخوتي|اخواتي|احبابي|حبايب|حبايبي|اصدقا|اهل الخير|مسلمين|ناس")}))${TO}`, "gu");
/** What is left of a stretch when nobody is greeted in it, and nothing asked to be passed on. */
export const pastGreetings = (t: string): string => t.replace(EVERYDAY, " ").replace(PLEASANT, " ").replace(URGING, " ");
/** The same, for what was not found and nobody was named for: only what claims something is worth telling of. */
const CLAIMS = new RegExp(`${FROM}(?:[وفبلكس]|ال|وال|بال|فال|لل)?${any("كتب الله له|كتب الله لك|كتب له|كتبت له|كتب لك|الف حسنه|مليون حسنه|مايه حسنه|غفر|يغفر|ثواب|اجر|حسنات|الجنه|النار|يوم القيامه|الملايكه|ملايكه|من قرا|من قال|من صلي|من صام|من قالها|من قاله|حرام|حلال|بدعه|كفاره|ذنوب|خطايا|رزق|البركه|سنه عن|الشيطان|الجن|هل تعلم|ورد ان|يروي|النبي|الرسول|رسول الله")}`, "u");
/** What someone asks about a saying, before it or after it: «…، ده حديث؟», «ما صحة حديث …». */
const ASKED_AFTER = new RegExp(`[\\s،,.؛]*(?:${any("هل|و هل|طيب")}\\s+)?(?:(?:${any("ده|دا|دي|هذا|هذه|هو|هي|الحديث|الكلام|حديث")})\\s+){0,3}(?:${any("حديث|الحديث|صح|صحيح|صحيحه|كلام النبي|كلام الرسول|مظبوط|ثابت|يصح|مثل|ولا مثل")})[^\\n؟?«»"“”]{0,20}[؟?]\\s*$`), ASKED_BEFORE = new RegExp(`^\\s*(?:${any("ما صحه|ما درجه|ما مدي صحه|هل صح|هل يصح|هل ثبت|هل هذا|صحه|درجه|ايه صحه|يا تري")})\\s+(?:${any("هذا الحديث|الحديث ده|حديث|الحديث|قول|هذا القول")})?\\s*[؟?:：]*\\s*(?=\\S)`);

/** «عزّ / وجلّ»: a line that was broken in the middle of a prayer after a name. */
const PRAYER = new RegExp(any("صلي الله عليه وعلي اله وصحبه وسلم|صلي الله عليه وعلي اله وسلم|صلي الله عليه واله وسلم|صلي الله عليه وسلم|عليه الصلاه والسلام|عليه السلام|رضي الله عنهما|رضي الله عنهم|رضي الله عنها|رضي الله عنه|عز وجل|تبارك وتعالي|سبحانه وتعالي|جل جلاله"), "gu");
/** Links, flowers, bold marks, and the name and hour that WhatsApp puts before a copied message. */
export const tidyMessage = (text: string): string => text.normalize("NFC")
  .replace(/^\s*\[?[\d٠-٩]{1,2}[/.-][\d٠-٩]{1,2}[/.-][\d٠-٩]{2,4}[,،]?\s+[\d٠-٩]{1,2}:[\d٠-٩]{2}(?::[\d٠-٩]{2})?\s*(?:[APap]\.?[Mm]\.?|[صم])?\]?\s*(?:[-–]\s*)?[^:\n]{1,40}:\s/gm, "")
  .replace(/https?:\/\/\S+|www\.\S+/gi, " ").replace(/\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\uFE0F|\u200D|\u20E3/gu, " ").replace(/[*_~`]+(?=\S)|(?<=\S)[*_~`]+/g, " ").replace(/[•●◆◇▪★☆✿❀═─━|♡♥❥]+/g, " ")
  .replace(/[ \t\u00A0]+/g, " ").replace(/ *\n */g, "\n").replace(PRAYER, (m) => m.replace(/\n+/g, " ")).replace(/\n{3,}/g, "\n\n").trim();

/** A line of a message, or one sentence of it: where it stands, in which line, after how many empty ones, and whether it ends there. */
export type Piece = { text: string; at: number; to: number; line: number; part: number; shut: boolean; /** One of a list: «٢- الكلمة الطيبة صدقة». */ item?: true; /** It may as well stand beside the saying: «سورة النساء», «سبحان الله». Only a text that has it tells. */ maybe?: true };
/** Pieces with nothing between them that ends a saying. `as`: how the message brings them, and «plain» when it names nobody. */
export type Run = { pieces: Piece[]; as: Finding["as"]; /** Its marks say where it begins and ends. */ quoted?: true; /** Whose words they are stands on a line of its own, as on a card. */ card?: true };
export type Apart = {
  runs: Run[];
  /** The message without its flowers and links; the pieces stand in it. */
  text: string;
  /** The message asks to be passed on. */
  passOn: boolean;
  /** Not in Arabic, as the books are: it cannot be held against them. */
  foreign?: true;
  /** Lines that were set aside for a word of theirs, and may be of a saying all the same: each with the line over it, and with the one under it. */
  unsure: Array<{ line: number; beside: string[] }>;
  /** What stands beside a saying in its own sentence, and is not of it, nor of its source. */
  around: Array<{ text: string; at: number }>;
};
/** Whether a text is written in Arabic letters, more or less. */
const isArabic = (text: string): boolean => { const arabic = text.match(/[\u0621-\u064A]/g)?.length ?? 0, others = text.match(/[A-Za-z\u00C0-\u024F\u0400-\u04FF]/g)?.length ?? 0; return arabic >= others * 0.6; };
/** The most sayings of one message that are looked at; what is left is said not to have been. */
const MOST_SAYINGS = 8;
const meaningful = (t: string): number => wordsOf(t).filter((w) => w.key).length;
/** Nothing but «صلّى الله عليه وسلّم» and its like. */
const onlyRespect = (t: string): boolean => { const k = wordsOf(t).map((w) => w.key).filter(Boolean); return k.length > 0 && !withoutRespect(k).includes(true); };
const clean = (t: string): string => t.replace(/^[\s:：،,.\-–…"«“”»(){}﴿﴾]+|[\s:：،,.؛\-–"«“”»(){}﴿﴾]+$/g, "").trim();

// Lines around a saying, and not of it. A card has its source, its title and its channel under and over the words.
const SOURCE_WORDS = new Set("صحيح الصحيح سنن السنن جامع الجامع مسند المسند موطا الموطا كتاب باب رواه رواية روايه اخرجه خرجه اخرجاه البخاري بخاري مسلم الترمذي ترمذي النسايي النساي نسايي ابو ابي داود داوود ابن ماجه احمد الامام امام مالك الطبراني البيهقي الحاكم حبان خزيمه الدارمي الدارقطني البزار الالباني الشيخ الشيخان الشيخين الصحيحين صححه حسنه ضعفه متفق عليه حسن ضعيف حديث الحديث رقم برقم رقمه في المصدر مصدر اسناده اسناد باسناد الدرر السنيه الصغير السلسله الصحيحه رياض الصالحين الترغيب الترهيب واللفظ له بلفظ سننه صحيحه صحيحيهما مسنده جامعه مستدركه المستدرك معجمه المعجم الكبير الاوسط موطيه موطاه الصحيحيهما لفظه".split(" "));
const NAMES_SOURCE = /^و?(?:ال)?(?:بخاري|مسلم|ترمذي|نساي[ي]?|داود|داوود|ماجه|احمد|مالك|طبراني|بيهقي|حاكم|حبان|الباني|رواه|اخرجه|خرجه|متفق|صححه|حسنه|ضعفه|شيخان|شيخين|صحيحين|صحيح|حسن|ضعيف)$/;
/**
 * Whether every word of a line is of a source: «صحيح مسلم ٧٢٨», «رواه أبو داود
 * والترمذي», «[البقرة: ١٨٦]». «مسلم يصلي لله» is not one. `maybe`: a name alone,
 * «سورة الواقعة» or «مسلم», which may as well be of the saying itself.
 */
export function isSource(line: string): boolean | "maybe" {
  const k = wordsOf(line).map((w) => w.key).filter(Boolean), number = k.some((w) => /^\d+$/.test(w)), marked = number || /[[({]/.test(line);
  if (!k.length || k.length > 18) return false;
  if (k.some((w) => NAMES_SOURCE.test(w)) && k.every((w) => /^\d+$/.test(w) || SOURCE_WORDS.has(w) || (w.length > 3 && SOURCE_WORDS.has(w.slice(1)) && w[0] === "و"))) return k.length > 1 || marked ? true : "maybe";
  const place = claimOf("", line).place; if (!place || k.length > 9) return false;
  const name = new Set(fold(SURAHS[place.surah - 1]!).split(" ")), of = /^(?:سوره|الايه|ايه|الايات|ايات|رقم|من|الي|صدق|الله|العظيم|\d+)$/;
  return k.every((w) => of.test(w) || name.has(w) || name.has(`ال${w}`)) ? marked || /^(?:صدق)/.test(k[0]!) || "maybe" : false;
}
/** A channel and how to follow it, or a title: «تابعونا على …», «@name», «حديث اليوم». */
const CHANNEL = new RegExp(`^\\s*[@#]\\s*\\S|${FROM}(?:و|ال|لل|ل|ب)?${any("قناه|قناتنا|قناتي|تابعونا|تابعنا|تابعوا|اشترك|اشتركوا|اشتراك|انضم|انضموا|تليجرام|تلجرام|تلغرام|تيليجرام|تيلجرام|واتساب|انستقرام|انستجرام|فيسبوك|فيس بوك|يوتيوب|تويتر|صفحتنا|جروب|قروب|تصميم|اعداد")}${TO}`, "u");
const TITLE = new RegExp(`^\\s*(?:${any("حديث|ايه|دعاء|ادعيه|ذكر|اذكار|فايده|فوايد|حكمه|خاطره|تذكره|رساله|سنه|سنن|درر|همسه|وقفه|تدبر")})\\s+(?:${any("اليوم|الجمعه|الصباح|المساء|نبوي|نبويه|مهجوره|هدي النبوه|هدي النبي|السنه|السنه النبويه|القران|القران الكريم|احاديث|مشكاه النبوه|السفر|الكرب|الهم|النوم|الاستيقاظ|المطر|الريح|الاستخاره|القنوت|الاستفتاح|الركوع|السجود|الخروج|الدخول|دخول|الشفا|المريض|يونس|ذي النون|الفرج|الرزق|ختم")})${TO}|^\\s*${any("من هدي النبوه|من هدي النبي|من السنه النبويه|من السنه|من مشكاه النبوه|من احاديث|من اقوال|من درر|من روايع|من كلام")}${TO}`, "u");
/** «عن أبي هريرة رضي الله عنه»: who told it, on a line of its own. */
const TELLER = new RegExp(`^\\s*(?:و)?(?:${any("عن|حدثنا|روي|روي عن")})\\s+(?:${any("ابي|ابن|ام|عبد|انس|عايشه|جابر|عمر|معاذ|سهل|سعد|زيد|عثمان|علي|ابي هريره|النعمان|البرا|حذيفه|عقبه|ثوبان|المغيره|سلمان|بلال|عمران|معاويه|اسما|حفصه|ميمونه|صهيب|تميم|خباب|سمره|جرير|عدي|المقدام|النواس|شداد|العرباض")})${TO}`, "u");
/** «عن أبي هريرة رضي الله عنه قال»: the same, before the words that bring the saying. */
const TOLD_BY = new RegExp(`^\\s*(?:و)?(?:${any("عن|حدثنا|حدثني|اخبرنا|اخبرني|روي|روي عن|من حديث")})${TO}`, "u");
/** Its source comes first, and then what is said of it: «رواه أبو داود، نزلت في …». */
function pastSource(t: string): string {
  if (!REFERENCE.test(t)) return t;
  const w = [...t.matchAll(/\S+/g)].map((m) => ({ at: m.index, keys: wordsOf(m[0]).map((x) => x.key).filter(Boolean) })), of = (k: string | undefined): boolean => k !== undefined && (/^\d+$/.test(k) || SOURCE_WORDS.has(k) || (k.length > 3 && k[0] === "و" && SOURCE_WORDS.has(k.slice(1))));
  let i = 0; while (i < w.length && (w[i]!.keys.every(of) || (/^و?قالا?$/.test(w[i]!.keys[0] ?? "") && of(w[i + 1]?.keys[0])))) i++;
  return i < w.length ? clean(t.slice(w[i]!.at)) : "";
}
/** What no book has a line of: a number, a channel's name, a book's name, a wish that it be passed on. */
const CERTAIN = new RegExp(`[@#\\d٠-٩]|${FROM}(?:و|ال|لل|ل|ب)?${any("قناه|قناتنا|قناتي|تابعونا|تابعنا|اشتراك|انضموا|تليجرام|تلجرام|تلغرام|تيليجرام|تيلجرام|واتساب|انستقرام|انستجرام|فيسبوك|فيس بوك|يوتيوب|تويتر|صفحتنا|جروب|قروب|تصميم|اعداد|رواه|اخرجه|خرجه|متفق|صحيح|سنن|مسند|بخاري|ترمذي|نسايي|نساي|ماجه|طبراني|بيهقي|حاكم|حبان|شيخان|شيخين|صحيحين|الباني")}${TO}`, "u");
/** Said by everyone every day: beside it there must be words that tell. */
const EVERYDAY = new RegExp(any("السلام عليكم ورحمه الله وبركاته|السلام عليكم ورحمه الله|السلام عليكم|ورحمه الله وبركاته|ورحمه الله|وبركاته|انا لله وانا اليه راجعون|بسم الله الرحمن الرحيم|الحمد لله|ما شاء الله|امين"), "gu");
const urged = (line: string): boolean => meaningful(line) > 0 && meaningful(line.replace(URGING, " ")) < 2 && URGING.test(line);
/** What opens a message, or a number to call: nothing to look for, and a number is nobody's business. */
const OPENS = new RegExp(`^\\s*(?:${any("بسم الله الرحمن الرحيم")}\\s*$|(?:و\\s*)?${any("الصلاه والسلام علي|الحمد لله والصلاه والسلام علي")}${TO}|${any("امين|اللهم امين|امين يا رب|امين يا رب العالمين|ما شاء الله|صدق رسول الله|جزاكم الله خيرا|جزاك الله خيرا|جزاكم الله كل خير")}[\\s.!،]*$|${any("اللهم صل|اللهم صلي")}(?:\\s+${any("وسلم|وبارك|وزد")})*\\s+${any("علي نبينا|علي سيدنا|علي حبيبنا|علي رسولنا|عليه")}${TO})`, "u"), NUMBER = /(?:[\d٠-٩][\s-]?){7,}/;
/** Someone speaking of themselves, or to those they write to. */
const SENDER = new RegExp(`${FROM}(?:[وف])?${any("انا|احنا|رقمي|تليفوني|موبايلي|خالتي|عمتي|والدتي|والدي|امي|ابويا|اخويا|اخوي|اختي|بنتي|جوزي|زوجي|زوجتي|مراتي|ادعولي|ادعولها|ادعوله|ادعولنا|دعواتكم|نسالكم الدعا|نسالكم الدعاء|يا جماعه|يا شباب|يا بنات|يا اخوان|حبايبي|احبابي|اخوكم|اختكم|كلموني|اتصلوا")}${TO}`, "u");
/** Said by itself, or a part of what is told: «سبحان الله». */
const PRAISE = new RegExp(`^\\s*و?(?:${any("سبحان الله|سبحان الله وبحمده|الحمد لله|الله اكبر|لا اله الا الله|استغفر الله")})[\\s.!،]*$`, "u");
/** What a line is when it is of no saying: `drop` tells nothing, `alone` is said by the sender. `top`: nothing stands over it, as over a title. `last`: nothing stands under it. */
function aside(line: string, top: boolean, last: boolean): "drop" | "alone" | "maybe" | null {
  const n = meaningful(line), source = isSource(line); URGING.lastIndex = 0;
  if (!n) return "drop";
  if ((source === "maybe" && last) || PRAISE.test(line)) return "maybe";
  if (source === true || NUMBER.test(line) || (n <= 12 && (CHANNEL.test(line) || OPENS.test(line))) || (top && n <= 5 && TITLE.test(line)) || (TELLER.test(line) && wordsOf(line).length <= 11 && !/["«“:：]/.test(line) && withoutRespect(wordsOf(line).map((w) => w.key).filter(Boolean)).filter(Boolean).length <= 5)) return "drop";
  const asks = urged(line); URGING.lastIndex = 0;
  return asks ? "drop" : GREETING.test(line) ? "alone" : null;
}

/** A message taken apart: what it brings as the Quran's or the Prophet's ﷺ, what it quotes, and what is left, each in its lines. */
export function apart(message: string, kept?: ReadonlySet<number>): Apart {
  const text = tidyMessage(message).replace(ASKED_AFTER, "").replace(ASKED_BEFORE, "").trim(), taken = new Array<boolean>(text.length).fill(false), runs: Run[] = [];
  if (!isArabic(text)) return { runs, text, passOn: false, foreign: true, unsure: [], around: [] };
  const lines: Array<{ at: number; to: number; line: number; part: number; aside: ReturnType<typeof aside> }> = [];
  { let at = 0, part = 0; const rows = text.split("\n"); for (const [line, l] of rows.entries()) { if (l.trim()) lines.push({ at, to: at + l.length, line, part, aside: kept?.has(line) ? null : aside(l, !rows[line - 1]?.trim() || lines.at(-1)?.aside === "drop", !rows[line + 1]?.trim()) }); else part++; at += l.length + 1; } }
  const unsure = lines.flatMap((l, i) => {
    const own = text.slice(l.at, l.to); if ((l.aside !== "drop" && l.aside !== "alone") || !meaningful(own) || CERTAIN.test(own)) return [];
    // The words beside it, as many lines as it takes to tell something, and none of what brings another saying.
    const beside = [-1, 1].flatMap((step) => {
      let words = "";
      for (let k = i + step, open = true; open && Math.abs(k - i) <= 4 && stems(words).length < 2; k += step) {
        const by = lines[k]; if (!by || by.part !== l.part || by.aside === "drop" || by.aside === "alone") break;
        const t = text.slice(by.at, by.to), brings = [BY_PROPHET, BY_GOD].flatMap((p) => { p.lastIndex = 0; return [...t.matchAll(p)].filter((m) => m[0]); });
        words = step < 0 ? `${t.slice(Math.max(0, ...brings.map((m) => m.index + m[0].length)))} ${words}` : `${words} ${t.slice(0, Math.min(t.length, ...brings.map((m) => m.index)))}`; open = !brings.length;
      }
      const both = step < 0 ? `${words} ${own}` : `${own} ${words}`;
      return stems(words).length >= 2 && stems(both.replace(EVERYDAY, " ")).length >= 2 ? [both] : [];
    });
    return beside.length ? [{ line: l.line, beside }] : [];
  });
  const take = (from: number, to: number) => taken.fill(true, from, to);
  /** The sentences between two places, line by line. */
  const pieces = (from: number, to: number): Piece[] => lines.flatMap((l) => {
    const out: Piece[] = [], end = Math.min(l.to, to); let at = Math.max(l.at, from);
    const mark = at === l.at ? /^\s*(?:[(（]?[\d٠-٩]{1,2}\s*[-–—.)）ـ:،]+|[-–—•·])\s*(?=[^\s\d٠-٩])/.exec(text.slice(at, end)) : null; if (mark) at += mark[0].length;
    if (end > at) for (const t of text.slice(at, end).split(/(?<=[.؟!؛])(?![.؟!؛])/)) { const words = clean(t); if (meaningful(words) && !onlyRespect(words)) out.push({ text: words, at, to: at + t.length, line: l.line, part: l.part, shut: /[.؟!»”]\s*$/.test(t), ...(mark && !out.length ? { item: true as const } : {}), ...(l.aside === "maybe" ? { maybe: true as const } : {}) }); at += t.length; }
    return out;
  });
  const put = (from: number, to: number, as: Finding["as"], quoted = false) => { const of = pieces(from, to); if (of.reduce((n, p) => n + meaningful(p.text), 0) >= 2) runs.push({ pieces: of, as, ...(quoted ? { quoted: true as const } : {}) }); take(from, to); };
  /** From where a saying begins, to where it ends at the latest: its source, another saying, or a line that is of none. */
  const reach = (from: number, as: Finding["as"]): number => {
    const open = QUOTES.find(([o]) => text.startsWith(o, from));
    if (open) { const end = text.indexOf(open[1], from + 1); if (end > from + 4) { put(from + 1, end, as, true); take(from, end + 1); return end + 1; } }
    ENDS.lastIndex = from;
    let end = lines.find((l) => l.aside && l.aside !== "maybe" && l.at >= from)?.at ?? text.length;
    for (let m = ENDS.exec(text); m && m.index < end; m = ENDS.exec(text)) if (meaningful(text.slice(from, m.index)) >= 2) { end = m.index; break; } else if (m[0] === "") ENDS.lastIndex++;
    for (const next of [BY_PROPHET, BY_GOD]) { next.lastIndex = from; const m = next.exec(text); if (m && m[0] && m.index > from && m.index < end) end = m.index; }
    put(from, end, as);
    return end;
  };
  // These patterns remember where they last stopped: each message starts them anew.
  BY_PROPHET.lastIndex = 0; BY_GOD.lastIndex = 0;
  const brought = [...[...text.matchAll(BY_PROPHET)].map((m) => ({ at: m.index, to: m.index + m[0].length, as: "hadith" as const })), ...[...text.matchAll(BY_GOD)].map((m) => ({ at: m.index, to: m.index + m[0].length, as: /حديث/.test(fold(m[0])) ? "hadith" as const : "quran" as const }))].filter((b) => b.to > b.at).sort((a, b) => a.at - b.at || b.to - a.to);
  let past = 0;
  for (const b of brought) { if (b.at < past) continue; take(b.at, b.to); const n = runs.length; past = Math.max(b.to, reach(b.to, b.as)); if (runs[n] && /\n/.test(text.slice(b.at, b.to))) runs[n]!.card = true; }
  // Quoted, with nobody named: the marks of the Quran's own say whose it is.
  for (const [open, close] of QUOTES) for (let i = text.indexOf(open); i >= 0; i = text.indexOf(open, i + 1)) {
    if (taken[i]) continue;
    const end = text.indexOf(close, i + 1);
    if (end < 0) break;
    const inside = text.slice(i + 1, end), few = open === "«" || open === "﴿" || open === "“" ? 2 : 4;
    // A quote around a whole message is not one saying: what it brings was taken already.
    if (REFERENCE.test(inside)) { take(i, end + 1); i = end; continue; }
    if (!taken.slice(i + 1, end + 1).some(Boolean) && meaningful(inside) >= few && !/\n\n/.test(inside)) put(i + 1, end, open === "﴿" || open === "﴾" || open === "{" ? "quran" : "plain", true);
    if (!taken[i]) i = end; else take(i, end + 1);
  }
  // What is left, as long as nothing comes between.
  const off = new Set(lines.filter((l) => l.aside === "drop").map((l) => l.line)), alone = new Set(lines.filter((l) => l.aside === "alone").map((l) => l.line));
  let run: Piece[] = [], before = 0;
  const shut = () => { if (run.length) runs.push({ pieces: run, as: "plain" }); run = []; };
  for (const p of pieces(0, text.length)) {
    if (off.has(p.line) || taken.slice(p.at, p.to).some(Boolean)) { shut(); before = p.to; continue; }
    if (taken.slice(before, p.at).some(Boolean) || alone.has(p.line)) shut();
    run.push(p); before = p.to;
    if (alone.has(p.line)) shut();
  }
  shut();
  // What is said of a saying in the very sentence that brings it: «(وأعدوا لهم …) نزلت في غزوة أحد». It is of no saying, and it is not passed over.
  const around = pieces(0, text.length).filter((p) => !off.has(p.line)).flatMap((p) => {
    const out: Apart["around"] = []; let from = p.at;
    for (let i = p.at; i <= p.to; i++) if (i === p.to || taken[i]) { if (i - from > 6 && (from > p.at || i < p.to)) out.push({ text: clean(text.slice(from, i)), at: from }); from = i + 1; }
    // Who told it is no more than its lead, and its source no more than its source.
    return out.map((o) => ({ ...o, text: pastSource(o.text) })).filter(({ text: t }) => meaningful(t.replace(URGING, " ").replace(EVERYDAY, " ")) >= 3 && !aside(t, false, false) && !(TOLD_BY.test(t) && withoutRespect(wordsOf(t).map((w) => w.key).filter(Boolean)).filter(Boolean).length <= 12));
  });
  return { runs: runs.sort((a, b) => a.pieces[0]!.at - b.pieces[0]!.at), text, passOn: PASS_ON.test(text), unsure, around };
}

/** Pieces that one text holds: from which to which, and whether its sentence begins with the first of them and is over with the last. */
export type Held = { from: number; to: number; begins: boolean; over: boolean };
/**
 * Which pieces one text of the books holds, in its own order. A hadith broken
 * over the lines of a card is one saying, two under each other are two, and what
 * the sender adds is of neither. The eye alone can't always tell: the books can.
 */
export async function heldTogether(library: Library, pieces: Piece[], as: Finding["as"] = "plain", ids: string[] = [], between?: () => Promise<void>): Promise<Held[]> {
  if (pieces.length < 2) return [];
  const all = pieces.flatMap((p, of) => wordsOf(p.text).filter((w) => w.key).map((w) => ({ key: w.key, of }))), kept = withoutRespect(all.map((w) => w.key)), words = all.filter((_, i) => kept[i]).slice(0, 700), keys = words.map((w) => w.key), mushaf = await mushafOf(library);
  /** The words that carry the meaning, as the index keeps them, and where each stands. */
  const telling = keys.flatMap((k, i) => { const s = k.length > 1 && !COMMON.has(k) ? stem(k) : ""; return s.length > 1 ? [{ stem: s, i }] : []; });
  type Lying = { laid: Laid; begins: boolean; over: boolean };
  type Text = { kind: "hadith" | "quran"; at: Set<number>; lay: (from: number, to: number) => Promise<Lying> };
  // The number that the message gives comes first: which of its words are there, in whatever order.
  const named = (await Promise.all(ids.flatMap((id) => library.numbered(id)).slice(0, 8).map((id) => library.get(id)))).flat().filter((h): h is Hadith => h.kind === "hadith").map((h) => { const there = new Set(stems(h.text)); return { id: h.id, at: new Set(telling.flatMap((t, k) => (there.has(t.stem) ? [k] : []))) }; }).filter((n) => n.at.size >= Math.min(3, telling.length));
  const texts: Text[] = [...named, ...library.traces(telling.map((t) => t.stem), 40)].map(({ id, at }) => ({
    kind: "hadith", at: new Set([...at].map((k) => telling[k]!.i)),
    lay: async (from, to) => {
      const said = keys.slice(from, to), tried: Lying[] = [], hoped = [...at].filter((k) => telling[k]!.i >= from && telling[k]!.i < to).length;
      // Another telling of the same hadith may have these words in this order: «والمعدن جبار، والبئر جبار».
      for (const other of [id, ...library.alike(id)].slice(0, 10)) {
        const h = (await library.get(other)).find((x): x is Hadith => x.kind === "hadith"); if (!h) continue;
        const spots = spotsOf(h.text), use = withoutRespect(spots.map((x) => x.key)), there = spots.filter((_, i) => use[i]), laid = lay(said, there.map((x) => x.key)), mark = (a: number, z: number) => /["«»“”.؟!:]/.test(h.text.slice(a, z));
        tried.push({ laid, begins: laid.from === 0 || mark(there[laid.from - 1]?.end ?? 0, (there[laid.from]?.at ?? 0) + 1), over: mark((there[laid.to]?.end ?? 1) - 1, there[laid.to + 1]?.at ?? h.text.length) });
        if (laid.held === said.length || (laid.held >= hoped && tried.length === 1 && laid.held >= said.length * 0.8)) break;
      }
      return tried.sort((a, b) => b.laid.held - a.laid.held)[0] ?? { laid: lay(said, []), begins: false, over: false };
    },
  }));
  // The mushaf, stretch by stretch: those that lie at the same distance from it are one quote.
  const quotes = new Map<number, { at: Set<number>; start: number }>();
  for (const r of mushaf.runs(keys, 3)) { const far = r.at - r.from, old = [...quotes.entries()].find(([d]) => Math.abs(d - far) <= 6)?.[1] ?? { at: new Set<number>(), start: far }; if (!old.at.size) quotes.set(far, old); for (let i = r.from; i <= r.to; i++) old.at.add(i); }
  for (const { at, start } of quotes.values()) texts.push({ kind: "quran", at, lay: (from, to) => { const a = Math.max(0, start + from - 8), z = Math.min(mushaf.keys.length, start + to + 12); const laid = lay(keys.slice(from, to), new Array<string>(Math.max(0, z - a)).fill(""), (w, j) => mushaf.is(w, a + j), { two: (w, j) => mushaf.two(w, a + j), split: (w, j) => a + j > 0 && mushaf.split(w, a + j) }); return Promise.resolve({ laid, begins: mushaf.numberIn(a + laid.from) === 1, over: mushaf.verse[a + laid.to] !== mushaf.verse[a + laid.to + 1] }); } });
  const free = pieces.map(() => true), out: Held[] = [], tells = new Set(telling.map((t) => t.i));
  const weigh = (t: Text): number => { let n = 0; for (const i of t.at) if (tells.has(i) && free[words[i]!.of]) n++; return n; };
  for (let round = 0; round < 16; round++) {
    if (round) await between?.();
    // Of two that hold as much, the one that is of what the message says it is.
    const ranked = texts.map((t) => ({ t, n: weigh(t) })).sort((a, b) => b.n - a.n || Number(b.t.kind === as) - Number(a.t.kind === as)), best = ranked[0];
    if (!best || best.n < Math.min(3, Math.max(2, tells.size))) break;
    texts.splice(texts.indexOf(best.t), 1);
    // From the piece that has most of its words, as far as the text goes on holding the ones beside it.
    const held = new Map<number, number>(); for (const i of best.t.at) if (free[words[i]!.of]) held.set(words[i]!.of, (held.get(words[i]!.of) ?? 0) + 1);
    const peak = [...held].sort((a, b) => b[1] - a[1])[0]![0]; let lo = peak, hi = peak;
    // Only where its words are, and a little around them: a message may be long.
    const near = (p: number, step: number): boolean => free[p] === true && [0, 1, 2, 3].some((k) => held.has(p + k * step));
    while (lo > 0 && near(lo - 1, -1)) lo--; while (hi + 1 < pieces.length && near(hi + 1, 1)) hi++;
    for (let k = 0; k < 2; k++) { if (lo > 0 && free[lo - 1]) lo--; if (hi + 1 < pieces.length && free[hi + 1]) hi++; }
    const from = words.findIndex((w) => w.of >= lo); let to = from; while (to < words.length && words[to]!.of <= hi) to++;
    // «من كان يؤمن بالله واليوم الآخر» stands in many hadith, and in most of them the sentence goes on.
    const { laid, ...ends } = await best.t.lay(from, to), others = (await Promise.all(ranked.slice(1, 5).filter((r) => r.n === best.n && r.t.kind === best.t.kind).map((r) => r.t.lay(from, to)))).filter((o) => o.laid.held >= laid.held), begins = ends.begins && others.every((o) => o.begins), over = ends.over && others.every((o) => o.over), size = new Map<number, number>(), has = new Map<number, number>();
    for (let i = from; i < to; i++) { const of = words[i]!.of; size.set(of, (size.get(of) ?? 0) + 1); if (laid.at[i - from]! >= 0) has.set(of, (has.get(of) ?? 0) + 1); }
    const holds = (p: number): boolean => { const n = size.get(p) ?? 0; return n > 0 && (has.get(p) ?? 0) >= n * 0.5; };
    if (!holds(peak)) continue;
    let a = peak, z = peak;
    // A line in the middle that the text does not have was changed or put in: it is shown with the rest, for what it is.
    for (;;) if (a > lo && holds(a - 1)) a--; else if (a - 1 > lo && holds(a - 2)) a -= 2; else break;
    for (;;) if (z < hi && holds(z + 1)) z++; else if (z + 1 < hi && holds(z + 2)) z += 2; else break;
    for (let p = a; p <= z; p++) free[p] = false;
    out.push({ from: a, to: z, begins, over });
  }
  return out.sort((a, b) => a.from - b.from);
}
/** The source that a message gives right before a saying or right after it, as far as the sayings beside it. */
const aroundIt = (text: string, at: number, to: number, last = 0, next = text.length): Claim => claimOf(text.slice(Math.max(last, at - 70), at), text.slice(to, Math.min(next, to + 90)).split(/\n+/).slice(0, 2).join("\n"));
/** A stretch of the message as one line of words. */
const inOne = (text: string, at: number, to: number): string => clean(text.slice(at, to)).replace(/\s*\n\s*/g, " ");
/** Whether a line goes on in the next, as the eye takes it: it was broken to fit, and not ended. */
const goesOn = (a: Piece, b: Piece, widest: number): boolean => a.part === b.part && !a.shut && !b.item && !SENDER.test(b.text) && !SPOKEN.test(b.text) && (a.text.length >= widest * 0.7 || meaningful(a.text) <= 6);

type Saying = { text: string; as: Finding["as"]; at: number; to: number; says?: Claim; /** Nothing tells that it is a text: it is told of only when it is found to be one. */ perhaps?: true; /** It stood under his name, beside what was found: however short, it is not passed over in silence. */ under?: true; item?: true };
/** The sayings of a message, and what else is said in it. */
async function sayingsOf(library: Library, { runs, text, around }: Apart, between?: () => Promise<void>): Promise<{ sayings: Saying[]; rest: string[] }> {
  const sayings: Saying[] = [], left: Saying[] = [], widest = Math.max(0, ...runs.flatMap((r) => r.pieces.map((p) => p.text.length)));
  const one = (of: Piece[], as: Finding["as"]): Saying => { const at = of[0]!.at, to = of.at(-1)!.to; return { text: inOne(text, at, to), as, at, to, ...(of[0]!.item ? { item: true as const } : {}) }; };
  /** What no text holds, and nobody was named for: sentence by sentence, each as long as it goes on. */
  const loosen = (all: Piece[], under = false) => { const of = all.filter((p) => !p.maybe), from = left.length; let group: Piece[] = []; for (const p of of) { if (group.length && !goesOn(group.at(-1)!, p, widest)) { left.push(one(group, "plain")); group = []; } group.push(p); } if (group.length) left.push(one(group, "plain")); if (under) for (const l of left.slice(from)) if (!SENDER.test(l.text) && !GREETING.test(l.text)) l.under = true; };
  for (const { pieces, as, quoted, card } of runs) {
    if (pieces.length > 1) await between?.();
    // At the end it is taken for what stands beside the saying, unless a text has it.
    const trimmed = (of: Piece[]): Piece[] => { let n = of.length; while (n > 1 && of[n - 1]!.maybe) n--; return of.slice(0, n); };
    const held = await heldTogether(library, pieces, as, aroundIt(text, pieces[0]!.at, pieces.at(-1)!.to).ids, between); let next = 0;
    if (!held.length) {
      if (as === "plain" && !quoted) { loosen(pieces); continue; }
      // The books do not know it. A sentence of it may be a saying of a word or two; if not, it is all that stands under his name.
      // On a card with an empty line after every line, the empty lines part nothing.
      const [first] = pieces, spaced = card === true && pieces.every((p, i) => meaningful(p.text) <= 7 && (i === 0 || p.part > pieces[i - 1]!.part)); let to = 1;
      while (to < pieces.length && (quoted || pieces[to]!.line === pieces[to - 1]!.line || (spaced && !SENDER.test(pieces[to]!.text)) || goesOn(pieces[to - 1]!, pieces[to]!, widest))) to++;
      if (to > 1 && first!.shut && meaningful(first!.text) >= 2 && ["whole", "verse"].includes((await checkSaying(library, first!.text, as)).found)) to = 1;
      sayings.push(one(trimmed(pieces.slice(0, to)), as)); loosen(pieces.slice(to));
      continue;
    }
    // Where the book's sentence goes on and the message says something else, that is a change of the saying, and it is shown in it.
    for (const [k, h] of held.entries()) {
      const free = (p: number) => p >= 0 && p < pieces.length && !held.some((o) => p >= o.from && p <= o.to) && !SENDER.test(pieces[p]!.text) && !GREETING.test(pieces[p]!.text), few = (p: number) => meaningful(pieces[p]!.text) <= 6;
      if (!h.over && free(h.to + 1) && few(h.to + 1) && goesOn(pieces[h.to]!, pieces[h.to + 1]!, widest)) held[k] = { ...held[k]!, to: h.to + 1 };
      if (as !== "plain" && !h.begins && free(h.from - 1) && few(h.from - 1) && goesOn(pieces[h.from - 1]!, pieces[h.from]!, widest)) held[k] = { ...held[k]!, from: h.from - 1 };
    }
    // A word or two at an edge, too few to be known by themselves: they are of the saying when with them it is still that very text.
    for (const [k, h] of held.entries()) for (const step of [1, -1]) {
      const p = step > 0 ? h.to + 1 : h.from - 1, mine = held[k]!, piece = pieces[p];
      if (!piece || held.some((o) => p >= o.from && p <= o.to) || meaningful(piece.text) > 4 || piece.part !== pieces[step > 0 ? h.to : h.from]!.part || SENDER.test(piece.text)) continue;
      const wide = { ...mine, from: Math.min(mine.from, p), to: Math.max(mine.to, p) }, f = await checkSaying(library, one(pieces.slice(wide.from, wide.to + 1), as).text, as);
      if ((f.found === "whole" || f.found === "verse") && !f.beside && !f.words.some((w) => w.odd)) held[k] = wide;
    }
    for (const h of held) {
      const skipped = pieces.slice(next, h.from), first = next === 0;
      // Under his name stands first something that the books do not have: that is what is said of him.
      if (skipped.length) { if (first && as !== "plain" && meaningful(one(skipped, as).text) >= 4) sayings.push(one(skipped, as)); else loosen(skipped, as !== "plain"); }
      sayings.push(one(pieces.slice(h.from, h.to + 1), first && !skipped.length ? as : "plain"));
      next = h.to + 1;
    }
    loosen(pieces.slice(next), as !== "plain");
  }
  const rest: Saying[] = [], many = left.length;
  for (const l of left) {
    // In a list each line is a saying, however short.
    if (l.item && meaningful(l.text) >= 2) { sayings.push(l); continue; }
    if (meaningful(l.text) < 4) { if ((many === 1 && !sayings.length) || (l.under && meaningful(l.text) > 1)) rest.push(l); continue; }
    const lead = /^([^:：]{3,48})[:：]\s*(?=\S)/.exec(l.text);
    if (lead && SPOKEN.test(lead[1]!)) { rest.push(l); continue; }
    if (lead && meaningful(lead[1]!) <= 6 && meaningful(l.text.slice(lead[0].length)) >= 4) l.text = clean(l.text.slice(lead[0].length));
    // Its source, or who told it, is not of the saying.
    ENDS.lastIndex = 0; const end = ENDS.exec(l.text); if (end && end.index > 0 && meaningful(l.text.slice(0, end.index)) >= 4) l.text = clean(l.text.slice(0, end.index));
    const plain = l.text.replace(URGING, " "); if (meaningful(plain) < 3) continue;
    if (PROMISES.test(plain) || (!sayings.length && many === 1)) sayings.push(l); else rest.push(l);
  }
  // Beside a text there may be another, brought by nobody: «من لم يسأل الله يغضب عليه». The books are asked of a few such lines.
  if (sayings.length) for (const l of rest.filter((r) => meaningful(r.text) >= 4 && stems(r.text).length >= 2 && ![SPOKEN, GREETING, SENDER].some((of) => of.test(r.text))).slice(0, 4)) { rest.splice(rest.indexOf(l), 1); sayings.push({ ...l, perhaps: true }); }
  // Nothing was brought as a text: then each line is looked at for what it is. A few words alone are the saying itself: «الدين النصيحة».
  if (!sayings.length) for (const l of rest.splice(0).sort((a, b) => a.at - b.at)) if (!SPOKEN.test(l.text) && sayings.length < 3) sayings.push(l); else rest.push(l);
  if (!sayings.length && !rest.length && meaningful(text.replace(URGING, " ")) >= 2) sayings.push({ text: clean(text), as: "plain", at: 0, to: text.length });
  // One saying is not looked at twice.
  const seen = new Set<string>(), out = sayings.sort((a, b) => a.at - b.at).filter((s) => { const k = key(s.text); if (seen.has(k)) return false; seen.add(k); return true; });
  // What stands between one saying and the next tells where the first is from, or the second.
  const told = out.slice(0, MOST_SAYINGS).map((o, i) => { const says = aroundIt(text, o.at, o.to, out[i - 1]?.to, out[i + 1]?.at); return { ...o, ...(says.books || says.place ? { says } : {}) }; });
  return { sayings: told, rest: [...[...rest, ...around].sort((a, b) => a.at - b.at), ...out.slice(MOST_SAYINGS)].map((o) => o.text) };
}

/** Whether nearly all of these words stand in a hadith, in its order. */
function standsIn(said: string, h: Hadith): boolean {
  const keys = wordsOf(said).map((w) => w.key).filter(Boolean), kept = withoutRespect(keys), words = keys.filter((_, i) => kept[i]), there = fold(h.text).split(" "), use = withoutRespect(there);
  return words.length > 0 && lay(words, there.filter((_, i) => use[i])).held >= words.length * 0.8;
}
/** «حدثنا ابن نمير، حدثنا ابن فضيل، عن إبراهيم …»: men who told a hadith, and nothing said of it. */
const chain = (t: string): boolean => { const k = wordsOf(t).map((w) => w.key).filter(Boolean); return k.some((w) => /^(?:حدثنا|حدثني|اخبرنا|اخبرني|انبانا)$/.test(w)) && k.filter((w) => /^(?:حدثنا|حدثني|اخبرنا|اخبرني|انبانا|عن|سمعت|قال|قالا|بن|ابن|بنت|ابي|ابو|ابا|ابيه|جده|عبد|الله|رضي|عنه|عنها|عنهما|يعني|وهو|هو|ان)$/.test(w)).length >= k.length * 0.4; };
/** A whole message, checked on the phone. What was neither brought as a text nor found in one is said to be only its sender's words. */
export async function checkMessage(library: Library, message: string, between?: () => Promise<void>): Promise<{ findings: Finding[]; passOn: boolean; rest: string; foreign?: true }> {
  let read = apart(message);
  if (read.foreign) return { findings: [], passOn: false, rest: "", foreign: true };
  // «تابعوا بين الحج والعمرة», «السلام عليكم دار قوم مؤمنين»: a line may read as a channel's or as a greeting, and be of a hadith. The books tell, by the line beside it.
  const theirs = new Set<number>();
  for (const { line, beside } of read.unsure.slice(0, 6)) for (const both of beside) {
    await between?.();
    const f = await checkSaying(library, both);
    if ((f.found === "whole" || f.found === "verse") && !f.beside && !f.lost?.some((l) => l.where === "inside") && !f.words.some((w) => w.odd)) { theirs.add(line); break; }
  }
  if (theirs.size) read = apart(message, theirs);
  const { sayings, rest } = await sayingsOf(library, read, between), found: Array<{ s: Saying; f: Finding }> = [];
  for (const s of sayings) {
    await between?.();
    const f = await checkSaying(library, s.text, s.as, s.says), before = found.at(-1), h = [before?.f, f].flatMap((x) => (x && ["whole", "close", "part"].includes(x.found) ? x.items : [])).filter((i): i is Hadith => i.kind === "hadith");
    // «… إلى سبعمائة ضعف، قال الله: إلا الصوم فإنه لي»: what brings the second is itself in the hadith of the first. Then the two are one saying.
    // With nothing between them, a short one may be the edge of the other. Two long ones were already weighed together.
    if (before && f.found !== "verse" && ((before.f.found !== "none" && f.found !== "none" && Math.min(meaningful(before.s.text), meaningful(s.text)) <= 6 && /^[\s.,،؛]*$/.test(read.text.slice(before.s.to, s.at))) || h.some((x) => standsIn(before.s.text, x) && standsIn(s.text, x)))) {
      const both: Saying = { ...before.s, text: inOne(read.text, before.s.at, s.to), to: s.to, ...(before.s.says || s.says ? { says: { ...before.s.says, ...s.says } } : {}) }, one = await checkSaying(library, both.text, both.as, both.says);
      if (one.found === "whole" || one.found === "verse" || (one.found === "close" && one.words.filter((w) => w.odd).length <= [...before.f.words, ...f.words].filter((w) => w.odd).length)) { found[found.length - 1] = { s: both, f: one }; continue; }
    }
    // «ما كان لأهل المدينة … أن يتخلفوا عن رسول الله ولا يرغبوا …»: his name in an ayah brings nothing new.
    if (before && f.found !== "none" && [before.f, f].some((x) => x.found === "verse" || x.found === "misquoted") && !/\n\s*\n/.test(read.text.slice(before.s.to, s.at))) {
      const both: Saying = { ...before.s, text: inOne(read.text, before.s.at, s.to), to: s.to, ...(s.says ? { says: s.says } : {}) }, one = await checkSaying(library, both.text, "quran", both.says);
      if (one.found === "verse" && !one.beside && !one.words.some((w) => w.odd)) { found[found.length - 1] = { s: both, f: { ...one, as: before.f.as } }; continue; }
    }
    found.push({ s, f });
  }
  const findings: Finding[] = [];
  for (const { s, f } of found) {
    const text = f.items[0], known = f.found === "verse" || (f.found === "whole" && (stems(s.text).length > 2 || (text?.kind === "hadith" && alone(text.text, wordsOf(s.text).map((w) => w.key).filter(Boolean)))));
    if (s.perhaps ? !known : f.found === "none" && s.as === "plain" && !CLAIMS.test(s.text) && (found.length > 1 || GREETING.test(s.text))) rest.push(s.text); else findings.push(f);
  }
  // «قال: فأوصى الناس بالثلث»: what the hadith that was found goes on to say is not its sender's.
  const told = findings.flatMap((f) => (f.found === "whole" || f.found === "close" ? f.items : [])).filter((i): i is Hadith => i.kind === "hadith");
  const at = (r: string): number => { const i = read.text.indexOf(r.slice(0, 24)); return i < 0 ? read.text.length : i; };
  return { findings, passOn: read.passOn, rest: rest.filter((r) => r && !chain(r) && !(meaningful(r) > 1 && told.some((h) => standsIn(r, h)))).sort((a, b) => at(a) - at(b)).join(" ") };
}

const TELLS: Record<Finding["found"], Known["found"]> = { verse: "verse", misquoted: "misquoted", "not a verse": "none", whole: "hadith", close: "close", part: "part", none: "none" };
/** What was found in a message, for whoever looks into the rest of it. A sentence that nobody was named for, and no book has, is of that rest. */
export const knownOf = (findings: Finding[]): Known[] => findings.filter((f) => f.found !== "none" || f.as !== "plain").slice(0, 8).map((f) => ({ said: f.said.replace(/\s+/g, " ").slice(0, 200), found: TELLS[f.found], ...(f.items[0] ? { id: f.items[0].id } : {}), ...(f.standing ? { standing: f.standing } : {}) }));

const ASKING = new RegExp(`^\\s*(?:${any("ما|ماذا|هل|كيف|لماذا|متي|اين|كم|اشرح|فسر|وضح|ايه|ليه|ازاي|اريد|عايز|ابغي|ممكن")})${TO}`, "u"), ASKED_LAST = new RegExp(`${FROM}${any("معني|معناه|شرح|تفسير|صحه|صحيح|يصح|درجه|مصدر|مصدره|اشرح|فسر")}`, "u");
/** Whether a text in the box reads like a message that was passed on, and not like a question about one. */
export function looksSent(text: string): boolean {
  const t = tidyMessage(text), words = meaningful(t);
  if (words < 8 || /[؟?]\s*$/.test(t) || ASKING.test(t) || ASKED_LAST.test(t.split(/\s+/).slice(-6).join(" "))) return false;
  return PASS_ON.test(t) || ((t.search(BY_PROPHET) >= 0 || t.search(BY_GOD) >= 0) && words >= 10);
}
