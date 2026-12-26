/** A day's minutes as one bar: the lesson, the near, the cycle and the weak, each in its colour and in proportion. */
import { ORDER, PARTS } from "../tend/names";
import type { Part } from "../tend/useTend";

export function DayBar({ time, done }: { time: Partial<Record<Part, number>>; done?: Partial<Record<Part, number>> }) {
  const list = ORDER.filter((p) => (time[p] ?? 0) > 0);
  return (
    <div className="hz-bar" aria-hidden="true">
      {list.map((p) => (
        <i key={p} data-part={p} style={{ flexGrow: Math.max(time[p]!, 20) }}>
          {done?.[p] ? <b style={{ width: `${Math.round(done[p]! * 100)}%` }} /> : null}
        </i>
      ))}
    </div>
  );
}

export function Legend({ parts }: { parts: Part[] }) {
  return (
    <ul className="hz-legend">
      {parts.map((p) => <li key={p}><i data-part={p} aria-hidden="true" />{PARTS[p]}</li>)}
    </ul>
  );
}
