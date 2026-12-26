import * as React from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, Loader2, Minus, Moon, Pause, Play, Plus, Repeat, Settings2, Sun } from "lucide-react";
import { toast } from "react-hot-toast";
import { useQ2Meta, useQ2SurahFiles, useQ2Text, useQ2Timing, useQ2Translation, useQ2WordMeanings } from "../hooks";
import { Q2_WORD_LANGS, getWordLang } from "../data/wordMeanings";
import { Q2_TRANSLATIONS, getTranslation } from "../data/translations";
import { useQ2Store, type Q2Mark } from "../store";
import { pageOf, surahPages } from "../data/meta";
import { arDigits } from "../data/arabic";
import { ayahText, type Q2Surah } from "../data/text";
import { Q2_RECITERS } from "../data/timings";
import { Q2Error, Q2Loading, Q2Sheet } from "../components/ui";
import { useQ2Player, type ReaderLoop, type ReaderSleep, type RepeatMode } from "../reader/usePlayer";
import { WordLens } from "../reader/WordLens";
import { AyahSheet } from "../reader/AyahSheet";
import { OfflineRow } from "../reader/OfflineRow";
import { learnPage } from "../hifz/actions";
import { useReadingTracker } from "../reading/useReadingTracker";
import { QuranPrint } from "../components/QuranPrint";
import { LOOK_CHOICES, useQuranLook } from "../look";
import { useKeepScreenAwake } from "@/hooks/useKeepScreenAwake";
import { NumberField } from "@/components/ui/NumberField";
import { goBack } from "@/lib/backStack";
import { useCameBack } from "@/hooks/useScrollRestoration";
import { useAsItOpens } from "@/hooks/useOnReturn";
import { allOnGlass } from "@/lib/onGlass";

const RATES = [0.75, 1, 1.25, 1.5];
const REPEATS: Array<{ mode: RepeatMode; label: string }> = [
  { mode: 0, label: "دون تكرار" },
  { mode: 3, label: "كرّر الآية ٣ مرات" },
  { mode: -1, label: "كرّر الآية" },
];
const SLEEPS: Array<{ value: number | "surah"; label: string }> = [
  { value: 0, label: "دون" },
  { value: 15, label: "١٥ دقيقة" },
  { value: 30, label: "٣٠ دقيقة" },
  { value: 45, label: "٤٥ دقيقة" },
  { value: 60, label: "ساعة" },
  { value: "surah", label: "بنهاية السورة" },
];

const LOOP_TIMES: Array<{ value: number; label: string }> = [
  { value: 2, label: "مرتين" },
  { value: 3, label: "٣ مرات" },
  { value: 5, label: "٥ مرات" },
  { value: 10, label: "١٠ مرات" },
  { value: -1, label: "حتى أوقفه" },
];

/** «الآيات ٥–٩، المرة ٢ من ٣». */
function loopText(loop: ReaderLoop): string {
  const span = loop.to > loop.from ? `الآيات ${arDigits(loop.from)}–${arDigits(loop.to)}` : `الآية ${arDigits(loop.from)}`;
  return loop.times === -1 ? `${span}، المرة ${arDigits(loop.round)}` : `${span}، المرة ${arDigits(loop.round)} من ${arDigits(loop.times)}`;
}

/**
 * «تكرار مقطع»: choose ayahs from…to and how many times; the reciter repeats
 * them and stops. Opens on the ayah being recited (or where you are).
 */
