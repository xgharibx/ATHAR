/** Finding a reciter by the name people call him, among the app's own. */
import { fold } from "../../supabase/functions/athar2/words";
import { findMoshaf, findReciter, type ListenCatalog, type Moshaf, type Reciter } from "@/lib/listen/catalog";
import { voiceFor } from "@/lib/listen/moments";

export type Voice = { reciter: Reciter; moshaf: Moshaf };
const LATIN: Array<[RegExp, number]> = [[/minsh?awi|menshawi/, 112], [/hus?sary|husary/, 118], [/abd(?:ul|el|al) ?ba[sz]+[ie]t/, 51], [/mustafa ismail/, 125], [/afas[yi]|mishary/, 123], [/maher|mua?i?q/, 102], [/sudais/, 54], [/shuraim/, 31], [/ghamdi|ghamidi/, 30], [/dos[as]ri|dussary/, 92], [/qa?ta?mi/, 86], [/tablawi/, 106], [/rif3?at|refaat/, 241], [/banna/, 121]];
const tight = (s: string): string => fold(s).replace(/ /g, "");

/** The most known first, so «الغامدي» is Saad and «الدوسري» is Yasser. */
export function findVoice(catalog: ListenCatalog, said: string): Voice | null {
  const want = fold(said).replace(/^(?:الشيخ|القاري|sheikh) /, ""), latin = LATIN.find(([r]) => r.test(want))?.[1], known = latin ? findReciter(catalog, latin) : undefined;
  if (known) return pick(catalog, known);
  if (tight(want).length < 3) return null;
  const words = want.split(" "), rank = (r: Reciter) => { const i = catalog.famous.indexOf(r.id); return i < 0 ? 999 : i; };
  const found = catalog.reciters.filter((r) => { const name = fold(r.n), parts = name.split(" "); return tight(name) === tight(want) || (tight(want).length > 3 && tight(name).includes(tight(want)) && (parts.includes(words[0]!) || tight(name).startsWith(tight(want)))) || words.every((w) => parts.includes(w)); });
  const best = found.sort((a, b) => rank(a) - rank(b))[0];
  return best ? pick(catalog, best) : null;
}
/** His whole recitation in the reading of Hafs, when he has one. */
function pick(catalog: ListenCatalog, reciter: Reciter): Voice | null {
  const moshaf = [...reciter.m].sort((a, b) => score(b) - score(a))[0];
  return moshaf ? findMoshaf(catalog, moshaf.id) ?? { reciter, moshaf } : null;
}
const score = (m: Moshaf): number => (m.r === "حفص عن عاصم" ? 4 : 0) + (m.s === "مرتّل" ? 2 : 0) + (m.l === "1-114" ? 1 : 0);
export const initialVoice = (catalog: ListenCatalog, preferred: { reciterId: number; moshafId: number } | null): Voice => voiceFor(catalog, preferred);
