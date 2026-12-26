/**
 * Reciting: aloud, with the page before you coming back word by word («أمامي»), or in
 * your mind by touch («صامتًا»). Whichever way the page is left, what was recited is
 * kept as a record.
 */
import * as React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, Lightbulb, MapPinOff, Mic, Pause, Play, Undo2 } from "lucide-react";
import { useKeepScreenAwake } from "@/hooks/useKeepScreenAwake";
import { usePageMode } from "@/lib/backStack";
import { Q2Error, Q2Loading } from "@/quran2/components/ui";
import { arDigits } from "@/quran2/data/arabic";
import "@/styles/hifz2.css";
import { getHabits, saveSitting } from "../db";
import type { Habits } from "../ear/evidence";
import { leavePage } from "../leave";
import { Aloud, type Live } from "../parts/Aloud";
import { Bars } from "../parts/Bars";
import { MomentCard } from "../parts/MomentCard";
import { MushafView } from "../parts/MushafView";
import { readTarget, type Target } from "../plan";
import type { SittingRecord } from "../record";
import { TROUBLES } from "../say";
import { getSettings } from "../settings";
import { Silent, stops, type SilentShown } from "../silent";
import type { Shown, Sitting } from "../sitting";
import { readHours } from "../tend/useTend";
import { useQuran } from "../useQuran";
import { allowSound } from "../voice";
import { pageOfWord, placeName, rangeName, type Quran } from "../words";

const HOME = "/quran/hifz";

export default function Recite() {
  const quran = useQuran();
  const [params] = useSearchParams();
  const habits = useQuery({ queryKey: ["hifz2", "habits"], queryFn: getHabits, staleTime: 0, gcTime: 0, networkMode: "always" });
  if (quran.isError) return <main className="hz"><Q2Error label="تعذّر فتح المصحف." onRetry={() => void quran.refetch()} /></main>;
  if (!quran.data || habits.isPending) return <main className="hz"><Q2Loading /></main>;
  const target = readTarget(quran.data.q, quran.data.pages, params);
  const key = params.toString();
  return target.way === "silent" && target.ranges ? (
    <Silently key={key} quran={quran.data} ranges={target.ranges} />
  ) : (
    <OnThePage key={key} quran={quran.data} target={target} habits={habits.data ?? null} />
  );
}

function OnThePage({ quran, target, habits }: { quran: Quran; target: Target; habits: Habits | null }) {
  // The same stretches as long as the page is open: a new list would begin a new sitting.
  const [{ ranges, again }] = React.useState(target);
  return <Aloud quran={quran} ranges={ranges} lead={again} habits={habits} way="front">{(live) => <AloudView {...live} quran={quran} ranges={ranges} />}</Aloud>;
}

/**
 * The words of these stretches are the ones to recite; the rest of the page is as printed,
 * quieter. Until it is known where the reciter began, nothing on the page is given away.
 */
function inside(ranges: Array<[number, number]> | null, first: number): (w: number) => boolean {
  return ranges ? (w) => ranges.some(([a, b]) => w >= a && w < b) : (w) => first < 0 || w >= first;
}

function stateLine(s: Shown): string {
  if (s.phase === "opening") return "لحظات…";
  if (s.phase === "speaking") return "القارئ يذكّرك";
  if (s.phase === "paused") return s.trouble === "call" ? TROUBLES.call : "توقفتُ. لا أسمع الآن";
  if (s.phase === "done") return "تمّ العرض";
  if (s.phase === "closing") return "أكتب المحضر…";
  if (s.turning >= 0) return "تمّ. إلى الموضع التالي";
  if (s.resting) return "أنتظرك، متى شئت";
  if (s.off) return "ليس هذا من هنا";
  if (!s.placed) return "أسمعك، وأبحث عن موضعك";
  return s.faint ? "أسمعك بصعوبة. قرّب الهاتف" : "أسمعك";
}

// ——— «أمامي» ———

