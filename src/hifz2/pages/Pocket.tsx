/**
 * «في جيبي»: a whole sitting by ear only. On Android the phone is locked and put away, and
 * it goes on (EarService); this page begins it and shows what the locked screen shows too.
 * On the website and the iPhone the page must stay awake: it turns black, and does not
 * answer to what brushes against it.
 */
import * as React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Check, Lightbulb, Lock, Pause, Play, SlidersHorizontal } from "lucide-react";
import { claimAudioFocus } from "@/lib/audioFocus";
import { Q2Error, Q2Loading } from "@/quran2/components/ui";
import "@/styles/hifz2.css";
import { getHabits, getSitting } from "../db";
import { earInstalled, earSupported } from "../ear/install";
import { leavePage } from "../leave";
import { tones } from "../lesson/tones";
import { Aloud, type Live } from "../parts/Aloud";
import { EarCard } from "../parts/EarCard";
import { PocketSheet } from "../parts/PocketSheet";
import { PocketSigns } from "../parts/PocketSigns";
import { Top } from "../parts/Top";
import { readRanges } from "../plan";
import { askPocket, hasPocket, startPocket, takeRecords, usePocket, type PocketState, type PocketTrouble } from "../pocket";
import { countAlerts, countTimes, TROUBLES } from "../say";
import { getSettings, setSettings } from "../settings";
import type { Shown } from "../sitting";
import { useQuran } from "../useQuran";
import { allowSound } from "../voice";
import { placeName, rangeName, type Quran } from "../words";

const HOME = "/quran/hifz";
const TITLE = "في جيبك";
type What = { quran: Quran; ranges: Array<[number, number]> | null; /** Places to recite again: the reciter leads into the first. */ lead: boolean; /** Asked for with a touch: it begins at once. */ go: boolean };

export default function PocketPage() {
  const quran = useQuran();
  const [params] = useSearchParams();
  if (quran.isError) return <main className="hz"><Q2Error label="تعذّر فتح المصحف." onRetry={() => void quran.refetch()} /></main>;
  if (!quran.data) return <main className="hz"><Q2Loading /></main>;
  return <Opened quran={quran.data} params={params} />;
}

function Opened({ quran, params }: { quran: Quran; params: URLSearchParams }) {
  const navigate = useNavigate();
  // As it was asked for: the address forgets the asking, so that nothing begins by itself when the page is come back to. The first time it is explained before it begins.
  const [what] = React.useState<What>(() => ({ quran, ranges: readRanges(quran.q, quran.pages, params), lead: params.has("r"), go: params.has("go") && getSettings().pocket.known }));
  React.useEffect(() => {
    if (!params.has("go")) return;
    const rest = new URLSearchParams(params);
    rest.delete("go");
    navigate({ search: rest.toString() }, { replace: true });
  }, [params, navigate]);
  const ear = useQuery({ queryKey: ["hifz2", "ear"], queryFn: earInstalled, staleTime: 0, networkMode: "always" });
  const { refetch } = ear;
  const refetchEar = React.useCallback(() => void refetch(), [refetch]);
  if (!earSupported()) return <main className="hz"><Top title={TITLE} /><p className="hz-card hz-line">هذا المتصفح لا يتيح ما يحتاجه السمع. حدّثه، أو سمّع صامتًا.</p></main>;
  if (ear.isPending) return <main className="hz"><Top title={TITLE} /><Q2Loading /></main>;
  if (!ear.data) return <main className="hz"><Top title={TITLE} /><div className="hz-scroll"><EarCard onReady={refetchEar} /></div></main>;
  return hasPocket() ? <Locked {...what} /> : <Awake {...what} />;
}

const nameOf = ({ q, meta }: Quran, ranges: Array<[number, number]> | null): string => (ranges ? rangeName(q, meta, ranges[0]![0], ranges[0]![1]) : "من أي موضع");

