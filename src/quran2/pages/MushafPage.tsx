/**
 * «القرآن الكريم» — the printed page: «مصحف المدينة», the Madani mushaf's 604 pages,
 * 15 lines each, in the King Fahd Complex's own page fonts (reader/MadinaPageView).
 * Two pages side by side on a wide screen held sideways, as in an open mushaf.
 *
 * The pages lie side by side as in a book: the next page waits on the left, the
 * one before on the right, already drawn. Drag the page and it follows the finger
 * (stop halfway and both are seen); let go past a quarter, or with a flick, and it
 * turns. The page fonts come with the iPhone and Android apps; the pages around
 * the one open are prepared ahead, so a page is never waited for.
 *
 * Touch an ayah: it is lit, and a small bar offers your colours, a bookmark, a
 * copy and its tafsir, with the page still in view. Listen, and the ayah being
 * recited is lit.
 */
import * as React from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-hot-toast";
import { ArrowRight, Bookmark, BookmarkCheck, BookOpen, Check, ChevronLeft, ChevronRight, Copy, Palette, Pause, Play, X } from "lucide-react";
import { loadMadinaPage, madinaFont, type MadinaFontKind, type MadinaPage } from "../data/madina";
import { useQuranLook } from "../look";
import { QuranPrint } from "../components/QuranPrint";
import { MadinaPageView } from "../reader/MadinaPageView";
import { juzName } from "../data/divisions";
import { pageAyahs, type PageAyah } from "../data/pages";
import { usePageAudio } from "../hifz/usePageAudio";
import { Q2_RECITERS } from "../data/timings";
import { Q2Sheet, Q2Error, Q2Loading } from "../components/ui";
import { AyahSheet } from "../reader/AyahSheet";
import { learnPage } from "../hifz/actions";
import { ayahText, type Q2Text } from "../data/text";
import { dayKey, useQ2Meta, useQ2Text } from "../hooks";
import { markKey, Q2_MARK_COLORS, Q2_MARK_COLOR_NAMES, useQ2Store, type Q2MarkColor, type Q2NightTone } from "../store";
import { juzOf, pageOf, pageRange, refFromIndex, type Q2Meta } from "../data/meta";
import { arDigits } from "../data/arabic";
import { countAyahsRead } from "../bridge";
import { useThemeColorOverride } from "@/hooks/useApplyTheme";
import { useKeepScreenAwake } from "@/hooks/useKeepScreenAwake";

const forever = { staleTime: Infinity, gcTime: Infinity, retry: 1 } as const;

/** The page's colour: the day's paper, the mushaf's night green, or black. */
type PageTone = "light" | Q2NightTone;
const PAPER: Record<PageTone, { paper: string; ink: string; name: string }> = {
  light: { paper: "#f8f3e8", ink: "#100f0c", name: "فاتح" },
  green: { paper: "#0d1713", ink: "#ece3cc", name: "أخضر" },
  black: { paper: "#000000", ink: "#ebe6da", name: "أسود" },
};

/** Space between two pages while one is turned. */
const GAP = 28;
/** How far (of the page's width) a page is dragged before it turns, and how fast a flick turns it (px/ms). */
const TURN_AT = 0.22;
const FLICK = 0.45;

/** The surah that begins on the page after this one, and the line its first word is on. */
function nextStart(after: MadinaPage | undefined): { s: number; line: number } | null {
  const first = after?.glyphs[0];
  if (!first || first.a !== 1) return null;
  const word = after.glyphs.find((g) => g.s === first.s && g.a === 1 && g.n === 1);
  return word ? { s: first.s, line: word.line } : null;
}

/**
 * One place on the strip of pages: a page (or two, side by side). Its layout and
 * font are read here; until they are, the paper is shown blank (it is never long:
 * the pages around are prepared ahead). Without the page's own font (a website
 * offline, a page never opened) the words are written on the same lines.
 */
