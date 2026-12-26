/** A lesson on the page: its pieces, how much of them is for today, and where it stopped. */
import { getProgress } from "../db";
import { stops } from "../silent";
import type { Span } from "../tend/wird";
import type { Quran } from "../words";
import { loadBreaths, type Breaths } from "./breaths";
import { piecesOf, todays, type Piece } from "./pieces";

export type LessonPlan = {
  /** Its ayahs, [from, to). */
  span: Span;
  pieces: Piece[];
  /** Today's pieces, [from, to): what is before them was learned already. */
  from: number;
  to: number;
  breaths: Breaths;
};

export async function loadLesson(quran: Quran, span: Span, most: number): Promise<LessonPlan> {
  const [breaths, progress] = await Promise.all([loadBreaths(), getProgress()]);
  const pieces = piecesOf(quran.q, breaths, span, stops(quran.q, quran.text));
  const done = progress.find((p) => p.span[0] === span[0] && p.span[1] === span[1])?.done ?? 0;
  const from = done < pieces.length ? done : 0;
  return { span, pieces, from, to: todays(pieces, from, most), breaths };
}
