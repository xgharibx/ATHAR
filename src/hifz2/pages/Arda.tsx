/**
 * «عَرْضة رمضان»: all that is held, once in the year, to someone who listens. The thirty nights
 * and what each carries, tonight's part, and this year beside the last.
 */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { Mic, UserRound } from "lucide-react";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Q2Error, Q2Loading } from "@/quran2/components/ui";
import { arDigits } from "@/quran2/data/arabic";
import "@/styles/hifz2.css";
import { tellOf, untell } from "../db";
import { Hadith } from "../parts/Hadith";
import { Top } from "../parts/Top";
import { againAddress } from "../plan";
import { isFull, LAST } from "../ramadan/arda";
import { useArda, type ArdaData } from "../ramadan/useArda";
import { countDays, countNights, howMuch, inOne, minutes, nightName, somePlaces } from "../say";
import { setSettings, useSettings } from "../settings";
import { dateOf } from "../tend/day";
import { inWords, spansName } from "../tend/names";
import { listed, type Span } from "../tend/wird";
import { useQuran } from "../useQuran";
import { allowSound } from "../voice";
import { rangeName, type Quran } from "../words";

const HOME = "/quran/hifz";

export default function ArdaPage() {
  const quran = useQuran();
  if (quran.isError) return <main className="hz"><Q2Error label="تعذّر فتح المصحف." onRetry={() => void quran.refetch()} /></main>;
  if (!quran.data) return <main className="hz"><Q2Loading /></main>;
  return <Loaded quran={quran.data} />;
}

function Loaded({ quran }: { quran: Quran }) {
  const { arda } = useSettings();
  const data = useArda(quran, arda);
  if (data.isError) return <main className="hz"><Q2Error label="تعذّر فتح العَرْضة." onRetry={() => void data.refetch()} /></main>;
  if (!data.data) return <main className="hz"><Q2Loading /></main>;
  return <ArdaView quran={quran} a={data.data} again={() => void data.refetch()} />;
}

const date = (day: number) => dateOf(day).toLocaleDateString("ar-u-nu-arab", { weekday: "long", day: "numeric", month: "long" });

