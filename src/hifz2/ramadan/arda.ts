/**
 * «عَرْضة رمضان»: everything that was held when the month began, recited once in its nights, or
 * twice, to someone who listens. Jibril عليه السلام did so with the Prophet ﷺ every year, and
 * twice in his last (al-Bukhari).
 *
 * It goes through the mushaf from its beginning. Each night asks for what is left, shared
 * equally over the nights that are left: a night that was missed makes the others a little
 * longer, and is never owed as a whole. It is planned to end on the twenty-ninth night, since
 * the month may have no thirtieth.
 *
 * Nothing of it is stored: it is read from the sittings themselves, so that a record that is
 * deleted, or a sitting from anywhere, counts at once.
 */
import type { QuranSounds } from "../ear/quran";
import { aloud, numbersOf, type SittingRecord } from "../record";
import { beginOf, dayOf, noonOf } from "../tend/day";
import { hear } from "../tend/held";
import { PAGE, spans, type Shape, type Span } from "../tend/wird";
import { dayOfNight, nightOf, type Month } from "./when";

/** The night it is planned to end on. */
export const LAST = 29;
/** Fewer words than these are nothing to be asked for. */
const CRUMBS = 8;
/** It may stop so many words before its share, where a surah ends. */
const BEFORE = 0.7 * PAGE;
/** Was all of a night's part recited? Then as much as it can have been, stopping early. */
export const isFull = (n: Night): boolean => n.said > 0 && n.said >= Math.min(n.asked * 0.9, n.asked - Math.min(BEFORE, n.asked / 4) - 1);

/** One recitation to a listener: to Athar, or to a person. */
export type Heard = { at: number; ids: number[]; opened: number };

export type Night = {
  /** The words it asked for, and those that were recited on it. */
  asked: number;
  said: number;
  /** The same in printed pages, as a person counts them. */
  pages: number;
  /** How often a word had to be given. */
  opened: number;
};

export type Arda = {
  times: 1 | 2;
  /** Which night it is: 0 or less before the first; one more than the month has when it is over. */
  tonight: number;
  /** The nights so far; the first one is at 0. */
  nights: Night[];
  /** The words of it all, and those still to come, counted twice when it is recited twice. */
  all: number;
  left: number;
  opened: number;
  /** What is still asked for tonight. */
  next: Span[];
  /** The ayahs that were recited tonight. */
  told: Set<number>;
};

/** The sittings of the month that someone listened to. */
export function heardIn(q: QuranSounds, sittings: SittingRecord[]): Heard[] {
  return sittings
    .filter((r) => aloud(r) || r.way === "person")
    .map((r) => ({ at: r.at, ids: hear(q, r).filter((x) => x.whole).map((x) => x.id), opened: numbersOf(r).opened }));
}

/** From when to when a month's nights are looked for: from the Fajr before the first night, to the Fajr of the feast. */
export const boundsOf = (month: Month): [number, number] => [beginOf(month.first - 1), beginOf(month.first + month.days)];

