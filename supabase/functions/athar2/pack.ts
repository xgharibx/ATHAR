/**
 * The library's index: every hadith, ayah, line of al-Muyassar and hadith
 * explanation as a row of word numbers, in one small file. It is read whole
 * into memory, so a search needs no database, and the same file serves the
 * server, the tests and (later) the phone without internet.
 *
 * The file: a line of JSON that says what is where, then plain arrays of
 * numbers. tools/scripts/build-athar2-library.mjs makes it from the app's data.
 */
import { stem, stems } from "./words.ts";

export type Shelf = {
  /** Where each text's words start in `words`; one more entry than there are texts. */
  start: Uint32Array;
  /** The texts, one after another, as numbers of words in the dictionary. */
  words: Uint16Array;
};
export type Pack = {
  dictionary: string[];
  shelves: Record<string, Shelf>;
  /** Small tables that go with the shelves: book, number, group, strength… */
  tables: Record<string, Uint8Array | Uint16Array | Uint32Array>;
  notes: Record<string, unknown>;
};

const KINDS = { u8: Uint8Array, u16: Uint16Array, u32: Uint32Array } as const;
type Kind = keyof typeof KINDS;
type Place = { kind: Kind; at: number; length: number };
const kindOf = (a: Uint8Array | Uint16Array | Uint32Array): Kind => (a instanceof Uint8Array ? "u8" : a instanceof Uint16Array ? "u16" : "u32");

export function writePack(pack: Pack): Uint8Array {
  const parts: Array<Uint8Array | Uint16Array | Uint32Array> = [];
  let at = 0;
  const put = (a: Uint8Array | Uint16Array | Uint32Array): Place => {
    const place = { kind: kindOf(a), at, length: a.length };
    parts.push(a);
    at += Math.ceil(a.byteLength / 4) * 4;
    return place;
  };
  const head = {
    v: 1,
    dictionary: put(new TextEncoder().encode(pack.dictionary.join("\n"))),
    shelves: Object.fromEntries(Object.entries(pack.shelves).map(([k, s]) => [k, { start: put(s.start), words: put(s.words) }])),
    tables: Object.fromEntries(Object.entries(pack.tables).map(([k, t]) => [k, put(t)])),
    notes: pack.notes,
  };
  let line = JSON.stringify(head);
  while ((new TextEncoder().encode(line).length + 1) % 4) line += " ";
  const top = new TextEncoder().encode(`${line}\n`);
  const out = new Uint8Array(top.length + at);
  out.set(top);
  let to = top.length;
  for (const a of parts) {
    out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), to);
    to += Math.ceil(a.byteLength / 4) * 4;
  }
  return out;
}

export function readPack(bytes: Uint8Array): Pack {
  const end = bytes.indexOf(10);
  if (end < 0) throw new Error("not a library index");
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, end)));
  if (head.v !== 1) throw new Error(`a library index of another kind (${head.v})`);
  // A copy that starts on a round address, whatever the bytes came in.
  const body = bytes.slice(end + 1).buffer;
  const take = (p: Place) => new KINDS[p.kind](body, p.at, p.length);
  return {
    dictionary: new TextDecoder().decode(take(head.dictionary) as Uint8Array).split("\n"),
    shelves: Object.fromEntries(Object.entries(head.shelves as Record<string, { start: Place; words: Place }>).map(([k, s]) => [k, { start: take(s.start) as Uint32Array, words: take(s.words) as Uint16Array }])),
    tables: Object.fromEntries(Object.entries(head.tables as Record<string, Place>).map(([k, p]) => [k, take(p)])),
    notes: head.notes,
  };
}

/** Turns texts (already as stems) into shelves that share one dictionary. */
export function shelve(texts: Record<string, string[][]>): Pick<Pack, "dictionary" | "shelves"> {
  const number = new Map<string, number>();
  const dictionary: string[] = [];
  const shelves: Record<string, Shelf> = {};
  for (const [name, list] of Object.entries(texts)) {
    const start = new Uint32Array(list.length + 1);
    const words = new Uint16Array(list.reduce((n, t) => n + t.length, 0));
    let at = 0;
    list.forEach((text, i) => {
      start[i] = at;
      for (const w of text) {
        let n = number.get(w);
        if (n === undefined) {
          n = dictionary.length;
          if (n > 65_535) throw new Error("more words than the index can number");
          number.set(w, n);
          dictionary.push(w);
        }
        words[at++] = n;
      }
    });
    start[list.length] = at;
    shelves[name] = { start, words };
  }
  return { dictionary, shelves };
}

