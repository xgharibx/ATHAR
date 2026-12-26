/**
 * The printed page of the Madina mushaf with blanks on its lines: each word has its own
 * look, and comes back in its place. The page keeps the shape it has in memory.
 */
import * as React from "react";
import { useQueries } from "@tanstack/react-query";
import { Q2Error } from "@/quran2/components/ui";
import { arDigits } from "@/quran2/data/arabic";
import { loadMadinaPage, madinaFont, type MadinaGlyph, type MadinaPage } from "@/quran2/data/madina";
import { forever } from "@/quran2/hooks";
import { MadinaPageView } from "@/quran2/reader/MadinaPageView";
import { glyphOf, ofGlyph, type Quran } from "../words";

/** So long is a page's own letters waited for (ms), before its words are written without them. */
const PATIENCE = 500;

/** Where two words are drawn as one, it is dressed as the one there is more to say of: what is asked for, or was not as it is, before what is still to come, before what was said. */
const RANK = ["hz-asked", "hz-wrong", "hz-given", "hz-next", "hz-blank", "hz-heard", "hz-mended", "hz-tajweed", "hz-pause", "hz-vague", "hz-noticed", "hz-now", "hz-said"];
const rank = (look: string): number => {
  const i = RANK.findIndex((x) => look.includes(x));
  return i < 0 ? RANK.length : i;
};

/** The surah that begins on the page after, and the line of its first word (its title may stand at this page's foot). */
function nextStart(after: MadinaPage | undefined): { s: number; line: number } | null {
  const first = after?.glyphs[0];
  if (!first || first.a !== 1) return null;
  const word = after.glyphs.find((g) => g.s === first.s && g.a === 1 && g.n === 1);
  return word ? { s: first.s, line: word.line } : null;
}

export function MushafView({ quran, page, look, onWord, focus = -1, flow = false, label, children }: {
  quran: Quran;
  page: number;
  /** The classes of a word, by its place in the Quran. A new function draws the page again. */
  look: (word: number) => string;
  onWord?: (word: number) => void;
  /** Keep this word in sight. */
  focus?: number;
  /** The page stands in a longer one that scrolls, and does not scroll itself. */
  flow?: boolean;
  label: string;
  /** Shown over the page. */
  children?: React.ReactNode;
}) {
  const { q, meta, text } = quran;
  const ref = React.useRef<HTMLDivElement>(null);
  const count = React.useCallback((s: number, a: number) => text.surahs[s - 1]?.ayahs[a - 1]?.words.length, [text]);
  const written = React.useCallback((s: number, a: number, n: number) => {
    const w = text.surahs[s - 1]?.ayahs[a - 1]?.words[n - 1];
    return w ? `${w.text}${w.after?.replace(/\s+/g, "") ?? ""}` : undefined;
  }, [text]);
  const [layout, after, font] = useQueries({
    queries: [
      { queryKey: ["q2", "madina", page], queryFn: () => loadMadinaPage(page, count), ...forever },
      { queryKey: ["q2", "madina", page + 1], queryFn: () => loadMadinaPage(page + 1, count), enabled: page < 604, ...forever },
      { queryKey: ["q2", "madina-font", page, "plain"], queryFn: () => madinaFont(page, "plain"), ...forever },
      // The next page's letters, before they are needed.
      { queryKey: ["q2", "madina-font", page + 1, "plain"], queryFn: () => madinaFont(page + 1, "plain"), enabled: page < 604, ...forever },
    ],
  });

  // Its letters are still on their way: the words are written on the same lines meanwhile, since nobody can recite before an empty page.
  const [late, setLate] = React.useState(0);
  const waiting = !font.data && !font.isError;
  React.useEffect(() => {
    if (!waiting) return;
    const id = window.setTimeout(() => setLate(page), PATIENCE);
    return () => window.clearTimeout(id);
  }, [waiting, page]);

  const glyphClass = React.useCallback((g: MadinaGlyph) => {
    if (!g.n) return look(q.after(g.s, g.a) - 1).includes("hz-out") ? "hz-out" : "";
    const [w, count] = ofGlyph(q, g.s, g.a, g.n);
    if (count === 1) return look(w);
    const [one, two] = [look(w), look(w + 1)];
    return rank(two) < rank(one) ? two : one;
  }, [look, q]);
  const onGlyph = React.useCallback((g: MadinaGlyph) => {
    if (!g.n) return;
    const [w, count] = ofGlyph(q, g.s, g.a, g.n);
    // Of two in one, the one that is meant is the one it is dressed as.
    onWord?.(count === 2 && rank(look(w + 1)) < rank(look(w)) ? w + 1 : w);
  }, [onWord, look, q]);

  // The word reached stays in sight; the page moves only when it must.
  React.useEffect(() => {
    const box = ref.current;
    if (!box || focus < 0 || !layout.data) return;
    const el = box.querySelector<HTMLElement>(`[data-word="${glyphOf(q, focus)}"]`);
    if (!el) return;
    // Not given back: a new browser answers with a promise, and an effect gives back only its way out.
    if (flow) return void el.scrollIntoView({ block: "center", behavior: "smooth" });
    const a = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (a.top < b.top + 30 || a.bottom > b.bottom - 50) box.scrollTo({ top: box.scrollTop + a.top - b.top - b.height * 0.35, behavior: "smooth" });
  }, [focus, layout.data, q, flow]);

  return (
    <div className="hz-stage" role="group" aria-label={label}>
      <div className="hz-pagebox" ref={ref}>
      <div className="hz-sheet" key={page}>
        {layout.isError ? (
          <Q2Error label="تعذّر فتح هذه الصفحة." onRetry={() => void layout.refetch()} />
        ) : !layout.data || (waiting && late !== page) ? (
          <div className="q2-madina is-blank" aria-busy="true" style={{ aspectRatio: "0.66" }}>
            <span className="q2-mwait" aria-hidden="true" />
          </div>
        ) : (
          <MadinaPageView
            page={page}
            meta={meta}
            data={layout.data}
            family={font.data ?? null}
            words={font.data ? undefined : written}
            next={nextStart(after.data)}
            current={null}
            selected={null}
            onAyah={() => undefined}
            glyphClass={glyphClass}
            onGlyph={onGlyph}
          />
        )}
      </div>
      </div>
      {children}
      <span className="sr-only" aria-live="polite">الصفحة {arDigits(page)}</span>
    </div>
  );
}
