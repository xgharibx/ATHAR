/** «ميزان الجديد»: what this pace of learning will ask for after a month, three, six and a year, against the minutes given. */
import { arDigits } from "@/quran2/data/arabic";
import { costAfter, lasts, sum, type Cost } from "../tend/balance";
import { MOST_CYCLE, type Wish } from "../tend/wird";
import { countMonths, everyDays } from "../say";
import { Legend } from "./DayBar";

const WHEN: Array<[number, string]> = [[1, "بعد شهر"], [3, "٣ أشهر"], [6, "٦ أشهر"], [12, "سنة"]];
const HEIGHT = 168;

export function Balance({ wish, held, pace, days }: { wish: Wish; held: number; pace: number; days: number }) {
  const o = { held, pace, fresh: wish.fresh, cycle: days };
  const costs = WHEN.map(([m]) => costAfter(m, o));
  const top = Math.max(wish.minutes, ...costs.map(sum)) * 1.16;
  const px = (v: number) => (v / top) * HEIGHT;
  const kept = lasts(wish.minutes, o);
  const longest = lasts(wish.minutes, { ...o, cycle: MOST_CYCLE });
  const many = (n: number) => (n > 24 ? "سنين" : countMonths(n));
  const say = !Number.isFinite(kept)
    ? "يتسع له وقتك دائمًا."
    : kept >= 12
      ? "يتسع له وقتك سنة وأكثر."
      : longest <= 0
        // The near review grows with the first lessons: today may still have room.
        ? `وقتك يضيق عن هذا ${sum(costAfter(0, { ...o, cycle: MOST_CYCLE })) <= wish.minutes ? "بعد أيام" : "من الآن"}، فيُخفَّف الجديد ليبقى ما تحفظ.`
        : wish.cycle || longest <= kept
          ? `يتسع له وقتك ${many(Math.max(1, kept))}. وقبل أن يضيق، نخفّف الجديد لنصون ما مضى.`
          : `يتسع له وقتك ${many(longest)}، وتطول الدورة شيئًا فشيئًا حتى ٣٠ يومًا. ثم نخفّف الجديد لنصون ما مضى.`;
  return (
    <section className="hz-card hz-balance" aria-label="ميزان الجديد">
      <div className="hz-head"><b>ما يطلبه منك هذا</b><span>دقائق في اليوم، بدورة {everyDays(days)}</span></div>
      <div className="hz-cols" style={{ height: HEIGHT + 22 }}>
        <div className="hz-limit" style={{ bottom: px(wish.minutes) }}><span>وقتك {arDigits(wish.minutes)}</span></div>
        {costs.map((c, i) => <Column key={WHEN[i]![0]} c={c} px={px} name={WHEN[i]![1]} />)}
      </div>
      <div className="hz-when" aria-hidden="true">{WHEN.map(([m, name]) => <span key={m}>{name}</span>)}</div>
      <Legend parts={["fresh", "near", "cycle"]} />
      <p className="hz-say">{say}</p>
      <p className="hz-dim">حساب تقديري: صفحة تُحفظ في {arDigits(20)} دقيقة تُراجَع في دقيقتين، وبسرعتك أنت حين أعرفها.</p>
    </section>
  );
}

function Column({ c, px, name }: { c: Cost; px: (v: number) => number; name: string }) {
  const all = Math.round(sum(c));
  const m = (v: number) => arDigits(Math.round(v));
  return (
    <div className="hz-col" role="img" aria-label={`${name}: ${arDigits(all)} دقيقة. الدرس ${m(c.lesson)}، والقريب ${m(c.near)}، والدورة ${m(c.cycle)}.`} title={`الدرس ${m(c.lesson)}، القريب ${m(c.near)}، الدورة ${m(c.cycle)}`}>
      <b>{arDigits(all)}</b>
      <i data-part="cycle" style={{ height: px(c.cycle) }} />
      <i data-part="near" style={{ height: px(c.near) }} />
      <i data-part="fresh" style={{ height: px(c.lesson) }} />
    </div>
  );
}