const PageSlot = React.memo(function PageSlot({ pages, meta, text, fontKind, tone, current, selected, colors, onAyah }: {
  pages: number[];
  meta: Q2Meta;
  text: Q2Text;
  fontKind: MadinaFontKind;
  tone: Q2NightTone;
  current: string | null;
  selected: string | null;
  colors: Record<string, Q2MarkColor | undefined>;
  onAyah: (s: number, a: number) => void;
}) {
  const wordCount = React.useCallback((s: number, a: number) => text.surahs[s - 1]?.ayahs[a - 1]?.words.length, [text]);
  const words = React.useCallback((s: number, a: number, n: number) => {
    const w = text.surahs[s - 1]?.ayahs[a - 1]?.words[n - 1];
    // A pause mark sits on its word, as printed (after a space it would stand on a dotted circle).
    return w ? `${w.text}${w.after?.replace(/\s+/g, "") ?? ""}` : undefined;
  }, [text]);
  const layouts = useQueries({
    queries: pages.map((p) => ({ queryKey: ["q2", "madina", p], queryFn: () => loadMadinaPage(p, wordCount), ...forever })),
  });
  const last = pages[pages.length - 1]!;
  const after = useQuery({ queryKey: ["q2", "madina", last + 1], queryFn: () => loadMadinaPage(last + 1, wordCount), enabled: last < 604, ...forever });
  const fonts = useQueries({
    queries: pages.map((p) => ({ queryKey: ["q2", "madina-font", p, fontKind], queryFn: () => madinaFont(p, fontKind), ...forever })),
  });
  // The tajweed colours not on the device and no connection: the plain page (it comes with the app).
  const plain = useQueries({
    queries: pages.map((p, i) => ({
      queryKey: ["q2", "madina-font", p, "plain"],
      queryFn: () => madinaFont(p, "plain"),
      enabled: fontKind !== "plain" && Boolean(fonts[i]?.isError),
      ...forever,
    })),
  });
  return (
    <div className={`q2-spread${pages.length > 1 ? " is-two" : ""}`}>
      {pages.map((p, i) => {
        const layout = layouts[i]!;
        if (layout.isError) {
          return (
            <div key={p} className="q2-madina is-blank">
              <Q2Error label="تعذّر فتح هذه الصفحة." onRetry={() => void layout.refetch()} />
            </div>
          );
        }
        const font = fonts[i]!;
        const fallback = plain[i]!;
        const family = font.data ?? fallback.data ?? null;
        const noFont = fontKind === "plain" ? font.isError : font.isError && fallback.isError;
        if (!layout.data || (!family && !noFont)) {
          return (
            <div key={p} className="q2-madina is-blank" aria-busy="true">
              <span className="q2-mwait" aria-hidden="true" />
            </div>
          );
        }
        const nextData = i + 1 < pages.length ? layouts[i + 1]!.data : after.data;
        return (
          <MadinaPageView
            key={p}
            page={p}
            meta={meta}
            data={layout.data}
            family={family}
            words={family ? undefined : words}
            next={nextStart(nextData)}
            current={current}
            selected={selected}
            colors={colors}
            tone={tone}
            onAyah={onAyah}
            side={pages.length > 1 ? (i === 0 ? "right" : "left") : undefined}
          />
        );
      })}
    </div>
  );
});

