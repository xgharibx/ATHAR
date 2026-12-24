/**
 * The app's own books: the Quran with al-Muyassar, 36,064 hadith with the
 * scholars' rulings, and the explanations of 1,631 hadith.
 *
 * Searching happens in memory over the index (pack.ts). The texts themselves
 * are read from the app's published files, only for what a search brings up,
 * and are never changed. `read` says where those files are: a folder here,
 * www.athark.org on the server, the app's own files on a phone.
 */
import { Finder, numbersOf, type Pack, readPack } from "./pack.ts";
import { arabicDigits, BOOK_KEYS, BOOKS, GRADERS, plainAyah, SURAHS, tidy } from "./texts.ts";
import { chainOf, fold, stem, stems } from "./words.ts";

export type Ruling = { scholar: string; ruling: string };
export type Hadith = {
  kind: "hadith"; id: string; book: string; number: string; name: string; chapter?: string; text: string;
  /** Al-Bukhari and Muslim are sound as books; elsewhere each scholar's own words. */
  grade: string; rulings: Ruling[];
  /** The word of the text where the chain of narrators ends. */
  begin: number;
  /** Where else the same hadith is, strongest first. */
  also: Array<{ id: string; name: string }>;
  explanation?: { id: string; text: string; lessons: string[]; words: Array<{ word: string; meaning: string }> };
};
export type Ayah = { kind: "verse"; id: string; surah: number; ayah: number; name: string; text: string; tafsir: string };
export type Found<T> = { item: T; score: number; cover: number };
export type Reader = (file: string) => Promise<Uint8Array>;

type Row = { n: number | string; t: string; ti?: string; r?: string; a?: number; gr?: Array<[number, string]> };
type Explanation = { id: string; title: string; explanation: string; hints?: string[]; words_meanings?: Array<{ word: string; meaning: string }> };

const KEEP = 24;

export class Library {
  private readonly pack: Pack;
  private readonly read: Reader;
  private readonly number: Map<string, number>;
  private readonly finders = new Map<string, Finder>();
  private readonly files = new Map<string, Promise<unknown>>();
  private readonly byId = new Map<string, number>();
  private readonly refs: string[];
  private members: Map<number, number[]> | null = null;
  private ayahs: Promise<Ayah[]> | null = null;
  private titles: string[] | null = null;

  constructor(pack: Pack, read: Reader) {
    this.pack = pack;
    this.read = read;
    this.number = numbersOf(pack);
    const { n, book, refs } = pack.tables;
    this.refs = new TextDecoder().decode(refs as Uint8Array).split("\n").map((r, i) => r || String(n![i]));
    this.refs.forEach((r, i) => { const id = `${BOOK_KEYS[book![i]!]}:${r}`; if (!this.byId.has(id)) this.byId.set(id, i); });
  }

  /** How much is in it: numbers of hadith, ayahs, explanations and fatwas. */
  get notes(): Record<string, unknown> { return this.pack.notes; }

