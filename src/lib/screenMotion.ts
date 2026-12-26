/**
 * How one screen gives way to the next. Further in, the new one comes from the
 * left and the one before moves off to the right, as the pages of an Arabic
 * book turn; back, it is the other way round. The places of the bottom bar
 * give way to each other with a soft fade, and so does everything where the
 * phone asks for less motion.
 *
 * React has put the screen that is left to rest by then: its timers and sounds
 * have ended (src/components/KeptScreens.tsx). It is only seen for a moment
 * longer, held on the glass exactly as it stood, over a page that has another
 * height and is scrolled elsewhere. Nothing waits for any of this: the new
 * screen can be read, scrolled and touched from its first frame.
 */
import type { Way } from "@/lib/appHistory";
import { DUR_CLOSE, DUR_INSTANT, DUR_OPEN, DUR_QUICK, EASE_OUT, reducedMotion } from "@/lib/motion";
import { findOnGlass } from "@/lib/onGlass";

/** What gives way: a screen in its frame (the bars stay), or a whole frame with its bars. */
export type Level = "screen" | "frame";
type Change = {
  level: Level;
  /** Where the new screen comes from: further in (1), from beneath (-1), or neither: it fades in. */
  side: 1 | -1 | 0;
  /** How far the page was scrolled. */
  y: number;
};

let change: Change | null = null;
let leaving: { box: HTMLElement; held: HTMLElement; hiding: Hiding; sky: HTMLElement | null } | null = null;
let coming: HTMLElement | null = null;
/** Ends what is moving now, at once. */
let ending: (() => void) | null = null;

/**
 * One melts into the other: a page has no ground of its own (the sky or the
 * garden lies under all of them), so if one were gone before the other is there,
 * the screen would be empty between them, and flash.
 */
const COMES_MS = DUR_INSTANT;
const GOES = { delay: DUR_INSTANT / 4, duration: DUR_INSTANT * 1.25 };

/**
 * What leaves may be a whole surah, and none of it changes: so nothing is done
 * that would make the browser check all of it again. A change of the `style`
 * attribute does (some rules look for colours in there), and so does what is
 * inherited (`inert`, `pointer-events`). Hence a style sheet for where it
 * stands, and `wear` for the rest.
 */
let standing: CSSStyleSheet | null = null;
const stands: { [level in Level]?: string } = {};
function standAt(level: Level, padding: string): void {
  // The same for nearly every move: what a page is scrolled does not change where it begins.
  if (stands[level] === padding) return;
  stands[level] = padding;
  if (!standing) {
    standing = new CSSStyleSheet();
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, standing];
  }
  standing.replaceSync(Object.entries(stands).map(([of, at]) => `.${of}[data-leaving] > .held { padding: ${at}; }`).join("\n"));
}
/** Gives an element a style for as long as the motion plays. */
const wear = (el: HTMLElement, style: { [property: string]: string }): Animation =>
  el.animate([style, style], { duration: 0, fill: "forwards" });

/**
 * React hides what it puts to rest with a `display: none` in its `style`, and may
 * do so again a moment later (it goes over what is hidden once more, when it has
 * time). Until the screen has left that is only noted here.
 */
type Hiding = { hidden: Set<HTMLElement>; stop: () => void };
let hiding: Hiding | null = null;
function noteHiding(parts: Array<Element | null>): Hiding {
  const hidden = new Set<HTMLElement>();
  const watched = parts.filter((el): el is HTMLElement => el instanceof HTMLElement);
  for (const el of watched) {
    el.style.setProperty = (name, value, priority) => {
      if (name === "display" && value === "none") hidden.add(el);
      else CSSStyleDeclaration.prototype.setProperty.call(el.style, name, value, priority);
    };
  }
  return {
    hidden,
    stop: () => {
      for (const el of watched) delete (el.style as { setProperty?: unknown }).setProperty;
      for (const el of hidden) el.style.setProperty("display", "none", "important");
      hidden.clear();
    },
  };
}

/** The Quran section's own sky is drawn in <body>, apart from its page (Quran2Shell.tsx): it comes and goes with it. */
const skyOnGlass = (but?: HTMLElement | null): HTMLElement | null =>
  [...document.querySelectorAll<HTMLElement>(".q2-backdrop")].find((el) => el !== but && el.style.display !== "none") ?? null;
let sky: HTMLElement | null = null;

/** Nothing slides where the phone, or the app's own setting, asks for less motion. */
const calm = () => reducedMotion() || document.documentElement.classList.contains("reduce-motion");