function AloudView({ quran, ranges, s, sitting, settings, live, leave }: Live & { quran: Quran; ranges: Array<[number, number]> | null }) {
  const { q, meta, pages } = quran;
  const { phase, version, first, last, next, moment } = s;
  const { voice } = settings;

  // The page follows the reciter: it turns when its last word has been said. It shows the word being asked for;
  // but to one that stands on another page it goes only when the reciter has stopped.
  const going = next >= 0 ? next : last;
  const asked = moment?.cause === "slip" && !moment.ending ? moment.words[0]! : -1;
  const here = asked >= 0 && (moment!.rung > 1 || pageOfWord(pages, asked) === pageOfWord(pages, Math.max(0, going))) ? asked : going;
  const page = here >= 0 ? pageOfWord(pages, here) : 1;
  const mine = React.useMemo(() => inside(ranges, first), [ranges, first]);
  const look = React.useCallback((w: number) => {
    void version;
    const l = sitting.look(w);
    // The lamp's light stays with the word just said.
    if (l === "heard") return "hz-blank hz-heard";
    if (l) return `hz-${l}${w === last && l === "said" ? " hz-now" : ""}`;
    if (!mine(w)) return "hz-out";
    return w === next ? "hz-blank hz-next" : "hz-blank";
  }, [sitting, version, mine, next, last]);

  // A blank that is touched, or the place of a word asked for, gives the word.
  const touch = React.useCallback((w: number) => {
    const l = sitting.look(w);
    if (l === "asked" || (!l && mine(w))) sitting.reveal();
  }, [sitting, mine]);
  const traced = React.useMemo(() => (moment ? sitting.trace(moment) : {}), [moment, sitting]);

  const title = s.turning >= 0 ? placeName(q, s.turning) : last >= 0 ? placeName(q, last) : ranges ? rangeName(q, meta, ranges[0]![0], ranges[0]![1]) : "العَرْض";
  return (
    <main className="hz is-full">
      <header className="hz-top">
        <button type="button" className="hz-icon" aria-label="إنهاء والعودة" onClick={() => void leave()}><ArrowRight size={20} aria-hidden="true" /></button>
        <h1>{title}</h1>
        {!ranges && s.placed ? (
          <button type="button" className="hz-chip" onClick={() => sitting.lookAgain()}><MapPinOff size={15} aria-hidden="true" /> لستُ هنا</button>
        ) : null}
      </header>

      {s.placed && here >= 0 ? (
        <MushafView quran={quran} page={page} look={look} onWord={touch} focus={here} label={`العرض على مصحف المدينة، الصفحة ${arDigits(page)}`}>
          {moment ? (
            <MomentCard quran={quran} moment={moment} traced={traced} voice={voice} onShow={() => sitting.reveal()} onForgive={() => sitting.forgive(moment.words)} />
          ) : null}
        </MushafView>
      ) : (
        <Seeking quran={quran} s={s} sitting={sitting} />
      )}

      <footer className="hz-dock">
        <button type="button" className="hz-round" aria-label={live ? "إيقاف مؤقت" : "أكمل"} disabled={phase === "opening" || phase === "done" || phase === "closing"} onClick={() => { allowSound(); if (live) sitting.pause(); else void sitting.resume(); }}>
          {live ? <Pause size={24} aria-hidden="true" /> : <Play size={24} aria-hidden="true" />}
        </button>
        <span className="hz-dock-text">
          <b role="status">{stateLine(s)}</b>
          <Bars source={sitting} still={phase !== "listening"} />
        </span>
        <button type="button" className="hz-act" disabled={phase !== "listening" || (!s.placed && !ranges)} onClick={() => sitting.help()}>
          <Lightbulb size={19} aria-hidden="true" /> ذكّرني
        </button>
        <button type="button" className="hz-act" disabled={phase === "closing"} onClick={() => void leave()}>
          <Check size={19} aria-hidden="true" /> انتهيت
        </button>
      </footer>
    </main>
  );
}

