/**
 * The sheikh's slate: the printed page, and a touch on every word that needs a word from him. The same in his browser,
 * where nothing is installed (src/ard), and inside the app, when the phone is handed to him. It knows nothing of where
 * its page or its sound come from.
 */
import * as React from "react";
import { arDigits } from "@/quran2/data/arabic";
import type { Marks } from "./marks";
import { NOTICED, RIGHT, SLIP, TAJWEED, LONGEST, type Noticed, type Says } from "./post";
import { clock, NOTICES, SAYS, TAJWEED_NOTES } from "./tell";

/** Draws a printed page: `look` dresses a word, `onWord` tells which one was touched. */
export type PageView = (p: { page: number; look: (word: number) => string; onWord: (word: number) => void; focus: number }) => React.ReactNode;

/** The recitation's sound, if it is here. */
export type SlateVoice = { playing: boolean; now: number; toggle: () => void; from: (word: number) => void };

/** Of the words: their page, their text, their place («الملك ٣»), and when they are heard (seconds). */
export type Words = { page: (word: number) => number; text: (word: number) => string; place: (word: number) => string; time?: (word: number) => number | null };

export function Slate({ from, to, words, view, noticed, marks, onMark, voice, end, hint, live = false }: {
  /** The words recited, [from, to). */
  from: number;
  to: number;
  words: Words;
  view: PageView;
  noticed: Map<number, Noticed>;
  marks: Marks;
  onMark: (word: number, mark: { says: Says; note: string } | null) => void;
  voice?: SlateVoice;
  /** The way on, when he has finished. */
  end: { label: string; onEnd: () => void };
  hint: string;
  /** He marks while it is being recited: a word is marked at once, and the page follows him. */
  live?: boolean;
}) {
  const [first, last] = [words.page(from), words.page(to - 1)];
  const [page, setPage] = React.useState(first);
  const [on, setOn] = React.useState(-1);
  // The page goes along with the voice.
  const now = voice?.playing ? voice.now : -1;
  const heardOn = now >= 0 ? words.page(now) : 0;
  const [followed, setFollowed] = React.useState(0);
  if (heardOn && heardOn !== followed) {
    setFollowed(heardOn);
    if (heardOn !== page) setPage(heardOn);
  }

  const look = React.useCallback((w: number) => {
    if (w < from || w >= to) return "hz-out";
    const m = marks.get(w);
    const cls = m ? (m.says === SLIP ? "hz-wrong" : m.says === TAJWEED ? "hz-tajweed" : "hz-mended") : noticed.has(w) ? "hz-noticed" : "";
    return `${cls}${w === on ? " hz-lit" : ""}${w === now ? " hz-now" : ""}`;
  }, [from, to, marks, noticed, on, now]);
  const touch = React.useCallback((w: number) => {
    if (w < from || w >= to) return;
    setOn(w);
    // What Athar noticed he may find right: then nothing is said for him. Any other word he touches for a slip.
    if (!marks.has(w) && (live || !noticed.has(w))) onMark(w, { says: SLIP, note: "" });
  }, [from, to, marks, noticed, onMark, live]);

  const count = [...marks.values()].filter((m) => m.says !== RIGHT).length;
  return (
    <>
      <div className="hz-slate-page">{view({ page, look, onWord: touch, focus: now >= 0 ? now : on })}</div>
      {last > first ? (
        <div className="hz-pager">
          <button type="button" className="hz-icon" disabled={page === first} aria-label="الصفحة السابقة" onClick={() => setPage(page - 1)}><Arrow back /></button>
          <span>الصفحة {arDigits(page)}، {arDigits(page - first + 1)} من {arDigits(last - first + 1)}</span>
          <button type="button" className="hz-icon" disabled={page === last} aria-label="الصفحة التالية" onClick={() => setPage(page + 1)}><Arrow /></button>
        </div>
      ) : null}
      {on >= 0 ? (
        <WordCard
          key={on}
          text={words.text(on)}
          place={words.place(on)}
          time={words.time?.(on) ?? null}
          noticed={noticed.get(on) ?? null}
          mark={marks.get(on) ?? null}
          onMark={(m) => onMark(on, m)}
          onHear={voice ? () => voice.from(on) : undefined}
          onClose={() => setOn(-1)}
        />
      ) : (
        <div className="hz-dock hz-slate-dock">
          {voice ? <button type="button" className="hz-round" aria-label={voice.playing ? "أوقف الصوت" : "اسمع التلاوة"} onClick={voice.toggle}>{voice.playing ? <Stop /> : <Go />}</button> : null}
          <div className="hz-dock-text"><b>{count ? `${count === 1 ? "علامة واحدة" : count === 2 ? "علامتان" : `${arDigits(count)} علامات`}` : hint}</b>{count ? <small className="hz-dim">{hint}</small> : null}</div>
          <button type="button" className="hz-btn" onClick={end.onEnd}>{end.label}</button>
        </div>
      )}
    </>
  );
}

