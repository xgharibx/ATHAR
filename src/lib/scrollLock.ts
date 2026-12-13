/**
 * While any sheet or cover is open, the page behind it does not scroll. One
 * count for all of them, so a sheet opened over another (a player's sleep
 * timer over the player) and closed in any order leaves the page as it was.
 * Both elements: on a phone WebView the page scrolls from <html> as often as
 * from <body>.
 */
import * as React from "react";

let held = 0;
let saved: { body: string; html: string } | null = null;

function hold(): () => void {
  if (held++ === 0) {
    saved = { body: document.body.style.overflow, html: document.documentElement.style.overflow };
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--held === 0 && saved) {
      document.body.style.overflow = saved.body;
      document.documentElement.style.overflow = saved.html;
      saved = null;
    }
  };
}

/** While `active`, the page behind does not scroll. */
export function useScrollLock(active: boolean): void {
  React.useEffect(() => (active ? hold() : undefined), [active]);
}

/** How many surfaces hold the lock now (tests). */
export function scrollLockCount(): number {
  return held;
}
