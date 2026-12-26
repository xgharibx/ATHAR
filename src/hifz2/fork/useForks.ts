/** The map on the page: the forks of this person with their two roads, what they wrote beside them, and the places of the same kind that they hold. */
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { getForks, getHeld, getNotes, getSpots, sittingsBetween } from "../db";
import { fromPhone } from "../fromPhone";
import { takeRecords } from "../pocket";
import { dayOf } from "../tend/day";
import { readHours } from "../tend/useTend";
import { loadForks, placeName, surahName, type Quran } from "../words";
import { arDigits } from "@/quran2/data/arabic";
import { Alike } from "./alike";
import { forksOf, type Fork } from "./map";
import { roadsOf, type Roads } from "./roads";
import { readTwins, RESTS, twinsOf, untried, type Twin } from "./twins";

/** Two places laid beside each other, each pair once. */
export class RoadBook {
  readonly alike: Alike;
  private readonly known = new Map<string, Roads | null>();
  constructor(alike: Alike) {
    this.alike = alike;
  }
  of = (a: number, b: number, whole = false): Roads | null => {
    const key = `${a}|${b}|${whole}`;
    let r = this.known.get(key);
    if (r === undefined) this.known.set(key, (r = roadsOf(this.alike, a, b, whole)));
    return r;
  };
}

const books = new WeakMap<Quran["q"], Promise<RoadBook>>();
export function loadRoads(quran: Quran): Promise<RoadBook> {
  let b = books.get(quran.q);
  if (!b) {
    b = loadForks().then((f) => new RoadBook(new Alike(quran, f)));
    b.catch(() => books.delete(quran.q));
    books.set(quran.q, b);
  }
  return b;
}

let twins: Promise<Twin[]> | null = null;
function loadTwins(): Promise<Twin[]> {
  twins ??= fetch(`${import.meta.env.BASE_URL ?? "/"}data/hifz2/twins.txt`).then(async (res) => {
    if (!res.ok) throw new Error(`twins: HTTP ${res.status}`);
    return readTwins(await res.text());
  });
  twins.catch(() => (twins = null));
  return twins;
}

export type OnTheMap = Fork & { roads: Roads };
export type Mapped = {
  book: RoadBook;
  forks: OnTheMap[];
  notes: Map<string, string>;
  /** The ayahs that are held. */
  held: Set<number>;
  today: number;
  /** «متشابه ما تحفظ», what was not recited yet both ways, the most alike first. */
  twins: Twin[];
};

/** The forks as they stand today, without their roads: enough for a line about them. */
export async function loadForkRows(q: Quran["q"]): Promise<Fork[]> {
  readHours();
  const [rows, spots, held] = await Promise.all([getForks(), getSpots(), getHeld()]);
  return forksOf(q, rows, spots, new Set(held.map((h) => h.id)), dayOf(Date.now()), dayOf);
}

export async function loadMap(quran: Quran): Promise<Mapped> {
  readHours();
  await takeRecords().catch(() => undefined);
  const now = Date.now();
  const [book, rows, spots, held, notes, all, sittings] = await Promise.all([loadRoads(quran), getForks(), getSpots(), getHeld(), getNotes(), loadTwins().catch((): Twin[] => []), sittingsBetween(now - RESTS * 86_400_000, Infinity)]);
  const today = dayOf(now);
  const ids = new Set(held.map((h) => h.id));
  const forks = forksOf(quran.q, rows, spots, ids, today, dayOf).flatMap((f) => {
    const roads = book.of(f.a, f.b);
    return roads ? [{ ...f, roads }] : [];
  });
  return { book, forks, notes, held: ids, today, twins: untried(quran.q, twinsOf(quran.q, all, ids, new Set(forks.map((f) => f.key))), sittings) };
}

export const useForks = (quran: Quran, enabled = true): UseQueryResult<Mapped> =>
  useQuery({ queryKey: ["hifz2", "forks"], queryFn: () => loadMap(quran), enabled, refetchOnWindowFocus: true, ...fromPhone });

/** «البقرة ٥٨ والأعراف ١٦١»، «البقرة ٤٨ و١٢٣»، «موضعان في البقرة ٢١٦». */
export function forkName(q: Quran["q"], a: number, b: number): string {
  if (q.ayahOf(a) === q.ayahOf(b)) return `موضعان في ${placeName(q, a)}`;
  const [s, , ] = q.ref(a);
  const [t, y] = q.ref(b);
  return s === t ? `${placeName(q, a)} و${arDigits(y)}` : `${placeName(q, a)} و${surahName(t)} ${arDigits(y)}`;
}

/** A fork's own address, by its two words: `?x=2.58.6-7.161.7`. */
export const forkAddress = (q: Quran["q"], a: number, b: number): string => `/quran/hifz/fork?x=${[Math.min(a, b), Math.max(a, b)].map((w) => q.ref(w).join(".")).join("-")}`;
export function readFork(q: Quran["q"], params: URLSearchParams): [number, number] | null {
  const words = (params.get("x") ?? "").split("-").map((k) => {
    const [s, a, w] = k.split(".").map(Number) as [number, number, number];
    if (![s, a, w].every((n) => Number.isInteger(n) && n > 0) || s > 114 || a > q.surahAt[s]! - q.surahAt[s - 1]!) return -1;
    const at = q.first(s, a) + w - 1;
    return at < q.after(s, a) ? at : -1;
  });
  return words.length === 2 && words.every((w) => w >= 0) && words[0]! < words[1]! ? (words as [number, number]) : null;
}
