/**
 * A panel that slides in from the start edge (the right, in Arabic) over a
 * dimmed page: conversations, pinned answers. It follows a swipe back toward
 * its edge and closes when let go far enough or flicked; a tap outside, ✕,
 * back and Escape close it too, always sliding away. Same motion values,
 * back button and scroll lock as the sheets.
 *
 *   <SidePanel open={…} onClose={…} label="…" className="…">…</SidePanel>
 */
import * as React from "react";
import { createPortal } from "react-dom";
import { useBackClose } from "@/lib/backStack";
import { useScrollLock } from "@/lib/scrollLock";
import { trapTab } from "@/lib/focusTrap";
import { usePresence } from "@/hooks/usePresence";
import { DUR_CLOSE, FLICK, SPRING, reducedMotion } from "@/lib/motion";

export function SidePanel(props: {
  open: boolean;
  onClose: () => void;
  label: string;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  const { mounted, leaving } = usePresence(props.open, DUR_CLOSE);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const backRef = React.useRef<HTMLButtonElement>(null);
  const onCloseRef = React.useRef(props.onClose);
  React.useLayoutEffect(() => {
    onCloseRef.current = props.onClose;
  });
  const close = React.useCallback(() => onCloseRef.current(), []);
  useBackClose(props.open, close, { ref: panelRef, toward: "start" });
  useScrollLock(props.open);

  // Focus moves into the panel, and back where it was when it closes.
  React.useEffect(() => {
    if (!props.open) return;
    const previous = document.activeElement as HTMLElement | null;
    panelRef.current?.focus({ preventScroll: true });
    return () => previous?.focus?.({ preventScroll: true });
  }, [props.open]);

  // A swipe toward its edge: it follows the finger, then goes or springs back.
  React.useEffect(() => {
    const el = panelRef.current;
    if (!el || !props.open) return;
    // Toward the start edge: right in a right-to-left page.
    const sign = getComputedStyle(el).direction === "rtl" ? 1 : -1;
    let x0 = 0;
    let y0 = 0;
    let t0 = 0;
    let dx = 0;
    let state: "idle" | "deciding" | "dragging" = "idle";
    const place = (x: number, ms = 0) => {
      el.style.transition = ms ? `transform ${ms}ms ${SPRING}` : "none";
      el.style.transform = x ? `translate3d(${x * sign}px, 0, 0)` : "";
      const back = backRef.current;
      if (back) {
        back.style.transition = ms ? `opacity ${ms}ms ease` : "none";
        back.style.opacity = String(Math.max(0, 1 - x / Math.max(1, el.offsetWidth)));
      }
    };
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t || e.touches.length > 1) return;
      if ((e.target as Element | null)?.closest?.("input, textarea, select, [contenteditable='true'], [data-sheet-no-drag]")) return;
      x0 = t.clientX;
      y0 = t.clientY;
      t0 = performance.now();
      dx = 0;
      state = "deciding";
    };
    const onMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t || state === "idle") return;
      const along = (t.clientX - x0) * sign;
      if (state === "deciding") {
        if (Math.abs(along) < 8 && Math.abs(t.clientY - y0) < 8) return;
        // Sideways toward the edge drags the panel; anything else scrolls it.
        if (along <= 0 || Math.abs(t.clientY - y0) > Math.abs(along)) {
          state = "idle";
          return;
        }
        state = "dragging";
      }
      if (e.cancelable) e.preventDefault();
      dx = Math.max(0, along);
      place(dx);
    };
    const onEnd = () => {
      if (state !== "dragging") {
        state = "idle";
        return;
      }
      state = "idle";
      const speed = dx / Math.max(1, performance.now() - t0);
      if (dx > 24 && (dx > el.offsetWidth * 0.3 || speed > FLICK)) {
        place(el.offsetWidth, reducedMotion() ? 0 : DUR_CLOSE);
        close();
      } else {
        place(0, reducedMotion() ? 0 : DUR_CLOSE);
      }
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, [props.open, close, mounted]);

  // Opened again: drop what a swipe left behind.
  React.useLayoutEffect(() => {
    if (!props.open) return;
    for (const el of [panelRef.current, backRef.current]) {
      if (!el) continue;
      el.style.removeProperty("transition");
      el.style.removeProperty("transform");
      el.style.removeProperty("opacity");
    }
  }, [props.open]);

  if (!mounted) return null;
  return createPortal(
    <div className="side-panel" dir="rtl" data-leaving={leaving || undefined}>
      <button ref={backRef} type="button" aria-label="إغلاق" tabIndex={-1} onClick={close} className="side-panel-back" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={props.label}
        tabIndex={-1}
        onKeyDown={(e) => trapTab(e, panelRef.current)}
        data-no-swipe
        className={["side-panel-body", props.className ?? ""].join(" ")}
        style={props.style}
      >
        {props.children}
      </div>
    </div>,
    document.body,
  );
}
