/**
 * «اسأل أثر». Ask, watch what it opens, and read an answer whose every
 * sentence carries the mark of its source. Ask for something to be done, and
 * the phone does it, with a way back. When it can't be reached, the librarian
 * looks in the phone's own books, and says that no AI took part.
 */
import { isTouchScreen } from "@/lib/touchScreen";
import * as React from "react";
import { Capacitor } from "@capacitor/core";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowUp, Mic, PencilLine, Plus, Square } from "lucide-react";
import "@/styles/athar2.css";
import { AtharLogo } from "@/components/brand/AtharLogo";
import { usePrayerTimes } from "@/hooks/usePrayerTimes";
import type { PrayerTimings } from "@/lib/prayerSchedule";
import { useQ2Store } from "@/quran2/store";
import { looksSent } from "../../supabase/functions/athar2/check";
import { AboutSheet } from "./AboutSheet";
import { Answer } from "./Answer";
import { talkAt, UNDER } from "./arrived";
import { AskBar } from "./AskBar";
import { allowAsking, allowHearing, mayAsk, mayHear } from "./consent";
import { type EarKind, earsHere } from "./ear";
import { FRIDAY, sawFriday } from "./fridays";
import { CHECK_THIS } from "./offers";
import { type Arrived, bringKeyboard, useArrivals } from "./outside";
import { sentLine } from "./read";
import { hushRecital, recite, versesOf } from "./recital";
import { ReceivedSheet } from "./Received";
import { KeptSheet, ReviewStage } from "./Review";
import { useKeeps } from "./revise";
import { syncReviseReminder } from "./reviseReminder";
import { closeTalk, draft, Running } from "./running";
import { BehindSheet, HearingLeaveSheet, LeaveSheet } from "./Sheets";
import { type Opened, SourceSheet } from "./Source";
import type { Turn } from "./talks";
import { TalksPanel } from "./TalksPanel";
import { useTalk } from "./useTalk";
import { useVoice } from "./useVoice";
import { Message } from "./Verdict";
import { VoiceStageView } from "./Voice";
import { Welcome } from "./Welcome";

const calm = (): boolean => document.documentElement.classList.contains("reduce-motion");

/** Only a build made to measure how voices are heard has it: a released one leaves it out whole. */
const VoiceExam = import.meta.env.VITE_VOICE_EXAM === "on" ? React.lazy(() => import("./VoiceExam")) : null;

/**
 * /ask is the page before the first question, and always opens empty. Each talk
 * has an address of its own, /ask?talk=…, one step above it: so whichever way
 * they go back (the phone's button, the swipe, the arrow), the talk gives way to
 * the empty page, and only from there do they leave. The talk itself goes on
 * (running.ts), and the empty page leads back to it.
 */