function ArdaView({ quran, a, again }: { quran: Quran; a: ArdaData; again: () => void }) {
  const { q, meta } = quran;
  const { state, month, phase } = a;
  const navigate = useNavigate();
  const { plan } = useSettings();
  const tonight = phase === "in" ? Math.min(state.tonight, month.days) : 0;
  const [touched, setNight] = React.useState<number | null>(null);
  const night = touched ?? Math.max(1, tonight);
  const recite = (list: Span[]) => {
    allowSound();
    navigate(againAddress(inWords(quran, list), "front"));
  };
  const say = (times: 1 | 2) => setSettings({ arda: { year: month.year, times } });
  const more = plan ? a.part.seconds / 60 - plan.minutes : 0;
  const done = state.all > 0 && state.left <= 0;
  const said = state.nights.filter((n) => n.said).length;

  return (
    <main className="hz">
      <Top title="عَرْضة رمضان"><span className="hz-much">{a.held ? howMuch(a.pages) : ""}</span></Top>
      <div className="hz-scroll">
        <p className="hz-sub"><span>محفوظك كله، مرةً في العام، على من يسمعك.</span></p>
        <Hadith of="arda" />

        {!a.held ? (
          <section className="hz-card hz-today">
            <p className="hz-line">أقسّم محفوظك على ليالي الشهر. فقل لي أولًا ما تحفظه.</p>
            <button type="button" className="hz-btn is-wide is-quiet" onClick={() => navigate(`${HOME}/held`)}>ما الذي تحفظه؟</button>
          </section>
        ) : (
          <>
            {phase === "after" ? (
              <section className="hz-card hz-today" aria-label="تمّت">
                <div className="hz-head"><b>عَرْضة {arDigits(month.year)}</b><span>{countNights(said)}</span></div>
                <p className="hz-line">{done ? `عرضتَ محفوظك كله${state.times === 2 ? " مرتين" : ""}.` : `عرضتَ ${arDigits(Math.round((1 - state.left / Math.max(1, state.all)) * 100))}٪ من محفوظك.`} تقبّل الله منك، وبلّغك رمضان القادم.</p>
              </section>
            ) : null}
            {phase === "in" && a.yes ? (
              <section className="hz-card hz-today" aria-label="الليلة">
                <div className="hz-head"><b>{nightName(tonight)}</b><span>{done ? "تمّت العَرْضة" : state.next.length ? minutes(a.part.seconds * (words(a, state.next) / Math.max(1, state.all / LAST))) : "تمّت"}</span></div>
                {done ? <p className="hz-line">عرضتَ محفوظك كله{state.times === 2 ? " مرتين" : ""}. تقبّل الله منك.</p>
                  : state.next.length ? (
                    <>
                      <p className="hz-line"><b>{spansName(quran, state.next, 3)}</b></p>
                      <button type="button" className="hz-btn is-wide" onClick={() => recite(state.next)}><Mic size={19} aria-hidden="true" /> اعرضها الآن</button>
                      <button type="button" className="hz-btn is-wide is-quiet" onClick={() => void tellOf(q, "person", state.next).then(again)}><UserRound size={18} aria-hidden="true" /> عرضتُها على غير أثر</button>
                      <p className="hz-dim">على شيخك، أو صاحبك، أو صلّيتَ بها وخلفك من يسمع.</p>
                    </>
                  ) : <p className="hz-line">عرضتَ ما لهذه الليلة. وغدًا نكمل من حيث وقفت، إن شاء الله.</p>}
                {a.person !== null && (done || !state.next.length) ? <button type="button" className="hz-chip" onClick={() => void untell(q, a.person!).then(again)}>لم أعرضها بعد</button> : null}
              </section>
            ) : null}

            <section className="hz-card hz-set" aria-label="ليالي الشهر">
              <div className="hz-nights">
                {Array.from({ length: 30 }, (_, i) => i + 1).map((n) => <Night key={n} n={n} a={a} tonight={tonight} on={night === n} onTouch={() => setNight(n)} />)}
              </div>
              <p className="hz-line hz-center" role="status">{nightLine(quran, a, night, tonight)}</p>
            </section>

            {phase !== "after" && !a.yes ? (
              <section className="hz-card hz-set" aria-label="عَرْضة هذا العام">
                <SegmentedControl label="كم مرة؟" value={String(a.times)} options={[{ value: "1", label: "مرة" }, { value: "2", label: "مرتين" }]} onChange={(v) => say(v === "2" ? 2 : 1)} />
                <p className="hz-line">كل ليلة {inOne(a.part.pages)}، نحو {minutes(a.part.seconds, "دقيقتين")}. وتنتهي في الليلة التاسعة والعشرين، فقد لا يتم الشهر ثلاثين.</p>
                {more > 1 ? <p className="hz-dim">هذا أطول من وقتك في خطتك ({arDigits(plan!.minutes)} دقيقة). اعرض ما تيسّر، وما بقي يُقسَم على ما بقي من الليالي.</p> : null}
                <button type="button" className="hz-btn is-wide" onClick={() => say(a.times)}>{phase === "in" ? "نبدأ الليلة" : "نعم، نبدأ من أول ليلة"}</button>
              </section>
            ) : null}
            {phase === "before" && a.yes ? (
              <section className="hz-card hz-set">
                <p className="hz-line">نبدأ مساء {date(month.first - 1)}، إن شاء الله. بقي {countDays(Math.max(1, month.first - 1 - a.today))}. وتحلّ العَرْضة محلّ الدورة في يومك حتى تتم، فقد تغيب عنك فيها صفحة أكثر من دورتك. أما القريب والضعيف فيعودان كعادتهما.</p>
                <SegmentedControl label="كم مرة؟" value={String(a.times)} options={[{ value: "1", label: "مرة" }, { value: "2", label: "مرتين" }]} onChange={(v) => say(v === "2" ? 2 : 1)} />
                <button type="button" className="hz-chip" onClick={() => setSettings({ arda: null })}>لا أريدها هذا العام</button>
              </section>
            ) : null}

            {phase !== "before" ? <Beside a={a} /> : null}
            {a.care.length ? (
              <section className="hz-card hz-set" aria-label="أولى بعنايتك">
                <div className="hz-head"><b>أولى بعنايتك</b><span>{somePlaces(a.care.length)}</span></div>
                <p className="hz-line">{a.care.slice(0, 3).map((c) => rangeName(q, meta, c.words[0], c.words[1])).join("، ")}{a.care.length > 3 ? "، وغيرها" : ""}: احتجتَ فيها إلى فتح.</p>
                <button type="button" className="hz-chip" onClick={() => { allowSound(); navigate(againAddress(a.care.slice(0, 12).map((c) => c.words), "front")); }}>أعدها وحدها</button>
              </section>
            ) : null}
          </>
        )}
        {phase === "before" ? <p className="hz-foot">أول رمضان {arDigits(month.year)} المتوقع: {date(month.first)}، وقد يتقدم أو يتأخر يومًا بالرؤية. وتضبطه في إعدادات الصلاة.</p> : null}
      </div>
    </main>
  );
}

