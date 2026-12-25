/**
 * «المكتبة الشاملة»: the tafsirs, each school's own books, the seerah, the
 * books that grade hadith, and the fatwas of the great scholars, by volume and
 * printed page.
 *
 * Read through the library's own public service for AI assistants
 * (https://shamela.ws/mcp-guide/, terms of 19 September 2026: free, read only,
 * for lawful research, reading and citation). Its rules are kept here: a page
 * is opened before it can be cited, only short passages are shown with a link
 * to the page, no more than two questions go at a time, and nothing about the
 * person is ever sent, only words to look for.
 */
import { COMMON, fold, stem } from "./words.ts";
import { tidy } from "./texts.ts";

export type Page = {
  kind: "book"; id: string; name: string; book: string; author: string;
  /** Volume and page as printed: «٢/ ٢٦٨» or «ص ١٠». */
  place: string; url: string; text: string;
  /** Which school's shelf it stands on, when that was asked. */
  school?: string;
  /** The part of it that answered the search: it is shown first, and the whole page on a touch. */
  part?: string;
  previous?: string; next?: string;
};
/** A page and the part of it that answers the search. */
export type Passage = { page: Page; part: string; cover: number };

/**
 * The shelves. Where `books` are named, those standard works are searched and
 * no others, so that a school speaks only from its own relied-upon books; the
 * wider library is asked when they have nothing. Numbers are the library's own.
 */
export const SHELVES: Record<string, { name: string; ids: number[]; books?: number[] }> = {
  // الطبري، ابن كثير، القرطبي، السعدي، البغوي، ابن عاشور، أسباب النزول
  tafsir: { name: "التفسير", ids: [3], books: [7798, 8473, 20855, 42, 41, 9776, 11314, 11547] },
  // المقاصد الحسنة، كشف الخفاء، السلسلتان، ضعيف الجامع وصحيحه، الموضوعات، الفوائد المجموعة، التلخيص الحبير، الإرواء، الدرر المنتثرة، تذكرة الموضوعات، المصنوع
  hadith_graded: { name: "كتب الحكم على الأحاديث", ids: [8, 9], books: [1266, 856, 12762, 9442, 1663, 10757, 882, 2671, 123608, 22592, 21542, 12738, 6064] },
  // سيرة ابن هشام، زاد المعاد، البداية والنهاية، الرحيق المختوم، السير، الروض الأنف
  seerah: { name: "السيرة النبوية", ids: [24], books: [23833, 197, 4445, 9820, 10906, 1514] },
  // البدائع، الهداية، المبسوط، حاشية ابن عابدين، البناية، تبيين الحقائق، الاختيار، فتح القدير
  hanafi: { name: "الفقه الحنفي", ids: [14], books: [8183, 11820, 5423, 21613, 427, 23023, 1066, 21744] },
  // المدونة، بداية المجتهد، الكافي، مواهب الجليل، حاشية الدسوقي، الذخيرة، الفواكه الدواني، القوانين الفقهية
  maliki: { name: "الفقه المالكي", ids: [15], books: [587, 21739, 7367, 569, 21604, 1717, 21589, 6193] },
  // المجموع، الروضة، مغني المحتاج، المهذب، نهاية المحتاج، الحاوي، تحفة المحتاج، الأم
  shafii: { name: "الفقه الشافعي", ids: [16], books: [2186, 499, 11444, 11813, 3565, 6157, 9059, 1655] },
  // المغني، كشاف القناع، الإنصاف، حاشية الروض المربع، شرح المنتهى، الكافي، الشرح الكبير
  hanbali: { name: "الفقه الحنبلي", ids: [17], books: [6910, 21642, 19228, 12216, 776, 21731, 19188] },
  // الموسوعة الفقهية الكويتية، الفقه الإسلامي وأدلته، الفقه على المذاهب الأربعة، موسوعة الفقه على المذاهب الأربعة، بداية المجتهد
  fiqh: { name: "الفقه المقارن", ids: [18, 19], books: [11430, 384, 9849, 30065, 21739] },
  // اللجنة الدائمة، ابن باز، ابن عثيمين، دار الإفتاء المصرية، الشبكة الإسلامية
  fatwas: { name: "الفتاوى", ids: [22], books: [21772, 8381, 21537, 12293, 107, 2300, 432, 27107] },
  // مجموع فتاوى ومقالات متنوعة، فتاوى نور على الدرب
  ibn_baz: { name: "فتاوى ابن باز", ids: [22], books: [21537, 107] },
  // مجموع فتاوى ورسائل، فتاوى نور على الدرب، الشرح الممتع، لقاء الباب المفتوح، فقه العبادات
  ibn_uthaymeen: { name: "فتاوى ابن عثيمين", ids: [22], books: [12293, 2300, 10649, 7687, 21823] },
  // شرح النووي على مسلم، شرح رياض الصالحين لابن عثيمين، تطريز رياض الصالحين
  hadith_explained: { name: "شروح الحديث", ids: [7], books: [1711, 9260, 21543] },
  history: { name: "التاريخ والتراجم", ids: [25, 26] },
  inheritance: { name: "الفرائض والوصايا", ids: [21] },
  creed: { name: "العقيدة", ids: [1] },
  // الأذكار ورياض الصالحين للنووي
  manners: { name: "الرقائق والآداب والأذكار", ids: [23], books: [10639, 2348] },
  language: { name: "اللغة والغريب", ids: [29, 30] },
  any: { name: "المكتبة كلها", ids: [] },
};
export const SCHOOLS = { hanafi: "الحنفية", maliki: "المالكية", shafii: "الشافعية", hanbali: "الحنابلة" } as const;