/** The next of a row (a surah, a hadith) comes as what lies further in does, and the previous as what lies beneath. */
function turned(from: string, to: string): 1 | -1 | 0 {
  const [a, b] = [from.split("/"), to.split("/")];
  const at = a.findIndex((part, i) => part !== b[i]);
  const by = at < 0 || a.length !== b.length ? NaN : Number(b[at]) - Number(a[at]);
  return by > 0 ? 1 : by < 0 ? -1 : 0;
}

/** Whether anything is seen of a move at all. (A swipe has shown the next screen already.) */
export const isSeen = (way: Way | undefined): boolean =>
  way !== undefined && way !== "still" && typeof Element.prototype.animate === "function" && !document.hidden;

/** Nothing is left of a move that came to nothing. */
function forget(): void {
  hiding?.stop();
  hiding = null;
  change = null;
  leaving = null;
  coming = null;
  sky = null;
}

/** The printed page turns under the finger, with a motion of its own. */
const TURNS_ITSELF = /^\/quran\/page(\/|$)/;

/**
 * Right before another screen is put in the page, in the place of the one at
 * `from`: how that one stands. `stays`: it is the same one, gone on to the next
 * of its row (the reader, to another surah), and is not seen leaving itself.
 */
export function beforeChange(way: Way, level: Level, from: string, to: string, stays = false): void {
  ending?.();
  forget();
  if (!isSeen(way) || (stays && TURNS_ITSELF.test(to))) return;
  const box = document.querySelector<HTMLElement>(level === "frame" ? ".frame[data-on]" : ".frame[data-on] .screen[data-on]");
  if (!box?.firstElementChild) return;
  const y = window.scrollY;
  change = { level, side: calm() ? 0 : way === "on" ? 1 : way === "back" ? -1 : way === "next" ? turned(from, to) : 0, y };
  if (stays) {
    coming = box;
    return;
  }
  const { top, left, right } = box.getBoundingClientRect();
  // The box will be the glass itself; within it, one that scrolls stands as the page stood, so that what sticks to its bars still does.
  standAt(level, `${Math.round(top + y)}px ${document.documentElement.clientWidth - right}px ${window.innerHeight}px ${left}px`);
  sky = skyOnGlass();
  hiding = noteHiding([...box.firstElementChild.children, sky]);
}

/** React has just put to rest what is in `box`: it stays to be seen for a moment, out of the page's flow. */
export function leaves(box: HTMLElement, level: Level): void {
  const held = box.firstElementChild as HTMLElement | null;
  if (change?.level !== level || !hiding?.hidden.size || !held) return;
  box.setAttribute("data-leaving", "");
  box.setAttribute("aria-hidden", "true");
  leaving = { box, held, hiding, sky };
  hiding = null;
}

/** The screen in `box` is on the glass now. */
export function arrives(box: HTMLElement): void {
  if (change) coming = box;
}

/** What is fixed to the glass within a page (`position: fixed`; a test keeps this list whole). A page that moves would take it along, to another place. */
export const FIXED = ".fixed, .is-fixed, .q2-player, .q2-mushaf.is-full, .shorts-root, .shorts-lib, .sebha-focus";

/** Holds such an element where it stands on the glass, while `page` moves. */
function hold(el: HTMLElement, page: DOMRect): Animation {
  const { offsetTop, offsetLeft, offsetWidth, offsetHeight } = el;
  const at = { inset: "auto", top: `${offsetTop - page.top}px`, left: `${offsetLeft - page.left}px` };
  return wear(el, { ...at, width: `${offsetWidth}px`, height: `${offsetHeight}px` });
}

/**
 * A page that comes with a motion comes whole: what would fade in on it by
 * itself, one part after the other, is there from the start. (What is drawn
 * later, once its text has arrived, still comes in softly.)
 */
function comeWhole(page: HTMLElement): void {
  for (const animation of page.getAnimations({ subtree: true })) {
    const { effect } = animation;
    if (!(animation instanceof CSSAnimation) || !(effect instanceof KeyframeEffect) || effect.getComputedTiming().endTime === Infinity) continue;
    if (effect.getKeyframes()[0]?.opacity === "0") animation.finish();
  }
}

/**
 * Once the new screen is in the page and in its place, before it is drawn.
 * `left` runs when the one before has gone, unless another move comes first.
 */
