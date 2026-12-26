/**
 * «خمسًا خمسًا»: the lesson. One touch begins it, and from there it goes by ear: the teacher
 * says, a drop says «دورك», the learner says, until the five are theirs. The page is for
 * whoever keeps their eyes open: the words are there while he speaks, then fewer, then none
 * until they are said.
 */
import * as React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, EyeOff, Mic, Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import { useKeepScreenAwake } from "@/hooks/useKeepScreenAwake";
import { claimAudioFocus } from "@/lib/audioFocus";
import { usePageMode } from "@/lib/backStack";
import { loadMuyassarCache } from "@/lib/tafseerLocal";
import { Q2Error, Q2Loading } from "@/quran2/components/ui";
import { arDigits } from "@/quran2/data/arabic";
import { forever } from "@/quran2/hooks";
import "@/styles/hifz2.css";
import { getHabits, keepProgress, learnWays, saveSitting } from "../db";
import { theEar, type Trouble } from "../ear/ear";
import type { Habits } from "../ear/evidence";
import { earInstalled, earSupported } from "../ear/install";
import { leavePage } from "../leave";
import { Lesson, type LessonEnd, type LessonShown } from "../lesson/lesson";
import { loadLesson, type LessonPlan } from "../lesson/load";
import { Path, type Step } from "../lesson/path";
import sayings from "../lesson/sayings.json";
import { TeacherVoice } from "../lesson/teacher";
import { tones } from "../lesson/tones";
import { Bars } from "../parts/Bars";
import { EarCard } from "../parts/EarCard";
import { Fives } from "../parts/Fives";
import { LessonOver } from "../parts/LessonOver";
import { LessonWords } from "../parts/LessonWords";
import { PassageSheet } from "../parts/PassageSheet";
import { Signs } from "../parts/Signs";
import { Top } from "../parts/Top";
import { readLesson } from "../plan";
import { getSettings, setSettings, useSettings } from "../settings";
import { stops } from "../silent";
import { dayOf } from "../tend/day";
import { readHours, useTend } from "../tend/useTend";
import { MOST_WORDS, type Span } from "../tend/wird";
import { useQuran } from "../useQuran";
import { allowSound } from "../voice";
import { rangeName, type Quran } from "../words";

const TITLE = "خمسًا خمسًا";

export default function LessonPage() {
  const quran = useQuran();
  const [params] = useSearchParams();
  const asked = React.useMemo(() => readLesson(params), [params]);
  if (quran.isError) return <main className="hz"><Q2Error label="تعذّر فتح المصحف." onRetry={() => void quran.refetch()} /></main>;
  if (!quran.data) return <main className="hz"><Q2Loading /></main>;
  return asked ? <Ready key={asked.join()} quran={quran.data} span={asked} most={MOST_WORDS.page} /> : <OfToday quran={quran.data} />;
}

/** The day's own lesson; it stays the one that was opened, also when it has been learned. */
function OfToday({ quran }: { quran: Quran }) {
  const navigate = useNavigate();
  const { plan } = useSettings();
  const tend = useTend(quran);
  const [span, setSpan] = React.useState<Span | null>(null);
  const [choose, setChoose] = React.useState(false);
  const fresh = tend.data?.wird?.fresh ?? null;
  if (!span && fresh) setSpan(fresh);
  if (span) return <Ready quran={quran} span={span} most={MOST_WORDS[plan?.fresh ?? "five"] || MOST_WORDS.five} />;
  if (tend.isPending) return <main className="hz"><Q2Loading /></main>;
  return (
    <main className="hz">
      <Top title={TITLE} />
      <div className="hz-scroll">
        <section className="hz-card hz-set">
          <b>لا درس جديد في وردك اليوم.</b>
          <p className="hz-line">اختر ما تحب أن تحفظه الآن، أو اجعل لك درسًا كل يوم من «خطتك».</p>
          <button type="button" className="hz-btn is-wide" onClick={() => setChoose(true)}>اختر ما تحفظه</button>
        </section>
      </div>
      <PassageSheet quran={quran} open={choose} learn onClose={() => setChoose(false)} onGo={(address) => navigate(address, { replace: true })} />
    </main>
  );
}

