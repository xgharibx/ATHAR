/**
 * The app's one history. Every way back asks it: the phone's button, the
 * iPhone's swipe, the browser's button and the arrow drawn on a page
 * (src/lib/backStack.ts), so all of them lead to the same place.
 *
 * `history.length` cannot say how many screens lie beneath: it counts every
 * step ever taken and never goes down, so an app opened from a widget was
 * left with a dead back button. Here each place carries its own depth, and the
 * screens beneath it, in `history.state`; that survives a reload too.
 *
 * The router (src/components/AppRouter.tsx) runs on it. No other file moves
 * through the browser's history by itself (tests/appHistory.test.tsx).
 */
import type { Location, NavigationType, Navigator, To } from "react-router-dom";
import { screenAbove } from "@/lib/screenAbove";
import { spotOnScreen, type Spot } from "@/lib/screenSpot";
import { reducedMotion } from "@/lib/motion";

/** React Router's names for the three kinds of move (types only: this file stands without the router). */
const MOVE = { pop: "POP" as NavigationType, push: "PUSH" as NavigationType, replace: "REPLACE" as NavigationType };
export type Move = { action: NavigationType; location: Location };

type Place = {
  /** What a page passed along (`navigate(to, { state })`). */
  usr: unknown;
  key: string;
  /** How many screens lie beneath this one. */
  idx: number;
  /** Their addresses, the lowest first ("" where it is not known). */
  under: string[];
};

const address = () => window.location.pathname + window.location.search + window.location.hash;
/** An address without its query and its last slash: which screen it is. */
const screenOf = (path: string) => path.split(/[?#]/, 1)[0]!.replace(/(.)\/+$/, "$1");
const newKey = () => Math.random().toString(36).slice(2, 10);

function here(): Place {
  const s = (window.history.state ?? {}) as Partial<Place>;
  const idx = typeof s.idx === "number" ? s.idx : 0;
  const under = Array.isArray(s.under) ? s.under : [];
  return { usr: s.usr ?? null, key: s.key ?? "default", idx, under: Array.from({ length: idx }, (_, i) => under[i] ?? "") };
}

/** Lays `screens` here, each over the one before it, on top of `under`. The last is the one to be seen. */
function lay(screens: string[], under: string[], usr: unknown = null, key = newKey()): void {
  screens.forEach((url, i) => {
    const seen = i === screens.length - 1;
    const beneath = [...under, ...screens.slice(0, i)];
    const place: Place = { usr: seen ? usr : null, key: seen ? key : newKey(), idx: beneath.length, under: beneath };
    if (i === 0) window.history.replaceState(place, "", url);
    else window.history.pushState(place, "", url);
  });
}

/** The place the app knows it is in: an address that comes from outside the app is told apart from it. */
let last: Place & { path: string } = { usr: null, key: "default", idx: 0, under: [], path: "/" };
let action: NavigationType = MOVE.pop;
let listener: ((move: Move) => void) | null = null;
let openedFromOutside: (() => void) | null = null;

/** The app is somewhere else now: the router shows it. */
function tell(next: NavigationType): void {
  action = next;
  last = { ...here(), path: address() };
  listener?.(currentMove());
}

export function currentMove(): Move {
  const { usr, key } = here();
  const { pathname, search, hash } = window.location;
  return { action, location: { pathname, search, hash, state: usr, key } };
}

/** The router listens here (one at a time). */
export function listenToMoves(next: (move: Move) => void): () => void {
  listener = next;
  return () => {
    if (listener === next) listener = null;
  };
}

// ── Where each screen was left ───────────────────────────────────────────────

/** How far a screen was scrolled, and what stood on it there. */
export type Left = { y: number; spot?: Spot };

const LEFT_KEY = "athar_left_v1";
/** Places remembered at most. */
const LEFT_KEEP = 60;
let places: Map<string, Left> | null = null;
/** The same by screen, whichever place it was in: a tab opens there again. */
const leftAt = new Map<string, Left>();
/** The place on screen. For a moment it is still the one before, while the next page is being made ready. */
let shown: string | null = null;

function savedPlaces(): Map<string, Left> {
  if (places) return places;
  places = new Map();
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(LEFT_KEY) ?? "[]");
    if (Array.isArray(saved)) {
      for (const [key, left] of saved as Array<[unknown, Partial<Left> | null]>) {
        if (typeof key === "string" && Number.isFinite(left?.y)) places.set(key, left as Left);
      }
    }
  } catch {
    // Storage unavailable or not ours: nothing remembered.
  }
  return places;
}

