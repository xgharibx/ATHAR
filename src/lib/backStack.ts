/**
 * The back button closes what is open first. Every sheet, cover, menu and
 * drawer registers itself while it is open; Android's back button and Escape
 * close the one on top, and only with nothing open does back leave the page
 * (AtharActivity.handleAtharBackPressed asks window.__atharBack first). The
 * surfaces themselves listen for neither.
 *
 * Android 13 and later also show where back will go while the gesture is
 * held (predictive back): AtharActivity passes its progress to
 * window.__atharBackPreview, and the surface on top follows it, shrinking a
 * little and easing toward where it will leave; let go and it closes, cancel
 * and it springs back.
 */
import * as React from "react";
import { DUR_CLOSE, SPRING } from "@/lib/motion";

/** How a surface follows the back gesture: 0..1 while held, null when cancelled. */
type Preview = (progress: number | null) => void;
type Entry = { id: number; close: () => void; preview?: Preview };

const stack: Entry[] = [];
let nextId = 1;

/** Registers something open; returns how to unregister it. */
export function pushBack(close: () => void, preview?: Preview): () => void {
  const entry: Entry = { id: nextId++, close, preview };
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

export function openCount(): number {
  return stack.length;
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

/**
 * While `open`, back closes it (with `onClose`, which may change between
 * renders). With `follow`, its element moves with Android's back gesture.
 */
export function useBackClose(
  open: boolean,
  onClose: () => void,
  follow?: { ref: React.RefObject<HTMLElement | null>; toward?: "down" | "start" },
): void {
  const ref = React.useRef(onClose);
  React.useLayoutEffect(() => {
    ref.current = onClose;
  });
  const target = follow?.ref;
  const toward = follow?.toward ?? "down";
  React.useEffect(() => {
    if (!open) return;
    return pushBack(() => ref.current(), target ? previewMove(target, toward) : undefined);
  }, [open, target, toward]);
}

declare global {
  interface Window {
    /** Called by the Android app on back: "closed" when something open was closed. */
    __atharBack?: () => "closed" | "none";
    /** Called by the Android app while the back gesture is held: 0..1, or "cancel". */
    __atharBackPreview?: (progress: number | "cancel") => void;
  }
}

if (typeof window !== "undefined") {
  window.__atharBack = () => (handleBack() ? "closed" : "none");
  window.__atharBackPreview = (progress) => previewBack(progress === "cancel" ? null : progress);
  // Escape: first, before any page or dialog library sees it, and only while
  // something is open (a page's own Escape still works when nothing is).
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape" || e.isComposing || stack.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      handleBack();
    },
    true,
  );
}