function Ready({ quran, span, most }: { quran: Quran; span: Span; most: number }) {
  const { q, meta } = quran;
  const settings = useSettings();
  /** Each part of a long lesson is one round of it. */
  const [round, setRound] = React.useState(0);
  const ear = useQuery({ queryKey: ["hifz2", "ear"], queryFn: earInstalled, staleTime: 0, networkMode: "always" });
  const { refetch } = ear;
  const refetchEar = React.useCallback(() => void refetch(), [refetch]);
  const plan = useQuery({ queryKey: ["hifz2", "lesson", span.join(), round], queryFn: async () => ({ ...(await loadLesson(quran, span, most)), habits: await getHabits() }), staleTime: Infinity, gcTime: 0, networkMode: "always" });
  // Opened from a link or a notification, nothing has been touched yet, and then the phone lets nothing sound.
  const [begun, setBegun] = React.useState(() => settings.taught && (navigator.userActivation?.hasBeenActive ?? true));
  const name = rangeName(q, meta, q.ayahAt[span[0]]!, q.ayahAt[span[1]]!);
  const head = <Top title={TITLE}><span className="hz-much">{name}</span></Top>;
  if (!earSupported()) return <main className="hz">{head}<p className="hz-card hz-line">هذا المتصفح لا يتيح ما يحتاجه السمع. حدّثه، أو احفظ من المصحف.</p></main>;
  if (ear.data === false) return <main className="hz">{head}<div className="hz-scroll"><EarCard onReady={refetchEar} /></div></main>;
  if (plan.isError) return <main className="hz">{head}<Q2Error label="تعذّر فتح الدرس." onRetry={() => void plan.refetch()} /></main>;
  if (!plan.data || ear.isPending) return <main className="hz">{head}<Q2Loading /></main>;
  if (!begun) {
    const start = () => {
      setSettings({ taught: true });
      setBegun(true);
    };
    return <main className="hz">{head}<Signs name={name} onStart={start} /></main>;
  }
  return <Teaching key={round} quran={quran} plan={plan.data} habits={plan.data.habits} name={name} onNext={() => { allowSound(); setRound((n) => n + 1); }} />;
}

function Teaching({ quran, plan, habits, name, onNext }: { quran: Quran; plan: LessonPlan; habits: Habits | null; name: string; onNext: () => void }) {
  const { q } = quran;
  const cache = useQueryClient();
  const [lesson, setLesson] = React.useState<Lesson | null>(null);
  const [end, setEnd] = React.useState<LessonEnd | null>(null);
  const [again, setAgain] = React.useState(0);
  const [lost, setLost] = React.useState(false);
  // As they were when it began.
  const [settings] = React.useState(getSettings);
  const { span, pieces, from, to } = plan;

  const over = React.useCallback(async (l: Lesson) => {
    const e = await l.finish();
    if (e.record) await saveSitting(q, { ...e.record, lesson: span }).catch(() => undefined);
    await keepProgress({ span, done: to, day: dayOf(Date.now()), through: true }).catch(() => undefined);
    void cache.invalidateQueries({ queryKey: ["hifz2", "tend"] });
    setEnd(e);
  }, [q, span, to, cache]);

  React.useEffect(() => {
    let mine: Lesson | null = null;
    let gone = false;
    readHours();
    void theEar().catch(() => null).then((ear) => {
      if (gone) return;
      setLost(!ear);
      if (!ear) return;
      const l = new Lesson(new Path(pieces, from, to), settings.level, {
        q,
        ear,
        voice: new TeacherVoice(q, settings.teacher, plan.breaths),
        tones,
        habits,
        mayStop: stops(q, quran.text),
        keep: (learned) => void keepProgress({ span, done: learned, day: dayOf(Date.now()), through: false }).catch(() => undefined),
        learns: (ways) => void learnWays(ways).catch(() => undefined),
      });
      mine = l;
      setLesson(l);
      // The app's own radio would be heard as another voice.
      claimAudioFocus("hifz", () => void l.pause());
      void l.start();
    });
    return () => {
      gone = true;
      void mine?.finish();
    };
  }, [q, quran, plan, pieces, from, to, span, settings, habits, again]);

  if (end && lesson) return <LessonOver quran={quran} plan={plan} path={lesson.path} end={end} name={name} onNext={onNext} />;
  if (lost) return <main className="hz"><Q2Error label="تعذّر فتح الدرس." onRetry={() => setAgain((n) => n + 1)} /></main>;
  if (!lesson) return <main className="hz"><Q2Loading /></main>;
  return <Board key={again} quran={quran} lesson={lesson} name={name} onOver={over} onAgain={() => { allowSound(); setAgain((n) => n + 1); }} />;
}

