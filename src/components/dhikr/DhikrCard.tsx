import * as React from "react";
import { countHaptic } from "@/lib/haptics";
import { pressWithoutFocus } from "@/lib/pressWithoutFocus";
import { shareText } from "@/lib/shareTargets";
import { celebrate, preloadCelebration } from "@/lib/celebrate";
import { BookOpen, CheckCircle2, Copy, ExternalLink, Heart, ImageDown, Minus, MoreHorizontal, RotateCcw, Share2, ZoomIn, ZoomOut } from "lucide-react";
import { PressMenu } from "@/components/ui/PressMenu";
import { motion } from "framer-motion";

import { cn, clamp } from "@/lib/utils";
import { formatLeadingIstiadhahBasmalah, normalizeText, stripDiacritics } from "@/lib/arabic";
import { useNoorStore } from "@/store/noorStore";
import { coerceCount, type DhikrItem } from "@/data/types";
import { IconButton } from "@/components/ui/IconButton";
import { isDailySection } from "@/lib/dailySections";
import { SharePosterModal } from "@/components/dhikr/SharePosterModal";
import { animateDhikrCountPress } from "@/lib/dhikrPressFeedback";
import { dhikrStateKey } from "@/lib/dhikrItemIdentity";

// Lazy-load heavy libraries — only imported when actually needed
// Note: GSAP removed from hot path — ring + ripple now use CSS transitions
/**
 * Every burst goes through the managed celebration canvas (see lib/celebrate),
 * which clears itself when the page is hidden. Reaching for canvas-confetti's
 * global instance directly is what left frozen particles on screen until the
 * app was relaunched.
 */
const getConfetti = async () => (opts: Record<string, unknown>) => { void celebrate([opts]); };
import toast from "react-hot-toast";
import { writeClipboard } from "@/lib/nativeUI";
import { DUR_CLOSE, DUR_OPEN, DUR_QUICK, EASE_OUT, EASE_STANDARD, SEC } from "@/lib/motion";
import { SkyText } from "@/components/icons/SkyIcon";
import { Num } from "@/components/ui/Num";
import { useAsItOpens } from "@/hooks/useOnReturn";

// D8: parse hadith grade from benefit text
function parseHadithGrade(benefit: string): { grade: string; color: string } | null {
  if (!benefit) return null;
  if (benefit.includes('متفق عليه')) return { grade: 'متفق عليه', color: 'var(--ok)' };
  if (benefit.includes('صحيح')) return { grade: 'صحيح', color: 'var(--ok)' };
  if (benefit.includes('حسن')) return { grade: 'حسن', color: '#f59e0b' };
  if (benefit.includes('ضعيف')) return { grade: 'ضعيف', color: '#ef4444' };
  return null;
}

// One card at a time shows the swipe hint (see the effect in DhikrCard).
let swipeHintClaimed = false;

type DhikrCardProps = {
  sectionId: string;
  index: number;
  item: DhikrItem;
  sectionTitle?: string;
  autoFocus?: boolean;
  totalItems?: number;
  /** Where the card stands in the list as shown (the callbacks receive it). */
  position?: number;
  onComplete?: (position: number) => void;
  /** Every tap, so the list can remember where the reader had got to. */
  onCounted?: (position: number) => void;
  focusMode?: boolean;
};

/**
 * Memoised: a tap re-renders only the card that was tapped. The list re-renders
 * on every count (its progress bar), and re-rendering every card with it made
 * each tap on a long list (346 cards) take half a second to a second to show.
 * The list passes stable callbacks for that reason.
 */
export const DhikrCard = React.memo(DhikrCardImpl);

