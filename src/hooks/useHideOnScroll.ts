import * as React from "react";
import { onPut, wasPut } from "@/hooks/useScrollRestoration";

/**
 * True while the person reads down a page (scrolling down past the top), false
 * again on the way up or near the top. «أفق»'s tab bar and the floating
 * «تسبيح سريع» button step aside with it, so they do not sit over the text
 * being read (with a big font size they cover more of it). The classic's bar
 * does too, with distances of its own: away after a move of `down`, further than
 * `from` below the top, and back after one of `up`, or closer than `top` to it.
 */
export function useHideOnScroll(enabled = true, { down = 48, from = 160, up = 24, top = 80 } = {}): boolean {
  const [hidden, setHidden] = React.useState(false);
  // A page was opened, or come back to where it was left: nobody scrolled, and the bar is there.
  React.useLayoutEffect(() => onPut(() => setHidden(false)), []);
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
        if (wasPut(y)) setHidden(false);
        else if (delta > down && y > from) setHidden(true);
        else if (delta < -up || y < top) setHidden(false);
        last = y;
        ticking = false;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [enabled, down, from, up, top]);
  return hidden;
}