  /** Opens the library: its index first, unpacked on the way in. */
  static async open(read: Reader, file = "ask/library.bin"): Promise<Library> {
    let bytes = await read(file);
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = new Uint8Array(await new Response(new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    return new Library(readPack(bytes), read);
  }

  private finder(shelf: string): Finder {
    let f = this.finders.get(shelf);
    if (!f) this.finders.set(shelf, (f = new Finder(this.pack.shelves[shelf]!, this.number, this.pack.dictionary.length)));
    return f;
  }

  /** A published file, read once and kept while it is among the last few. */
  private file<T>(name: string): Promise<T> {
    let file = this.files.get(name);
    if (file) this.files.delete(name);
    else {
      file = this.read(name).then((b) => JSON.parse(new TextDecoder().decode(b)));
      file.catch(() => this.files.delete(name));
    }
    this.files.set(name, file);
    if (this.files.size > KEEP) this.files.delete(this.files.keys().next().value!);
    return file as Promise<T>;
  }

  // ---- hadith

  private group(i: number): number[] {
    if (!this.members) {
      this.members = new Map();
      const { group, strength } = this.pack.tables;
      group!.forEach((g, h) => { const list = this.members!.get(g); if (list) list.push(h); else this.members!.set(g, [h]); });
      for (const list of this.members.values()) list.sort((a, b) => strength![b]! - strength![a]! || a - b);
    }
    return this.members.get(this.pack.tables.group![i]!)!;
  }
  /** How full a version is, up to a point: a whole story is no better than a complete saying. */
  private length(i: number): number { const { start } = this.pack.shelves.hadith!; return Math.min(45, start[i + 1]! - start[i]!); }
  /** Whether two numbers lead to the same hadith. */
  same(a: string, b: string): boolean { const x = this.byId.get(a), y = this.byId.get(b); return x !== undefined && y !== undefined && this.pack.tables.group![x] === this.pack.tables.group![y]; }
  private hadithId(i: number): string { return `${BOOK_KEYS[this.pack.tables.book![i]!]}:${this.refs[i]}`; }
  private hadithName(i: number): string { return `${BOOKS[BOOK_KEYS[this.pack.tables.book![i]!]!]} ${arabicDigits(this.refs[i]!)}`; }

  has(id: string): boolean { return this.byId.has(id) || /^(\d{1,3}):(\d{1,3})$/.test(id) && this.ayahNumber(id) >= 0; }

  private async hadith(i: number, full = false): Promise<Hadith | null> {
    const { book, part } = this.pack.tables;
    const key = BOOK_KEYS[book![i]!]!, ref = this.refs[i]!;
    const rows = (await this.file<{ hadiths: Row[] }>(`hadith/books/${key}/${part![i]}.json`)).hadiths;
    const row = rows.find((h) => String(h.r ?? h.a ?? h.n) === ref);
    if (!row) return null;
    const rulings = (row.gr ?? []).filter(([g]) => GRADERS[g]).map(([g, ruling]) => ({ scholar: GRADERS[g]!, ruling }));
    const seen = new Set([key]);
    const also = this.group(i).filter((m) => m !== i).filter((m) => { const b = BOOK_KEYS[this.pack.tables.book![m]!]!; if (seen.has(b)) return false; seen.add(b); return true; });
    const item: Hadith = {
      kind: "hadith", id: this.hadithId(i), book: key, number: ref, name: this.hadithName(i), chapter: row.ti ? tidy(row.ti) : undefined, text: tidy(row.t),
      grade: gradeLine(key, ref, rulings), rulings, begin: beginOf(tidy(row.t)), also: also.slice(0, 8).map((m) => ({ id: this.hadithId(m), name: this.hadithName(m) })),
    };
    if (full) item.explanation = await this.explain(i);
    return item;
  }

  private async explain(i: number): Promise<Hadith["explanation"]> {
    const { tieHadith, tieSharh, sharh } = this.pack.tables;
    let at = -1;
    for (const m of [i, ...this.group(i)]) { at = tieHadith!.indexOf(m); if (at >= 0) break; }
    if (at < 0) return undefined;
    const id = String(sharh![tieSharh![at]!]);
    const e = (await this.file<Record<string, Explanation>>(`hadith/sharh/${String(Number(id) % 16).padStart(2, "0")}.json`))[id];
    return e ? { id, text: tidy(e.explanation), lessons: (e.hints ?? []).map(tidy).slice(0, 10), words: (e.words_meanings ?? []).map((w) => ({ word: tidy(w.word), meaning: tidy(w.meaning) })).slice(0, 12) } : undefined;
  }

  /** Every telling under a number: «muslim:728» is 728/1, 728/2 and 728/3. */
  numbered(id: string): string[] {
    if (this.byId.has(id)) return [id];
    const out: string[] = [];
    for (let k = 1; this.byId.has(`${id}/${k}`); k++) out.push(`${id}/${k}`);
    return out;
  }
  /**
   * The hadith that hold a text's telling words in the text's own order, those
   * that hold the most of them first, each hadith once. `at`: which of the words.
   */
  traces(text: string | string[], most = 12): Array<{ id: string; at: Set<number> }> {
    const { group, strength } = this.pack.tables, best = new Map<number, { i: number; at: Set<number> }>();
    for (const [i, at] of this.finder("hadith").traces((Array.isArray(text) ? text : stems(text)).slice(0, 240))) {
      const old = best.get(group![i]!);
      if (!old || at.size > old.at.size || (at.size === old.at.size && strength![i]! > strength![old.i]!)) best.set(group![i]!, { i, at });
    }
    return [...best.values()].sort((a, b) => b.at.size - a.at.size || strength![b.i]! - strength![a.i]! || this.length(a.i) - this.length(b.i)).slice(0, most).map(({ i, at }) => ({ id: this.hadithId(i), at }));
  }
  /**
   * Hadith by words. Each one is shown once, from its strongest book that
   * holds what was asked for, with the other books named beside it.
   */
  /** Every other telling of the same hadith, the same book's own included. */
  alike(id: string): string[] { const i = this.byId.get(id); return i === undefined ? [] : this.group(i).filter((m) => m !== i).map((m) => this.hadithId(m)); }
  async findHadith(query: string, most = 6): Promise<Array<Found<Hadith>>> {
    const { group, strength, tieHadith, tieSharh, points } = this.pack.tables;
    const score = new Map<number, { score: number; cover: number }>();
    // «بهذا الإسناد نحوه، غير أنه قال …» comes after the hadith that it points to.
    for (const h of this.finder("hadith").find(query, most * 8)) score.set(h.text, { score: h.score * (points?.[h.text] ? 0.5 : 1), cover: h.cover });
    // What scholars say a hadith teaches also leads to it, more quietly than its own words.
    for (const e of this.finder("sharh").find(query, 6)) if (e.cover >= 0.5) {
      const tied: number[] = [];
      for (let k = 0; k < tieSharh!.length; k++) if (tieSharh![k] === e.text) tied.push(tieHadith![k]!);
      const lead = tied.sort((a, b) => strength![b]! - strength![a]!)[0];
      if (lead !== undefined && !tied.some((t) => score.has(t))) score.set(lead, { score: e.score * 0.55, cover: e.cover * 0.6 });
    }
    const groups = new Map<number, Array<[number, number, number]>>();
    for (const [i, s] of score) { const g = group![i]!; const row: [number, number, number] = [i, s.score, s.cover]; const list = groups.get(g); if (list) list.push(row); else groups.set(g, [row]); }
    const ranked = [...groups.values()].map((list) => {
      const [, best, cover] = list.sort((a, b) => b[1] - a[1])[0]!;
      const lead = list.filter((x) => x[1] >= best * 0.82 && x[2] >= cover * 0.9).sort((a, b) => strength![b[0]]! - strength![a[0]]! || Math.round((b[2] - a[2]) * 10) || this.length(b[0]) - this.length(a[0]) || b[1] - a[1])[0]!;
      return { i: lead[0], score: best * (0.88 + 0.03 * Math.min(4, strength![lead[0]]!)), cover };
    }).sort((a, b) => b.score - a.score).slice(0, most);
    const items = await Promise.all(ranked.map((r) => this.hadith(r.i))), found = items.flatMap((item, k) => (item ? [{ item, score: ranked[k]!.score, cover: ranked[k]!.cover }] : []));
    // Asked for by its very words, a hadith comes first, however everyday they are: «ما من عبد مسلم يصلي لله».
    const words = fold(query), telling = stems(query).length, quotes = (h: Hadith): boolean => ` ${fold(h.text)} `.includes(` ${words} `);
    if (words.split(" ").length < 4 || telling < 2) return found;
    const known = (id: string): boolean => found.some((f) => f.item.id === id || this.same(f.item.id, id));
    const more = (await Promise.all(this.traces(query, 16).filter((t) => t.at.size === telling && !known(t.id)).map((t) => this.hadith(this.byId.get(t.id)!)))).filter((h): h is Hadith => h !== null && quotes(h));
    return [...found.filter((f) => quotes(f.item)), ...more.map((item) => ({ item, score: found[0]?.score ?? 1, cover: 1 })), ...found.filter((f) => !quotes(f.item))].slice(0, most);
  }

  // ---- the Quran

  /** How many ayahs a surah has. */
  surahSize(surah: number): number { let n = 0; for (const s of this.pack.tables.surah!) if (s === surah) n++; return n; }
  private ayahNumber(id: string): number {
    const [s, a] = id.split(":").map(Number);
    const { surah, ayah } = this.pack.tables;
    let i = surah!.indexOf(s!);
    if (i < 0) return -1;
    i += a! - 1;
    return surah![i] === s && ayah![i] === a ? i : -1;
  }
  quran(): Promise<Ayah[]> {
    return (this.ayahs ??= Promise.all([this.read("quran2/tanzil-uthmani.txt"), this.read("tafseer-muyassar.json")]).then(([text, tafsir]) => {
      const notes = JSON.parse(new TextDecoder().decode(tafsir)) as Record<string, Array<string | null>>;
      const out: Ayah[] = [];
      for (const line of new TextDecoder().decode(text).split(/\r?\n/)) {
        const m = /^(\d+)\|(\d+)\|(.+)$/.exec(line);
        if (!m) continue;
        const s = Number(m[1]), a = Number(m[2]);
        out.push({ kind: "verse", id: `${s}:${a}`, surah: s, ayah: a, name: `سورة ${SURAHS[s - 1]}، الآية ${arabicDigits(a)}`, text: a === 1 && s !== 1 ? withoutBasmala(m[3]!.trim()) : m[3]!.trim(), tafsir: tidy(notes[s]?.[a]) });
      }
      return out;
    }).catch((e) => { this.ayahs = null; throw e; }));
  }

  /** Ayahs by words: the Quran's own first, then what al-Muyassar says they mean. */
  async findAyahs(query: string, most = 6): Promise<Array<Found<Ayah>>> {
    const all = await this.quran();
    const score = new Map<number, { score: number; cover: number }>();
    for (const h of this.finder("quran").find(plainAyah(query), most * 4)) score.set(h.text, { score: h.score * 1.35, cover: h.cover });
    for (const h of this.finder("muyassar").find(query, most * 4)) { const old = score.get(h.text); score.set(h.text, { score: (old?.score ?? 0) + h.score * (old ? 0.45 : 0.8), cover: Math.max(old?.cover ?? 0, h.cover) }); }
    return [...score].sort((a, b) => b[1].score - a[1].score).slice(0, most).map(([i, s]) => ({ item: all[i]!, ...s }));
  }

  // ---- published fatwas, by their titles

  /** Titles of official fatwas that fit a search. The fatwa itself is read on its house's page (fatwas.ts). */
  findFatwas(query: string, most = 8): Array<{ id: string; title: string; score: number; cover: number }> {
    const { fatwa, fatwaTitles } = this.pack.tables;
    this.titles ??= new TextDecoder().decode(fatwaTitles as Uint8Array).split("\n");
    return this.finder("fatwas").find(query, most).map((h) => ({ id: `dar:${fatwa![h.text]}`, title: this.titles![h.text]!, score: h.score, cover: h.cover }));
  }

  // ---- opening by number

  /** "2:255", "2:255-257", "112" (a whole short surah), "bukhari:1", "muslim:1162/2". Unknown ids give nothing. */
  async get(id: string): Promise<Array<Hadith | Ayah>> {
    const v = /^(\d{1,3})(?::(\d{1,3})(?:-(\d{1,3}))?)?$/.exec(id.trim());
    if (v) {
      const s = Number(v[1]), all = await this.quran();
      const of = all.filter((x) => x.surah === s);
      if (!v[2]) return of.slice(0, 20);
      const from = Number(v[2]), to = Math.min(Number(v[3] ?? from), from + 19);
      return of.filter((x) => x.ayah >= from && x.ayah <= to);
    }
    let i = this.byId.get(id.trim());
    if (i === undefined) i = this.byId.get(`${id.trim()}/1`); // «muslim:1162» when the book has 1162/1, 1162/2…
    if (i === undefined) return [];
    const h = await this.hadith(i, true);
    return h ? [h] : [];
  }

  /**
   * How a text someone received stands against the books: the closest hadith
   * and ayahs, and which share of its words, in their order, each one holds.
   */
  async compare(text: string, most = 4): Promise<Array<{ item: Hadith | Ayah; share: number; run: number }>> {
    const said = fold(text).split(" ").filter(Boolean).slice(0, 220);
    if (said.length < 2) return [];
    const [hadith, ayahs] = await Promise.all([this.findHadith(text, 8), this.findAyahs(text, 6)]);
    return [...hadith.map((f) => f.item as Hadith | Ayah), ...ayahs.map((f) => f.item)].map((item) => {
      const there = fold(item.kind === "verse" ? plainAyah(item.text) : item.text).split(" ");
      const { share, run } = overlap(said, there);
      return { item, share, run };
    }).sort((a, b) => b.share - a.share || b.run - a.run).slice(0, most);
  }
}

/** The Tanzil file writes the basmala before a surah's first ayah. It opens the surah, and is an ayah only in al-Fatiha. */
function withoutBasmala(text: string): string {
  const words = text.split(" ");
  return words.length > 4 && fold(plainAyah(words.slice(0, 4).join(" "))) === "بسم الله الرحمان الرحيم" ? words.slice(4).join(" ") : text;
}

/** The share of a text's words found in another in the same order, and the longest unbroken run of them. */
export function overlap(said: string[], there: string[]): { share: number; run: number } {
  const a = said.map(stem), b = there.map(stem);
  let above = new Uint16Array(b.length + 1), runs = new Uint16Array(b.length + 1), run = 0;
  for (const w of a) {
    const row = new Uint16Array(b.length + 1), now = new Uint16Array(b.length + 1);
    for (let j = 1; j <= b.length; j++) {
      if (w === b[j - 1]) { row[j] = above[j - 1]! + 1; now[j] = runs[j - 1]! + 1; if (now[j]! > run) run = now[j]!; } else row[j] = Math.max(above[j]!, row[j - 1]!);
    }
    above = row; runs = now;
  }
  return { share: above[b.length]! / a.length, run };
}

/** What may be said of a hadith's standing, in the scholars' own words. */
export function gradeLine(book: string, ref: string, rulings: Ruling[]): string {
  if (book === "muslim" && ref.startsWith("i")) return "في مقدمة صحيح مسلم";
  if (book === "bukhari") return "صحيح، رواه البخاري";
  if (book === "muslim") return "صحيح، رواه مسلم";
  if (rulings.length) return rulings.map((r) => `${r.scholar}: ${r.ruling}`).join("، ");
  return book === "malik" ? "رواه مالك في الموطأ، ولا حكم عليه في كتب التطبيق" : "لا حكم عليه في كتب التطبيق";
}

/** The word of a hadith's text where the chain of narrators ends and the companion's name begins. */
export function beginOf(text: string): number {
  const words = text.split(" "), end = chainOf(text);
  let n = 0;
  for (let i = 0; i < words.length; i++) { const count = fold(words[i]!).split(" ").filter(Boolean).length; if (n >= end && count) return i; n += count; }
  return 0;
}

/**
 * The part of a text around the words that were searched for, so that a long
 * chain or story does not hide them. A hadith's cut keeps the companion's name.
 */
export function around(text: string, query: string, size: number): string {
  const words = text.split(" ");
  if (text.length <= size) return text;
  const folded = words.map((w) => fold(w));
  const want = new Set(fold(query).split(" ").map(stem).filter((w) => w.length > 1));
  const begin = beginOf(text);
  let best = -1, at = begin;
  for (let i = begin; i < words.length; i += 2) {
    const held = new Set<string>();
    for (let j = i; j < Math.min(words.length, i + 30); j++) { const s = stem(folded[j]!); if (want.has(s)) held.add(s); }
    if (held.size > best) { best = held.size; at = i; }
  }
  let from = at - begin < 25 ? begin : Math.max(begin, at - 12), to = from, n = 0;
  while (to < words.length && n < size) n += words[to++]!.length + 1;
  // Room left at the end is given back to the beginning.
  while (from > begin && n < size) n += words[--from]!.length + 1;
  return `${from > begin && begin >= 0 ? "… " : ""}${words.slice(from, to).join(" ")}${to < words.length ? " …" : ""}`;
}
