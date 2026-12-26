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
 * Each place of the bottom bar keeps what is open in it while another one is
 * looked at, and a phone that closed the app opens it again where it was
 * (src/lib/lastOpen.ts).
 *
 * The router (src/components/AppRouter.tsx) runs on it. No other file moves
 * through the browser's history by itself (tests/appHistory.test.tsx).
 */
import type { Location, NavigationType, Navigator, To } from "react-router-dom";
import { withoutBackPictures } from "@/lib/backPictures";
import { rememberOpen, takeLastOpen } from "@/lib/lastOpen";
import { screenAbove } from "@/lib/screenAbove";
import { spotOnScreen, type Spot } from "@/lib/screenSpot";
import { reducedMotion } from "@/lib/motion";

/** React Router's names for the three kinds of move (types only: this file stands without the router). */
const MOVE = { pop: "POP" as NavigationType, push: "PUSH" as NavigationType, replace: "REPLACE" as NavigationType };
/**
 * How a screen takes the place of the one on the glass: further in ("on"), back
 * out, or beside it ("across": the bottom bar, a widget). "next": the next or
 * the previous of a row, in its place. "still": without a motion (the first
 * screen, and what a swipe has uncovered already).
 */
export type Way = "on" | "back" | "across" | "next" | "still";
export type Move = {
  action: NavigationType;
  way: Way;
  location: Location;
  /** The places that can still be come back to, by back or by the bottom bar (their keys), and this one. */
  live: ReadonlySet<string>;
};

type Place = {
  /** What a page passed along (`navigate(to, { state })`). */
  usr: unknown;
  key: string;
  /** How many screens lie beneath this one. */
  idx: number;
  /** Their addresses, the lowest first ("" where it is not known). */
  under: string[];
  /** And their keys. */
  keys: string[];
};
/** A screen in the history: its address, the place it stands at, and what was passed along to it. */
export type Layer = { path: string; key: string; usr: unknown };

