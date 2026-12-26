/**
 * «المفترق»: two similar places from near. The words both share are one road, and where they part each goes its own way;
 * then what tells them apart, taken from the text alone, and what this person's own sheikh taught them of it.
 */
import * as React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Mic } from "lucide-react";
import { toast } from "react-hot-toast";
import { Q2Error, Q2Loading } from "@/quran2/components/ui";
import "@/styles/hifz2.css";
import { keepNote } from "../db";
import { forkKey, waysThrough } from "../fork/map";
import type { Roads } from "../fork/roads";
import { byAlphabet, byName, partings, standing, thirds, withThird, type Parting, type Standing } from "../fork/signs";
import { forkAddress, forkName, readFork, useForks, type Mapped } from "../fork/useForks";
import { TeacherVoice } from "../lesson/teacher";
import { loadBreaths } from "../lesson/breaths";
import { Road, type Side } from "../parts/Road";
import { Top } from "../parts/Top";
import { againAddress } from "../plan";
import { ago, countTimes, minutes, somePlaces, stateOf } from "../say";
import { getSettings } from "../settings";
import { stops } from "../silent";
import { dayOf } from "../tend/day";
import { USUAL_PACE } from "../tend/wird";
import { useQuran } from "../useQuran";
import { allowSound } from "../voice";
import { line, placeName, placesName, surahName, type Quran } from "../words";

export default function ForkPage() {
  const quran = useQuran();
  const [params] = useSearchParams();
  if (quran.isError) return <main className="hz"><Q2Error label="تعذّر فتح المصحف." onRetry={() => void quran.refetch()} /></main>;
  if (!quran.data) return <main className="hz"><Q2Loading /></main>;
  return <Loaded quran={quran.data} words={readFork(quran.data.q, params)} />;
}

function Loaded({ quran, words }: { quran: Quran; words: [number, number] | null }) {
  const map = useForks(quran);
  if (map.isError) return <main className="hz"><Q2Error label="تعذّر فتح المفترق." onRetry={() => void map.refetch()} /></main>;
  if (!map.data) return <main className="hz"><Q2Loading /></main>;
  const roads = words && map.data.book.of(...words);
  if (!words || !roads) return <main className="hz"><Top title="المفترق" /><p className="hz-card hz-line">لا أجد هنا موضعين متشابهين.</p></main>;
  return <ForkView key={words.join()} quran={quran} map={map.data} words={words} near={roads} />;
}

const span = ([from, to]: [number, number]): number[] => Array.from({ length: to - from }, (_, i) => from + i);
/** So many places are named; of more, how many there are. */
const NAMED = 6;

