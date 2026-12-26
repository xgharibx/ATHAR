/**
 * «محفوظك»: thirty taps, one for each juz; or surah by surah; or page by page inside a juz.
 * What the old «الحفظ» knows is here already when the page opens.
 */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { NumberField } from "@/components/ui/NumberField";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { goBack } from "@/lib/backStack";
import { Q2Error, Q2Loading } from "@/quran2/components/ui";
import { arDigits } from "@/quran2/data/arabic";
import { juzName } from "@/quran2/data/divisions";
import "@/styles/hifz2.css";
import { getHeld, hold, release } from "../db";
import { fromPhone } from "../fromPhone";
import { Sheet } from "../parts/Sheet";
import { Top } from "../parts/Top";
import { countAyahs, countPages, howMuch } from "../say";
import { useSettings } from "../settings";
import { pageAyahs } from "../tend/bring";
import { bringOld, notBrought, readHours, shapeFor } from "../tend/useTend";
import type { Span } from "../tend/wird";
import { useQuran } from "../useQuran";
import { rangeName, surahName, type Quran } from "../words";

const HOME = "/quran/hifz";

export default function HeldPage() {
  const quran = useQuran();
  const held = useQuery({
    queryKey: ["hifz2", "held", Boolean(quran.data)],
    queryFn: async () => {
      readHours();
      const came = await bringOld(quran.data!).catch(notBrought);
      return { ids: (await getHeld()).map((h) => h.id), came };
    },
    enabled: Boolean(quran.data),
    ...fromPhone,
  });
  if (quran.isError || held.isError) return <main className="hz"><Q2Error label="تعذّر فتح محفوظك." onRetry={() => void (quran.isError ? quran : held).refetch()} /></main>;
  if (!quran.data || !held.data) return <main className="hz"><Q2Loading /></main>;
  return <HeldView quran={quran.data} first={held.data.ids} came={held.data.came} />;
}

const listed = ([a, b]: Span) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);

function HeldView({ quran, first, came }: { quran: Quran; first: number[]; came: number }) {
  const { q, meta } = quran;
  const shape = shapeFor(quran);
  const navigate = useNavigate();
  const cache = useQueryClient();
  const { plan } = useSettings();
  const [ids, setIds] = React.useState(() => new Set(first));
  const [by, setBy] = React.useState<"juz" | "surah">("juz");
  const [juz, setJuz] = React.useState(0);
  const [surah, setSurah] = React.useState(0);
  // One change after the other, in the order of the taps.
  const queue = React.useRef<Promise<unknown>>(Promise.resolve());

  const change = React.useCallback((list: number[], on: boolean) => {
    setIds((was) => {
      const next = new Set(was);
      for (const id of list) if (on) next.add(id); else next.delete(id);
      return next;
    });
    queue.current = queue.current.then(() => (on ? hold(list, "told") : release(list))).catch(() => undefined);
  }, []);
  // However this page is left, the one beneath reads again once the last tap has been written.
  React.useEffect(() => () => void queue.current.then(() => cache.invalidateQueries({ queryKey: ["hifz2"] })), [cache]);
  const next = async () => {
    await queue.current;
    if (plan) goBack();
    else navigate(`${HOME}/plan`);
  };

  const juzSpan = React.useCallback((n: number): Span => {
    const at = (k: number) => (k > 30 ? shape.ayahs : q.surahAt[meta.juz[k - 1]![0] - 1]! + meta.juz[k - 1]![1] - 1);
    return [at(n), at(n + 1)];
  }, [q, meta, shape]);
  /** How much of a stretch is held, 0 to 1, by its words. */
  const part = ([a, b]: Span) => {
    let all = 0;
    let mine = 0;
    for (let id = a; id < b; id++) {
      const w = shape.words(id);
      all += w;
      if (ids.has(id)) mine += w;
    }
    return mine / all;
  };
  const pages = [...ids].reduce((n, id) => n + shape.page(id), 0);

  return (
    <main className="hz">
      <Top title="محفوظك">
        <span className="hz-much" role="status">{ids.size ? howMuch(pages) : "لا شيء بعد"}</span>
      </Top>
      <div className="hz-scroll">
        <p className="hz-sub"><b>المس كل جزء تحفظه</b><span>تحفظ بعضه؟ المسه ثانيةً لتختار صفحاته، أو اختر بالسور.</span></p>
        {came ? <p className="hz-card hz-line" role="status">أحضرتُ {countPages(came)} من «الحفظ»، وما هناك باقٍ كما هو.</p> : null}
        <SegmentedControl label="بماذا تختار؟" value={by} options={[{ value: "juz", label: "بالأجزاء" }, { value: "surah", label: "بالسور" }]} onChange={setBy} />
        {by === "juz" ? (
          <section className="hz-card hz-juz" aria-label="الأجزاء الثلاثون">
            {Array.from({ length: 30 }, (_, i) => i + 1).map((n) => {
              const much = part(juzSpan(n));
              const full = much > 0.999;
              return (
                <button
                  key={n}
                  type="button"
                  className={full ? "is-full" : much > 0 ? "is-part" : ""}
                  aria-pressed={much > 0}
                  aria-label={`${juzName(n)}، ${full ? "تحفظه كله" : much > 0 ? "تحفظ بعضه" : "لا تحفظه"}`}
                  onClick={() => (much > 0 ? setJuz(n) : change(listed(juzSpan(n)), true))}
                >
                  {much > 0 && !full ? <i style={{ height: `${Math.round(Math.max(0.12, much) * 100)}%` }} /> : null}
                  <span>{arDigits(n)}</span>
                </button>
              );
            })}
          </section>
        ) : (
          <section className="hz-card hz-rows hz-surahs" aria-label="السور">
            {meta.surahs.map((s, i) => {
              const span: Span = [q.surahAt[i]!, q.surahAt[i + 1]!];
              const much = part(span);
              return (
                <button key={s.start} type="button" className="hz-row" aria-pressed={much > 0} onClick={() => (much > 0 ? setSurah(i + 1) : change(listed(span), true))}>
                  <span className={`hz-tick${much > 0.999 ? " is-full" : much > 0 ? " is-part" : ""}`} aria-hidden="true">{much > 0.999 ? <Check size={15} /> : null}</span>
                  <span><b>{arDigits(i + 1)}. {surahName(i + 1)}</b><small>{much > 0 && much < 0.999 ? `تحفظ منها ${countAyahs(listed(span).filter((id) => ids.has(id)).length, "آيتين")} من ${arDigits(s.ayahs)}` : countAyahs(s.ayahs)}</small></span>
                </button>
              );
            })}
          </section>
        )}
        <button type="button" className="hz-btn is-wide" onClick={() => void next()}>{plan ? "تمّ" : ids.size ? "التالي: كم دقيقة في يومك؟" : "لا أحفظ شيئًا بعد، لنبدأ"}</button>
      </div>
      <Sheet open={juz > 0} onClose={() => setJuz(0)} label={juz ? juzName(juz) : "الجزء"}>
        {juz ? <JuzPages quran={quran} juz={juz} span={juzSpan(juz)} ids={ids} change={change} onClose={() => setJuz(0)} /> : null}
      </Sheet>
      <Sheet open={surah > 0} onClose={() => setSurah(0)} label="من السورة">
        {surah ? <SurahPart key={surah} quran={quran} surah={surah} ids={ids} change={change} onClose={() => setSurah(0)} /> : null}
      </Sheet>
    </main>
  );
}

