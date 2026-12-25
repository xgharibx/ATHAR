/**
 * «اسأل أثر» inside a reader: a question about the ayah or the hadith on the
 * screen, answered in its place, without leaving the page. It is a talk like
 * any other: it stays in the list of talks, and goes on in «اسأل أثر» itself.
 */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUp, Fingerprint, MessagesSquare, Square } from "lucide-react";
import "@/styles/athar2.css";
import { usePrayerTimes } from "@/hooks/usePrayerTimes";
import type { ReportPlace } from "@/lib/companionReport";
import type { PrayerTimings } from "@/lib/prayerSchedule";
import { Answer } from "./Answer";
import { talkAt, UNDER } from "./arrived";
import { allowAsking, mayAsk } from "./consent";
import { useKeeps } from "./revise";
import { BehindSheet, LeaveSheet } from "./Sheets";
import { type Opened, SourceSheet } from "./Source";
import type { Turn } from "./talks";
import { useTalk } from "./useTalk";

export type AskHereProps = {
  /** Names the text the question is about, before the person's own words: «عن الآية ٢٥٥ من سورة البقرة». */
  subject: string;
  offers: string[];
  /** What the box is called: «سؤالك عن الآية». */
  label: string;
  place: ReportPlace; about: string;
};
export default function AskHere({ subject, offers, label, place, about }: AskHereProps) {
  const navigate = useNavigate(), timings = usePrayerTimes().data?.data?.timings as PrayerTimings | undefined, keeps = useKeeps();
  const go = React.useCallback((to: string) => navigate(to === "about" || to === "review" ? `/ask?${to}=1` : to), [navigate]);
  const { talk, asking, ask, stop, start, ...hands } = useTalk({ timings, go });
  const [input, setInput] = React.useState(""), [begun, setBegun] = React.useState(false), [waiting, setWaiting] = React.useState<string | null>(null);
  const [source, setSource] = React.useState<Opened | null>(null), [behind, setBehind] = React.useState<Turn | null>(null);
  // The first question names its text; those after it go on from there.
  const put = (q: string) => {
    if (!begun) { start(); setBegun(true); }
    setInput("");
    ask(begun ? q : `${subject}: ${q}`);
  };
  const send = (text: string) => { const q = text.trim(); if (!q || asking) return; if (mayAsk()) put(q); else setWaiting(q); };
  const turn = begun ? talk.turns.at(-1) : undefined;
  return (
    <div className="a2 stack-y-3" dir="rtl">
      <div className="a2-steps">
        {offers.map((o) => <button key={o} type="button" className="a2-chip min-h-11!" disabled={asking} onClick={() => send(o)}>{o}</button>)}
      </div>
      <form className="a2-bar flex items-center gap-1 p-1.5" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <input value={input} maxLength={600} onChange={(e) => setInput(e.target.value)} placeholder={label} aria-label={label} enterKeyHint="send" style={{ fontSize: "max(16px, 1rem)" }} className="a2-write min-h-11 min-w-0 flex-1 px-3 focus:outline-hidden" />
        {asking
          ? <button type="button" onClick={stop} aria-label="أوقف الجواب" className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-(--stroke)"><Square size={15} fill="currentColor" aria-hidden="true" /></button>
          : <button type="submit" disabled={!input.trim()} aria-label="اسأل" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-(--accent) text-(--on-accent) disabled:opacity-45"><ArrowUp size={19} aria-hidden="true" /></button>}
      </form>
      {turn ? (
        <article className="grid content-start gap-3" aria-label={turn.question}>
          <h3 className="a2-asked flex items-start gap-2 px-1"><Fingerprint className="mt-1.5 h-4 w-4 shrink-0 text-(--a2-gold)" aria-hidden="true" />{turn.question.startsWith(`${subject}: `) ? turn.question.slice(subject.length + 2) : turn.question}</h3>
          <Answer turn={turn} last hands={hands} send={send} open={setSource} behind={setBehind} go={go} keeps={keeps} place={place} about={about} />
          {asking ? null : <button type="button" className="a2-chip mx-auto min-h-11!" onClick={() => { navigate("/ask"); navigate(talkAt(talk.id), { state: UNDER }); }}><MessagesSquare aria-hidden="true" /> أكمل في «اسأل أثر»</button>}
        </article>
      ) : null}
      <SourceSheet opened={source} onClose={() => setSource(null)} />
      <BehindSheet turn={behind} onClose={() => setBehind(null)} />
      <LeaveSheet open={waiting !== null} onClose={() => { setInput(waiting ?? ""); setWaiting(null); }} onAllow={() => { const q = waiting; allowAsking(); setWaiting(null); if (q) put(q); }} />
    </div>
  );
}