function ForkView({ quran, map, words: [a, b], near }: { quran: Quran; map: Mapped; words: [number, number]; near: Roads }) {
  const { q, text } = quran;
  const { book } = map;
  const navigate = useNavigate();
  const key = forkKey(q, a, b);
  const mine = map.forks.find((f) => f.key === key) ?? null;
  const [whole, setWhole] = React.useState(false);
  const roads = (whole && book.of(a, b, true)) || near;

  // ——— The reciter goes down one road, and the words light up as he says them ———
  const voice = React.useRef<TeacherVoice | null>(null);
  const turns = React.useRef(0);
  const [playing, setPlaying] = React.useState<Side | null>(null);
  const [now, setNow] = React.useState(-1);
  const hush = React.useCallback(() => {
    turns.current += 1;
    voice.current?.hush();
    setPlaying(null);
    setNow(-1);
  }, []);
  // He goes quiet when the page is left.
  React.useEffect(() => hush, [hush]);
  const hear = async (side: Side) => {
    allowSound();
    hush();
    if (playing === side) return;
    const turn = turns.current;
    setPlaying(side);
    let said = false;
    try {
      const breaths = await loadBreaths();
      if (turn !== turns.current) return;
      voice.current ??= new TeacherVoice(q, getSettings().reciter, breaths);
      said = await voice.current.play(...roads[side], (w) => turn === turns.current && setNow(w));
    } catch {
      // Said below.
    }
    if (turn !== turns.current) return;
    hush();
    if (!said) toast.error("لم يصل صوت القارئ. تأكد من الاتصال.");
  };

  const ways = React.useMemo(() => waysThrough(q, [mine ?? { a, b, at: [[a], [b]], from: 0 }], stops(q, text), book.of), [q, text, mine, a, b, book]);
  const seconds = ways.reduce((n, [x, y]) => n + (y - x) * USUAL_PACE + 4, 0);
  const signs = React.useMemo(() => signsOf(quran, map, near, a, b), [quran, map, near, a, b]);
  const third = React.useMemo(() => thirds(book.alike, near), [book, near]);

  return (
    <main className="hz">
      <Top title={forkName(q, a, b)} />
      <div className="hz-scroll">
        {mine ? <p className="hz-sub"><span>{mine.count > 1 ? `اختلطا عليك ${countTimes(mine.count)}، آخرها` : "اختلطا عليك"} {ago(map.today - dayOf(mine.last))}. {stateOf(mine)}.</span></p> : null}
        <Road quran={quran} roads={roads} at={mine?.at ?? [[], []]} slips={mine ? "هنا اختلطا" : null} playing={playing} now={now} onHear={(side) => void hear(side)} />
        {near.wider ? <button type="button" className="hz-btn is-wide is-quiet" onClick={() => setWhole(!whole)}>{whole ? "الآيتان وحدهما" : "وما حولهما متشابه، أظهره"}</button> : null}
        <button type="button" className="hz-btn is-wide" onClick={() => { hush(); allowSound(); navigate(againAddress(ways, getSettings().way)); }}>
          <Mic size={19} aria-hidden="true" /> اتلُ الموضعين، في {minutes(seconds, "دقيقتين")}
        </button>

        {signs.length || third.length ? (
          <section className="hz-card hz-tells" aria-labelledby="hz-tells">
            <div className="hz-head"><b id="hz-tells">ما يفرّق بينهما</b></div>
            {signs}
            {third.length ? (
              <p className="hz-line">ولهما {third.length === 1 ? "ثالث" : "أشباه"}: {third.map((w, i) => (
                <React.Fragment key={w}>{i ? "، " : ""}<button type="button" className="hz-link" onClick={() => navigate(forkAddress(q, ...withThird(near, w)))}>{placeName(q, w)}</button></React.Fragment>
              ))}.</p>
            ) : null}
            <p className="hz-dim">من ألفاظ المصحف وحدها، علاماتٍ للحفظ لا للمعنى.</p>
          </section>
        ) : null}
        <Note fork={key} first={map.notes.get(key) ?? ""} />
      </div>
    </main>
  );
}

/** What the text says of where they part: at the point where it was slipped first of all, then at the others that give a rule. */
function signsOf(quran: Quran, map: Mapped, roads: Roads, a: number, b: number): React.ReactNode[] {
  const k = map.book.alike;
  const all = partings(roads).map((p) => ({ p, near: Math.min(Math.abs(p.a[0] - a), Math.abs(p.b[0] - b)) }));
  const point = Math.min(...all.map((x) => x.near));
  const rules = all.map((x) => ({ ...x, s: standing(k, x.p) })).filter((x) => x.s);
  const one = (s: Standing) => Math.min(s.inA.length, s.inB.length) === 1 && Math.max(s.inA.length, s.inB.length) > 1;
  // A rule is one place against several. Where each stands but once, there is nothing to keep but the place itself.
  const kept = rules.filter((x) => one(x.s!) || (x.near === point && Math.max(x.s!.inA.length, x.s!.inB.length) > 1)).sort((x, y) => x.near - y.near).slice(0, 3);
  const out = kept.map(({ s }) => <Where key={`${s!.a[0]}|${s!.b[0]}`} quran={quran} s={s!} />);
  const at = all.find((x) => x.near === point)?.p;
  const letters = at && lettersAt(quran, at);
  if (letters) out.push(<p key="letters" className="hz-line">{letters}</p>);
  return out;
}

