/**
 * useScrollPlace — going back finds a page where it was left, and a page
 * opened anew starts at its top. Once, in App.tsx, for every screen: where each
 * was left is kept with the app's history (src/lib/appHistory.ts), with what
 * stood on it there (src/lib/screenSpot.ts).
 *
 * useCameBack — for a page that opens at something its address names: not again
 * when it is come back to.
 *
 * useElementScrollRestoration — the same for a strip that scrolls sideways
 * (the home's row of adhkar). Pass a key of its own.
 *
 *   const stripRef = useElementScrollRestoration<HTMLDivElement>("home-strip");
 *   <div ref={stripRef} className="overflow-x-auto" />
 */

import * as React from "react";
import { useLocation } from "react-router-dom";
import { placeShown, wasLeft, type Left } from "@/lib/appHistory";
import { wayToSpot } from "@/lib/screenSpot";

// ─── The page ────────────────────────────────────────────────────────────────

/** A page may go on growing while its text is read from the phone: how long its place is waited for. */
const SETTLE_MS = 3000;
/** How long what stood on it is looked for, on a page that is long enough already. */
const LOOK_MS = 600;
/** Frames it must have stood still at its place: a page may scroll by itself as it opens. */
const STEADY = 4;
/** And how long it is watched at least: Safari puts a page back by itself too, a moment later. */
const WATCH_MS = 250;

/** Where the page was last put by itself: its bars do not take that for the person's own scrolling (useHideOnScroll). */
let putAt = -1;
export const wasPut = (y: number): boolean => Math.abs(y - putAt) < 2;

/**
 * Brings the page back to where it was left: to what stood on the screen there,
 * once that is drawn again, and until then to the same distance from its top.
 * A touch ends it. Returns how to stop.
 */
function settleAt({ y, spot }: Left): () => void {
  const start = performance.now();
  let frame = 0;
  let steady = 0;
  const settle = () => {
    const way = spot && wayToSpot(spot);
    const by = way ?? y - window.scrollY;
    putAt = window.scrollY + by;
    if (Math.abs(by) < 2) steady += 1;
    else {
      steady = 0;
      window.scrollTo({ top: window.scrollY + by, behavior: "instant" });
    }
    const spent = performance.now() - start;
    const sure = steady >= STEADY && spent > WATCH_MS && (!spot || way !== undefined || spent > LOOK_MS);
    if (y > 0 && !sure && spent < SETTLE_MS) frame = requestAnimationFrame(settle);
  };
  settle();
  const stop = () => cancelAnimationFrame(frame);
  const touches = ["pointerdown", "touchstart", "wheel", "keydown"] as const;
  for (const type of touches) window.addEventListener(type, stop, { once: true, passive: true, capture: true });
  return () => {
    stop();
    for (const type of touches) window.removeEventListener(type, stop, { capture: true });
  };
}

export function useScrollPlace(): void {
  const { key, pathname } = useLocation();
  const from = React.useRef<string | null>(null);
  React.useLayoutEffect(() => {
    const left = placeShown(key);
    const stays = from.current === null || from.current === pathname;
    from.current = pathname;
    // The app's first screen is at its top already (scrolling there laid the
    // home out twice on every start), and a page that only changed its own
    // address (a tab, a filter) stays where it is.
    if (!left && stays) return;
    return settleAt(left ?? { y: 0 });
  }, [key, pathname]);
}

/**
 * True on a page that has been come back to. It stands where it was left, so it
 * does not go once more to what its address asked for when it was opened (an
 * ayah, a setting).
 */
export function useCameBack(): boolean {
  const { key } = useLocation();
  return React.useMemo(() => wasLeft(key), [key]);
}

// ─── Element-level horizontal scroll ─────────────────────────────────────────

const ELEM_PREFIX = "scroll_x:";

export function useElementScrollRestoration<T extends HTMLElement>(elementKey: string) {
  const ref = React.useRef<T | null>(null);
  const storageKey = ELEM_PREFIX + elementKey;

  // Restore on mount
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const saved = sessionStorage.getItem(storageKey);
    if (saved !== null) {
      const x = parseInt(saved, 10);
      if (x > 0) {
        requestAnimationFrame(() => { el.scrollLeft = x; });
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save on scroll
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout>;
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        sessionStorage.setItem(storageKey, String(Math.round(el.scrollLeft)));
      }, 100);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      el.removeEventListener("scroll", onScroll);
    };
  }, [storageKey]);

  return ref;
}
