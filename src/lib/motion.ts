/**
 * How things move in Athar, in one place: every sheet, cover, menu and banner
 * opens and closes with these, so no screen keeps its own curve or timing.
 * The same values are CSS custom properties (globals.css: --ease-spring,
 * --dur-open, --dur-close, --dur-quick) for what CSS animates.
 */

/** The one spring-like curve (iOS's sheet curve): quick start, soft landing. */
export const SPRING = "cubic-bezier(0.32, 0.72, 0, 1)";
/** Something arriving: a sheet or cover sliding in. */
export const DUR_OPEN = 340;
/** Something leaving: a sheet or cover sliding away, a drag let go. */
export const DUR_CLOSE = 260;
/** A small change: a press, a fade, a chip. */
export const DUR_QUICK = 180;
/** How fast a finger must flick (px per ms) for a drag to count as a throw. */
export const FLICK = 0.55;

export function reducedMotion(): boolean {
  return Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
}