/** Two muftis whose fatwas people ask for by name, beside those of Dar al-Ifta. Each speaks from his own books alone. */
export const MUFTIS = { ibn_baz: "ابن باز", ibn_uthaymeen: "ابن عثيمين" } as const;
/** A standard work belongs to its school however it was come by. */
const SCHOOL_OF = new Map(Object.entries(SCHOOLS).flatMap(([shelf, school]) => (SHELVES[shelf]!.books ?? []).map((book) => [book, school] as const)));
export const COMPARED = "كتب الفقه المقارن (تجمع المذاهب)";

type Source = { book_id: number; page_id: number; text: string; citation?: { markdown?: string }; navigation?: { previous_page_id?: number; next_page_id?: number } };
type Row = { book_id: number; page_id: number; title: string; author?: string; preview?: string; citation?: { markdown?: string } };
type Answer = { results?: Row[]; error?: string; message?: string; evidence?: { sources?: Source[] }; layers?: Array<{ key: string; results: Row[] }>; pages?: Source[] } & Partial<Source>;

const SERVICE = "https://mcp.shamela.ws";
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
/** The numbers of an edition's footnotes, «(١)», are not part of the author's words. */
const clean = (text: string) => tidy(String(text).replace(/\s?\([٠-٩0-9]{1,2}\)/g, ""));

export class Busy extends Error {}

export class Shamela {
  private readonly fetcher: typeof fetch;
  private readonly pause: number;
  private running = 0;
  private readonly line: Array<() => void> = [];
  private readonly answers = new Map<string, Promise<Answer>>();
  private readonly pages = new Map<string, Page>();

  constructor(options: { fetcher?: typeof fetch; pause?: number } = {}) {
    this.fetcher = options.fetcher ?? ((...a) => fetch(...a));
    this.pause = options.pause ?? 450;
  }

