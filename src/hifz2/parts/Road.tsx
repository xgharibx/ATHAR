/**
 * A fork from near: two places as two roads. Where both say the same they are one road, and where they part each has its
 * words on its own side, the first place on the right and the second on the left, all the way down.
 */
import * as React from "react";
import { Square, Volume2 } from "lucide-react";
import { arDigits } from "@/quran2/data/arabic";
import type { Piece, Roads } from "../fork/roads";
import { pageOfWord, placeName, signAfter, written, type Quran } from "../words";

export type Side = "a" | "b";
const SIDES: Side[] = ["a", "b"];

type Span = [number, number];
const list = ([from, to]: Span): number[] => Array.from({ length: to - from }, (_, i) => from + i);

/** The two threads between one row and the next: they part, they meet, or they go on as they are. `children`: what is said where they part. */
function Threads({ from, to, children }: { from: "one" | "two"; to: "one" | "two"; children?: React.ReactNode }) {
  const x = { one: [50, 50], two: [75, 25] } as const;
  const line = (i: 0 | 1) => {
    const [a, b] = [x[from][i], x[to][i]];
    return a === b ? `M${a} 0V30` : `M${a} 0C${a} 17 ${b} 13 ${b} 30`;
  };
  return (
    <div className={`hz-threads${children ? " is-wide" : ""}`}>
      <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
        <path className="is-a" d={line(0)} />
        <path className="is-b" d={line(1)} />
      </svg>
      {children}
    </div>
  );
}

export function Road({ quran, roads, at, slips, playing, now, onHear }: {
  quran: Quran;
  roads: Roads;
  /** The words at which it was slipped, in the first place and in the second; none for a fork that is not on the map. */
  at: [number[], number[]];
  /** What is said where it was slipped: «هنا اختلطا». */
  slips: string | null;
  playing: Side | null;
  /** The word the reciter is saying. */
  now: number;
  onHear: (side: Side) => void;
}) {
  const { q, pages } = quran;
  // While the two names are held at the top, no word is seen passing between them.
  const [held, setHeld] = React.useState(false);
  const before = React.useRef<HTMLElement>(null);
  const posts = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const top = Math.ceil(parseFloat(getComputedStyle(posts.current!).top) || 0);
    const look = new IntersectionObserver(([e]) => setHeld(!e!.isIntersecting && e!.boundingClientRect.top <= top + 1), { rootMargin: `-${top + 1}px 0px 0px 0px` });
    look.observe(before.current!);
    return () => look.disconnect();
  }, []);
  // The word he says stays in sight, under the two names.
  const box = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    const word = now < 0 ? null : box.current?.querySelector(".is-now");
    if (!word) return;
    const r = word.getBoundingClientRect();
    const top = posts.current!.getBoundingClientRect().bottom;
    if (r.top < top + 8 || r.bottom > window.innerHeight - 90) word.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [now]);
  const end = (w: number, side: Side | null) => <small key={`end${w}`} className={`hz-ayah${side ? ` is-${side}` : ""}`}>﴿{arDigits(q.ref(w)[1])}﴾</small>;
  /** Words of one road; `also`: the same words in the other one, for its own numbers and to follow the reciter there. */
  const words = (span: Span, side: Side | null, also: number | null = null) =>
    list(span).map((w, i) => {
      const twin = also === null ? -1 : also + i;
      const own = side !== null && roads.own.has(w);
      const lit = now === w || (now >= 0 && now === twin);
      // A sign of stopping belongs to both only when both have it there.
      const sign = signAfter(quran, w);
      return (
        <React.Fragment key={w}>
          {i ? " " : ""}
          <span className={`${own ? "is-own" : ""}${lit ? " is-now" : ""}` || undefined}>{written(quran, w)}{twin < 0 || signAfter(quran, twin) === sign ? sign : ""}</span>
          {q.endsAyah(w) ? <> {end(w, twin < 0 ? null : "a")}{twin >= 0 ? <> {end(twin, "b")}</> : null}</> : twin >= 0 && q.endsAyah(twin) ? <> {end(twin, "b")}</> : null}
        </React.Fragment>
      );
    });
  const here = (p: Piece) => p.kind === "part" && at.some((words, i) => words.some((w) => (i ? p.b : p.a)[0] <= w && (w < (i ? p.b : p.a)[1] || (p[SIDES[i]!][0] === p[SIDES[i]!][1] && w === p[SIDES[i]!][0]))));
  // Said once, at the first place where it is so.
  const marked = roads.pieces.findIndex(here);
  const shape = (p: Piece | undefined) => (p?.kind === "one" ? "one" : "two");
  /** The word by which each of the two is named: where it was slipped, or the first that both say. */
  const [a, b] = SIDES.map((side, i) => at[i]![0] ?? roads.pieces.find((p) => p.kind !== "part")?.[side][0] ?? roads[side][0]) as [number, number];
  const oneAyah = q.ayahOf(a) === q.ayahOf(b);

  return (
    <section className="hz-card hz-road" ref={box} aria-label="الموضعان جنبًا إلى جنب">
      <i ref={before} className="hz-before" aria-hidden="true" />
      <div className="hz-signposts" ref={posts} data-held={held || undefined}>
        {SIDES.map((side) => {
          const place = side === "a" ? a : b;
          const which = oneAyah ? (side === "a" ? "الموضع الأول" : "الموضع الثاني") : "";
          return (
            <button key={side} type="button" className={`hz-signpost is-${side}`} aria-pressed={playing === side} aria-label={playing === side ? "قف" : `اسمع ${placeName(q, place)}${which && `، ${which}`}`} onClick={() => onHear(side)}>
              <span><b>{placeName(q, place)}</b><small>{which || `الصفحة ${arDigits(pageOfWord(pages, place))}`}</small></span>
              {playing === side ? <Square size={16} fill="currentColor" aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      {roads.pieces.map((piece, i) => (
        <React.Fragment key={`${piece.a[0]}|${piece.b[0]}|${piece.kind}`}>
          <Threads from={shape(roads.pieces[i - 1])} to={shape(piece)}>{i === marked && slips ? <p className="hz-slipped">{slips}</p> : null}</Threads>
          {piece.kind === "one" ? (
            <p className="hz-q hz-one">{words(piece.a, null, piece.b[0])}</p>
          ) : (
            <div className={`hz-two-ways${here(piece) ? " is-here" : ""}${roads.lead && !i ? " is-lead" : ""}`}>
              {SIDES.map((side) =>
                piece[side][0] === piece[side][1] ? (
                  <i key={side} className={`hz-straight is-${side}`} role="img" aria-label={`${placeName(q, Math.max(0, piece[side][0] - 1))} يمضي بلا زيادة`} />
                ) : (
                  <p key={side} className={`hz-q is-${side}`}><span className="sr-only">{placeName(q, piece[side][0])}: </span>{words(piece[side], side)}</p>
                ),
              )}
            </div>
          )}
        </React.Fragment>
      ))}
    </section>
  );
}
