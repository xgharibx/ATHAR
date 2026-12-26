/** What the page of «عَرْضة رمضان» shows: the nights so far and those to come, this year's beside the last's, and the places that asked for care. */
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { getDay, getHeld, lastSittings, sittingsBetween } from "../db";
import { fromPhone } from "../fromPhone";
import { aloud, placesAgain } from "../record";
import type { Settings } from "../settings";
import { stops } from "../silent";
import { dayOf } from "../tend/day";
import { ardaIds, heardOf, paceOf, readHours, shapeFor } from "../tend/useTend";
import type { Shape, Span } from "../tend/wird";
import type { Quran } from "../words";
import { ahead, boundsOf, follow, LAST, openedBy, type Arda } from "./arda";
import { ramadans, type Month } from "./when";

/** The page looks back at a month for so many days after it. */
const AFTER = 30;

export type ArdaData = {
  shape: Shape;
  today: number;
  month: Month;
  /** "before" it, "in" its nights, or just "after" it. */
  phase: "before" | "in" | "after";
  times: 1 | 2;
  /** Did they say yes to this year's? */
  yes: boolean;
  held: number;
  pages: number;
  state: Arda;
  /** What the coming nights carry, tonight's first. */
  nights: Map<number, Span[]>;
  /** An equal night's part, in pages and in seconds. */
  part: { pages: number; seconds: number };
  before: { upTo: number; all: number } | null;
  /** The record that says a person listened tonight, to take it back. */
  person: number | null;
  /** The places (their words) where a word was given in these nights: the most often first. */
  care: Array<{ words: [number, number]; count: number }>;
};

export async function loadArda(quran: Quran, chosen: Settings["arda"]): Promise<ArdaData> {
  readHours();
  const { q, text } = quran;
  const shape = shapeFor(quran);
  const today = dayOf(Date.now());
  const { now, next, last } = ramadans(today);
  const after = !now && today - (last.first + last.days) < AFTER && ((await sittingsBetween(...boundsOf(last))).some((r) => aloud(r) || r.way === "person"));
  const month = now ?? (after ? last : next);
  const [held, sittings, day] = await Promise.all([getHeld(), lastSittings(10), getDay()]);
  const ids = ardaIds(held, month);
  const yes = chosen?.year === month.year;
  // Whoever goes round in a fortnight anyway can do it twice.
  const times: 1 | 2 = yes ? chosen.times : (day?.wird.days ?? 30) <= 14 ? 2 : 1;
  const heard = await heardOf(q, month);
  const g = { shape, ids, times, month, today, heard };
  const state = follow(g);
  const all = now || after ? await sittingsBetween(...boundsOf(month)) : [];
  const mine = all.filter(aloud);
  const marks = mine.flatMap((r) => r.marks.filter((m) => m.kind === "opened"));
  const care = placesAgain(q, marks, stops(q, text)).map((words) => ({ words, count: marks.filter((m) => m.words[0]! >= words[0] && m.words[0]! < words[1]).length })).sort((a, b) => b.count - a.count);
  const pages = ids.reduce((n, id) => n + shape.page(id), 0);
  return {
    shape,
    today,
    month,
    phase: now ? "in" : after ? "after" : "before",
    times,
    yes,
    held: ids.length,
    pages,
    state,
    nights: after ? new Map() : ahead(g),
    part: { pages: (pages * times) / LAST, seconds: (state.all / LAST) * paceOf(sittings) },
    before: openedBy(after ? ramadans(month.first - 60).last : last, await heardOf(q, after ? ramadans(month.first - 60).last : last), Math.max(1, state.tonight)),
    // What a sheikh marked is a record of its own, and is not taken back from here.
    person: all.filter((r) => r.way === "person" && !r.sheikh && dayOf(r.at) === today).at(-1)?.at ?? null,
    care,
  };
}

export function useArda(quran: Quran, chosen: Settings["arda"]): UseQueryResult<ArdaData> {
  return useQuery({ queryKey: ["hifz2", "arda", chosen], queryFn: () => loadArda(quran, chosen), refetchOnWindowFocus: true, ...fromPhone });
}
