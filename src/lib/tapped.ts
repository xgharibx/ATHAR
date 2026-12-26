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
    const el = (e.target as Element | null)?.closest?.(PRESSED);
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
  const down = (e: PointerEvent) => {
    const el = (e.target as Element | null)?.closest?.(TOUCHABLE) ?? null;
    touch = { el, x: e.clientX, y: e.clientY, at: performance.now() };
    const to = el?.getAttribute("href");
    if (to?.startsWith("/")) void fetchScreen(to.split(/[?#]/, 1)[0]!);
  };
  // The second half of a double tap was meant for the screen that was there, not for what stands in its place now.
  const click = (e: MouseEvent) => {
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
