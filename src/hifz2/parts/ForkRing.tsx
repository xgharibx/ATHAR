/**
 * The map of one's own forks: the mushaf as a ring, from al-Fatiha at the top around to an-Nas, lit where it is held, and
 * across it a thread for each fork, from the one place to the other. A thread is broken until both ways were recited
 * rightly, and whole and quiet once it is settled.
 */
import * as React from "react";
import type { Q2Meta } from "@/quran2/data/meta";
import { arDigits } from "@/quran2/data/arabic";
import type { QuranSounds } from "../ear/quran";
import type { Fork } from "../fork/map";

const SIZE = 320;
const MID = SIZE / 2;
/** The ring, and where the threads end. */
const R = 132;
const INNER = 122;
const LABEL = 150;
/** A touch this near a thread is meant for it. */
const REACH = 30;

type Point = [number, number];
/** A place of the mushaf on the ring: it goes round as one reads, to the left. */
const at = (share: number, r: number): Point => [MID - r * Math.sin(2 * Math.PI * share), MID - r * Math.cos(2 * Math.PI * share)];
const p = ([x, y]: Point): string => `${x.toFixed(1)} ${y.toFixed(1)}`;
const arc = (from: number, to: number): string => `M${p(at(from, R))}A${R} ${R} 0 ${to - from > 0.5 ? 1 : 0} 0 ${p(at(to, R))}`;

/** Two places on neighbouring pages would be one point: so far apart are the ends of a thread at least, as a share of the ring. */
const LEAST = 0.022;
/** A thread bends towards the middle, the more the further apart its ends are. */
function thread(a: number, b: number): { from: Point; bend: Point; to: Point } {
  const way = Math.min(Math.abs(a - b), 1 - Math.abs(a - b));
  const mid = Math.abs(a - b) > 0.5 ? (a + b + 1) / 2 : (a + b) / 2;
  const [x, y] = way < LEAST ? [mid - LEAST / 2, mid + LEAST / 2] : [a, b];
  return { from: at(x, INNER), bend: at(mid, INNER * Math.max(0.04, 0.5 - 1.4 * way)), to: at(y, INNER) };
}
const along = ({ from, bend, to }: ReturnType<typeof thread>, t: number): Point => [0, 1].map((i) => (1 - t) ** 2 * from[i]! + 2 * t * (1 - t) * bend[i]! + t * t * to[i]!) as Point;

export function ForkRing({ q, meta, held, forks, on, onPick, label }: {
  q: QuranSounds;
  meta: Q2Meta;
  held: Set<number>;
  forks: Fork[];
  /** The one that is looked at. */
  on: string | null;
  onPick: (key: string) => void;
  label: string;
}) {
  const juz = React.useMemo(() => [...meta.juz.map(([s, a]) => q.first(s, a) / q.words), 1], [q, meta]);
  /** What is held, in stretches. */
  const lit = React.useMemo(() => {
    const out: Array<[number, number]> = [];
    for (const id of [...held].sort((x, y) => x - y)) {
      const [from, to] = [q.ayahAt[id]! / q.words, q.ayahAt[id + 1]! / q.words];
      const last = out[out.length - 1];
      if (last && from - last[1] < 0.0005) last[1] = to;
      else out.push([from, to]);
    }
    return out;
  }, [q, held]);
  const threads = React.useMemo(() => forks.map((f) => ({ key: f.key, well: f.well, ...thread(f.a / q.words, f.b / q.words) })), [forks, q]);

  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const [x, y] = [((e.clientX - box.left) / box.width) * SIZE, ((e.clientY - box.top) / box.height) * SIZE];
    let best = REACH;
    let found: string | null = null;
    for (const t of threads) {
      for (let i = 0; i <= 20; i++) {
        const [u, v] = along(t, i / 20);
        const d = Math.hypot(u - x, v - y);
        if (d < best) [best, found] = [d, t.key];
      }
    }
    if (found) onPick(found);
  };
  // The one that is looked at lies over the others.
  const drawn = [...threads].sort((x, y) => Number(x.key === on) - Number(y.key === on) || y.well - x.well);
  return (
    <svg className={`hz-ring${on ? " has-on" : ""}`} viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={label} onPointerUp={pick}>
      {juz.slice(0, 30).map((from, i) => <path key={i} className="hz-ring-juz" d={arc(from + 0.0014, juz[i + 1]! - 0.0014)} />)}
      {lit.map(([from, to]) => <path key={from} className="hz-ring-held" d={arc(from + 0.0014, Math.max(from + 0.0024, to - 0.0014))} />)}
      {[0, 4, 9, 14, 19, 24].map((i) => {
        const [x, y] = at(juz[i]!, LABEL);
        return <text key={i} x={x.toFixed(1)} y={(y + 4).toFixed(1)} textAnchor="middle">{arDigits(i + 1)}</text>;
      })}
      {drawn.map((t) => (
        <g key={t.key} className={`hz-thread is-${t.well}${t.key === on ? " is-on" : ""}`}>
          <path d={`M${p(t.from)}Q${p(t.bend)} ${p(t.to)}`} />
          {[t.from, t.to].map((x, i) => <circle key={i} cx={x[0].toFixed(1)} cy={x[1].toFixed(1)} r={t.key === on ? 5 : 3} />)}
        </g>
      ))}
    </svg>
  );
}
