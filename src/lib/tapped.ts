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

export function followTouches(): () => void {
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
    document.removeEventListener("pointerdown", down, true);
    document.removeEventListener("click", click, true);
  };
}