const address = () => window.location.pathname + window.location.search + window.location.hash;
/** An address without its query and its last slash: which screen it is. */
const screenOf = (path: string) => path.split(/[?#]/, 1)[0]!.replace(/(.)\/+$/, "$1");
const newKey = () => Math.random().toString(36).slice(2, 10);

const layer = (path: string, usr: unknown = null, key = newKey()): Layer => ({ path, key, usr });

function here(): Place {
  const s = (window.history.state ?? {}) as Partial<Place>;
  const idx = typeof s.idx === "number" ? s.idx : 0;
  const each = (list: unknown): string[] => Array.from({ length: idx }, (_, i) => (Array.isArray(list) ? (list[i] as string | undefined) : undefined) ?? "");
  return { usr: s.usr ?? null, key: s.key ?? "default", idx, under: each(s.under), keys: each(s.keys) };
}

/** What was passed along to the places beneath: their own state cannot be read from here. */
const passed = new Map<string, unknown>();

/** The screens beneath the one that is open, the lowest first. */
const beneath = (place: Pick<Place, "under" | "keys"> = here()): Layer[] =>
  place.under.map((path, i) => layer(path, passed.get(place.keys[i]!), place.keys[i]));

/** The screen that is open. */
const open = (): Layer => layer(address(), here().usr, here().key);

function put(how: "pushState" | "replaceState", { path, key, usr }: Layer, under: Layer[]): void {
  const place: Place = { usr, key, idx: under.length, under: under.map((l) => l.path), keys: under.map((l) => l.key) };
  window.history[how](place, "", path);
  if (usr != null) passed.set(key, usr);
}

/**
 * Lays `screens` one over the other on top of `under`, the first in the place
 * that is open, or (`over`) on top of it. The last is the one to be seen.
 */
function lay(screens: Layer[], under: Layer[], over = false): void {
  screens.forEach((screen, i) => put(i === 0 && !over ? "replaceState" : "pushState", screen, [...under, ...screens.slice(0, i)]));
}

/** The place the app knows it is in: an address that comes from outside the app is told apart from it. */
let last: Place & { path: string } = { usr: null, key: "default", idx: 0, under: [], keys: [], path: "/" };
let action: NavigationType = MOVE.pop;
let way: Way = "still";
/** The place on the glass, and how deep it lies. The one asked for last may still be on its way. */
let glass: string | null = null;
let depth = 0;
let listener: ((move: Move) => void) | null = null;
let openedFromOutside: (() => void) | null = null;
let closeOpen: (() => boolean) | null = null;
/** src/lib/backStack.ts says here how what is open is closed (true: something was): the browser's own back does that first, too. */
export function closesFirst(close: () => boolean): void {
  closeOpen = close;
}

/** The app is somewhere else now: the router shows it. How, follows from where that lies, unless `as` says so. */
function tell(next: NavigationType, as?: Way): void {
  action = next;
  last = { ...here(), path: address() };
  way = as ?? (last.idx > depth ? "on" : last.idx < depth ? "back" : "next");
  listener?.(currentMove());
}

export function currentMove(): Move {
  const { usr, key } = here();
  const { pathname, search, hash } = window.location;
  return { action, way, location: { pathname, search, hash, state: usr, key }, live: livePlaces() };
}

function livePlaces(): ReadonlySet<string> {
  const { key, keys } = here();
  const live = new Set([...keys, key]);
  for (const screens of tabs.values()) for (const screen of screens) live.add(screen.key);
  return live;
}

/** The screen that back leads to, and how far it was scrolled; null where none lies beneath, or a move is under way. */
export function nextBeneath(): { key: string; y: number } | null {
  const { idx, keys, key } = here();
  if (trip || idx === 0 || (glass !== null && glass !== key)) return null;
  const beneath = keys[idx - 1]!;
  return { key: beneath, y: savedPlaces().get(beneath)?.y ?? 0 };
}

/** The addresses of the screens beneath this one, the lowest first. */
export const lyingBeneath = (): string[] => here().under;

/** The router has drawn the screen at the place `key`. */
export function drawn(key: string): void {
  if (key !== here().key) return;
  glass = key;
  depth = here().idx;
}

/** The router listens here (one at a time). */
export function listenToMoves(next: (move: Move) => void): () => void {
  listener = next;
  return () => {
    if (listener === next) listener = null;
  };
}

// ── Where each screen was left ───────────────────────────────────────────────

/** How far a screen was scrolled, what stood on it there, and the rows of its long list (keepRows). */
export type Left = { y: number; spot?: Spot; rows?: unknown };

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

/**
 * A long list as it was left, by its place: the height of every row seen. Only
 * the rows on screen exist, so without them the way back into the middle of a
 * book would find other hadiths there.
 */
const rows = new Map<string, unknown>();
const ROWS_KEPT = 8;
export function keepRows(key: string, state: unknown): void {
  rows.delete(key);
  rows.set(key, state);
  if (rows.size > ROWS_KEPT) rows.delete(rows.keys().next().value!);
}
export const keptRows = (key: string): unknown => rows.get(key) ?? savedPlaces().get(key)?.rows;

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

/** The screen opened last is still on its way: the one it was opened from is on the glass. */
const opening = () => way === "on" && glass !== null && glass !== here().key;

function push(to: To, state: unknown = null, left?: Left): void {
  const url = urlOf(to).href;
  if (opening()) {
    // Asked for twice (a double tap) it comes once; and another one asked for meanwhile comes in its place.
    if (url !== window.location.href) replace(to, state, left);
    return;
  }
  // The same address again is the same screen, not one more on top of it.
  if (url === window.location.href) {
    replace(to, state);
    return;
  }
  noteLeft();
  const next = layer(url, state);
  if (left) savedPlaces().set(next.key, left);
  try {
    put("pushState", next, [...beneath(), open()]);
  } catch (error) {
    if (error instanceof DOMException && error.name === "DataCloneError") throw error;
    // Safari allows so many in a few seconds, and then none: the page is loaded instead, as React Router does.
    window.location.assign(url);
    return;
  }
  tell(MOVE.push);
}

function replace(to: To, state: unknown = null, left?: Left, as?: Way): void {
  // The page may stay as it is: a tab or a filter, written in its address.
  const url = urlOf(to);
  const stays = screenOf(url.pathname) === screenOf(address());
  if (!stays) noteLeft();
  const { key: old } = here();
  const next = layer(url.href, state);
  put("replaceState", next, beneath());
  // The place that was here is no more.
  savedPlaces().delete(old);
  passed.delete(old);
  if (left) savedPlaces().set(next.key, left);
  if (stays && shown === old) shown = next.key;
  const tab = roots.get(old);
  if (stays && tab) roots.set(next.key, tab);
  roots.delete(old);
  tell(MOVE.replace, as);
}

// ── Back ─────────────────────────────────────────────────────────────────────

/** A way back that is under way, until the browser says it has arrived. `then` is done there, instead of showing it. */
let trip: { steps: number; timer: number; then?: () => void; as?: Way } | null = null;
/** A browser answers within a few milliseconds; after this long it has no such place. */
const LOST_MS = 900;

function travel(steps: number, then?: () => void, as?: Way): void {
  noteLeft();
  trip = { steps, then, as, timer: window.setTimeout(lost, LOST_MS) };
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
  const under = beneath();
  const to = Math.max(0, under.length + trip.steps);
  lay([under[to]?.path ? under[to] : layer(screenAbove(address()))], under.slice(0, to));
  onPop();
}

/** One way back at a time: what is asked for meanwhile is done on arriving (the last thing asked). */
function settled(move: () => void): void {
  if (trip) trip.then = move;
  else move();
}

/**
 * A step the browser took by itself: the iPhone's swipe has uncovered the page
 * beneath already, and so have the gestures of other browsers, which say so.
 */
const uncovered = (event?: PopStateEvent) =>
  event !== undefined && ((event as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true || /^Apple/.test(navigator.vendor));

function onPop(event?: PopStateEvent): void {
  const arrived = trip;
  if (arrived) window.clearTimeout(arrived.timer);
  trip = null;
  const to = (window.history.state as Partial<Place> | null)?.idx;
  if (!arrived && typeof to === "number" && to < last.idx && closeOpen?.()) {
    // The browser's back, with a sheet open: that has closed, and the page stays. The browser has gone already, and is sent back.
    trip = { steps: last.idx - to, then: () => undefined, timer: window.setTimeout(() => (trip = null), LOST_MS) };
    window.history.go(last.idx - to);
    return;
  }
  noteLeft();
  if (typeof (window.history.state as Partial<Place> | null)?.idx !== "number") {
    adopt();
    return;
  }
  // The first screen of a place of the bar, left by back: it waits, as it is, for its place to be touched again.
  for (const screen of [...beneath(last), layer(last.path, last.usr, last.key)].slice(here().idx + 1)) {
    const tab = roots.get(screen.key);
    if (tab && !tabs.has(tab)) tabs.set(tab, [screen]);
  }
  if (arrived?.then) {
    last = { ...here(), path: address() };
    const { key } = last;
    arrived.then();
    // Gone on from here; otherwise this is the place.
    if (trip || here().key !== key) return;
  }
  tell(MOVE.pop, arrived ? arrived.as : uncovered(event) ? "still" : undefined);
}

/**
 * An address put here by the phone's own code (a widget or a notification
 * touched while the app is open: AtharActivity, AppDelegate), or a link to a
 * part of this page: it gets its depth.
 */
function adopt(): void {
  const { idx, path, key, usr } = last;
  const under = [...beneath(last), layer(path, usr, key)];
  const to = address();
  const samePage = screenOf(to) === screenOf(path);
  lay([layer(to)], under);
  if (samePage && path === screenOf(path) && !window.location.hash) {
    // The page that is open, asked for something else (`/ask?review=1`): in its place, not on top of itself.
    travel(-1, () => replace(to));
    return;
  }
  if (!samePage) openedFromOutside?.();
  if (to === "/" && under[0]!.path === "/") {
    // The home lies beneath: back to it.
    travel(-(idx + 1));
    return;
  }
  // Over the home, with the screen above it in between, as when it opens the app.
  const above = screenAbove(to);
  if (screenOf(path) === "/" && above !== "/") lay([layer(above), layer(to)], under);
  tell(MOVE.pop, "across");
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
let inApp = false;
/**
 * Before the app draws. In the phone apps (`app`), a screen opened first by a
 * widget, a shortcut or a shared link gets the screen above it and the home
 * laid beneath, as Android and iOS ask: back then goes up through them, and
 * from the home out of the app. A website's visitor came from another page, so
 * nothing is laid beneath theirs. `reopened`: the phone had closed the app by
 * itself, and it opens on what was open in it.
 */
export function startAppHistory(options: { app: boolean; reopened?: boolean; onOpenedFromOutside?: () => void }): void {
  if (started) return;
  started = true;
  inApp = options.app;
  openedFromOutside = options.onOpenedFromOutside ?? null;
  // Where each place was left is found again by the app (useScrollPlace), once the page is there.
  // Apple's browsers and web views go on finding it too: told not to, the swipe back uncovers a
  // blank page, not the picture of the one beneath, and can hold the screen still for seconds.
  if (!/^Apple/.test(navigator.vendor)) window.history.scrollRestoration = "manual";
  const state = window.history.state as Partial<Place> | null;
  const again = inApp ? takeLastOpen() : null;
  if (typeof state?.idx !== "number") {
    const path = address();
    const above = screenAbove(path);
    if (again && options.reopened && path === "/") {
      for (const [key, left] of again.left) savedPlaces().set(key, left);
      for (const [tab, screens] of again.tabs) tabs.set(tab, screens);
      lay(again.screens, []);
    } else {
      const under = !inApp || screenOf(path) === "/" ? [] : above === "/" ? ["/"] : ["/", above];
      lay([...under.map((screen) => layer(screen)), layer(path, state?.usr, "default")], []);
    }
  }
  last = { ...here(), path: address() };
  window.addEventListener("popstate", onPop);
  window.addEventListener("pagehide", away);
  document.addEventListener("visibilitychange", away);
}

/** Out of sight: the phone may close the app from now on, without another word. */
function away(event: Event): void {
  if (event.type === "visibilitychange" && document.visibilityState !== "hidden") return;
  noteLeft();
  // A browser opens its own tabs again.
  if (!inApp) return;
  const leftAt = (key: string): Left | undefined => {
    const left = savedPlaces().get(key);
    return left && rows.has(key) ? { ...left, rows: rows.get(key) } : left;
  };
  rememberOpen({ screens: [...beneath(), open()], tabs: [...tabs], leftAt });
}

/** Tests only: as if the page had just been opened. */
export function resetAppHistoryForTests(): void {
  window.removeEventListener("popstate", onPop);
  window.removeEventListener("pagehide", away);
  document.removeEventListener("visibilitychange", away);
  if (trip) window.clearTimeout(trip.timer);
  started = false;
  trip = null;
  listener = null;
  openedFromOutside = null;
  places = null;
  shown = null;
  glass = null;
  depth = 0;
  way = "still";
  leftAt.clear();
  passed.clear();
  rows.clear();
  tabs.clear();
  roots.clear();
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
  else replace(screenAbove(address()), null, undefined, "back");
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
    else replace(path, null, undefined, "back");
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
    const home = () => replace("/", null, undefined, "back");
    if (at >= 0) travel(at - idx);
    else if (idx > 0) travel(-idx, home);
    else home();
  });
}

/** A tab inside a section (`prefix`). They stand side by side: back from any of them leaves the section. */
export function openSibling(path: string, prefix: string): void {
  settled(() => {
    const { idx, under } = here();
    let first = idx;
    while (first > 0 && within(under[first - 1]!, prefix)) first--;
    const open = () => replace(path, null, leftAt.get(path), "across");
    if (screenOf(address()) === path) scrollToTop();
    else if (first < idx) travel(first - idx, open);
    else open();
  });
}

/** What is open in each place of the bottom bar while another is looked at: its screens, the lowest first. */
const tabs = new Map<string, Layer[]>();
/** The first screens of those places, opened by the bar: their keys, and the place each is of. */
const roots = new Map<string, string>();

/**
 * A place of the bottom bar. They stand side by side, so they never pile up
 * under back: one press from any of them is the home. Each opens with what was
 * open in it, as it was left. The one already open goes back to its first
 * screen, and from there to the top of the page.
 */
export function openTab(root: string, tabOf: (path: string) => string): void {
  settled(() => {
    const now = screenOf(address());
    const tab = tabOf(root);
    if (tabOf(now) === tab) {
      const at = depthOf(root);
      // (A talk is «اسأل أثر» too, `/ask?talk=…`, and lies above its first screen.)
      if (address() === root || (now === root && at < 0)) scrollToTop();
      else if (at >= 0) travel(at - here().idx);
      else takeTab([firstOf(root, tab)]);
      return;
    }
    keepTab(tabOf);
    const kept = tabs.get(tab);
    tabs.delete(tab);
    const { idx, under } = here();
    if (kept) takeTab(kept);
    // The lowest screen of all is of this place (the home, most often): back to it.
    else if (idx > 0 && tabOf(screenOf(under[0]!)) === tab) travel(-idx, undefined, "across");
    else takeTab([firstOf(root, tab)]);
  });
}

/** The first screen of a place of the bar: the one that waits, or a new one at the words it was last left at. */
function firstOf(root: string, tab: string): Layer {
  const waits = tabs.get(tab)?.[0];
  tabs.delete(tab);
  if (waits && screenOf(waits.path) === root) return waits;
  const first = layer(root);
  const left = leftAt.get(root);
  if (left) savedPlaces().set(first.key, left);
  roots.set(first.key, tab);
  return first;
}

/**
 * Keeps what is open in the place that is left: its own run of screens at the
 * top. The lowest screen of all is not of it: that one stays where it is. A
 * page of no place (`tabOf` gives "") is left for good.
 */
function keepTab(tabOf: (path: string) => string): void {
  const screens = [...beneath(), open()];
  const tab = tabOf(screenOf(address()));
  let first = screens.length;
  while (first > 1 && tabOf(screenOf(screens[first - 1]!.path)) === tab) first--;
  if (!tab) return;
  if (first < screens.length) tabs.set(tab, screens.slice(first));
  // Its lowest screen is what is left (the home): that is what it opens on, whatever was open there before.
  else tabs.delete(tab);
}

/** Puts `screens` over the lowest screen of all, in place of what is there. */
function takeTab(screens: Layer[]): void {
  const { idx } = here();
  const one = screens.length === 1;
  // One takes the place of the one that is there; more are laid from the lowest up, each a new step.
  if (idx > 1 || (idx === 1 && !one)) {
    travel((one ? 1 : 0) - idx, () => takeTab(screens));
    return;
  }
  noteLeft();
  if (idx === 0) withoutBackPictures(() => lay(screens, [open()], true));
  else lay(screens, beneath());
  tell(idx === 0 ? MOVE.push : MOVE.replace, "across");
}
