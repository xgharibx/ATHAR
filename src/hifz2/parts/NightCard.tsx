/** «فاتك من ورد الليل»: what was left of it is open until Dhuhr, and then counts as if it had been said in the night. */
import { Mic } from "lucide-react";
import { minutes } from "../say";
import { spansName } from "../tend/names";
import type { Tend } from "../tend/useTend";
import type { Quran } from "../words";

export function NightCard({ quran, night, onRecite }: { quran: Quran; night: NonNullable<Tend["night"]>; onRecite: () => void }) {
  return (
    <section className="hz-card hz-night" aria-label="ورد الليل">
      <div className="hz-head"><b>فاتك من ورد الليل</b><span>{minutes(night.seconds)}</span></div>
      <p className="hz-line">{spansName(quran, night.left)}. يبقى لك إلى الظهر، ويُحسب كأنك قرأته من الليل.</p>
      <button type="button" className="hz-btn is-wide is-quiet" onClick={onRecite}><Mic size={18} aria-hidden="true" /> اتلُه الآن</button>
    </section>
  );
}
