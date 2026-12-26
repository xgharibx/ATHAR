/**
 * The small pictures on the doors of «الحفظ والتسميع». Each shows what is behind its door, and out of the
 * person's own data wherever there is any: their voice, what they hold, what they mixed up. All in the two
 * inks of the printed page, its gold and its green, and none of them moves by itself.
 */
import type { Glance } from "@/hifz2/glance";
import { arDigits } from "../data/arabic";
import { ayahIndex, juzRange, type Q2Meta } from "../data/meta";

const Drawing = ({ children, box = "0 0 120 64" }: { children: React.ReactNode; box?: string }) => <svg className="qh-pic" viewBox={box} aria-hidden="true">{children}</svg>;

/** A phone, locked, and the knock that goes from it to the ear. */
export const InPocket = () => (
  <Drawing>
    <rect className="p-face" x="80" y="5" width="30" height="54" rx="6.5" />
    <rect className="p-gold" x="89.5" y="30" width="11" height="9" rx="2.2" />
    <path className="p-goldline is-fine" d="M91.8 30v-2.6a3.2 3.2 0 0 1 6.4 0V30" />
    <path className="p-goldline is-fine" d="M69 25c-3.5 4-3.5 10 0 14M61.5 21c-5.5 6.5-5.5 15.5 0 22" />
    <path className="p-greenline" d="M20 25.5a13.5 13.5 0 1 1 27 0c0 10.5-10.5 11-10.5 20a7 7 0 0 1-13.5 1.5M41 25.5a7.5 7.5 0 0 0-15 0v1.5a4.2 4.2 0 1 1 0 8" />
  </Drawing>
);

/** Five ayahs on their thread: three are learned, and the fourth is being said. */
export const FiveByFive = () => (
  <Drawing>
    <path className="p-dim" d="M14 32h92" />
    <path className="p-greenline" d="M60 32h46" />
    {[106, 83, 60, 37, 14].map((x, i) => (
      <g key={x}>
        <circle className={i < 3 ? "p-green" : i === 3 ? "p-ring" : "p-hole"} cx={x} cy="32" r="10" />
        <text className={i < 3 ? "is-on" : ""} x={x} y="36" textAnchor="middle">{arDigits(i + 1)}</text>
      </g>
    ))}
  </Drawing>
);

/** Two ways that begin alike and part: their own, on the ring of the mushaf; or three, as they are drawn there. */
export function Forks({ forks, meta }: { forks: Glance["forks"]; meta: Q2Meta }) {
  const share = (ayah: string): number => {
    const [s, a] = ayah.split(":").map(Number) as [number, number];
    return s >= 1 && s <= 114 ? ayahIndex(meta, s, a) / 6236 : 0;
  };
  const pairs = forks.length ? forks.map(([x, y]) => [share(x), share(y)] as const) : ([[0.03, 0.2], [0.29, 0.62], [0.42, 0.93]] as const);
  const at = (t: number, r: number): string => `${(60 - r * Math.sin(2 * Math.PI * t)).toFixed(1)} ${(32 - r * Math.cos(2 * Math.PI * t)).toFixed(1)}`;
  return (
    <Drawing>
      <circle className="p-dim is-wide" cx="60" cy="32" r="28" />
      {pairs.map(([x, y], i) => {
        const [a, b] = Math.abs(x - y) < 0.03 ? [x - 0.02, y + 0.02] : [x, y];
        const way = Math.min(Math.abs(a - b), 1 - Math.abs(a - b));
        const mid = Math.abs(a - b) > 0.5 ? (a + b + 1) / 2 : (a + b) / 2;
        const ends = [at(a, 24), at(b, 24)].map((p) => p.split(" "));
        return (
          <g key={i} className={i ? "is-rest" : ""}>
            <path className="p-goldline" d={`M${at(a, 24)}Q${at(mid, 24 * Math.max(0.05, 0.5 - 1.3 * way))} ${at(b, 24)}`} />
            {ends.map(([cx, cy], k) => <circle key={k} className="p-gold" cx={cx} cy={cy} r={i ? 1.8 : 2.8} />)}
          </g>
        );
      })}
    </Drawing>
  );
}