type Change = (list: number[], on: boolean) => void;

/** The pages of one juz, to choose some of them. */
function JuzPages({ quran, juz, span, ids, change, onClose }: { quran: Quran; juz: number; span: Span; ids: Set<number>; change: Change; onClose: () => void }) {
  const { q, meta } = quran;
  const pages = meta.pages.map((_, i) => i + 1).filter((p) => {
    const [a, b] = pageAyahs(q, meta, p);
    return a < span[1] && b > span[0];
  });
  const mine = (p: number) => listed(pageAyahs(q, meta, p)).filter((id) => id >= span[0] && id < span[1]);
  return (
    <div className="hz-part">
      <h2>{juzName(juz)}</h2>
      <p className="hz-dim">المس الصفحات التي تحفظها منه.</p>
      <div className="hz-pages">
        {pages.map((p) => {
          const list = mine(p);
          const n = list.filter((id) => ids.has(id)).length;
          return (
            <button key={p} type="button" className={n === list.length ? "is-full" : n ? "is-part" : ""} aria-pressed={n > 0} aria-label={`الصفحة ${arDigits(p)}، ${rangeName(q, meta, q.ayahAt[list[0]!]!, q.ayahAt[list[list.length - 1]! + 1]!)}`} onClick={() => change(list, n < list.length)}>
              <span>{arDigits(p)}</span>
            </button>
          );
        })}
      </div>
      <div className="hz-dock-row">
        <button type="button" className="hz-btn" onClick={() => { change(listed(span), true); onClose(); }}>أحفظه كله</button>
        <button type="button" className="hz-btn is-quiet" onClick={() => { change(listed(span), false); onClose(); }}>لا أحفظه</button>
      </div>
    </div>
  );
}

/** Some of a surah: from an ayah to an ayah. */
function SurahPart({ quran, surah, ids, change, onClose }: { quran: Quran; surah: number; ids: Set<number>; change: Change; onClose: () => void }) {
  const { q, meta } = quran;
  const start = q.surahAt[surah - 1]!;
  const count = meta.surahs[surah - 1]!.ayahs;
  const mine = listed([start, start + count]).filter((id) => ids.has(id));
  const [from, setFrom] = React.useState((mine[0] ?? start) - start + 1);
  const [to, setTo] = React.useState((mine[mine.length - 1] ?? start + count - 1) - start + 1);
  const a = Math.min(count, Math.max(1, from));
  const b = Math.min(count, Math.max(a, to));
  const save = () => {
    const keep = new Set(listed([start + a - 1, start + b]));
    change(listed([start, start + count]).filter((id) => !keep.has(id) && ids.has(id)), false);
    change([...keep], true);
    onClose();
  };
  return (
    <div className="hz-part">
      <h2>سورة {surahName(surah)}</h2>
      <div className="hz-two">
        <label>أحفظ من الآية<NumberField className="q2-input" min={1} max={count} value={a} onChange={(e) => setFrom(Number(e.target.value) || 1)} /></label>
        <label>إلى الآية<NumberField className="q2-input" min={a} max={count} value={b} onChange={(e) => setTo(Number(e.target.value) || a)} /></label>
      </div>
      <div className="hz-dock-row">
        <button type="button" className="hz-btn" onClick={save}>{a === 1 && b === count ? "أحفظها كلها" : `أحفظ منها ${countAyahs(b - a + 1, "آيتين")}`}</button>
        <button type="button" className="hz-btn is-quiet" onClick={() => { change(mine, false); onClose(); }}>لا أحفظها</button>
      </div>
    </div>
  );
}
