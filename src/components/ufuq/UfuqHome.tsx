/**
 * «اليوم» — the home screen of «أفق».
 *
 * One idea per block, top to bottom, in the order a day is lived:
 *   the date and a greeting → the sky and the coming prayer → today's path
 *   (adhkar, wird, tasbeeh, qadaa) → the ayah, hadith and sunnah of the day → carry on
 *   reading → the collections → everything else.
 */
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, BookOpen, Check, Compass, Fingerprint, HandHeart, Library, MapPin, MoonStar, RotateCcw, Sparkles, Sun } from "lucide-react";
import { useAdhkarDB } from "@/data/useAdhkarDB";
import { BETTER_MUSLIM_DAILY_STEPS } from "@/data/dailyGrowth";
import { useStartupReady } from "@/hooks/useStartupReady";
import { SkyIcon } from "@/components/icons/SkyIcon";
import { usePrayerTimes, formatPrayerHijriDate } from "@/hooks/usePrayerTimes";
import { useTodayKey } from "@/hooks/useTodayKey";
import { useCurrentHour } from "@/hooks/useCurrentHour";
import { useScrollRestoration } from "@/hooks/useScrollRestoration";
import { useNoorStore } from "@/store/noorStore";
import { buildPrayerSchedule, type PrayerTimings } from "@/lib/prayerSchedule";
import { formatHijri, getTodayIslamicInfo } from "@/lib/hijri";
import { getSectionIdentity } from "@/lib/sectionIdentity";
import { dhikrStateKey } from "@/lib/dhikrItemIdentity";
import { coerceCount, type Section } from "@/data/types";
import { SURAH_NAMES } from "@/lib/surahNames";
import { arNum } from "@/lib/formatNumber";
import { AYAH, PALM, ROSE_BUSH, TREE, countAr } from "@/lib/arabicCount";
import { countHaptic } from "@/lib/haptics";
import { getHomeAdhkarAction } from "@/lib/homeTimeActions";
import { trackUxEvent } from "@/lib/uxMetrics";
import { ListenEntry } from "@/components/listen/ListenEntry";
import { UfuqDaily } from "@/components/ufuq/UfuqDaily";
import { useQadaa } from "@/hooks/useQadaa";
import { HIZB, JUZ } from "@/components/ufuq/garden/orchard";
import { useGardenGrowth } from "@/components/ufuq/garden/useGardenGrowth";
import { useGardenInk } from "@/components/ufuq/garden/useGardenInk";
import { isUfuqArriving } from "@/components/ufuq/ufuqLazy";
import { PRAYER_KEYS, durationLabel, phaseTargetLabel, skyPhaseFor, ufuqClock, ufuqGreeting, untilLabel } from "@/components/ufuq/ufuqTime";

function useNow(intervalMs = 30_000) {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    const onVisible = () => document.visibilityState === "visible" && setNow(new Date());
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs]);
  return now;
}

function useSectionPercent(section: Section | undefined) {
  const progress = useNoorStore((s) => s.progress);
  return React.useMemo(() => {
    if (!section) return 0;
    let done = 0;
    let total = 0;
    section.content.forEach((item, i) => {
      const target = coerceCount(item.count);
      total += target;
      done += Math.min(Math.max(0, Number(progress[dhikrStateKey(section.id, i, item.id)]) || 0), target);
    });
    return total ? Math.round((done / total) * 100) : 0;
  }, [progress, section]);
}