  /** Two at a time, as the service can take, and a busy answer is asked again a little later. */
  private async ask(tool: string, input: Record<string, unknown>): Promise<Answer> {
    const key = `${tool} ${JSON.stringify(input)}`;
    const old = this.answers.get(key);
    if (old) return old;
    const answer = (async () => {
      if (this.running >= 2) await new Promise<void>((go) => this.line.push(go));
      this.running++;
      try {
        for (let n = 1; ; n++) {
          const res = await this.fetcher(SERVICE, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
            body: JSON.stringify({ jsonrpc: "2.0", id: n, method: "tools/call", params: { name: tool, arguments: input } }),
            signal: AbortSignal.timeout(9_000),
          });
          const text = await res.text();
          const data = text.trimStart().startsWith("{") ? text : text.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
          const out = (res.ok ? JSON.parse(data)?.result?.structuredContent : null) as Answer | null;
          if (out && !out.error) return out;
          const busy = res.status === 429 || res.status >= 500 || out?.error === "busy";
          if (!busy || n >= 4) throw busy ? new Busy("the library is busy") : new Error(`the library did not answer (${out?.error ?? res.status})`);
          await wait(this.pause * n);
        }
      } finally {
        this.running--;
        this.line.shift()?.();
      }
    })();
    this.answers.set(key, answer);
    answer.catch(() => this.answers.delete(key));
    if (this.answers.size > 80) this.answers.delete(this.answers.keys().next().value!);
    return answer;
  }

  private keep(s: Source, author = "", school?: string, title?: string): Page {
    const id = `sh:${s.book_id}/${s.page_id}`;
    const old = this.pages.get(id);
    const cited = /^\[(.*?)(?:\s*\(([^()]*)\))?\]\((https:\/\/shamela\.ws\/[^)]*)\)/.exec(s.citation?.markdown ?? "");
    const book = cited?.[1] || title || old?.book || "كتاب في المكتبة الشاملة", place = cited?.[2]?.trim() || old?.place || "";
    const page: Page = {
      kind: "book", id, book, author: author || old?.author || "", place, name: `${book}${place ? ` (${place})` : ""}`,
      url: cited?.[3] || `https://shamela.ws/book/${s.book_id}/${s.page_id}`, text: clean(s.text), school: school ?? old?.school ?? SCHOOL_OF.get(s.book_id),
      previous: s.navigation?.previous_page_id ? `sh:${s.book_id}/${s.navigation.previous_page_id}` : undefined,
      next: s.navigation?.next_page_id ? `sh:${s.book_id}/${s.navigation.next_page_id}` : undefined,
    };
    this.pages.set(id, page);
    if (this.pages.size > 400) this.pages.delete(this.pages.keys().next().value!);
    return page;
  }

  /**
   * Passages for some short Arabic phrases, from one shelf, the closest first.
   * Every book is judged by its best passage; a passage that states a ruling
   * comes before one that only tells a story around the same words.
   */
  async find(phrases: string[], options: { shelf?: string; author?: string; book?: string; most?: number; size?: number } = {}): Promise<Passage[]> {
    const { shelf = "any", author, book, most = 5, size = 620 } = options;
    const keywords = phrases.map((p) => fold(p).slice(0, 160)).filter(Boolean).slice(0, 4);
    if (!keywords.length) return [];
    const one = Boolean(author || book), books = one ? undefined : SHELVES[shelf]?.books, difficulty = keywords.length > 2 ? "medium" : "easy";
    if (books) {
      const strict = await this.ask("shamela_find_scoped", { ...(keywords.length > 1 ? { queries: keywords } : { query: keywords[0] }), book_ids: books, difficulty, limit: 12 });
      const found = await this.choose(strict, keywords, { most, size, books, school: shelf in SCHOOLS ? SCHOOLS[shelf as keyof typeof SCHOOLS] : undefined });
      // A school's view, or a mufti's, is taken from its own books or not at all.
      if (found.length >= 2 || shelf in SCHOOLS || shelf in MUFTIS) return found;
    }
    const wide = await this.ask("shamela_find", {
      keywords, difficulty,
      ...(SHELVES[shelf]?.ids.length && !one ? { category_ids: SHELVES[shelf]!.ids } : {}),
      ...(author ? { author_queries: [author.slice(0, 120)] } : {}), ...(book ? { book_queries: [book.slice(0, 160)] } : {}),
    });
    return this.choose(wide, keywords, { most, size, author, book });
  }

  /** The best passages of what a search brought. */
  private async choose(answer: Answer, keywords: string[], options: { most: number; size: number; author?: string; book?: string; books?: number[]; school?: string }): Promise<Passage[]> {
    const { most, size, author, book, books, school } = options, one = Boolean(author || book);
    const rows = [...(answer.results ?? []).map((r) => ({ ...r, main: true })), ...(answer.layers ?? []).flatMap((l) => l.results.map((r) => ({ ...r, main: l.key === "main" })))].filter((r) => !books || books.includes(r.book_id));
    const by = new Map(rows.map((r) => [r.book_id, r]));
    const wanted = (b: number) => !one || [author, book].every((w) => !w || shares(`${by.get(b)?.title ?? ""} ${by.get(b)?.author ?? ""}`, w));
    const place = (book_id: number, page_id: number, text: string, opened: boolean) => {
      const c = cut(text, keywords, size), rules = RULING.test(` ${fold(c.part)} `);
      return { book_id, page_id, opened, cover: c.cover, worth: c.cover + (c.close ? 0.12 : 0) + (rules ? 0.12 : 0) + (by.get(book_id)?.main ? 0.04 : 0) + (opened ? 0.1 : 0) + (wanted(book_id) ? (one ? 1 : 0) : 0) };
    };
    const sources = new Map((answer.evidence?.sources ?? []).filter((x) => !books || books.includes(x.book_id)).map((x) => [`${x.book_id}/${x.page_id}`, x]));
    const places = [
      ...[...sources.values()].map((x) => place(x.book_id, x.page_id, clean(x.text), true)),
      // A preview only points the way: the page itself is opened before it can be used.
      ...rows.filter((r) => r.preview && !sources.has(`${r.book_id}/${r.page_id}`)).map((r) => place(r.book_id, r.page_id, clean(r.preview!), false)),
    ].sort((x, y) => y.worth - x.worth);
    const best = places.filter((p, i) => p.cover >= 0.5 && places.findIndex((q) => q.book_id === p.book_id) === i), more = one ? places.filter((p) => !best.includes(p) && p.cover >= 0.5) : [];
    const chosen = (best.length ? [...best, ...more].sort((x, y) => y.worth - x.worth) : places.slice(0, 2)).slice(0, most);
    const ahead = chosen.filter((p) => !p.opened);
    if (ahead.length) {
      const pages = await this.ask("shamela_open_many", { pages: ahead.map(({ book_id, page_id }) => ({ book_id, page_id })), max_total_chars: 30_000 }).catch(() => null);
      for (const x of pages?.pages ?? pages?.evidence?.sources ?? []) if (x?.text) sources.set(`${x.book_id}/${x.page_id}`, x);
    }
    return chosen.flatMap((p) => {
      const source = sources.get(`${p.book_id}/${p.page_id}`);
      if (!source) return [];
      const page = this.keep(source, by.get(p.book_id)?.author, school, by.get(p.book_id)?.title), { part, cover } = cut(page.text, keywords, size);
      return [{ page, part, cover }];
    });
  }

  /** What each of the four schools says in its own books, side by side, and what the works that compare them say. */
  async schools(phrases: string[], each = 2): Promise<Array<{ school: string; passages: Passage[]; missing?: string }>> {
    return Promise.all([...Object.entries(SCHOOLS), ["fiqh", COMPARED] as const].map(async ([shelf, school]) => {
      try { return { school, passages: shelf === "fiqh" ? await this.compared(phrases) : await this.find(phrases, { shelf, most: each, size: 480 }) }; } catch (e) { return { school, passages: [], missing: (e as Error).message }; }
    }));
  }

  /**
   * What the works that compare the schools say of a matter. They give the
   * schools one after another, and often over the turn of a page: the part
   * that names the most of them is taken, from the page that was found or the
   * one beside it.
   */
  async compared(phrases: string[], most = 3): Promise<Passage[]> {
    const found = await this.find(phrases, { shelf: "fiqh", most: 4, size: 760 }), all = found.map((p) => ({ ...p, ...cutSchools(p.page.text, phrases, 1_400) }));
    const thin = all.filter((p) => p.named < 3).slice(0, 2), beside = [...new Set(thin.flatMap((p) => [p.page.previous, p.page.next]))].filter((id): id is string => Boolean(id) && !found.some((f) => f.page.id === id));
    const near = await Promise.all(beside.map((id) => this.open(id).catch(() => null)));
    for (const page of near) if (page) { const c = cutSchools(page.text, phrases, 1_400); if (c.named >= 3 && c.cover >= 0.5) all.push({ page, ...c }); }
    return all.sort((a, b) => b.named - a.named || b.cover - a.cover).slice(0, most).map(({ page, part, cover }) => ({ page, part, cover }));
  }

  /**
   * What two muftis answered, each in his own books. A page of theirs holds a
   * question and its answer: the part that is shown goes on to the answer,
   * and on to the next page where the answer stands there.
   */
  async muftis(phrases: string[], each = 2): Promise<Array<{ who: string; passages: Passage[]; missing?: string }>> {
    return Promise.all(Object.entries(MUFTIS).map(async ([shelf, who]) => {
      try {
        const found = await this.find(phrases, { shelf, most: each, size: 700 });
        const whole = await Promise.all(found.map(async (p): Promise<Passage[]> => {
          const { part, answered } = cutAnswer(p.page.text, phrases, 900), mine = { ...p, part };
          if (answered || !p.page.next) return [mine];
          const next = await this.open(p.page.next).catch(() => null);
          return next ? [mine, { page: next, part: next.text.length > 900 ? `${next.text.slice(0, 900).replace(/\s+\S*$/, "")} …` : next.text, cover: p.cover }] : [mine];
        }));
        return { who, passages: whole.flat() };
      } catch (e) { return { who, passages: [], missing: (e as Error).message }; }
    }));
  }

  /** One page in full. A page that was read a moment ago is not asked for again. */
  async open(id: string): Promise<Page | null> {
    const m = /^sh:(\d+)\/(\d+)$/.exec(id);
    if (!m) return null;
    const old = this.pages.get(id);
    if (old) return old;
    const s = await this.ask("shamela_open", { book_id: Number(m[1]), page_id: Number(m[2]), max_chars: 9_000 });
    return s.text ? this.keep(s as Source) : null;
  }
  known(id: string): Page | undefined { return this.pages.get(id); }
}

