/**
 * The stars of your own tasbeeh today: gold, standing still while the sky turns.
 * The same ones stand in the same places after a reload, worked out from the
 * day's log; nothing new is stored. They are a reminder, not a reward.
 *
 * On «السبحة» they stand round the string of beads; elsewhere, over the sky.
 */
import { seededRandom } from "@/components/ufuq/garden/gardenMath";

/** More than this would crowd the sky. After it, each count brightens one of them again. */
export const MOST_STARS = 100;
/** Lights in the air at once. Past it a star simply appears: counting never waits. */
export const MOST_FLIGHTS = 6;
export const FLIGHT_SECONDS = 0.95;
/** The string's radius (Misbaha.tsx), and the nearest a star comes to it. */
const RING_R = 119;
const NEAREST = 142;

export type Seat = { x: number; y: number; size: number; phase: number };

/** Every thirty-third is larger. */
const sizeOf = (i: number, r: number) => (0.95 + r * 0.55) * ((i + 1) % 33 === 0 ? 1.65 : 1);

/** Round the string, mostly at its sides, where no words are. Measured from its middle. */
export function seatRound(i: number, w: number): Seat {
  const r = seededRandom(900 + i * 7);
  const side = i % 2 ? 1 : -1;
  const angle = (r() * 2 - 1) * 1.22;
  const room = Math.min(214, (w / 2 - 9) / Math.cos(angle));
  const far = NEAREST + Math.max(0, room - NEAREST) * Math.sqrt(r());
  return { x: side * Math.cos(angle) * far, y: Math.sin(angle) * far, size: sizeOf(i, r()), phase: r() * Math.PI * 2 };
}

/** Over the open sky, on every other page. */
export function seatInSky(i: number, w: number, h: number): Seat {
  const r = seededRandom(5200 + i * 13);
  return { x: 10 + r() * (w - 20), y: 64 + r() * (h * 0.86 - 64), size: sizeOf(i, r()), phase: r() * Math.PI * 2 };
}

export const starsFor = (total: number) => Math.min(MOST_STARS, Math.max(0, Math.floor(total)));

export type Flight = { from: [number, number]; to: [number, number]; at: number; star: number };

/** Where a light is, `u` of the way from the bead to its place: up and out, then down onto it. */
export function flightAt(f: Flight, u: number): [number, number] {
  const e = u * u * (3 - 2 * u);
  const cx = (f.from[0] + f.to[0]) / 2 + (f.to[0] > f.from[0] ? 20 : -20);
  const cy = Math.min(f.from[1], f.to[1]) - 40;
  const p = (a: number, b: number, c: number) => (1 - e) ** 2 * a + 2 * (1 - e) * e * b + e * e * c;
  return [p(f.from[0], cx, f.to[0]), p(f.from[1], cy, f.to[1])];
}

/** The gap at the top of the string, from its middle: where each bead is counted. */
export const CROSSING: [number, number] = [0, -RING_R];

/* ── Where the string is ──────────────────────────────────────────── */

let ring: Element | null = null;
const listeners = new Set<() => void>();

export const theRing = () => ring;

/** The beads are on the page: their stars gather round them. Call the returned function when they leave. */
export function standRound(el: Element): () => void {
  ring = el;
  for (const fn of listeners) fn();
  return () => {
    if (ring !== el) return;
    ring = null;
    for (const fn of listeners) fn();
  };
}

export function onRing(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