function LoopControls({ count, around, loop, canPlay, onStart, onStop }: {
  count: number;
  around: number;
  loop: ReaderLoop | null;
  canPlay: boolean;
  onStart: (from: number, to: number, times: number) => void;
  onStop: () => void;
}) {
  const [from, setFrom] = React.useState(() => loop?.from ?? Math.min(count, Math.max(1, around)));
  const [to, setTo] = React.useState(() => loop?.to ?? Math.min(count, Math.max(1, around) + 2));
  const [times, setTimes] = React.useState(() => loop?.times ?? 3);
  const f = Math.min(count, Math.max(1, from));
  const t = Math.min(count, Math.max(f, to));
  return (
    <>
      <div className="q2-head" style={{ marginTop: 16, marginBottom: 0 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Repeat size={15} aria-hidden="true" />
          تكرار مقطع
        </span>
        {loop ? <span className="q2-small">{loopText(loop)}</span> : null}
      </div>
      <p className="q2-small">للحفظ: يعيد القارئ الآيات التي تختارها بالعدد الذي تختاره، ثم يتوقف.</p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 8 }}>
        <label className="q2-small">من الآية
          <NumberField className="q2-input" min={1} max={count} value={f} onChange={(e) => setFrom(Number(e.target.value) || 1)} />
        </label>
        <label className="q2-small">إلى الآية
          <NumberField className="q2-input" min={f} max={count} value={t} onChange={(e) => setTo(Number(e.target.value) || f)} />
        </label>
      </div>
      <div className="q2-chips" style={{ marginTop: 8, flexWrap: "wrap" }} role="group" aria-label="عدد مرات التكرار">
        {LOOP_TIMES.map((o) => (
          <button key={o.value} type="button" className={`q2-chip${times === o.value ? " is-on" : ""}`} aria-pressed={times === o.value} onClick={() => setTimes(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <button type="button" className="q2-btn q2-press" style={{ flex: 1 }} disabled={!canPlay} onClick={() => onStart(f, t, times)}>
          <Repeat size={16} aria-hidden="true" /> {loop ? "كرّر هذه بدلًا منها" : "ابدأ التكرار"}
        </button>
        {loop ? (
          <button type="button" className="q2-btn is-ghost q2-press" onClick={onStop}>
            أوقف التكرار
          </button>
        ) : null}
      </div>
    </>
  );
}

/** «يتوقف بعد ٢٣ دقيقة», or null while the sleep timer is off. */
function sleepText(sleep: ReaderSleep, now: number): string | null {
  if (sleep.mode === "surah") return "يتوقف بنهاية السورة";
  if (sleep.mode !== "time") return null;
  const n = Math.max(1, Math.ceil((sleep.endsAt - now) / 60_000));
  const minutes = n === 1 ? "دقيقة" : n === 2 ? "دقيقتين" : n <= 10 ? `${arDigits(n)} دقائق` : `${arDigits(n)} دقيقة`;
  return `يتوقف بعد ${minutes}`;
}

/** The surah's text as one flow, cut by the mushaf's pages. Memoised: it never re-renders while playing. */
const SurahText = React.memo(function SurahText({ surah, pages, marks, meanings, meaningDir, meaningLang, onWord, onAyah, translation, translationDir, translationLang, upTo }: {
  surah: Q2Surah;
  /** Only the ayahs before this index (the rest are added a moment later). */
  upTo: number;
  pages: number[];
  /** Word-by-word meanings to show under each word, per ayah. */
  meanings?: Array<string[] | null>;
  meaningDir?: "ltr" | "rtl";
  meaningLang?: string;
  /** Your marks on this surah's ayahs. */
  marks: Map<number, Q2Mark>;
  /** With a translation, each ayah stands on its own with its meaning under it. */
  translation?: string[];
  translationDir?: "ltr" | "rtl";
  translationLang?: string;
  onWord: (a: number, w: number) => void;
  onAyah: (a: number) => void;
}) {
  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-w],[data-end]");
    if (!el) return;
    const a = Number(el.dataset.a);
    if (el.dataset.end) onAyah(a);
    else onWord(a, Number(el.dataset.w));
  };
  const blocks: React.ReactNode[] = [];
  let current: React.ReactNode[] = [];
  let page = pages[0];
  const flush = (key: string) => {
    if (current.length) blocks.push(<p className={translation ? "q2-text is-ayah" : "q2-text"} key={key}>{current}</p>);
    current = [];
  };
  surah.ayahs.forEach((ayah, i) => {
    if (i >= upTo) return;
    const p = pages[i];
    if (i > 0 && p !== page) {
      flush(`t${i}`);
      blocks.push(<div className="q2-page-mark" key={`p${p}`}>الصفحة {arDigits(p!)}</div>);
      page = p;
    }
    if (translation) flush(`b${i}`);
    const mark = marks.get(ayah.a);
    current.push(
      <span className={`q2-ayah${mark?.color ? ` q2-hl-${mark.color}` : ""}`} id={`q2-a${ayah.a}`} data-ayah={ayah.a} key={ayah.a}>
        {ayah.before ? <span className="q2-mark">{ayah.before} </span> : null}
        {ayah.words.map((w) => (
          <React.Fragment key={w.n}>
            {meanings?.[i] ? (
              <span className="q2-w is-wbw" data-a={ayah.a} data-w={w.n} id={`q2-w${ayah.a}-${w.n}`}>
                <span data-a={ayah.a} data-w={w.n}>{w.text}</span>
                <span className="q2-wbw-m" dir={meaningDir} lang={meaningLang} data-a={ayah.a} data-w={w.n}>{meanings[i]![w.n - 1]}</span>
              </span>
            ) : (
              <span className="q2-w" data-a={ayah.a} data-w={w.n} id={`q2-w${ayah.a}-${w.n}`}>{w.text}</span>
            )}
            {w.after ? <span className="q2-mark"> {w.after}</span> : null}{" "}
          </React.Fragment>
        ))}
        <span
          className={`q2-end${mark?.bookmark ? " is-bookmarked" : ""}${mark?.note ? " has-note" : ""}`}
          data-a={ayah.a}
          data-end="1"
          role="button"
          tabIndex={0}
          aria-label={`الآية ${ayah.a}${mark?.bookmark ? "، عليها علامة" : ""}${mark?.note ? "، لك عليها ملاحظة" : ""}`}
        >
          ۝{arDigits(ayah.a)}
        </span>{" "}
      </span>,
    );
    if (translation) {
      flush(`a${i}`);
      blocks.push(
        <p className="q2-trans" dir={translationDir} lang={translationLang} key={`tr${i}`}>
          {translation[i] ?? ""}
        </p>,
      );
    }
  });
  flush("t-end");
  return <div onClick={onClick}>{blocks}</div>;
});

export default function Q2Reader() {
  const navigate = useNavigate();
  const params = useParams();
  const [search] = useSearchParams();
  const s = Math.min(114, Math.max(1, Number(params.surah) || 1));
  const target = Number(search.get("a")) || null;
  const text = useQ2Text();
  const meta = useQ2Meta();
  const prefs = useQ2Store((st) => st.prefs);
  const setPrefs = useQ2Store((st) => st.setPrefs);
  const setLastRead = useQ2Store((st) => st.setLastRead);
  const looks = useQuranLook();
  const hifz = useQ2Store((st) => st.hifz);
  const allMarks = useQ2Store((st) => st.marks);
  const timing = useQ2Timing(prefs.reciter, s);
  const translation = useQ2Translation(prefs.translation, s);
  const translationInfo = getTranslation(prefs.translation);
  const reciter = Q2_RECITERS.find((r) => r.id === prefs.reciter) ?? Q2_RECITERS[0]!;
  const [picked, setPicked] = React.useState<{ a: number; w: number } | null>(null);
  // «اسأل عنها» from the tafsir section opens the ayah's sheet on its question tab.
  const askFirst = search.get("ask") === "1";
  const [ayahOpen, setAyahOpen] = React.useState<number | null>(() => (askFirst && target ? target : null));
  // The settings sheet: opened on reading (the gear) or on listening (the reciter's name).
  const [settingsOpen, setSettingsOpen] = React.useState<"read" | "listen" | null>(null);
  const surah = text.data?.surahs[s - 1];
  // A long surah opens with the first pages (and the ayah asked for), and the rest is
  // built just after, interruptibly: al-Baqarah no longer waits for all 6,116 words.
  const ayahCount = surah?.ayahs.length ?? 0;
  const firstBatch = Math.max(40, (target ?? 0) + 20);
  const [built, setBuilt] = React.useState<{ s: number; upTo: number }>({ s, upTo: firstBatch });
  const upTo = built.s === s ? Math.max(built.upTo, firstBatch) : firstBatch;
  React.useEffect(() => {
    if (!ayahCount || upTo >= ayahCount) return;
    const id = window.setTimeout(() => React.startTransition(() => setBuilt({ s, upTo: ayahCount })), 0);
    return () => window.clearTimeout(id);
  }, [s, ayahCount, upTo]);
  const info = meta.data?.surahs[s - 1];
  const pages = React.useMemo(() => (meta.data && surah ? surah.ayahs.map((ay) => pageOf(meta.data!, s, ay.a)) : []), [meta.data, surah, s]);
  const followRef = React.useRef(prefs.follow);
  React.useLayoutEffect(() => {
    followRef.current = prefs.follow;
  }, [prefs.follow]);

  const highlight = React.useRef<{ ayah: HTMLElement | null; word: HTMLElement | null }>({ ayah: null, word: null });
  const onWord = React.useCallback((a: number | null, w: number | null) => {
    const h = highlight.current;
    const ayahEl = a != null ? document.getElementById(`q2-a${a}`) : null;
    if (h.ayah !== ayahEl) {
      h.ayah?.classList.remove("is-now");
      ayahEl?.classList.add("is-now");
      h.ayah = ayahEl;
    }
    const wordEl = a != null && w != null ? document.getElementById(`q2-w${a}-${w}`) : null;
    if (h.word !== wordEl) {
      h.word?.classList.remove("is-now");
      wordEl?.classList.add("is-now");
      h.word = wordEl;
      if (wordEl && followRef.current) {
        const r = wordEl.getBoundingClientRect();
        if (r.top < 90 || r.bottom > window.innerHeight - 150) wordEl.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }
  }, []);

  const files = useQ2SurahFiles(prefs.reciter);
  const player = useQ2Player({
    timing: timing.data,
    title: info ? `سورة ${info.name}` : "القرآن",
    artist: reciter.name,
    onWord,
    surah: s,
    continuous: prefs.continuous,
    files: files.data,
    surahTitle: (n) => `سورة ${meta.data?.surahs[n - 1]?.name ?? ""}`,
    onSurah: (n) => {
      // The recitation went on to the next surah: turn to it, from its top.
      navigate(`/quran/read/${n}`, { replace: true });
      window.scrollTo({ top: 0 });
    },
  });
  // The next surah's word timings, ready before the recitation reaches it.
  useQ2Timing(prefs.reciter, Math.min(114, s + 1), prefs.continuous && player.view.playing && s < 114);
  // The screen stays on while you read (ten minutes after the last touch), or while the recitation plays.
  useKeepScreenAwake(true, { idleMinutes: player.view.playing ? null : undefined });
  // The sleep timer's minutes left, kept current while it runs.
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (player.view.sleep.mode !== "time") return;
    const id = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, [player.view.sleep]);

  // Open at the ayah asked for, and mark it (coming back to the page, it stands where it was left).
  const cameBack = useCameBack();
  useAsItOpens(() => {
    if (!surah || !target || cameBack) return;
    const el = document.getElementById(`q2-a${target}`);
    if (!el) return;
    el.scrollIntoView({ block: "center" });
    el.classList.add("is-target");
    const id = window.setTimeout(() => el.classList.remove("is-target"), 2600);
    return () => {
      window.clearTimeout(id);
      el.classList.remove("is-target");
    };
  }, [surah, target, cameBack]);

  // Remember where you stopped: the first ayah at the top of the screen. It is
  // read every frame but saved once the page is still (and on leaving): saving
  // it wrote the app's whole store to the device once per ayah passed, dozens
  // of times in a single fling, while the screen was trying to keep up.
  React.useEffect(() => {
    if (!surah) return;
    let raf = 0;
    let timer = 0;
    let pending = 0;
    const record = () => {
      // The page-block first, then the ayahs inside it: blocks off screen are not laid out
      // (content-visibility), and measuring their ayahs would lay them all out again.
      const blocks = allOnGlass(".q2-text");
      for (const block of blocks) {
        if (block.getBoundingClientRect().bottom <= 80) continue;
        for (const el of block.querySelectorAll<HTMLElement>(".q2-ayah")) {
          if (el.getBoundingClientRect().bottom > 80) {
            pending = Number(el.dataset.ayah) || pending;
            return;
          }
        }
      }
    };
    const save = () => {
      timer = 0;
      if (pending) setLastRead(s, pending);
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(record);
      window.clearTimeout(timer);
      timer = window.setTimeout(save, 400);
    };
    record();
    save();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      save();
    };
  }, [surah, s, setLastRead]);

  // The picked word stays marked while its lens is open.
  React.useEffect(() => {
    if (!picked) return;
    const el = document.getElementById(`q2-w${picked.a}-${picked.w}`);
    el?.classList.add("is-picked");
    return () => el?.classList.remove("is-picked");
  }, [picked]);

  const surahMarks = React.useMemo(() => {
    const out = new Map<number, Q2Mark>();
    const prefix = `${s}:`;
    for (const [key, mark] of Object.entries(allMarks)) if (key.startsWith(prefix)) out.set(Number(key.slice(prefix.length)), mark);
    return out;
  }, [allMarks, s]);

  // The khatma: what stays on screen long enough to be read, and what the reciter recites.
  const textRef = React.useRef<HTMLDivElement>(null);
  const wordCounts = React.useMemo(() => surah?.ayahs.map((ay) => ay.words.length) ?? [], [surah]);
  const wordLang = getWordLang(prefs.wordLang);
  const wbw = useQ2WordMeanings(wordLang ? wordLang.code : null, s, wordCounts);
  useReadingTracker({
    container: textRef,
    base: meta.data && surah ? meta.data.surahs[s - 1]!.start : null,
    words: wordCounts,
    listening: player.view.playing ? player.view.ayah : null,
  });

  // The bars step aside while you read, as on the printed page: reading on (scrolling
  // down) hides them, a few seconds still away from the top too; scrolling back, a tap
  // beside the words, or the top or the end of the surah brings them back.
  const [bars, setBars] = React.useState(true);
  const sheetOpen = Boolean(picked || ayahOpen || settingsOpen);
  React.useEffect(() => {
    let lastY = window.scrollY;
    let back = 0;
    const onScroll = () => {
      const y = window.scrollY;
      const dy = y - lastY;
      lastY = y;
      const atEnd = window.innerHeight + y >= document.documentElement.scrollHeight - 48;
      if (y < 80 || atEnd) {
        back = 0;
        setBars(true);
      } else if (dy > 0) {
        back = 0;
        setBars(false);
      } else if ((back -= dy) > 36) setBars(true);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  React.useEffect(() => {
    if (!bars || sheetOpen) return;
    const t = window.setTimeout(() => {
      if (window.scrollY > 80 && !document.querySelector(".q2-top:focus-within, .q2-player:focus-within")) setBars(false);
    }, 4200);
    return () => window.clearTimeout(t);
  }, [bars, sheetOpen]);

  const onPickWord = React.useCallback((a: number, w: number) => setPicked({ a, w }), []);
  const onPickAyah = React.useCallback((a: number) => setAyahOpen(a), []);

  if (text.isError || meta.isError) return <Q2Error label="تعذّر تحميل نص القرآن." onRetry={() => { void text.refetch(); void meta.refetch(); }} />;
  if (!surah || !info || !meta.data) return <Q2Loading of="text" />;

  const [firstPage, lastPage] = surahPages(meta.data, s);
  const pickedWord = picked ? surah.ayahs[picked.a - 1]?.words[picked.w - 1] : undefined;
  const openAyah = ayahOpen ? surah.ayahs[ayahOpen - 1] : undefined;
  const canPlay = Boolean(timing.data);
  const repeat = REPEATS.find((r) => r.mode === player.view.repeat)!;
  // A clock older than the timer itself counts from when it was set.
  const sleep = player.view.sleep;
  const sleepLabel = sleepText(sleep, sleep.mode === "time" ? Math.max(now, sleep.endsAt - sleep.minutes * 60_000) : now);

  // Under the reciter's name: a problem, the repeat, the sleep timer, or the ayah being recited.
  const ayahNow = player.view.ayah ? `الآية ${arDigits(player.view.ayah)}` : null;
  const playerStatus = timing.isError || player.view.error
    ? "تعذّر تشغيل التلاوة — تحقق من الاتصال"
    : player.view.loop
      ? `يكرّر ${loopText(player.view.loop)}`
      : sleepLabel
        ? (ayahNow ? `${ayahNow}، ${sleepLabel}` : sleepLabel)
        : ayahNow ? `${ayahNow}، ${reciter.style}` : `${reciter.style}، تتبّع الكلمات`;

  const readingSections = (
    <>
      <section className="q2-set">
        <h3 className="q2-h2">القراءة</h3>
        <div className="q2-head" style={{ marginTop: 14 }}>
          <span>حجم الخط</span>
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button type="button" className="q2-icon-btn q2-press" aria-label="أصغر" onClick={() => setPrefs({ scale: Math.max(0.8, Math.round((prefs.scale - 0.1) * 10) / 10) })}>
              <Minus size={18} aria-hidden="true" />
            </button>
            <b style={{ minWidth: 44, textAlign: "center" }}>{arDigits(Math.round(prefs.scale * 100))}٪</b>
            <button type="button" className="q2-icon-btn q2-press" aria-label="أكبر" onClick={() => setPrefs({ scale: Math.min(1.6, Math.round((prefs.scale + 0.1) * 10) / 10) })}>
              <Plus size={18} aria-hidden="true" />
            </button>
          </span>
        </div>
        <div className="q2-chips" style={{ marginTop: 6 }}>
          <button type="button" className={`q2-chip${prefs.follow ? " is-on" : ""}`} onClick={() => setPrefs({ follow: !prefs.follow })} aria-pressed={prefs.follow}>
            تتبّع القارئ على الشاشة
          </button>
        </div>
        <div className="q2-small" style={{ marginTop: 14 }} id="q2-look-label">لون الصفحة</div>
        <div className="q2-chips" style={{ marginTop: 6 }} role="group" aria-labelledby="q2-look-label">
          {LOOK_CHOICES.filter((c) => looks.ufuq || c.look !== "afaq").map((c) => (
            <button key={c.look} type="button" className={`q2-chip${looks.look === c.look ? " is-on" : ""}`} aria-pressed={looks.look === c.look} onClick={() => looks.choose(c.look)}>
              {c.look === "night" ? <Moon size={14} aria-hidden="true" /> : c.look === "paper" ? <Sun size={14} aria-hidden="true" /> : null}
              {c.label}
            </button>
          ))}
        </div>
      </section>
      <section className="q2-set">
        <h3 className="q2-h2">معاني الكلمات</h3>
        <p className="q2-small">معنى كل كلمة وحدها، في عدسة الكلمة أو تحتها في النص. لا تتوفر بالعربية؛ وفي عدسة الكلمة جذرها ولفظها وإعرابها.</p>
        <div className="q2-chips" style={{ marginTop: 8, flexWrap: "wrap" }}>
          <button type="button" className={`q2-chip${prefs.wordLang == null ? " is-on" : ""}`} onClick={() => setPrefs({ wordLang: null })} aria-pressed={prefs.wordLang == null}>
            دون
          </button>
          {Q2_WORD_LANGS.map((l) => (
            <button key={l.code} type="button" className={`q2-chip${prefs.wordLang === l.code ? " is-on" : ""}`} onClick={() => setPrefs({ wordLang: l.code })} aria-pressed={prefs.wordLang === l.code}>
              <bdi>{l.label}</bdi>
            </button>
          ))}
        </div>
        {prefs.wordLang ? (
          <div className="q2-chips" style={{ marginTop: 8 }}>
            <button type="button" className={`q2-chip${prefs.interlinear ? " is-on" : ""}`} aria-pressed={prefs.interlinear} onClick={() => setPrefs({ interlinear: !prefs.interlinear })}>
              اعرض المعنى تحت كل كلمة
            </button>
          </div>
        ) : null}
        {wbw.isError ? <p className="q2-small" style={{ marginTop: 6 }}>تعذّر تحميل معاني الكلمات؛ تحقق من الاتصال.</p> : null}
      </section>
      <section className="q2-set">
        <h3 className="q2-h2">ترجمة المعاني</h3>
        <p className="q2-small">تظهر تحت كل آية.</p>
        <div className="q2-chips" style={{ marginTop: 8, flexWrap: "wrap" }}>
          <button type="button" className={`q2-chip${prefs.translation == null ? " is-on" : ""}`} onClick={() => setPrefs({ translation: null })} aria-pressed={prefs.translation == null}>
            دون ترجمة
          </button>
          {Q2_TRANSLATIONS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`q2-chip${prefs.translation === t.id ? " is-on" : ""}`}
              onClick={() => setPrefs({ translation: t.id })}
              aria-pressed={prefs.translation === t.id}
              title={t.by}
            >
              <bdi>{t.label}{t.lang === "en" && t.id !== 57 ? ` — ${t.by.split(" ").slice(-1)[0]}` : ""}</bdi>
            </button>
          ))}
        </div>
      </section>
    </>
  );

  const listenSection = (
    <section className="q2-set">
      <h3 className="q2-h2">الاستماع</h3>
      <p className="q2-small">عند انتهاء السورة:</p>
      <div className="q2-chips" style={{ marginTop: 8, flexWrap: "wrap" }}>
        <button type="button" className={`q2-chip${prefs.continuous ? " is-on" : ""}`} aria-pressed={prefs.continuous} onClick={() => setPrefs({ continuous: true })}>
          تابع إلى السورة التالية
        </button>
        <button type="button" className={`q2-chip${!prefs.continuous ? " is-on" : ""}`} aria-pressed={!prefs.continuous} onClick={() => setPrefs({ continuous: false })}>
          توقّف
        </button>
      </div>
      <div className="q2-head" style={{ marginTop: 16, marginBottom: 0 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Moon size={15} aria-hidden="true" />
          مؤقت النوم
        </span>
        {sleepLabel ? <span className="q2-small">{sleepLabel}</span> : null}
      </div>
      <p className="q2-small">تخفت التلاوة ثم تتوقف، ولو كانت الشاشة مقفلة.</p>
      <div className="q2-chips" style={{ marginTop: 8, flexWrap: "wrap" }}>
        {SLEEPS.map((option) => {
          const sl = player.view.sleep;
          const on = option.value === 0 ? sl.mode === "off" : option.value === "surah" ? sl.mode === "surah" : sl.mode === "time" && sl.minutes === option.value;
          return (
            <button key={String(option.value)} type="button" className={`q2-chip${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => player.setSleep(option.value)}>
              {option.label}
            </button>
          );
        })}
      </div>
      <LoopControls
        key={s}
        count={surah.ayahs.length}
        around={player.view.ayah ?? (useQ2Store.getState().lastRead?.s === s ? useQ2Store.getState().lastRead!.a : 1)}
        loop={player.view.loop}
        canPlay={canPlay}
        onStart={(from, to, times) => {
          player.setLoop(from, to, times);
          setSettingsOpen(null);
        }}
        onStop={player.stopLoop}
      />
      <OfflineRow key={timing.data?.audioUrl} url={timing.data?.audioUrl} surahName={info?.name ?? ""} reciterName={reciter.name} />
    </section>
  );

  const reciterSection = (
    <section className="q2-set">
      <h3 className="q2-h2">القارئ</h3>
      <p className="q2-small">تلاوات مضبوطة كلمةً كلمة: يتلوّن ما يُتلى الآن.</p>
      <div className="q2-card" style={{ marginTop: 10 }}>
        {Q2_RECITERS.map((r) => (
          <button
            key={r.id}
            type="button"
            className="q2-row"
            aria-pressed={r.id === prefs.reciter}
            onClick={() => {
              player.pause();
              setPrefs({ reciter: r.id });
            }}
          >
            <span style={{ flex: 1 }}>
              <b style={{ display: "block", fontSize: 14.5 }}>{r.name}</b>
              <span className="q2-small">{r.style}</span>
            </span>
            {r.id === prefs.reciter ? <span className="q2-eyebrow">المختار</span> : null}
          </button>
        ))}
      </div>
    </section>
  );

  return (
    <div className={`q2-reader${bars ? "" : " is-calm"}`} style={{ "--q2-scale": prefs.scale } as React.CSSProperties}>
      <header className="q2-top" inert={!bars}>
        <button type="button" className="q2-icon-btn q2-press" onClick={goBack} aria-label="رجوع">
          <ArrowRight size={20} aria-hidden="true" />
        </button>
        <button type="button" className="q2-icon-btn q2-press" disabled={s >= 114} onClick={() => navigate(`/quran/read/${s + 1}`, { replace: true })} aria-label="السورة التالية">
          <ChevronRight size={20} aria-hidden="true" />
        </button>
        <div className="q2-top-title"><QuranPrint />سورة {info.name}</div>
        <button type="button" className="q2-icon-btn q2-press" disabled={s <= 1} onClick={() => navigate(`/quran/read/${s - 1}`, { replace: true })} aria-label="السورة السابقة">
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="q2-icon-btn q2-press"
          aria-label="اعرض الصفحة كما في المصحف المطبوع"
          onClick={() => {
            const at = useQ2Store.getState().lastRead;
            navigate(`/quran/page/${pageOf(meta.data!, s, at && at.s === s ? at.a : 1)}`);
          }}
        >
          <BookOpen size={19} aria-hidden="true" />
        </button>
        <button type="button" className="q2-icon-btn q2-press" onClick={() => setSettingsOpen("read")} aria-label="إعدادات القراءة">
          <Settings2 size={19} aria-hidden="true" />
        </button>
      </header>

      <main
        className="q2-main"
        style={{ paddingBottom: "calc(var(--q2-bottom) + 130px)" }}
        onClick={(e) => {
          // Beside the words (not a word, an ayah's number or a control): the bars come and go.
          if (!(e.target as HTMLElement).closest("[data-w],[data-end],button,a,input,select,textarea,label,summary")) setBars((v) => !v);
        }}
      >
        <div className="q2-surah-head">
          <h1 className="q2-surah-name">سورة {info.name}</h1>
          <div className="q2-surah-meta">
            {info.type === "meccan" ? "مكية" : "مدنية"}، {arDigits(info.ayahs)} آية، ترتيبها في النزول {arDigits(info.order)}، الصفحات {arDigits(firstPage)}–{arDigits(lastPage)}
          </div>
        </div>
        {surah.basmala ? <div className="q2-basmala">{surah.basmala}</div> : null}
        {translation.isError ? <p className="q2-small" style={{ textAlign: "center" }}>تعذّر تحميل الترجمة؛ يظهر النص وحده.</p> : null}
        <div ref={textRef}>
          <SurahText
            upTo={upTo}
            surah={surah}
            pages={pages}
            marks={surahMarks}
            meanings={prefs.interlinear ? wbw.data : undefined}
            meaningDir={wordLang?.dir}
            meaningLang={wordLang?.code}
            onWord={onPickWord}
            onAyah={onPickAyah}
            translation={translation.data}
            translationDir={translationInfo?.dir}
            translationLang={translationInfo?.lang}
          />
        </div>
      </main>

      {player.view.playing && !bars ? (
        <button type="button" className="q2-mplaying is-fixed q2-press" onClick={player.toggle} aria-label="إيقاف مؤقت">
          <Pause size={15} aria-hidden="true" /> يُتلى
        </button>
      ) : null}
      <div className="q2-player" inert={!bars}>
        <div className="q2-progress" aria-hidden="true"><span style={{ width: `${Math.round(player.progress * 1000) / 10}%` }} /></div>
        <div className="q2-player-row">
          <button type="button" className="q2-play q2-press" onClick={player.toggle} disabled={!canPlay} aria-label={player.view.playing ? "إيقاف مؤقت" : "تشغيل"}>
            {player.view.waiting || (timing.isLoading && !canPlay) ? (
              <Loader2 size={22} className="animate-spin" aria-hidden="true" />
            ) : player.view.playing ? (
              <Pause size={22} aria-hidden="true" />
            ) : (
              <Play size={22} aria-hidden="true" />
            )}
          </button>
          <button type="button" className="q2-player-who" onClick={() => setSettingsOpen("listen")} aria-label={`${reciter.name}: القارئ ومؤقت النوم ومتابعة السور`}>
            <b>
              {sleepLabel ? <Moon size={12} className="q2-who-moon" aria-hidden="true" /> : null}
              {reciter.name}
            </b>
            <span aria-live="polite">
              {playerStatus}
            </span>
          </button>
          <button type="button" className="q2-icon-btn q2-press" onClick={() => player.step(-1)} disabled={!canPlay} aria-label="الآية السابقة">
            <ChevronRight size={20} aria-hidden="true" />
          </button>
          <button type="button" className="q2-icon-btn q2-press" onClick={() => player.step(1)} disabled={!canPlay} aria-label="الآية التالية">
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="q2-icon-btn q2-press"
            onClick={() => (player.view.loop ? player.stopLoop() : player.setRepeat(REPEATS[(REPEATS.indexOf(repeat) + 1) % REPEATS.length]!.mode))}
            aria-label={player.view.loop ? `أوقف تكرار ${loopText(player.view.loop)}` : repeat.label}
            title={player.view.loop ? "أوقف التكرار" : repeat.label}
            style={player.view.repeat || player.view.loop ? { color: "var(--q2-green)", background: "var(--q2-green-soft)" } : undefined}
          >
            <Repeat size={18} aria-hidden="true" />
            {player.view.repeat === 3 ? <span style={{ position: "absolute", fontSize: 9, fontWeight: 800, marginTop: 22 }}>٣</span> : null}
          </button>
          <button
            type="button"
            className="q2-chip q2-press"
            style={{ minHeight: 34, padding: "0 10px" }}
            onClick={() => player.setRate(RATES[(RATES.indexOf(player.view.rate) + 1) % RATES.length]!)}
            aria-label="سرعة التلاوة"
          >
            {arDigits(player.view.rate)}×
          </button>
        </div>
      </div>

      <Q2Sheet open={Boolean(picked && pickedWord)} onClose={() => setPicked(null)} label="الكلمة">
        {picked && pickedWord ? (
          <WordLens
            s={s}
            a={picked.a}
            w={picked.w}
            text={pickedWord.text}
            surahName={`سورة ${info.name}`}
            meaning={wordLang && wbw.data?.[picked.a - 1]?.[picked.w - 1] ? { text: wbw.data[picked.a - 1]![picked.w - 1]!, lang: wordLang } : undefined}
            canHear={canPlay}
            onHear={() => {
              if (!player.playWord(picked.a, picked.w)) toast("لا توقيت لهذه الكلمة عند هذا القارئ");
            }}
          />
        ) : null}
      </Q2Sheet>

      <Q2Sheet open={Boolean(openAyah)} onClose={() => setAyahOpen(null)} label="الآية">
        {openAyah ? (
          <AyahSheet
            initialTab={askFirst ? "ask" : undefined}
            s={s}
            a={openAyah.a}
            text={ayahText(openAyah)}
            surahName={`سورة ${info.name}`}
            page={pages[openAyah.a - 1]!}
            inHifz={Boolean(hifz[pages[openAyah.a - 1]!])}
            canPlay={canPlay}
            onPlay={() => {
              player.playFrom(openAyah.a);
              setAyahOpen(null);
            }}
            onLastRead={() => {
              setLastRead(s, openAyah.a);
              toast.success(`حُفظ موضعك: الآية ${arDigits(openAyah.a)}`);
            }}
            onHifz={() => {
              const page = pages[openAyah.a - 1]!;
              if (hifz[page]) {
                navigate(`/quran/hifz?page=${page}`);
                return;
              }
              learnPage(page);
              toast.success(`أُضيفت الصفحة ${arDigits(page)} إلى حفظك`);
            }}
          />
        ) : null}
      </Q2Sheet>

      <Q2Sheet open={settingsOpen != null} onClose={() => setSettingsOpen(null)} label={settingsOpen === "listen" ? "الاستماع" : "إعدادات القراءة"}>
        {settingsOpen === "listen" ? (
          <>
            {listenSection}
            {reciterSection}
            {readingSections}
          </>
        ) : (
          <>
            {readingSections}
            {listenSection}
            {reciterSection}
          </>
        )}
      </Q2Sheet>
    </div>
  );
}
