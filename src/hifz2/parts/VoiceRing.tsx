/**
 * The mushaf as one voice: a stroke for each of the 604 pages, going round as one reads, as tall as the person's own
 * voice on it. A page nobody has said yet is a point; over those their sheikh accepted goes a line of its own.
 */
import * as React from "react";
import { arDigits } from "@/quran2/data/arabic";
import type { Mine } from "../mine/useMine";

const SIZE = 340;
const MID = SIZE / 2;
/** Where the strokes stand, and how tall they are. */
const R = 116;
const LEAST = 11;
const MOST = 31;
/** The sheikh's line, and the numbers of the juz. */
const OVER = 151;
const LABEL = 162;
const PAGES = 604;
/** A touch means the nearest page that is there, if it is this near (pages). */
const REACH = 14;

const at = (share: number, r: number): string => `${(MID - r * Math.sin(2 * Math.PI * share)).toFixed(2)} ${(MID - r * Math.cos(2 * Math.PI * share)).toFixed(2)}`;
const stroke = (page: number, from: number, to: number): string => `M${at((page - 0.5) / PAGES, from)}L${at((page - 0.5) / PAGES, to)}`;

export function VoiceRing({ mine, onPick, label, children }: {
  mine: Pick<Mine, "by" | "whole" | "heard" | "last">;
  onPick?: (page: number) => void;
  label: string;
  /** What stands in the middle. */
  children: React.ReactNode;
}) {
  const paths = React.useMemo(() => {
    let none = "";
    let part = "";
    let whole = "";
    let heard = "";
    let last: { page: number; r: number } | null = null;
    for (let page = 1; page <= PAGES; page++) {
      const placed = mine.by.get(page);
      if (!placed) {
        none += stroke(page, R, R + 2.5);
        continue;
      }
      // Each page has its own: a moment of its voice, another one on every page.
      const { shape } = placed[0]!.take;
      const k = (page * 7) % Math.max(1, shape.length);
      const loud = ((shape[k] ?? 128) + (shape[(k + 1) % shape.length] ?? 128)) / 510;
      const r = R + LEAST + (MOST - LEAST) * loud;
      if (mine.whole.has(page)) whole += stroke(page, R, r);
      else part += stroke(page, R, R + LEAST);
      if (mine.heard.has(page)) heard += stroke(page, OVER, OVER + 2.6);
      if (page === mine.last) last = { page, r: (mine.whole.has(page) ? r : R + LEAST) + 4 };
    }
    return { none, part, whole, heard, last };
  }, [mine]);

  const tip = paths.last && at((paths.last.page - 0.5) / PAGES, paths.last.r).split(" ");
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const [x, y] = [((e.clientX - box.left) / box.width) * SIZE - MID, ((e.clientY - box.top) / box.height) * SIZE - MID];
    if (Math.hypot(x, y) < R - 24) return;
    const share = (Math.atan2(-x, -y) / (2 * Math.PI) + 1) % 1;
    const page = share * PAGES + 0.5;
    let found = 0;
    let best = REACH;
    for (const p of mine.by.keys()) {
      const d = Math.min(Math.abs(p - page), PAGES - Math.abs(p - page));
      if (d < best) [best, found] = [d, p];
    }
    if (found) onPick?.(found);
  };
  return (
    <div className="hz-voice">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={label} onPointerUp={onPick ? pick : undefined}>
        <path className="hz-voice-none" d={paths.none} />
        <path className="hz-voice-part" d={paths.part} />
        <path className="hz-voice-mine" d={paths.whole} />
        <path className="hz-voice-heard" d={paths.heard} />
        {tip ? <circle cx={tip[0]} cy={tip[1]} r={2.6} /> : null}
        {[1, 5, 10, 15, 20, 25].map((juz) => {
          const [x, y] = at((juz - 1) / 30, LABEL).split(" ");
          return <text key={juz} x={x} y={Number(y) + 4} textAnchor="middle">{arDigits(juz)}</text>;
        })}
      </svg>
      <div className="hz-voice-mid">{children}</div>
    </div>
  );
}
