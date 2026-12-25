import * as React from "react";
import { wasPut } from "@/hooks/useScrollRestoration";

/**
 * True while the person reads down a page (scrolling down past the top), false
 * again on the way up or near the top. «أفق»'s tab bar and the floating
 * «تسبيح سريع» button step aside with it, so they do not sit over the text
 * being read (with a big font size they cover more of it).
 */
export function useHideOnScroll(enabled = true): boolean {
  const [hidden, setHidden] = React.useState(false);
  React.useEffect(() => {
    if (!enabled) {
      setHidden(false);
      return;
    }
    let last = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        const delta = y - last;
        // Come back to where it was left, the page did not move: the bar is there.
        if (wasPut(y)) setHidden(false);
        else if (delta > 48 && y > 160) setHidden(true);
        else if (delta < -24 || y < 80) setHidden(false);
        last = y;
        ticking = false;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [enabled]);
  return hidden;
}
