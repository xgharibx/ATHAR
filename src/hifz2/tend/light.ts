/**
 * «نور محفوظك»: each page of the mushaf lit by how firmly it is held. A page is as bright
 * as its weakest quarter, since that is where it would break.
 */
import { likely, type Held } from "./held";
import type { Shape } from "./wird";

/** An ayah this strong (days) shines fully. */
const FULL = 60;
/** Held, and not heard here yet: a light of its own, neither weak nor strong. */
export const UNHEARD = 0.3;

/** How brightly one ayah shines, 0 to 1. */
export function ayahLight(h: Held, now: number): number {
  const lights = [h.own, h.join].flatMap((m) => {
    if (!m) return [];
    const strong = Math.min(1, Math.log1p(m.s) / Math.log1p(FULL));
    // It dims as its time comes near, and is never put out.
    const fresh = Math.min(1, Math.max(0, (likely(m, now) - 0.6) / 0.35));
    return [strong * (0.55 + 0.45 * fresh)];
  });
  return lights.length ? Math.max(0.08, Math.min(...lights)) : UNHEARD;
}

export type PageLight = {
  /** How much of the page is held, 0 to 1. */
  part: number;
  /** 0 to 1; and whether any of it has been heard here. */
  light: number;
  heard: boolean;
};

/** The 604 pages; `pageOf` gives an ayah's page, 0 to 603. */
export function pageLights(shape: Shape, held: Held[], pageOf: (ayah: number) => number, now: number): Array<PageLight | null> {
  const all = new Float64Array(604);
  for (let id = 0; id < shape.ayahs; id++) all[pageOf(id)]! += shape.words(id);
  const pages = Array.from({ length: 604 }, () => [] as Array<{ words: number; light: number; heard: boolean }>);
  for (const h of held) pages[pageOf(h.id)]!.push({ words: shape.words(h.id), light: ayahLight(h, now), heard: Boolean(h.own) });
  return pages.map((list, p) => {
    if (!list.length) return null;
    const words = list.reduce((n, x) => n + x.words, 0);
    let rest = words / 4;
    let sum = 0;
    for (const x of [...list].sort((a, b) => a.light - b.light)) {
      const take = Math.min(rest, x.words);
      sum += take * x.light;
      rest -= take;
      if (rest <= 0) break;
    }
    return { part: words / all[p]!, light: sum / (words / 4), heard: list.some((x) => x.heard) };
  });
}
