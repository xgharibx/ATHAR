/**
 * In a recitation's record: what of it went into «مصحفي بصوتي». And for whoever has not begun one: the page they have just
 * recited well, to be heard, and to be the first of a whole mushaf in their voice, while its sound is still there.
 */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { Pause, Play } from "lucide-react";
import { arDigits } from "@/quran2/data/arabic";
import { found, gather, heldOf, isHeld, soundFor, type Gained, type Gathering } from "../mine/gather";
import { askToStay } from "../mine/store";
import { RATE } from "../mine/tape";
import { useGathering } from "../mine/useMine";
import { settlePocket } from "../pocket";
import { aloud, type SittingRecord } from "../record";
import { countAyahs, countPages } from "../say";
import { getSettings, setSettings, useSettings } from "../settings";
import { allowSound, playBack } from "../voice";
import { rangeName, type Quran } from "../words";

const MINE = "/quran/hifz/mine";
/** It is offered three times at most, a week apart. */
const TIMES = 3;
const WEEK = 7 * 86_400_000;
/** Worth beginning with: so many words, or a page, or a surah; and hardly any help. */
const WORDS = 60;
const DEAR = 4;
/** So many pages are named one by one. */
const NAMED = 3;

export function MineCard({ quran, record }: { quran: Quran; record: SittingRecord }) {
  const { mine } = useSettings();
  const got = useGathering(record.at);
  const [now] = React.useState(() => Date.now());
  if (!aloud(record)) return null;
  if (mine.on) return got ? <Got quran={quran} record={record} got={got} /> : null;
  if (record.way !== "front" || !isHeld(record.at) || mine.asked >= TIMES || now - mine.last < WEEK) return null;
  return <Offer quran={quran} record={record} />;
}

const HOW: Record<Gained["how"], (page: string, left: number) => string> = {
  new: (page, left) => (left ? `الصفحة ${page}: دخل منها ما تلوت، ${rest(left)}.` : `الصفحة ${page} صارت بصوتك.`),
  more: (page, left) => (left ? `الصفحة ${page}: زاد ما بصوتك منها، ${rest(left)}.` : `الصفحة ${page} اكتملت بصوتك.`),
  better: (page) => `الصفحة ${page}: هذه أحسن من تلاوتك التي كانت، فأخذت مكانها.`,
  chosen: (page) => `الصفحة ${page}: هذه الآن في مصحفك، كما اخترت.`,
  had: (page) => `الصفحة ${page}: في مصحفك تلاوة لا تقلّ عن هذه، فبقيت.`,
};
const rest = (left: number) => (left === 1 ? "وبقيت آية واحدة" : `وبقيت ${countAyahs(left)}`);

function Got({ quran, record, got }: { quran: Quran; record: SittingRecord; got: Gathering }) {
  const navigate = useNavigate();
  const came = got.pages.filter((p) => p.how !== "had");
  const whole = came.filter((p) => !p.left).length;
  if (!got.working && !got.pages.length && !got.full) return null;
  const line = (p: Gained) => HOW[p.how](arDigits(p.page), p.left);
  return (
    <section className="hz-card hz-mine-card" aria-live="polite">
      <div className="hz-head"><b>مصحفي بصوتي</b>{got.working ? <span>أُبقي صوتك…</span> : null}</div>
      {got.full ? <p className="hz-line">لم يبق في هاتفك متسع لصوتك. أفرغ منه شيئًا، ثم {record.way === "pocket" ? "افتح أثر من جديد، وأُبقيه" : "أعد التلاوة"}.</p> : null}
      {got.pages.length <= NAMED ? (
        got.pages.map((p) => (
          <div key={p.page} className="hz-mine-row">
            <p className="hz-line">{line(p)}</p>
            {p.other && !got.working && isHeld(record.at) ? <button type="button" className="hz-chip" onClick={() => void gather(quran, record, undefined, p.page)}>اجعلها هذه</button> : null}
          </div>
        ))
      ) : (
        <p className="hz-line">{came.length ? `دخلت ${countPages(came.length)} من هذه التلاوة${whole && whole < came.length ? `، منها ${countPages(whole)} كاملة` : ""}.` : "ما في مصحفك منها لا يقلّ عن هذه، فبقي كما هو."}</p>
      )}
      {came.length ? <button type="button" className="hz-chip" onClick={() => navigate(came.length === 1 ? `${MINE}/${came[0]!.page}?play=1` : MINE)}>{came.length === 1 ? "اسمعها" : "افتح مصحفك"}</button> : null}
    </section>
  );
}

function Offer({ quran, record }: { quran: Quran; record: SittingRecord }) {
  /** What there is to begin with: its words and its sound. */
  const [first, setFirst] = React.useState<{ from: number; to: number; pcm: Float32Array } | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const stop = React.useRef<(() => void) | null>(null);
  React.useEffect(() => {
    let here = true;
    const h = heldOf(record.at);
    if (!h) return;
    void (async () => {
      const all = [...(await found(quran, h, record.marks)).values()].flat();
      const { q, pages } = quran;
      const good = all.filter(({ piece: p }) => p.dear.reduce((n, x) => n + x, 0) <= DEAR && (p.to - p.from >= WORDS || (p.from === pages[p.page - 1] && p.to === pages[p.page]) || (q.ref(p.from)[1] === 1 && (p.to === q.words || q.ref(p.to)[1] === 1))));
      const best = good.sort((a, b) => b.piece.to - b.piece.from - (a.piece.to - a.piece.from))[0];
      const pcm = best && (await soundFor(h, best.cut));
      if (here && pcm) setFirst({ from: best.piece.from, to: best.piece.to, pcm });
    })().catch(() => undefined);
    return () => void (here = false);
  }, [quran, record]);
  React.useEffect(() => () => stop.current?.(), []);
  if (!first) return null;

  const play = () => {
    stop.current?.();
    stop.current = null;
    if (playing) return setPlaying(false);
    allowSound();
    const p = playBack(first.pcm, RATE);
    stop.current = p.stop;
    setPlaying(true);
    void p.done.then(() => stop.current === p.stop && setPlaying(false));
  };
  const put = (on: boolean) => {
    stop.current?.();
    const { mine } = getSettings();
    setSettings({ mine: { ...mine, on, asked: on ? 0 : mine.asked + 1, last: Date.now() } });
    if (on) void settlePocket(quran).catch(() => undefined);
  };
  return (
    <section className="hz-card hz-mine-card">
      <div className="hz-head"><b>أتبقى هذه بصوتك؟</b></div>
      <p className="hz-line">{rangeName(quran.q, quran.meta, first.from, first.to)}، كما تلوتَها الآن. تكون أول ما في مصحفٍ كاملٍ بصوتك، يجتمع صفحة بعد صفحة كلما سمّعت.</p>
      <div className="hz-mark-actions">
        <button type="button" className={`hz-chip${playing ? " is-on" : ""}`} onClick={play}>{playing ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />} اسمعها</button>
        <button type="button" className="hz-chip" onClick={() => put(false)}>ليس الآن</button>
      </div>
      <button type="button" className="hz-btn is-wide is-quiet" onClick={() => { put(true); void askToStay(); void gather(quran, record); }}>ابدأ بها مصحفي</button>
      <p className="hz-dim">يبقى صوتك على هاتفك وحده، وتحذفه بلمسة. وإن لم تبدأ زال صوت هذه التلاوة مع إغلاق المحضر.</p>
    </section>
  );
}
