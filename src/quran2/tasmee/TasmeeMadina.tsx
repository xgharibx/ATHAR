/**
 * «التسميع» on «مصحف المدينة»: the passage on its printed pages, the King Fahd
 * Complex's own fonts and lines. The words to recite are blanks on their lines
 * (the page keeps its shape, as it is remembered), each one coming back as it is
 * said; the page turns by itself when the recitation reaches the next one; at the
 * end every word carries its verdict where it stands on the page. Words around the
 * passage on the same page stay as printed, quieter.
 *
 * The session (TasmeeSession) does the listening and judging; this draws it.
 */
import * as React from "react";
import { useQueries } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { loadMadinaPage, madinaFont, type MadinaGlyph, type MadinaPage } from "../data/madina";
import { pageOf, type Q2Meta } from "../data/meta";
import { arDigits } from "../data/arabic";
import { MadinaPageView } from "../reader/MadinaPageView";
import type { Q2Text } from "../data/text";
import { Q2Error } from "../components/ui";
import { ourN } from "./glyphWords";

const forever = { staleTime: Infinity, gcTime: Infinity, retry: 1 } as const;

/** How a word of the passage looks now. */
export type WordLook = "hidden" | "cue" | "shown" | "said" | "missed" | "jali" | "khafi" | "ok";

/** The surah that begins on the page after, and the line its first word is on (its title may stand at this page's foot). */
function nextStart(after: MadinaPage | undefined): { s: number; line: number } | null {
  const first = after?.glyphs[0];
  if (!first || first.a !== 1) return null;
  const word = after.glyphs.find((g) => g.s === first.s && g.a === 1 && g.n === 1);
  return word ? { s: first.s, line: word.line } : null;
}

export function TasmeeMadina({ meta, text, keys, look, lit, stuck, playing, listening, onWord }: {
  meta: Q2Meta;
  text: Q2Text;
  /** The passage's words, in order ("s:a:n"). */
  keys: string[];
  /** How word i looks. */
  look: (i: number) => WordLook;
  /** The word the reciter is on (listening), and the one waiting to be said again (strict). */
  lit: number;
  stuck: number;
  /** The word being played ("s:a:n"). */
  playing: string | null;
  listening: boolean;
  onWord: (i: number) => void;
}) {
  const index = React.useMemo(() => new Map(keys.map((k, i) => [k, i])), [keys]);
  const pages = React.useMemo(() => {
    const out = new Set<number>();
    for (const k of keys) {
      const [s, a] = k.split(":").map(Number) as [number, number];
      out.add(pageOf(meta, s, a));
    }
    return [...out].sort((x, y) => x - y);
  }, [keys, meta]);
  const pageOfWord = React.useCallback((i: number) => {
    const k = keys[Math.min(keys.length - 1, Math.max(0, i))];
    if (!k) return pages[0] ?? 1;
    const [s, a] = k.split(":").map(Number) as [number, number];
    return pageOf(meta, s, a);
  }, [keys, meta, pages]);

  // The page shown: the one the reciter is on while listening (it turns by itself), else chosen.
  const [chosen, setChosen] = React.useState<number | null>(null);
  const following = listening ? pageOfWord(lit) : null;
  const page = following ?? chosen ?? pages[0] ?? 1;
  const at = Math.max(0, pages.indexOf(page));

  const wordCount = React.useCallback((s: number, a: number) => text.surahs[s - 1]?.ayahs[a - 1]?.words.length, [text]);
  const wordText = React.useCallback((s: number, a: number, n: number) => {
    const w = text.surahs[s - 1]?.ayahs[a - 1]?.words[n - 1];
    return w ? `${w.text}${w.after?.replace(/\s+/g, "") ?? ""}` : undefined;
  }, [text]);
  const [layout, after, font] = useQueries({
    queries: [
      { queryKey: ["q2", "madina", page], queryFn: () => loadMadinaPage(page, wordCount), ...forever },
      { queryKey: ["q2", "madina", page + 1], queryFn: () => loadMadinaPage(page + 1, wordCount), enabled: page < 604, ...forever },
      { queryKey: ["q2", "madina-font", page, "plain"], queryFn: () => madinaFont(page, "plain"), ...forever },
    ],
  });

  // The word reached stays in view.
  React.useEffect(() => {
    if (!listening) return;
    const k = keys[lit];
    if (!k) return;
    const [s, a, n] = k.split(":");
    document.querySelector(`.q2-tasmee-madina [data-word="${s}:${a}:${n}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [lit, keys, listening, layout.data]);

  const glyphClass = React.useCallback((g: MadinaGlyph) => {
    if (!g.n) return "";
    const i = index.get(`${g.s}:${g.a}:${ourN(g)}`);
    if (i === undefined) return "is-out";
    const cls = [`tm-${look(i)}`];
    if (listening && i === lit) cls.push("is-lit");
    if (listening && i === stuck) cls.push("is-stuck");
    if (playing === keys[i]) cls.push("is-playing");
    return cls.join(" ");
  }, [index, look, listening, lit, stuck, playing, keys]);

  const onGlyph = React.useCallback((g: MadinaGlyph) => {
    if (!g.n) return;
    const i = index.get(`${g.s}:${g.a}:${ourN(g)}`);
    if (i !== undefined) onWord(i);
  }, [index, onWord]);

  const go = (k: number) => setChosen(pages[Math.min(pages.length - 1, Math.max(0, k))] ?? page);
  // Words of the passage on this page, and how many of them are done.
  const onPage = keys.reduce((n, k, i) => n + (pageOfWord(i) === page ? 1 : 0), 0);

  return (
    <section className="q2-tasmee-madina" aria-label={`التسميع على مصحف المدينة، الصفحة ${arDigits(page)}`}>
      {pages.length > 1 ? (
        <div className="q2-tm-pager">
          <button type="button" className="q2-icon-btn q2-press" disabled={listening || at === 0} onClick={() => go(at - 1)} aria-label="الصفحة السابقة">
            <ChevronRight size={20} aria-hidden="true" />
          </button>
          <span className="q2-small">
            الصفحة {arDigits(page)} <span aria-hidden="true">·</span> {arDigits(at + 1)} من {arDigits(pages.length)}
            {onPage ? <span aria-hidden="true"> · {arDigits(onPage)} كلمة</span> : null}
          </span>
          <button type="button" className="q2-icon-btn q2-press" disabled={listening || at === pages.length - 1} onClick={() => go(at + 1)} aria-label="الصفحة التالية">
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <div className="q2-tm-sheet" key={page}>
        {layout.isError ? (
          <Q2Error label="تعذّر فتح هذه الصفحة." onRetry={() => void layout.refetch()} />
        ) : !layout.data || (!font.data && !font.isError) ? (
          <div className="q2-madina is-blank" aria-busy="true" style={{ aspectRatio: "0.62" }}>
            <span className="q2-mwait" aria-hidden="true" />
          </div>
        ) : (
          <MadinaPageView
            page={page}
            meta={meta}
            data={layout.data}
            family={font.data ?? null}
            words={font.data ? undefined : wordText}
            next={nextStart(after.data)}
            current={null}
            selected={null}
            onAyah={() => undefined}
            glyphClass={glyphClass}
            onGlyph={onGlyph}
          />
        )}
      </div>
    </section>
  );
}
