/** One printed page in the sheikh's browser: its few kilobytes, and its own letters when they have come. */
import * as React from "react";
import type { MadinaGlyph } from "@/quran2/data/madina";
import { MadinaPageView } from "@/quran2/reader/MadinaPageView";
import type { PageView } from "@/hifz2/letter/Slate";
import { families, letters } from "./letters";
import { glyphKey, type ArdPage, type Index } from "./pages";

/** So long is a page's own letters waited for (ms), before its words are written without them. */
const PATIENCE = 1200;

function useLetters(page: number): { family: string | null; late: boolean } {
  const [, again] = React.useState(0);
  const [late, setLate] = React.useState(0);
  React.useEffect(() => {
    if (families.has(page)) return;
    let here = true;
    const id = window.setTimeout(() => here && setLate(page), PATIENCE);
    void letters(page).then(
      () => here && again((n) => n + 1),
      () => here && setLate(page),
    );
    return () => {
      here = false;
      window.clearTimeout(id);
    };
  }, [page]);
  return { family: families.get(page) ?? null, late: late === page };
}

export function Leaf({ index, leaves, page, look, onWord, focus }: { index: Index; leaves: Map<number, ArdPage> } & Parameters<PageView>[0]) {
  const leaf = leaves.get(page);
  const { family, late } = useLetters(page);
  // The page after it is most likely next.
  const more = family !== null && leaves.has(page + 1);
  React.useEffect(() => void (more && letters(page + 1).catch(() => undefined)), [more, page]);
  const box = React.useRef<HTMLDivElement>(null);
  const wordsOf = React.useCallback((g: { s: number; a: number; n: number }): number[] => {
    const [first, count] = leaf?.at.get(glyphKey(g)) ?? [0, 0];
    return Array.from({ length: count }, (_, i) => leaf!.from + first + i);
  }, [leaf]);
  const glyphClass = React.useCallback((g: MadinaGlyph) => {
    const looks = wordsOf(g).map(look);
    // Of two words in one glyph, the one that is marked.
    if (g.n) return looks.find((x) => x && x !== "hz-out") ?? looks[0] ?? "";
    return looks[0]?.includes("hz-out") ? "hz-out" : "";
  }, [look, wordsOf]);
  const onGlyph = React.useCallback((g: MadinaGlyph) => g.n && onWord(wordsOf(g)[0]!), [onWord, wordsOf]);
  const written = React.useCallback((s: number, a: number, n: number) => {
    const list = wordsOf({ s, a, n }).map((w) => leaf!.words[w - leaf!.from]!);
    return list.length ? `${list.map((w) => w.text).join(" ")}${list.at(-1)!.after}` : undefined;
  }, [leaf, wordsOf]);
  React.useEffect(() => {
    if (focus < 0 || !leaf || focus < leaf.from || focus >= leaf.to) return;
    const w = leaf.words[focus - leaf.from]!;
    const el = box.current?.querySelector<HTMLElement>(`[data-word="${w.s}:${w.a}:${w.n}"]`);
    const b = box.current?.getBoundingClientRect();
    const a = el?.getBoundingClientRect();
    if (a && b && (a.top < b.top + 30 || a.bottom > b.bottom - 30)) box.current!.scrollTo({ top: box.current!.scrollTop + a.top - b.top - b.height * 0.35, behavior: "smooth" });
  }, [focus, leaf]);
  return (
    <div className="hz-stage" role="group" aria-label="صفحة المصحف">
      <div className="hz-pagebox" ref={box}>
        <div className="hz-sheet" key={page}>
          {leaf && (family || late) ? (
            <MadinaPageView page={page} meta={index.meta} data={leaf.data} family={family} words={family ? undefined : written} next={leaf.next} current={null} selected={null} onAyah={() => undefined} glyphClass={glyphClass} onGlyph={onGlyph} />
          ) : (
            <div className="q2-madina is-blank" aria-busy="true" style={{ aspectRatio: "0.66" }}><span className="q2-mwait" aria-hidden="true" /></div>
          )}
        </div>
      </div>
    </div>
  );
}
