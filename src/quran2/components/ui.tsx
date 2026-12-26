import * as React from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { arDigits } from "../data/arabic";
import { useBackClose } from "@/lib/backStack";
import { findOnGlass } from "@/lib/onGlass";
import { useScrollLock } from "@/lib/scrollLock";
import { slideSheetOut, useSheetDrag } from "@/hooks/useSheetDrag";
import { PageShape } from "@/components/ui/PageShape";

/**
 * A bottom sheet of the Quran pages, on the app's shared sheet behaviour
 * (useSheetDrag): its ✕, Escape, back or a tap outside closes it, sliding it
 * away; it follows a pull down by its grip, or by its content scrolled to the
 * top, and closes when let go far enough or flicked, else springs back.
 */
export function Q2Sheet({ open, onClose, label, children }: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const backRef = React.useRef<HTMLDivElement>(null);
  const gripRef = React.useRef<HTMLDivElement>(null);
  const onCloseRef = React.useRef(onClose);
  React.useLayoutEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  const close = React.useCallback(() => onCloseRef.current(), []);

  // Still drawn while it slides away, with what it showed when it was closed.
  const [mounted, setMounted] = React.useState(open);
  if (open && !mounted) setMounted(true);
  const leaving = mounted && !open;
  const [kept, setKept] = React.useState<React.ReactNode>(children);
  if (open && kept !== children) setKept(children);

  useBackClose(open, close, { ref });
  useScrollLock(open);
  useSheetDrag({ sheet: ref, handle: gripRef, backdrop: backRef, enabled: open && mounted, onClose: close });

  // Focus moves into the sheet, and back where it was when it closes.
  React.useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => previous?.focus?.();
  }, [open]);

  // Closing: slide away from wherever it is (a pull may have slid it already).
  React.useEffect(() => {
    if (!leaving) return;
    slideSheetOut(ref.current, backRef.current, () => setMounted(false));
  }, [leaving]);

  // Opened again before it finished leaving: back in place (its opening rise plays again).
  React.useLayoutEffect(() => {
    if (!open || !mounted) return;
    for (const el of [ref.current, backRef.current]) {
      if (!el) continue;
      el.style.removeProperty("transition");
      el.style.removeProperty("transform");
      el.style.removeProperty("opacity");
    }
  }, [open, mounted]);

  if (!mounted) return null;
  const host = findOnGlass(".q2") ?? document.body;
  return createPortal(
    <>
      <div ref={backRef} className={`q2-sheet-back${leaving ? " is-leaving" : ""}`} onClick={close} aria-hidden="true" />
      <div
        className={`q2-sheet${leaving ? " is-leaving" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        aria-hidden={leaving || undefined}
        tabIndex={-1}
        ref={ref}
        data-no-swipe
      >
        <div className="q2-sheet-handle" data-sheet-handle="" aria-hidden="true" ref={gripRef}>
          <span className="q2-sheet-grip" />
        </div>
        <button type="button" className="q2-sheet-close q2-press" aria-label="إغلاق" onClick={close}>
          <X size={18} aria-hidden="true" />
        </button>
        <div className="q2-sheet-body">
          {open ? children : kept}
        </div>
      </div>
    </>,
    host,
  );
}

/** While something is fetched: its shape, or in words what it is, where that takes long the first time. */
export function Q2Loading({ label, of, count }: { label?: string } & Pick<React.ComponentProps<typeof PageShape>, "of" | "count">) {
  if (!label) return <PageShape of={of} count={count} card="q2-card" label="لحظات…" />;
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