/** Before it begins: how it goes, what is heard, and one button. */
function Before({ quran, ranges, line, onStart, trouble }: { quran: Quran; ranges: Array<[number, number]> | null; line: string; onStart: () => void; trouble?: string | null }) {
  const [sheet, setSheet] = React.useState(false);
  return (
    <main className="hz">
      <Top title={TITLE}>{hasPocket() ? <button type="button" className="hz-icon" aria-label="كيف أصلك في جيبك؟" onClick={() => setSheet(true)}><SlidersHorizontal size={20} aria-hidden="true" /></button> : null}</Top>
      <div className="hz-scroll hz-signs">
        <section className="hz-card">
          <h2>سمّع وأنت تمشي</h2>
          <p className="hz-line">{line}</p>
        </section>
        <PocketSigns />
        <p className="hz-card hz-line">وبصوت القارئ أذكّرك بما قبل الكلمة، ثم أفتح عليك. فالأفضل سماعة، ولو واحدة، فلا يسمعه غيرك.</p>
        {trouble ? <p className="hz-card hz-line" role="alert">{trouble}</p> : null}
        <button type="button" className="hz-btn is-wide" onClick={() => { allowSound(); setSettings({ pocket: { ...getSettings().pocket, known: true } }); onStart(); }}>ابدأ: {nameOf(quran, ranges)}</button>
      </div>
      <PocketSheet open={sheet} onClose={() => setSheet(false)} />
    </main>
  );
}

// ——— Android: the phone locked ———

const PROBLEMS: Record<PocketTrouble, string> = { ...TROUBLES, model: "ملف المستمع ليس على الهاتف. افتح «الحفظ والتسميع» لينزل من جديد." };

/** The phone has let it begin by then (ms). */
const LATE = 6000;

function lockedLine(s: PocketState): string {
  if (s.phase === "opening") return "لحظات…";
  if (s.phase === "speaking") return "القارئ يذكّرك";
  if (s.phase === "paused") return s.taken ? TROUBLES.call : "توقفتُ. لا أسمع الآن";
  if (s.phase === "done" || s.phase === "over") return "تمّ العرض";
  if (s.resting) return "أنتظرك، متى شئت";
  if (s.away) return "ليس هذا من هنا";
  return s.placed ? "أثر يسمعك" : "أثر يسمعك، ويبحث عن موضعك";
}
const soFar = (alerts: number, given: number): string => [alerts ? countAlerts(alerts) : "", given ? `فُتح عليك ${countTimes(given)}` : ""].filter(Boolean).join("، و") || "بلا تنبيه حتى الآن";

