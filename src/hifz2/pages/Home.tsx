/**
 * «الحفظ والتسميع», its first page: one button. Recite from anywhere, and Athar finds the
 * place; or choose a passage; with the page before you, the phone in your pocket, or in your
 * mind, by touch.
 */
import * as React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, BookOpen, ChevronLeft, Hand, Headphones, Mic, SlidersHorizontal } from "lucide-react";
import { useAsItOpens, useReread } from "@/hooks/useOnReturn";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { findOnGlass } from "@/lib/onGlass";
import { Q2Error, Q2Loading } from "@/quran2/components/ui";
import { useQ2Store } from "@/quran2/store";
import "@/styles/hifz2.css";
import { lastSittings } from "../db";
import { theEar } from "../ear/ear";
import { earInstalled, earSupported } from "../ear/install";
import { type Fork } from "../fork/map";
import { loadForkRows } from "../fork/useForks";
import { readGo } from "../enter";
import { fromPhone } from "../fromPhone";
import { bringLetters } from "../letters";
import { EarCard } from "../parts/EarCard";
import { BackCard } from "../parts/BackCard";
import { ForkSign, PenSign, RingSign } from "../parts/icons";
import { getTakes } from "../mine/store";
import { mineOf } from "../mine/useMine";
import { LadderSheet } from "../parts/LadderSheet";
import { LessonView } from "../parts/LessonSheet";
import { NightCard } from "../parts/NightCard";
import { PassageSheet } from "../parts/PassageSheet";
import { PocketSheet } from "../parts/PocketSheet";
import { SheikhSheet } from "../parts/SheikhSheet";
import { Strip } from "../parts/Strip";
import { Today } from "../parts/Today";
import { againAddress, lessonAddress, reciteAddress } from "../plan";
import { hasPocket, openDoors, settlePocket, takeRecords, usePocket } from "../pocket";
import { prayLine } from "../pray/names";
import { ramadanLine } from "../ramadan/names";
import { numbersOf, type SittingRecord } from "../record";
import { countAlerts, countForks, countNotes, countOthers, countPages, countTimes, howLong, howMuch, inDays } from "../say";
import { setSettings, useSettings, type InPocket, type Way } from "../settings";
import { noteOf, readNote, syncBack, syncRing } from "../ring";
import { addressOf, inWords } from "../tend/names";
import { useTend } from "../tend/useTend";
import { spans } from "../tend/wird";
import { useQuran } from "../useQuran";
import { allowSound } from "../voice";
import { placeName, rangeName, type Quran } from "../words";
import { Sheet } from "../parts/Sheet";

const LEVEL_NAMES = { gentle: "ليّن", sheikh: "كالشيخ", contest: "كالمسابقة" } as const;

export default function Hifz2Home() {
  const quran = useQuran();
  if (quran.isError) return <main className="q2-main"><Q2Error label="تعذّر فتح المصحف." onRetry={() => void quran.refetch()} /></main>;
  if (!quran.data) return <main className="q2-main"><Q2Loading /></main>;
  return <HomeView quran={quran.data} />;
}

const HOME = "/quran/hifz";