function Sky() {
  const navigate = useNavigate();
  const now = useNow();
  const { data, isLoading } = usePrayerTimes();
  const timings = data?.data?.timings as PrayerTimings | undefined;
  const schedule = React.useMemo(() => (timings ? buildPrayerSchedule(timings, now) : null), [timings, now]);
  const minutesNow = now.getHours() * 60 + now.getMinutes();
  const phase = skyPhaseFor(minutesNow, timings);
  const night = phase === "isha" || phase === "fajr";

  if (!schedule) {
    return (
      <button type="button" className="u-sky u-card-press w-full text-start" data-phase={phase} onClick={() => navigate("/prayer-times")}>
        {night ? <span className="u-sky-stars" aria-hidden="true" /> : null}
        <div className="u-sky-label" data-ink="">مواقيت الصلاة</div>
        <div className="u-sky-name" data-ink="" style={{ fontSize: 30 }}>{isLoading ? "لحظات…" : "حدّد مدينتك"}</div>
        <div className="u-sky-time" data-ink="">لتظهر الصلاة القادمة ووقتها هنا</div>
        <span className="u-sky-count">افتح المواقيت <ArrowLeft size={14} aria-hidden="true" /></span>
      </button>
    );
  }

  const nextKey = schedule.next.name;
  const nextIndex = PRAYER_KEYS.indexOf(nextKey);
  // The countdown under the prayer's name is to that prayer; a moment that
  // comes first (the last third of the night, Duha, sunrise…) gets its own line.
  const toPrayerSec = Math.max(0, (schedule.next.at.getTime() - now.getTime()) / 1000);
  const moment = schedule.nextPhase;
  const momentFirst = moment && moment.id !== nextKey.toLowerCase() && schedule.diffSec < toPrayerSec - 30;
  return (
    <button
      type="button"
      className="u-sky u-card-press w-full text-start"
      data-phase={phase}
      onClick={() => {
        trackUxEvent("ufuq_home:sky");
        navigate("/prayer-times");
      }}
      aria-label={`الصلاة القادمة ${schedule.next.label} ${untilLabel(toPrayerSec)}${momentFirst ? `، و${durationLabel(schedule.diffSec)} حتى ${phaseTargetLabel(moment.id, moment.label)}` : ""}`}
    >
      {night ? <span className="u-sky-stars" aria-hidden="true" /> : null}
      <div className="u-sky-label" data-ink="">الصلاة القادمة</div>
      <div className="u-sky-name" data-ink="">{schedule.next.label}</div>
      <div className="u-sky-time u-num" data-ink="">
        {(() => {
          const clock = ufuqClock(timings?.[nextKey] ?? "");
          return <>{clock.time} <span className="opacity-75">{clock.period === "ص" ? "صباحًا" : "مساءً"}</span></>;
        })()}
      </div>
      <span className="u-sky-counts">
        <span className="u-sky-count">{untilLabel(toPrayerSec)}</span>
        {momentFirst ? (
          <span className="u-sky-count is-moment">
            {moment.id.includes("tahajjud") ? <MoonStar size={14} aria-hidden="true" /> : <Sun size={14} aria-hidden="true" />}
            {durationLabel(schedule.diffSec)} حتى {phaseTargetLabel(moment.id, moment.label)}
          </span>
        ) : null}
      </span>
      <div className="u-sky-track" aria-hidden="true">
        {schedule.primary.map((prayer, i) => {
          const { time } = ufuqClock(timings?.[prayer.name] ?? "");
          // The next one has a square of its own to be read on.
          return prayer.name === nextKey ? (
            <div key={`${prayer.name}-next`} className="u-sky-slot is-next">
              {prayer.label}
              <b className="u-num">{time}</b>
            </div>
          ) : (
            <div key={prayer.name} className={`u-sky-slot ${nextIndex > 0 && i < nextIndex ? "is-past" : ""}`}>
              <span data-ink="">{prayer.label}</span>
              <b className="u-num" data-ink="">{time}</b>
            </div>
          );
        })}
      </div>
    </button>
  );
}

function PathRow(props: {
  title: string;
  sub: string;
  percent: number;
  onClick: () => void;
  icon: React.ReactNode;
}) {
  const done = props.percent >= 100;
  return (
    <button type="button" className="u-path-row" onClick={props.onClick}>
      <span
        className={`u-ring ${done ? "is-done" : ""}`}
        style={{ ["--p" as string]: Math.min(100, Math.max(0, props.percent)) }}
        aria-hidden="true"
      >
        {done ? <Check size={18} strokeWidth={2.4} /> : props.icon}
      </span>
      <span className="flex-1 min-w-0">
        <span className="u-path-title block">{props.title}</span>
        <span className="u-path-sub block">{props.sub}</span>
      </span>
      <ArrowLeft size={16} className="opacity-35 shrink-0" aria-hidden="true" />
    </button>
  );
}

