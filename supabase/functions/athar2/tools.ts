/**
 * What Athar can do to find an answer: look in the app's books, in al-Shamela and
 * in the published fatwas, open a text in full, compare a saying with the
 * books, and do sums. Every text it is shown is remembered, so that a sentence
 * can only stand on what was really opened.
 */
import { calculate, DATES, type Sum } from "./calc.ts";
import { type Fatwa, type Fatwas } from "./fatwas.ts";
import type { Prices } from "./prices.ts";
import { checkSaying, type Finding, speakerOf, standingOf } from "./check.ts";
import { around, type Ayah, type Hadith, type Library } from "./library.ts";
import type { Tool } from "./providers.ts";
import { COMPARED, MUFTIS, type Page, type Passage, SCHOOLS, type Shamela, SHELVES } from "./shamela.ts";
import { MADINAN, SURAHS } from "./texts.ts";
import { KINDS, PIECES, type Source, STANDINGS, STANDS } from "./weigh.ts";
import { fold, stem } from "./words.ts";

export type Item = Hadith | Ayah | Fatwa | Page | ({ kind: "sum"; id: string; name: string } & { sum: Sum });
/** What happened in one look, for the person who watches. */
export type Step = { tool: string; about: string; found: Array<{ id: string; name: string }>; ms: number; trouble?: string };
export type Desk = {
  library: Library; shamela: Shamela; fatwas: Fatwas; prices?: Prices; today: Date;
};

const text = (description: string, more: Record<string, unknown> = {}) => ({ type: "string", description, ...more });
const number = (description: string) => ({ type: "number", description });
const strings = (description: string, more: Record<string, unknown> = {}) => ({ type: "array", items: { type: "string" }, description, ...more });
const shape = (properties: Record<string, unknown>, required: string[]) => ({ type: "object", properties, required, additionalProperties: false });

const PIECE = {
  type: text("say: a few words that state nothing about religion. claim: one sentence with the ids of the texts that say it. verse, hadith: shows that text from the app's book. fatwa, book: shows that page's own words. compare: views side by side. verdict: where one saying stands, whenever its soundness is asked about. card: shows a result of calculate. ask: one short question back. unknown: what was looked for and not found", { enum: PIECES.filter((p) => p !== "gist" && p !== "point") }),
  text: text("The words, for say, claim, ask and unknown. For verdict: one sentence with who judged the saying and how; for one that was not found, only that it was not found"),
  said: text("For verdict: the saying itself, copied from the person's words"),
  stands: text("For verdict: where it stands by the texts in from. unknown when the books brought nothing", { enum: Object.keys(STANDS) }),
  alt: text("For verdict: when the saying does not stand, the id of a sound hadith on the same matter, if you found one"),
  from: strings("For claim: ids of the texts that say it, or of a calculate result. For verdict: ids of the texts that judge that very saying"),
  id: text("For verse, hadith, fatwa, book and card: the text to show, such as 2:255, bukhari:1933, dar:20631, sh:6910/1091, calc:1"),
  title: text("For compare: what is compared, in a few words"),
  rows: { type: "array", description: "For compare: one row for each school or scholar", items: shape({ who: text("The school or scholar, such as الحنفية"), text: text("Its view, in one sentence"), view: text("The position itself in two to four words, such as مستحب or لا ينقض الوضوء: the same words for schools that hold the same"), from: strings("Ids of the texts that say so") }, ["who", "text", "from"]) },
  options: strings("For ask: up to four short answers to choose from"),
};

