/**
 * «ما تصلي به اليوم»: today's review shared out over the prayers. One tap says that it was
 * prayed. Nothing listens during a prayer; before it, the ayahs can be looked at.
 */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { Check } from "lucide-react";
import { useReread } from "@/hooks/useOnReturn";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Q2Error, Q2Loading } from "@/quran2/components/ui";
import "@/styles/hifz2.css";
import { tellOf, untell } from "../db";
import { AyahLines } from "../parts/AyahLines";
import { Hadith } from "../parts/Hadith";
import { NightCard } from "../parts/NightCard";
import { Sheet } from "../parts/Sheet";
import { Top } from "../parts/Top";
import { againAddress } from "../plan";
import { NARRATED, prayerName } from "../pray/names";
import { halves, minuteOf, PRAYERS, windowOf, type Length, type Prayer } from "../pray/share";
import { timesOf } from "../pray/times";
import { setSettings, useSettings } from "../settings";
import { inWords, spansName } from "../tend/names";
import { useTend, type Prayed, type Tend } from "../tend/useTend";
import { useQuran } from "../useQuran";
import { allowSound } from "../voice";
import { placeName, type Quran } from "../words";

const HOME = "/quran/hifz";
const LENGTHS: Array<{ value: Length; label: string }> = [{ value: "light", label: "خفيفة" }, { value: "usual", label: "معتدلة" }, { value: "long", label: "طويلة" }];

export default function PrayPage() {
  const quran = useQuran();
  if (quran.isError) return <main className="hz"><Q2Error label="تعذّر فتح المصحف." onRetry={() => void quran.refetch()} /></main>;
  if (!quran.data) return <main className="hz"><Q2Loading /></main>;
  return <Loaded quran={quran.data} />;
}

function Loaded({ quran }: { quran: Quran }) {
  const tend = useTend(quran);
  if (tend.isError) return <main className="hz"><Q2Error label="تعذّر فتح وردك." onRetry={() => void tend.refetch()} /></main>;
  if (!tend.data) return <main className="hz"><Q2Loading /></main>;
  return <PrayView quran={quran} tend={tend.data} again={() => void tend.refetch()} />;
}

/** Where a prayer's part comes from. */
const why = (p: Prayed, night: boolean): string => (p.from === "near" ? "من القريب" : p.from === "cycle" ? (night ? "من عَرْضة الليلة" : "من دورة اليوم") : (NARRATED[p.prayer]?.why ?? ""));

