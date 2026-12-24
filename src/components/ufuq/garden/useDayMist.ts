/**
 * The mist that lies among the trees by day (chip/Shade.ts), so that dark ink is never read
 * off dark leaves. Nothing is put behind the words themselves: a glow or a box there looks
 * like a stain, and what is drawn behind a page cannot keep up with its words.
 *
 * At the top of a page it lies only where words stand on no card (the day's five prayers, the
 * first heading). While the page is read it is thinner and lies over the whole garden, which
 * steps back a little. At the end of «اليوم», where the page opens onto the garden, there is none.
 */
import * as React from "react";
import type { ShadeLook } from "@/components/ufuq/garden/chip/Shade";

type Mist = ShadeLook["mist"];
/** Words that stand on no card. */
const WORDS = '.u-sky-track, .u-section-head, [data-on-garden=""], .ls-section-head, .settings-section-title';
/** Above this share of the screen there is only sky, and by day that is bright enough. */
const SKY = 0.3;
/** How thick it is where words stand among the trees, and while the page is read. */
const AT_WORDS = 0.56;
const READING: Mist = [SKY, 1.1, 0.4];
/** Scrolled this far, the page has left its top; and this near its end, in screens, «اليوم» opens onto the garden. */
const AWAY = 24;
const END = 0.24;
/** After the last change to the page, before it is measured. */
const SETTLE_MS = 120;

export function mistNow(): Mist | null {
  const h = window.innerHeight;
  const long = document.documentElement.scrollHeight;
  if (window.scrollY > AWAY) return window.scrollY + h > long - h * END && document.querySelector(".u-garden-window") ? null : READING;
  let top = Infinity;
  let bottom = -Infinity;
  for (const el of document.querySelectorAll(`main :is(${WORDS})`)) {
    const box = el.getBoundingClientRect();
    if (!box.height || box.bottom < h * SKY || box.top > h) continue;
    // Those far below the first belong to another part of the page, and are read after it has moved.
    if (box.top > bottom + h * 0.16 && bottom > 0) break;
    top = Math.min(top, box.top);
    bottom = Math.max(bottom, box.bottom);
  }
  // In hundredths, so that a page settling by a point does not count as a change.
  const share = (y: number) => Math.round((y / h) * 100) / 100;
  return bottom > 0 ? [share(top), share(bottom), AT_WORDS] : null;
}

/** `on`: there is a garden to be seen behind cards, and it is day. */
export function useDayMist(on: boolean, page: string): Mist | null {
  const [mist, setMist] = React.useState<Mist | null>(null);
  React.useEffect(() => {
    if (!on) {
      setMist(null);
      return;
    }
    let timer = 0;
    const look = () => {
      const next = mistNow();
      setMist((was) => (was?.join() === next?.join() ? was : next));
    };
    const soon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(look, SETTLE_MS);
    };
    // Measuring makes the browser lay the page out, so while it scrolls only these two are asked: has it left its top, is it at its end.
    const part = () => (window.scrollY <= AWAY ? 0 : window.scrollY + window.innerHeight * (1 + END) > long ? 2 : 1);
    let long = document.documentElement.scrollHeight;
    let was = part();
    const onScroll = () => {
      const now = part();
      if (now === was) return;
      was = now;
      look();
    };
    const onSize = () => {
      long = document.documentElement.scrollHeight;
      soon();
    };
    const main = document.querySelector("main");
    const grown = main && typeof ResizeObserver !== "undefined" ? new ResizeObserver(onSize) : null;
    if (main) grown?.observe(main);
    soon();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onSize);
    return () => {
      window.clearTimeout(timer);
      grown?.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onSize);
    };
  }, [on, page]);
  return mist;
}