const TROUBLES: Record<Trouble, string> = {
  denied: "لم يُسمح لي بالميكروفون. اسمح به لأسمعك.",
  busy: "الميكروفون مشغول بتطبيق آخر. أغلقه وأعد المحاولة.",
  call: "انشغل الميكروفون. أعد المحاولة.",
  back: "انقطع السمع. أعد المحاولة.",
  stopped: "انقطع السمع. أعد المحاولة.",
};
const STEPS: Array<{ step: Step; name: string; how: string }> = [
  { step: "hear", name: "اسمع", how: "" },
  { step: "echo", name: "ردّد", how: "والنص أمامك" },
  { step: "fade", name: "ردّد", how: "والنص يخفّ" },
  { step: "heart", name: "من حفظك", how: "" },
];
const TOGETHER: Partial<Record<Step, string>> = { whole: "اسمعها كلها أولًا", join: "متصلة بما قبلها", all: "كلها من حفظك" };

/** What is asked of the learner now. */
function asks(s: LessonShown): string {
  const { task } = s;
  if (!task || task.step === "whole" || task.step === "hear") return "";
  if (task.step === "echo") return "قلها كما سمعتها.";
  if (task.step === "fade") return "أكملها من حيث بدأ، ولك أول كل جملة.";
  if (task.step === "heart") return task.left > 1 ? "صحيحتان بلا عون، ثم ننتقل." : "صحيحتان بلا عون، ثم ننتقل. بقيت واحدة.";
  if (task.step === "join") return "أكمل من حيث بدأ، إلى آخر ما حفظت.";
  return "الدرس كله من حفظك، من حيث بدأ إلى آخره.";
}
function stateLine(s: LessonShown): [string, string] {
  const { phase, trouble, came, taken, task } = s;
  if (phase === "opening") return ["أُحضر صوت المعلّم", ""];
  if (phase === "paused") return trouble === "call" ? ["انشغل الميكروفون. أنتظرك", ""] : ["توقفنا هنا", "المس الزر، ونكمل من حيث وقفنا."];
  if (phase === "waiting") return ["أنتظرك", "ابدأ متى شئت، وأنا أسمعك."];
  if (came === "unheard") return s.slips.length ? ["لم أسمع كلمة جيدًا", "قل الآية وحدها مرة أخرى."] : ["لم أسمعها جيدًا", "أعدها بعده، وقرّب الهاتف."];
  if (came === "right") return [taken ? "صارت لك" : "صحيحة", taken ? "" : asks(s)];
  if (came === "again") return ["نعيدها معًا", ""];
  // The drop is about to fall, or has fallen.
  if (phase === "yours" || (phase === "between" && task && task.step !== "whole" && task.step !== "hear")) return ["دورك", asks(s)];
  return ["اسمع", task?.step === "whole" ? "الدرس كله مرة، ثم آية آية." : task?.step === "hear" ? "ثم تقولها بعده." : asks(s)];
}