/** Long texts are searched in passages of this many words, each starting `STEP` after the last. */
const PASSAGE = 60;
const STEP = 40;
const K1 = 1.2;
const B = 0.55;

export type Hit = {
  /** The text's place on its shelf. */
  text: number;
  score: number;
  /** How much of the search, by weight of its words, the best passage holds: 0 to 1. */
  cover: number;
};

/** One shelf, ready to be searched by words (BM25 over passages, with a lift for words that stand together). */
export class Finder {
  readonly texts: number;
  private readonly shelf: Shelf;
  private readonly number: Map<string, number>;
  private readonly of: Uint32Array;
  private readonly from: Uint32Array;
  private readonly size: Uint16Array;
  private readonly average: number;
  private readonly offset: Uint32Array;
  private readonly where: Uint32Array;
  private readonly count: Uint8Array;
  private readonly score: Float32Array;

  constructor(shelf: Shelf, number: Map<string, number>, vocabulary: number) {
    this.shelf = shelf;
    this.number = number;
    this.texts = shelf.start.length - 1;
    const of: number[] = [], from: number[] = [], size: number[] = [];
    for (let t = 0; t < this.texts; t++) {
      const a = shelf.start[t]!, z = shelf.start[t + 1]!;
      if (a === z) continue;
      for (let p = a; ; p += STEP) {
        const n = Math.min(PASSAGE, z - p);
        of.push(t); from.push(p); size.push(n);
        if (p + n >= z) break;
      }
    }
    this.of = Uint32Array.from(of);
    this.from = Uint32Array.from(from);
    this.size = Uint16Array.from(size);
    this.average = size.reduce((a, b) => a + b, 0) / Math.max(1, size.length);
    // Which passages hold each word, and how often: counted first, then filled in.
    const seen = new Int32Array(vocabulary).fill(-1);
    const offset = new Uint32Array(vocabulary + 1);
    const each = (passage: (p: number, w: number, fresh: boolean) => void) => {
      seen.fill(-1);
      for (let p = 0; p < of.length; p++) for (let i = from[p]!, z = i + size[p]!; i < z; i++) {
        const w = shelf.words[i]!;
        const fresh = seen[w] !== p;
        seen[w] = p;
        passage(p, w, fresh);
      }
    };
    each((_, w, fresh) => { if (fresh) offset[w + 1]!++; });
    for (let w = 0; w < vocabulary; w++) offset[w + 1]! += offset[w]!;
    this.offset = offset;
    this.where = new Uint32Array(offset[vocabulary]!);
    this.count = new Uint8Array(offset[vocabulary]!);
    const next = offset.slice(0, vocabulary);
    each((p, w, fresh) => {
      if (fresh) { this.where[next[w]!] = p; this.count[next[w]!] = 1; next[w]!++; }
      else if (this.count[next[w]! - 1]! < 255) this.count[next[w]! - 1]!++;
    });
    this.score = new Float32Array(of.length);
  }

  private weight(w: number): number {
    const holds = this.offset[w + 1]! - this.offset[w]!;
    return Math.log(1 + (this.of.length - holds + 0.5) / (holds + 0.5));
  }

  /**
   * The passages that hold `n` of these words one after another, in this very
   * order, and which of the words each holds so. A search weighs words wherever
   * they are; this knows a text by its order, so a short piece of it, made of
   * everyday words, is enough to find it.
   */
  private inOrder(want: number[], n: number, seen: (passage: number, first: number) => void): void {
    const { start, words } = this.shelf;
    for (let i = 0; i + n <= want.length; i++) {
      let rare = i, fewest = Infinity;
      for (let k = i; k < i + n; k++) { const w = want[k]!, holds = w < 0 ? 0 : this.offset[w + 1]! - this.offset[w]!; if (holds < fewest) { fewest = holds; rare = k; } }
      if (!fewest) continue;
      const w = want[rare]!;
      for (let q = this.offset[w]!, z = this.offset[w + 1]!; q < z; q++) {
        const p = this.where[q]!, t = this.of[p]!, a = start[t]! + rare - i, end = start[t + 1]! - (i + n - 1 - rare);
        for (let j = Math.max(a, this.from[p]!), stop = Math.min(end, this.from[p]! + this.size[p]!); j < stop; j++) {
          if (words[j] !== w) continue;
          let k = 0;
          while (k < n && words[j - rare + i + k] === want[i + k]) k++;
          if (k === n) { seen(p, i); break; }
        }
      }
    }
  }
  /** The texts that hold words of a sequence in its own order: for each, the places in the sequence that it holds. */
  traces(sequence: string[]): Map<number, Set<number>> {
    const n = Math.min(3, sequence.length), out = new Map<number, Set<number>>();
    if (n > 1) this.inOrder(sequence.map((s) => this.number.get(s) ?? -1), n, (p, i) => { const t = this.of[p]!; let at = out.get(t); if (!at) out.set(t, (at = new Set())); for (let k = 0; k < n; k++) at.add(i + k); });
    return out;
  }

