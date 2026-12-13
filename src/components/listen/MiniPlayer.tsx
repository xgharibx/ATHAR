/**
 * The small bar of «السماع» that follows you around the app while a surah,
 * a night prayer or a tawsheeh plays. A tap, or a pull up, opens the full
 * player; × slides the bar away and stops. Moves with src/lib/motion.ts.
 */
import * as React from "react";
import { Loader2, Pause, Play, SkipForward, X } from "lucide-react";
import "@/styles/listen.css";
import { nextTrack, stopListen, toggleListen } from "@/lib/listen/player";
import { openFullPlayer, useFullPlayerOpen } from "@/lib/listen/ui";
import { useListenPlayer } from "@/lib/listen/useListen";
import { ListenEmblem } from "@/components/listen/ListenEmblem";
import { cn } from "@/lib/utils";
import { DUR_CLOSE, DUR_QUICK, FLICK, SPRING, reducedMotion } from "@/lib/motion";

const FullPlayer = React.lazy(() => import("@/components/listen/FullPlayer"));

/** How far up (px) the bar must be pulled to open the player. */
const PULL_OPEN = 36;

/** Pulled up, the bar follows a little and opens the full player. */
function usePullUp(ref: React.RefObject<HTMLElement | null>, onOpen: () => void) {
  const drag = React.useRef<{ id: number; y: number; t: number; dy: number; moving: boolean } | null>(null);
  const swallowClick = React.useRef(false);

  const settle = React.useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.transition = reducedMotion() ? "" : `transform ${DUR_QUICK}ms ${SPRING}`;
    el.style.transform = "";
    // Back to the bar's own transitions (the slide away on ×).
    window.setTimeout(() => {
      if (!drag.current) el.style.transition = "";
    }, DUR_QUICK);
  }, [ref]);

  return {
    onPointerDown(e: React.PointerEvent) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      drag.current = { id: e.pointerId, y: e.clientY, t: e.timeStamp, dy: 0, moving: false };
    },
    onPointerMove(e: React.PointerEvent) {
      const d = drag.current;
      const el = ref.current;
      if (!d || d.id !== e.pointerId || !el) return;
      d.dy = e.clientY - d.y;
      if (!d.moving) {
        if (d.dy > -6) return;
        d.moving = true;
        el.setPointerCapture?.(e.pointerId);
        el.style.transition = "none";
      }
      // A short, heavy follow: the bar hints at where it is going.
      el.style.transform = `translate3d(0, ${Math.max(-44, Math.min(0, d.dy * 0.4))}px, 0)`;
    },
    onPointerUp(e: React.PointerEvent) {
      const d = drag.current;
      drag.current = null;
      if (!d || d.id !== e.pointerId || !d.moving) return;
      swallowClick.current = true;
      window.setTimeout(() => (swallowClick.current = false), 0);
      const speed = d.dy / Math.max(1, e.timeStamp - d.t);
      settle();
      if (d.dy <= -PULL_OPEN || (speed <= -FLICK && d.dy < -12)) onOpen();
    },
    onPointerCancel() {
      drag.current = null;
      settle();
    },
    onClickCapture(e: React.MouseEvent) {
      // A pull is not a tap on what it started on.
      if (!swallowClick.current) return;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}

export function ListenMiniPlayer({ variant = "classic" }: { variant?: "classic" | "ufuq" }) {
  const p = useListenPlayer();
  const fullOpen = useFullPlayerOpen();
  const track = p.current;
  const visible = Boolean(track) && p.status !== "idle";
  const barRef = React.useRef<HTMLDivElement>(null);
  const pull = usePullUp(barRef, openFullPlayer);
  // Once opened, the full player stays mounted so it can slide away.
  const [playerMounted, setPlayerMounted] = React.useState(fullOpen);
  if (fullOpen && !playerMounted) setPlayerMounted(true);
  // × slides the bar away first, then stops.
  const [leaving, setLeaving] = React.useState(false);
  React.useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => {
      stopListen();
      setLeaving(false);
    }, reducedMotion() ? 0 : DUR_CLOSE);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  React.useEffect(() => {
    if (variant !== "classic") return;
    document.body.classList.toggle("listen-mini-open", visible);
    return () => document.body.classList.remove("listen-mini-open");
  }, [visible, variant]);

  const duration = p.durationMs || (track?.durationS ?? 0) * 1000;
  const progress = duration ? Math.min(100, (p.positionMs / duration) * 100) : 0;
  const playing = p.status === "playing" || p.status === "loading";

  return (
    <>
      {visible && track ? (
        <div
          ref={barRef}
          className={cn("ls-mini", variant === "ufuq" && "is-ufuq", leaving && "is-leaving")}
          role="region"
          aria-label="يُتلى الآن"
          {...pull}
        >
          <button type="button" className="flex items-center gap-2.5 flex-1 min-w-0" onClick={openFullPlayer} aria-label={`فتح المشغّل: ${track.title}`}>
            <ListenEmblem playing={p.status === "playing"} size={40} />
            <span className="ls-mini-text">
              <b>{track.title}</b>
              <span>{p.error ?? track.artist}</span>
            </span>
          </button>
          <button type="button" className="ls-icon-btn" aria-label={playing ? "إيقاف مؤقت" : "تشغيل"} onClick={toggleListen}>
            {p.status === "loading" ? (
              <Loader2 size={20} className="animate-spin" aria-hidden="true" />
            ) : playing ? (
              <Pause size={20} fill="currentColor" aria-hidden="true" />
            ) : (
              <Play size={20} fill="currentColor" aria-hidden="true" />
            )}
          </button>
          {p.index < p.queue.length - 1 ? (
            <button type="button" className="ls-icon-btn" aria-label="التالي" onClick={nextTrack}>
              <SkipForward size={19} fill="currentColor" aria-hidden="true" />
            </button>
          ) : null}
          <button type="button" className="ls-icon-btn is-close" aria-label="إغلاق المشغّل" onClick={() => setLeaving(true)}>
            <X size={18} aria-hidden="true" />
          </button>
          <span className="ls-mini-bar" dir="ltr" aria-hidden="true">
            <i style={{ width: `${progress}%` }} />
          </span>
        </div>
      ) : null}
      {playerMounted && track ? (
        <React.Suspense fallback={null}>
          <FullPlayer open={fullOpen} />
        </React.Suspense>
      ) : null}
    </>
  );
}
