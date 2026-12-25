/**
 * The ink of the words that stand on the garden itself, with nothing behind them. A word is all of
 * one ink: navy over the sky and the lawn, white over dark leaves. Where a tree sways behind it
 * neither can be read all the time, and it is navy with a fine edge of the sky's own colour: that
 * is seen on the leaves, and not on the sky.
 *
 * What is behind a word is known from a glance at the garden: the same pictures painted at half
 * the size, in calm air and in gusts, each point saying how much of either ink is lost there at
 * worst (paintOrders.ts, useGardenGlance.ts).
 * By night every word on the garden is white, and there is no glance.
 */
import { clamp } from "@/components/ufuq/garden/gardenNoise";
import type { Painted } from "@/components/ufuq/garden/paintOrders";

/** Points of the page to one point of the glance. */
export const GLANCE = 2;
/** How light the day's sky is, where nothing stands before it. */
const SKY = 0.62;
/** Print of this size is read well from here on, … */
const WELL = 50;
/** … and is lost from here down. */
const LOST = 25;
/** Navy with an edge is read anywhere, but less finely: it is for a word of which either ink would lose more than this. */
const EDGED = 14;
/** Another ink than the one a word has must be worth this much: it does not go back and forth. */
const KEEP = 4;

export type Ink = "navy" | "white" | "edged";
export type Box = { left: number; top: number; right: number; bottom: number };
/** Of each point, how much of navy (the first of four numbers) and of white (the second) is lost there, 0 → 100. */
export type Glance = { cols: number; rows: number; lack: Uint8ClampedArray };
export type Lack = { navy: number; white: number };

/**
 * How well an ink is read over so much light (0 → 1), as the eye has it (the measure drafted for the
 * next WCAG): white on a leaf of middling green is read more easily than the older measure says.
 */
export const readOver = (ink: "navy" | "white", light: number) => Math.max(0, 114 * (ink === "white" ? 1 - light ** 0.65 : light ** 0.56 - 0.068) - 2.7);

const LINEAR = Float32Array.from({ length: 256 }, (_, v) => (v / 255) ** 2.2);
const [NAVY, WHITE] = (["navy", "white"] as const).map((ink) => Uint8Array.from({ length: 256 }, (_, i) => Math.round(100 * clamp((WELL - readOver(ink, i / 255)) / (WELL - LOST)))));

/** What the points of a picture (red, green, blue, and how much of the sky they hide) say of either ink. `worst`: what they said at other moments. */
export function inkLacks(points: Uint8ClampedArray, worst = new Uint8ClampedArray(points.length)): Uint8ClampedArray {
  for (let i = 0; i < points.length; i += 4) {
    const seen = points[i + 3]! / 255;
    const light = seen * (0.2126 * LINEAR[points[i]!]! + 0.7152 * LINEAR[points[i + 1]!]! + 0.0722 * LINEAR[points[i + 2]!]!) + (1 - seen) * SKY;
    const n = Math.round(light * 255);
    worst[i] = Math.max(worst[i]!, NAVY![n]!);
    worst[i + 1] = Math.max(worst[i + 1]!, WHITE![n]!);
    worst[i + 3] = 255;
  }
  return worst;
}

export function readGlance({ canvas: picture }: Painted): Glance | null {
  const { width, height } = picture;
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width, height });
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(picture, 0, 0);
  return { cols: width, rows: height, lack: g.getImageData(0, 0, width, height).data };
}

/** How much of each ink is lost in a part of the page. */
export function lackOver({ cols, rows, lack }: Glance, box: Box): Lack {
  const [left, right] = [box.left, box.right].map((x) => Math.min(cols, Math.max(0, Math.round(x / GLANCE))));
  const [top, bottom] = [box.top, box.bottom].map((y) => Math.min(rows, Math.max(0, Math.round(y / GLANCE))));
  let navy = 0;
  let white = 0;
  for (let y = top!; y < bottom!; y++) {
    for (let i = (y * cols + left!) * 4; i < (y * cols + right!) * 4; i += 4) {
      navy += lack[i]!;
      white += lack[i + 1]!;
    }
  }
  const all = Math.max(1, (right! - left!) * (bottom! - top!));
  return { navy: navy / all, white: white / all };
}

/** The ink in which a word is read best. `was`: the one it has now. */
export function chooseInk({ navy, white }: Lack, was: Ink): Ink {
  const lacks: Array<[Ink, number]> = [["navy", navy], ["white", white], ["edged", EDGED]];
  const least = (a: [Ink, number], b: [Ink, number]) => (b[1] - (b[0] === was ? KEEP : 0) < a[1] - (a[0] === was ? KEEP : 0) ? b : a);
  return lacks.reduce(least)[0];
}

let glance: Glance | null = null;
const listeners = new Set<() => void>();

/** The garden behind the page as it is now, or null where its words need no choosing. */
export const glanceNow = () => glance;

export function showGlance(next: Glance | null) {
  if (next === glance) return;
  glance = next;
  for (const fn of listeners) fn();
}

export function onGlance(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
