/**
 * How things move in Athar, in one place: every sheet, cover, menu and banner
 * opens and closes with these, so no screen keeps its own curve or timing.
 * The same values are CSS custom properties in globals.css (--ease-*, --dur-*)
 * for what CSS animates; a test keeps the two in step.
 */

/** The curves, as their four control points (framer-motion takes these). */
export const CURVE = {
  /** iOS's sheet curve: quick start, soft landing. Sheets, covers, lists. */
  spring: [0.32, 0.72, 0, 1],
  /** Arriving and settling: something fading or growing into place. */
  out: [0.22, 1, 0.36, 1],
  /** A change in place: a width, a colour, a bar filling. */
  standard: [0.4, 0, 0.2, 1],
  /** Leaving for good: speeds up as it goes. */
  in: [0.4, 0, 1, 1],
  /** A small overshoot: a menu or a badge popping in. */
  pop: [0.34, 1.36, 0.64, 1],
} as const;

const bezier = (p: readonly number[]) => `cubic-bezier(${p.join(", ")})`;

export const SPRING = bezier(CURVE.spring);
export const EASE_OUT = bezier(CURVE.out);
export const EASE_STANDARD = bezier(CURVE.standard);
export const EASE_IN = bezier(CURVE.in);
export const EASE_POP = bezier(CURVE.pop);

/** Something arriving: a sheet or cover sliding in. */
export const DUR_OPEN = 340;
/** Something leaving: a sheet or cover sliding away, a drag let go. */
export const DUR_CLOSE = 260;
/** A small change: a fade, a chip, a menu. */
export const DUR_QUICK = 180;
/** The shortest: a press, a highlight. */
export const DUR_INSTANT = 120;
/** A large, slow change: a page-wide reveal. */
export const DUR_SLOW = 520;
/** The same lengths in seconds, for framer-motion's `duration`. */
export const SEC = {
  instant: DUR_INSTANT / 1000,
  quick: DUR_QUICK / 1000,
  close: DUR_CLOSE / 1000,
  open: DUR_OPEN / 1000,
  slow: DUR_SLOW / 1000,
} as const;
/** How fast a finger must flick (px per ms) for a drag to count as a throw. */
export const FLICK = 0.55;

export function reducedMotion(): boolean {
  return Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
}