function TodayPath({ sections }: { sections: Section[] }) {
  const navigate = useNavigate();
  const hour = useCurrentHour();
  const today = useTodayKey();
  const action = getHomeAdhkarAction(hour);
  const adhkarSection = sections.find((s) => s.id === action.id);
  const adhkarPercent = useSectionPercent(adhkarSection);

  const tasbeehDailyLog = useNoorStore((s) => s.tasbeehDailyLog);
  const sebhaTarget = useNoorStore((s) => s.sebhaTarget);
  const dailyGoal = useNoorStore((s) => s.prefs.tasbeehDailyGoal);
  const mushafPage = useNoorStore((s) => s.prefs.quranMushafPage);
  const quranDailyAyahs = useNoorStore((s) => s.quranDailyAyahs);
  const quranGoal = useNoorStore((s) => s.prefs.quranDailyGoal);

  const tasbeehToday = React.useMemo(
    () => Object.values(tasbeehDailyLog[today] ?? {}).reduce((sum, v) => sum + (Number(v) || 0), 0),
    [tasbeehDailyLog, today],
  );
  const tasbeehGoal = dailyGoal && dailyGoal > 0 ? dailyGoal : sebhaTarget || 100;
  const ayahsToday = Number(quranDailyAyahs[today] ?? 0);
  const ayahGoal = quranGoal > 0 ? quranGoal : 10;

  const adhkarTitle = action.id === "morning" ? "أذكار الصباح" : action.id === "evening" ? "أذكار المساء" : "أذكار النوم";

  return (
    <div className="u-card u-path">
      <PathRow
        title={adhkarTitle}
        sub={adhkarPercent >= 100 ? "اكتملت، تقبّل الله" : adhkarPercent > 0 ? `أنجزت ${arNum(adhkarPercent)}٪` : "لم تبدأ بعد"}
        percent={adhkarPercent}
        icon={<Sparkles size={17} />}
        onClick={() => navigate(`/c/${action.id}`)}
      />
      <PathRow
        title="وِرد القرآن"
        sub={ayahsToday > 0 ? `${arNum(ayahsToday)} من ${arNum(ayahGoal)} آيات اليوم` : mushafPage ? `تابع من الصفحة ${arNum(mushafPage)}` : "ابدأ من الفاتحة"}
        percent={Math.round((ayahsToday / ayahGoal) * 100)}
        icon={<BookOpen size={17} />}
        onClick={() => navigate(mushafPage ? `/quran/page/${mushafPage}` : "/quran/page/1")}
      />
      <PathRow
        title="التسبيح"
        sub={`${arNum(tasbeehToday)} من ${arNum(tasbeehGoal)}`}
        percent={Math.round((tasbeehToday / tasbeehGoal) * 100)}
        icon={<span className="text-[13px] font-bold u-num">{arNum(Math.min(99, tasbeehToday))}</span>}
        onClick={() => navigate("/sebha")}
      />
      <QadaaRow />
    </div>
  );
}

/** «القضاء»: today's share of the prayers being made up, or a first step. */
function QadaaRow() {
  const navigate = useNavigate();
  const q = useQadaa();
  const owesPrayers = q.owedTotal > 0;
  const finished = owesPrayers && q.remainingTotal === 0;
  let sub: string;
  let percent: number;
  if (!owesPrayers && q.fastRemaining <= 0) {
    sub = "سجّل ما فاتك من صلاة أو صيام، وابدأ خطة هادئة";
    percent = 0;
  } else if (finished) {
    sub = q.fastRemaining > 0 ? `أتممت قضاء الصلوات، وبقي ${arNum(q.fastRemaining)} من الصيام` : "أتممت ما عليك، تقبّل الله";
    percent = 100;
  } else if (q.quotaTotal > 0) {
    const doneToday = q.quotaTotal - q.quotaLeftTotal;
    sub = q.todayComplete
      ? `أتممت حصة اليوم، وبقي ${arNum(q.remainingTotal)}`
      : `${arNum(doneToday)} من ${arNum(q.quotaTotal)} اليوم، وبقي ${arNum(q.remainingTotal)}`;
    percent = Math.round((doneToday / q.quotaTotal) * 100);
  } else {
    sub = owesPrayers ? `بقي ${arNum(q.remainingTotal)} صلاة` : `بقي ${arNum(q.fastRemaining)} من الصيام`;
    percent = q.percent;
  }
  return (
    <PathRow
      title="القضاء"
      sub={sub}
      percent={percent}
      icon={<RotateCcw size={16} />}
      onClick={() => navigate("/qadaa")}
    />
  );
}

