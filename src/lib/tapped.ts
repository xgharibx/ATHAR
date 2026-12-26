/**
 * What was touched to open a screen. It stays lit until that screen is there,
 * so a tap is never without an answer; and on the way back it is lit still, for
 * a moment, and says where one came from. The finger's first touch is enough to
 * start fetching what a link leads to.
 */
import type { Way } from "@/lib/appHistory";
import { DUR_OPEN, reducedMotion } from "@/lib/motion";
import { allOnGlass } from "@/lib/onGlass";
import { fetchScreen } from "@/lib/screens";

const TOUCHABLE = 'a[href], button, [role="button"], [role="tab"], [role="menuitem"]';
/** A screen that opens this long after a touch was not opened by it. */
const BY_TOUCH_MS = 1500;
/** Two taps this close to each other are one double tap. */
const DOUBLE_MS = 350;
const DOUBLE_PX = 28;
/** A slow connection: after this long, a line at the head of the screen says that it is on its way. */
const SLOW_MS = 400;

type Touch = { el: Element | null; x: number; y: number; at: number };
let touch: Touch | null = null;
/** The one that led to the screen that is there now. */
let ledHere: Touch | null = null;
let slow = 0;

/** A screen is on its way. */
export function setOff(way: Way): void {
  window.clearTimeout(slow);
  slow = window.setTimeout(() => document.documentElement.setAttribute("data-on-its-way", ""), SLOW_MS);
  if (touch && performance.now() - touch.at < BY_TOUCH_MS && (way === "on" || way === "across")) {
    // Another one touched meanwhile: that is what comes.
    putOut();
    touch.el?.setAttribute("data-lit", "");
    ledHere = way === "on" ? touch : null;
  }
}
/** What was lit on the screen that is there. (On those beneath it stays, for the way back.) */
function putOut(): Element[] {
  const lit = allOnGlass("[data-lit]");
  for (const el of lit) el.removeAttribute("data-lit");
  return lit;
}

/** It is there. (What was touched on the page that is left stays lit with it.) */
export function arrived(): void {
  window.clearTimeout(slow);
  document.documentElement.removeAttribute("data-on-its-way");
  touch = null;
  for (const el of putOut()) {
    if (el.closest(".screen") && !reducedMotion()) el.animate?.([{ filter: LIT }, { filter: "opacity(1)" }], { duration: DUR_OPEN, easing: "ease-out" });
  }
}
/** As in press.css, [data-lit]. */
const LIT = "opacity(0.62)";

/** What a tap is for already, and what has no need of one that missed it. */
const TAKES_TAPS = `${TOUCHABLE}, summary, label, input, textarea, select, audio, video, [contenteditable="true"], [role="radio"], [role="switch"], [role="checkbox"], [role="option"], [role="slider"]`;
/** How large a control is to a finger at least, and how far beside it a tap may fall for that. */
const FINGER_PX = 44;
const BESIDE_PX = 8;

/**
 * The small control that a tap beside it was meant for. Android's engine finds
 * it by itself; an iPhone's gives the tap to the page behind (measured on both).
 */
function besideControl(target: EventTarget | null, x: number, y: number): Element | null {
  if (!(target instanceof Element) || target.closest(TAKES_TAPS) || !document.elementFromPoint) return null;
  let nearest: Element | null = null;
  let least = Infinity;
  for (const far of [BESIDE_PX / 2, BESIDE_PX]) {
    for (const [across, down] of [[0, -1], [0, 1], [-1, 0], [1, 0], [-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]] as const) {
      const it = document.elementFromPoint(x + across * far, y + down * far)?.closest(PRESSED);
      if (!it || it.matches(':disabled, [aria-disabled="true"]')) continue;
      const box = it.getBoundingClientRect();
      const [dx, dy] = [Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom)];
      // As far as makes it as large as a finger, and no further: a large one is not missed.
      if (dx > Math.max(0, FINGER_PX - box.width) / 2 || dy > Math.max(0, FINGER_PX - box.height) / 2) continue;
      if (Math.hypot(dx, dy) < least) [nearest, least] = [it, Math.hypot(dx, dy)];
    }
  }
  return nearest;
}

