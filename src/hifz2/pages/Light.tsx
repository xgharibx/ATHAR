/**
 * «نور محفوظك»: the mushaf as thirty rows of pages, each lit by how firmly it is held.
 * Below it the cycle, and what has been away the longest: the promise, where it can be seen.
 */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, Mic } from "lucide-react";
import { useReread } from "@/hooks/useOnReturn";
import { Q2Error, Q2Loading } from "@/quran2/components/ui";
import { arDigits } from "@/quran2/data/arabic";
import { juzName } from "@/quran2/data/divisions";
import "@/styles/hifz2.css";
import { Cycle, Short } from "../parts/Cycle";
import { Sheet } from "../parts/Sheet";
import { Top } from "../parts/Top";
import { ago, countDays, countPages, howMuch } from "../say";
import { setSettings, useSettings } from "../settings";
import { pageAyahs } from "../tend/bring";
import { dayOf } from "../tend/day";
import { pageLights, type PageLight } from "../tend/light";
import { isWeak, wordOf } from "../tend/spots";
import { useTend, type Tend } from "../tend/useTend";
import { useQuran } from "../useQuran";
import { allowSound } from "../voice";
import { placeName, rangeName, written, type Quran } from "../words";

const HOME = "/quran/hifz";

export default function LightPage() {
  const quran = useQuran();
  if (quran.isError) return <main className="hz"><Q2Error label="تعذّر فتح المصحف." onRetry={() => void quran.refetch()} /></main>;
  if (!quran.data) return <main className="hz"><Q2Loading /></main>;
  return <Loaded quran={quran.data} />;
}

function Loaded({ quran }: { quran: Quran }) {
  const tend = useTend(quran);
  if (tend.isError) return <main className="hz"><Q2Error label="تعذّر فتح محفوظك." onRetry={() => void tend.refetch()} /></main>;
  if (!tend.data) return <main className="hz"><Q2Loading /></main>;
  return <LightView quran={quran} tend={tend.data} />;
}

function LightView({ quran, tend }: { quran: Quran; tend: Tend }) {
  const { q, meta } = quran;
  const { held, shape, wird, today } = tend;
  const navigate = useNavigate();
  const { plan, away } = useSettings();
  /** The cycle's length while it is under the finger; moved by keys, it is settled before it is told. */
  const [moved, setAsked] = React.useState<number | null>(null);
  const asked = moved === plan?.cycle ? null : moved;
  // The hour, read again when the page is come back to.
  const [now] = useReread(() => Date.now());
  const starts = React.useMemo(() => meta.pages.map(([s, a]) => q.surahAt[s - 1]! + a - 1), [q, meta]);
  const pageOf = React.useCallback((id: number) => {
    let lo = 0;
    let hi = 603;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid]! <= id) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }, [starts]);
  const lights = React.useMemo(() => pageLights(shape, held, pageOf, now), [shape, held, pageOf, now]);
  /** The first page of each juz, 0 to 603. */
  const juz = React.useMemo(() => [...meta.juz.map(([s, a]) => pageOf(q.surahAt[s - 1]! + a - 1)), 604], [meta, pageOf, q]);
  const todays = React.useMemo(() => new Set((wird ? [...wird.cycle, ...wird.near] : []).flatMap(([a, b]) => Array.from({ length: b - a }, (_, i) => pageOf(a + i)))), [wird, pageOf]);
  const [open, setOpen] = React.useState(0);
  const pages = held.reduce((n, h) => n + shape.page(h.id), 0);
  const oldest = held.filter((h) => h.read).sort((a, b) => a.read - b.read)[0];
  const unheard = held.filter((h) => !h.read).length;

  return (
    <main className="hz">
      <Top title="نور محفوظك"><span className="hz-much">{held.length ? howMuch(pages) : ""}</span></Top>
      <div className="hz-scroll">
        <section className="hz-card hz-light" aria-label="صفحات المصحف في ثلاثين جزءًا">
          {Array.from({ length: 30 }, (_, i) => i + 1).map((n) => {
            const from = juz[n - 1]!;
            const to = juz[n]!;
            const mine = lights.slice(from, to).filter((l): l is PageLight => l !== null);
            return (
              <button key={n} type="button" aria-label={`${juzName(n)}، ${mine.length ? `تحفظ منه ${countPages(mine.length)}` : "لا تحفظ منه شيئًا"}`} onClick={() => setOpen(n)}>
                <span>{arDigits(n)}</span>
                {lights.slice(from, to).map((l, k) => <Cell key={k} l={l} today={todays.has(from + k)} />)}
              </button>
            );
          })}
          <p className="hz-dim">كل خانة صفحة، ونورها بقدر ثباتها عندك. والمحاطة من ورد اليوم.</p>
        </section>
        {held.length && wird && plan ? (
          <Cycle wish={asked === null ? plan : { ...plan, cycle: asked }} days={asked ?? (tend.later || wird.over ? wird.days : plan.cycle ?? wird.days)} pages={pages} onChange={setAsked} onDone={(cycle) => { setAsked(null); setSettings({ plan: { ...plan, cycle } }); }}>
            {tend.later ? <p className="hz-line" role="status">بدأتَ ورد اليوم، فخطتك الجديدة من الغد.</p>
              : wird.over ? <Short wish={plan} over={wird.over} onChange={(patch) => { setAsked(null); setSettings({ plan: { ...plan, ...patch } }); }} /> : null}
            {oldest ? <p className="hz-line">أبعد ما غاب عنك: {placeName(q, q.ayahAt[oldest.id]!)}، تلوتَه {ago(today - dayOf(oldest.read))}.</p> : null}
            {unheard ? <p className="hz-dim">{unheard === held.length ? "لم أسمع محفوظك بعد. في هذه الدورة أسمعه كله." : "وما لم أسمعه منك بعد يأتيك في هذه الدورة."}</p> : null}
            {wird.round > wird.days ? <p className="hz-dim">دورتك هذه المرة {countDays(wird.round)}. ولا يتراكم عليك شيء.</p> : null}
            <button type="button" className="hz-chip" onClick={() => navigate(`${HOME}/plan`)}>خطتك</button>
          </Cycle>
        ) : null}
        {!held.length ? <p className="hz-card hz-line">لم تخبرني بعد بما تحفظ.</p> : away ? <p className="hz-card hz-line">أنت في أيام عذر. متى عدت، نكمل من حيث وقفنا.</p> : null}
        <button type="button" className="hz-btn is-wide is-quiet" onClick={() => navigate(`${HOME}/held`)}>{held.length ? "عدّل ما تحفظ" : "ما الذي تحفظه؟"}</button>
      </div>
      <Sheet open={open > 0} onClose={() => setOpen(0)} label={open ? juzName(open) : "الجزء"}>
        {open ? <JuzLight key={open} quran={quran} tend={tend} juz={open} from={juz[open - 1]!} to={juz[open]!} lights={lights} onJuz={setOpen} onRecite={(p) => { allowSound(); navigate(`${HOME}/recite?way=front&page=${p}`); }} /> : null}
      </Sheet>
    </main>
  );
}