function HomeView({ quran }: { quran: Quran }) {
  const navigate = useNavigate();
  const settings = useSettings();
  const ear = useQuery({ queryKey: ["hifz2", "ear"], queryFn: earInstalled, staleTime: 0, networkMode: "always" });
  const { refetch } = ear;
  const tend = useTend(quran);
  const past = useQuery({ queryKey: ["hifz2", "past"], queryFn: () => lastSittings(8), enabled: tend.isFetched, ...fromPhone });
  const forks = useQuery({ queryKey: ["hifz2", "forks-line"], queryFn: () => loadForkRows(quran.q), enabled: past.isFetched, ...fromPhone });
  const mine = useQuery({ queryKey: ["hifz2", "mine-line"], queryFn: async () => mineOf(quran, await getTakes()).whole.size, enabled: past.isFetched, ...fromPhone });
  const [sheet, setSheet] = React.useState<"passage" | "person" | "sheikh" | "learn" | "ladder" | "pocket" | "notice" | "lesson" | null>(null);
  /** Where to go once «قبل أن تبدأ» has been read. */
  const [then, setThen] = React.useState<string | null>(null);
  /** Where to go once the listener has been brought. */
  const later = React.useRef<string | null>(null);
  const aloud = settings.way !== "silent";
  const inPocket = settings.way === "pocket";
  const pocket = usePocket();
  const going = pocket?.there ? pocket : null;
  // The hour, read again when the page is come back to.
  const [now] = useReread(() => Date.now());
  // What they hold is known from the first moment: from the last visit, or from the section before, until the phone has been read.
  const [before] = React.useState(() => readNote()?.pages ?? Object.keys(useQ2Store.getState().hifz).length);
  const pages = tend.data ? tend.data.held.reduce((n, h) => n + tend.data!.shape.page(h.id), 0) : before;
  const pray = tend.data?.wird ? prayLine(quran, tend.data, now) : null;
  const ramadan = tend.data ? ramadanLine(quran, tend.data, settings.arda?.year === tend.data.ramadan.month.year) : null;
  const supported = earSupported();
  // Not known yet is no reason to stop anyone.
  const ready = !aloud || ear.data !== false;

  // The daily word says what is left, so it is set again when that has changed. And today's pages get their letters.
  const data = tend.isPlaceholderData ? undefined : tend.data;
  React.useEffect(() => {
    if (!data) return;
    void syncRing({ note: noteOf(quran, data) });
    void syncBack(quran, data);
    void bringLetters(quran, data);
  }, [data, quran]);

  // What takes a moment to load is loaded while the page is being looked at.
  React.useEffect(() => {
    if (ear.data) void theEar().then((e) => e.prepare()).catch(() => undefined);
  }, [ear.data]);

  // «سمّع لي» may be said when no page is awake: the phone knows beforehand how this person wants to be helped.
  React.useEffect(() => void settlePocket(quran).catch(() => undefined), [quran, settings, data]);
  React.useEffect(() => void openDoors().catch(() => undefined), []);
  // What was recited with the phone locked is over: it joins the others.
  const known = pocket !== null;
  const there = going !== null;
  const { refetch: refetchTend } = tend;
  const { refetch: refetchPast } = past;
  React.useEffect(() => {
    if (!known || there) return;
    void takeRecords().then((came) => {
      if (!came.length) return;
      void refetchTend();
      void refetchPast();
    }, () => undefined);
  }, [known, there, refetchTend, refetchPast]);

  const go = (address: string) => {
    allowSound();
    if (aloud && !settings.noticed) {
      setThen(address);
      setSheet("notice");
      return;
    }
    navigate(address);
  };
  // Come from a page of the mushaf, with a passage in mind: on to it, once what must be read has been read.
  const { search } = useLocation();
  const asked = readGo(search);
  useAsItOpens(() => {
    if (!asked || ear.data === undefined) return;
    navigate(HOME, { replace: true });
    if (ear.data || !aloud) go(asked);
    else later.current = asked;
  }, [asked, ear.data]);
  // Come through the door «شيخك يسمعك» of the Quran's home.
  const sheikh = new URLSearchParams(search).get("open") === "sheikh";
  useAsItOpens(() => {
    if (!sheikh) return;
    navigate(HOME, { replace: true });
    setSheet("sheikh");
  }, [sheikh]);
  const goes = React.useRef(go);
  React.useLayoutEffect(() => {
    goes.current = go;
  });
  // The same function as long as the page is there: the card that brings the listener begins anew with another.
  const onEar = React.useCallback(() => {
    void refetch();
    const to = later.current;
    later.current = null;
    if (to) goes.current(to);
  }, [refetch]);
  /** The day's lesson, with the teacher; in silence it is only read and heard. Without one, they choose what to learn. */
  const learn = () => {
    if (!aloud) return tend.data?.wird?.fresh ? setSheet("lesson") : setSheet("passage");
    if (!ready) return main();
    if (tend.data?.rows.some((r) => r.part === "fresh" && r.left.length)) go(lessonAddress());
    else setSheet("learn");
  };
  const main = () => {
    if (!ready) return findOnGlass("#hz-ear")?.scrollIntoView({ block: "center", behavior: "smooth" });
    // One that is going on is gone back to.
    if (going) navigate("/quran/hifz/pocket");
    else if (aloud) go(reciteAddress(settings.way));
    else setSheet("passage");
  };

  return (
    <main className="q2-main hz-home">
      <section className="hz-hero">
        <button type="button" className="hz-mic" aria-label={aloud ? "ابدأ التلاوة" : "اختر موضعًا وابدأ"} disabled={aloud && !supported} onClick={main}>
          {inPocket ? <Headphones size={46} aria-hidden="true" /> : aloud ? <Mic size={46} aria-hidden="true" /> : <Hand size={44} aria-hidden="true" />}
        </button>
        <h1>{inPocket ? "سمّع وأنت تمشي" : aloud ? "اتلُ من أي موضع" : "سمّع في سرّك"}</h1>
        <p>{inPocket ? (hasPocket() ? "أقفل هاتفك، وأنبّهك في أذنك" : "الهاتف في جيبك، وأنبّهك في أذنك") : aloud ? "أعرف أين أنت، وأنبّهك كما ينبّهك شيخك" : "اتلُ بقلبك، ثم المس الصفحة لترى"}</p>
        <div className="hz-ways">
          <SegmentedControl<Way>
            label="كيف تسمّع؟"
            value={settings.way}
            options={[{ value: "front", label: "أمامي" }, { value: "pocket", label: "في جيبي" }, { value: "silent", label: "صامتًا" }]}
            onChange={(way) => setSettings({ way })}
          />
        </div>
      </section>

      {going ? (
        <button type="button" className="hz-card hz-row is-alone hz-going" onClick={() => navigate("/quran/hifz/pocket")}>
          <Headphones size={20} aria-hidden="true" />
          <span><b>{going.phase === "paused" ? "توقف التسميع" : "أثر يسمعك"}{going.placed && (going.last ?? -1) >= 0 ? `: ${placeName(quran.q, going.last!)}` : ""}</b><small>{going.phase === "paused" ? "نكمل من حيث وقفنا" : "ولو أقفلتَ هاتفك"}</small></span>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
      ) : null}
      {aloud && !supported ? <p className="hz-card hz-line">هذا المتصفح لا يتيح ما يحتاجه السمع. حدّثه، أو سمّع صامتًا.</p> : null}
      {aloud && supported && ear.data === false ? <EarCard onReady={onEar} /> : null}

      {tend.data?.night ? <NightCard quran={quran} night={tend.data.night} onRecite={() => go(againAddress(inWords(quran, tend.data.night!.left), settings.way))} /> : null}
      {tend.data?.back?.due ? <BackCard quran={quran} back={tend.data.back} seconds={tend.data.back.ids.reduce((n, id) => n + tend.data!.shape.words(id), 0) * tend.data.pace} onRecite={() => go(againAddress(inWords(quran, spans(tend.data!.back!.ids)), settings.way))} /> : null}
      {settings.plan === null ? (
        <section className="hz-card hz-today">
          <div className="hz-head"><b>يومك</b></div>
          {pages ? (
            <>
              <p className="hz-line">عندي ما تحفظه: {howMuch(pages)}. قل لي كم دقيقة في يومك، وأعيده إليك كله في دورة لا تغيب عنها صفحة.</p>
              <button type="button" className="hz-btn is-wide is-quiet" onClick={() => navigate("/quran/hifz/plan")}>كم دقيقة في يومك؟</button>
              <button type="button" className="hz-chip" onClick={() => navigate("/quran/hifz/held")}>عدّل ما تحفظ</button>
            </>
          ) : (
            <>
              <p className="hz-line">قل لي ما تحفظه، وكم دقيقة في يومك. وأعيده إليك كله في دورة لا تغيب عنها صفحة.</p>
              <button type="button" className="hz-btn is-wide is-quiet" onClick={() => navigate("/quran/hifz/held")}>ما الذي تحفظه؟</button>
            </>
          )}
        </section>
      ) : settings.away ? (
        <section className="hz-card hz-today">
          <div className="hz-head"><b>أيام العذر</b></div>
          <p className="hz-line">لا شيء مطلوب منك الآن. متى عدت، نكمل من حيث وقفنا.</p>
          <button type="button" className="hz-btn is-wide is-quiet" onClick={() => setSettings({ away: false })}>عدتُ</button>
        </section>
      ) : tend.data ? (
        <Today quran={quran} tend={tend.data} onRow={(r) => (r.part === "fresh" ? learn() : go(addressOf(quran, r, settings.way)))} onAll={inPocket ? (spans) => go(againAddress(spans, "pocket")) : undefined} onPlan={() => navigate("/quran/hifz/plan")} onLight={() => navigate("/quran/hifz/light")} />
      ) : null}

      {pray ? (
        <button type="button" className="hz-card hz-row is-alone" onClick={() => navigate("/quran/hifz/pray")}>
          <span><b>تصلي به اليوم</b><small>{pray}</small></span>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
      ) : null}
      {ramadan ? (
        <button type="button" className="hz-card hz-row is-alone" onClick={() => navigate("/quran/hifz/arda")}>
          <span><b>عَرْضة رمضان</b><small>{ramadan}</small></span>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
      ) : null}
      <Strip onGo={(to) => (to === "recite" ? main() : to === "lesson" ? learn() : navigate(`/quran/hifz/${to}`))} />

      <section className="hz-card hz-rows">
        <button type="button" className="hz-row" onClick={() => setSheet("passage")} disabled={!ready}>
          <BookOpen size={20} aria-hidden="true" />
          <span><b>اختر موضعًا</b><small>{settings.passage ? lastName(quran, settings.passage) : "سورة، أو آيات منها، أو صفحة"}</small></span>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <button type="button" className="hz-row" onClick={() => navigate("/quran/hifz/forks")}>
          <ForkSign size={20} />
          <span><b>مفترقاتك</b><small>{forksLine(forks.data)}</small></span>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <button type="button" className="hz-row" onClick={() => navigate("/quran/hifz/mine")}>
          <RingSign size={20} />
          <span><b>مصحفي بصوتي</b><small>{mine.data ? `${countPages(mine.data)} من ٦٠٤` : settings.mine.on ? "بدأ، وأول صفحة تنتظرك" : "أحسن تلاوة لكل صفحة تبقى لك"}</small></span>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <button type="button" className="hz-row" onClick={() => setSheet("sheikh")}>
          <PenSign size={20} />
          <span><b>اعرض على شيخك</b><small>بجانبك كان أو بعيدًا، ويعلّم على تلاوتك</small></span>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        {aloud ? (
          <button type="button" className="hz-row" onClick={() => setSheet("ladder")}>
            <SlidersHorizontal size={20} aria-hidden="true" />
            <span><b>كيف أنبّهك؟</b><small>{LEVEL_NAMES[settings.level]}، {settings.voice ? "وبصوت القارئ" : inPocket ? "بالنقر وحده" : "بالنقر وعلى الصفحة"}</small></span>
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
        ) : null}
        {inPocket && hasPocket() ? (
          <button type="button" className="hz-row" onClick={() => setSheet("pocket")}>
            <Headphones size={20} aria-hidden="true" />
            <span><b>كيف أصلك في جيبك؟</b><small>{reach(settings.pocket)}</small></span>
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
        ) : null}
      </section>

      {past.data?.length ? (
        <section className="hz-past" aria-labelledby="hz-past-title">
          <h2 id="hz-past-title">عروضك</h2>
          <div className="hz-card hz-rows">
            {past.data.map((r) => <PastRow key={r.at} quran={quran} r={r} onOpen={() => navigate(`/quran/hifz/record/${r.at}`)} />)}
          </div>
        </section>
      ) : null}

      <PassageSheet quran={quran} open={sheet === "passage"} onClose={() => setSheet(null)} onGo={(address) => { setSheet(null); go(address); }} />
      <PassageSheet quran={quran} open={sheet === "person"} person onClose={() => setSheet(null)} onGo={(address) => { setSheet(null); navigate(address); }} />
      <PassageSheet quran={quran} open={sheet === "learn"} learn onClose={() => setSheet(null)} onGo={(address) => { setSheet(null); go(address); }} />
      <SheikhSheet open={sheet === "sheikh"} mine={mine.data ?? 0} onClose={() => setSheet(null)} onBeside={() => setSheet("person")} onMine={() => { setSheet(null); navigate(`${HOME}/mine`); }} onRecite={() => { setSheet(null); main(); }} />
      <LadderSheet open={sheet === "ladder"} onClose={() => setSheet(null)} />
      <PocketSheet open={sheet === "pocket"} onClose={() => setSheet(null)} />
      <Sheet open={sheet === "lesson"} onClose={() => setSheet(null)} label="الدرس">
        {tend.data?.wird?.fresh ? <LessonView quran={quran} span={tend.data.wird.fresh} onRecite={() => { const row = tend.data.rows.find((r) => r.part === "fresh"); setSheet(null); if (row) go(addressOf(quran, row, settings.way)); }} /> : null}
      </Sheet>
      <Sheet open={sheet === "notice"} onClose={() => setSheet(null)} label="قبل أن تبدأ">
        <div className="hz-notice">
          <h2>قبل أن تبدأ</h2>
          <p><b>أثر ليس شيخًا.</b> هو نموذج ذكاء اصطناعي يعينك على المراجعة، ولا يجيزك، ولا يغني عن القراءة على معلّم متقن. فالقرآن يؤخذ بالمشافهة.</p>
          {/* Measured (docs/hifz-tasmee-v2, kept with the plan): 20 of 9,244 right words marked; 497 of 588 slips told. */}
          <p><b>وقد يخطئ.</b> جُرّب على ١٦٢ تلاوة من الحفظ: نبّه بلا حاجة على نحو كلمتين من كل ألف، وفاته خطأ أو اثنان من كل عشرة. وما لم يسمعه جيدًا لا يحسبه عليك، وما ظننتَه أخطأ فيه فقل له: «قلتُها صحيحة».</p>
          <p><b>وصوتك لا يغادر جهازك.</b> يُسمع عليه ثم يزول، ولا يُحفظ ولا يُرسل إلا إن أردتَ أنت.</p>
          <button type="button" className="hz-btn is-wide" onClick={() => { setSettings({ noticed: true }); setSheet(null); allowSound(); if (then) navigate(then); }}>فهمت، نبدأ</button>
        </div>
      </Sheet>
    </main>
  );
}

