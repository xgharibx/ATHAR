/** Gives the words that stand on the garden the ink they are read best in (gardenInk.ts), as the page scrolls over it. */
import * as React from "react";
import { chooseInk, GLANCE, glanceNow, lackOver, onGlance, type Box, type Glance, type Ink } from "@/components/ufuq/garden/gardenInk";

type Corner = { left: number; top: number };
/** A word, and where its letters are from the corner of the page. */
type Word = { el: HTMLElement; box: Box };

function lettersOf(el: Element, corner: Corner): Box {
  const range = document.createRange();
  range.selectNodeContents(el);
  const { left, right, top, height } = range.getBoundingClientRect();
  // Their line is taller than they are.
  return { left: left - corner.left, right: right - corner.left, top: top - corner.top + height * 0.2, bottom: top - corner.top + height * 0.85 };
}

/** The words inside `root` marked `data-ink`. */
export function findWords(root: HTMLElement): Word[] {
  const corner = root.getBoundingClientRect();
  return [...root.querySelectorAll<HTMLElement>("[data-ink]")].map((el) => ({ el, box: lettersOf(el, corner) }));
}

/** `corner`: where the page stands on the screen now. Only the words that are on it choose again. */
export function inkWords(words: Word[], glance: Glance | null, { left, top }: Corner) {
  for (const { el, box } of words) {
    if (glance && (box.bottom + top <= 0 || box.top + top >= glance.rows * GLANCE)) continue;
    const was = (el.dataset.inkNow ?? "navy") as Ink;
    const now = glance ? chooseInk(lackOver(glance, { left: box.left + left, right: box.right + left, top: box.top + top, bottom: box.bottom + top }), was) : "navy";
    if (now === was) continue;
    if (now === "navy") delete el.dataset.inkNow;
    else el.dataset.inkNow = now;
  }
}

export function useGardenInk(root: React.RefObject<HTMLElement | null>) {
  React.useEffect(() => {
    const el = root.current;
    if (!el) return;
    /** Measured when the page is laid out anew, and not as it scrolls. */
    let words: Word[] | null = null;
    let frame = 0;
    const ask = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        words ??= findWords(el);
        inkWords(words, glanceNow(), el.getBoundingClientRect());
      });
    };
    const scrolled = () => { if (glanceNow()) ask(); };
    const laidOut = () => {
      words = null;
      scrolled();
    };
    const off = onGlance(ask);
    const changes = new MutationObserver(laidOut);
    changes.observe(el, { childList: true, characterData: true, subtree: true });
    const size = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(laidOut);
    size?.observe(el);
    // Letters of another font are of another width.
    void document.fonts?.ready.then(laidOut);
    window.addEventListener("scroll", scrolled, { passive: true });
    scrolled();
    return () => {
      cancelAnimationFrame(frame);
      off();
      changes.disconnect();
      size?.disconnect();
      window.removeEventListener("scroll", scrolled);
    };
  }, [root]);
}