export function follow(g: { shape: Shape; ids: number[]; times: 1 | 2; month: Month; today: number; heard: Heard[] }): Arda {
  const { shape, times, month } = g;
  const way = [...g.ids].sort((a, b) => a - b);
  const rounds = new Map(way.map((id) => [id, 0]));
  /** The night on which an ayah was last counted: twice in one night is once. */
  const on = new Map<number, number>();
  const all = way.reduce((n, id) => n + shape.words(id), 0) * times;
  let left = all;
  const nights: Night[] = [];
  const upTo = (n: number) => {
    while (nights.length < n) nights.push({ asked: left / Math.max(1, LAST - nights.length), said: 0, pages: 0, opened: 0 });
  };
  const full = (n: Night) => left <= 0 || isFull(n);
  for (const h of [...g.heard].sort((a, b) => a.at - b.at)) {
    const day = dayOf(h.at);
    let night = Math.min(month.days, nightOf(month, day));
    if (night < 1) continue;
    // What was missed of the night may be recited until Dhuhr, as if it had been in the night.
    if (night > 1 && h.at < noonOf(day)) {
      upTo(night - 1);
      if (!full(nights[night - 2]!)) night--;
    }
    upTo(night);
    const n = nights[night - 1]!;
    n.opened += h.opened;
    for (const id of h.ids) {
      const round = rounds.get(id);
      if (round === undefined || round >= times || on.get(id) === night) continue;
      rounds.set(id, round + 1);
      on.set(id, night);
      left -= shape.words(id);
      n.said += shape.words(id);
      n.pages += shape.page(id);
    }
  }
  const tonight = Math.min(month.days + 1, nightOf(month, g.today));
  upTo(Math.min(month.days, Math.max(0, tonight)));
  const mine = nights[tonight - 1];
  return {
    times,
    tonight,
    nights,
    all,
    left,
    opened: nights.reduce((n, x) => n + x.opened, 0),
    next: mine ? part(shape, way, rounds, times, tonight >= LAST ? left : mine.asked - mine.said, (id) => on.get(id) !== tonight) : [],
    told: new Set(way.filter((id) => on.get(id) === tonight)),
  };
}

/**
 * About so many words of what comes next, in the mushaf's order, to the best place to stop: a
 * surah's end, a quarter's, a page's, a little before or up to a page after. The nights that
 * are left share what this one leaves.
 */
function part(shape: Shape, way: number[], rounds: Map<number, number>, times: number, words: number, may: (id: number) => boolean): Span[] {
  const out: number[] = [];
  let had = 0;
  for (let round = 0; round < times && words - had > CRUMBS; round++) {
    const pool = way.filter((id) => rounds.get(id)! === round && may(id));
    const want = words - had;
    let best = 0;
    let bestScore = -Infinity;
    let size = 0;
    for (let i = 0; i < pool.length; i++) {
      size += shape.words(pool[i]!);
      // One long ayah may be more than a night's part.
      if (best && size > want + PAGE) break;
      if (size < want - Math.min(BEFORE, want / 4) && i < pool.length - 1) continue;
      const score = (i === pool.length - 1 ? 3 : shape.end(pool[i]!)) - (1.4 * Math.abs(size - want)) / PAGE;
      if (score > bestScore) {
        best = i + 1;
        bestScore = score;
      }
    }
    out.push(...pool.slice(0, best));
    had += pool.slice(0, best).reduce((n, id) => n + shape.words(id), 0);
    // A round is begun again only when the one before it is done.
    if (pool.length > best) break;
  }
  return spans(out);
}

/** What each night will carry from `today` on, if each is recited: for the page, before it begins and while it goes on. */
export function ahead(g: Parameters<typeof follow>[0]): Map<number, Span[]> {
  const out = new Map<number, Span[]>();
  const heard = [...g.heard];
  for (let n = Math.max(1, nightOf(g.month, g.today)); n <= LAST; n++) {
    const day = dayOfNight(g.month, n);
    const { next } = follow({ ...g, today: day, heard });
    out.set(n, next);
    // In the evening of its day.
    heard.push({ at: noonOf(day) + 6 * 3_600_000, ids: next.flatMap(([a, b]) => Array.from({ length: b - a }, (_, i) => a + i)), opened: 0 });
  }
  return out;
}

/** How often a word was given up to a night of an earlier year, to lay this one beside it; null when nothing was recited then. */
export function openedBy(month: Month, heard: Heard[], night: number): { upTo: number; all: number } | null {
  const mine = heard.map((h) => ({ n: nightOf(month, dayOf(h.at)), opened: h.opened })).filter((x) => x.n >= 1);
  if (!mine.length) return null;
  const sum = (list: typeof mine) => list.reduce((n, x) => n + x.opened, 0);
  return { upTo: sum(mine.filter((x) => x.n <= night)), all: sum(mine) };
}
