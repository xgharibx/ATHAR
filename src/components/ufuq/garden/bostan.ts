/**
 * The mosque and the bostan before it, as they stand in the garden: where they
 * are, and what lives in them. The model is still (gardenModels.ts); over it the
 * water glimmers, the fountain plays and the lamps breathe.
 */
import { seededRandom } from "@/components/ufuq/garden/gardenMath";
import { context2d, newCanvas, type AnyCanvas, type Ctx2D } from "@/components/ufuq/garden/canvasKit";
import { clamp, css, lerp, smooth, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import type { SceneLight } from "@/components/ufuq/garden/gardenLight";
import { drawPart, lawnOf, type LitModel, type Model } from "@/components/ufuq/garden/gardenModels";

/** The eye that modelled it: ten metres up, 120 from the door (tools/garden-models/mosque.mjs). */
const EYE = { up: 10, back: 120, f: 396 };
/** How far below the model's horizon its picture ends. */
const FOOT = 93;

export type Place = { x: number; y: number; k: number };

/** Where the model's horizon meets the middle of the mosque on this screen. */
export function bostanPlace(w: number, groundY: number): Place {
  const k = clamp(w / 390, 0.92, 1.35);
  return { x: w * (w < 700 ? 0.445 : 0.41), y: groundY + 6 - FOOT * k, k };
}

/** A place in the bostan (metres right of the door, up, and toward us) on the screen. */
export function bostanPoint(at: Place, x: number, up: number, near: number): [number, number, number] {
  const s = (EYE.f / (EYE.back - near)) * at.k;
  return [at.x + x * s, at.y - (up - EYE.up) * s, s];
}

/** The air is thicker before the mosque than over the garden at our feet. */
export const bostanAir = (y: number) => lerp(1, 0.12, smooth(0.5, 1, y));

export function paintBostan(g: Ctx2D, m: LitModel, at: Place) {
  g.save();
  g.translate(at.x, at.y);
  g.imageSmoothingQuality = "high";
  drawPart(g, m, "mosque", at.k);
  g.restore();
}

/** Where the last flowers of the day may come up, on this screen: the bostan's lawns, and the open ground on both sides of it. */
export function bostanGrows(m: Model, w: number, groundY: number): (x: number, y: number) => boolean {
  const at = bostanPlace(w, groundY);
  const lawn = lawnOf(m);
  const [part] = m.shape.parts;
  const s = m.shape.scale / at.k;
  return (x, y) => {
    const u = (x - at.x) * s + part.ax;
    const v = (y - at.y) * s + part.ay;
    return u < 0 || u >= part.w ? y > groundY - 22 : lawn(u + part.x, v + part.y);
  };
}

/** The two basins, by how near they begin and end; half as wide as this. */
const POOLS: Array<[number, number]> = [[18, 36.4], [47.6, 75.6]];
const POOL = 2.5;
const FOUNTAIN = 42;
const LANTERNS = [-1, 1].flatMap((side) => [15, 26, 37, 47, 58, 69].map((z) => [side * 6.95, 2.75, z] as const));

type Glint = { x: number; z: number; ph: number; sp: number; long: number };
type Drop = { a: number; v: number; at: number };

export class Bostan {
  private readonly glints: Glint[];
  private readonly drops: Drop[];
  private glow: AnyCanvas | null = null;

  constructor() {
    const rnd = seededRandom(99);
    this.glints = Array.from({ length: 34 }, (_, i) => {
      const [a, b] = POOLS[i % 4 ? 1 : 0];
      return { x: (rnd() * 2 - 1) * POOL * 0.86, z: lerp(a, b, rnd()), ph: rnd() * 40, sp: 0.5 + rnd() * 0.8, long: 0.25 + rnd() * 0.6 };
    });
    this.drops = Array.from({ length: 22 }, (_, i) => ({ a: rnd() * Math.PI * 2, v: 0.5 + rnd() * 0.5, at: i / 22 }));
  }

  /** Small lights that run over the water, and the fountain. `gust`: how much the air moves there, 0 → 1. */
  drawWater(g: Ctx2D, t: number, at: Place, light: SceneLight, gust: number) {
    const { water, lamp } = light.model;
    const lit = (c: Rgb, d: Rgb): Rgb => [0, 1, 2].map((i) => 255 * Math.min(1, (0.35 + c[i] * 0.9 + d[i] * 0.4) ** 0.6)) as Rgb;
    g.fillStyle = css(lit(water, lamp));
    const strength = light.mode === "day" ? 0.62 : 0.5;
    for (const n of this.glints) {
      const shine = Math.max(0, Math.sin(t * n.sp + n.ph)) ** 3;
      if (shine < 0.05) continue;
      // They drift toward us with the small waves, and turn back at the rim.
      const [x, y, s] = bostanPoint(at, n.x + Math.sin(t * 0.4 + n.ph) * 0.3, 0.17, n.z + Math.sin(t * 0.21 + n.ph) * 1.2);
      g.globalAlpha = shine * strength * (0.55 + 0.45 * gust);
      g.beginPath();
      g.ellipse(x, y, n.long * s * (0.6 + 0.4 * shine), Math.max(0.35, 0.045 * s), 0, 0, Math.PI * 2);
      g.fill();
    }
    // Each drop leaves the top of the fountain, rises, and falls into the bowl or the basin.
    g.fillStyle = css(lit([water[0] + 0.5, water[1] + 0.5, water[2] + 0.55], lamp));
    for (const d of this.drops) {
      const u = (t * 0.75 + d.at) % 1;
      const out = d.v * u * 1.5;
      const [x, y, s] = bostanPoint(at, Math.sin(d.a) * out, 3.1 + 5.2 * u - 7.6 * u * u, FOUNTAIN + Math.cos(d.a) * out);
      g.globalAlpha = 0.75 * (1 - u * 0.6);
      g.beginPath();
      g.ellipse(x, y, Math.max(0.35, 0.075 * s), Math.max(0.45, 0.13 * s), 0, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  /** The light in the air round the lamps, each breathing in its own time. */
  drawLamps(g: Ctx2D, t: number, at: Place, lamp: number) {
    if (!lamp) return;
    this.glow ??= paintGlow();
    g.globalCompositeOperation = "lighter";
    const spot = (x: number, up: number, near: number, r: number, a: number, ph: number) => {
      const [sx, sy, s] = bostanPoint(at, x, up, near);
      g.globalAlpha = lamp * a * (0.88 + 0.08 * Math.sin(t * 2.1 + ph) + 0.05 * Math.sin(t * 5.3 + ph * 2));
      g.drawImage(this.glow!, sx - r * s, sy - r * s, r * s * 2, r * s * 2);
    };
    spot(0, 4.4, 7, 13, 0.34, 0);
    for (const side of [-1, 1]) {
      spot(side * 10.2, 4.6, 6, 9, 0.2, side);
      spot(side * 20.5, 26, 3, 5, 0.34, side * 2);
      spot(side * 20.5, 37.4, 3, 4.4, 0.42, side * 3);
    }
    LANTERNS.forEach(([x, up, z], i) => spot(x, up, z, 1.7, 0.55, i));
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
  }
}

function paintGlow(): AnyCanvas {
  const canvas = newCanvas(64, 64);
  const g = context2d(canvas);
  if (g) {
    const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    fill.addColorStop(0, "rgba(255,216,146,0.9)");
    fill.addColorStop(0.18, "rgba(255,192,108,0.4)");
    fill.addColorStop(0.5, "rgba(255,172,84,0.1)");
    fill.addColorStop(1, "rgba(255,165,75,0)");
    g.fillStyle = fill;
    g.fillRect(0, 0, 64, 64);
  }
  return canvas;
}