/** Words with which a book of fiqh states a ruling. */
const RULING = / (?:مساله|عندنا|مذهبنا|اصحابنا|مذهب|يستحب|مستحب|سنه|يسن|مسنون|فضيله|واجب|يجب|يجوز|لا يجوز|يكره|مكروه|يحرم|حرام|ينقض|لا ينقض|يبطل|لا يبطل|يصح|لا يصح|المشهور|الصحيح|الاظهر|المعتمد|الاصح|خلافا|وقال|وبه قال) /;
const shares = (text: string, want: string) => { const there = new Set(fold(text).split(" ").map(stem)); return fold(want).split(" ").map(stem).filter((w) => w.length > 2).every((w) => there.has(w)); };

type Spot = { at: number; cover: number; slack: number };
/** Where one phrase's words stand closest together in a page, and how many of them are there. */
function spot(folded: string[], phrase: string): Spot | null {
  // «ولا» and «لا» are written apart or joined: only the words that carry the meaning are looked for.
  const said = fold(phrase).split(" ").filter((w) => w.length > 1), telling = said.filter((w) => !COMMON.has(w)), want = [...new Set((telling.length > 1 ? telling : said).map(stem))];
  if (!want.length) return null;
  const places = want.map((w) => folded.flatMap((f, i) => (f === w ? [i] : [])));
  let best: Spot | null = null;
  for (const i of new Set(places.flat())) {
    const ends = places.map((p) => p.find((x) => x >= i && x < i + 26)).filter((x) => x !== undefined);
    const cover = ends.length / want.length, slack = Math.max(...ends) - i - want.length;
    if (!best || cover > best.cover || (cover === best.cover && slack < best.slack)) best = { at: i, cover, slack };
  }
  return best;
}

