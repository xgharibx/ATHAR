/**
 * Reads where the words are, so the stars go out behind them and only there: the
 * cards are clear, and the sky moves behind them too. Beside an Arabic letter a
 * star reads as a dot, so this matters more than any light.
 *
 * It only looks, never changes the page, and skips whatever is off the screen.
 */
import { gatherBoxes, nearestBoxes, type QuietBox } from "./skyMath";

const SKIP = "script, style, template, noscript, .sr-only, [hidden]";
/** A picture this small is an icon, and stands among words. */
const ICON = 64;
/** Words looked for at one time, and the most places kept once they are joined. */
const MOST_WORDS = 320;
export const MOST_PLACES = 160;

export type SkyWindow = { left: number; top: number; w: number; h: number };
/** What carries a place along when it scrolls: a list inside the page, the page, or nothing (the top bar). */
type Carrier = Element | "page" | null;
type Place = { box: QuietBox; carrier: Carrier; at: number };

const scrolled = (c: Carrier) => (c === null ? 0 : c === "page" ? window.scrollY : c.scrollTop);

export class QuietPlaces {
  private places: Place[] = [];
  private readonly lists = new Set<Element>();

  /** A list inside the page that was seen scrolling. True the first time. */
  noteList(el: Element): boolean {
    if (this.lists.has(el)) return false;
    this.lists.add(el);
    return true;
  }

  /** How far past the screen, up and down, the words are read: in screens. */
  private reach: [number, number] = [0.6, 0.6];

  /** `near`: only what is on the screen and a little more, for while something moves and it is read many times over. */
  read(roots: readonly (Element | null | undefined)[], view: SkyWindow, near = false) {
    this.reach = near ? [0.06, 0.06] : [0.6, 0.6];
    for (const el of this.lists) if (!el.isConnected) this.lists.delete(el);
    this.places = [];
    for (const root of roots) if (root) this.visit(root, root.matches("[data-app-topbar]") ? null : "page", view);
    // Joined here once: they move together, so scrolling only shifts them.
    this.places = this.joined();
  }

  /** The places where they are now, measured from the sky's own corner. */
  boxes(view: SkyWindow): QuietBox[] {
    const out: QuietBox[] = [];
    for (const { box, carrier, at } of this.places) {
      const y = box.y - (scrolled(carrier) - at);
      if (y + box.hh > -20 && y - box.hh < view.h + 20) out.push({ ...box, y });
    }
    return nearestBoxes(out, view.h, MOST_PLACES);
  }

  /** The words of one line and the lines of one paragraph as one place, apart for each thing that scrolls. */
  private joined(): Place[] {
    const out: Place[] = [];
    const groups = new Map<Carrier, Place[]>();
    for (const p of this.places) {
      const group = groups.get(p.carrier);
      if (group) group.push(p);
      else groups.set(p.carrier, [p]);
    }
    for (const [carrier, group] of groups) for (const box of gatherBoxes(group.map((p) => p.box))) out.push({ box, carrier, at: group[0]!.at });
    return out;
  }

  private add(r: DOMRect, view: SkyWindow, carrier: Carrier, round = 6) {
    if (r.right < view.left - 8 || r.left > view.left + view.w + 8) return;
    this.places.push({
      box: { x: r.left - view.left + r.width / 2, y: r.top - view.top + r.height / 2, hw: r.width / 2, hh: r.height / 2, round: Math.min(round, r.height / 2, r.width / 2) },
      carrier,
      at: scrolled(carrier),
    });
  }

  private visit(el: Element, carrier: Carrier, view: SkyWindow) {
    if (this.places.length >= MOST_WORDS || el.matches(SKIP)) return;
    const r = el.getBoundingClientRect();
    if (r.width || r.height) {
      if (r.width <= 1 && r.height <= 1) return;
      // A page's own reach, and half a screen more, so a short scroll needs no new look. Only up and down: the frame of a
      // strip that slides sideways may be off the screen while one of its pages is on it.
      if (r.bottom < view.top - view.h * this.reach[0] || r.top > view.top + view.h * (1 + this.reach[1])) return;
    } else if (getComputedStyle(el).display !== "contents") return;
    // The inside of the string of beads: the number is alone there.
    if (el.hasAttribute("data-sky-quiet")) {
      this.add(r, view, carrier, 999);
      return;
    }
    const tag = el.tagName.toLowerCase();
    if (tag === "svg" || tag === "img" || tag === "canvas" || tag === "video" || tag === "iframe") {
      if (r.width <= ICON && r.height <= ICON) this.add(r, view, carrier);
      return;
    }
    // What is written in a field is not text in the page.
    if (tag === "input" || tag === "textarea" || tag === "select") {
      this.add(r, view, carrier, 12);
      return;
    }
    const next = this.lists.has(el) ? el : carrier;
    for (const child of el.childNodes) {
      if (child.nodeType === Node.ELEMENT_NODE) this.visit(child as Element, next, view);
      else if (child.nodeType === Node.TEXT_NODE && child.nodeValue?.trim()) {
        const range = document.createRange();
        range.selectNodeContents(child);
        const words = range.getBoundingClientRect();
        if (words.width > 2) this.add(words, view, next);
      }
    }
  }
}
