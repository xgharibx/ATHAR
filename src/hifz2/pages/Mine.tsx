/**
 * «مصحفي بصوتي»: the mushaf as it comes together in the person's own voice. A ring of its 604 pages, each as tall as
 * the voice on it; the surahs that are there, to be heard; and what is nearest to being whole.
 */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "react-hot-toast";
import { Mic, Play } from "lucide-react";
import { askConfirm } from "@/lib/appDialogs";
import { Q2Error, Q2Loading } from "@/quran2/components/ui";
import { arDigits } from "@/quran2/data/arabic";
import "@/styles/hifz2.css";
import { getHeld } from "../db";
import { fromPhone } from "../fromPhone";
import { CopyRows } from "../parts/CopyRows";
import { LettersCard } from "../parts/LettersCard";
import { Top } from "../parts/Top";
import { VoiceRing } from "../parts/VoiceRing";
import { forget } from "../mine/gather";
import { askToStay } from "../mine/store";
import { nearest, nextHeld, useMine, type Mine, type OfSurah } from "../mine/useMine";
import { againAddress, reciteAddress } from "../plan";
import { dropWaiting, settlePocket } from "../pocket";
import { countAyahs, countPages, megabytes, minutes } from "../say";
import { getSettings, setSettings, useSettings } from "../settings";
import { useQuran } from "../useQuran";
import { allowSound } from "../voice";
import { rangeName, surahName, type Quran } from "../words";

const MINE = "/quran/hifz/mine";
/** So many surahs are shown at first. */
const MANY = 12;

export default function MinePage() {
  const quran = useQuran();
  if (quran.isError) return <main className="hz"><Q2Error label="تعذّر فتح المصحف." onRetry={() => void quran.refetch()} /></main>;
  if (!quran.data) return <main className="hz"><Q2Loading /></main>;
  return <Loaded quran={quran.data} />;
}

function Loaded({ quran }: { quran: Quran }) {
  const mine = useMine(quran);
  if (mine.isError) return <main className="hz"><Q2Error label="تعذّر فتح مصحفك." onRetry={() => void mine.refetch()} /></main>;
  if (!mine.data) return <main className="hz"><Q2Loading /></main>;
  return <MineView quran={quran} mine={mine.data} />;
}