function PrayView({ quran, tend, again }: { quran: Quran; tend: Tend; again: () => void }) {
  const { q } = quran;
  const navigate = useNavigate();
  const { plan, away, praying } = useSettings();
  const [open, setOpen] = React.useState<Prayer | null>(null);
  // The hour, read again when the page is come back to.
  const [now] = useReread(() => Date.now());
  const times = React.useMemo(() => timesOf(new Date(now)), [now]);
  const minute = minuteOf(now, times);
  const isNow = (p: Prayer) => windowOf(p, times)[0] <= minute && minute < windowOf(p, times)[1];
  const night = Boolean(tend.wird?.night);
  const busy = React.useRef(false);

  const toggle = async (p: Prayed) => {
    if (busy.current) return;
    busy.current = true;
    await (p.at === null ? tellOf(q, "prayed", p.spans, p.prayer) : untell(q, p.at)).catch(() => undefined);
    busy.current = false;
    again();
  };
  const choose = (p: Prayer) => setSettings({ praying: { ...praying, prayers: PRAYERS.filter((x) => (x === p) !== praying.prayers.includes(x)) } });
  const shown = tend.prayers.find((p) => p.prayer === open) ?? null;

  return (
    <main className="hz">
      <Top title="ما تصلي به اليوم" />
      <div className="hz-scroll">
        {tend.night ? <NightCard quran={quran} night={tend.night} onRecite={() => { allowSound(); navigate(againAddress(inWords(quran, tend.night!.left), "front")); }} /> : null}
        {!plan ? (
          <section className="hz-card hz-today">
            <p className="hz-line">أقسّم مراجعة يومك على صلواتك. فقل لي أولًا ما تحفظه.</p>
            <button type="button" className="hz-btn is-wide is-quiet" onClick={() => navigate(`${HOME}/held`)}>ما الذي تحفظه؟</button>
          </section>
        ) : away ? <p className="hz-card hz-line">أنت في أيام عذر. متى عدت، نكمل من حيث وقفنا.</p>
          : tend.prayers.length ? (
          <section className="hz-card hz-pray" aria-label="صلواتك اليوم">
            {tend.prayers.map((p) => (
              <article key={p.prayer} className={`hz-job${p.at !== null ? " is-done" : ""}`}>
                <i className="hz-dot" data-part={p.from === "sunnah" ? undefined : p.from} aria-hidden="true" />
                <button type="button" className="hz-job-name" onClick={() => setOpen(p.prayer)}>
                  <b>{prayerName(p.prayer, tend.ramadan.now)}: {spansName(quran, p.spans, 3)}</b>
                  <small>{p.at === null && isNow(p.prayer) ? <em>الآن، </em> : null}{why(p, night)}{p.at === null && p.read && p.from !== "sunnah" ? "، وتلوتَه اليوم" : ""}</small>
                </button>
                <button type="button" className={`hz-chip${p.at !== null ? " is-on" : ""}`} aria-pressed={p.at !== null} onClick={() => void toggle(p)}>{p.at !== null ? <><Check size={15} aria-hidden="true" /> صليتُ به</> : "صليتُ به؟"}</button>
              </article>
            ))}
          </section>
        ) : <p className="hz-card hz-line">{!praying.prayers.length ? "اختر صلواتك بالأسفل، وأقسّم عليها مراجعة يومك." : tend.wird ? "لم يبقَ اليوم ما تصلي به من وردك. ما ثبت تصلي به، وما تعثّرتَ فيه تعرضه أولًا." : "لا شيء مطلوب اليوم. صلِّ بما شئت مما تحفظ."}</p>}

        <Hadith of="qiyam" />

        <section className="hz-card hz-set" aria-label="صلواتك">
          <div className="hz-head"><b>متى تصلي بما تحفظ؟</b></div>
          <div className="hz-chips">
            {PRAYERS.map((p) => <button key={p} type="button" className={`hz-chip${praying.prayers.includes(p) ? " is-on" : ""}`} aria-pressed={praying.prayers.includes(p)} onClick={() => choose(p)}>{prayerName(p, tend.ramadan.now)}</button>)}
          </div>
          <SegmentedControl label="كيف صلاتك؟" value={praying.length} options={LENGTHS} onChange={(length) => setSettings({ praying: { ...praying, length } })} />
        </section>
        <p className="hz-foot">لا يستمع أثر إليك وأنت تصلي. تقول له بعدها بلمسة، فيُحسب من ورد يومك.</p>
      </div>
      <Sheet open={shown !== null} onClose={() => setOpen(null)} label="ما تصلي به">
        {shown ? <Look quran={quran} tend={tend} p={shown} onPrayed={() => { setOpen(null); void toggle(shown); }} /> : null}
      </Sheet>
    </main>
  );
}

/** Before the prayer: what to say in each rakʿah, whether there is a sajdah in it, and the ayahs to look at. */
function Look({ quran, tend, p, onPrayed }: { quran: Quran; tend: Tend; p: Prayed; onPrayed: () => void }) {
  const { q, meta } = quran;
  const two = p.from === "sunnah" ? null : p.prayer === "qiyam" ? null : halves(tend.shape, p.spans);
  const sajdahs = meta.sajdas.map(([s, a]) => q.surahAt[s - 1]! + a - 1).filter((id) => p.spans.some(([a, b]) => id >= a && id < b));
  return (
    <div className="hz-part">
      <h2>{prayerName(p.prayer, tend.ramadan.now)}</h2>
      <p className="hz-dim">
        {p.from === "sunnah" ? `في كل ركعة سورة، ${NARRATED[p.prayer]?.why} (${NARRATED[p.prayer]?.book}).`
          : two ? `في الأولى ${spansName(quran, two[0])}، وفي الثانية ${spansName(quran, two[1])}.`
          : p.prayer === "qiyam" ? `${spansName(quran, p.spans, 3)}. قسّمها على ركعاتك كما شئت.` : `${spansName(quran, p.spans)}.`}
        {sajdahs.length ? ` وفيها سجدة تلاوة عند ${sajdahs.map((id) => placeName(q, q.ayahAt[id]!)).join("، و")}.` : ""}
      </p>
      <AyahLines quran={quran} list={p.spans} />
      <button type="button" className={`hz-btn is-wide${p.at !== null ? " is-quiet" : ""}`} onClick={onPrayed}>{p.at !== null ? "لم أصلِّ به بعد" : "صليتُ به"}</button>
    </div>
  );
}