const NAMED = [/^(?:و|ف|ب|ل|ك)?(?:ال|لل)?(?:حنفيه|حنفيين|احناف)$/, /^(?:و|ف|ب|ل|ك)?(?:ال|لل)?(?:مالكيه|مالك|مالكيين)$/, /^(?:و|ف|ب|ل|ك)?(?:ال|لل)?(?:شافعيه|شافعي|شافعيين)$/, /^(?:و|ف|ب|ل|ك)?(?:ال|لل)?(?:حنابله|احمد|حنبليه)$/];
/** The part of a page around a matter that names the most schools: «ذهب المالكية والشافعية والحنابلة إلى …، وذهب الحنفية إلى …». */
export function cutSchools(text: string, phrases: string[], size: number): { part: string; cover: number; named: number } {
  const words = text.split(" "), folded = words.map((w) => fold(w)), stems = folded.map(stem);
  const spots = phrases.map((p) => spot(stems, p)).filter((x): x is Spot => x !== null).sort((x, y) => y.cover - x.cover || x.slack - y.slack || x.at - y.at), best = spots[0], cover = best?.cover ?? 0;
  const of = folded.map((w, i) => { const k = NAMED.findIndex((r) => r.test(w)); return k >= 0 ? k : w === "حنيفه" && /^(?:و|ف|ل|ب|ك)?اب[ويا]$/.test(folded[i - 1] ?? "") ? 0 : -1; }), count = (from: number, to: number) => new Set(of.slice(from, to).filter((k) => k >= 0)).size;
  if (text.length <= size) return { part: text, cover, named: count(0, words.length) };
  const at = best?.at ?? 0, long = (from: number) => { let n = 0, i = from; while (i < words.length && n < size) n += words[i++]!.length + 1; return i; };
  // Windows that begin where a sentence does, before the words that were looked for, and still reach them.
  let from = 0, to = long(0), named = -1;
  for (let i = Math.max(0, at - 160); i <= at; i++) { if (i && !/[.؟!:؛\n]$/.test(words[i - 1] ?? "") && i !== at) continue; const end = long(i); if (end <= at + 4) continue; const n = count(i, end); if (n >= named) { from = i; to = end; named = n; } }
  return { part: `${from ? "… " : ""}${words.slice(from, to).join(" ")}${to < words.length ? " …" : ""}`, cover, named: Math.max(0, named) };
}

