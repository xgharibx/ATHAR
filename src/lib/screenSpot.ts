import { screenOnGlass } from "@/lib/onGlass";

/**
 * What stands on the screen, so that the way back finds it again. How far the
 * page was scrolled does not say it: what is off the screen is not drawn
 * (`content-visibility`) and its height is a guess until it is, so the same
 * number shows other words when the page is opened again. In al-Baqarah it was
 * several ayahs away, and in a list of cards a whole screen or two.
 */
export type Spot = {
  /** The element's own id, or the nearest one above it that has a lasting one ("" for the page itself). */
  id: string;
  /** The way down from there to it: which child, at each step. */
  path: number[];
  /** Its first words: another element that came to stand there is not it. */
  words: string;
  /** How far down the screen it stood. */
  top: number;
};

/** An id written in the code (`q2-a35`), not one React or a library makes up anew each time. */
const LASTING = /^[a-z][a-z0-9-]*$/i;

const wordsOf = (el: Element) => (el.textContent ?? "").trim().slice(0, 40);

/** How far down the page it stands, whatever motion it is drawn with (a page slides in as it opens). */
function depth(el: HTMLElement): number {
  let y = 0;
  for (let e: Element | null = el; e instanceof HTMLElement; e = e.offsetParent) y += e.offsetTop;
  return y;
}

/** Part of the page as it scrolls: not a bar that stays in its place, nor a sheet over it. */
function scrolls(el: Element, page: Element): boolean {
  for (let e: Element | null = el; e && e !== page; e = e.parentElement) {
    if (e.getAttribute("role") === "dialog" || /fixed|sticky/.test(getComputedStyle(e).position)) return false;
  }
  return true;
}

/**
 * Where on the screen it is looked for. In both halves and at many heights: in two
 * columns of cards the middle is the gap between them, and one height may be the
 * gap between two rows (on «الأسماء الحسنى» nothing was found at one place in four).
 */
const LOOKED_AT = [
  [0.5, 0.35], [0.5, 0.5], [0.7, 0.42], [0.3, 0.42], [0.5, 0.65],
  [0.7, 0.36], [0.3, 0.48], [0.7, 0.54], [0.3, 0.6], [0.7, 0.66], [0.3, 0.3],
] as const;

export function spotOnScreen(): Spot | undefined {
  const root = screenOnGlass();
  if (!root || !document.elementsFromPoint) return undefined;
  const { innerWidth: w, innerHeight: h } = window;
  for (const [across, down] of LOOKED_AT) {
    const el = document.elementsFromPoint(w * across, h * down).find((e) => root.contains(e) && e !== root);
    if (!(el instanceof HTMLElement) || el.offsetHeight > h || !scrolls(el, root)) continue;
    const words = wordsOf(el);
    if (!words) continue;
    const path: number[] = [];
    let e: Element = el;
    while (e !== root && !LASTING.test(e.id)) {
      const parent: Element | null = e.parentElement;
      if (!parent) return undefined;
      path.unshift(Array.prototype.indexOf.call(parent.children, e));
      e = parent;
    }
    return { id: e === root ? "" : e.id, path, words, top: depth(el) - window.scrollY };
  }
  return undefined;
}

/** How far the page has to scroll for it to stand where it stood; undefined while it is not there. */
export function wayToSpot({ id, path, words, top }: Spot): number | undefined {
  const root = screenOnGlass();
  let el: Element | null | undefined = id ? root?.querySelector(`#${id}`) : root;
  for (const i of path) el = el?.children[i];
  if (!(el instanceof HTMLElement) || el.offsetHeight > window.innerHeight || wordsOf(el) !== words) return undefined;
  return depth(el) - window.scrollY - top;
}