/** Remembers where the screen being left stands. */
function noteLeft(): void {
  if (shown !== last.key) return;
  const all = savedPlaces();
  const y = Math.max(0, Math.round(window.scrollY));
  const left: Left = y > 0 ? { y, spot: spotOnScreen() } : { y };
  all.delete(last.key);
  all.set(last.key, left);
  leftAt.set(screenOf(last.path), left);
  for (const key of all.keys()) {
    if (all.size <= LEFT_KEEP) break;
    all.delete(key);
  }
  try {
    sessionStorage.setItem(LEFT_KEY, JSON.stringify([...all]));
  } catch {
    // Kept in memory only.
  }
}

/** The place `key` is on screen now. Returns where it was left; undefined for one not seen before. */
export function placeShown(key: string): Left | undefined {
  shown = key;
  return savedPlaces().get(key);
}

/** Whether the place `key` was left before, and so is come back to now. */
export const wasLeft = (key: string): boolean => savedPlaces().has(key);

/** To the top of the page, as phones do it: quick from however far. */
export function scrollToTop(): void {
  if (window.scrollY <= 0) return;
  const near = window.innerHeight * 1.5;
  if (reducedMotion()) {
    window.scrollTo({ top: 0, behavior: "instant" });
    return;
  }
  if (window.scrollY > near) window.scrollTo({ top: near, behavior: "instant" });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ── On and in place ──────────────────────────────────────────────────────────

const href = (to: To) => (typeof to === "string" ? to : (to.pathname ?? "/") + (to.search ?? "") + (to.hash ?? ""));

/**
 * The whole address, always the app's own: `//name` is a path here, never
 * another site. (From the page's address and not its origin, which is "null"
 * where an app has a scheme of its own, as on the iPhone.)
 */
function urlOf(to: To): URL {
  const path = href(to).replace(/ $/, "%20");
  return new URL(/^[\\/]{2}/.test(path) ? `/.${path}` : path, window.location.href);
}

function push(to: To, state: unknown = null, left?: Left): void {
  const url = urlOf(to).href;
  // The same address again is the same screen, not one more on top of it.
  if (url === window.location.href) {
    replace(to, state);
    return;
  }
  noteLeft();
  const { idx, under } = here();
  const place: Place = { usr: state, key: newKey(), idx: idx + 1, under: [...under, address()] };
  if (left) savedPlaces().set(place.key, left);
  try {
    window.history.pushState(place, "", url);
  } catch (error) {
    if (error instanceof DOMException && error.name === "DataCloneError") throw error;
    // Safari allows so many in a few seconds, and then none: the page is loaded instead, as React Router does.
    window.location.assign(url);
    return;
  }
  tell(MOVE.push);
}

function replace(to: To, state: unknown = null, left?: Left): void {
  // The page may stay as it is: a tab or a filter, written in its address.
  const url = urlOf(to);
  const stays = screenOf(url.pathname) === screenOf(address());
  if (!stays) noteLeft();
  const { key: old, idx, under } = here();
  const place: Place = { usr: state, key: newKey(), idx, under };
  window.history.replaceState(place, "", url.href);
  // The place that was here is no more.
  savedPlaces().delete(old);
  if (left) savedPlaces().set(place.key, left);
  if (stays && shown === old) shown = place.key;
  tell(MOVE.replace);
}

// ── Back ─────────────────────────────────────────────────────────────────────

/** A way back that is under way, until the browser says it has arrived. `then` is done there, instead of showing it. */
let trip: { steps: number; timer: number; then?: () => void } | null = null;
/** A browser answers within a few milliseconds; after this long it has no such place. */
const LOST_MS = 900;

function travel(steps: number, then?: () => void): void {
  noteLeft();
  trip = { steps, then, timer: window.setTimeout(lost, LOST_MS) };
  window.history.go(steps);
}

/**
 * A browser keeps only so many steps (50 in Chrome and on Android) and drops
 * the oldest without a word: asked to go to one of those it does nothing, and
 * back would be dead again. The place knows what lay beneath it, so this one
 * becomes that one.
 */
function lost(): void {
  if (!trip) return;
  const { idx, under } = here();
  const to = Math.max(0, idx + trip.steps);
  lay([under[to] || screenAbove(address())], under.slice(0, to));
  onPop();
}

/** One way back at a time: what is asked for meanwhile is done on arriving (the last thing asked). */
function settled(move: () => void): void {
  if (trip) trip.then = move;
  else move();
}

function onPop(): void {
  const arrived = trip;
  if (arrived) window.clearTimeout(arrived.timer);
  trip = null;
  noteLeft();
  if (typeof (window.history.state as Partial<Place> | null)?.idx !== "number") {
    adopt();
    return;
  }
  if (arrived?.then) {
    last = { ...here(), path: address() };
    const { key } = last;
    arrived.then();
    // Gone on from here; otherwise this is the place.
    if (trip || here().key !== key) return;
  }
  tell(MOVE.pop);
}

/**
 * An address put here by the phone's own code (a widget or a notification
 * touched while the app is open: AtharActivity, AppDelegate), or a link to a
 * part of this page: it gets its depth.
 */
function adopt(): void {
  const { idx, under, path } = last;
  const to = address();
  const samePage = screenOf(to) === screenOf(path);
  lay([to], [...under, path]);
  if (samePage && path === screenOf(path) && !window.location.hash) {
    // The page that is open, asked for something else (`/ask?review=1`): in its place, not on top of itself.
    travel(-1, () => replace(to));
    return;
  }
  if (!samePage) openedFromOutside?.();
  if (to === "/" && (under[0] ?? path) === "/") {
    // The home lies beneath: back to it.
    travel(-(idx + 1));
    return;
  }
  // Over the home, with the screen above it in between, as when it opens the app.
  const above = screenAbove(to);
  if (screenOf(path) === "/" && above !== "/") lay([above, to], [...under, path]);
  tell(MOVE.pop);
}

export const appNavigator: Navigator = {
  createHref: href,
  createURL: urlOf,
  encodeLocation: (to) => {
    const { pathname, search, hash } = urlOf(to);
    return { pathname, search, hash };
  },
  go: (steps) => void (steps === -1 ? pageBack() : window.history.go(steps)),
  push: (to, state) => push(to, state),
  replace: (to, state) => replace(to, state),
};

let started = false;
/**
 * Before the app draws. In the phone apps (`app`), a screen opened first by a
 * widget, a shortcut or a shared link gets the screen above it and the home
 * laid beneath, as Android and iOS ask: back then goes up through them, and
 * from the home out of the app. A website's visitor came from another page, so
 * nothing is laid beneath theirs.
 */
export function startAppHistory(options: { app: boolean; onOpenedFromOutside?: () => void }): void {
  if (started) return;
  started = true;
  openedFromOutside = options.onOpenedFromOutside ?? null;
  // Where each place was left is found again by the app (useScrollPlace), once the page is there.
  // Apple's browsers and web views go on finding it too: told not to, the swipe back uncovers a
  // blank page, not the picture of the one beneath, and can hold the screen still for seconds.
  if (!/^Apple/.test(navigator.vendor)) window.history.scrollRestoration = "manual";
  const state = window.history.state as Partial<Place> | null;
  if (typeof state?.idx !== "number") {
    const path = address();
    const above = screenAbove(path);
    const beneath = !options.app || screenOf(path) === "/" ? [] : above === "/" ? ["/"] : ["/", above];
    lay([...beneath, path], [], state?.usr, "default");
  }
  last = { ...here(), path: address() };
  window.addEventListener("popstate", onPop);
  window.addEventListener("pagehide", noteLeft);
}

/** Tests only: as if the page had just been opened. */
export function resetAppHistoryForTests(): void {
  window.removeEventListener("popstate", onPop);
  window.removeEventListener("pagehide", noteLeft);
  if (trip) window.clearTimeout(trip.timer);
  started = false;
  trip = null;
  listener = null;
  openedFromOutside = null;
  places = null;
  shown = null;
  leftAt.clear();
  action = MOVE.pop;
}

// ── Ways to move ─────────────────────────────────────────────────────────────

/**
 * One screen back. With nothing beneath (a shared link on the website), to the
 * screen this one belongs under. False only on the home, with nothing left to
 * go back to.
 */
export function pageBack(): boolean {
  if (trip) {
    // Pressed again before the first press has arrived: one more, but not out of the app.
    if (here().idx + trip.steps > 0) trip.then = () => void pageBack();
    return true;
  }
  if (here().idx > 0) travel(-1);
  else if (window.location.pathname === "/") return false;
  else replace(screenAbove(address()));
  return true;
}

/** Where a screen lies beneath this one: its depth, or -1. */
const depthOf = (path: string) => here().under.map(screenOf).lastIndexOf(screenOf(path));

/**
 * To a screen this one may lie above: the home, a book's index, a breadcrumb.
 * Back to it where it is beneath, and otherwise on to it.
 */
export function upTo(path: string): void {
  settled(() => {
    const at = depthOf(path);
    if (screenOf(address()) === screenOf(path)) scrollToTop();
    else if (at >= 0) travel(at - here().idx);
    else push(path);
  });
}

/** Ends a screen that back must not find again (a session), at `path`. */
export function endAt(path: string): void {
  settled(() => {
    const at = depthOf(path);
    if (at >= 0) travel(at - here().idx);
    else replace(path);
  });
}

/**
 * Closes a sheet that has an address of its own (`?juz=3`), leaving the page at
 * `path`: back to it where the sheet was opened from there, so that no empty
 * step is left under back, and otherwise in its place.
 */
export function closeTo(path: string): void {
  settled(() => {
    // Closed already, or another screen has been opened over it meanwhile.
    if (address() === path || screenOf(address()) !== screenOf(path)) return;
    if (here().under.at(-1) === path) travel(-1);
    else replace(path);
  });
}

const within = (path: string, prefix: string) => screenOf(path) === prefix || screenOf(path).startsWith(`${prefix}/`);

/** Leaves a whole section (`prefix`) for the screen it was opened from. */
export function leaveSection(prefix: string): void {
  settled(() => {
    const { idx, under } = here();
    let at = idx - 1;
    while (at >= 0 && (under[at] === "" || within(under[at]!, prefix))) at--;
    if (at >= 0) travel(at - idx);
    else if (idx > 0) travel(-idx, () => replace("/"));
    else replace("/");
  });
}

/** A tab inside a section (`prefix`). They stand side by side: back from any of them leaves the section. */
export function openSibling(path: string, prefix: string): void {
  settled(() => {
    const { idx, under } = here();
    let first = idx;
    while (first > 0 && within(under[first - 1]!, prefix)) first--;
    const open = () => replace(path, null, leftAt.get(path));
    if (screenOf(address()) === path) scrollToTop();
    else if (first < idx) travel(first - idx, open);
    else open();
  });
}

/**
 * A place of the bottom bar. They stand side by side, so they never pile up
 * under back: one press from any of them is the home. Each opens where it was
 * left. The one already open goes back to its first screen, and from there to
 * the top of the page.
 */
export function openTab(root: string, tabOf: (path: string) => string): void {
  settled(() => {
    const now = screenOf(address());
    const at = tabOf(now) === tabOf(root) ? depthOf(root) : -1;
    // (A talk is «اسأل أثر» too, `/ask?talk=…`, and lies above its first screen.)
    if (address() === root || (now === root && at < 0)) scrollToTop();
    else if (at >= 0) travel(at - here().idx);
    else takeTab(root);
  });
}

/** Opens `root` as the only screen over the home. */
function takeTab(root: string): void {
  const { idx, under } = here();
  if (idx > 0 && screenOf(under[0]!) === root) travel(-idx);
  else if (idx > 1) travel(1 - idx, () => takeTab(root));
  else if (idx === 1) replace(root, null, leftAt.get(root));
  else push(root, null, leftAt.get(root));
}
