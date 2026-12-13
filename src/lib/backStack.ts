/**
 * The back button closes what is open first. Every sheet, cover, menu and
 * drawer registers itself while it is open; Android's back button and Escape
 * close the one on top, and only with nothing open does back leave the page
 * (AtharActivity.handleAtharBackPressed asks window.__atharBack first). The
 * surfaces themselves listen for neither.
 */
import * as React from "react";

type Entry = { id: number; close: () => void };

const stack: Entry[] = [];
let nextId = 1;

/** Registers something open; returns how to unregister it. */
export function pushBack(close: () => void): () => void {
  const entry: Entry = { id: nextId++, close };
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

/** While `open`, back closes it (with `onClose`, which may change between renders). */
export function useBackClose(open: boolean, onClose: () => void): void {
  const ref = React.useRef(onClose);
  React.useLayoutEffect(() => {
    ref.current = onClose;
  });
  React.useEffect(() => {
    if (!open) return;
    return pushBack(() => ref.current());
  }, [open]);
}

declare global {
  interface Window {
    /** Called by the Android app on back: "closed" when something open was closed. */
    __atharBack?: () => "closed" | "none";
  }
}

if (typeof window !== "undefined") {
  window.__atharBack = () => (handleBack() ? "closed" : "none");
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