function MineView({ quran, mine }: { quran: Quran; mine: Mine }) {
  const navigate = useNavigate();
  const { mine: wish } = useSettings();
  const put = (patch: Partial<typeof wish>) => setSettings({ mine: { ...getSettings().mine, ...patch } });
  // «سمّع لي» may be said before any other page is opened: the phone is told at once.
  React.useEffect(() => void settlePocket(quran).catch(() => undefined), [quran, wish.on]);
  const some = mine.by.size > 0;
  const open = (page: number, play = false) => {
    if (play) allowSound();
    navigate(`${MINE}/${page}${play ? "?play=1" : ""}`);
  };
  const recite = (ranges: Array<[number, number]> | null) => {
    allowSound();
    const way = getSettings().way === "pocket" ? "pocket" : "front";
    navigate(ranges ? againAddress(ranges, way) : reciteAddress(way));
  };
  const begin = () => {
    put({ on: true });
    void askToStay();
  };
  const remove = async () => {
    if (!(await askConfirm({ title: "حذف صوتك كله؟", body: `تُحذف ${countPages(mine.by.size)} من هذا الهاتف، ولا تعود إلا إن كانت عندك نسخة منها.`, confirmLabel: "احذف صوتي", danger: true }))) return;
    try {
      await forget();
      put({ on: false, at: 0 });
      void dropWaiting().catch(() => undefined);
      toast.success("حُذف صوتك من هذا الهاتف.");
    } catch {
      toast.error("لم يُحذف. أعد المحاولة.");
    }
  };

  const first = [...mine.by.keys()][0] ?? 1;
  const from = mine.by.has(wish.at) ? wish.at : first;
  const near = nearest(mine.surahs);
  // Nothing is near its end: then the next page of what they hold.
  const held = useQuery({ queryKey: ["hifz2", "held-pages"], queryFn: async () => new Set((await getHeld()).map((h) => h.id)), enabled: !near, ...fromPhone });
  const then = React.useMemo(() => (near || !held.data ? null : nextHeld(quran, mine, held.data)), [near, held.data, quran, mine]);
  const [all, setAll] = React.useState(false);
  const shown = all || mine.surahs.length <= MANY + 2 ? mine.surahs : mine.surahs.slice(0, MANY);
  const parts = mine.by.size - mine.whole.size;

  return (
    <main className="hz">
      <Top title="مصحفي بصوتي" />
      <div className="hz-scroll">
        <VoiceRing mine={mine} onPick={some ? (page) => open(page) : undefined} label={`${arDigits(mine.whole.size)} من ٦٠٤ صفحات بصوتك`}>
          {some ? (
            <>
              <b>{arDigits(mine.whole.size)}</b>
              <span>من ٦٠٤</span>
              <small>{parts ? `و${countPages(parts)} لم تكتمل` : "بصوتك"}</small>
            </>
          ) : (
            <>
              <b>٦٠٤</b>
              <small>صفحات تنتظر صوتك</small>
            </>
          )}
        </VoiceRing>

        {!wish.on ? (
          <section className="hz-card hz-mine-begin">
            {some ? (
              <p className="hz-line">توقفتُ عن حفظ تلاواتك الجديدة. وما في مصحفك باقٍ على هاتفك.</p>
            ) : (
              <>
                <h2>مصحفٌ كامل، بصوتك أنت</h2>
                <p>كلما سمّعتَ وأثر يسمعك، أبقيتُ من صوتك أحسن تلاوة لكل صفحة، حتى يتمّ لك القرآن كله.</p>
                <ul>
                  <li>تخرج منها الكلمة التي صحّحتَها، والوقفة الطويلة، وتبقى التلاوة.</li>
                  <li>على هاتفك وحده. أثر لا يرفعها إلى مكان، ولا تخرج منه إلا إن أرسلتَها أنت.</li>
                  <li>الصفحة نحو نصف م.ب، وتحذفه كله بلمسة.</li>
                </ul>
              </>
            )}
            <button type="button" className="hz-btn is-wide" onClick={begin}>{some ? "أكمل مصحفي" : "ابدأ مصحفي"}</button>
          </section>
        ) : !some ? (
          <section className="hz-card hz-mine-begin">
            <h2>بدأ مصحفك</h2>
            <p>سمّع صفحة تحفظها، وتجدها هنا بصوتك.</p>
            <button type="button" className="hz-btn is-wide" onClick={() => recite(null)}><Mic size={19} aria-hidden="true" /> سمّع الآن</button>
          </section>
        ) : null}

        {some ? (
          <button type="button" className="hz-btn is-wide" onClick={() => open(from, true)}>
            <Play size={19} aria-hidden="true" /> استمع{from === first ? "" : " من حيث وقفت"}
          </button>
        ) : null}

        {near && wish.on ? (
          <button type="button" className="hz-card hz-row is-alone" onClick={() => recite(near.missing)}>
            <Mic size={20} aria-hidden="true" />
            <span><b>{near.left === 1 ? "بقيت آية واحدة" : `بقيت ${countAyahs(near.left)}`}، وتتم سورة {surahName(near.s)}</b><small>اتلُها الآن</small></span>
          </button>
        ) : null}
        {then && wish.on ? (
          <button type="button" className="hz-card hz-row is-alone" onClick={() => { allowSound(); navigate(reciteAddress(getSettings().way === "pocket" ? "pocket" : "front", `page=${then}`)); }}>
            <Mic size={20} aria-hidden="true" />
            <span><b>الصفحة {arDigits(then)} من محفوظك، وليست بصوتك بعد</b><small>{rangeName(quran.q, quran.meta, quran.pages[then - 1]!, quran.pages[then]!)}، اتلُها الآن</small></span>
          </button>
        ) : null}

        <LettersCard quran={quran} />

        {mine.surahs.length ? (
          <section aria-labelledby="hz-mine-surahs">
            <h2 id="hz-mine-surahs" className="hz-title">ما فيه الآن</h2>
            <div className="hz-card hz-rows">
              {shown.map((x) => (
                <button key={x.s} type="button" className="hz-row" onClick={() => open(pageWith(quran, mine, x), true)}>
                  <Play size={18} aria-hidden="true" />
                  <span><b>{surahName(x.s)}</b><small>{x.left ? (x.left === 1 ? "بقيت آية واحدة" : `بقيت ${countAyahs(x.left)}`) : "كاملة بصوتك"}</small></span>
                  <i className="hz-share" aria-hidden="true"><i style={{ inlineSize: `${Math.max(4, x.share * 100)}%` }} /></i>
                </button>
              ))}
              {shown.length < mine.surahs.length ? <button type="button" className="hz-more" onClick={() => setAll(true)}>أظهر البقية</button> : null}
            </div>
          </section>
        ) : null}

        <section aria-labelledby={some ? "hz-mine-keep" : undefined}>
          {some ? <h2 id="hz-mine-keep" className="hz-title">على هاتفك</h2> : null}
          <div className="hz-card hz-rows">
            {some ? <p className="hz-line hz-mine-size">{megabytes(mine.size)}، {minutes(mine.seconds)} من صوتك.</p> : null}
            <CopyRows quran={quran} some={some} />
            {some && wish.on ? <button type="button" className="hz-row" onClick={() => put({ on: false })}><span><b>توقف عن حفظ الجديد</b><small>ويبقى ما في مصحفك</small></span></button> : null}
            {some ? <button type="button" className="hz-row is-danger" onClick={() => void remove()}><span><b>احذف صوتي كله</b><small>من هذا الهاتف</small></span></button> : null}
          </div>
        </section>
      </div>
    </main>
  );
}

/** The first page on which something of this surah is there. */
function pageWith({ q }: Quran, mine: Mine, x: OfSurah): number {
  const [from, to] = [q.first(x.s, 1), x.s < 114 ? q.first(x.s + 1, 1) : q.words];
  for (const [page, placed] of mine.by) if (placed.some((p) => p.from < to && p.to > from)) return page;
  return x.page;
}
