/**
 * «كم يتسع وقتك؟»: the minutes, the new, and the cycle that they carry. What the choice
 * costs in a year is told before it is made. Every change is seen at once in the day's bar.
 */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Switch } from "@/components/ui/Switch";
import { Q2Error, Q2Loading } from "@/quran2/components/ui";
import { endAt } from "@/lib/appHistory";
import { arDigits } from "@/quran2/data/arabic";
import "@/styles/hifz2.css";
import { fromPhone } from "../fromPhone";
import { Balance } from "../parts/Balance";
import { Cycle, Short } from "../parts/Cycle";
import { DayBar, Legend } from "../parts/DayBar";
import { Range } from "../parts/Range";
import { RingCard } from "../parts/RingCard";
import { TeacherSelect } from "../parts/TeacherSelect";
import { Top } from "../parts/Top";
import { howMuch, minutes } from "../say";
import { FIRST_PLAN, LEAST_MINUTES, setSettings, useSettings } from "../settings";
import { dayOf } from "../tend/day";
import { ORDER } from "../tend/names";
import { loadBase, signOf, type Base } from "../tend/useTend";
import { LEAST_CYCLE, MOST_CYCLE, plan, type Fresh, type Wish } from "../tend/wird";
import { useQuran } from "../useQuran";
import type { Quran } from "../words";

const HOME = "/quran/hifz";
/** As far as the slider goes; whoever needs more is offered it. */
const TO = 120;

export default function PlanPage() {
  const quran = useQuran();
  if (quran.isError) return <main className="hz"><Q2Error label="تعذّر فتح المصحف." onRetry={() => void quran.refetch()} /></main>;
  if (!quran.data) return <main className="hz"><Q2Loading /></main>;
  return <Loaded quran={quran.data} />;
}

function Loaded({ quran }: { quran: Quran }) {
  const base = useQuery({ queryKey: ["hifz2", "base"], queryFn: () => loadBase(quran), refetchOnWindowFocus: false, ...fromPhone });
  if (base.isError) return <main className="hz"><Q2Error label="تعذّر فتح خطتك." onRetry={() => void base.refetch()} /></main>;
  if (!base.data) return <main className="hz"><Q2Loading /></main>;
  return <PlanView base={base.data} />;
}

const FRESH: Array<{ value: Fresh; label: string }> = [
  { value: "none", label: "لا جديد" },
  { value: "five", label: "خمس آيات" },
  { value: "half", label: "نصف صفحة" },
  { value: "page", label: "صفحة" },
];

