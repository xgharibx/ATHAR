/**
 * The words of a lesson as the learner may see them: all of them while the teacher speaks,
 * then fewer, then none until each is said. A blank keeps the place of its word.
 */
import * as React from "react";
import { arDigits } from "@/quran2/data/arabic";
import type { LessonShown } from "../lesson/lesson";
import type { Piece } from "../lesson/pieces";
import { signAfter, written, type Quran } from "../words";

const inside = (w: number, span: [number, number] | null) => span !== null && w >= span[0] && w < span[1];

/** How a word stands on the page. */
function lookOf(s: LessonShown, w: number, begins: Set<number>): string {
  const { task, sitting, says, saying, lead, came, slips } = s;
  if (!task) return "";
  if (w === saying) return "is-now";
  // What came of the turn is seen with all of its words.
  if (came === "again" || (came === "right" && !sitting)) return slips.includes(w) ? "is-wrong" : "";
  if (came === "unheard" && slips.length) return slips.includes(w) ? "is-unsure" : "";
  if (inside(w, says)) return "";
  const look = sitting?.look(w);
  if (look === "wrong" || look === "asked") return look === "asked" ? "is-blank is-asked" : "is-wrong";
  if (look === "given") return inside(w, lead) ? "" : "is-given";
  if (look === "said" || look === "mended" || look === "vague") return "is-said";
  const shown = task.step === "whole" || task.step === "hear" || task.step === "echo" || inside(w, lead) || (task.step === "fade" && begins.has(w));
  if (shown) return inside(w, task.words) ? (sitting ? "is-coming" : "") : "is-out";
  return look === "heard" ? "is-blank is-heard" : "is-blank";
}

export function LessonWords({ quran, pieces, s }: { quran: Quran; pieces: Piece[]; s: LessonShown }) {
  const { q } = quran;
  const box = React.useRef<HTMLDivElement>(null);
  const { task, sitting, saying } = s;
  const mine = task ? pieces.slice(task.since, task.piece + 1) : [];
  const from = mine[0]?.from ?? 0;
  const to = mine[mine.length - 1]?.to ?? 0;
  const begins = new Set(mine.flatMap((p) => p.breaths.map((b) => b[0])));
  const at = saying >= 0 ? saying : (sitting?.shown.last ?? -1);

  // In a long stretch the word reached stays in sight.
  React.useEffect(() => {
    const el = box.current;
    const word = at < 0 ? null : el?.querySelector<HTMLElement>(`[data-w="${at}"]`);
    if (!el || !word || el.scrollHeight <= el.clientHeight + 4) return;
    el.scrollTo({ top: word.offsetTop - el.clientHeight * 0.4, behavior: "smooth" });
  }, [at]);
  React.useEffect(() => {
    box.current?.scrollTo({ top: 0 });
  }, [from, to]);

  const n = to - from;
  const words = Array.from({ length: n }, (_, i) => from + i);
  return (
    <div className={`hz-learn-words hz-q is-${n > 34 ? "long" : n > 16 ? "some" : n > 8 ? "ten" : n > 4 ? "few" : "one"}`} ref={box} dir="rtl">
      {words.map((w) => {
        const look = lookOf(s, w, begins);
        const sign = signAfter(quran, w);
        return (
          <React.Fragment key={w}>
            <span className={`hz-w ${look}`} data-w={w} aria-hidden={look.includes("is-blank") || undefined}>{written(quran, w)}{sign ? <span className="q2-mark"> {sign}</span> : null}</span>
            {q.endsAyah(w) ? <small className="hz-end">﴿{arDigits(q.ref(w)[1])}﴾</small> : null}{" "}
          </React.Fragment>
        );
      })}
    </div>
  );
}
