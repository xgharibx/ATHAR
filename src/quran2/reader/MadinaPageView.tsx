/**
 * One page of «مصحف المدينة», laid out like the printed page: the juz' named
 * in words at the top right and the surah at the top left; the fifteen lines
 * in the King Fahd Complex's page font (plain, or with the
 * tajweed colours); the surah titles in their cartouche; the hizb marks in the
 * margin; and the page number under the frame. Every glyph is touchable (it
 * opens its ayah); the ayah being recited is lit; a chosen ayah is marked.
 */
import * as React from "react";
import { hizbQuarterOf, juzOf, pageRange, refFromIndex, type Q2Meta } from "../data/meta";
import { arDigits } from "../data/arabic";
import { juzName, quarterLabel } from "../data/divisions";
import { madinaFontPalette, madinaLines, type MadinaGlyph, type MadinaPage } from "../data/madina";
import type { Q2MarkColor, Q2NightTone } from "../store";
import { SurahBanner } from "./SurahBanner";

/**
 * Shrink a line wider than the page, so every line stays whole. The shrink is
 * a share of the page's own size (em): a line's width follows its font size
 * whatever the phone's text zoom does to it, so it comes out exactly as wide
 * as the page. (A size in px read back from the page already holds the zoom,
 * and the zoom then applies again: at 200% every line came out twice as wide.)
 */
function useFit(ref: React.RefObject<HTMLElement | null>, key: string) {
  React.useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const fit = () => {
      root.querySelectorAll<HTMLElement>(".q2-mline.is-glyphs").forEach((line) => {
        line.style.fontSize = "";
        const room = line.clientWidth;
        let natural = 0;
        for (const child of Array.from(line.children) as HTMLElement[]) natural += child.offsetWidth;
        if (natural > room && room > 0) line.style.fontSize = `${(room / natural).toFixed(4)}em`;
      });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(root);
    void document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [ref, key]);
}

export const MadinaPageView = React.memo(function MadinaPageView({ page, meta, data, family, words, next, current, selected, colors, tone, onAyah, side, glyphClass, onGlyph, only }: {
  page: number;
  meta: Q2Meta;
  data: MadinaPage;
  /** The page's own font; none while it cannot be had (offline, never opened): the words are then written in the section's Quran font, on the same lines. */
  family: string | null;
  /** The word to write for a glyph when there is no page font. */
  words?: (s: number, a: number, n: number) => string | undefined;
  next: { s: number; line: number } | null;
  /** The ayah being recited ("s:a"). */
  current: string | null;
  /** The ayah opened ("s:a"). */
  selected: string | null;
  /** Your colours on ayahs ("s:a" → colour). */
  colors?: Record<string, Q2MarkColor | undefined>;
  /** The night page's ink (the tajweed font's night palette follows it). */
  tone?: Q2NightTone;
  onAyah: (s: number, a: number) => void;
  /** The page's outer edge, where its margin marks go (right for odd pages, as the mushaf opens). */
  side?: "right" | "left";
  /** Reciting: more classes for a glyph (hidden, said, a mistake…), and what touching it does. */
  glyphClass?: (g: MadinaGlyph) => string;
  onGlyph?: (g: MadinaGlyph) => void;
  /** Some of its lines alone, [from, to) of its fifteen: a window on the page, without its head, foot and margin. */
  only?: [number, number];
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  useFit(ref, `${page}:${family ?? "text"}`);
  const lines = React.useMemo(() => madinaLines(data, next), [data, next]);
  const [first, last] = pageRange(meta, page);
  const [s0, a0] = refFromIndex(meta, first);
  const [s1, a1] = refFromIndex(meta, last);
  const opening = page <= 2;
  const shown = only ? lines.slice(...only) : opening ? lines.slice(0, 8) : lines;
  const outer = side ?? (page % 2 ? "right" : "left");

  // The hizb quarters that begin on this page, at the line of their first word.
  const marks = React.useMemo(() => {
    const out: Array<{ line: number; label: string }> = [];
    const qFirst = hizbQuarterOf(meta, s0, a0);
    const qLast = hizbQuarterOf(meta, s1, a1);
    for (let q = qFirst; q <= qLast; q++) {
      const [qs, qa] = meta.hizbQuarters[q - 1]!;
      const glyph = data.glyphs.find((g) => g.s === qs && g.a === qa && g.n <= 1);
      if (!glyph) continue;
      out.push({ line: glyph.line, label: quarterLabel(q) });
    }
    return out;
  }, [meta, data.glyphs, s0, a0, s1, a1]);

  const headSurah = meta.surahs[s0 - 1]!.name;

  return (
    <article className={`q2-madina${opening ? " is-opening" : ""}${only ? " is-window" : ""} is-${outer}`} aria-label={`الصفحة ${page} من مصحف المدينة`} ref={ref}>
      {only ? null : (
        <header className="q2-madina-head">
          <span>{juzName(juzOf(meta, s0, a0))}</span>
          <span>سورة {headSurah}</span>
        </header>
      )}
      <div className="q2-mframe">
        <div className={`q2-madina-lines${family ? "" : " is-text"}`} style={family ? { fontFamily: `"${family}"`, fontPalette: madinaFontPalette(family, tone) } : undefined}>
          {shown.map((line, i) => {
            if (line.kind === "surah") {
              const surah = meta.surahs[line.s - 1]!;
              return (
                <div key={i} className="q2-mline is-surah" role="heading" aria-level={2} aria-label={`سورة ${surah.name}`}>
                  <SurahBanner name={surah.name} ayahs={surah.ayahs} type={surah.type} />
                </div>
              );
            }
            if (line.kind === "basmala") return <div key={i} className="q2-mline is-basmala">بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ</div>;
            if (line.kind === "blank") return <div key={i} className="q2-mline" aria-hidden="true" />;
            return (
              <div key={i} className="q2-mline is-glyphs">
                {line.glyphs.map((g, j) => {
                  const key = `${g.s}:${g.a}`;
                  const color = colors?.[key];
                  const cls = ["q2-glyph", g.n === 0 ? "is-end" : "", color ? `q2-hl-${color}` : "", current === key ? "is-now" : "", selected === key ? "is-sel" : "", glyphClass?.(g) ?? ""].join(" ");
                  return (
                    <span key={j} className={cls} data-ayah={key} data-word={g.n ? `${key}:${g.n}` : undefined} onClick={() => (onGlyph ? onGlyph(g) : onAyah(g.s, g.a))}>
                      {family ? g.code : g.n === 0 ? `۝${arDigits(g.a)}` : words?.(g.s, g.a, g.n) ?? ""}
                    </span>
                  );
                })}
              </div>
            );
          })}
        </div>
        {!opening && !only
          ? marks.map((m) => (
              <span key={m.label} className="q2-hizb" style={{ top: `${((m.line - 0.5) / 15) * 100}%` }} title={m.label}>
                <span>{m.label}</span>
              </span>
            ))
          : null}
      </div>
      {only ? null : (
        <footer className="q2-madina-foot">
          <span className="q2-madina-num">{arDigits(page)}</span>
        </footer>
      )}
    </article>
  );
});