/** Where the answer begins on a page of questions and answers: «ج:», «الجواب», «فأجاب رحمه الله». */
const ANSWER = /^(?:ج|ج\d*|الجواب|جواب|فاجاب|اجاب|واجاب)$/;
/** The part of a mufti's page: the question, and then his answer, however long the question is. `answered`: an answer stands on this page. */
export function cutAnswer(text: string, phrases: string[], size: number): { part: string; answered: boolean } {
  const words = text.split(" "), folded = words.map((w) => fold(w)), stems = folded.map(stem);
  const best = phrases.map((p) => spot(stems, p)).filter((x): x is Spot => x !== null).sort((x, y) => y.cover - x.cover || x.slack - y.slack || x.at - y.at)[0];
  const at = best?.at ?? 0, asks = folded.findIndex((w, i) => i >= Math.max(0, at - 2) && ANSWER.test(w)), before = folded.slice(0, at).some((w) => ANSWER.test(w)), rest = words.slice(at).join(" ").length;
  // The phrase may stand in the answer itself, after the question was asked. A talk that was written down has no such mark: enough words after the question are its answer.
  const answered = asks >= 0 ? words.slice(asks).join(" ").length > 60 : before || rest > 420;
  if (text.length <= size) return { part: text, answered };
  if (asks >= 0 && words.slice(at, asks).join(" ").length > size * 0.35) {
    const from = Math.max(0, at - 6), head = words.slice(from, from + 34).join(" "), room = size - head.length; let to = asks, n = 0;
    while (to < words.length && n < room) n += words[to++]!.length + 1;
    return { part: `${from ? "… " : ""}${head} … ${words.slice(asks, to).join(" ")}${to < words.length ? " …" : ""}`, answered };
  }
  return { part: cut(text, phrases, size).part, answered };
}

/**
 * The part of a page that answers a search, how much of a phrase is there, and
 * whether its words stand side by side. When two phrases are met in two far
 * places, both are shown: a school's own ruling may stand lines away from what
 * it says of the others.
 */
export function cut(text: string, phrases: string[], size: number): { part: string; cover: number; close: boolean } {
  const words = text.split(" "), folded = words.map((w) => stem(fold(w)));
  const spots = phrases.map((p) => spot(folded, p)).filter((x): x is Spot => x !== null).sort((x, y) => y.cover - x.cover || x.slack - y.slack || x.at - y.at);
  const best = spots[0], cover = best?.cover ?? 0, close = cover >= 0.99 && best!.slack <= 2;
  if (text.length <= size) return { part: text, cover, close };
  const window = (at: number, room: number): [number, number] => {
    // Begin at the start of the sentence or line the words are in, when it is near.
    let from = Math.max(0, at - 6);
    for (let i = at; i > Math.max(0, at - 28); i--) if (/[.؟!:؛]$/.test(words[i - 1] ?? "")) { from = i; break; }
    let to = from, n = 0;
    while (to < words.length && n < room) n += words[to++]!.length + 1;
    while (from > 0 && n < room * 0.6) n += words[--from]!.length + 1;
    return [from, to];
  };
  const first = window(best?.at ?? 0, size), other = spots.slice(1).find((x) => x.cover >= 0.99 && (x.at < first[0] || x.at + 4 >= first[1]));
  const parts = (other ? [window(best!.at, size * 0.55), window(other.at, size * 0.45)] : [first]).sort((x, y) => x[0] - y[0]);
  if (parts.length === 2 && parts[1]![0] <= parts[0]![1]) parts.splice(0, 2, [parts[0]![0], Math.max(parts[0]![1], parts[1]![1])]);
  return { part: `${parts[0]![0] ? "… " : ""}${parts.map(([from, to]) => words.slice(from, to).join(" ")).join(" … ")}${parts.at(-1)![1] < words.length ? " …" : ""}`, cover, close };
}
