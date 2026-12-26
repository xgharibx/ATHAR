/** «ختمتي» on the Quran's home: how far it has come, what today asks for, and the last seven days of reading. */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useNoorStore } from "@/store/noorStore";
import { useTodayKey } from "@/hooks/useTodayKey";
import { parseDateKey } from "@/lib/dayBoundaries";
import { arCount, arDigits } from "../data/arabic";
import type { Q2Meta } from "../data/meta";
import { dayKey } from "../hooks";
import { countBits, decodeBits, khatmaPace, pageShares, planStart, TOTAL_AYAHS } from "../reading/khatma";
import { useQ2Store } from "../store";

const DAYS = ["ح", "ن", "ث", "ر", "خ", "ج", "س"];

export function ReadingCard({ meta }: { meta: Q2Meta }) {
  const navigate = useNavigate();
  const khatma = useQ2Store((s) => s.khatma);
  const readLog = useQ2Store((s) => s.readLog);
  const goal = useNoorStore((s) => s.khatmaDays);
  const goalFrom = useNoorStore((s) => s.khatmaStartISO);
  const now = parseDateKey(useTodayKey())!.getTime();
  const { ayahs, pages } = React.useMemo(() => {
    const bits = decodeBits(khatma.bits);
    return { ayahs: countBits(bits), pages: pageShares(meta, bits).filter((x) => x >= 1).length };
  }, [khatma.bits, meta]);
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - 6 + i);
    return { name: DAYS[d.getDay()]!, ayahs: readLog[dayKey(d)] ?? 0 };
  });
  const today = week[6]!.ayahs;
  const most = Math.max(10, ...week.map((d) => d.ayahs));
  const share = ayahs / TOTAL_AYAHS;
  const pace = goal && ayahs < TOTAL_AYAHS ? khatmaPace({ pagesRead: pages, startedAt: planStart(goalFrom, khatma.startedAt, now), goalDays: goal, now }) : null;
  const line =
    ayahs >= TOTAL_AYAHS ? "ختمتَ القرآن، تقبّل الله منك. ابدأ ختمة جديدة"
    : pace && !pace.ended ? `اقرأ اليوم ${arCount(pace.perDay, "صفحة واحدة", "صفحتين", "صفحات", "صفحة")} لتختم في موعدك`
    : pace ? `بقي من ختمتك ${arCount(pace.left, "صفحة واحدة", "صفحتان", "صفحات", "صفحة")}`
    : ayahs ? `أتممتَ ${arCount(pages, "صفحة واحدة", "صفحتين", "صفحات", "صفحة")} من ٦٠٤`
    : "ابدأ ختمة، ونوزّعها على أيامك";

  return (
    <button type="button" className="q2-card qh-khatma q2-press" onClick={() => navigate("/quran/khatma")}>
      <span className="qh-khatma-text">
        <b>ختمتي{share > 0 ? <em>{arDigits(Math.max(1, Math.floor(share * 100)))}٪</em> : null}</b>
        <span className="q2-bar"><span style={{ width: `${share * 100}%` }} /></span>
        <small>{line}</small>
      </span>
      {most > 10 || today ? <span className="qh-week" role="img" aria-label={today ? `قرأت اليوم ${arCount(today, "آية واحدة", "آيتين", "آيات", "آية")}` : "لم تقرأ اليوم بعد"}>
        {week.map((d, i) => (
          <span key={i} className={i === 6 ? "is-today" : ""}>
            <i style={{ height: d.ayahs ? `${Math.max(14, (d.ayahs / most) * 100)}%` : 0 }} />
            <small aria-hidden="true">{d.name}</small>
          </span>
        ))}
      </span> : null}
    </button>
  );
}
