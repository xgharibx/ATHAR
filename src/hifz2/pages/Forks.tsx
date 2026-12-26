/**
 * «مفترقاتك»: a map of the places this person has mixed up, drawn from their own slips and from nothing else; the forks
 * of today, to be recited both ways; and five at a time of what is most alike in what they hold, before it is mixed up.
 */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, Mic } from "lucide-react";
import { Q2Error, Q2Loading } from "@/quran2/components/ui";
import { arDigits } from "@/quran2/data/arabic";
import "@/styles/hifz2.css";
import { waysThrough } from "../fork/map";
import { partings } from "../fork/signs";
import { ROUND, round } from "../fork/twins";
import { forkAddress, forkName, useForks, type Mapped, type OnTheMap } from "../fork/useForks";
import { ForkRing } from "../parts/ForkRing";
import { ForkSign } from "../parts/icons";
import { Top } from "../parts/Top";
import { againAddress } from "../plan";
import { ago, countForks, countTimes, minutes, stateOf } from "../say";
import { getSettings } from "../settings";
import { stops } from "../silent";
import { dayOf } from "../tend/day";
import { USUAL_PACE } from "../tend/wird";
import { useQuran } from "../useQuran";
import { allowSound } from "../voice";
import { line, type Quran } from "../words";

const HOME = "/quran/hifz";

export default function ForksPage() {
  const quran = useQuran();
  if (quran.isError) return <main className="hz"><Q2Error label="تعذّر فتح المصحف." onRetry={() => void quran.refetch()} /></main>;
  if (!quran.data) return <main className="hz"><Q2Loading /></main>;
  return <Loaded quran={quran.data} />;
}

function Loaded({ quran }: { quran: Quran }) {
  const map = useForks(quran);
  if (map.isError) return <main className="hz"><Q2Error label="تعذّر فتح مفترقاتك." onRetry={() => void map.refetch()} /></main>;
  if (!map.data) return <main className="hz"><Q2Loading /></main>;
  return <MapView quran={quran} map={map.data} />;
}

/** What is said in the one place and in the other where it was slipped: a few words of each, and the shared ones before them, or else after them. */
function pointOf(quran: Quran, f: OnTheMap): { trunk: string; a: string; b: string; then: string } {
  const all = partings(f.roads);
  const near = (p: (typeof all)[number]) => Math.min(Math.abs(p.a[0] - f.a), Math.abs(p.b[0] - f.b));
  const p = all.reduce((x, y) => (near(y) < near(x) ? y : x), all[0] ?? { a: [f.a, f.a + 1], b: [f.b, f.b + 1], before: 0, after: 0 });
  const words = (from: number, to: number) => line(quran, Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i));
  // Its own words, two at most; where it goes straight on, the word after tells.
  const say = ([from, to]: [number, number]) => words(from, from + 1 < to && f.roads.own.has(from + 1) ? from + 2 : from + 1);
  return { trunk: words(p.a[0] - Math.min(2, p.before), p.a[0]), a: say(p.a), b: say(p.b), then: p.before ? "" : words(p.a[1], p.a[1] + Math.min(2, p.after)) };
}

/** So many of a kind are shown; the others when they are asked for. */
const MANY = 8;
function Group({ title, rows }: { title: string; rows: React.ReactNode[] }) {
  const [all, setAll] = React.useState(false);
  if (!rows.length) return null;
  const shown = all || rows.length <= MANY + 2 ? rows : rows.slice(0, MANY);
  return (
    <section className="hz-past" aria-label={title}>
      <h2>{title}</h2>
      <div className="hz-card hz-rows">
        {shown}
        {shown.length < rows.length ? <button type="button" className="hz-more" onClick={() => setAll(true)}>أظهر {countForks(rows.length - shown.length, true)} أخرى</button> : null}
      </div>
    </section>
  );
}