function WordCard({ text, place, time, noticed, mark, onMark, onHear, onClose }: {
  text: string;
  place: string;
  time: number | null;
  noticed: Noticed | null;
  mark: { says: Says; note: string } | null;
  onMark: (m: { says: Says; note: string } | null) => void;
  onHear?: () => void;
  onClose: () => void;
}) {
  const says = (x: Says) => onMark({ says: x, note: mark?.note ?? "" });
  const notes = (mark?.note ?? "").split("، ").filter(Boolean);
  const toggle = (x: string) => onMark({ says: TAJWEED, note: (notes.includes(x) ? notes.filter((n) => n !== x) : [...notes, x]).join("، ") });
  const choices: Says[] = noticed ? [SLIP, TAJWEED, RIGHT] : [SLIP, TAJWEED];
  return (
    <section className="hz-card hz-word-card" aria-label={`${text}، ${place}`}>
      <div className="hz-head">
        <b className="hz-q">{text}</b>
        <span>{place}{time !== null ? `، عند ${clock(time)}` : ""}</span>
        <button type="button" className="hz-icon" aria-label="تمّ" onClick={onClose}><Check /></button>
      </div>
      {noticed ? <p className="hz-dim">{NOTICES[noticed]}. {noticed === NOTICED.pause ? "" : "فما تقول أنت؟"}</p> : null}
      <div className="hz-mark-actions" role="group" aria-label="ما فيها؟">
        {choices.map((x) => <button key={x} type="button" className={`hz-chip is-says-${x}${mark?.says === x ? " is-on" : ""}`} aria-pressed={mark?.says === x} onClick={() => says(x)}>{x === TAJWEED ? "في التجويد" : SAYS[x]}</button>)}
        {onHear ? <button type="button" className="hz-chip" onClick={onHear}>اسمع من هنا</button> : null}
        {mark ? <button type="button" className="hz-chip" onClick={() => { onMark(null); onClose(); }}>لا شيء فيها</button> : null}
      </div>
      {mark?.says === TAJWEED ? (
        <div className="hz-mark-actions hz-notes" role="group" aria-label="في أي باب؟">
          {TAJWEED_NOTES.map((x) => <button key={x} type="button" className={`hz-chip${notes.includes(x) ? " is-on" : ""}`} aria-pressed={notes.includes(x)} onClick={() => toggle(x)}>{x}</button>)}
        </div>
      ) : null}
      {mark && mark.says !== RIGHT ? <input className="hz-input" type="text" maxLength={LONGEST.note} value={mark.note} placeholder="ملاحظة عليها، إن أحببت" aria-label="ملاحظة على الكلمة" onChange={(e) => onMark({ ...mark, note: e.target.value })} /> : null}
    </section>
  );
}

/** What he says of the whole of it. */
export type Verdict = { accepted: boolean | null; note: string; sheikh: string };

export function End({ words, marks, verdict, onVerdict, onBack, action, note, busy = false }: {
  words: Words;
  marks: Marks;
  verdict: Verdict;
  onVerdict: (v: Verdict) => void;
  onBack: () => void;
  action: { label: string; onDo: () => void };
  /** Under the button: where it goes. */
  note: string;
  busy?: boolean;
}) {
  const rows = [...marks].sort((a, b) => a[0] - b[0]);
  return (
    <div className="hz-scroll hz-slate-end">
      <section className="hz-card hz-set" aria-label="ما رأيك فيها؟">
        <div className="hz-head"><b>ما رأيك فيها؟</b></div>
        <div className="hz-verdict" role="radiogroup" aria-label="ما رأيك فيها؟">
          <button type="button" role="radio" aria-checked={verdict.accepted === true} className={verdict.accepted === true ? "is-on is-ok" : ""} onClick={() => onVerdict({ ...verdict, accepted: true })}><b>مقبولة</b><small>أتقنها، ولو بملاحظات</small></button>
          <button type="button" role="radio" aria-checked={verdict.accepted === false} className={verdict.accepted === false ? "is-on is-no" : ""} onClick={() => onVerdict({ ...verdict, accepted: false })}><b>يعيدها</b><small>بعد أن يراجعها</small></button>
        </div>
      </section>
      <section className="hz-card hz-set" aria-label="علاماتك">
        <div className="hz-head"><b>علاماتك</b><button type="button" className="hz-link" onClick={onBack}>عدّلها</button></div>
        {rows.length ? (
          <ul className="hz-says">
            {rows.map(([w, m]) => <li key={w}><b className="hz-q">{words.text(w)}</b><span>{words.place(w)}، {SAYS[m.says]}{m.note ? `: ${m.note}` : ""}</span></li>)}
          </ul>
        ) : <p className="hz-dim">لم تضع علامة على شيء.</p>}
      </section>
      <section className="hz-card hz-set">
        <label className="hz-field"><b>كلمة له</b><textarea className="hz-input" rows={3} maxLength={LONGEST.last} value={verdict.note} placeholder="إن أحببت" onChange={(e) => onVerdict({ ...verdict, note: e.target.value })} /></label>
        <label className="hz-field"><b>اسمك</b><input className="hz-input" type="text" maxLength={LONGEST.name} value={verdict.sheikh} placeholder="كما يعرفك" onChange={(e) => onVerdict({ ...verdict, sheikh: e.target.value })} /></label>
      </section>
      <button type="button" className="hz-btn is-wide" disabled={verdict.accepted === null || busy} onClick={action.onDo}>{action.label}</button>
      <p className="hz-dim hz-foot">{verdict.accepted === null ? "قل أولًا: مقبولة، أو يعيدها." : note}</p>
    </div>
  );
}

const Icon = ({ children }: { children: React.ReactNode }) => <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const Arrow = ({ back = false }: { back?: boolean }) => <Icon><path d={back ? "M9 6l6 6-6 6" : "M15 6l-6 6 6 6"} /></Icon>;
const Check = () => <Icon><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>;
const Go = () => <Icon><path d="M7 4.5v15l12-7.5z" fill="currentColor" /></Icon>;
const Stop = () => <Icon><path d="M8 5v14M16 5v14" strokeWidth="3" /></Icon>;