function DailyStep({ fajrTime }: { fajrTime?: string }) {
  const navigate = useNavigate();
  const now = useNow(60_000);
  const lastFajr = useNoorStore((s) => s.lastKnownFajrTime);
  const today = useTodayKey({ mode: "ibadah", fajrTime: fajrTime ?? lastFajr });
  const done = useNoorStore((s) => !!s.dailyBetterStepDone[today]);
  const setDone = useNoorStore((s) => s.setDailyBetterStepDone);
  const enabled = useNoorStore((s) => s.prefs.homeWidgets.dailyStep);
  const step = BETTER_MUSLIM_DAILY_STEPS[Math.floor(now.getTime() / 86400000) % BETTER_MUSLIM_DAILY_STEPS.length];
  if (!enabled) return null;
  return <section aria-label="خطوة اليوم">
    <div className="u-section-head"><h2>خطوة اليوم</h2></div>
    <div className="u-card p-5">
      <p className={`text-[15px] leading-8 ${done ? "opacity-60 line-through" : ""}`}>{step}</p>
      <button type="button" className="u-pill-btn mt-3" aria-pressed={done} onClick={() => setDone(today, !done)}>{done ? "تمت الخطوة ✓" : "أتممتها"}</button>
      <div className="flex flex-wrap gap-2 mt-4" aria-label="اختصارات يومية">
        <button type="button" className="u-pill-btn is-quiet" onClick={() => navigate("/wird")}>الورد</button>
        <button type="button" className="u-pill-btn is-quiet" onClick={() => navigate("/muhasaba")}>المحاسبة</button>
        <button type="button" className="u-pill-btn is-quiet" onClick={() => navigate("/qadaa")}>القضاء</button>
      </div>
    </div>
  </section>;
}

const QUICK_PHRASES = [
  { key: "subhanallah", label: "سبحان الله" },
  { key: "alhamdulillah", label: "الحمد لله" },
  { key: "la_ilaha_illallah", label: "لا إله إلا الله" },
  { key: "allahu_akbar", label: "الله أكبر" },
] as const;

