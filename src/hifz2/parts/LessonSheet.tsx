/** «الدرس», for now: the new ayahs to read and to hear, and then to say from memory. Said without a word given, they are held from then on, and near. */
import * as React from "react";
import { Mic, Pause, Volume2 } from "lucide-react";
import { newAyahs } from "../say";
import { getSettings } from "../settings";
import type { Span } from "../tend/wird";
import { allowSound, ReciterVoice } from "../voice";
import { rangeName, type Quran } from "../words";
import { AyahLines } from "./AyahLines";

export function LessonView({ quran, span, onRecite }: { quran: Quran; span: Span; onRecite: () => void }) {
  const { q, meta } = quran;
  const [reciter] = React.useState(() => new ReciterVoice(q, getSettings().reciter));
  const [on, setOn] = React.useState(false);
  const [silent, setSilent] = React.useState(false);
  React.useEffect(() => () => reciter.hush(), [reciter]);
  const ids = Array.from({ length: span[1] - span[0] }, (_, i) => span[0] + i);
  const words = (id: number) => Array.from({ length: q.ayahAt[id + 1]! - q.ayahAt[id]! }, (_, i) => q.ayahAt[id]! + i);
  const hear = async () => {
    if (on) return reciter.hush();
    allowSound();
    setOn(true);
    setSilent(!(await reciter.say(ids.flatMap(words))));
    setOn(false);
  };
  return (
    <div className="hz-part">
      <h2>{rangeName(q, meta, q.ayahAt[span[0]]!, q.ayahAt[span[1]]!)}</h2>
      <p className="hz-dim">{newAyahs(ids.length)}. اقرأها واسمعها حتى تثبت، ثم اتلُها من حفظك.</p>
      <AyahLines quran={quran} list={[span]} />
      {silent ? <p className="hz-dim" role="alert">لم يصل صوت القارئ. تأكد من الاتصال.</p> : null}
      <div className="hz-dock-row">
        <button type="button" className="hz-btn" onClick={onRecite}><Mic size={19} aria-hidden="true" /> اتلُها من حفظك</button>
        <button type="button" className="hz-btn is-quiet" onClick={() => void hear()}>{on ? <Pause size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />} {on ? "أوقف" : "اسمعها"}</button>
      </div>
    </div>
  );
}