const words = (a: ArdaData, list: Span[]) => listed(list).reduce((n, id) => n + a.shape.words(id), 0);
const pages = (a: ArdaData, list: Span[]) => listed(list).reduce((n, id) => n + a.shape.page(id), 0);

/** One night as a small moon: full when its part was recited, or some of it; tonight's has a ring. */
function Night({ n, a, tonight, on, onTouch }: { n: number; a: ArdaData; tonight: number; on: boolean; onTouch: () => void }) {
  const past = a.state.nights[n - 1];
  const gone = a.phase === "after" || n < tonight || (n === tonight && (past?.said ?? 0) > 0);
  const how = gone && past ? (isFull(past) ? "full" : past.said ? "some" : "none") : "ahead";
  const words = { full: "، عُرضت", some: "، عُرض بعضها", none: "، مضت", ahead: n === tonight ? "، الليلة" : "" }[how];
  if (a.phase === "after" && n > a.month.days) return <span className="is-none" aria-hidden="true" />;
  return (
    <button type="button" className={`is-${how}${n === tonight ? " is-tonight" : ""}${n > 20 ? " is-ten" : ""}${on ? " is-on" : ""}`} aria-pressed={on} aria-label={`${nightName(n)}${words}`} onClick={onTouch}>{arDigits(n)}</button>
  );
}

/** What the touched night carries, or what was recited on it. */
function nightLine(quran: Quran, a: ArdaData, n: number, tonight: number): string {
  const name = nightName(n);
  const past = a.state.nights[n - 1];
  if (past && (n < tonight || a.phase === "after")) return past.said ? `${name}: عرضتَ ${inOne(past.pages)}${past.opened ? `، وفُتح عليك ${past.opened === 1 ? "مرة" : past.opened === 2 ? "مرتين" : `${arDigits(past.opened)} مرات`}` : ""}` : `${name}: ما فاتك فيها قُسم على ما بعدها`;
  if (n === tonight && past?.said && !a.state.next.length) return `${name}: عرضتَ ${inOne(past.pages)}. تمّت.`;
  if (n > LAST) return `${name}، إن تمّ الشهر: لما بقي`;
  const list = a.nights.get(n) ?? [];
  if (!list.length) return a.state.left <= 0 ? "تمّت العَرْضة قبلها، والحمد لله" : `${name}: خفيفة`;
  return `${name}: ${spansName(quran, list, 3)}، ${inOne(pages(a, list))}`;
}

/** This year's beside the last's. */
function Beside({ a }: { a: ArdaData }) {
  const full = a.state.nights.filter((n) => n.said).length;
  return (
    <>
      <section className="hz-card hz-nums is-three" aria-label="عَرْضة هذا العام">
        <span><b>{arDigits(a.state.opened)}</b><small>{a.phase === "in" ? "فُتح عليك إلى الليلة" : "فُتح عليك فيها"}</small></span>
        <span>{a.before ? <><b>{arDigits(a.phase === "in" ? a.before.upTo : a.before.all)}</b><small>{a.phase === "in" ? "في مثلها من العام الماضي" : "في العام الماضي"}</small></> : <><b>{arDigits(full)}</b><small>{full === 1 ? "ليلة عرضتَ فيها" : "ليالٍ عرضتَ فيها"}</small></>}</span>
        <span><b>{arDigits(Math.round((1 - a.state.left / Math.max(1, a.state.all)) * 100))}٪</b><small>من محفوظك{a.times === 2 ? "، مرتين" : ""}</small></span>
      </section>
      {a.before ? null : <p className="hz-card hz-line">هذه أول عَرْضة لك مع أثر. في رمضان القادم تراها بجانب عَرْضته.</p>}
    </>
  );
}
