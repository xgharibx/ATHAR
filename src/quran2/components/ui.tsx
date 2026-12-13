import * as React from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { arDigits } from "../data/arabic";
import { DUR_CLOSE, FLICK, SPRING, reducedMotion } from "@/lib/motion";
import { useBackClose } from "@/lib/backStack";

/** How long a sheet takes to slide away, and to spring back (the app's one timing). */
const SHEET_EXIT_MS = DUR_CLOSE;
const SHEET_SETTLE_MS = DUR_CLOSE;
/** Let go after a flick this fast (px/ms) and the sheet closes, however short the pull. */
const SHEET_FLICK = FLICK;
/** Inputs where a vertical drag belongs to the control, not the sheet. */
const SHEET_NO_DRAG = "input, textarea, select, [contenteditable='true'], [data-sheet-no-drag]";


/**
 * A bottom sheet. Its ✕, Escape or a tap outside closes it, sliding it away.
 * It can also be pulled down by its top strip (the grip), or by its content
 * when that is scrolled to the top: it follows the finger, and closes when let
 * go past about a third of its height or flicked down; otherwise it springs back.
 */
export function Q2Sheet({ open, onClose, label, children }: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const backRef = React.useRef<HTMLDivElement>(null);
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const onCloseRef = React.useRef(onClose);
  React.useLayoutEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Still drawn while it slides away, with what it showed when it was closed.
  const [mounted, setMounted] = React.useState(open);
  if (open && !mounted) setMounted(true);
  const leaving = mounted && !open;
  const [kept, setKept] = React.useState<React.ReactNode>(children);
  if (open && kept !== children) setKept(children);
  // Android's back button closes it first.
  useBackClose(open, () => onCloseRef.current());

  React.useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCloseRef.current();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [open]);

  /** Moves the sheet down by `dy` px (0: in place), the backdrop fading with it. */
  const place = React.useCallback((dy: number, ms = 0) => {
    const sheet = ref.current;
    const back = backRef.current;
    if (!sheet) return;
    sheet.style.animation = "none";
    sheet.style.transition = ms ? `transform ${ms}ms ${SPRING}` : "none";
    sheet.style.transform = dy ? `translateY(${dy}px)` : "";
    if (back) {
      const h = sheet.offsetHeight || 600;
      back.style.transition = ms ? `opacity ${ms}ms ease` : "none";
      back.style.opacity = String(Math.max(0, 1 - Math.max(0, dy) / h));
    }
  }, []);

  // Closing: slide away from wherever the sheet is, then stop drawing it.
  React.useEffect(() => {
    if (!leaving) return;
    const sheet = ref.current;
    const back = backRef.current;
    const ms = reducedMotion() || !sheet ? 0 : SHEET_EXIT_MS;
    if (sheet) {
      sheet.style.animation = "none";
      sheet.style.transition = ms ? `transform ${ms}ms ${SPRING}` : "none";
      sheet.style.transform = "translateY(100%)";
    }
    if (back) {
      back.style.transition = ms ? `opacity ${ms}ms ease` : "none";
      back.style.opacity = "0";
    }
    const done = window.setTimeout(() => setMounted(false), ms);
    return () => window.clearTimeout(done);
  }, [leaving]);

  // Opened again before it finished leaving: back in place (its opening rise plays again).
  React.useLayoutEffect(() => {
    if (!open || !mounted) return;
    for (const el of [ref.current, backRef.current]) {
      if (!el) continue;
      el.style.removeProperty("animation");
      el.style.removeProperty("transition");
      el.style.removeProperty("transform");
      el.style.removeProperty("opacity");
    }
  }, [open, mounted]);

  // ── Pulling it down ──────────────────────────────────────────────────
  const drag = React.useRef<{ y0: number; dy: number; samples: Array<{ t: number; y: number }> } | null>(null);
  const begin = (y: number) => {
    drag.current = { y0: y, dy: 0, samples: [{ t: performance.now(), y }] };
  };
  const follow = (y: number) => {
    const d = drag.current;
    if (!d) return;
    const raw = y - d.y0;
    // Down it follows the finger; up it gives only a little.
    d.dy = raw >= 0 ? raw : Math.max(-14, raw * 0.2);
    d.samples.push({ t: performance.now(), y });
    if (d.samples.length > 6) d.samples.shift();
    place(d.dy);
  };
  const release = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const first = d.samples[0]!;
    const last = d.samples[d.samples.length - 1]!;
    const speed = last.t > first.t ? (last.y - first.y) / (last.t - first.t) : 0;
    const h = ref.current?.offsetHeight ?? 0;
    const far = d.dy > (h > 0 ? Math.min(180, h * 0.3) : 140);
    if (d.dy > 24 && (far || speed > SHEET_FLICK)) onCloseRef.current();
    else place(0, reducedMotion() ? 0 : SHEET_SETTLE_MS);
  };

  // The grip strip: a pointer drag (finger or mouse).
  const handle = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (leaving) return;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      begin(e.clientY);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (drag.current) follow(e.clientY);
    },
    onPointerUp: release,
    onPointerCancel: release,
  };

  // The content, scrolled to its top: a downward touch drag pulls the sheet instead of scrolling.
  React.useEffect(() => {
    const body = bodyRef.current;
    if (!body || !mounted) return;
    let start: { x: number; y: number } | null = null;
    let pulling = false;
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      pulling = false;
      start = null;
      if (!t || e.touches.length > 1 || body.scrollTop > 0) return;
      if ((e.target as Element | null)?.closest?.(SHEET_NO_DRAG)) return;
      start = { x: t.clientX, y: t.clientY };
    };
    const onMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t || !start) return;
      const dy = t.clientY - start.y;
      const dx = t.clientX - start.x;
      if (!pulling) {
        // Up, sideways, or the content scrolled since: leave it to the content.
        if (dy < 0 || Math.abs(dx) > Math.abs(dy) || body.scrollTop > 0) {
          if (Math.abs(dy) > 6 || Math.abs(dx) > 6) start = null;
          return;
        }
        if (dy < 8) return;
        pulling = true;
        begin(start.y + 8);
      }
      if (e.cancelable) e.preventDefault();
      follow(t.clientY);
    };
    const onEnd = () => {
      if (pulling) release();
      pulling = false;
      start = null;
    };
    body.addEventListener("touchstart", onStart, { passive: true });
    body.addEventListener("touchmove", onMove, { passive: false });
    body.addEventListener("touchend", onEnd);
    body.addEventListener("touchcancel", onEnd);
    return () => {
      body.removeEventListener("touchstart", onStart);
      body.removeEventListener("touchmove", onMove);
      body.removeEventListener("touchend", onEnd);
      body.removeEventListener("touchcancel", onEnd);
    };
    // `begin`, `follow` and `release` work through refs: bound once per drawing of the sheet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted]);

  if (!mounted) return null;
  const host = document.querySelector(".q2") ?? document.body;
  return createPortal(
    <>
      <div ref={backRef} className={`q2-sheet-back${leaving ? " is-leaving" : ""}`} onClick={() => onCloseRef.current()} aria-hidden="true" />
      <div
        className={`q2-sheet${leaving ? " is-leaving" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        aria-hidden={leaving || undefined}
        tabIndex={-1}
        ref={ref}
      >
        <div className="q2-sheet-handle" data-sheet-handle="" aria-hidden="true" {...handle}>
          <span className="q2-sheet-grip" />
        </div>
        <button type="button" className="q2-sheet-close q2-press" aria-label="إغلاق" onClick={() => onCloseRef.current()}>
          <X size={18} aria-hidden="true" />
        </button>
        <div className="q2-sheet-body" ref={bodyRef}>
          {open ? children : kept}
        </div>
      </div>
    </>,
    host,
  );
}

export function Q2Loading({ label = "لحظات…" }: { label?: string }) {
  return (
    <div className="q2-empty" role="status" aria-live="polite">
      <div className="q2-spin" style={{ margin: "0 auto 10px" }} aria-hidden="true" />
      {label}
    </div>
  );
}

export function Q2Error({ label, onRetry }: { label: string; onRetry?: () => void }) {
  return (
    <div className="q2-empty" role="alert">
      {label}
      {onRetry ? (
        <div style={{ marginTop: 12 }}>
          <button type="button" className="q2-btn is-ghost q2-press" onClick={onRetry}>حاول مرة أخرى</button>
        </div>
      ) : null}
    </div>
  );
}

/** How something spreads across buckets (the 114 surahs, the 30 juz …): one bar each, right to left. */
export function Q2Strip({ counts, label, startLabel, endLabel, onPick }: {
  counts: number[];
  label: string;
  startLabel: string;
  endLabel: string;
  onPick?: (index: number) => void;
}) {
  const max = Math.max(1, ...counts);
  return (
    <figure style={{ margin: 0 }}>
      <div className="q2-strip" role="img" aria-label={label}>
        {counts.map((c, i) => (
          <i
            key={i}
            className={c ? "" : "is-zero"}
            style={{ height: c ? `${Math.max(8, (c / max) * 100)}%` : undefined }}
            onClick={onPick && c ? () => onPick(i) : undefined}
            title={arDigits(c)}
          />
        ))}
      </div>
      <figcaption className="q2-strip-legend">
        <span>{startLabel}</span>
        <span>{endLabel}</span>
      </figcaption>
    </figure>
  );
}