function PlanView({ base }: { base: Base }) {
  const navigate = useNavigate();
  const settings = useSettings();
  const first = settings.plan === null;
  const { shape, held, pace, was } = base;
  const [wish, setWish] = React.useState<Wish>(() => settings.plan ?? { ...FIRST_PLAN, fresh: held.length ? "none" : "five" });
  const change = (patch: Partial<Wish>) => {
    const next = { ...wish, ...patch };
    setWish(next);
    // The first time, nothing is settled before «ابدأ».
    if (!first) setSettings({ plan: next });
  };
  const [words, pages] = React.useMemo(() => [held.reduce((n, h) => n + shape.words(h.id), 0), held.reduce((n, h) => n + shape.page(h.id), 0)], [held, shape]);
  const all = words > 77_400;
  const later = React.useDeferredValue(wish);
  /** A day of this plan, as if everything held had just been told. */
  const [at] = React.useState(() => Date.now());
  const day = React.useMemo(() => {
    const today = dayOf(at);
    const fresh = held.map((h) => (h.learned && today - dayOf(h.learned) < 10 ? h : { ...h, read: 0, since: at }));
    // As long as nothing is changed here, the cycle is the one in force.
    return plan({ shape, held: fresh, weak: [], today, dayOf, pace, wish: later, was: was?.wish === signOf(later) ? was : null });
  }, [held, shape, pace, later, at, was]);
  const total = day.time.near + day.time.cycle + day.time.fresh;
  const start = () => {
    setSettings({ plan: wish });
    endAt(HOME);
  };

  return (
    <main className="hz">
      <Top title={first ? "كم يتسع وقتك؟" : "خطتك"} />
      <div className="hz-scroll">
        {was?.begun && was.wish !== signOf(wish) ? <p className="hz-card hz-line" role="status">بدأتَ ورد اليوم، فهذا التغيير من الغد.</p> : null}
        <section className="hz-card hz-set" aria-label="وقتك">
          <div className="hz-head"><b>{arDigits(wish.minutes)} دقيقة في اليوم</b><span>{words ? `تحفظ ${howMuch(pages)}` : "تبدأ من أول محفوظك"}</span></div>
          <Range label="دقائقك في اليوم" value={Math.min(TO, wish.minutes)} min={LEAST_MINUTES} max={TO} step={5} say={(v) => `${arDigits(v)} دقيقة`} onChange={(v) => change({ minutes: v })} />
          {total ? (
            <>
              <DayBar time={{ fresh: day.time.fresh, near: day.time.near, cycle: day.time.cycle }} />
              <Legend parts={ORDER.filter((p) => p !== "weak" && day.time[p] > 0)} />
            </>
          ) : null}
          {day.over ? <Short wish={wish} over={day.over} onChange={change} /> : null}
        </section>

        {words ? (
          <Cycle wish={wish} days={day.days} pages={pages} onChange={(cycle) => change({ cycle })}>
            <p className="hz-dim">لا تغيب عنك صفحة أكثر من دورتك، والضعيف يعود قبلها. ومن سبعة أيام إلى شهر: كما في حديث عبد الله بن عمرو في الصحيحين.</p>
            <button type="button" className={`hz-chip${wish.cycle === null ? " is-on" : ""}`} aria-pressed={wish.cycle === null} onClick={() => change({ cycle: null })}>أقصر ما يتسع له وقتك</button>
          </Cycle>
        ) : null}

        {all ? null : (
          <section className="hz-card hz-set" aria-label="الجديد">
            <div className="hz-head"><b>الجديد كل يوم</b>{day.lightened && later.fresh !== "none" ? <span>وقتك يخفّفه الآن</span> : null}</div>
            <SegmentedControl label="كم تحفظ كل يوم؟" value={wish.fresh} options={FRESH} onChange={(fresh) => change({ fresh })} />
            {wish.fresh !== "none" ? (
              <SegmentedControl label="من أين يأتي الجديد؟" value={wish.order} options={[{ value: "back", label: "من آخر المصحف" }, { value: "front", label: "من أوله" }]} onChange={(order) => change({ order })} />
            ) : null}
            {wish.fresh !== "none" && !first ? <TeacherSelect /> : null}
          </section>
        )}
        {wish.fresh !== "none" && !all ? <Balance wish={later} held={words} pace={pace} days={Math.min(MOST_CYCLE, Math.max(day.days, words ? LEAST_CYCLE : 14))} /> : null}

        {first ? (
          <button type="button" className="hz-btn is-wide" disabled={!words && wish.fresh === "none"} onClick={start}>{total ? `ابدأ: ${minutes(total)} اليوم` : "ابدأ"}</button>
        ) : (
          <>
            <button type="button" className="hz-card hz-rows hz-row is-alone" onClick={() => navigate(`${HOME}/held`)}><span><b>محفوظك</b><small>{words ? howMuch(pages) : "لا شيء بعد"}</small></span></button>
            <RingCard />
            <section className="hz-card hz-setting">
              <span><b>أيام العذر</b><small>تتوقف خطتك بلا سبب يُذكر، ثم تعود من حيث وقفت.</small></span>
              <Switch checked={settings.away} onCheckedChange={(away) => setSettings({ away })} aria-label="أيام العذر" />
            </section>
          </>
        )}
      </div>
    </main>
  );
}