function QuickTasbeeh() {
  const counts = useNoorStore((s) => s.quickTasbeeh);
  const increment = useNoorStore((s) => s.incQuickTasbeeh);
  const reset = useNoorStore((s) => s.resetAllQuickTasbeeh);
  const prefs = useNoorStore((s) => s.prefs);
  const [target, setTarget] = React.useState<33 | 100>(100);
  const [confirmReset, setConfirmReset] = React.useState(false);
  const enabled = useNoorStore((s) => s.prefs.homeWidgets.tasbeeh);
  if (!enabled) return null;
  return <section aria-label="التسبيح السريع">
    <div className="u-section-head"><h2>التسبيح السريع</h2></div>
    <div className="u-card p-4">
      <div className="flex flex-wrap gap-2 mb-3" aria-label="هدف التسبيح">
        {[33, 100].map((value) => <button key={value} type="button" className="u-pill-btn is-quiet" aria-pressed={target === value} onClick={() => setTarget(value as 33 | 100)}>{arNum(value)}{target === value ? " ✓" : ""}</button>)}
        {confirmReset ? <><button type="button" className="u-pill-btn" onClick={() => { reset(); setConfirmReset(false); }}>تأكيد التصفير</button><button type="button" className="u-pill-btn is-quiet" onClick={() => setConfirmReset(false)}>إلغاء</button></> : <button type="button" className="u-pill-btn is-quiet" onClick={() => setConfirmReset(true)}>تصفير</button>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {QUICK_PHRASES.map(({ key, label }) => <button key={key} type="button" className="u-pill-btn is-quiet min-h-14" onClick={() => {
          const before = Number(useNoorStore.getState().quickTasbeeh[key] ?? 0);
          countHaptic(prefs, increment(key, target), before, target);
        }} aria-label={`${label}، ${arNum(Math.min(counts[key] ?? 0, target))} من ${arNum(target)}`}>
          <span>{label}</span><span className="u-num">{arNum(Math.min(counts[key] ?? 0, target))} / {arNum(target)}</span>
        </button>)}
      </div>
    </div>
  </section>;
}

/** What stays: the trees and roses on the rise beyond the bostan, planted by all that was ever read here and by every day of dhikr. */
function OrchardLines({ verses, days }: { verses: number; days: number }) {
  // A juz' is not a whole number of verses.
  const read = verses + 1e-6;
  const palms = Math.floor(read / JUZ);
  const trees = Math.floor(read / HIZB);
  const left = Math.max(1, Math.ceil((palms + 1) * JUZ - read));
  const stands = [palms && countAr(palms, PALM), trees && countAr(trees, TREE), days && countAr(days, ROSE_BUSH)].filter(Boolean);
  return (
    <div className="u-orchard">
      <span className="block text-[15px] font-semibold">{stands.length ? `في بستانك ${stands.join("، و")}` : "بستانك ينتظر أول غرسة"}</span>
      <span className="u-progress block mt-2.5" aria-hidden="true"><span style={{ width: `${Math.round((read / JUZ - palms) * 100)}%` }} /></span>
      <span className="block text-[12.5px] text-(--muted) mt-2">
        {verses ? `بقيت ${countAr(left, AYAH)} لتكتمل نخلتك التالية` : "أول آية تقرؤها تغرس نخلة وشجرة"}
      </span>
      <span className="block text-[12.5px] text-(--muted) mt-0.5">نخلة لكل جزء تقرؤه، وشجرة لكل حزب، وشجيرة ورد لكل يوم تذكر الله فيه، وما غُرس يبقى</span>
    </div>
  );
}

/** In the garden: what today's remembrance has planted, and why. */
function GardenGrowthCard() {
  const navigate = useNavigate();
  const growth = useGardenGrowth();
  const planted = Math.max(0, growth.planted);
  return (
    <div className="u-card u-growth">
      <div className="u-growth-head">
        <span className="u-growth-count u-num">{arNum(planted)}</span>
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] font-semibold">
            {planted === 0 ? "حديقتك تنتظر غرسك" : planted === 2 ? "زهرتان غرستهما اليوم" : planted % 100 >= 3 && planted % 100 <= 10 ? "زهرات غرستها اليوم" : "زهرة غرستها اليوم"}
          </span>
          <span className="block text-[12.5px] text-(--muted) mt-0.5">كل تسبيحة وذكر تُنبت زهرة في الحديقة خلفك</span>
        </span>
        <button type="button" className="u-pill-btn" onClick={() => navigate("/sebha")}>سبِّح</button>
      </div>
      <div className="u-growth-fruits">
        <span className={`u-growth-fruit ${growth.palmFruit ? "is-on" : ""}`}>
          {growth.palmFruit ? `النخلة تُثمر، ${arNum(growth.streak)} أيام متتالية` : "النخلة تُثمر بعد ٣ أيام متتالية"}
        </span>
        <span className={`u-growth-fruit ${growth.treeFruit ? "is-on" : ""}`}>
          {growth.treeFruit ? "الرمّان أثمر: أتممت وِردك" : "الرمّان يُثمر حين تُتمّ وِردك"}
        </span>
      </div>
      <OrchardLines verses={growth.verses} days={growth.days} />
      <blockquote className="u-growth-hadith">
        «…وأخبِرْهم أنّ الجنةَ طيّبةُ التُّربة، عذبةُ الماء، وأنّها قِيعان، وأنّ غِراسَها: سبحان الله، والحمد لله، ولا إله إلا الله، والله أكبر»
        <cite>رواه الترمذي (٣٤٦٢)، وحسّنه الألباني</cite>
      </blockquote>
    </div>
  );
}