/** «… في النساء ١٣ وحدها، و… في ٥ مواضع». */
function Where({ quran, s }: { quran: Quran; s: Standing }) {
  const { q } = quran;
  const places = (list: number[]) => (list.length === 1 ? `في ${placeName(q, list[0]!)} وحدها` : `في ${somePlaces(list.length, "موضعين")}${list.length <= NAMED ? `: ${placesName(q, list)}` : ""}`);
  return (
    <dl className="hz-where">
      <div><dt className="hz-q is-a">{line(quran, span(s.a))}</dt><dd>{places(s.inA)}</dd></div>
      <div><dt className="hz-q is-b">{line(quran, span(s.b))}</dt><dd>{places(s.inB)}</dd></div>
    </dl>
  );
}

const LETTERS: Record<string, string> = { "ا": "الألف", "ب": "الباء", "ت": "التاء", "ث": "الثاء", "ج": "الجيم", "ح": "الحاء", "خ": "الخاء", "د": "الدال", "ذ": "الذال", "ر": "الراء", "ز": "الزاي", "س": "السين", "ش": "الشين", "ص": "الصاد", "ض": "الضاد", "ط": "الطاء", "ظ": "الظاء", "ع": "العين", "غ": "الغين", "ف": "الفاء", "ق": "القاف", "ك": "الكاف", "ل": "اللام", "م": "الميم", "ن": "النون", "ه": "الهاء", "و": "الواو", "ي": "الياء" };

/** A sign in the letters: one that the surah's name has too, or else the order of the alphabet. */
function lettersAt(quran: Quran, p: Parting): React.ReactNode {
  const { q } = quran;
  const [x, y] = [p.a, p.b].map(([from, to]) => (from < to ? line(quran, [from]) : "")) as [string, string];
  if (!x || !y) return null;
  const [s, t] = [surahName(q.ref(p.a[0])[0]), surahName(q.ref(p.b[0])[0])];
  const Q = ({ children, side }: { children: string; side: Side }) => <span className={`hz-q is-${side}`}>{children}</span>;
  const name = s === t ? null : byName(x, y, s, t);
  if (name) {
    const say = (word: string, letter: string, surah: string, side: Side) => <>في <Q side={side}>{word}</Q> {LETTERS[letter]!.slice(2)}، وهي في اسم سورتها «{surah}»</>;
    return <>{name.a ? say(x, name.a, s, "a") : null}{name.a && name.b ? "، و" : null}{name.b ? say(y, name.b, t, "b") : null}.</>;
  }
  const order = byAlphabet(x, y);
  return order ? <>{LETTERS[order[0]]} قبل {LETTERS[order[1]]} في الحروف، و<Q side="a">{x}</Q> قبل <Q side="b">{y}</Q> في المصحف.</> : null;
}

/** «ضابطك»: in the person's own words, or their sheikh's. */
function Note({ fork, first }: { fork: string; first: string }) {
  const [text, setText] = React.useState(first);
  const kept = React.useRef(first);
  const keep = React.useCallback((t: string) => {
    if (t.trim() === kept.current.trim()) return;
    kept.current = t;
    void keepNote(fork, t).catch(() => toast.error("لم يُحفظ. أعد المحاولة."));
  }, [fork]);
  const latest = React.useRef(text);
  React.useLayoutEffect(() => {
    latest.current = text;
  });
  // Kept while it is written, and when the page is left.
  React.useEffect(() => {
    const id = window.setTimeout(() => keep(text), 700);
    return () => window.clearTimeout(id);
  }, [text, keep]);
  React.useEffect(() => () => keep(latest.current), [keep]);
  return (
    <section className="hz-card hz-note-card">
      <label htmlFor="hz-note"><b>ضابطك</b><small>ما علّمك شيخك، أو ما يعينك أنت</small></label>
      <textarea id="hz-note" dir="rtl" rows={3} maxLength={400} value={text} placeholder="اكتبه هنا، فيظهر لك كلما عدت" onChange={(e) => setText(e.target.value)} />
    </section>
  );
}
