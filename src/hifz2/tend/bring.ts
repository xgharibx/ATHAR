/**
 * What the two sections before this one, «الحفظ» and «التسميع», knew. It is only read there:
 * nothing is written back. It can be brought again at any time, as when a backup of that
 * time is taken in: what is new since the last time is taken, and what the person removed
 * here stays removed.
 */
import { coveredAyahs } from "@/quran2/hifz/ayahList";
import type { Q2Meta } from "@/quran2/data/meta";
import type { Q2HifzPage, Q2TasmeeEntry } from "@/quran2/store";
import type { Brought } from "../db";
import type { QuranSounds } from "../ear/quran";
import { SKIPPED } from "../ear/evidence";
import { DAY, type Held } from "./held";
import type { Spot } from "./spots";

/** The old figures reach a year; nobody has heard these pages since. */
const MOST_STRENGTH = 30;
/** The old listener blames about four right words on every page: only a word missed twice or more is believed. */
const TWICE = 2;
const LATELY = 60 * DAY;
const MOST_SPOTS = 40;

export type Old = { hifz: Record<number, Q2HifzPage>; tasmeeLog: Q2TasmeeEntry[] };

/** The ayahs of each page of the mushaf, 1 to 604: [from, to). */
export const pageAyahs = (q: QuranSounds, meta: Q2Meta, page: number): [number, number] => {
  const at = ([s, a]: [number, number]) => q.surahAt[s - 1]! + a - 1;
  return [at(meta.pages[page - 1]!), page < 604 ? at(meta.pages[page]!) : q.ayahAt.length - 1];
};

// The old store looks at the kind of a list and not at what is in it: an entry that is not
// as it should be is passed over, and never keeps the rest away.
const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isPage = (page: number, c: Q2HifzPage | null | undefined): boolean => Number.isInteger(page) && page >= 1 && page <= 604 && [c?.s, c?.d, c?.last, c?.learnedAt].every(num);
/** Said from memory: with the text in sight, or for the tajweed, nothing is said of what is held. */
const isEntry = (e: Q2TasmeeEntry | null | undefined): boolean => num(e?.at) && typeof e.target === "string" && Array.isArray(e.missed) && !/\/tajweed\/|[?&]mode=shown/.test(e.target);
function isWord(q: QuranSounds, key: unknown): boolean {
  const [s, a, w] = (typeof key === "string" && /^\d{1,3}:\d{1,3}:\d{1,3}$/.test(key) ? key : "0:0:0").split(":").map(Number) as [number, number, number];
  return s >= 1 && s <= 114 && a >= 1 && q.surahAt[s - 1]! + a <= q.surahAt[s]! && w >= 1 && q.first(s, a) + w <= q.after(s, a);
}

export function bring(q: QuranSounds, meta: Q2Meta, old: Old, held: Map<number, Held>, done: Brought, now: number): { rows: Held[]; spots: Spot[]; done: Brought; pages: number } {
  const rows = new Map<number, Held>();
  const get = (id: number) => rows.get(id) ?? held.get(id);
  const recited = (id: number, at: number) => {
    const h = get(id);
    if (h && at > h.read && at >= h.since) rows.set(id, { ...h, read: at });
  };
  const pages = { ...done.pages };
  let fresh = 0;
  for (const [key, card] of Object.entries(old.hifz)) {
    const page = Number(key);
    if (!isPage(page, card)) continue;
    const [a, b] = pageAyahs(q, meta, page);
    if (pages[page] === undefined) {
      fresh++;
      for (let id = a; id < b; id++) {
        if (get(id)) continue;
        rows.set(id, { id, since: now, from: "old", learned: card.learnedAt, read: 0, own: { s: Math.min(MOST_STRENGTH, Math.max(1, card.s)), d: card.d, last: card.last, grade: card.lapses && card.s < 5 ? 2 : 3 } });
      }
    } else if (card.last > pages[page]!) {
      // Revised there since the last time: it counts here too.
      for (let id = a; id < b; id++) recited(id, card.last);
    }
    pages[page] = Math.max(card.last, pages[page] ?? 0);
  }

  let at = done.at;
  const missed = new Map<string, { count: number; last: number }>();
  for (const e of old.tasmeeLog.filter(isEntry)) {
    if (now - e.at < LATELY) {
      for (const k of new Set([...e.missed, ...(Array.isArray(e.slips) ? e.slips : [])].filter((x) => isWord(q, x)))) {
        const x = missed.get(k) ?? { count: 0, last: 0 };
        missed.set(k, { count: x.count + 1, last: Math.max(x.last, e.at) });
      }
    }
    if (e.at <= done.at) continue;
    at = Math.max(at, e.at);
    const words = new Set(e.missed);
    for (const key of coveredAyahs(e.target, meta) ?? []) {
      const [s, a] = key.split(":").map(Number) as [number, number];
      const id = q.surahAt[s - 1]! + a - 1;
      const n = q.ayahAt[id + 1]! - q.ayahAt[id]!;
      let gone = 0;
      for (let w = 1; w <= n; w++) if (words.has(`${key}:${w}`)) gone++;
      // An ayah that was never reached was not recited.
      if (gone <= n / 2) recited(id, e.at);
    }
  }
  const spots = done.at
    ? []
    : [...missed]
        .filter(([, x]) => x.count >= TWICE)
        .sort((a, b) => b[1].count - a[1].count || b[1].last - a[1].last)
        .slice(0, MOST_SPOTS)
        .map(([key, x]): Spot => ({ key, kind: "alert", reason: SKIPPED, count: x.count, last: x.last }));
  return { rows: [...rows.values()], spots, done: { pages, at: Math.max(at, done.at) }, pages: fresh };
}