function Locked({ quran, ranges, lead, go }: What) {
  const navigate = useNavigate();
  const s = usePocket();
  const [trouble, setTrouble] = React.useState<PocketTrouble | null>(null);
  const [beginning, setBeginning] = React.useState(go);
  /** The one that is going on: its record is opened when it is over. */
  const mine = React.useRef(0);

  const begin = React.useCallback(async () => {
    setTrouble(null);
    setBeginning(true);
    // The app's own radio would be heard as another reciter.
    claimAudioFocus("hifz", () => askPocket("hold"));
    const why = await startPocket(quran, ranges, lead);
    setTrouble(why);
    if (why) setBeginning(false);
  }, [quran, ranges, lead]);

  const known = s !== null;
  const there = s?.there ?? false;
  // It was let begin, and will be there in a moment; or it never comes, and can be tried again.
  React.useEffect(() => {
    if (!beginning) return;
    const id = window.setTimeout(() => setBeginning(false), there ? 0 : LATE);
    return () => window.clearTimeout(id);
  }, [beginning, there]);
  const asked = React.useRef(false);
  React.useEffect(() => {
    if (!go || !known || asked.current) return;
    asked.current = true;
    // One that is going on already is shown, and not another begun.
    if (!there) void begin();
  }, [go, known, there, begin]);

  const at = s?.at ?? 0;
  React.useEffect(() => {
    if (there) {
      if (at) mine.current = at;
      return;
    }
    const over = mine.current;
    if (!known || !over) return;
    mine.current = 0;
    // Another page may have taken it already: what counts is that it is there. Nothing was recited: there is none.
    void takeRecords().catch(() => undefined).then(() => getSitting(over)).catch(() => undefined).then((r) => (r ? navigate(`${HOME}/record/${over}`, { replace: true }) : leavePage()));
  }, [known, there, at, navigate]);

  if (!s || (beginning && !there && !s.trouble)) return <main className="hz"><Top title={TITLE} /><Q2Loading /></main>;
  if (!there) {
    const why = trouble ?? (s.trouble || null);
    return <Before quran={quran} ranges={ranges} trouble={why && PROBLEMS[why]} onStart={() => void begin()} line="ابدأ، ثم أقفل هاتفك وضعه في جيبك. أسمعك والشاشة مقفلة، وكل ما تحتاجه يصلك في أذنك. وعلى شاشة القفل بطاقة تقول أين أنت." />;
  }
  const stopped = s.phase === "paused";
  const done = s.phase === "done";
  const last = s.last ?? -1;
  const place = s.placed && last >= 0 ? placeName(quran.q, last) : s.title || "اتلُ من أي موضع";
  const share = s.all ? Math.min(1, (s.done ?? 0) / s.all) : null;
  return (
    <main className="hz is-full hz-pocket" data-phase={s.phase}>
      <Top title={TITLE} />
      <div className="hz-stage">
        <section className="hz-phone" aria-label="كما يظهر على شاشة القفل">
          <Lock size={20} aria-hidden="true" />
          <div className="hz-phone-card">
            <small role="status">{lockedLine(s)}</small>
            <b>{place}</b>
            <span className={`hz-far${share === null ? " is-open" : ""}`} aria-hidden="true"><i style={share === null ? undefined : { transform: `scaleX(${share.toFixed(3)})` }} /></span>
            <div className="hz-phone-acts">
              <button type="button" className="hz-act" disabled={s.phase !== "listening"} onClick={() => askPocket("help")}><Lightbulb size={22} aria-hidden="true" /> ذكّرني</button>
              <button type="button" className="hz-round" aria-label={stopped ? "أكمل" : "إيقاف مؤقت"} disabled={s.phase === "opening" || done || Boolean(s.taken)} onClick={() => askPocket("toggle")}>
                {stopped ? <Play size={26} aria-hidden="true" /> : <Pause size={26} aria-hidden="true" />}
              </button>
              <button type="button" className="hz-act" disabled={done} onClick={() => askPocket("finish")}><Check size={22} aria-hidden="true" /> انتهيت</button>
            </div>
          </div>
          <small>{s.alerts === undefined ? "" : soFar(s.alerts, s.given ?? 0)}</small>
        </section>
      </div>
      <div className="hz-pocket-say">
        <b role="status">{done ? "تمّ العرض" : s.mute ? "صوت هاتفك مكتوم" : stopped ? "توقفنا هنا" : "أقفل هاتفك الآن، وضعه في جيبك"}</b>
        <p>{done ? "يُفتح محضرك بعد لحظة." : s.mute ? "فلن تسمعني حين أنبّهك. ارفع الصوت أولًا." : stopped ? "المس الزر، ونكمل من حيث وقفنا. ومن السماعة: ضغطة." : "التسميع ماضٍ والشاشة مقفلة. وزرّ السماعة: ضغطة للتوقف، وضغطتان لأذكّرك."}</p>
      </div>
    </main>
  );
}

// ——— The website and the iPhone: a black page that stays awake ———

function Awake({ quran, ranges, lead, go }: What) {
  const [begun, setBegun] = React.useState(go);
  const habits = useQuery({ queryKey: ["hifz2", "habits"], queryFn: getHabits, staleTime: 0, gcTime: 0, networkMode: "always" });
  if (!begun) return <Before quran={quran} ranges={ranges} onStart={() => setBegun(true)} line="ابدأ، ثم ضع هاتفك في جيبك. تبقى الشاشة مضاءة، سوداء لا يفتحها ما يلمسها في جيبك، وكل ما تحتاجه يصلك في أذنك." />;
  if (habits.isPending) return <main className="hz"><Q2Loading /></main>;
  return <Aloud quran={quran} ranges={ranges} lead={lead} habits={habits.data ?? null} way="pocket">{(live) => <Black {...live} quran={quran} ranges={ranges} />}</Aloud>;
}