  /** The texts that answer a search best, best first. */
  find(query: string | string[], most = 20): Hit[] {
    const asked = (Array.isArray(query) ? query : stems(query)).slice(0, 60);
    const known: number[] = [];
    let whole = 0;
    for (const s of new Set(asked)) {
      const w = this.number.get(s);
      if (w !== undefined && this.offset[w + 1]! > this.offset[w]!) { known.push(w); whole += this.weight(w); } else whole += Math.log(1 + this.of.length);
    }
    if (!known.length) return [];
    const touched: number[] = [];
    for (const w of known) {
      const idf = this.weight(w);
      for (let i = this.offset[w]!, z = this.offset[w + 1]!; i < z; i++) {
        const p = this.where[i]!, n = this.count[i]!;
        if (this.score[p] === 0) touched.push(p);
        this.score[p]! += idf * (n * (K1 + 1)) / (n + K1 * (1 - B + B * this.size[p]! / this.average));
      }
    }
    // The best passages are read again for how much of the search they hold, and in what order. With them those that have its
    // words one after another: made of everyday words, such a passage may weigh too little to be among the best.
    const order = asked.map((s) => this.number.get(s) ?? -1), n = Math.min(3, order.length), row = new Map<number, number>();
    if (n > 1) this.inOrder(order, n, (p) => row.set(p, (row.get(p) ?? 0) + 1));
    const next = [...row].sort((a, b) => b[1] - a[1] || this.score[b[0]]! - this.score[a[0]]!).slice(0, 80).map(([p]) => [p, this.score[p]!] as [number, number]);
    let list = touched.map((p) => [p, this.score[p]!] as [number, number]);
    for (const p of touched) this.score[p] = 0;
    list = list.sort((a, b) => b[1] - a[1]).slice(0, Math.max(120, most * 6));
    const among = new Set(list.map(([p]) => p));
    list.push(...next.filter(([p]) => !among.has(p)));
    const best = new Map<number, Hit>();
    for (const [p, base] of list) {
      const a = this.from[p]!, z = a + this.size[p]!;
      const held = new Set<number>();
      for (let i = a; i < z; i++) held.add(this.shelf.words[i]!);
      let cover = 0;
      for (const w of known) if (held.has(w)) cover += this.weight(w);
      cover /= whole;
      let pairs = 0, met = 0;
      for (let q = 0; q + 1 < order.length; q++) {
        const x = order[q]!, y = order[q + 1]!;
        if (x === y) continue;
        pairs++;
        if (x < 0 || y < 0 || !held.has(x) || !held.has(y)) continue;
        for (let i = a; i < z; i++) if (this.shelf.words[i] === x && (this.shelf.words[i + 1] === y || this.shelf.words[i + 2] === y || this.shelf.words[i + 3] === y)) { met++; break; }
      }
      const score = base * (0.45 + 0.55 * cover) * (1 + 0.6 * (pairs ? met / pairs : 0));
      const t = this.of[p]!;
      const old = best.get(t);
      if (!old || old.score < score) best.set(t, { text: t, score, cover: Math.max(cover, old?.cover ?? 0) });
    }
    return [...best.values()].sort((a, b) => b.score - a.score).slice(0, most);
  }
}

/** The word numbers a pack's shelves are searched by. */
export const numbersOf = (pack: Pack): Map<string, number> => new Map(pack.dictionary.map((w, i) => [w, i]));
export { stem };