/** What the map says today. */
function forksLine(forks: Fork[] | undefined): string {
  if (!forks?.length) return "ما يختلط عليك من المتشابه، في خريطة";
  const open = forks.filter((f) => f.back !== null);
  const due = open.filter((f) => f.back === 0).length;
  if (due) return `${countForks(due)} ${due === 2 ? "ينتظرانك" : due % 100 >= 3 && due % 100 <= 10 ? "تنتظرك" : "ينتظرك"} اليوم`;
  return open.length ? `أقربها يعود ${inDays(Math.min(...open.map((f) => f.back!)))}` : "رسخت كلها، بحمد الله";
}

/** «نقرة في أذنك، واهتزاز، وعلى معصمك». */
const reach = (p: InPocket): string => [p.knocks ? "نقرة في أذنك" : "", p.buzzes ? "اهتزاز" : "", p.wrist ? "على معصمك" : ""].filter(Boolean).join("، و");

const lastName = (quran: Quran, [s, from, to]: [number, number, number]) => rangeName(quran.q, quran.meta, quran.q.first(s, from), quran.q.after(s, to));

const day = (at: number) => new Date(at).toLocaleDateString("ar-u-nu-arab", { day: "numeric", month: "long" });

function PastRow({ quran, r, onOpen }: { quran: Quran; r: SittingRecord; onOpen: () => void }) {
  const n = numbersOf(r);
  const name = r.stretches.length ? rangeName(quran.q, quran.meta, r.stretches[0]![0], r.stretches[0]![1]) : "عرض";
  const how = r.sheikh
    ? `${r.sheikh.accepted ? "قبلها" : "طلب إعادتها"} ${r.sheikh.name || "شيخك"}${r.marks.length ? `، وعليها ${countNotes(r.marks.length)}` : ""}`
    : `${howLong(r.ms)}، ${[n.alerts ? countAlerts(n.alerts) : "", n.opened ? `فُتح عليك ${countTimes(n.opened)}` : ""].filter(Boolean).join("، و") || "بلا تنبيه"}`;
  return (
    <button type="button" className="hz-row" onClick={onOpen}>
      {r.sheikh ? <PenSign size={18} /> : r.way === "silent" ? <Hand size={18} aria-hidden="true" /> : r.way === "pocket" ? <Headphones size={18} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
      <span>
        <b>{name}{r.stretches.length > 1 ? ` و${countOthers(r.stretches.length - 1)}` : ""}</b>
        <small>{day(r.at)}، {how}</small>
      </span>
      <ChevronLeft size={18} aria-hidden="true" />
    </button>
  );
}
