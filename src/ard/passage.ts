/** Words of the Quran as the sheikh's page knows them: from the pages that were sent for. */
import { arDigits } from "@/quran2/data/arabic";
import type { Words } from "@/hifz2/letter/Slate";
import { loadIndex, loadPage, type ArdPage, type Index } from "./pages";

export type Passage = { index: Index; leaves: Map<number, ArdPage>; words: Words; name: string };

const pageOf = ({ pages }: Index, w: number): number => {
  let p = 1;
  while (p < 604 && pages[p]! <= w) p++;
  return p;
};

/** «سورة الملك»، «الملك ١–١٤»، «الملك ٢٨ إلى القلم ٤»: as the app names it (words.ts). */
function nameOf({ meta }: Index, a: ArdPage["words"][number], b: ArdPage["words"][number], whole: boolean): string {
  const [x, y] = [meta.surahs[a.s - 1]!.name, meta.surahs[b.s - 1]!.name];
  if (a.s !== b.s) return `${x} ${arDigits(a.a)} إلى ${y} ${arDigits(b.a)}`;
  if (whole) return `سورة ${x}`;
  return a.a === b.a ? `${x} ${arDigits(a.a)}` : `${x} ${arDigits(a.a)}–${arDigits(b.a)}`;
}

export async function loadPassage(from: number, to: number, times: number[] | null = null): Promise<Passage> {
  const index = await loadIndex();
  const [first, last] = [pageOf(index, from), pageOf(index, to - 1)];
  const list = await Promise.all(Array.from({ length: last - first + 1 }, (_, i) => loadPage(first + i)));
  const leaves = new Map(list.map((p) => [p.page, p]));
  const at = (w: number) => {
    const p = leaves.get(pageOf(index, w))!;
    return p.words[w - p.from]!;
  };
  const [a, b] = [at(from), at(to - 1)];
  const whole = a.s === b.s && a.a === 1 && a.n === 1 && b.a === index.meta.surahs[a.s - 1]!.ayahs;
  return {
    index,
    leaves,
    words: {
      page: (w) => pageOf(index, w),
      text: (w) => at(w).text,
      place: (w) => `${index.meta.surahs[at(w).s - 1]!.name} ${arDigits(at(w).a)}`,
      time: times ? (w) => times[w - from] ?? null : undefined,
    },
    name: nameOf(index, a, b, whole),
  };
}