/** A weak page must be seen among strong ones. */
const shine = (l: PageLight): string => (0.14 + 0.86 * Math.pow(l.light, 1.5)).toFixed(2);

function Cell({ l, today }: { l: PageLight | null; today: boolean }) {
  return <i className={`${l ? (l.heard ? "is-held" : "is-held is-new") : ""}${today ? " is-today" : ""}`} style={l ? ({ "--l": shine(l) } as React.CSSProperties) : undefined} aria-hidden="true" />;
}

/** One juz from near: its pages by number, and the one that is touched. */
function JuzLight({ quran, tend, juz, from, to, lights, onJuz, onRecite }: { quran: Quran; tend: Tend; juz: number; from: number; to: number; lights: Array<PageLight | null>; onJuz: (n: number) => void; onRecite: (page: number) => void }) {
  const { q, meta } = quran;
  const first = lights.findIndex((l, p) => l && p >= from && p < to);
  const [page, setPage] = React.useState(first < 0 ? from : first);
  const [a, b] = pageAyahs(q, meta, page + 1);
  const mine = tend.held.filter((h) => h.id >= a && h.id < b);
  const heard = mine.filter((h) => h.read);
  const last = heard.length ? ago(tend.today - dayOf(Math.min(...heard.map((h) => h.read)))) : "";
  const weak = tend.spots.filter((x) => isWeak(x) && x.count).map((x) => wordOf(q, x.key)).filter((w) => w >= q.ayahAt[a]! && w < q.ayahAt[b]!).sort((x, y) => x - y);
  return (
    <div className="hz-part">
      <div className="hz-pager">
        <button type="button" className="hz-icon" disabled={juz === 1} aria-label="الجزء السابق" onClick={() => onJuz(juz - 1)}><ChevronRight size={20} aria-hidden="true" /></button>
        <h2>{juzName(juz)}</h2>
        <button type="button" className="hz-icon" disabled={juz === 30} aria-label="الجزء التالي" onClick={() => onJuz(juz + 1)}><ChevronLeft size={20} aria-hidden="true" /></button>
      </div>
      <div className="hz-pages is-lit">
        {Array.from({ length: to - from }, (_, i) => from + i).map((p) => (
          <button key={p} type="button" className={`${lights[p] ? "is-held" : ""}${p === page ? " is-on" : ""}`} aria-pressed={p === page} aria-label={`الصفحة ${arDigits(p + 1)}${lights[p] ? "، تحفظها" : ""}`} style={lights[p] ? ({ "--l": shine(lights[p]!) } as React.CSSProperties) : undefined} onClick={() => setPage(p)}><span>{arDigits(p + 1)}</span></button>
        ))}
      </div>
      <p className="hz-line"><b>{rangeName(q, meta, q.ayahAt[a]!, q.ayahAt[b]!)}</b></p>
      <p className="hz-dim">
        {!mine.length ? "ليست في محفوظك." : !heard.length ? "لم أسمعها منك بعد." : heard.length === mine.length ? `تلوتَها ${last}.` : `سمعتُ بعضها ${last}، ولم أسمع الباقي بعد.`}
        {weak.length ? <> تعثّرتَ فيها عند: {weak.slice(0, 4).map((w, i) => <React.Fragment key={w}>{i ? "، " : ""}<span className="hz-q">{written(quran, w)}</span></React.Fragment>)}{weak.length > 4 ? "، …" : "."}</> : null}
      </p>
      <button type="button" className="hz-btn is-wide" onClick={() => onRecite(page + 1)}><Mic size={19} aria-hidden="true" /> اتلُ هذه الصفحة</button>
    </div>
  );
}
