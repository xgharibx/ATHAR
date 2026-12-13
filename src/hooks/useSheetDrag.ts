/**
 * Pull a bottom sheet down to close it, as on iOS: by its handle, or by its
 * content when that content is already scrolled to the top. The sheet follows
 * the finger (the backdrop clears as it goes); let go past about a third of
 * its height, or flick, and it slides away; otherwise it springs back.
 *
 * Transforms only, written straight to the sheet while the finger moves.
 */
import * as React from "react";
import { DUR_CLOSE, FLICK, SPRING, reducedMotion } from "@/lib/motion";

export const SHEET_OUT_MS = DUR_CLOSE;
const SETTLE_MS = DUR_CLOSE;
const NO_DRAG = "input, textarea, select, [contenteditable='true'], [data-sheet-no-drag], .sortable-row, .sortable-grip";

/** The nearest element between `target` and `sheet` that can scroll up. */
function scrolledAncestor(target: Element | null, sheet: HTMLElement): boolean {
  for (let el = target; el && el !== sheet; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight && el.scrollTop > 0) return true;
  }
  return sheet.scrollTop > 0;
}

const OUT = "translate3d(0, 100%, 0)";
/** A finger still for this long before letting go has stopped throwing. */
const HELD_MS = 80;
/** A sheet at least this tall (share of the screen) can be pulled up to the whole height… */
const TALL = 0.75;
/** …by its grip, this far (px). */
const EXPAND_PULL = 40;
const EXPANDED = "data-sheet-expanded";

/** Slides the sheet out (and the backdrop with it), then calls `done`. */
export function slideSheetOut(sheet: HTMLElement | null, backdrop: HTMLElement | null, done: () => void): void {
  // Already slid away (a pull let go): nothing left to wait for. (The browser
  // rewrites the style as "translate3d(0px, 100%, 0px)"; a pull moves in px.)
  if (!sheet || reducedMotion() || sheet.style.transform.includes("100%")) {
    done();
    return;
  }
  const ms = SHEET_OUT_MS;
  sheet.style.transition = `transform ${ms}ms ${SPRING}`;
  sheet.style.transform = OUT;
  if (backdrop) {
    backdrop.style.transition = `opacity ${ms}ms ease`;
    backdrop.style.opacity = "0";
  }
  window.setTimeout(done, ms);
}

export function useSheetDrag(opts: {
  sheet: React.RefObject<HTMLElement | null>;
  handle: React.RefObject<HTMLElement | null>;
  backdrop?: React.RefObject<HTMLElement | null>;
  enabled: boolean;
  onClose: () => void;
}) {
  const { sheet, handle, backdrop, enabled } = opts;
  const onCloseRef = React.useRef(opts.onClose);
  React.useLayoutEffect(() => {
    onCloseRef.current = opts.onClose;
  });

  // A sheet rendered through a portal arrives a frame or two after the
  // dialog itself: wait for it, then attach.
  const [ready, setReady] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    let tries = 0;
    const look = () => {
      if (sheet.current) setReady(sheet.current);
      else if (tries++ < 60) frame = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, [enabled, sheet]);

  React.useEffect(() => {
    const el = ready && sheet.current === ready ? ready : null;
    if (!enabled || !el) return;
    let startY = 0;
    let startX = 0;
    let lastY = 0;
    let lastT = 0;
    let speed = 0;
    let dy = 0;
    let raw = 0;
    let dragging = false;
    let decided = false;

    const place = (y: number, ms = 0) => {
      el.style.transition = ms ? `transform ${ms}ms ${SPRING}` : "none";
      el.style.transform = y ? `translate3d(0, ${y}px, 0)` : "";
      const bd = backdrop?.current;
      if (bd) {
        bd.style.transition = ms ? `opacity ${ms}ms ease` : "none";
        bd.style.opacity = String(Math.max(0, 1 - y / Math.max(1, el.offsetHeight)));
      }
    };
    const begin = (x: number, y: number) => {
      startX = x;
      startY = y;
      lastY = y;
      lastT = performance.now();
      speed = 0;
      dy = 0;
      raw = 0;
      dragging = true;
    };
    const follow = (y: number) => {
      const now = performance.now();
      speed = (y - lastY) / Math.max(1, now - lastT);
      lastY = y;
      lastT = now;
      raw = y - startY;
      // Pulling up past the top only stretches a little, as on iOS.
      dy = raw < 0 ? Math.max(-14, raw / 4) : raw;
      place(dy);
    };
    const release = () => {
      if (!dragging) return;
      dragging = false;
      decided = false;
      const far = dy > Math.min(180, el.offsetHeight * 0.3);
      // A throw is the speed at the moment of letting go: a quick pull that
      // then held still is not one.
      const flicked = performance.now() - lastT < HELD_MS && speed > FLICK;
      const expanded = el.hasAttribute(EXPANDED);
      const height = el.getBoundingClientRect().height;
      // (A full-screen cover is already the whole height.)
      if (raw < -EXPAND_PULL && !expanded && height >= window.innerHeight * TALL && height < window.innerHeight * 0.97) {
        // A tall sheet pulled up by its grip: the whole height (styles: [data-sheet-expanded]).
        el.setAttribute(EXPANDED, "");
        place(0, reducedMotion() ? 0 : SETTLE_MS);
      } else if (dy > 24 && expanded && !far && !flicked) {
        // Pulled down from the whole height: back to its own height first.
        el.removeAttribute(EXPANDED);
        place(0, reducedMotion() ? 0 : SETTLE_MS);
      } else if (dy > 24 && (far || flicked)) {
        slideSheetOut(el, backdrop?.current ?? null, () => onCloseRef.current());
      } else {
        place(0, reducedMotion() ? 0 : SETTLE_MS);
      }
    };

    // The handle: always drags.
    const h = handle.current;
    const onHandleDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      try {
        h?.setPointerCapture(e.pointerId);
      } catch {
        // Already gone.
      }
      begin(e.clientX, e.clientY);
    };
    const onHandleMove = (e: PointerEvent) => {
      if (dragging) follow(e.clientY);
    };
    h?.addEventListener("pointerdown", onHandleDown);
    h?.addEventListener("pointermove", onHandleMove);
    h?.addEventListener("pointerup", release);
    h?.addEventListener("pointercancel", release);

    // The content: drags down only from its top, and only a downward pull.
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t || e.touches.length > 1) return;
      const target = e.target as Element | null;
      if (h && target && h.contains(target)) return;
      if (target?.closest?.(NO_DRAG) || scrolledAncestor(target, el)) return;
      begin(t.clientX, t.clientY);
      dragging = false;
      decided = false;
    };
    const onMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t || startY === 0) return;
      if (!decided) {
        const ddy = t.clientY - startY;
        const ddx = t.clientX - startX;
        if (Math.abs(ddy) < 6 && Math.abs(ddx) < 6) return;
        decided = true;
        if (ddy <= 0 || Math.abs(ddx) > Math.abs(ddy) || scrolledAncestor(e.target as Element | null, el)) {
          startY = 0;
          return;
        }
        dragging = true;
      }
      if (!dragging) return;
      if (e.cancelable) e.preventDefault();
      follow(t.clientY);
    };
    const onEnd = () => {
      startY = 0;
      release();
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      h?.removeEventListener("pointerdown", onHandleDown);
      h?.removeEventListener("pointermove", onHandleMove);
      h?.removeEventListener("pointerup", release);
      h?.removeEventListener("pointercancel", release);
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, [enabled, ready, sheet, handle, backdrop]);
}