/** A voice in strokes: the person's own, as it was on the page they recited last. */
const A_VOICE = [30, 90, 160, 210, 180, 120, 60, 40, 110, 190, 240, 200, 150, 90, 50, 35, 80, 150, 220, 235, 190, 130, 70, 45, 100, 170, 205, 150, 95, 40];
export function OwnVoice({ shape }: { shape: number[] | null }) {
  const from = shape && shape.length >= 12 ? shape : A_VOICE;
  const strokes = Array.from({ length: 30 }, (_, i) => from[Math.floor((i / 30) * from.length)]! / 255);
  return (
    <Drawing>
      {strokes.map((v, i) => {
        const h = 4 + v * 44;
        return <rect key={i} className={shape ? "p-green" : i > 12 ? "p-green" : "p-hole"} x={2 + i * 3.95} y={32 - h / 2} width="2.4" height={h} rx="1.2" />;
      }).reverse()}
    </Drawing>
  );
}

/** The thirty juz, each lit as far as it is held. */
export function Light({ held, meta }: { held: number[]; meta: Q2Meta }) {
  const shares = Array.from({ length: 30 }, (_, i) => {
    const [from, to] = juzRange(meta, i + 1);
    return held.filter((id) => id >= from && id <= to).length / (to - from + 1);
  });
  return (
    <Drawing>
      {shares.map((v, i) => {
        const [col, row] = [i % 10, Math.floor(i / 10)];
        const [x, y] = [109 - col * 11.6, 5 + row * 19];
        return (
          <g key={i}>
            <rect className="p-cell" x={x} y={y} width="9.4" height="16" rx="2.4" />
            {v > 0 ? <rect className="p-lamp" x={x} y={y + 16 * (1 - v)} width="9.4" height={16 * v} rx="2.4" /> : null}
          </g>
        );
      })}
    </Drawing>
  );
}

/** The day's prayers under their arches, and what each was given to recite. */
export const Praying = () => (
  <Drawing>
    {[102, 81, 60, 39, 18].map((x, i) => (
      <g key={x}>
        <path className={i === 3 ? "p-arch is-on" : "p-arch"} d={`M${x - 8} 58V28c0-9 4-14 8-18 4 4 8 9 8 18v30z`} />
        {i === 3 || i === 0 ? <path className="p-goldline" d={`M${x - 3.5} 36h7M${x - 3.5} 42h7M${x - 3.5} 48h4.5`} /> : null}
      </g>
    ))}
  </Drawing>
);

/** The nights of Ramadan around its crescent, and those in which the whole Quran has been gone over so far. */
export const Nights = () => (
  <Drawing>
    {Array.from({ length: 30 }, (_, i) => {
      const t = Math.PI * (1 - (i + 0.5) / 30);
      const [x, y] = [60 + 54 * Math.cos(t) * -1, 60 - 52 * Math.sin(t)];
      return <circle key={i} className={i < 11 ? "p-gold" : "p-hole"} cx={x.toFixed(1)} cy={y.toFixed(1)} r={i === 10 ? 3.4 : 2.2} />;
    })}
    <path className="p-green" d="M66 25a17 17 0 1 0 9.5 26.5A14 14 0 1 1 66 25z" />
  </Drawing>
);

/** A line of the page, and the ring a sheikh's pen drew round a word of it. */
export const ToSheikh = () => (
  <Drawing>
    <path className="p-dim is-text" d="M112 16H70M62 16H34M112 48H86M78 48H44" />
    <path className="p-line is-text" d="M112 32H92M50 32H26" />
    <path className="p-line is-text" d="M83 32H60" />
    <path className="p-redline" d="M86 32c0 6-7 9.5-15 9.5S57 38 57 32s7-9.5 15-9.5 13.5 3.2 14.5 7" />
    <path className="p-pen" d="M31 52l2.5-7L45 33.5a3 3 0 0 1 4.3 4.3L38 49.5z" />
  </Drawing>
);