export function AskPage() {
  const navigate = useNavigate(), [params, setParams] = useSearchParams(), { key: arrival, state } = useLocation(), id = params.get("talk"), under = Boolean((state as { under?: boolean } | null)?.under);
  const timings = usePrayerTimes().data?.data?.timings as PrayerTimings | undefined, [about, setAbout] = React.useState(() => params.get("about") === "1");
  // What was kept to be asked about again; and the reminder of it, set anew whenever it changes.
  const keeps = useKeeps(), [reviewing, setReviewing] = React.useState(() => params.get("review") === "1"), [keptOpen, setKeptOpen] = React.useState(false);
  React.useEffect(() => { if (keeps) void syncReviseReminder(keeps); }, [keeps]);
  const go = React.useCallback((to: string) => { if (to === "about") setAbout(true); else if (to === "review") setReviewing(true); else navigate(to); }, [navigate]);
  /** A talk has begun, or another is opened: from one talk to another, the empty page stays right under it. */
  const enter = React.useCallback((to: string) => { if (id === null || !under) { if (id !== null) navigate("/ask", { replace: true }); navigate(talkAt(to), { state: UNDER }); } else navigate(talkAt(to), { replace: true, state: UNDER }); }, [id, navigate, under]);
  const empty = React.useCallback(() => { if (id === null) return; if (under) navigate(-1); else navigate("/ask", { replace: true }); }, [id, navigate, under]);
  const { running, talk, asking, coming, lost, worldNow, door, ask, readOn, again, choose, letGo, undo, stop } = useTalk({ id, timings, go, begun: enter });
  // Opened straight by its address, as after a reload: the empty page is laid under it, so that back leads there and not out.
  const laid = React.useRef("");
  React.useEffect(() => { if (id === null || under || laid.current === id) return; laid.current = id; navigate("/ask", { replace: true }); navigate(talkAt(id), { state: UNDER }); }, [id, navigate, under]);
  React.useEffect(() => { if (lost) empty(); }, [empty, lost]);
  const [input, setText] = React.useState(draft.text), setInput = React.useCallback((t: string) => { draft.text = t; setText(t); }, []), [source, setSource] = React.useState<Opened | null>(null), [behind, setBehind] = React.useState<Turn | null>(null), [panel, setPanel] = React.useState(false);
  /** What waits for the leave to send: a question, or the rest of a message (its turn). */
  const [waiting, setWaiting] = React.useState<{ ask: string; apart?: true } | { read: string } | null>(null);
  // A question that was spoken is answered in writing like any other, and once the answer is whole its ayahs are recited.
  const reciter = useQ2Store((s) => s.prefs.reciter), [spoken, setSpoken] = React.useState<string | null>(null), recited = React.useRef<string | null>(null), voice = useVoice({ talk, worldNow, door, ask, stop, asked: setSpoken });
  React.useEffect(() => {
    const turn = talk.turns.at(-1);
    if (!turn || turn.id !== spoken || turn.id === recited.current || turn.state === "asking" || turn.state === "leave") return;
    recited.current = turn.id;
    const verses = turn.state === "done" ? versesOf(turn) : [];
    if (verses.length) void recite(verses, reciter);
  }, [talk, reciter, spoken]);
  /** The ears this device has. Without one, and with nothing written, there is no microphone to press. */
  const [ears, setEars] = React.useState<EarKind[]>([]), [speakLeave, setSpeakLeave] = React.useState<{ said?: string } | null>(null), [examining, setExamining] = React.useState(false);
  React.useEffect(() => { let here = true; void earsHere().then((e) => { if (here) setEars(e); }); return () => { here = false; }; }, []);
  const talkAloud = (said?: string) => { if (mayHear() && mayAsk()) voice.begin(said); else setSpeakLeave(said ? { said } : {}); };
  const box = React.useRef<HTMLTextAreaElement>(null), last = React.useRef<HTMLElement>(null);

  // The chat is one quiet surface: the tab bars step aside while it is open, from the first frame it is come back to.
  React.useLayoutEffect(() => { document.body.classList.add("companion-focus"); return () => document.body.classList.remove("companion-focus"); }, []);

  /** `straight`: past the phone's front door, for a question the app itself put together, or one the phone took for something else. */
  const [received, setReceived] = React.useState<Arrived | null>(null);
  /** Looked into in a talk of its own, whatever is on the screen. */
  const apart = (): Running => { const own = id === null && running && !running.asking ? running : new Running(); own.here = { timings, go, begun: enter }; return own; };
  const check = (message: string, pictured: boolean, alone: boolean) => apart().check(message, pictured, alone);
  const read = (turn: string) => { if (mayAsk()) readOn(turn); else setWaiting({ read: turn }); };
  /** The keyboard makes way for the answer, where it stands on the glass. */
  const lower = () => { if (isTouchScreen()) box.current?.blur(); };
  const send = React.useCallback((text: string, straight = false) => {
    // The message they received is still to be pasted, or picked as a picture: it is a talk of its own, and waits for no answer.
    if (text === CHECK_THIS) { setReceived({ kind: "here", text: "", cut: false }); return; }
    if (!text.trim() || asking) return;
    // A message they pasted is looked at first: it is not a question, and is sent nowhere by mistake.
    if (!straight && looksSent(text)) { setReceived({ kind: "here", text, cut: false }); return; }
    // What the phone can do by itself needs no leave: nothing goes out.
    if (!straight && door(text)) { setInput(""); lower(); if (text === FRIDAY) sawFriday(); return; }
    if (!mayAsk()) { setWaiting({ ask: text }); return; }
    setInput(""); lower();
    ask(text);
  }, [ask, asking, door, setInput]);

  // ?ask=… brings a question from elsewhere in the app, and &straight=1 says the app put it together; ?about=1 opens «ما يعرفه أثر عنك»;
  // ?review=1 and ?friday=1 come from their reminders. The page may be open already when one of them is touched: each arrival is taken once.
  const came = params.get("friday") === "1" ? FRIDAY : params.get("ask"), straight = params.get("straight") === "1", opens = params.get("review") === "1" ? "review" : params.get("about") === "1" ? "about" : null;
  const taken = React.useRef(""), now = React.useRef({ send, clear: () => undefined as void });
  React.useLayoutEffect(() => { now.current = { send, clear: () => { setSource(null); setBehind(null); setPanel(false); setKeptOpen(false); voice.end(); } }; });
  React.useEffect(() => {
    if (!came && !opens) { taken.current = ""; return; }
    if (taken.current === arrival) return;
    taken.current = arrival;
    setParams({}, { replace: true });
    setTimeout(() => { now.current.clear(); setAbout(opens === "about"); setReviewing(opens === "review"); if (came) now.current.send(came.slice(0, 1_500), straight); }, 0);
  }, [arrival, came, opens, setParams, straight]);

  // A question after the first goes to the top of the screen, and its answer grows under it (.is-last keeps the room).
  const count = talk.turns.length, before = React.useRef({ id: "", count: 0 });
  // Another question, another talk, or leaving: the reciter is silent.
  React.useEffect(() => hushRecital, [count, talk.id]);
  React.useEffect(() => { const was = before.current; before.current = { id: talk.id, count }; if (count > 1 && was.id === talk.id && count > was.count) last.current?.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" }); }, [count, talk.id]);
  // The empty page and a new talk begin at their top; a talk they come back to is where they left it, and an older one opens at its last question.
  React.useLayoutEffect(() => {
    if (coming) return;
    if (running && id !== null && running.y > 0) { const y = running.y; window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior }); requestAnimationFrame(() => window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior })); }
    else if (id !== null && running && running.talk.turns.length > 1 && !running.asking) last.current?.scrollIntoView({ block: "start", behavior: "auto" });
    else if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    // Only while this page is the one in the address: another page's scrolling is not this talk's.
    const place = window.location.pathname, keep = () => { if (running && window.location.pathname === place) running.y = Math.round(window.scrollY); };
    window.addEventListener("scroll", keep, { passive: true });
    return () => window.removeEventListener("scroll", keep);
  }, [coming, id, running]);
  React.useLayoutEffect(() => { const b = box.current; if (!b) return; b.style.height = "auto"; const tall = b.scrollHeight; b.style.height = `${Math.min(tall, 150)}px`; b.style.overflowY = tall > 150 ? "auto" : "hidden"; }, [input]);

  // From another app, from the quick button, or by voice: the box is made ready, or the text is shown before anything is asked.
  const write = (text: string, at = text.length) => { setInput(text); requestAnimationFrame(() => { const b = box.current; if (!b) return; b.focus(); b.setSelectionRange(at, at); bringKeyboard(); }); };
  // What was said to Siri is taken as if it had been said here.
  const take = (a: Arrived) => { if (a.kind === "ask") write(input); else if (a.kind === "say") talkAloud(a.text.slice(0, 1_500)); else if (a.kind === "talk") talkAloud(); else setReceived(a); };
  const [next, setNext] = React.useState<Arrived | null>(null);
  useArrivals((a) => {
    setSource(null); setBehind(null); setPanel(false); setAbout(false); setKeptOpen(false); setReviewing(false); voice.end();
    // A question from outside is a talk of its own: the one that is open gives way to the empty page first. A text is looked at over whatever is there.
    if (id !== null && (a.kind === "ask" || a.kind === "say" || a.kind === "talk")) { setNext(a); empty(); } else take(a);
  });
  React.useEffect(() => { if (!next || id !== null) return; const a = next; setTimeout(() => { setNext(null); take(a); }, 0); /* taken once, as the page stands then */ }); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="a2 mx-auto w-full max-w-2xl pb-6" dir="rtl">
      <AskBar talking={id !== null} onNew={empty} onTalks={() => setPanel(true)} />

      {/* The heading stays the same one while the talk begins: the app's bar takes its words once it scrolls away. */}
      <section className={count || coming ? "mb-3 mt-1 flex" : "flex min-h-[62vh] flex-col justify-center gap-3"}>
        {/* The classic sky keeps its Moon from behind these cards: through one it is only a stain. */}
        <div data-sky-quiet="" className={count || coming ? "a2-card u-card px-4 py-2" : "a2-hero a2-card px-5 py-4 text-center"}>
          {count || coming ? null : <><AtharLogo className="mx-auto h-24! w-24!" /><p className="a2-greet">السلام عليكم</p></>}
          <h1 className={count || coming ? "a2-title is-small" : "a2-title is-under"}>اسأل أثر</h1>
          {count || coming ? null : <p className="a2-words mt-1">اسأل أو اطلب، بالكتابة أو بصوتك. لكل جملة أثر: المس البصمة، يُفتح مصدرها.</p>}
        </div>
        {count || coming ? null : <Welcome timings={timings} send={send} keeps={keeps ?? []} review={() => setReviewing(true)} open={enter} />}
        {VoiceExam && !count && ears.length ? <button type="button" className="a2-chip a2-float mx-auto min-h-11!" onClick={() => setExamining(true)}><Mic aria-hidden="true" /> اختبر سمع أثر بصوتك</button> : null}
      </section>

      <div className="grid gap-8">
        {talk.turns.map((turn, i) => {
          const sent = turn.by === "athar" ? sentLine(turn.sent) : null, latest = i === count - 1;
          return (
            <article key={turn.id} ref={latest ? last : undefined} className={`a2-turn grid content-start gap-3${i > 0 && latest ? " is-last" : ""}`} aria-label={turn.question}>
              <div data-sky-quiet="" className="a2-card u-card px-4 py-3">
                <h2 className="a2-asked">{turn.question}</h2>
                {turn.message ? <Message text={turn.message} /> : null}
                {turn.message && !asking ? <button type="button" className="a2-chip mt-2 min-h-11!" onClick={() => setReceived({ kind: "here", text: turn.message!, cut: false })}><PencilLine aria-hidden="true" /> عدّل النص</button> : null}
                {!turn.message && latest && (turn.heard || (turn.by !== "phone" && !asking)) ? <button type="button" className="a2-chip mt-2 min-h-11!" onClick={() => { if (asking) stop(); write(turn.question); }}><PencilLine aria-hidden="true" /> {turn.heard ? "صحّح ما سمعته" : "عدّل سؤالي"}</button> : null}
                {sent ? <button type="button" className="a2-sent" onClick={() => setBehind(turn)}>{sent}</button> : null}
              </div>
              <Answer turn={turn} last={latest} hands={{ undo, choose, letGo, again, readOn: read }} send={send} open={setSource} behind={setBehind} go={go} keeps={keeps} place="ask" />
            </article>
          );
        })}
      </div>

      <div className="a2-dock fixed inset-x-0 z-40" style={{ bottom: "calc(max(var(--sab, 0px), var(--kb, 0px)) + 8px)" }}>
        <form className="mx-auto w-full max-w-2xl px-3" onSubmit={(e) => { e.preventDefault(); send(input); }}>
          <div className="a2-bar flex items-end gap-1 p-1.5">
            <button type="button" onClick={() => send(CHECK_THIS)} aria-label="تحقّق من رسالة أو صورة وصلتك" className="grid h-12 w-12 shrink-0 place-items-center rounded-full text-(--a2-gold) disabled:opacity-45"><Plus size={22} aria-hidden="true" /></button>
            <textarea ref={box} value={input} rows={1} maxLength={1_500} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(input); } }} placeholder="اسأل، أو اطلب…" aria-label="سؤالك" style={{ fontSize: "max(16px, 1rem)" }} className="a2-write min-w-0 flex-1 resize-none py-2.5 leading-7 focus:outline-hidden" />
            {asking ? <button type="button" onClick={stop} aria-label="أوقف الجواب" className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-(--stroke)"><Square size={15} fill="currentColor" aria-hidden="true" /></button>
              : !input.trim() && ears.length ? <button type="button" onClick={() => talkAloud()} aria-label="تكلّم مع أثر" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-(--accent) text-(--on-accent)"><Mic size={21} aria-hidden="true" /></button>
              : <button type="submit" disabled={!input.trim()} aria-label="اسأل" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-(--accent) text-(--on-accent) disabled:opacity-45"><ArrowUp size={20} aria-hidden="true" /></button>}
          </div>
          <p className="a2-promise a2-float">أثر ينقل عن المصادر، ولا يُفتي</p>
        </form>
      </div>

      <ReceivedSheet arrived={received} onClose={() => setReceived(null)} onCheck={(message, pictured, alone) => { setReceived(null); setInput(""); check(message, pictured, alone); }} onAsk={(q) => { setReceived(null); setInput(""); if (mayAsk()) apart().ask(q); else setWaiting({ ask: q, apart: true }); }} onWrite={(t) => { setReceived(null); write(`\n«${t}»`, 0); }} />
      <VoiceStageView voice={voice} turn={voice.stage.at === "off" ? undefined : talk.turns.at(-1)} ask={(text) => voice.begin(text)} write={(text) => { voice.end(); write(text); }} />
      <ReviewStage open={reviewing && keeps !== null && voice.stage.at === "off"} keeps={keeps ?? []} source={setSource} onClose={() => setReviewing(false)} />
      <KeptSheet open={keptOpen} keeps={keeps ?? []} onClose={() => setKeptOpen(false)} onReview={() => { setKeptOpen(false); setReviewing(true); }} />
      {VoiceExam && examining ? <React.Suspense fallback={null}><VoiceExam open={examining} onClose={() => setExamining(false)} world={worldNow} /></React.Suspense> : null}
      <SourceSheet opened={source} onClose={() => setSource(null)} />
      <BehindSheet turn={behind} onClose={() => setBehind(null)} />
      <TalksPanel open={panel} onClose={() => setPanel(false)} current={talk.id} onOpen={(to) => { if (to !== id) enter(to); }} onGone={(gone) => { closeTalk(gone); if (gone === null || gone === id) empty(); }} onAbout={() => { setPanel(false); setAbout(true); }} kept={keeps?.length ?? 0} onKept={() => { setPanel(false); setKeptOpen(true); }} />
      <AboutSheet open={about} onClose={() => setAbout(false)} />
      <HearingLeaveSheet open={speakLeave !== null} ear={ears[0] === "phone" && Capacitor.getPlatform() === "ios" ? "iphone" : ears[0] ?? null} asks={!mayAsk()} onClose={() => { if (speakLeave?.said) setInput(speakLeave.said); setSpeakLeave(null); }} onAllow={() => { const said = speakLeave?.said; allowHearing(); allowAsking(); setSpeakLeave(null); voice.begin(said); }} />
      <LeaveSheet open={waiting !== null} onClose={() => { if (waiting && "ask" in waiting) setInput(waiting.ask); setWaiting(null); }} onAllow={() => { const now = waiting; allowAsking(); setWaiting(null); if (now && "read" in now) readOn(now.read); else if (now) { setInput(""); lower(); if (now.apart) apart().ask(now.ask); else ask(now.ask); } }} />
    </div>
  );
}
export default AskPage;