export default function Q2MushafPage() {
  const navigate = useNavigate();
  const params = useParams();
  const queryClient = useQueryClient();
  const text = useQ2Text();
  const meta = useQ2Meta();
  const setLastRead = useQ2Store((s) => s.setLastRead);
  const markRead = useQ2Store((s) => s.markRead);
  const lastRead = useQ2Store((s) => s.lastRead);
  const tajweed = useQ2Store((s) => s.prefs.tajweed);
  const nightTone = useQ2Store((s) => s.prefs.nightTone ?? "green");
  const marks = useQ2Store((s) => s.marks);
  const setMark = useQ2Store((s) => s.setMark);
  const { look, setDark } = useQuranLook();
  const dark = look === "night";
  const tone: PageTone = dark ? nightTone : "light";
  const fontKind: MadinaFontKind = tajweed ? (dark ? "tajweed-dark" : "tajweed") : "plain";
  const reciter = useQ2Store((s) => s.prefs.reciter);
  const hifz = useQ2Store((s) => s.hifz);
  const setPrefs = useQ2Store((s) => s.setPrefs);
  // The ayah touched (lit, with its bar), and its full sheet.
  const [picked, setPicked] = React.useState<{ s: number; a: number } | null>(null);
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [toneOpen, setToneOpen] = React.useState(false);

  // One colour to the very edge: the phone's bars take the page's colour.
  useThemeColorOverride(PAPER[tone].paper, 2);

  // Without a page number: the page where you stopped.
  const fallback = lastRead && meta.data ? pageOf(meta.data, lastRead.s, lastRead.a) : 1;
  const page = Math.min(604, Math.max(1, Number(params.page) || fallback));
  const [wide, setWide] = React.useState(() => typeof matchMedia !== "undefined" && matchMedia("(min-width: 900px) and (orientation: landscape)").matches);
  React.useEffect(() => {
    if (typeof matchMedia === "undefined") return;
    const mq = matchMedia("(min-width: 900px) and (orientation: landscape)");
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  // An open mushaf: the odd page on the right, the even page on the left.
  const right = wide ? (page % 2 ? page : page - 1) : page;
  const step = wide ? 2 : 1;
  const unit = React.useCallback((r: number) => (wide && r + 1 <= 604 ? [r, r + 1] : [r]), [wide]);
  const shown = React.useMemo(() => unit(right), [unit, right]);
  const nextUnit = right + step <= 604 ? right + step : null;
  const prevUnit = right - step >= 1 ? right - step : null;

  // The pages around the one open are made ready while you read it.
  const wordCount = React.useCallback((s: number, a: number) => text.data?.surahs[s - 1]?.ayahs[a - 1]?.words.length, [text.data]);
  React.useEffect(() => {
    if (!text.data) return;
    const run = () => {
      for (const k of [1, -1, 2, 3, -2]) {
        const p0 = right + k * step;
        for (const p of [p0, p0 + step - 1]) {
          if (p < 1 || p > 604) continue;
          void queryClient.prefetchQuery({ queryKey: ["q2", "madina", p], queryFn: () => loadMadinaPage(p, wordCount), ...forever });
          void queryClient.prefetchQuery({ queryKey: ["q2", "madina-font", p, fontKind], queryFn: () => madinaFont(p, fontKind), ...forever });
        }
      }
    };
    const idle = typeof window.requestIdleCallback === "function";
    const id = idle ? window.requestIdleCallback(run) : window.setTimeout(run, 120);
    return () => (idle ? window.cancelIdleCallback(id) : window.clearTimeout(id));
  }, [right, step, fontKind, text.data, wordCount, queryClient]);

  // Listening to the page(s): the ayah being recited is lit.
  const ayahsShown = React.useMemo<PageAyah[]>(() => (text.data && meta.data ? shown.flatMap((p) => pageAyahs(text.data!, meta.data!, p)) : []), [text.data, meta.data, shown]);
  // On the lock screen: the page and its first surah, in the chosen reciter's voice.
  const firstSurah = ayahsShown[0] && meta.data ? meta.data.surahs[ayahsShown[0].ayah.s - 1]?.name : undefined;
  const pageMedia = React.useMemo(
    () => ({
      title: `${firstSurah ? `سورة ${firstSurah}، ` : ""}الصفحة ${arDigits(right)}`,
      artist: Q2_RECITERS.find((r) => r.id === reciter)?.name ?? "",
    }),
    [firstSurah, right, reciter],
  );
  const audio = usePageAudio(ayahsShown, reciter, 3, true, pageMedia);
  // The screen stays on while the page is read (Settings › الشاشة): ten minutes after the last touch,
  // or for as long as the recitation plays, when nobody touches it.
  useKeepScreenAwake(true, { idleMinutes: audio.playing ? null : undefined });

  // The controls float over the page and step aside while you read: a tap
  // on the margin brings them back.
  const [chrome, setChrome] = React.useState(true);
  React.useEffect(() => {
    if (!chrome || toneOpen) return;
    const t = window.setTimeout(() => setChrome(false), 4200);
    return () => window.clearTimeout(t);
  }, [chrome, toneOpen, page]);

  // The page takes the whole screen: its size follows the screen's.
  const [stage, setStage] = React.useState<{ w: number; h: number } | null>(null);
  const observer = React.useRef<ResizeObserver | null>(null);
  const stageRef = React.useCallback((el: HTMLDivElement | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => setStage((old) => (old && old.w === el.clientWidth && old.h === el.clientHeight ? old : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    observer.current = new ResizeObserver(measure);
    observer.current.observe(el);
  }, []);
  const sheet = React.useMemo(() => {
    if (!stage) return null;
    const perW = shown.length > 1 ? (stage.w - 18) / 2 : stage.w;
    const w = Math.min(perW, stage.h * 0.7);
    const h = Math.min(stage.h, w / 0.56);
    return { w: Math.floor(w), h: Math.floor(h) };
  }, [stage, shown.length]);

  // ── The strip of pages: [next | this | before], this one in view ─────────
  const track = React.useRef<HTMLDivElement>(null);
  const span = (stage?.w ?? 0) + GAP;
  const place = React.useCallback((x: number, ms = 0) => {
    const el = track.current;
    if (!el) return;
    el.style.transition = ms ? `transform ${ms}ms cubic-bezier(0.2, 0.75, 0.25, 1)` : "none";
    el.style.transform = `translate3d(${x}px, 0, 0)`;
  }, []);
  // A new page in view (turned, chosen on the slider, or the screen resized): the strip is set straight.
  React.useLayoutEffect(() => {
    place(-span);
  }, [right, span, place]);

  const turning = React.useRef(false);
  const reduced = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const open = React.useCallback((p: number) => navigate(`/quran/page/${Math.min(604, Math.max(1, p))}`, { replace: true }), [navigate]);
  /** Turn to the next page (1, towards the left) or the one before (-1), from `from` px along the way. */
  const turn = React.useCallback(
    (dir: 1 | -1, from = 0, speed = 0) => {
      const target = dir > 0 ? nextUnit : prevUnit;
      if (!target || turning.current) return false;
      setPicked(null);
      setChrome(false);
      setToneOpen(false);
      if (reduced || !span) {
        open(target);
        return true;
      }
      turning.current = true;
      const left = Math.abs(dir * span - from);
      const ms = Math.round(Math.min(340, Math.max(150, speed > FLICK ? left / speed : (left / span) * 340)));
      place(-span + dir * span, ms);
      window.setTimeout(() => {
        turning.current = false;
        open(target);
      }, ms + 20);
      return true;
    },
    [nextUnit, prevUnit, reduced, span, place, open],
  );

  // The finger on the page.
  const drag = React.useRef<{ id: number; x: number; y: number; dx: number; axis: "x" | "y" | null; samples: Array<{ x: number; t: number }> } | null>(null);
  const moved = React.useRef(false);
  const onPointerDown = (e: React.PointerEvent) => {
    if (turning.current || (e.pointerType === "mouse" && e.button !== 0)) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, axis: null, samples: [{ x: e.clientX, t: e.timeStamp }] };
    moved.current = false;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.axis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      d.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (d.axis === "x") {
        moved.current = true;
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        track.current?.classList.add("is-dragging");
      }
    }
    if (d.axis !== "x") return;
    // Past the first or the last page the page only gives a little.
    const room = dx > 0 ? nextUnit : prevUnit;
    d.dx = room ? dx : dx * 0.25;
    d.samples.push({ x: e.clientX, t: e.timeStamp });
    if (d.samples.length > 6) d.samples.shift();
    place(-span + d.dx);
  };
  const onPointerEnd = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    track.current?.classList.remove("is-dragging");
    if (d.axis !== "x") return;
    const a = d.samples[0]!;
    const b = d.samples[d.samples.length - 1]!;
    const v = b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0;
    const dir: 1 | -1 = d.dx > 0 ? 1 : -1;
    const far = Math.abs(d.dx) > span * TURN_AT;
    const flick = Math.abs(v) > FLICK && Math.sign(v) === dir;
    if (e.type !== "pointercancel" && (far || flick) && turn(dir, d.dx, Math.abs(v))) return;
    place(-span, 240);
  };

  // Keyboard: the left arrow turns to the next page, as the mushaf opens.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (sheetOpen) return;
      if (e.key === "ArrowLeft") turn(1);
      if (e.key === "ArrowRight") turn(-1);
      if (e.key === "Escape") setPicked(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [turn, sheetOpen]);

  // Where you stopped, and the khatma: a page counts once it stayed open for
  // about the time it takes to read (a quarter second a word, 10 to 90 seconds).
  React.useEffect(() => {
    if (!meta.data || !text.data) return;
    const m = meta.data;
    const [first] = pageRange(m, shown[0]!);
    const [fs, fa] = refFromIndex(m, first);
    setLastRead(fs, fa);
    const indexes: number[] = [];
    let words = 0;
    for (const p of shown) {
      const [a, b] = pageRange(m, p);
      for (let i = a; i <= b; i++) {
        indexes.push(i);
        const [s, ay] = refFromIndex(m, i);
        words += text.data.surahs[s - 1]!.ayahs[ay - 1]!.words.length;
      }
    }
    const need = Math.min(90_000, Math.max(10_000, words * 250));
    let seen = 0;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      seen += 1000;
      if (seen >= need) {
        markRead(indexes, dayKey());
        countAyahsRead(indexes.length);
        clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [meta.data, text.data, shown, setLastRead, markRead]);

  // Your colours, as the page draws them.
  const colors = React.useMemo(() => {
    const out: Record<string, Q2MarkColor | undefined> = {};
    for (const [k, mk] of Object.entries(marks)) if (mk.color) out[k] = mk.color;
    return out;
  }, [marks]);
  // The ayah's bar stays clear of it: at the foot of the screen, or at its head for an ayah low on the page.
  const [barTop, setBarTop] = React.useState(false);
  const onAyah = React.useCallback((s: number, a: number) => {
    setChrome(false);
    setToneOpen(false);
    const glyph = document.querySelector(`.q2-mslot:not([inert]) [data-ayah="${s}:${a}"]`);
    const top = glyph?.getBoundingClientRect().top ?? 0;
    setBarTop(top > window.innerHeight * 0.55);
    setPicked((old) => (old && old.s === s && old.a === a ? null : { s, a }));
  }, []);

  if (text.isError || meta.isError) return <Q2Error label="تعذّر تحميل المصحف." />;
  if (!text.data || !meta.data) return <Q2Loading />;
  const m = meta.data;
  const t = text.data;

  const pickedMark = picked ? marks[markKey(picked.s, picked.a)] : undefined;
  const pickedName = picked ? `سورة ${m.surahs[picked.s - 1]!.name}` : "";
  const ayahSheet = (
    <Q2Sheet open={Boolean(picked) && sheetOpen} onClose={() => setSheetOpen(false)} label="الآية">
      {picked ? (
        <AyahSheet
          s={picked.s}
          a={picked.a}
          text={ayahText(t.surahs[picked.s - 1]!.ayahs[picked.a - 1]!)}
          surahName={pickedName}
          page={pageOf(m, picked.s, picked.a)}
          inHifz={Boolean(hifz[pageOf(m, picked.s, picked.a)])}
          canPlay
          onPlay={() => navigate(`/quran/read/${picked.s}?a=${picked.a}`)}
          onLastRead={() => setLastRead(picked.s, picked.a)}
          onHifz={() => learnPage(pageOf(m, picked.s, picked.a))}
        />
      ) : null}
    </Q2Sheet>
  );
  const [fs, fa] = refFromIndex(m, pageRange(m, right)[0]);
  const title = shown.length > 1 ? `الصفحتان ${arDigits(shown[0]!)} و${arDigits(shown[1]!)}` : `الصفحة ${arDigits(page)}`;
  const chooseTone = (next: PageTone) => {
    if (next === "light") setDark(false);
    else {
      if (next !== nightTone) setPrefs({ nightTone: next });
      if (!dark) setDark(true);
    }
  };
  const slots: Array<number | null> = [nextUnit, right, prevUnit];
  const style = sheet ? ({ ["--mw" as string]: `${sheet.w}px`, ["--mh" as string]: `${sheet.h}px` } as React.CSSProperties) : undefined;

  return (
    <div className={`q2-mushaf is-full${chrome ? " has-chrome" : ""}${picked ? " has-ayah" : ""}`} data-tone={tone}>
      <h1 className="q2-sr">{title}، سورة {m.surahs[fs - 1]!.name}</h1>
      <header className="q2-mchrome is-top" aria-hidden={!chrome}>
        <button type="button" className="q2-icon-btn q2-press" onClick={() => navigate(-1)} aria-label="رجوع" tabIndex={chrome ? 0 : -1}>
          <ArrowRight size={20} aria-hidden="true" />
        </button>
        <QuranPrint />
        <div className="q2-mchrome-title">
          <b>سورة {m.surahs[fs - 1]!.name}</b>
          <span>{juzName(juzOf(m, fs, fa))}، {title}</span>
        </div>
        <button
          type="button"
          className={`q2-icon-btn q2-press${toneOpen ? " is-on" : ""}`}
          aria-expanded={toneOpen}
          aria-controls="q2-tones"
          onClick={() => setToneOpen((v) => !v)}
          aria-label={`لون الصفحة: ${PAPER[tone].name}`}
          title="لون الصفحة"
          tabIndex={chrome ? 0 : -1}
        >
          <span className="q2-tone-dot" aria-hidden="true">
            <i style={{ background: PAPER[tone].paper }} />
          </span>
        </button>
        <button
          type="button"
          className={`q2-icon-btn q2-press${tajweed ? " is-on" : ""}`}
          aria-pressed={tajweed}
          onClick={() => setPrefs({ tajweed: !tajweed })}
          aria-label="ألوان أحكام التجويد"
          title="ألوان التجويد"
          tabIndex={chrome ? 0 : -1}
        >
          <Palette size={19} aria-hidden="true" />
        </button>
      </header>
      {toneOpen && chrome ? (
        <>
          <div className="q2-mcatch" onPointerDown={() => setToneOpen(false)} aria-hidden="true" />
          <div className="q2-tones" id="q2-tones" role="radiogroup" aria-label="لون الصفحة">
            {(Object.keys(PAPER) as PageTone[]).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={tone === k}
                className="q2-tone q2-press"
                onClick={() => {
                  chooseTone(k);
                  setToneOpen(false);
                }}
              >
                <span className="q2-tone-page" style={{ background: PAPER[k].paper, color: PAPER[k].ink }} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                  {tone === k ? <Check size={14} className="q2-tone-check" /> : null}
                </span>
                {PAPER[k].name}
              </button>
            ))}
          </div>
        </>
      ) : null}

      <div
        className="q2-mstage"
        ref={stageRef}
        style={style}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClickCapture={(e) => {
          // A drag is not a tap.
          if (moved.current) {
            moved.current = false;
            e.stopPropagation();
            e.preventDefault();
          }
        }}
        onClick={(e) => {
          // A tap beside the words: lets go of the ayah, or shows and hides the controls.
          if ((e.target as HTMLElement).closest(".q2-glyph")) return;
          if (picked) setPicked(null);
          else setChrome((v) => !v);
        }}
      >
        {sheet && stage ? (
          <div className="q2-mtrack" ref={track} style={{ width: 3 * stage.w + 2 * GAP, gap: GAP }}>
            {slots.map((r, i) => (
              <div key={r ?? `edge-${i}`} className="q2-mslot" style={{ width: stage.w }} inert={i !== 1} aria-hidden={i !== 1}>
                {r ? (
                  <PageSlot
                    pages={unit(r)}
                    meta={m}
                    text={t}
                    fontKind={fontKind}
                    tone={nightTone}
                    current={i === 1 ? audio.current : null}
                    selected={i === 1 && picked ? `${picked.s}:${picked.a}` : null}
                    colors={colors}
                    onAyah={onAyah}
                  />
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <footer className="q2-mchrome is-bottom" aria-hidden={!chrome}>
        <button type="button" className="q2-icon-btn q2-press" disabled={!prevUnit} onClick={() => turn(-1)} aria-label="الصفحة السابقة" tabIndex={chrome ? 0 : -1}>
          <ChevronRight size={22} aria-hidden="true" />
        </button>
        <label className="q2-mslider">
          <span className="q2-sr">انتقل إلى صفحة</span>
          <input
            type="range"
            min={1}
            max={604}
            step={1}
            value={page}
            dir="rtl"
            tabIndex={chrome ? 0 : -1}
            onChange={(e) => open(Number(e.target.value))}
            aria-valuetext={`الصفحة ${arDigits(page)}`}
          />
          <span className="q2-mslider-num">{arDigits(page)} / ٦٠٤</span>
        </label>
        <button type="button" className="q2-icon-btn q2-press" disabled={!audio.ready} onClick={audio.toggle} aria-label={audio.playing ? "أوقف التلاوة" : "استمع إلى الصفحة"} tabIndex={chrome ? 0 : -1}>
          {audio.playing ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
        </button>
        <button type="button" className="q2-icon-btn q2-press" disabled={!nextUnit} onClick={() => turn(1)} aria-label="الصفحة التالية" tabIndex={chrome ? 0 : -1}>
          <ChevronLeft size={22} aria-hidden="true" />
        </button>
      </footer>

      {picked ? (
        <div className={`q2-mayah${barTop ? " is-top" : ""}`} role="toolbar" aria-label={`${pickedName}، الآية ${arDigits(picked.a)}`}>
          <div className="q2-mayah-head">
            <b>{pickedName}</b>
            <span>الآية {arDigits(picked.a)}</span>
            <button type="button" className="q2-icon-btn q2-press" onClick={() => setPicked(null)} aria-label="إغلاق">
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <div className="q2-mayah-row">
            <span className="q2-mayah-colors" role="group" aria-label="لوّن الآية">
              {Q2_MARK_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="q2-swatch q2-press"
                  style={{ background: `var(--q2-sw-${c})` }}
                  aria-pressed={pickedMark?.color === c}
                  aria-label={`لوّنها بالـ${Q2_MARK_COLOR_NAMES[c]}`}
                  onClick={() => setMark(picked.s, picked.a, { color: pickedMark?.color === c ? undefined : c })}
                >
                  {pickedMark?.color === c ? <Check size={14} aria-hidden="true" /> : null}
                </button>
              ))}
            </span>
            <button
              type="button"
              className={`q2-icon-btn q2-press${pickedMark?.bookmark ? " is-on" : ""}`}
              aria-pressed={Boolean(pickedMark?.bookmark)}
              onClick={() => setMark(picked.s, picked.a, { bookmark: !pickedMark?.bookmark })}
              aria-label={pickedMark?.bookmark ? "عليها علامة" : "ضع عليها علامة"}
            >
              {pickedMark?.bookmark ? <BookmarkCheck size={19} aria-hidden="true" /> : <Bookmark size={19} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="q2-icon-btn q2-press"
              aria-label="انسخ الآية"
              onClick={() => {
                const quote = `﴿${ayahText(t.surahs[picked.s - 1]!.ayahs[picked.a - 1]!)}﴾ [${pickedName}: ${arDigits(picked.a)}]`;
                void navigator.clipboard?.writeText(quote).then(() => toast.success("نُسخت الآية"), () => toast.error("تعذّر النسخ"));
              }}
            >
              <Copy size={18} aria-hidden="true" />
            </button>
            <button type="button" className="q2-icon-btn q2-press q2-mayah-more" onClick={() => setSheetOpen(true)} aria-label="التفسير والمزيد">
              <BookOpen size={19} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
      {audio.playing && !chrome && !picked ? (
        <button type="button" className="q2-mplaying q2-press" onClick={audio.toggle} aria-label="أوقف التلاوة">
          <Pause size={15} aria-hidden="true" /> يُتلى
        </button>
      ) : null}
      <p className="q2-sr">مصحف المدينة، صفحةً صفحة. اسحب الصفحة لتقلّبها، والمس آية لتختارها، والمس الهامش لإظهار الأزرار.</p>
      {ayahSheet}
    </div>
  );
}
