/** The cycle's length under the finger, from a week to a month; and what to do when the minutes do not carry it. */
import type * as React from "react";
import { arDigits } from "@/quran2/data/arabic";
import { aDay, everyDays } from "../say";
import { LEAST_CYCLE, MOST_CYCLE, type Wird, type Wish } from "../tend/wird";
import { Range } from "./Range";

export function Cycle({ wish, days, pages, onChange, onDone, children }: {
  wish: Wish;
  /** How long it is now, and how many pages go round in it. */
  days: number;
  pages: number;
  onChange: (days: number) => void;
  onDone?: (days: number) => void;
  children?: React.ReactNode;
}) {
  return (
    <section className="hz-card hz-set" aria-label="الدورة">
      <div className="hz-head"><b>الدورة: {everyDays(days)}</b><span>{aDay(pages, days)}</span></div>
      <Range label="طول الدورة" value={wish.cycle ?? Math.min(MOST_CYCLE, days)} min={LEAST_CYCLE} max={MOST_CYCLE} say={everyDays} onChange={onChange} onDone={onDone} />
      <div className="hz-ends" aria-hidden="true"><span>{arDigits(LEAST_CYCLE)}</span><span>{arDigits(MOST_CYCLE)}</span></div>
      {children}
    </section>
  );
}

/** Both ways out, when a day has not enough minutes for the cycle. */
export function Short({ wish, over, onChange }: { wish: Wish; over: NonNullable<Wird["over"]>; onChange: (patch: Partial<Wish>) => void }) {
  const enough = Math.ceil(over.minutes / 5) * 5;
  return (
    <div className="hz-short" role="status">
      <p>{wish.cycle ? `دورة ${everyDays(wish.cycle)} تحتاج ${arDigits(over.minutes)} دقيقة.` : `محفوظك يحتاج ${arDigits(over.minutes)} دقيقة ليعود كله في شهر.`} وبوقتك هذا تعود كل صفحة {everyDays(over.days)}.</p>
      <div className="hz-mark-actions">
        <button type="button" className="hz-chip" onClick={() => onChange({ minutes: enough })}>اجعل وقتي {arDigits(enough)} دقيقة</button>
        {wish.cycle && over.days <= MOST_CYCLE ? <button type="button" className="hz-chip" onClick={() => onChange({ cycle: null })}>أطِل الدورة</button> : null}
      </div>
    </div>
  );
}