function MapView({ quran, map }: { quran: Quran; map: Mapped }) {
  const { q, meta, text } = quran;
  const { forks, held, book, twins, today } = map;
  const navigate = useNavigate();
  const [on, setOn] = React.useState(() => forks[0]?.key ?? null);
  const i = Math.max(0, forks.findIndex((f) => f.key === on));
  const now = forks[i];
  const open = forks.filter((f) => f.back !== null);
  const due = open.filter((f) => f.back === 0);
  const settled = forks.filter((f) => f.back === null);
  const mayStop = React.useMemo(() => stops(q, text), [q, text]);

  const seconds = (ranges: Array<[number, number]>) => ranges.reduce((n, [a, b]) => n + (b - a) * USUAL_PACE + 4, 0);
  const recite = (ranges: Array<[number, number]>) => {
    allowSound();
    navigate(againAddress(ranges, getSettings().way));
  };
  const asked = due.length ? due : open;
  const ways = React.useMemo(() => waysThrough(q, asked.slice(0, 6), mayStop, book.of), [q, asked, mayStop, book]);
  const five = React.useMemo(() => round(q, twins), [q, twins]);
  const fiveWays = React.useMemo(() => waysThrough(q, five.map(([a, b]) => ({ a, b, at: [[a], [b]] as [number[], number[]], from: 0 as const })), mayStop, book.of), [q, five, mayStop, book]);

  const row = (f: OnTheMap) => {
    const p = pointOf(quran, f);
    return (
      <button key={f.key} type="button" className={`hz-fork-row is-${f.well}`} onClick={() => navigate(forkAddress(q, f.a, f.b))}>
        <b>{forkName(q, f.a, f.b)}</b>
        <span className="hz-q">{p.trunk} <em className="is-a">{p.a}</em> <small>أو</small> <em className="is-b">{p.b}</em> {p.then}</span>
        <small>{f.count > 1 ? `اختلطا عليك ${countTimes(f.count)}، آخرها` : "اختلطا عليك"} {ago(today - dayOf(f.last))}. {stateOf(f)}.</small>
        {map.notes.has(f.key) ? <small className="hz-rule">ضابطك: {map.notes.get(f.key)}</small> : null}
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
    );
  };

  return (
    <main className="hz">
      <Top title="مفترقاتك"><span className="hz-much">{forks.length ? countForks(forks.length) : ""}</span></Top>
      <div className="hz-scroll">
        {now ? (
          <section className="hz-card hz-map">
            <ForkRing q={q} meta={meta} held={held} forks={forks} on={now.key} onPick={setOn} label={`خريطة مفترقاتك على المصحف: ${countForks(forks.length)}${settled.length ? `، رسخ منها ${arDigits(settled.length)}` : ""}`} />
            <div className="hz-map-on">
              <button type="button" className="hz-icon" aria-label="المفترق السابق" disabled={forks.length < 2} onClick={() => setOn(forks[(i + forks.length - 1) % forks.length]!.key)}><ChevronRight size={20} aria-hidden="true" /></button>
              <button type="button" className="hz-map-name" onClick={() => navigate(forkAddress(q, now.a, now.b))}><b>{forkName(q, now.a, now.b)}</b><small>{stateOf(now)}</small></button>
              <button type="button" className="hz-icon" aria-label="المفترق التالي" disabled={forks.length < 2} onClick={() => setOn(forks[(i + 1) % forks.length]!.key)}><ChevronLeft size={20} aria-hidden="true" /></button>
            </div>
            <ul className="hz-legend">
              <li><svg viewBox="0 0 26 6" aria-hidden="true"><path className="is-0" d="M1 3H25" /></svg>لم تعبره</li>
              <li><svg viewBox="0 0 26 6" aria-hidden="true"><path className="is-1" d="M1 3H25" /></svg>عبرتَه مرة</li>
              <li><svg viewBox="0 0 26 6" aria-hidden="true"><path className="is-2" d="M1 3H25" /></svg>رسخ</li>
            </ul>
          </section>
        ) : (
          <section className="hz-card hz-map is-empty">
            <ForkSign size={54} />
            <h2>خريطتك لم تبدأ بعد</h2>
            <p className="hz-line">كلما انتقل لسانك من موضع إلى شبيهه رسمتُ المفترق هنا، بآيتيه وما يفرّق بينهما. لا آلاف المتشابهات، بل ما اختلط عليك أنت.</p>
            <button type="button" className="hz-chip" onClick={() => navigate(forkAddress(q, q.first(2, 58) + 5, q.first(7, 161) + 6))}>انظر مثالًا</button>
          </section>
        )}

        {open.length ? (
          <button type="button" className={`hz-btn is-wide${due.length ? "" : " is-quiet"}`} onClick={() => recite(ways)}>
            <Mic size={19} aria-hidden="true" /> {due.length ? `اعبر ${asked.length > 6 ? countForks(6) : due.length === 1 ? "مفترق اليوم" : countForks(due.length, true)}` : "اعبرها قبل موعدها"}، في {minutes(seconds(ways), "دقيقتين")}
          </button>
        ) : null}

        <Group title="تنتظرك اليوم" rows={due.map(row)} />
        <Group title="تعود إليك" rows={open.filter((f) => f.back !== 0).map(row)} />
        <Group title="رسخت" rows={settled.map(row)} />

        <section className="hz-card hz-today hz-twins">
          <div className="hz-head"><b>قبل أن تختلط</b><span>{twins.length ? countForks(twins.length) : ""}</span></div>
          {twins.length ? (
            <>
              <p className="hz-line">في محفوظك مواضع يشبه بعضها بعضًا ولم تختلط عليك. اتلُ منها {five.length === ROUND ? "خمسة" : "بعضها"} على الوجهين، وما اختلط منها دخل خريطتك.</p>
              <button type="button" className={`hz-btn is-wide${open.length ? " is-quiet" : ""}`} onClick={() => recite(fiveWays)}>
                <Mic size={19} aria-hidden="true" /> جرّبها، في {minutes(seconds(fiveWays), "دقيقتين")}
              </button>
            </>
          ) : held.size ? (
            <p className="hz-line">ليس في محفوظك الآن موضعان متشابهان لم تتلُهما على الوجهين.</p>
          ) : (
            <>
              <p className="hz-line">قل لي ما تحفظه، فأجرّبك في ما يشبه بعضه بعضًا منه.</p>
              <button type="button" className="hz-btn is-wide is-quiet" onClick={() => navigate(`${HOME}/held`)}>ما الذي تحفظه؟</button>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
