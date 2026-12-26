/** «مصحفي بصوتي» as its pages show it: how each printed page is made up, what is whole, and what is nearest to being so. */
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import type { QuranSounds } from "../ear/quran";
import { fromPhone } from "../fromPhone";
import { pageOfWord, type Quran } from "../words";
import { arrange, isWhole, type Placed, type Take } from "./best";
import { gathering, watchGathering, type Gathering } from "./gather";
import { getTakes, onVoice } from "./store";

export type OfSurah = {
  s: number;
  /** Its words that are there, 0 to 1; its ayahs that are not, as words [from, to); and its first page. */
  share: number;
  missing: Array<[number, number]>;
  left: number;
  page: number;
};

export type Mine = {
  /** By page: what is said of it, in order. */
  by: Map<number, Placed[]>;
  whole: Set<number>;
  /** Pages the person's sheikh has accepted. */
  heard: Set<number>;
  surahs: OfSurah[];
  /** All of it, in bytes, and how long it is (seconds). */
  size: number;
  seconds: number;
  /** The page that came last. */
  last: number | null;
};

/** The words of [from, to) that no piece says, in whole ayahs. */
export function missingIn(q: QuranSounds, from: number, to: number, has: (ayah: number) => boolean): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let id = q.ayahOf(from); id <= q.ayahOf(to - 1); id++) {
    if (has(id)) continue;
    const [a, z] = [q.ayahAt[id]!, q.ayahAt[id + 1]!];
    const before = out[out.length - 1];
    if (before?.[1] === a) before[1] = z;
    else out.push([a, z]);
  }
  return out;
}

export function mineOf({ q, pages }: Pick<Quran, "q" | "pages">, takes: Take[]): Mine {
  const of = new Map<number, Take[]>();
  for (const t of takes) of.set(t.page, [...(of.get(t.page) ?? []), t]);
  const by = new Map<number, Placed[]>();
  const whole = new Set<number>();
  const heard = new Set<number>();
  const said = new Set<number>();
  for (const [page, list] of [...of].sort((a, b) => a[0] - b[0])) {
    const [from, to] = [pages[page - 1]!, pages[page]!];
    const placed = arrange(q, from, to, list);
    if (!placed.length) continue;
    by.set(page, placed);
    if (isWhole(from, to, placed)) whole.add(page);
    if (placed.every((p) => p.take.sheikh)) heard.add(page);
    for (const p of placed) for (let id = q.ayahOf(p.from); id <= q.ayahOf(p.to - 1); id++) said.add(id);
  }
  const surahs: OfSurah[] = [];
  for (let s = 1; s <= 114; s++) {
    const [first, next] = [q.surahAt[s - 1]!, q.surahAt[s]!];
    let any = false;
    for (let id = first; id < next && !any; id++) any = said.has(id);
    if (!any) continue;
    const [from, to] = [q.ayahAt[first]!, q.ayahAt[next]!];
    const missing = missingIn(q, from, to, (id) => said.has(id));
    const lacks = missing.reduce((n, [a, z]) => n + z - a, 0);
    surahs.push({ s, share: 1 - lacks / (to - from), missing, left: missing.reduce((n, [a, z]) => n + q.ayahOf(z - 1) + 1 - q.ayahOf(a), 0), page: pageOfWord(pages, from) });
  }
  const used = [...new Set([...by.values()].flat().map((p) => p.take))];
  return {
    by,
    whole,
    heard,
    surahs,
    size: takes.reduce((n, t) => n + t.size, 0),
    seconds: Math.round(used.reduce((n, t) => n + t.frames, 0) / 50),
    last: used.reduce<Take | null>((a, t) => (!a || t.at > a.at || (t.at === a.at && t.page > a.page) ? t : a), null)?.page ?? null,
  };
}

/** So many words can be said in one sitting, to end a surah: two pages. */
const NEAR = 260;
/** The surah that is nearest to being whole, if one is near. */
export function nearest(surahs: OfSurah[]): OfSurah | null {
  const lacks = (x: OfSurah) => x.missing.reduce((n, [a, z]) => n + z - a, 0);
  const open = surahs.filter((x) => x.left > 0 && lacks(x) <= NEAR).sort((a, b) => lacks(a) - lacks(b));
  return open[0] ?? null;
}

/** The first page after the last one that is held whole and is not there yet, going round from the end to the beginning. */
export function nextHeld({ q, pages }: Pick<Quran, "q" | "pages">, mine: Pick<Mine, "whole" | "last">, held: Set<number>): number | null {
  for (let i = 0; i < 604; i++) {
    const page = (((mine.last ?? 0) + i) % 604) + 1;
    if (mine.whole.has(page)) continue;
    const [a, z] = [q.ayahOf(pages[page - 1]!), q.ayahOf(pages[page]! - 1)];
    let all = true;
    for (let id = a; id <= z && all; id++) all = held.has(id);
    if (all) return page;
  }
  return null;
}

export function useMine(quran: Quran) {
  const mine = useQuery({ queryKey: ["hifz2", "mine"], queryFn: async () => mineOf(quran, await getTakes()), ...fromPhone });
  const { refetch } = mine;
  React.useEffect(() => onVoice(() => void refetch()), [refetch]);
  return mine;
}

/** What is becoming of the sitting that has just ended. */
export const useGathering = (at: number): Gathering | null => React.useSyncExternalStore(watchGathering, () => gathering(at), () => null);