function ContinueReading() {
  const navigate = useNavigate();
  const lastRead = useNoorStore((s) => s.quranLastRead);
  const page = useNoorStore((s) => s.prefs.quranMushafPage);
  if (!page && !lastRead) return null;
  const surah = lastRead ? SURAH_NAMES[lastRead.surahId - 1] : null;
  const percent = page ? Math.round((page / 604) * 100) : 0;
  return (
    <button
      type="button"
      className="u-card u-card-press w-full p-4 text-start flex items-center gap-4"
      onClick={() => navigate(page ? `/quran/page/${page}` : "/quran")}
    >
      <span className="u-tile-icon" aria-hidden="true"><BookOpen size={18} /></span>
      <span className="flex-1 min-w-0">
        <span className="u-eyebrow block">تابع القراءة</span>
        <span className="block text-[16px] font-semibold mt-0.5">
          {surah ? `سورة ${surah}` : "المصحف"}
          {page ? <span className="text-(--muted) font-medium">، صفحة {arNum(page)}</span> : null}
        </span>
        {page ? (
          <span className="u-progress block mt-2.5" aria-hidden="true"><span style={{ width: `${percent}%` }} /></span>
        ) : null}
      </span>
      <ArrowLeft size={16} className="opacity-35 shrink-0" aria-hidden="true" />
    </button>
  );
}

function CollectionCard({ section }: { section: Section }) {
  const navigate = useNavigate();
  const identity = getSectionIdentity(section.id);
  const percent = useSectionPercent(section);
  return (
    <button type="button" className="u-card u-card-press u-collection" onClick={() => navigate(`/c/${section.id}`)}>
      <span className="u-collection-icon" aria-hidden="true"><SkyIcon art={identity.art}>{identity.icon}</SkyIcon></span>
      <span className="u-collection-title block">{section.title}</span>
      <span className="u-collection-bar block" aria-hidden="true"><span style={{ width: `${percent}%` }} /></span>
    </button>
  );
}

const FEATURED_SECTIONS = ["morning", "evening", "sleep", "post_prayer", "waking", "salaah", "tasabeeh", "friday", "mosque", "home", "salawat", "istikhara"];

const TILES = [
  { path: "/qibla", title: "القبلة", sub: "بوصلة دقيقة", icon: Compass },
  { path: "/hadith", title: "الأحاديث", sub: "الصحيحان والسنن", icon: Library },
  { path: "/duas", title: "الأدعية", sub: "من القرآن والسنة", icon: HandHeart },
  { path: "/mosques", title: "المساجد", sub: "الأقرب إليك", icon: MapPin },
] as const;

