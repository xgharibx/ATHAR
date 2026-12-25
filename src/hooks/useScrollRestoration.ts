/**
 * useScrollPlace — going back finds a page where it was left, and a page
 * opened anew starts at its top. Once, in App.tsx, for every screen: where each
 * was left is kept with the app's history (src/lib/appHistory.ts), with what
 * stood on it there (src/lib/screenSpot.ts).
 *
 * useAlongScroll — for a bar that looks different over a scrolled page: right in
 * the first frame, also of a page that is put somewhere by itself.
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
import { allOnGlass } from "@/lib/onGlass";
import { wayToSpot } from "@/lib/screenSpot";

// ─── The page ────────────────────────────────────────────────────────────────

/** A page may go on growing while its text is read from the phone: how long its place is looked for, frame by frame. */
const SETTLE_MS = 3000;
/** And how late it may come at all: a phone that has just started the app can be slow. Then it is looked for whenever the page grows. */
const COME_MS = 20_000;
/** How long what stood on it is looked for, on a page that is long enough already. */
const LOOK_MS = 600;
/** Frames it must have stood still at its place: a page may scroll by itself as it opens. */
const STEADY = 4;
/** And how long it is watched at least: Safari puts a page back by itself too, a moment later. */
const WATCH_MS = 250;

/** Where the page was last put by itself: its bars do not take that for the person's own scrolling (useHideOnScroll). */
let putAt = NaN;
export const wasPut = (y: number): boolean => Math.abs(y - putAt) < 2;

const followers = new Set<() => void>();
/** Runs `tell` whenever the page has been put in its place by itself (opened, or come back to), before that is drawn. Returns how to stop. */
export function onPut(tell: () => void): () => void {
  followers.add(tell);
  return () => void followers.delete(tell);
}

/**
 * Runs `follow` as the page scrolls, and with onPut. A bar that is clear at the
 * top of a page and covered further down is then right in the first frame of
 * every page, and no words show through it. (`follow` stays the same from one
 * drawing to the next.)
 */
export function useAlongScroll(follow: () => void): void {
  React.useLayoutEffect(() => {
    const stop = onPut(follow);
    window.addEventListener("scroll", follow, { passive: true });
    return () => {
      stop();
      window.removeEventListener("scroll", follow);
    };
  }, [follow]);
  // The page may be scrolled already: the other design, chosen far down «الإعدادات».
  React.useEffect(() => follow(), [follow]);
}

/**
 * The bars are as they should be over the page where it was put; and at once
 * (`data-put`, globals.css), for they move softly when a person scrolls. Those
 * at the foot of a page that is opened may still step aside for it.
 */
const TOP_BAR = "[data-app-topbar]";
const ALL_BARS = `${TOP_BAR}, .u-tabbar-wrap, .floating-nav-row, .fab`;
function tellBars(cameBack: boolean): void {
  const bars = allOnGlass(cameBack ? ALL_BARS : TOP_BAR);
  for (const bar of bars) bar.toggleAttribute("data-put", true);
  for (const tell of [...followers]) tell();
  requestAnimationFrame(() => requestAnimationFrame(() => {
    for (const bar of bars) bar.removeAttribute("data-put");
  }));
}

/**
 * Brings the page back to where it was left: to what stood on the screen there,
 * once that is drawn again, and until then to the same distance from its top.
 * A touch ends it. A page that was never left goes to its top. Returns how to stop.
 */
function settleAt(left: Left | undefined): () => void {
  const { y, spot }: Left = left ?? { y: 0 };
  const opened = performance.now();
  let start = opened;
  let frame = 0;
  let steady = 0;
  let told = false;
  // A page that was never left may scroll by itself as it opens. One that was is held in its place for a
  // moment, also at its top: the page above may still have been gliding, and its last step came here.
  let found = left === undefined;
  let growing: ResizeObserver | null = null;
  const settle = () => {
    const way = spot && wayToSpot(spot);
    const stood = window.scrollY;
    const by = way ?? y - stood;
    if (Math.abs(by) < 2) steady += 1;
    else {
      steady = 0;
      window.scrollTo({ top: stood + by, behavior: "instant" });
    }
    // Where it stands now: a page that is still growing, or grew shorter, may not reach its place.
    putAt = window.scrollY;
    if (!told || putAt !== stood) tellBars(left !== undefined);
    told = true;
    const spent = performance.now() - start;
    const still = steady >= STEADY && spent > WATCH_MS;
    if (still && (!spot || way !== undefined)) found = true;
    if (found) growing?.disconnect();
    frame = found || (still && spent > LOOK_MS) || spent > SETTLE_MS ? 0 : requestAnimationFrame(settle);
  };
  settle();
  // As the page grows, before that is drawn: its top is never seen first.
  if (!found && typeof ResizeObserver !== "undefined") {
    growing = new ResizeObserver(() => {
      const now = performance.now();
      if (now - opened > COME_MS) {
        growing?.disconnect();
        return;
      }
      if (!frame) start = now;
      cancelAnimationFrame(frame);
      settle();
    });
    growing.observe(document.body);
  }
  // From a touch on, it is the person who scrolls.
  const stop = () => {
    cancelAnimationFrame(frame);
    growing?.disconnect();
    putAt = NaN;
  };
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
    return settleAt(left);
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