function Board({ quran, lesson, name, onOver, onAgain }: { quran: Quran; lesson: Lesson; name: string; onOver: (l: Lesson) => Promise<void>; onAgain: () => void }) {
  const s = React.useSyncExternalStore(lesson.subscribe, lesson.get, lesson.get);
  const { path } = lesson;
  const { task, phase } = s;
  const [dark, setDark] = React.useState(false);
  const live = phase !== "paused" && phase !== "broken" && phase !== "done";
  useKeepScreenAwake(live, { idleMinutes: null });
  usePageMode(true, () => (dark ? setDark(false) : leavePage()));

  React.useEffect(() => {
    if (phase === "done") void onOver(lesson);
  }, [phase, lesson, onOver]);
  // Out of sight nothing is said, and nothing is heard.
  React.useEffect(() => {
    const on = () => document.visibilityState === "hidden" && void lesson.pause();
    on();
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, [lesson]);

  if (phase === "broken") {
    return (
      <main className="hz">
        <Q2Error label={TROUBLES[s.trouble ?? "stopped"]} onRetry={onAgain} />
        <button type="button" className="hz-btn is-quiet" onClick={leavePage}>رجوع</button>
      </main>
    );
  }
  const [state, more] = stateLine(s);
  const press = () => {
    allowSound();
    if (phase === "paused") void lesson.resume();
    else if (phase === "waiting") void lesson.hearAgain();
    else void lesson.pause();
  };
  const alone = task !== null && !(task.step in TOGETHER);
  const at = STEPS.findIndex((x) => x.step === task?.step);
  return (
    <main className="hz is-full hz-teaching" data-phase={phase} data-step={task?.step} data-words={task?.words.join("-")}>
      <header className="hz-top">
        <button type="button" className="hz-icon" aria-label="إنهاء والعودة" onClick={leavePage}><ArrowRight size={20} aria-hidden="true" /></button>
        <h1>{TITLE}<small>{name}</small></h1>
        <button type="button" className="hz-icon" aria-label="أغمض عينيك: صفحة مظلمة" onClick={() => setDark(true)}><EyeOff size={20} aria-hidden="true" /></button>
      </header>
      <Fives quran={quran} path={path} five={s.five} learned={s.learned} task={s.taken ? null : task} />
      <section className="hz-card hz-learn">
        {alone ? <Meaning quran={quran} ayah={path.pieces[task.piece]!.ayah} /> : task ? <p className="hz-learn-what">{TOGETHER[task.step]}</p> : null}
        <LessonWords quran={quran} pieces={path.pieces} s={s} />
        {alone ? (
          <ol className="hz-steps" aria-label="خطوات الآية">
            {STEPS.map((x, i) => <li key={x.step} className={i < at ? "is-ok" : i === at ? "is-on" : ""} aria-current={i === at ? "step" : undefined}>{x.name}{x.how ? <small>{x.how}</small> : null}</li>)}
          </ol>
        ) : null}
        {s.taken ? (
          <p className="hz-taken">
            <Check size={26} aria-hidden="true" />
            <span>«{sayings.taken.text}»</span>
            <small>كان ابن مسعود يقولها لتلميذه كلما أخذ آية</small>
          </p>
        ) : null}
      </section>
      <section className={`hz-card hz-live${phase === "yours" ? " is-yours" : ""}`}>
        <button type="button" className="hz-round" aria-label={live && phase !== "waiting" ? "إيقاف مؤقت" : "أكمل"} disabled={phase === "opening" || phase === "done"} onClick={press}>
          {!live ? <Play size={24} aria-hidden="true" /> : phase === "waiting" || phase === "yours" ? <Mic size={24} aria-hidden="true" /> : <Pause size={24} aria-hidden="true" />}
        </button>
        <span className="hz-dock-text"><b role="status">{state}</b>{more ? <small>{more}</small> : null}</span>
        <Bars source={lesson} still={phase !== "yours" && phase !== "waiting"} />
      </section>
      <div className="hz-acts">
        <button type="button" className="hz-chip" disabled={!live || phase === "opening"} onClick={() => void lesson.hearAgain()}><RotateCcw size={16} aria-hidden="true" /> أعدها عليّ</button>
        {s.open ? <button type="button" className="hz-chip is-on" onClick={() => void lesson.forgive()}><Check size={16} aria-hidden="true" /> قلتُها صحيحة</button>
          : task && task.step !== "heart" && task.step !== "join" && task.step !== "all" ? <button type="button" className="hz-chip" disabled={!live || phase === "opening"} onClick={() => void lesson.skip()}><SkipForward size={16} aria-hidden="true" /> أحفظها</button> : null}
      </div>
      {s.mute ? <p className="hz-dim hz-center" role="status">صوت المعلّم يحتاج اتصالًا. اقرأ من الصفحة، وأنا أسمعك.</p> : null}
      {dark ? (
        <button type="button" className={`hz-dark is-${phase}`} aria-label="أظهر الصفحة" onClick={() => setDark(false)}>
          <i aria-hidden="true" />
          <b>{state}</b>
          <small>{s.learned > path.from ? `معك ${arDigits(s.learned - path.from)} من ${arDigits(path.to - path.from)}. ` : ""}المس لتعود الصفحة.</small>
        </button>
      ) : null}
    </main>
  );
}

/** What the ayah says, from al-Muyassar: two lines, and all of it with a touch. Whoever knows the meaning holds the words sooner. */
function Meaning({ quran, ayah }: { quran: Quran; ayah: number }) {
  const [all, setAll] = React.useState(false);
  const [s, a] = quran.q.ref(quran.q.ayahAt[ayah]!);
  const text = useQuery({ queryKey: ["hifz2", "muyassar"], queryFn: loadMuyassarCache, ...forever }).data?.[String(s)]?.[a];
  if (!text) return null;
  return (
    <button type="button" className={`hz-meaning${all ? " is-all" : ""}`} aria-expanded={all} onClick={() => setAll((x) => !x)}>
      <span>{text}</span>
      <small>التفسير الميسر</small>
    </button>
  );
}
