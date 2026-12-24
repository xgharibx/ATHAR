/** An ayah as the mushaf writes it, and a real reciter to hear it from: the one who is chosen there. */
import * as React from "react";
import { BookOpenText, Check, Square, UserRound, Volume2 } from "lucide-react";
import { toast } from "react-hot-toast";
import { Modal } from "@/components/ui/Modal";
import { Q2_RECITERS } from "@/quran2/data/timings";
import { useQ2Store } from "@/quran2/store";
import { hushRecital, recite, useReciting } from "./recital";
import { type Opened, SheetHead } from "./Source";
import type { Ayah } from "./types";

const nameOf = (reciter: number): string => Q2_RECITERS.find((r) => r.id === reciter)?.name ?? "قارئ";
/** Whose voice recites, here and in the mushaf. */
function Reciters({ open, onClose, onChosen }: { open: boolean; onClose: () => void; onChosen: (id: number) => void }) {
  const chosen = useQ2Store((s) => s.prefs.reciter);
  return (
    <Modal open={open} onClose={onClose} ariaLabel="القارئ" portalClassName="z-(--z-cover-sheet)" focusSheetOnOpen>
      <SheetHead onClose={onClose}><h2 className="a2-lead">القارئ</h2><p className="a2-note">يتلو الآيات في جواب أثر، وفي المصحف.</p></SheetHead>
      <div className="a2 min-h-0 flex-1 overflow-y-auto px-5 pb-7" dir="rtl" role="radiogroup" aria-label="القارئ">
        {Q2_RECITERS.map((r) => <button key={r.id} type="button" role="radio" aria-checked={r.id === chosen} onClick={() => onChosen(r.id)} className="a2-row flex min-h-12 w-full items-center gap-3 text-start"><span className="a2-words flex-1">{r.name}<span className="a2-note ms-2">{r.style}</span></span>{r.id === chosen ? <Check className="h-5 w-5 text-(--a2-gold)" aria-hidden="true" /> : null}</button>)}
      </div>
    </Modal>
  );
}

export function VerseFigure({ verse, open }: { verse: Ayah; open: (o: Opened) => void }) {
  const reciter = useQ2Store((s) => s.prefs.reciter), setPrefs = useQ2Store((s) => s.setPrefs), now = useReciting(), on = now?.id === verse.id, [choosing, setChoosing] = React.useState(false), parts = verse.text.split("۝");
  const hear = (by: number) => void recite([verse], by).then((how) => { if (how === "unheard") toast.error("تعذّر تشغيل الآية. تحقّق من اتصالك."); });
  return (
    <figure className={`a2-box${on ? " is-heard" : ""}`}>
      {/* Of several ayahs, the one that is heard now stands out. */}
      <blockquote className="a2-verse">{on && parts.length > 1 ? parts.map((t, i) => <span key={i} className={i === now.at ? "is-now" : ""}>{i ? "۝" : ""}{t}</span>) : verse.text}</blockquote>
      {on ? <p className="a2-heard"><span role="status">يتلو: {nameOf(reciter)}</span><button type="button" className="a2-chip min-h-11!" onClick={() => { hushRecital(); setChoosing(true); }}><UserRound aria-hidden="true" /> غيّر القارئ</button></p> : null}
      <figcaption className="a2-foot">
        <span className="a2-note me-auto">{verse.name}</span>
        <button type="button" className="a2-chip" onClick={() => (on ? hushRecital() : hear(reciter))}>{on ? <Square aria-hidden="true" /> : <Volume2 aria-hidden="true" />} {on ? "أوقف" : "استمع"}</button>
        <button type="button" className="a2-chip is-gold" onClick={() => open({ item: verse, marks: [] })}><BookOpenText aria-hidden="true" /> التفسير</button>
      </figcaption>
      <Reciters open={choosing} onClose={() => setChoosing(false)} onChosen={(id) => { setPrefs({ reciter: id }); setChoosing(false); hear(id); }} />
    </figure>
  );
}
