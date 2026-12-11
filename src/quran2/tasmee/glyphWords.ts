import type { MadinaGlyph } from "../data/madina";

/** The four ayahs where Tanzil keeps two words as one: the printed page's word k is ours k − 1 after it. */
const JOINED: Record<string, number> = { "2:181": 3, "8:6": 4, "13:37": 8, "37:130": 3 };

/** The app's word number for a word of the printed page. */
export function ourN(g: Pick<MadinaGlyph, "s" | "a" | "n">): number {
  const j = JOINED[`${g.s}:${g.a}`];
  return j && g.n > j ? g.n - 1 : g.n;
}