function darkLine(s: Shown): string {
  if (s.phase === "opening") return "لحظات…";
  if (s.phase === "speaking") return "القارئ يذكّرك";
  if (s.phase === "paused") return s.trouble === "call" ? TROUBLES.call : "توقفتُ. لا أسمع الآن";
  if (s.phase === "done" || s.phase === "closing") return "تمّ العرض";
  if (s.resting) return "أنتظرك، متى شئت";
  if (s.off) return "ليس هذا من هنا";
  return s.placed ? "أثر يسمعك" : "أثر يسمعك، ويبحث عن موضعك";
}

/** So long a press opens the page (ms), and so long it stays open after it. */
const HOLD = 800;
const OPEN = 8000;

function Black({ quran, ranges, s, sitting, live, leave }: Live & { quran: Quran; ranges: Array<[number, number]> | null }) {
  const { phase, placed, last } = s;
  const [open, setOpen] = React.useState(false);
  const [held, setHeld] = React.useState(false);
  const stopped = phase === "paused";

  // The drops say what cannot be seen: heard, found, done.
  const opened = phase !== "opening";
  React.useEffect(() => {
    if (opened) void tones.yours();
  }, [opened]);
  const found = placed && !ranges;
  React.useEffect(() => {
    if (found) void tones.right();
  }, [found]);
  React.useEffect(() => {
    if (phase === "done") void tones.taken();
  }, [phase]);

  // The browser's own bars would be touched in a pocket.
  React.useEffect(() => {
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
    return () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, []);

  React.useEffect(() => {
    if (!held) return;
    const id = window.setTimeout(() => {
      setHeld(false);
      setOpen(true);
    }, HOLD);
    return () => window.clearTimeout(id);
  }, [held]);
  React.useEffect(() => {
    // Stopped, it stays open: whoever stopped it is looking.
    if (!open || stopped) return;
    const id = window.setTimeout(() => setOpen(false), OPEN);
    return () => window.clearTimeout(id);
  }, [open, stopped]);

  const place = placed && last >= 0 ? placeName(quran.q, last) : ranges ? nameOf(quran, ranges) : "اتلُ من أي موضع";
  return (
    <main className={`hz-dark hz-black${open || stopped ? " is-open" : ""}`} data-phase={phase}>
      <small role="status">{darkLine(s)}</small>
      <b>{place}</b>
      {open || stopped ? (
        <div className="hz-phone-acts">
          <button type="button" className="hz-act" disabled={phase !== "listening"} onClick={() => sitting.help()}><Lightbulb size={22} aria-hidden="true" /> ذكّرني</button>
          <button type="button" className="hz-round" aria-label={live ? "إيقاف مؤقت" : "أكمل"} disabled={phase === "opening" || phase === "done" || phase === "closing"} onClick={() => { allowSound(); if (live) sitting.pause(); else void sitting.resume(); }}>
            {live ? <Pause size={26} aria-hidden="true" /> : <Play size={26} aria-hidden="true" />}
          </button>
          <button type="button" className="hz-act" disabled={phase === "closing"} onClick={() => void leave()}><Check size={22} aria-hidden="true" /> انتهيت</button>
        </div>
      ) : (
        <button
          type="button"
          className={`hz-hold${held ? " is-held" : ""}`}
          onPointerDown={() => setHeld(true)}
          onPointerUp={() => setHeld(false)}
          onPointerLeave={() => setHeld(false)}
          onPointerCancel={() => setHeld(false)}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setOpen(true); }}
          onContextMenu={(e) => e.preventDefault()}
        >
          اضغط مطوّلًا
        </button>
      )}
      <p>{stopped ? "ومتى أكملتَ مضينا من حيث وقفنا." : open ? "تعود سوداء بعد لحظات." : "ضعه في جيبك كما هو، ولا تقفل الهاتف."}</p>
    </main>
  );
}