export const TOOLS: Tool[] = [
  { name: "search_quran", description: "Finds ayahs by words, in the Quran's text and in al-Tafsir al-Muyassar. Use the wording of the ayah itself, or of its meaning.", schema: shape({ query: text("Arabic words") }, ["query"]) },
  { name: "search_hadith", description: "Finds hadith by words in the nine books of the app, each with the scholars' rulings and the other books that have it. Use the wording the hadith itself would have, not the person's question.", schema: shape({ query: text("Arabic words") }, ["query"]) },
  { name: "search_fatwas", description: "Finds official fatwas of Dar al-Ifta al-Misriyya and opens the closest ones. The first place to look for what is allowed, required or valid, and for matters of today.", schema: shape({ query: text("The matter in a few Arabic words, as the title of a fatwa would put it, such as نقل الدم أثناء الصيام"), other: strings("Up to three other titles it could have, in other words: a wider matter it falls under, or an older name for it", { maxItems: 3 }), in_books: strings("For every question about a ruling: three short phrases of 2 to 5 words for this very matter, each in other words, as the old books of fiqh write it and not as people say it today: إخراج القيمة في زكاة الفطر and not زكاة الفطر نقدا, سماع الغناء and not حكم الأغاني, زكاة الحلي and not زكاة الذهب الملبوس. With them the app itself looks up what the four schools, Ibn Baz and Ibn Uthaymeen say in their own books, and lays it under your answer. Leave it out only when it is no ruling, or is someone's own divorce, inheritance or custody", { maxItems: 3 }) }, ["query"]) },
  { name: "search_books", description: "Finds passages in al-Maktaba al-Shamela: tafsirs, each school's own books, the seerah, books that grade hadith, and other muftis' fatwas, by volume and page. The shelf four_schools asks the books of all four schools at once.", schema: shape({ phrases: strings("One to four short Arabic phrases of 2 to 7 words, each worded as a book would word it", { minItems: 1, maxItems: 4 }), shelf: text("Where to look", { enum: ["four_schools", ...Object.keys(SHELVES)] }), author: text("Only when one author's book is wanted, such as ابن كثير"), book: text("Only when one book is wanted, such as زاد المعاد") }, ["phrases", "shelf"]) },
  { name: "check_text", description: "Compares a saying someone heard or was sent with the Quran, the nine books of hadith, and the books that grade well-known sayings. Use it whenever the question is whether a saying is a hadith or is sound.", schema: shape({ text: text("The saying itself, without the words around it") }, ["text"]) },
  { name: "open", description: "Opens texts in full: an ayah or a range (2:255, 2:255-257), a whole short surah (112), a hadith with all its rulings and its explanation (bukhari:1933), a fatwa (dar:20631), a page of al-Shamela (sh:6910/1091).", schema: shape({ ids: strings("Up to six ids", { maxItems: 6 }) }, ["ids"]) },
  { name: "calculate", description: "Works out zakat, shares of inheritance, an amount shared out over days and over times in each day (the pages of a khatma, prayers to make up), plain arithmetic, and dates of the Hijri year. Every sum is done here.", schema: shape({ what: text("What to work out", { enum: ["zakat", "inheritance", "share", "arithmetic", "date"] }), kind: text("zakat: on what", { enum: ["money", "gold", "silver", "crops"] }), amount: number("zakat: money, grams or kilos. share: the whole amount"), days: number("share: over how many days"), times: number("share: how many times in each day, if they asked"), debts: number("zakat: debts due now"), karat: number("zakat on gold: karat"), currency: text("zakat on money: its currency, such as EGP, SAR or USD"), gram: number("zakat: the price of a gram of 21-carat gold, only if the person gave it"), watering: text("zakat on crops: watered by rain, at a cost, or both", { enum: ["rain", "paid", "half"] }), estate: number("inheritance: the whole estate, if known"), husband: number("inheritance: 1 if a husband is alive"), wives: number("how many wives"), father: number("1 if alive"), mother: number("1 if alive"), sons: number("how many"), daughters: number("how many"), full_brothers: number("how many"), full_sisters: number("how many"), grandmother: number("1 if alive"), expression: text("arithmetic: numbers with + - * / ( )"), of: text("date: which day", { enum: ["today", ...DATES] }) }, ["what"]) },
  { name: "reply", description: "Gives the finished answer, in pieces, in the order they are read. Call it once, alone, when you are ready.", schema: shape({ pieces: { type: "array", description: "The answer", items: shape(PIECE, ["type"]) }, next: strings("After the pieces: up to two short questions they may want to ask next, which your books could answer", { maxItems: 2 }) }, ["pieces"]) },
];
/** The pieces of a review: what sort of text came, and where each of its statements stands. */
const REVIEWED = {
  type: text("gist: what sort of text it is and what it says, once and first. point: one statement of the text and where it stands. verdict: a saying given to the Prophet that the phone did not find. verse, hadith: a text to show: one that sets a wrong statement right, or one that speaks plainly of the subject of an opinion or a thought. claim: a sentence that answers, when the text is itself a question", { enum: ["gist", "point", "verdict", "verse", "hadith", "claim"] }),
  kind: text("For gist: what sort of text it is", { enum: Object.keys(KINDS) }),
  said: text("For point: the statement, copied from the text letter for letter, at most 25 words of it. For verdict: the saying itself, copied from the text"),
  stands: text("For point: right, wrong, detail, unfounded, opinion or outside. For verdict: sound, weak, fabricated, disputed or unknown", { enum: [...STANDINGS, ...Object.keys(STANDS)] }),
  text: text("The words: one sentence. For gist, what the text says, judging nothing. For point, what the books say of it. For verdict, who judged the saying and how. For verse and hadith beside an opinion or a thought: the matter that both speak of, in two to six words"),
  from: strings("For point (right, wrong, detail), claim and verdict: ids of the texts that say so"),
  id: text("For verse and hadith: the text to show, such as 2:255 or bukhari:1933"),
  alt: text("For verdict: when the saying does not stand, the id of a sound hadith on the same matter, if you found one"),
};
export const REVIEW_TOOLS: Tool[] = [...TOOLS.filter((t) => t.name !== "reply" && t.name !== "calculate"), { name: "reply", description: "Gives the finished review, in pieces, in the order they are read. Call it once, alone, when you are ready.", schema: shape({ pieces: { type: "array", description: "The review", items: shape(REVIEWED, ["type"]) }, next: strings("After the pieces: up to two short questions they may want to ask next, which your books could answer", { maxItems: 2 }) }, ["pieces", "next"]) }];
export const REVIEW_MEND: Tool = { name: "mend", description: "Sends new versions of the pieces that were turned back, and only those.", schema: shape({ pieces: { type: "array", items: shape({ n: number("The number of the piece it replaces"), drop: { type: "boolean", description: "true to leave this piece out" }, ...REVIEWED }, ["n"]) } }, ["pieces"]) };
/** Offered only after a reply that had pieces turned back. */
export const MEND: Tool = { name: "mend", description: "Sends new versions of the pieces that were turned back, and only those.", schema: shape({ pieces: { type: "array", items: shape({ n: number("The number of the piece it replaces"), drop: { type: "boolean", description: "true to leave this piece out" }, ...PIECE }, ["n"]) } }, ["pieces"]) };

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, "")} …` : s);

/** One matter, as titles name it: «للصائم», «أثناء الصيام», «في الصوم». */
const KIN: string[][] = [["الصائم", "الصيام", "الصوم"], ["المصلي", "الصلاة", "الصلوات"], ["المسافر", "السفر"], ["الحاج", "الحج"], ["المعتمر", "العمرة"], ["الحائض", "الحيض"], ["المتوفى", "الميت", "الوفاة"], ["المطلقة", "الطلاق"], ["الزوجة", "الزواج"], ["المقترض", "القرض"]];
const named = (query: string): string[] => {
  const words = query.split(/\s+/), at = words.findIndex((w) => KIN.some((k) => k.some((x) => stem(fold(x)) === stem(fold(w)))));
  if (at < 0) return [query];
  const kin = KIN.find((k) => k.some((x) => stem(fold(x)) === stem(fold(words[at]!))))!;
  return [query, ...kin.filter((x) => stem(fold(x)) !== stem(fold(words[at]!))).map((x) => words.map((w, i) => (i === at ? x : w)).join(" "))];
};
/** Books whose very name grades what is in them: it is known of each of their pages, by the reader and by code. */
const GRADED: Record<string, string> = {
  1663: "أورده الألباني في «ضعيف الجامع»، فهو ضعيف عنده أو أشد", 10757: "أورده الألباني في «صحيح الجامع»، فهو صحيح عنده أو حسن",
  9442: "أورده الألباني في «سلسلة الأحاديث الصحيحة»", 882: "أورده ابن الجوزي في «الموضوعات»، فهو موضوع عنده",
};
const gradedBy = (id: string): string => GRADED[/^sh:(\d+)\//.exec(id)?.[1] ?? ""] ?? "";

/** What one name's books have on a matter, as it is read by the one who lays the views out. */
export type Shelf = { who: string; ids: string[]; text: string };

export class Looker {
  readonly opened = new Map<string, Source>();
  /** Ids that a text was shown with, as the same hadith in another book: they may be named without being opened first. */
  private readonly beside = new Set<string>();
  readonly items = new Map<string, Item>();
  readonly sums: Sum[] = [];
  /** What the works that compare the schools say, opened beside a school's own books: they bear witness to what is said of it. */
  readonly compared = new Set<string>();
  /** For a question about who is a Muslim, or about groups among Muslims: only the houses' fatwas, the Quran and the hadith are opened, and no book of one group against another. */
  narrow = false;
  /** The sayings that were looked for. */
  readonly looked: string[] = [];
  /** Every word that was searched for in this talk. */
  readonly searched: string[] = [];
  private readonly desk: Desk;
  constructor(desk: Desk) { this.desk = desk; }

  private put(source: Source, item: Item): void { this.opened.set(source.id, source); this.items.set(source.id, item); }
  private hadith(h: Hadith): void {
    const old = this.items.get(h.id) as Hadith | undefined;
    const item = { ...h, explanation: h.explanation ?? old?.explanation };
    this.put({ id: h.id, kind: "hadith", name: h.name, text: h.text, standing: standingOf(h), more: [h.chapter, h.grade, h.also.length ? `وهو أيضًا في: ${h.also.map((a) => a.name).join("، ")}` : "", item.explanation ? `الشرح: ${item.explanation.text} ${item.explanation.lessons.join(" ")} ${item.explanation.words.map((w) => `${w.word}: ${w.meaning}`).join("، ")}` : ""].filter(Boolean).join(" . ") }, item);
  }
  /** Of the surah itself: where it came down, and how many ayahs it has. */
  private surah(n: number): string { return `سورة ${SURAHS[n - 1]} سورة ${MADINAN.has(n) ? "مدنية" : "مكية"}، وآياتها ${this.desk.library.surahSize?.(n) ?? ""}`; }
  private verse(a: Ayah): void { this.put({ id: a.id, kind: "verse", name: a.name, text: a.text, more: `من سورة ${SURAHS[a.surah - 1]}، وهي السورة رقم ${a.surah} في المصحف . ${this.surah(a.surah)} . التفسير الميسر: ${a.tafsir}` }, a); }
  private fatwa(f: Fatwa): void { this.put({ id: f.id, kind: "fatwa", name: f.name, text: f.text, more: [f.house, f.by, f.date, f.question ? `السؤال: ${f.question}` : ""].filter(Boolean).join(" . ") }, f); }
  private page(p: Page, part?: string): void { this.put({ id: p.id, kind: "book", name: p.name, text: p.text, more: [p.author, p.school, gradedBy(p.id)].filter(Boolean).join(" . ") }, part && part !== p.text ? { ...p, part } : this.items.get(p.id)?.kind === "book" ? { ...p, part: (this.items.get(p.id) as Page).part } : p); }
  /** Whether this id can be opened on the spot: an ayah, or a hadith it was shown beside another. What it stands on is weighed all the same. */
  named(id: string): boolean { return /^\d{1,3}:\d{1,3}(?:-\d{1,3})?$/.test(id) || this.beside.has(id); }

  private showHadith(h: Hadith, query: string): string {
    this.hadith(h);
    for (const a of h.also) this.beside.add(a.id);
    return `[${h.id}] ${h.name} | ${h.grade}${h.also.length ? ` | also: ${h.also.map((a) => a.id).join(", ")}` : ""}\n${around(h.text, query, 460)}`;
  }
  private showVerse(a: Ayah, size = 240): string { this.verse(a); return `[${a.id}] ${a.name} | ${this.surah(a.surah)}\n${a.text}\nالميسر: ${clip(a.tafsir, size)}`; }
  private showFatwa(f: Fatwa, size: number): string { this.fatwa(f); return `[${f.id}] ${f.name} | ${f.by} | ${f.date}\nالسؤال: ${clip(f.question, 260)}\nالجواب: ${clip(f.text, size)}`; }
  private showPassage(p: Passage): string {
    this.page(p.page, p.part);
    // A page may open in the middle of a sentence whose speaker is named on the page before.
    const before = !p.part.startsWith("…") && p.page.previous ? `\n(begins at the top of its page; the page before is ${p.page.previous})` : "";
    return `[${p.page.id}] ${p.page.name}${p.page.author ? ` — ${p.page.author}` : ""}${gradedBy(p.page.id) ? ` | ${gradedBy(p.page.id)}` : ""}\n${p.part}${before}`;
  }

  /** What each of the four schools says of a matter in its own books, and what the works that compare them say. */
  async schoolsOn(phrases: string[]): Promise<Shelf[]> {
    const all = await this.desk.shamela.schools(phrases);
    for (const s of all) if (s.school === COMPARED) for (const p of s.passages) this.compared.add(p.page.id);
    return all.map((s) => ({ who: s.school, ids: s.passages.map((p) => p.page.id), text: s.passages.map((p) => this.showPassage(p)).join("\n\n") }));
  }
  /** What Ibn Baz and Ibn Uthaymeen answered on it. */
  async muftisOn(phrases: string[]): Promise<Shelf[]> {
    return (await this.desk.shamela.muftis(phrases)).map((s) => ({ who: s.who, ids: s.passages.map((p) => p.page.id), text: s.passages.map((p) => this.showPassage(p)).join("\n\n") }));
  }
  /** The house's fatwas that were opened for this question, the closest first. */
  houseOn(): Shelf {
    const list = [...this.items.values()].filter((i): i is Fatwa => i.kind === "fatwa").slice(0, 2);
    return { who: list[0]?.house ?? "دار الإفتاء المصرية", ids: list.map((f) => f.id), text: list.map((f) => this.showFatwa(f, 1_300)).join("\n\n") };
  }

  /** What the works that compare the schools say of a matter, looked for by the matter's own name: they are to bear witness, and not to be read out. */
  async besides(phrases: string[]): Promise<void> {
    try { for (const p of await this.desk.shamela.find(phrases, { shelf: "fiqh", most: 3, size: 760 })) { if (!this.opened.has(p.page.id)) this.page(p.page, p.part); this.compared.add(p.page.id); } } catch { /* without a witness, the row's own book is still weighed */ }
  }

  /** One look. What the model reads comes back as `output`; what the person watches, as `step`. */
  async run(name: string, input: Record<string, unknown>): Promise<{ output: string; step: Step }> {
    const began = performance.now();
    const { output, about, trouble } = await this.look(name, input);
    if (name !== "open" && name !== "calculate") this.searched.push(about, ...[input.query, input.text].filter((v): v is string => typeof v === "string"), ...[input.other, input.in_books, input.phrases].flatMap((v) => (Array.isArray(v) ? v.map(String) : [])));
    // Looks run side by side: what this one found is what it shows.
    const found = [...new Set([...output.matchAll(/\[([a-z0-9_][\w:/-]*)\]/g)].map((m) => m[1]!))].filter((id) => this.opened.has(id)).map((id) => ({ id, name: this.opened.get(id)!.name }));
    return { output, step: { tool: name, about, found, ms: Math.round(performance.now() - began), ...(trouble ? { trouble } : {}) } };
  }

  private async look(name: string, input: Record<string, unknown>): Promise<{ output: string; about: string; trouble?: string }> {
    const { library, shamela, fatwas, today } = this.desk;
    const query = String(input.query ?? "").slice(0, 300);
    switch (name) {
      case "search_quran": {
        const list = await library.findAyahs(query, 6);
        const notes = list.length && Math.max(...list.map((f) => f.cover)) < 0.5 ? "\n(nothing close to all of these words: try the ayah's own wording)" : "";
        // One ayah of a short surah seldom says it all.
        const short = [...new Set(list.slice(0, 3).map((f) => f.item.surah))].filter((s) => library.surahSize(s) <= 11).map((s) => `سورة ${SURAHS[s - 1]} قصيرة: open ${s} shows all of it`);
        return { about: query, output: list.length ? [list.map((f) => this.showVerse(f.item)).join("\n\n") + notes, ...short].join("\n") : "nothing found" };
      }
      case "search_hadith": {
        const list = await library.findHadith(query, 6);
        const notes = list.length && Math.max(...list.map((f) => f.cover)) < 0.5 ? "\n(nothing close to all of these words: try the hadith's own wording)" : "";
        return { about: query, output: list.length ? list.map((f) => this.showHadith(f.item, query)).join("\n\n") + notes : "nothing found" };
      }
      case "search_fatwas": {
        const best = new Map<string, ReturnType<Library["findFatwas"]>[number]>();
        for (const q of [query, ...(Array.isArray(input.other) ? input.other.map(String) : [])].slice(0, 4).flatMap(named)) for (const t of library.findFatwas(q, 9)) { const old = best.get(t.id); if (!old || t.score > old.score) best.set(t.id, t); }
        const titles = [...best.values()].sort((a, b) => b.score - a.score).slice(0, 12);
        if (!titles.length) return { about: query, output: "nothing found under these titles. Look on the shelf fatwas of search_books: other houses may have answered it" };
        const top = titles.filter((t, i) => i < 3 && (i === 0 || t.cover >= 0.4));
        const pages = await Promise.all(top.map((t) => fatwas.open(t.id).catch(() => null)));
        const shown = pages.filter((f): f is Fatwa => f !== null);
        const others = titles.filter((t) => !shown.some((f) => f.id === t.id));
        return {
          about: query, trouble: shown.length ? undefined : "the house's pages did not open",
          output: [shown.map((f) => this.showFatwa(f, 1_100)).join("\n\n") || "the pages did not open just now", others.length ? `Other titles, to open by id if they fit better:\n${others.map((t) => `[${t.id}] ${t.title}`).join("\n")}` : ""].filter(Boolean).join("\n\n"),
        };
      }
      case "search_books": {
        const phrases = (Array.isArray(input.phrases) ? input.phrases : [input.phrases]).map((p) => String(p ?? "").trim()).filter(Boolean).slice(0, 4);
        const shelf = String(input.shelf ?? "any"), about = phrases.join("؛ ");
        if (!phrases.length) return { about, output: "phrases is empty" };
        if (this.narrow && shelf !== "fatwas" && shelf !== "tafsir") return { about, output: "These books are not opened for a question about who is a Muslim, or about groups among Muslims. Use search_fatwas, search_quran, search_hadith, or the shelf fatwas." };
        if (shelf === "four_schools") {
          const all = await shamela.schools(phrases);
          for (const s of all) if (s.school === COMPARED) for (const p of s.passages) this.compared.add(p.page.id);
          const lost = all.filter((s) => s.missing);
          return { about: `${about} (المذاهب الأربعة)`, trouble: lost.length === all.length ? lost[0]!.missing : undefined, output: all.map((s) => `## ${s.school}\n${s.passages.map((p) => this.showPassage(p)).join("\n\n") || (s.missing ? "the library was busy: ask again for this school alone" : "nothing found")}`).join("\n\n") };
        }
        try {
          // One school's own books, and once in a talk what the works that compare the schools say of the matter.
          const beside = shelf in SCHOOLS && !this.compared.size ? shamela.find(phrases, { shelf: "fiqh", most: 2, size: 760 }).catch(() => []) : Promise.resolve([]);
          const [list, others] = await Promise.all([shamela.find(phrases, { shelf: shelf in SHELVES ? shelf : "any", author: input.author ? String(input.author) : undefined, book: input.book ? String(input.book) : undefined }), beside]);
          for (const p of [...others, ...(shelf === "fiqh" ? list : [])]) this.compared.add(p.page.id);
          return { about: `${about} (${input.book ?? input.author ?? SHELVES[shelf]?.name ?? "المكتبة"})`, output: [list.length ? list.map((p) => this.showPassage(p)).join("\n\n") : "nothing found", ...(others.length ? [`## ${COMPARED}\n${others.map((p) => this.showPassage(p)).join("\n\n")}`] : [])].join("\n\n") };
        } catch (e) {
          return { about, trouble: (e as Error).message, output: "al-Shamela did not answer just now. Use the other sources, or say that this was not checked." };
        }
      }
      case "check_text": {
        const saying = String(input.text ?? "").slice(0, 900);
        const [near, graded] = await Promise.all([library.compare(saying, 4), shamela.find([clip(saying, 110)], { shelf: "hadith_graded", most: 6, size: 430 }).catch(() => null)]);
        this.looked.push(saying);
        const held = await checkSaying(library, saying), first = held.items[0]?.id;
        // Where the same hadith is in al-Bukhari or Muslim, that is the first thing to know of it.
        const main = held.items.find((i): i is Hadith => i.kind === "hadith"), sahih = main && !/^(?:bukhari|muslim):/.test(main.id) ? main.also.find((a) => /^(?:bukhari|muslim):/.test(a.id)) : undefined;
        const higher = sahih ? (await library.get(sahih.id)).filter((i): i is Hadith => i.kind === "hadith").slice(0, 1) : [];
        const show = (item: Ayah | Hadith) => (item.kind === "verse" ? this.showVerse(item) : this.showHadith(item, saying));
        const lines = [...higher.map((h) => `the same hadith in the two Sahihs: ${show(h)}`), ...(held.items.length ? [`${toldOf(held)}\n${held.items.slice(0, 3).map(show).join("\n\n")}`] : ["no text has these words as they stand. That alone does not prove it false: look at what the graders say, and if they say nothing either, it was not found."]), ...near.filter((c) => c.share >= 0.55 && c.item.id !== first).slice(0, 3).map((c) => `has ${Math.round(c.share * 100)}% of its words: ${show(c.item)}`)];
        return {
          about: clip(saying, 90), trouble: graded ? undefined : "al-Shamela did not answer",
          output: [`In the Quran and the nine books of hadith:\n${lines.join("\n\n")}`, `In the books that grade sayings:\n${graded ? graded.map((p) => this.showPassage(p)).join("\n\n") || "nothing found" : "al-Shamela did not answer just now"}`].join("\n\n"),
        };
      }
      case "open": {
        const ids = (Array.isArray(input.ids) ? input.ids : [input.ids]).map((i) => String(i ?? "").trim()).filter(Boolean).slice(0, 6);
        const parts = await Promise.all(ids.map((id) => this.openOne(id).catch(() => `[${id}] did not open just now`)));
        return { about: ids.join("، "), output: parts.join("\n\n") || "ids is empty" };
      }
      case "calculate": {
        const money = input.what === "zakat" && (input.kind ?? "money") === "money" && !Number(input.gram);
        const sum = calculate(input, today, money ? await this.desk.prices?.gram21(String(input.currency ?? "")) : null), id = `calc:${this.sums.push(sum)}`;
        for (const b of sum.basis) if (!this.opened.has(b)) await this.openOne(b).catch(() => null);
        this.put({ id, kind: "sum", name: "حاسبة أثر", text: JSON.stringify(sum), more: "" }, { kind: "sum", id, name: "حاسبة أثر", sum });
        return { about: String(input.what ?? ""), output: `[${id}] ${JSON.stringify(sum)}${sum.basis.length ? `\nThe texts it rests on are open: ${sum.basis.filter((b) => this.opened.has(b)).join(", ")}` : ""}` };
      }
      default: throw new Error(`there is no tool called ${name}`);
    }
  }

  private async openOne(id: string): Promise<string> {
    const { library, shamela, fatwas } = this.desk;
    if (id.startsWith("sh:")) {
      const p = await shamela.open(id);
      if (!p) return `[${id}] is not a page of the library`;
      this.page(p);
      return `[${p.id}] ${p.name}${p.author ? ` — ${p.author}` : ""}\n${clip(p.text, 6_000)}\n(the page before: ${p.previous ?? "none"}, after: ${p.next ?? "none"})`;
    }
    if (/^[a-z]+:\d+$/.test(id) && !library.has(id) && !library.has(`${id}/1`)) {
      const f = await fatwas.open(id);
      return f ? this.showFatwa(f, 7_000) : `[${id}] is not in the books`;
    }
    const texts = await library.get(id);
    if (!texts.length) return `[${id}] is not in the books`;
    const parts = texts.map((x) => {
      if (x.kind === "verse") return this.showVerse(x, texts.length > 3 ? 320 : 1_600);
      this.hadith(x);
      const e = x.explanation;
      return `[${x.id}] ${x.name} | ${x.grade}${x.also.length ? ` | also: ${x.also.map((a) => `${a.name} (${a.id})`).join("، ")}` : ""}\n${clip(x.text, 5_000)}${e ? `\nالشرح (موسوعة الأحاديث النبوية): ${clip(e.text, 1_300)}\nمن فوائده: ${clip(e.lessons.join(" • "), 900)}` : ""}`;
    });
    // «112»: the surah as a whole can be named too.
    if (/^\d{1,3}(?::\d+-\d+)?$/.test(id) && texts.every((x) => x.kind === "verse")) {
      const list = texts as Ayah[], first = list[0]!;
      const name = /^\d+$/.test(id) ? `سورة ${SURAHS[first.surah - 1]}` : `سورة ${SURAHS[first.surah - 1]}، الآيات ${first.name.split("الآية ")[1]}-${list.at(-1)!.name.split("الآية ")[1]}`;
      this.put({ id, kind: "verse", name, text: list.map((a) => a.text).join(" ۝ "), more: `التفسير الميسر: ${list.map((a) => a.tafsir).join(" ")}` }, { ...first, id, name, text: list.map((a) => a.text).join(" ۝ "), tafsir: list.map((a) => a.tafsir).join(" ") });
    }
    return parts.join("\n\n");
  }
  /** Opens again what an earlier answer in this talk stood on, so that a follow-up can lean on it. */
  async reopen(ids: string[]): Promise<void> { await Promise.all([...new Set(ids)].slice(0, 12).map((id) => this.openOne(id).catch(() => null))); }
}
/** The comparison, word by word, as the model is told of it. */
function toldOf(f: Finding): string {
  const odd = f.words.filter((w) => w.odd).map((w) => w.text).join(" "), lost = (f.lost ?? []).map((l) => (l.where === "before" ? `«${l.words}» stands right before these words in the book, and the saying leaves it out` : l.where === "inside" ? `the saying leaves out «${l.words}» from the middle` : `the book goes on, and the sentence is not over: «${l.words}»`));
  const h = f.items[0]?.kind === "hadith" ? f.items[0] : null, whose = h && speakerOf(h) === "companion" ? "its graders call it mawquf: a companion's words, not the Prophet's" : h && speakerOf(h) === "follower" ? "its graders call it maqtu: the words of one who came after the companions" : f.whose === "unclear" ? "nothing before these words names the Prophet: see who says them" : "";
  const how = { verse: f.beside ? `an ayah, but these words are not in it: «${odd}»` : "an ayah, word for word", misquoted: `close to this ayah, but not as the mushaf has it${odd ? `: «${odd}» is not there` : ""}`, "not a verse": "", whole: "this hadith has all of its words", close: odd ? `close to this hadith, but «${odd}» is not in it` : "this hadith has its words", part: `part of it is this hadith; «${odd}» is not in it`, none: "" }[f.found];
  return [how, ...lost, whose, f.standing === "differ" ? "scholars differ over it" : ""].filter(Boolean).join("; ") + ":";
}
export { COMPARED, MUFTIS, SCHOOLS };