export function play(left?: () => void): void {
  const now = change;
  const out = leaving;
  const screen = coming;
  const page = screen?.querySelector<HTMLElement>(":scope > .held > .route-page-wrapper");
  forget();
  if (!now || !page) {
    left?.();
    return;
  }
  const moves: Animation[] = [];
  const worn: Animation[] = [];
  const undo: Array<() => void> = [];
  // In a right-to-left app, what lies further in lies to the left.
  const from = now.side * (document.documentElement.dir === "ltr" ? 1 : -1) * Math.min(90, window.innerWidth * 0.2);
  const length = !from ? DUR_QUICK : now.side < 0 ? DUR_CLOSE : DUR_OPEN;

  /** The one before is hidden now, as React had asked. */
  const gone = () => {
    out?.hiding.stop();
    out?.box.removeAttribute("data-leaving");
    out?.box.removeAttribute("aria-hidden");
  };

  // First all that is written, then what has to be measured: the page is laid out once.
  // The new page lies over the one that leaves: it is there for the finger too.
  screen!.setAttribute("data-coming", "");
  undo.push(() => screen!.removeAttribute("data-coming"));
  if (out) {
    // The keyboard goes with it. (React gives the focus back to what had it, so not before.)
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && out.box.contains(focused)) focused.blur();
    out.held.scrollTop = now.y;
    // The app's bar is the new page's already, and may be clear: what leaves does not show through it.
    const bar = now.level === "screen" ? (findOnGlass("[data-app-topbar]")?.getBoundingClientRect().bottom ?? 0) : 0;
    if (bar > 0) worn.push(wear(out.box, { clipPath: `inset(${bar}px 0 0)` }));
    undo.push(gone);
  }
  // A sky that only one of them has fades with it.
  const { body } = document;
  const say = (what: string, value = "") => {
    if (body.hasAttribute(what)) return;
    body.setAttribute(what, value);
    undo.push(() => body.removeAttribute(what));
  };
  const [was, is] = [out?.sky, skyOnGlass(out?.sky)];
  if (was && now.level === "frame") {
    // The frame that is come to has a ground of its own. The one that leaves keeps the look it had over that sky.
    worn.push(wear(was, { visibility: "hidden" }));
    say("data-quran-sky", was.dataset.palette);
  } else if (was && is) worn.push(wear(was, { visibility: "hidden" }));
  else if (was) moves.push(was.animate({ opacity: [1, 0] }, { ...GOES, easing: "linear", fill: "forwards" }));
  else if (is && out && now.level === "screen") {
    moves.push(is.animate({ opacity: [0, 1] }, { duration: COMES_MS, easing: "linear" }));
    say("data-sky-comes");
  }
  comeWhole(page);
  if (from) {
    const at = page.getBoundingClientRect();
    for (const el of page.querySelectorAll<HTMLElement>(FIXED)) if (getComputedStyle(el).position === "fixed") worn.push(hold(el, at));
  }
  if (out) {
    const fade = out.box.animate({ opacity: [1, 0] }, { ...GOES, easing: "linear", fill: "forwards" });
    moves.push(fade);
    // A frame lies over the one that comes, and would keep the finger from it: faded, it is gone.
    // (It does not move: it has a ground, whose edge would be seen.)
    if (now.level === "frame") fade.finished.then(gone, () => undefined);
    else if (from) moves.push(out.box.animate({ transform: ["none", `translate3d(${-from / 2}px, 0, 0)`] }, { duration: length, easing: EASE_OUT, fill: "forwards" }));
  }
  // (Where nothing is seen leaving, the new page is there at once, or the screen would be empty for a moment.)
  moves.push(page.animate({ opacity: [out ? 0 : 0.4, 1] }, { duration: COMES_MS, easing: "linear" }));
  if (from) moves.push(page.animate({ transform: [`translate3d(${from}px, 0, 0)`, "none"] }, { duration: length, easing: EASE_OUT }));

  let over = false;
  const end = (meanwhile: boolean) => {
    if (over) return;
    over = true;
    ending = null;
    window.clearTimeout(timer);
    // One that does not wait beneath is taken away as it is, before it is hidden: the new one may use its colours (an SVG's, by name).
    if (!meanwhile) left?.();
    for (const back of undo) back();
    for (const it of [...moves, ...worn]) it.cancel();
  };
  // (A page that goes out of sight may never hear that its animations have ended.)
  const timer = window.setTimeout(() => end(false), length + 400);
  ending = () => end(true);
  Promise.all(moves.map((move) => move.finished)).then(() => end(false), () => undefined);
}
