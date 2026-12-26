/** Today's lesson comes back: a minute from memory, some hours after it was learned. */
import { Mic } from "lucide-react";
import { minutes } from "../say";
import type { Back } from "../tend/back";
import { spansName } from "../tend/names";
import { spans } from "../tend/wird";
import type { Quran } from "../words";

export function BackCard({ quran, back, seconds, onRecite }: { quran: Quran; back: Back; seconds: number; onRecite: () => void }) {
  return (
    <section className="hz-card hz-night" aria-label="عودة الدرس">
      <div className="hz-head"><b>درس اليوم يعود إليك</b><span>{minutes(seconds)}</span></div>
      <p className="hz-line">{spansName(quran, spans(back.ids))} من حفظك. {back.due?.when === "sleep" ? "ما تتلوه قبل نومك يثبت في ليلتك." : "ما يعود بعد ساعات أثبت مما يُكرَّر في ساعته."}</p>
      <button type="button" className="hz-btn is-wide is-quiet" onClick={onRecite}><Mic size={18} aria-hidden="true" /> اتلُه الآن</button>
    </section>
  );
}