/** Before it is known where the reciter is. */
function Seeking({ quran, s, sitting }: { quran: Quran; s: Shown; sitting: Sitting }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    // The circle breathes with the voice; the bars below keep their own meter.
    const el = ref.current;
    if (!el) return;
    return sitting.watchLevel((l) => el.style.setProperty("--hz-voice", l.toFixed(3)));
  }, [sitting]);
  const places = [...new Set(s.maybe.map((w) => placeName(quran.q, w)))];
  const opening = s.phase === "opening";
  return (
    <div className="hz-stage is-seeking">
      <div className={`hz-seek${opening || s.phase === "paused" ? " is-dim" : ""}`} ref={ref}>
        <span className="hz-seek-mic"><Mic size={44} aria-hidden="true" /></span>
        <h2>{opening ? "لحظات…" : "اتلُ من أي موضع"}</h2>
        <p>أعرف أين أنت بعد كلمات، ثم تعود الكلمات إلى صفحتها كلما قلتَها.</p>
        {places.length > 3 ? (
          <p className="hz-note" role="status">هذه الآية في مواضع كثيرة. امضِ قليلًا فأعرف موضعك.</p>
        ) : places.length > 1 ? (
          <p className="hz-note" role="status">قد تكون في {places.join(" أو ")}. امضِ قليلًا فأعرف.</p>
        ) : null}
      </div>
    </div>
  );
}

// ——— «صامتًا» ———

function Silently({ quran, ranges }: { quran: Quran; ranges: Array<[number, number]> }) {
  const navigate = useNavigate();
  const { q, meta, text, pages } = quran;
  const [silent] = React.useState(() => new Silent(q, ranges, stops(q, text)));
  const s: SilentShown = React.useSyncExternalStore(silent.subscribe, silent.get, silent.get);
  const over = React.useRef(false);
  useKeepScreenAwake(true);

  const keep = React.useCallback((): SittingRecord | null => {
    if (over.current) return null;
    over.current = true;
    const r = silent.finish(getSettings().level);
    if (r) void saveSitting(q, r).catch(() => undefined);
    return r;
  }, [silent, q]);
  const leave = React.useCallback(async () => {
    const r = silent.finish(getSettings().level);
    over.current = true;
    if (r) await saveSitting(q, r).catch(() => undefined);
    if (r) navigate(`${HOME}/record/${r.at}`, { replace: true });
    else leavePage();
  }, [navigate, q, silent]);
  usePageMode(true, () => void leave());
  React.useEffect(() => {
    readHours();
    over.current = false;
    return () => void keep();
  }, [keep]);

  const here = s.next >= 0 ? s.next : s.last;
  const page = pageOfWord(pages, here);
  const mine = React.useMemo(() => inside(ranges, -1), [ranges]);
  const { version, next } = s;
  const look = React.useCallback((w: number) => {
    void version;
    const l = silent.look(w);
    if (l) return `hz-${l}`;
    if (!mine(w)) return "hz-out";
    return w === next ? "hz-blank hz-next" : "hz-blank";
  }, [silent, version, mine, next]);
  const title = s.last >= 0 ? placeName(q, s.last) : rangeName(q, meta, ranges[0]![0], ranges[0]![1]);

  return (
    <main className="hz is-full">
      <header className="hz-top">
        <button type="button" className="hz-icon" aria-label="إنهاء والعودة" onClick={() => void leave()}><ArrowRight size={20} aria-hidden="true" /></button>
        <h1>{title}</h1>
      </header>
      <MushafView quran={quran} page={page} look={look} onWord={(w) => (silent.look(w) ? silent.touch(w) : silent.show())} focus={here} label={`التسميع صامتًا، الصفحة ${arDigits(page)}`} />
      <footer className="hz-dock is-silent">
        <p className="hz-dim">{s.done ? "تمّ. ما لم يكن كما قلت، المسه قبل أن تنتهي." : s.last < 0 ? "اتلُ في سرّك إلى الوقف، ثم المس لترى." : "ما لم يكن كما قلت، المسه."}</p>
        <div className="hz-dock-row">
          <button type="button" className="hz-btn" onClick={() => (s.done ? void leave() : silent.show())}>{s.done ? "انتهيت" : "أظهر ما قلت"}</button>
          <button type="button" className="hz-act" disabled={s.done} onClick={() => silent.hint()}><Lightbulb size={19} aria-hidden="true" /> كلمة</button>
          <button type="button" className="hz-act" disabled={s.last < 0} onClick={() => silent.back()}><Undo2 size={19} aria-hidden="true" /> تراجع</button>
          {s.done ? null : <button type="button" className="hz-act" onClick={() => void leave()}><Check size={19} aria-hidden="true" /> انتهيت</button>}
        </div>
      </footer>
    </main>
  );
}
