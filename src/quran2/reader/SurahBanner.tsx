/**
 * The title of a surah on the Madina page: a framed band with chamfered
 * corners, a lobed medallion holding the surah's name, and a roundel at each
 * end, revelation place at the start and the number of ayahs at the end,
 * joined to the medallion by a fine vine.
 *
 * Drawn in one SVG at about 8.6:1, the proportion of one printed line on a
 * phone, so it scales with the page and stays crisp. Its colours come
 * from the page's tone (cream, green or black): the frame takes the page's
 * rule colour, the ornament its gold, the words its ink.
 */
import type * as React from "react";
import { arDigits } from "../data/arabic";

type Props = { name: string; ayahs: number; type: "meccan" | "medinan" | string };

/** The banner's height in a 1000-wide drawing: one printed line on a phone. */
const H = 116;
const CY = H / 2;
/** The medallion: pointed ends, a small lobe above and below the middle. */
const MEDALLION =
  "M285 58C300 35 330 22 370 21H470C485 21 490 16 500 12C510 16 515 21 530 21H630C670 22 700 35 715 58C700 81 670 94 630 95H530C515 95 510 100 500 104C490 100 485 95 470 95H370C330 94 300 81 285 58Z";
const FRAME = "M18 6H982L994 18V98L982 110H18L6 98V18Z";
const INNER = "M25 13H975L987 25V91L975 103H25L13 91V25Z";
/** A vine from the roundel to the medallion's point, with a leaf on each swell. */
const VINE = "M856 58C838 40 818 40 799 58S761 76 742 58";
const LEAVES = ["M818 44c-7-10-3-18 7-19c1 9-1 16-7 19Z", "M780 72c7 10 3 18-7 19c-1-9 1-16 7-19Z"];
const FINIAL = "M715 58C724 50 734 50 745 58C734 66 724 66 715 58Z";
const R = 38;
const BEADS = Array.from({ length: 18 }, (_, i) => {
  const a = (i / 18) * Math.PI * 2;
  return [Math.cos(a) * (R + 5.5), Math.sin(a) * (R + 5.5)] as const;
});

function Roundel({ x, children }: { x: number; children: React.ReactNode }) {
  return (
    <g>
      {BEADS.map(([dx, dy], i) => (
        <circle key={i} cx={x + dx} cy={CY + dy} r={2.1} className="q2-sb-gold" />
      ))}
      <circle cx={x} cy={CY} r={R} className="q2-sb-disc" />
      <circle cx={x} cy={CY} r={R - 5.5} className="q2-sb-fine" />
      {children}
    </g>
  );
}

export function SurahBanner({ name, ayahs, type }: Props) {
  const place = type === "medinan" ? "مدنية" : "مكية";
  return (
    <svg className="q2-sbanner" viewBox={`0 0 1000 ${H}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
      <path d={FRAME} className="q2-sb-frame" />
      <path d={INNER} className="q2-sb-fine" />
      {/* One side is drawn and mirrored, so both ends match exactly. */}
      {[false, true].map((mirror) => (
        <g key={String(mirror)} transform={mirror ? "matrix(-1 0 0 1 1000 0)" : undefined}>
          <path d={VINE} className="q2-sb-vine" />
          {LEAVES.map((d) => <path key={d} d={d} className="q2-sb-gold" />)}
          <path d={FINIAL} className="q2-sb-gold" />
        </g>
      ))}
      <path d={MEDALLION} className="q2-sb-medallion" />
      <path d={MEDALLION} className="q2-sb-fine" transform={`translate(500 ${CY}) scale(0.95 0.85) translate(-500 -${CY})`} />
      <Roundel x={900}>
        <text x={900} y={CY + 1} className="q2-sb-small">{place}</text>
      </Roundel>
      <Roundel x={100}>
        <text x={100} y={CY - 13} className="q2-sb-tiny">آياتها</text>
        <text x={100} y={CY + 10} className="q2-sb-num">{arDigits(ayahs)}</text>
      </Roundel>
      <text x={500} y={CY + 2} className="q2-sb-name">سورة {name}</text>
    </svg>
  );
}
