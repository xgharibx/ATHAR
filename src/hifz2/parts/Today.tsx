/** «يومك»: the wird of the day on the first page. What is recited ticks itself, wherever it was recited from. */
import { Check, ChevronLeft, Headphones } from "lucide-react";
import { countDays, everyDays, minutes } from "../say";
import { useSettings } from "../settings";
import { allLeft, nameOf, partName, whatOf } from "../tend/names";
import type { Row, Tend } from "../tend/useTend";
import type { Span } from "../tend/wird";
import type { Quran } from "../words";
import { DayBar } from "./DayBar";

export function Today({ quran, tend, onRow, onAll, onPlan, onLight }: { quran: Quran; tend: Tend; onRow: (row: Row) => void; /** All that is left of it in one walk, for whoever recites with the phone in a pocket. */ onAll?: (spans: Span[]) => void; onPlan: () => void; onLight: () => void }) {
  const { rows, wird } = tend;
  const { plan } = useSettings();
  if (!wird) {
    return (
      <section className="hz-card hz-today">
        <p className="hz-line">{tend.held.length ? "لا شيء مطلوب اليوم." : "لم تخبرني بعد بما تحفظ."}</p>
        <div className="hz-mark-actions"><button type="button" className="hz-chip" onClick={onPlan}>خطتك</button></div>
      </section>
    );
  }
  const all = rows.reduce((n, r) => n + r.seconds, 0);
  const left = rows.reduce((n, r) => n + r.seconds * (1 - r.done), 0);
  const done = rows.every((r) => !r.left.length);
  const walk = onAll ? allLeft(quran, rows) : null;
  const asked = plan !== null && Math.abs(all / 60 - plan.minutes) < 1.5 ? "، كما طلبت" : "";
  return (
    <section className="hz-card hz-today" aria-labelledby="hz-today">
      <div className="hz-head"><b id="hz-today">{done ? "تمّ وردك اليوم" : "يومك"}</b><span>{done ? "تقبّل الله منك" : left < all - 30 ? `بقي ${minutes(left)}` : `${minutes(all)}${asked}`}</span></div>
      <DayBar time={Object.fromEntries(rows.map((r) => [r.part, r.seconds]))} done={Object.fromEntries(rows.map((r) => [r.part, r.done]))} />
      <div className="hz-rows">
        {rows.map((r) => (
          <button key={r.part} type="button" className="hz-row" disabled={!r.left.length} onClick={() => onRow(r)}>
            <i className="hz-dot" data-part={r.part} aria-hidden="true" />
            <span><b>{partName(r.part, wird)}: {nameOf(quran, r)}</b><small>{whatOf(r, wird, tend.back)}</small></span>
            {r.left.length ? <em>{minutes(r.seconds * (1 - r.done))}</em> : <Check size={18} aria-hidden="true" />}
            {r.left.length ? <ChevronLeft size={16} aria-hidden="true" /> : null}
          </button>
        ))}
      </div>
      {walk ? <button type="button" className="hz-btn is-wide is-quiet" onClick={() => onAll!(walk.spans)}><Headphones size={18} aria-hidden="true" /> كله في مشية واحدة، {minutes(walk.seconds)}</button> : null}
      {tend.later ? <p className="hz-dim">خطتك الجديدة من الغد، فقد بدأتَ ورد اليوم.</p>
        : wird.over && wird.night ? <p className="hz-dim">عَرْضة الليلة أطول من وقتك في خطتك. اعرض منها ما تيسّر، وما بقي يُقسَم على الليالي.</p>
        : wird.over ? <p className="hz-dim">وقتك لا يحمل {plan?.cycle ? `دورة ${everyDays(plan.cycle)}` : "محفوظك في شهر"}، فتعود كل صفحة {everyDays(wird.over.days)}. في «خطتك» ما يصلحه.</p>
        : wird.round > wird.days ? <p className="hz-dim">دورتك هذه المرة {countDays(wird.round)}. ولا يتراكم عليك شيء.</p>
        : wird.lightened ? <p className="hz-dim">خفّفتُ الجديد اليوم لنصون ما مضى.</p> : null}
      <div className="hz-mark-actions">
        <button type="button" className="hz-chip" onClick={onLight}>نور محفوظك</button>
        <button type="button" className="hz-chip" onClick={onPlan}>خطتك</button>
      </div>
    </section>
  );
}