/** What shows that it is pressed (press.css). */
const PRESSED = `${TOUCHABLE}, summary, label, [role="radio"], [role="switch"], [role="checkbox"], [role="option"]`;
/** A finger that only comes to scroll has moved on by then, and presses nothing. */
const PRESS_AFTER_MS = 45;
const SLIP_PX = 10;
/** After it is let go, until the browser's own «:active» has come (Android's comes only now): so that the two are one. */
const PRESS_LASTS_MS = 60;

/** Marks what is under a finger for as long as it is there. Returns how to stop. */
function followFinger(): () => void {
  let it: { el: Element; id: number; x: number; y: number } | null = null;
  let shown: Element | null = null;
  let timer = 0;
  const show = () => {
    if (!it) return;
    shown = it.el;
    shown.setAttribute("data-pressed", "");
  };
  const leave = () => {
    window.clearTimeout(timer);
    shown?.removeAttribute("data-pressed");
    shown = it = null;
  };
  const down = (e: PointerEvent) => {
    leave();
    // A mouse has «:active» from the first moment.
    if (e.pointerType === "mouse" || !e.isPrimary) return;
    const el = (e.target as Element | null)?.closest?.(PRESSED) ?? besideControl(e.target, e.clientX, e.clientY);
    if (!el || el.matches(':disabled, [aria-disabled="true"]')) return;
    it = { el, id: e.pointerId, x: e.clientX, y: e.clientY };
    timer = window.setTimeout(show, PRESS_AFTER_MS);
  };
  const move = (e: PointerEvent) => {
    if (it?.id === e.pointerId && Math.hypot(e.clientX - it.x, e.clientY - it.y) > SLIP_PX) leave();
  };
  const up = (e: PointerEvent) => {
    if (it?.id !== e.pointerId) return;
    window.clearTimeout(timer);
    // A quick tap is seen as well.
    show();
    timer = window.setTimeout(leave, PRESS_LASTS_MS);
  };
  const how = { capture: true, passive: true } as const;
  document.addEventListener("pointerdown", down, how);
  document.addEventListener("pointermove", move, how);
  document.addEventListener("pointerup", up, how);
  document.addEventListener("pointercancel", leave, how);
  document.addEventListener("visibilitychange", leave);
  return () => {
    leave();
    document.removeEventListener("pointerdown", down, true);
    document.removeEventListener("pointermove", move, true);
    document.removeEventListener("pointerup", up, true);
    document.removeEventListener("pointercancel", leave, true);
    document.removeEventListener("visibilitychange", leave);
  };
}

export function followTouches(): () => void {
  const stopFinger = followFinger();
  let byFinger = false;
  const down = (e: PointerEvent) => {
    byFinger = e.pointerType !== "mouse";
    const el = (e.target as Element | null)?.closest?.(TOUCHABLE) ?? (byFinger ? besideControl(e.target, e.clientX, e.clientY) : null);
    touch = { el, x: e.clientX, y: e.clientY, at: performance.now() };
    const to = el?.getAttribute("href");
    if (to?.startsWith("/")) void fetchScreen(to.split(/[?#]/, 1)[0]!);
  };
  // The second half of a double tap was meant for the screen that was there, not for what stands in its place now.
  const click = (e: MouseEvent) => {
    const meant = byFinger ? besideControl(e.target, e.clientX, e.clientY) : null;
    if (meant) {
      e.preventDefault();
      e.stopPropagation();
      // (It comes through here again, as a tap on the control itself.)
      meant.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, detail: 1, clientX: e.clientX, clientY: e.clientY }));
      return;
    }
    const led = ledHere;
    if (!led) return;
    if (performance.now() - led.at > DOUBLE_MS) ledHere = null;
    else if (Math.hypot(e.clientX - led.x, e.clientY - led.y) < DOUBLE_PX) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  document.addEventListener("pointerdown", down, { capture: true, passive: true });
  document.addEventListener("click", click, true);
  return () => {
    stopFinger();
    document.removeEventListener("pointerdown", down, true);
    document.removeEventListener("click", click, true);
  };
}
