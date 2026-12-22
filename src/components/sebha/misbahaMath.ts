/**
 * The arithmetic of the misbaha: thirty-three beads and the شاهد on one string,
 * with a gap at the top that one bead crosses with every count. No drawing here,
 * so it can be tested on its own.
 */
export const BEADS = 33;
/** The beads and the شاهد. */
export const PLACES = BEADS + 1;
/** The open part of the string, in radians. */
export const GAP = 0.44;
export const STEP = (Math.PI * 2 - GAP) / (PLACES - 1);

/** How many places the string has moved after `count`: the شاهد crosses too, with the first bead of each new round. */
export function placesMoved(count: number): number {
  return count > 0 ? count + Math.floor((count - 1) / BEADS) : 0;
}

/** Beads counted in this round, 0 to 33. A full round stays lit until the next count. */
export function countedInRound(count: number): number {
  return count > 0 ? ((count - 1) % BEADS) + 1 : 0;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * Where a place stands when the string has moved `moved`, in radians, 0 to the
 * right and clockwise. Counted beads are to the left of the gap, the next one
 * waits at its right. Place 33 is the شاهد.
 */
export function placeAngle(place: number, moved: number): number {
  let rel = mod(place - moved, PLACES);
  // The one crossing the gap now.
  if (rel > PLACES - 1) rel -= PLACES;
  return -Math.PI / 2 + GAP / 2 + (rel >= 0 ? rel * STEP : rel * GAP);
}

/** The shortest way round to the same picture, when the count jumps (reset, another dhikr). */
export function nearestTurn(from: number, to: number): number {
  const apart = mod(from - to, PLACES);
  return to + (apart > PLACES / 2 ? apart - PLACES : apart);
}

export type Spring = { at: number; speed: number };
const STIFFNESS = 620;
const DAMPING = 38;

/** One step of the string toward `goal`. A new count finishes the last bead at once: it never waits for it. */
export function pull(s: Spring, goal: number, dt: number): Spring {
  let { at, speed } = s;
  if (goal - at > 1.6 && goal - at < 12) at = goal - 1;
  const steps = 4;
  const h = Math.min(0.05, dt) / steps;
  for (let i = 0; i < steps; i++) {
    speed += ((goal - at) * STIFFNESS - speed * DAMPING) * h;
    at += speed * h;
  }
  return Math.abs(goal - at) < 0.0008 && Math.abs(speed) < 0.02 ? { at: goal, speed: 0 } : { at, speed };
}
