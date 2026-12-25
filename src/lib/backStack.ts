/**
 * What back means, for the whole app. It closes what is open first: every
 * sheet, cover, menu and drawer registers itself while it is open
 * (useBackClose), and so does every mode a page has of its own (usePageMode: a
 * quiz, counting in focus). Only with nothing open does the screen go back
 * (src/lib/appHistory.ts). Android's back button asks window.__atharBack
 * (AtharActivity.handleAtharBackPressed), the arrows drawn on the pages call
 * `goBack`, and Escape closes the surface on top. The surfaces themselves
 * listen for none of them.
 *
 * Android 13 and later also show where back will go while the gesture is
 * held (predictive back): AtharActivity passes its progress to
 * window.__atharBackPreview, and the surface on top follows it, shrinking a
 * little and easing toward where it will leave; let go and it closes, cancel
 * and it springs back.
 */
import * as React from "react";
import { pageBack } from "@/lib/appHistory";
import { DUR_CLOSE, SPRING } from "@/lib/motion";

/** How a surface follows the back gesture: 0..1 while held, null when cancelled. */
type Preview = (progress: number | null) => void;
/**
 * "asks": something asked once in the app's life (the welcome, the
 * permissions). "mode": a mode of the page itself, which covers nothing.
 */
type Kind = "asks" | "mode";
type Entry = { id: number; close: () => void; preview?: Preview; kind?: Kind };

const stack: Entry[] = [];
let nextId = 1;

/** Registers something open; returns how to unregister it. */
export function pushBack(close: () => void, preview?: Preview, kind?: Kind): () => void {
  const entry: Entry = { id: nextId++, close, preview, kind };
  stack.push(entry);
  return () => {
    const at = stack.findIndex((e) => e.id === entry.id);
    if (at >= 0) stack.splice(at, 1);
  };
}

/** Closes the top open thing. True when something was closed. */
export function handleBack(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  top.close();
  return true;
}

/** How many surfaces cover the page now. */
export function openCount(): number {
  return stack.filter((entry) => entry.kind !== "mode").length;
}

/**
 * Closes all that covers the page, the newest first: a widget or a notification
 * opened another screen, which would otherwise come up beneath it. What asks
 * something once stays (a tap on a widget is no answer to it), and a mode goes
 * with its page.
 */
export function closeEverything(): void {
  for (const entry of [...stack].reverse()) if (!entry.kind) entry.close();
}

/**
 * Back, wherever it is asked for: what is open closes, and otherwise the screen
 * goes back. "root" on the home with nothing open: the phone then leaves the app.
 */
export function goBack(): "closed" | "back" | "root" {
  if (handleBack()) return "closed";
  return pageBack() ? "back" : "root";
}

/** The surface on top follows the back gesture (Android's predictive back). */
export function previewBack(progress: number | null): void {
  stack[stack.length - 1]?.preview?.(progress);
}

/**
 * A preview that moves an element with the gesture: down for sheets and
 * covers, toward the start edge for side panels.
 */
function previewMove(ref: React.RefObject<HTMLElement | null>, toward: "down" | "start"): Preview {
  return (progress) => {
    const el = ref.current;
    if (!el) return;
    if (progress === null) {
      el.style.transition = `transform ${DUR_CLOSE}ms ${SPRING}`;
      el.style.transform = "";
      return;
    }
    const k = Math.min(1, Math.max(0, progress));
    el.style.transition = "none";
    el.style.transform = toward === "start"
      ? `translate3d(${k * 56}px, 0, 0) scale(${1 - k * 0.04})`
      : `translate3d(0, ${k * 64}px, 0) scale(${1 - k * 0.04})`;
  };
}

function useRegistered(open: boolean, onClose: () => void, kind?: Kind, target?: React.RefObject<HTMLElement | null>, toward: "down" | "start" = "down"): void {
  const ref = React.useRef(onClose);
  React.useLayoutEffect(() => {
    ref.current = onClose;
  });
  React.useEffect(() => {
    if (!open) return;
    return pushBack(() => ref.current(), target ? previewMove(target, toward) : undefined, kind);
  }, [open, kind, target, toward]);
}

/**
 * While `open`, back closes it (with `onClose`, which may change between
 * renders). With a `ref`, its element moves with Android's back gesture.
 * (`stays`: something asked once in the app's life, see closeEverything.)
 */
export function useBackClose(
  open: boolean,
  onClose: () => void,
  options?: { ref?: React.RefObject<HTMLElement | null>; toward?: "down" | "start"; stays?: boolean },
): void {
  useRegistered(open, onClose, options?.stays ? "asks" : undefined, options?.ref, options?.toward);
}

/** A mode a page has of its own (a quiz, counting in focus, a level inside it): while `on`, back leaves it before the page. */
export function usePageMode(on: boolean, leave: () => void): void {
  useRegistered(on, leave, "mode");
}

declare global {
  interface Window {
    /** Called by the Android app on back; "root" means that nothing is left to go back to. */
    __atharBack?: typeof goBack;
    /** Called by the Android app while the back gesture is held: 0..1, or "cancel". */
    __atharBackPreview?: (progress: number | "cancel") => void;
  }
}

if (typeof window !== "undefined") {
  window.__atharBack = goBack;
  window.__atharBackPreview = (progress) => previewBack(progress === "cancel" ? null : progress);
  // Escape: first, before any page or dialog library sees it, and only while
  // something covers the page (a page's own Escape still works when nothing does).
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape" || e.isComposing || openCount() === 0) return;
      e.preventDefault();
      e.stopPropagation();
      handleBack();
    },
    true,
  );
}