function DhikrCardImpl(props: DhikrCardProps) {
  const { sectionId, index, item, focusMode, sectionTitle } = props;

  const itemId = item.id;
  const key = dhikrStateKey(sectionId, index, itemId);
  const prefs = useNoorStore((s) => s.prefs);
  const progress = useNoorStore((s) => Math.max(0, Number(s.progress[key]) || 0));
  const increment = useNoorStore((s) => s.increment);
  const decrement = useNoorStore((s) => s.decrement);
  const setItemCount = useNoorStore((s) => s.setItemCount);
  const resetItem = useNoorStore((s) => s.resetItem);
  const toggleFavorite = useNoorStore((s) => s.toggleFavorite);
  const fav = useNoorStore((s) => !!s.favorites[key]);

  const target = coerceCount(item.count);
  const current = clamp(progress, 0, target);
  const remaining = Math.max(0, target - current);
  const done = current >= target;
  const isDailyLockedItem = isDailySection(sectionId) && done;

  const [posterOpen, setPosterOpen] = React.useState(false);

  const cardRef = React.useRef<HTMLDivElement>(null);
  const countBtnRef = React.useRef<HTMLButtonElement>(null);
  const ringRef = React.useRef<SVGCircleElement>(null);
  const swipeRef = React.useRef({ x: 0, y: 0, active: false });
  // Throttle per-tap theme confetti (only every Nth tap on mobile)
  const tapCountRef = React.useRef(0);
  const [swipeHint, setSwipeHint] = React.useState(false);
  const [isLongPressing, setIsLongPressing] = React.useState(false);
  // A long press (or a right click) opens the iOS-style menu: copy, share, favourite.
  const [menuOpen, setMenuOpen] = React.useState(false);
  const closeMenu = React.useCallback(() => setMenuOpen(false), []);
  const longPressTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = React.useRef(true);
  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    };
  }, []);
  const [confirmItemReset, setConfirmItemReset] = React.useState(false);
  const [actionsOpen, setActionsOpen] = React.useState(false);
  // D5: per-card local font scale
  const [localFontScale, setLocalFontScale] = React.useState(1.0);
  const milestonesHit = React.useRef<Set<number>>(new Set([
    ...(current >= target * 0.25 ? [0.25] : []),
    ...(current >= target * 0.5 ? [0.5] : []),
    ...(current >= target * 0.75 ? [0.75] : []),
  ]));

  // Milestone celebrations at 25%, 50%, 75%
  React.useEffect(() => {
    if (!target || done) return;
    const pct = current / target;
    const milestones: Array<[number, string, string]> = [
      [0.25, "ربع الطريق 🌟", "⭐"],
      [0.5,  "نصف الطريق ✨", "✨"],
      [0.75, "ثلاثة أرباع الطريق 🔥", "🔥"],
    ];
    for (const [m, label, icon] of milestones) {
      if (pct >= m && !milestonesHit.current.has(m)) {
        milestonesHit.current.add(m);
        toast(label, { icon, duration: 2000 });
      }
    }
  }, [current, target, done]);

  // Swipe-to-count gesture handler
  const onSwipeTouchStart = (e: React.TouchEvent) => {
    // The menu opens on any card; the count swipe only on one still to finish.
    swipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, active: !(done || isDailyLockedItem) };
    // Start long-press timer for copy
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    setIsLongPressing(true);
    longPressTimerRef.current = setTimeout(() => {
      if (!mountedRef.current) return;
      setIsLongPressing(false);
      swipeRef.current.active = false;
      setMenuOpen(true);
    }, 600);
  };
  const onSwipeTouchEnd = (e: React.TouchEvent) => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    setIsLongPressing(false);
    if (!swipeRef.current.active || done || isDailyLockedItem) return;
    swipeRef.current.active = false;
    const dx = e.changedTouches[0].clientX - swipeRef.current.x;
    const dy = e.changedTouches[0].clientY - swipeRef.current.y;
    if (Math.abs(dx) > 80 && Math.abs(dy) < 50) {
      if (dx > 0) {
        // De7: Right swipe → complete all remaining (single mutation)
        if (current < target) {
          setItemCount({ sectionId, index, count: target, itemId });
          countHaptic(prefs, target, current, target);
          props.onCounted?.(props.position ?? props.index);
          if (prefs.autoAdvanceDhikr && props.onComplete) {
            setTimeout(() => { if (mountedRef.current) props.onComplete?.(props.position ?? props.index); }, 184);
          }
        }
        toast.success("✓ تم إتمام الذكر", { duration: 1500 });
        if (cardRef.current) {
          const el = cardRef.current;
          el.style.transition = "transform 0.12s";
          el.style.transform = "translateX(10px)";
          setTimeout(() => { el.style.transform = ""; el.style.transition = ""; }, 180);
        }
      } else {
        // De7: Left swipe → toggle favorite
        toggleFavorite(sectionId, index, itemId);
        toast(fav ? "💔 أُزيل من المفضلة" : "❤️ أُضيف إلى المفضلة", { duration: 1500 });
        if (cardRef.current) {
          const el = cardRef.current;
          el.style.transition = "transform 0.12s";
          el.style.transform = "translateX(-10px)";
          setTimeout(() => { el.style.transform = ""; el.style.transition = ""; }, 180);
        }
      }
    } else if (Math.abs(dx) > 55 && Math.abs(dy) < 45) {
      // Shorter swipe → regular count
      onCount();
      if (cardRef.current) {
        const el = cardRef.current;
        el.style.transition = "transform 0.12s";
        el.style.transform = dx > 0 ? "translateX(6px)" : "translateX(-6px)";
        setTimeout(() => { el.style.transform = ""; el.style.transition = ""; }, 160);
      }
    }
  };

  // Show the swipe hint once, on one card. Every card used to schedule it, so
  // a first visit showed it on the whole list at the same moment.
  React.useEffect(() => {
    if (done || swipeHintClaimed) return;
    const key = "noor_swipe_hint_shown";
    let seen = true;
    try { seen = Boolean(localStorage.getItem(key)); } catch { /* storage blocked: skip the hint */ }
    if (seen) return;
    swipeHintClaimed = true;
    const t1 = setTimeout(() => setSwipeHint(true), 1200);
    const t2 = setTimeout(() => {
      setSwipeHint(false);
      try { localStorage.setItem(key, "1"); } catch { /* ignore */ }
    }, 4000);
    return () => { clearTimeout(t1); clearTimeout(t2); swipeHintClaimed = false; };
  }, [done]);

  // Pre-warm the confetti while the page is quiet, so the first celebration is instant
  React.useEffect(() => {
    const tid = window.setTimeout(preloadCelebration, 2000);
    return () => clearTimeout(tid);
  }, []);

  // Celebrate when this dhikr is finished now — not when a card that was
  // already finished appears (opening a section used to throw confetti).
  // The time of the last celebration is read when needed, not watched: every
  // card watching it redrew the whole list on each finished dhikr.
  const wasDone = React.useRef(done);
  React.useEffect(() => {
    const finishedNow = done && !wasDone.current;
    wasDone.current = done;
    if (!finishedNow) return;
    const now = Date.now();
    const { lastCelebrationAt, setLastCelebrationAt } = useNoorStore.getState();
    if (now - lastCelebrationAt < 2500) return;
    setLastCelebrationAt(now);

    // A fuller, more rewarding burst — denser and wider than before, plus two
    // angled side-jets so it reads as a real celebration rather than a puff.
    // Density is bought with *brevity*, not longevity: high gravity + a short
    // tick budget mean the particles fall and clear fast, so they never hang
    // mid-screen competing with the auto-advance scroll for the main thread
    // (the freeze the owner saw on Android — desktop browsers never showed it).
    getConfetti().then((c) => {
      c({
        particleCount: 85,
        spread: 100,
        startVelocity: 34,
        scalar: 0.95,
        gravity: 1.25,
        ticks: 150,
        origin: { y: 0.9 },
        disableForReducedMotion: true,
      });
      // Side jets, staggered so the peak particle load never lands in one frame.
      setTimeout(() => {
        c({ particleCount: 26, angle: 60, spread: 60, startVelocity: 38, scalar: 0.9, gravity: 1.3, ticks: 140, origin: { x: 0, y: 0.95 }, disableForReducedMotion: true });
        c({ particleCount: 26, angle: 120, spread: 60, startVelocity: 38, scalar: 0.9, gravity: 1.3, ticks: 140, origin: { x: 1, y: 0.95 }, disableForReducedMotion: true });
      }, 110);
    });
  }, [done]);

  // Auto-scroll / highlight when focused from search
  useAsItOpens(() => {
    if (!props.autoFocus || !cardRef.current) return;
    cardRef.current.scrollIntoView({ block: "center", behavior: "smooth" });
    const el = cardRef.current;
    el.classList.add("card-search-focus");
    el.addEventListener("animationend", () => el.classList.remove("card-search-focus"), { once: true });
  }, [props.autoFocus]);

  const displayText = React.useMemo(() => {
    const t = normalizeText(item.text);
    const base = prefs.stripDiacritics ? stripDiacritics(t) : t;
    return formatLeadingIstiadhahBasmalah(base);
  }, [item.text, prefs.stripDiacritics]);
  const sourceUrl = typeof item.source_url === "string" && item.source_url.trim().length > 0 ? item.source_url.trim() : "";
  const sourceLabel = (item.source_label || item.source || (sourceUrl ? "فتح المصدر" : "")).trim();

  const onCount = () => {
    // Capture the value BEFORE incrementing: increment() caps at the target and
    // returns the unchanged number once you are there, so `next === target`
    // alone is true on every extra tap of an already-finished dhikr. That made
    // auto-advance re-fire and skip ahead repeatedly. Completion has to mean
    // the transition into the target, not merely sitting at it.
    const before = progress;
    const next = increment({ sectionId, index, target, itemId });
    tapCountRef.current++;
    props.onCounted?.(props.position ?? props.index);

    // The count's vibration, the same on every counter: a tap, and three when the
    // target is reached. Nothing when a finished dhikr is tapped again.
    countHaptic(prefs, next, before, target);

    // Per-tap press feedback via the Web Animations API instead of toggling
    // a CSS class. The old class-toggle approach had two real glitches: the
    // class lived in the button's static className, so it fired once on mount
    // (the button "pulsed" as the card appeared) AND a re-render mid-tap could
    // reset className and cut the restart short. WAAPI runs imperatively,
    // independent of React's className, so it only ever fires on an actual
    // tap, restarts cleanly on rapid-fire taps, and is snappy (~276ms — the
    // old 520ms felt laggy, but 240ms overshot into "too fast", so this sits
    // 15% above that). The transform-only motion stays smooth during the
    // counter's React rerender and avoids a brief dark flash in Android WebView.
    const el = countBtnRef.current;
    animateDhikrCountPress(el, prefs.reduceMotion);
    
    // Theme-Specific Particles — throttled to every 6th tap to stay smooth on mobile
    if (tapCountRef.current % 6 === 0) {
      if (prefs.theme === "roses") {
        getConfetti().then((c) => c({
          particleCount: 6,
          spread: 40,
          startVelocity: 14,
          scalar: 0.7,
          colors: ['#fb7185', '#f43f5e', '#ffe4e6'],
          origin: { y: 0.8 },
          ticks: 70,
          gravity: 0.5,
        }));
      } else if (prefs.theme === "bees") {
        getConfetti().then((c) => c({
          particleCount: 4,
          spread: 55,
          startVelocity: 18,
          scalar: 0.6,
          colors: ['#fbbf24', '#f59e0b', '#000000'],
          shapes: ['circle'],
          origin: { y: 0.8 },
          gravity: 0.8
        }));
      }
    }

    // Completion confetti
    if (next === target && before < target) {
      // Auto-advance after a short delay
      if (prefs.autoAdvanceDhikr && props.onComplete) {
        // Hand-off to the next dhikr: the old 480ms felt like a lag, but
        // 160ms overshot into "too fast to register" — 184ms (15% slower)
        // lets the completion haptic/checkmark land without making the user
        // wait, and gives the celebration a beat to start before the scroll.
        setTimeout(() => { if (mountedRef.current) props.onComplete?.(props.position ?? props.index); }, 184);
      }
    }
  };

  const doCopy = async (silent = false) => {
    try {
      await writeClipboard(displayText);
    } catch {
      if (!silent) {
        // Explicit copy actions stay quiet by default per UX request.
      }
    }
  };

  const doShareText = async () => {
    // shareText handles the native sheet, the web sheet, and a clipboard
    // fallback, so the old if/else around navigator.share is gone.
    const r = await shareText(displayText);
    if (r === "downloaded") toast.success("تم النسخ");
    else if (r === "failed") await doCopy(true);
  };

  const doShareImage = () => {
    setPosterOpen(true);
  };

  const radius = 22;
  const circumference = 2 * Math.PI * radius;

  return (
    <motion.div
      ref={cardRef}
      onMouseDown={pressWithoutFocus}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: SEC.quick }}
      className={cn(
        "dhikr-list-card glass-strong rounded-3xl border border-(--stroke) overflow-hidden glass-hover",
        // The first ones are on the screen from the start: held at a guessed height for a frame, they pushed the rest down.
        (props.position ?? index) > 2 && "cv-auto",
        done && "border-ok-25"
      )}
    >
      <div className="dhikr-card-stars absolute inset-0 pointer-events-none" />
      <div className="p-4 md:p-5">
        {/* Header */}
        <div className="flex flex-nowrap items-start justify-between gap-3">
          {!focusMode && (
          <div className="flex min-w-0 items-center gap-1">
            {/* Toggle button — always visible */}
            <IconButton
              aria-label={actionsOpen ? "إخفاء الأدوات" : "إظهار الأدوات"}
              aria-expanded={actionsOpen}
              onClick={() => setActionsOpen((v) => !v)}
              className={cn(actionsOpen && "bg-accent-14 border-accent-24")}
            >
              <MoreHorizontal size={15} aria-hidden="true" className="opacity-70" />
            </IconButton>

            {/* Share as photo sits OUTSIDE the panel, beside the dots — it is
                used as often as share-as-text and should not cost an extra
                tap to reach. */}
            <IconButton aria-label="مشاركة كصورة" onClick={doShareImage}>
              <ImageDown size={15} aria-hidden="true" className="opacity-70" />
            </IconButton>

            {/* Sliding actions panel */}
            <div
              className="no-scrollbar"
              style={{
                maxWidth: actionsOpen ? "min(280px, calc(100vw - 168px))" : "0px",
                minWidth: 0,
                overflowX: actionsOpen ? "auto" : "hidden",
                overflowY: "hidden",
                transition: `max-width ${DUR_OPEN}ms ${EASE_STANDARD}, opacity ${DUR_QUICK}ms ease`,
                opacity: actionsOpen ? 1 : 0,
                flexShrink: 1,
              }}
              aria-hidden={!actionsOpen}
            >
              <div className="flex flex-nowrap items-center gap-1 pr-1">
                <IconButton aria-label="نسخ الذكر" onClick={() => { void doCopy(); }} tabIndex={actionsOpen ? 0 : -1}>
                  <Copy size={16} aria-hidden="true" className="opacity-80" />
                </IconButton>

                <IconButton aria-label="مشاركة النص" onClick={doShareText} tabIndex={actionsOpen ? 0 : -1}>
                  <Share2 size={16} aria-hidden="true" className="opacity-80" />
                </IconButton>

                {/* D5: per-card font scale */}
                <IconButton
                  aria-label="تصغير الخط"
                  tabIndex={actionsOpen ? 0 : -1}
                  onClick={() => setLocalFontScale((s) => Math.max(0.65, +(s - 0.15).toFixed(2)))}
                  className={cn(localFontScale <= 0.65 && "opacity-30 pointer-events-none")}
                >
                  <ZoomOut size={14} aria-hidden="true" className="opacity-80" />
                </IconButton>
                <IconButton
                  aria-label="تكبير الخط"
                  tabIndex={actionsOpen ? 0 : -1}
                  onClick={() => setLocalFontScale((s) => Math.min(2.1, +(s + 0.15).toFixed(2)))}
                  className={cn(localFontScale >= 2.1 && "opacity-30 pointer-events-none")}
                >
                  <ZoomIn size={14} aria-hidden="true" className="opacity-80" />
                </IconButton>

                <IconButton
                  aria-label="مفضلة"
                  aria-pressed={fav}
                  tabIndex={actionsOpen ? 0 : -1}
                  onClick={() => toggleFavorite(sectionId, index, itemId)}
                  className={cn(fav && "bg-accent-14 border-accent-24")}
                >
                  <Heart size={16} aria-hidden="true" className={cn(fav ? "text-(--accent)" : "opacity-80")} />
                </IconButton>
                {sourceUrl ? (
                  <IconButton aria-label="فتح المصدر" tabIndex={actionsOpen ? 0 : -1} onClick={() => window.open(sourceUrl, "_blank", "noopener,noreferrer")}>
                    <ExternalLink size={16} aria-hidden="true" className="opacity-80" />
                  </IconButton>
                ) : null}
              </div>
            </div>
          </div>
          )}
          <div className="flex flex-col items-end gap-1.5 self-center shrink-0">
            {item.minimal ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-ok-25 bg-ok-10 px-2 py-1 text-[10px] font-semibold text-(--ok)">
                <BookOpen size={11} aria-hidden="true" />
                أقل القليل
              </span>
            ) : null}
            {props.totalItems != null && (
              <div className="text-xs tabular-nums opacity-35 leading-tight text-end">
                <Num>{[index + 1, "/", props.totalItems]}</Num>
              </div>
            )}
          </div>
        </div>

        {sourceLabel && !sourceUrl ? (
          <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-(--stroke) bg-(--card) px-3 py-1.5 text-[11px] opacity-65">
            <BookOpen size={12} aria-hidden="true" />
            <span>{sourceLabel}</span>
          </div>
        ) : null}
        {sourceLabel && sourceUrl ? (
          <button type="button"
            onClick={() => window.open(sourceUrl, "_blank", "noopener,noreferrer")}
            className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-accent-20 bg-accent-10 px-3 py-1.5 text-[11px] font-semibold text-(--accent) transition hover:bg-accent-14"
          >
            <ExternalLink size={12} aria-hidden="true" />
            <span>{sourceLabel}</span>
          </button>
        ) : null}

        {/* Text + swipe zone */}
        <div
          className={cn("mt-4 arabic-text dhikr-flow select-none relative", isLongPressing && "long-press-active")}
          style={{ fontSize: `${prefs.fontScale * localFontScale}rem`, lineHeight: prefs.lineHeight }}
          onTouchStart={onSwipeTouchStart}
          onTouchMove={(e) => {
            // Moving (a scroll, a swipe) is not a long press.
            const t = e.touches[0];
            if (!t || !longPressTimerRef.current) return;
            if (Math.abs(t.clientX - swipeRef.current.x) > 10 || Math.abs(t.clientY - swipeRef.current.y) > 10) {
              clearTimeout(longPressTimerRef.current);
              longPressTimerRef.current = null;
              setIsLongPressing(false);
            }
          }}
          onTouchEnd={onSwipeTouchEnd}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenuOpen(true);
          }}
        >
          {displayText}
          {swipeHint && !done && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="rounded-2xl border border-(--stroke) px-4 py-2 text-sm text-(--fg) flex items-center gap-2 swipe-hint-anim" style={{ background: "color-mix(in srgb, var(--bg) 90%, transparent)" }}>
                <span className="text-lg">←</span>
                <span>اسحب للعدّ</span>
                <span className="text-lg">→</span>
              </div>
            </div>
          )}
        </div>

        {/* Counter (under text) */}
        <div className="mt-4 glass no-frost rounded-2xl p-3 border border-(--stroke) relative overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 relative">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 relative grid place-items-center shrink-0">
                <svg width="100%" height="100%" viewBox="0 0 48 48" aria-hidden="true">
                  <circle
                    cx="24"
                    cy="24"
                    r={radius}
                    stroke="var(--stroke)"
                    strokeWidth="3"
                    fill="none"
                  />
                  <circle
                    ref={ringRef}
                    cx="24"
                    cy="24"
                    r={radius}
                    strokeWidth="3"
                    fill="none"
                    strokeLinecap="round"
                    style={{
                      strokeDasharray: circumference,
                      strokeDashoffset: circumference - (current / target) * circumference,
                      stroke: done ? "var(--ok)" : "var(--accent)",
                      transition: `stroke-dashoffset ${DUR_CLOSE}ms ${EASE_OUT}, stroke ${DUR_CLOSE}ms ease`,
                    }}
                    className="progress-ring-circle"
                  />
                </svg>
                <div className="absolute inset-0 grid place-items-center" aria-live="polite" aria-atomic="true">
                  {done ? (
                    <CheckCircle2 size={18} className="text-(--ok)" />
                  ) : (
                    <span className="text-sm font-semibold tabular-nums"><Num>{remaining}</Num></span>
                  )}
                </div>
              </div>

              <div className="min-w-0">
                <div className="text-xs opacity-65">
                  {done ? "مكتمل" : "المتبقي"}
                </div>
                <div className="text-sm font-semibold tabular-nums">
                  <Num>{[current, "/", target]}</Num>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <IconButton
                aria-label="تراجع خطوة"
                onClick={() => {
                  if (isDailyLockedItem) return;
                  decrement({ sectionId, index, target, itemId });
                }}
                className={cn((current <= 0 || isDailyLockedItem) && "opacity-40 pointer-events-none")}
              >
                <Minus size={18} aria-hidden="true" className="opacity-80" />
              </IconButton>

              {confirmItemReset ? (
                <>
                  <button type="button"
                    className="shrink-0 whitespace-nowrap text-[11px] px-2.5 rounded-xl bg-danger-15 border border-danger-30 text-(--danger) min-h-[44px] transition active:scale-[.97]"
                    onClick={() => { resetItem(sectionId, index, target, itemId); setConfirmItemReset(false); }}
                  >
                    تأكيد
                  </button>
                  <button type="button"
                    className="shrink-0 whitespace-nowrap text-[11px] px-2.5 rounded-xl bg-(--card) border border-(--stroke) min-h-[44px] transition active:scale-[.97]"
                    onClick={() => setConfirmItemReset(false)}
                  >
                    إلغاء
                  </button>
                </>
              ) : (
                <IconButton
                  aria-label="إعادة العد"
                  onClick={() => {
                    setConfirmItemReset(true);
                  }}
                >
                  <RotateCcw size={16} aria-hidden="true" className="opacity-70" />
                </IconButton>
              )}
            </div>
          </div>

          <div
            className="mt-3 h-2 rounded-full bg-(--card) overflow-hidden border border-(--stroke)"
            role="progressbar"
            aria-valuenow={current}
            aria-valuemin={0}
            aria-valuemax={target || 1}
            aria-label={`التقدم: ${current} من ${target}`}
          >
            <div
              className={cn("h-full transition-[width] duration-(--dur-open)", done ? "progress-ok" : "progress-accent")}
              style={{ width: `${Math.round((target ? current / target : 0) * 100)}%` }}
            />
          </div>
        </div>

        {/* Counter Button — placed before benefit so it's visible without scrolling */}
        <div className="mt-4 flex items-center justify-between gap-3">
          <button type="button"
            ref={countBtnRef}
            className={cn(
              "flex-1 rounded-3xl px-4 py-5 text-base font-bold border select-none text-(--on-accent)",
              done
                ? "bg-(--ok) border-transparent shadow-[0_0_18px_color-mix(in_srgb,var(--ok)_30%,transparent)]"
                : "bg-(--accent) border-transparent hover:brightness-[1.04] shadow-[0_4px_20px_color-mix(in_srgb,var(--accent)_25%,transparent)]",
              isDailyLockedItem && "opacity-60 pointer-events-none"
            )}
            style={{ color: "var(--on-accent, #000000)" }}
            onClick={() => {
              if (isDailyLockedItem) return;
              onCount();
            }}
            aria-label={done ? "اكتمل الذكر" : `اضغط للعدّ — متبقي ${remaining}`}
          >
            {done
              ? <SkyText>اكتملت ✨</SkyText>
              : remaining === 1
                ? "الأخيرة، اضغط"
                : remaining > 0
                  ? <Num>{`اضغط للعدّ، ${remaining}`}</Num>
                  : "اضغط للعدّ"}
          </button>
        </div>

        {/* Benefit — D8: grade badge. Keep it under the dhikr and counter. */}
        {!focusMode && prefs.showBenefits && item.benefit && item.benefit.trim().length > 0 ? (
          <div className="mt-4 rounded-2xl bg-accent-8 border border-accent-15 p-3 text-sm leading-7">
            <div className="text-xs font-semibold opacity-55 mb-1.5 flex items-center gap-1.5 flex-wrap">
              <span className="text-(--accent) opacity-80">✦</span>
              <span>الفضل / المصدر</span>
              {(() => { const g = parseHadithGrade(item.benefit ?? ''); return g ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border" style={{ color: g.color, borderColor: `${g.color}44`, background: `${g.color}18` }}>{g.grade}</span>
              ) : null; })()}
            </div>
            <div className="opacity-85">{item.benefit}</div>
          </div>
        ) : null}
      </div>

      {posterOpen && (
        <SharePosterModal
          text={displayText}
          sectionTitle={sectionTitle}
          count={target}
          onClose={() => setPosterOpen(false)}
        />
      )}
      <PressMenu
        open={menuOpen}
        onClose={closeMenu}
        label="خيارات الذكر"
        preview={<div className="arabic-text dhikr-flow text-[17px] leading-9">{displayText}</div>}
        actions={[
          { key: "copy", label: "نسخ", icon: <Copy size={17} aria-hidden="true" />, onClick: () => { void doCopy(); toast.success("نُسخ الذكر", { duration: 1400 }); } },
          { key: "share", label: "مشاركة", icon: <Share2 size={17} aria-hidden="true" />, onClick: () => { void doShareText(); } },
          { key: "image", label: "مشاركة كصورة", icon: <ImageDown size={17} aria-hidden="true" />, onClick: doShareImage },
          { key: "fav", label: fav ? "إزالة من المفضلة" : "إضافة إلى المفضلة", icon: <Heart size={17} aria-hidden="true" className={fav ? "fill-current" : undefined} />, onClick: () => toggleFavorite(sectionId, index, itemId) },
        ]}
      />
    </motion.div>
  );
}