export function UfuqHome() {
  const navigate = useNavigate();
  useScrollRestoration();
  const { data, isLoading } = useAdhkarDB();
  useStartupReady(!isLoading);
  const hour = useCurrentHour();
  const prayer = usePrayerTimes();
  const sections = React.useMemo(() => data?.db.sections ?? [], [data]);
  const look = useNoorStore((s) => s.prefs.ufuqLook ?? "live");
  const garden = look !== "plain";
  const root = React.useRef<HTMLDivElement>(null);
  useGardenInk(root);
  // Just switched to «أفق»: what is on screen comes in the switch itself, the rest a moment later.
  const [whole, setWhole] = React.useState(() => !isUfuqArriving());
  React.useEffect(() => {
    if (whole) return;
    const id = requestAnimationFrame(() => React.startTransition(() => setWhole(true)));
    return () => cancelAnimationFrame(id);
  }, [whole]);

  const hijri = React.useMemo(() => {
    const fromApi = formatPrayerHijriDate(prayer.data?.data?.date?.hijri);
    if (fromApi) return fromApi;
    try {
      return formatHijri(getTodayIslamicInfo().hijri);
    } catch {
      return "";
    }
  }, [prayer.data]);

  const gregorian = React.useMemo(() => {
    try {
      return new Intl.DateTimeFormat("ar-EG-u-nu-arab", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
    } catch {
      return "";
    }
  }, []);

  const strip = React.useMemo(() => {
    const byId = new Map(sections.map((s) => [s.id, s]));
    const featured = FEATURED_SECTIONS.map((id) => byId.get(id)).filter((s): s is Section => Boolean(s));
    const rest = sections.filter((s) => !FEATURED_SECTIONS.includes(s.id));
    return [...featured, ...rest].slice(0, 12);
  }, [sections]);

  return (
    <div className="u-home" ref={root}>
      <header className="u-home-head">
        <div className="u-home-date">
          <span data-ink="">{gregorian}</span>
          {hijri ? <i aria-hidden="true" /> : null}
          {hijri ? <span data-ink="">{hijri}</span> : null}
        </div>
        <h1 className="u-display mt-2" data-ink="">{ufuqGreeting(hour)}</h1>
        {/* As on the classic home: the app is a sadaqa for the parents. */}
        <p className="u-home-dedication" data-ink="">﴿وَقُلْ رَبِّ ارْحَمْهُمَا كَمَا رَبَّيَانِي صَغِيرًا﴾</p>
      </header>

      <Sky />

      <div className="u-section-head">
        <h2>مسار اليوم</h2>
      </div>
      <TodayPath sections={sections} />

      {whole ? (
        <>
          <div className="u-section-head">
            <h2>السماع</h2>
          </div>
          <ListenEntry />

          {garden ? (
            <>
              <div className="u-section-head">
                <h2>حديقتك</h2>
              </div>
              <GardenGrowthCard />
            </>
          ) : null}

          <DailyStep fajrTime={prayer.data?.data?.timings?.Fajr ?? undefined} />
          <QuickTasbeeh />

          <div className="u-section-head">
            <h2>زاد اليوم</h2>
          </div>
          <UfuqDaily sections={sections} />

          <div className="mt-3">
            <ContinueReading />
          </div>

          <div className="u-section-head">
            <h2>الأذكار</h2>
            <button type="button" onClick={() => navigate("/explore#adhkar")}>عرض الكل</button>
          </div>
          <div className="u-strip" role="list" aria-label="مجموعات الأذكار">
            {strip.map((section) => (
              <div role="listitem" key={section.id}>
                <CollectionCard section={section} />
              </div>
            ))}
          </div>

          <button
            type="button"
            className="u-card u-card-press w-full mt-6 p-5 text-start flex items-center gap-4"
            onClick={() => navigate("/ask")}
          >
            <span className="u-tile-icon" aria-hidden="true"><Fingerprint size={18} /></span>
            <span className="flex-1 min-w-0">
              <span className="block text-[16px] font-semibold">اسأل أثر</span>
              <span className="block text-[13px] text-(--muted) mt-0.5">سؤال في دينك؟ لكل جملة أثر: مصدرها تحت إصبعك</span>
            </span>
            <ArrowLeft size={16} className="opacity-35 shrink-0" aria-hidden="true" />
          </button>

          <div className="u-section-head">
            <h2>أدوات</h2>
            <button type="button" onClick={() => navigate("/explore")}>اكتشف المزيد</button>
          </div>
          <div className="u-bento">
            {TILES.map((tile) => (
              <button key={tile.path} type="button" className="u-card u-card-press u-tile" onClick={() => navigate(tile.path)}>
                <span className="u-tile-icon" aria-hidden="true"><tile.icon size={18} /></span>
                <span>
                  <span className="u-tile-title block">{tile.title}</span>
                  <span className="u-tile-sub block">{tile.sub}</span>
                </span>
              </button>
            ))}
          </div>

          <p className="u-foot">
            <span data-ink="">صدقةٌ جارية</span>
            <br />
            <span data-ink="">اترك أثرًا طيبًا</span>
          </p>
        </>
      ) : (
        <div className="min-h-dvh" aria-hidden="true" />
      )}
      {garden ? <div className="u-garden-window" aria-hidden="true" /> : null}
    </div>
  );
}

export default UfuqHome;
