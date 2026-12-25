/**
 * The bostan at the feet of the garden, and beyond it the rise with the mosque at its top:
 * where they are, and what lives in them. «كَمَثَلِ جَنَّةٍ بِرَبْوَةٍ»
 *
 * The models are still (gardenModels.ts), with the reader's own trees between them
 * (orchard.ts); over them the water glimmers, the stream runs down, the fountain plays and
 * the lamps breathe.
 */
import shapes from "@/assets/garden/models.json";
import { seededRandom } from "@/components/ufuq/garden/gardenMath";
import { context2d, newCanvas, type AnyCanvas, type Ctx2D } from "@/components/ufuq/garden/canvasKit";
import { dot, type Pen } from "@/components/ufuq/garden/pen";
import { clamp, lerp, smooth, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import type { SceneLight } from "@/components/ufuq/garden/gardenLight";
import { drawPart, lawnOf, lightModel, type LitModel, type Model, type Models } from "@/components/ufuq/garden/gardenModels";
import { NO_ORCHARD, paintOrchard, type Orchard } from "@/components/ufuq/garden/orchard";

/** The eye that modelled it: ten metres up, 120 from where the bostan ends (tools/garden-models/view.mjs). */
const EYE = { up: 10, back: 120, f: 396 };
/** How far below the model's horizon its picture ends. */
const FOOT = 93;

export type Place = { x: number; y: number; k: number };

/** Where the model's horizon meets the middle of the bostan on this screen. */
export function bostanPlace(w: number, groundY: number): Place {
  // On a phone laid on its side there is less sky for the minarets.
  const k = Math.min(clamp(w / 390, 0.92, 1.35), groundY / 225);
  return { x: w * (w < 700 ? 0.445 : 0.41), y: groundY + 6 - FOOT * k, k };
}

/** A place in the bostan (metres right of its middle, up, and toward us) on the screen. */
export function bostanPoint(at: Place, x: number, up: number, near: number): [number, number, number] {
  const s = (EYE.f / (EYE.back - near)) * at.k;
  return [at.x + x * s, at.y - (up - EYE.up) * s, s];
}

/** What the hill's model says of itself: [right of the middle, below the horizon, points for a metre] of the mosque's door, of the lamps, and along the stream. */
const FAR = shapes.hill.marks as unknown as { mosque: [number, number, number]; lamps: Array<[number, number, number]>; stream: Array<[number, number, number, number]> };

/** The bostan and the hill under one light, and the reader's trees: with the lamps of the way on them, and away from those. */
export type LitGarden = { hill: LitModel; bostan: LitModel; near: LitModel; far: LitModel };
type GardenModels = Pick<Models, "hill" | "bostan" | "trees">;

/**
 * How much of the light's own air lies before each, down its picture. It is clear air: enough to say that the mosque is far off, and it
 * greys nothing. The bostan has next to none, or its cypresses and palms would look pale against the hill behind them.
 */
export const bostanAir = (y: number) => lerp(0.06, 0, y);
export const hillAir = (y: number) => lerp(0.34, 0.05, smooth(0.42, 1, y));
const TREES_AIR = 0.1;

/** The still part of it under this light. What it returns is whole once the jobs are done. */
export function lightGarden({ hill, bostan, trees }: GardenModels, light: SceneLight): { garden: LitGarden; jobs: Array<() => void> } {
  const { model } = light;
  const dim = model.lamp.map((v) => v * 0.22) as Rgb;
  const all = {
    hill: lightModel(hill, model, hillAir),
    bostan: lightModel(bostan, model, bostanAir),
    near: lightModel(trees, model, () => TREES_AIR),
    far: lightModel(trees, { ...model, lamp: dim }, () => TREES_AIR),
  };
  return {
    garden: { hill: all.hill.lit, bostan: all.bostan.lit, near: all.near.lit, far: all.far.lit },
    jobs: Object.values(all).flatMap((one) => one.jobs),
  };
}

export function paintBostan(g: Ctx2D, garden: LitGarden, at: Place, light: SceneLight, orchard: Orchard = NO_ORCHARD) {
  g.save();
  g.translate(at.x, at.y);
  g.imageSmoothingQuality = "high";
  drawPart(g, garden.hill, "hill", at.k);
  paintOrchard(g, orchard, garden.near, garden.far, light, at.k);
  drawPart(g, garden.bostan, "bostan", at.k);
  g.restore();
}

/** Where the last flowers of the day may come up, on this screen: the bostan's lawns, the grass of the hill, and the open ground on both sides. */
export function bostanGrows(models: Pick<Models, "hill" | "bostan">, w: number, groundY: number): (x: number, y: number) => boolean {
  const at = bostanPlace(w, groundY);
  /** Grass at a point of the screen; null where the model does not reach. */
  const over = (m: Model) => {
    const lawn = lawnOf(m);
    const [part] = m.shape.parts;
    const s = m.shape.scale / at.k;
    return (x: number, y: number) => {
      const u = (x - at.x) * s + part.ax;
      const v = (y - at.y) * s + part.ay;
      return u < 0 || u >= part.w || v < 0 || v >= part.h || !m.lights[Math.floor(v + part.y) * m.shape.w + Math.floor(u + part.x)] ? null : lawn(u + part.x, v + part.y);
    };
  };
  const bostan = over(models.bostan);
  const hill = over(models.hill);
  return (x, y) => bostan(x, y) ?? hill(x, y) ?? y > groundY - 22;
}

/** The two basins, by how near they begin and end; half as wide as this. */
const POOLS: Array<[number, number]> = [[18, 36.4], [47.6, 75.6]];
const POOL = 2.5;
const FOUNTAIN = 42;
const LANTERNS = [-1, 1].flatMap((side) => [15, 26, 37, 47, 58, 69].map((z) => [side * 6.95, 2.75, z] as const));

type Glint = { x: number; z: number; ph: number; sp: number; long: number };
/** A light that runs down the stream: where across it, how fast, and when it set out. */
type Run = { across: number; sp: number; at: number; ph: number };
type Drop = { a: number; v: number; at: number };

export class Bostan {
  private readonly glints: Glint[];
  private readonly drops: Drop[];
  private readonly runs: Run[];
  private glow: AnyCanvas | null = null;

  constructor() {
    const rnd = seededRandom(99);
    this.glints = Array.from({ length: 34 }, (_, i) => {
      const [a, b] = POOLS[i % 4 ? 1 : 0];
      return { x: (rnd() * 2 - 1) * POOL * 0.86, z: lerp(a, b, rnd()), ph: rnd() * 40, sp: 0.5 + rnd() * 0.8, long: 0.25 + rnd() * 0.6 };
    });
    this.drops = Array.from({ length: 22 }, (_, i) => ({ a: rnd() * Math.PI * 2, v: 0.5 + rnd() * 0.5, at: i / 22 }));
    this.runs = Array.from({ length: 30 }, (_, i) => ({ across: rnd() * 1.5 - 0.75, sp: 0.02 + rnd() * 0.014, at: i / 30, ph: rnd() * 20 }));
  }

  /** Small lights that run over the water and down the stream, and the fountain. `gust`: how much the air moves there, 0 → 1. */
  drawWater(g: Pen, t: number, at: Place, light: SceneLight, gust: number) {
    const { water, lamp } = light.model;
    const lit = (c: Rgb, d: Rgb): Rgb => [0, 1, 2].map((i) => 255 * Math.min(1, (0.35 + c[i] * 0.9 + d[i] * 0.4) ** 0.6)) as Rgb;
    const glint = lit(water, lamp);
    const strength = light.mode === "day" ? 0.62 : 0.5;
    for (const n of this.glints) {
      const shine = Math.max(0, Math.sin(t * n.sp + n.ph)) ** 3;
      if (shine < 0.05) continue;
      // They drift toward us with the small waves, and turn back at the rim.
      const [x, y, s] = bostanPoint(at, n.x + Math.sin(t * 0.4 + n.ph) * 0.3, 0.17, n.z + Math.sin(t * 0.21 + n.ph) * 1.2);
      g.globalAlpha = shine * strength * (0.55 + 0.45 * gust);
      dot(g, x, y, n.long * s * (0.6 + 0.4 * shine), Math.max(0.35, 0.045 * s), glint);
    }
    // The stream carries its lights down from the mosque to the foot of the hill.
    const last = FAR.stream.length - 1;
    for (const r of this.runs) {
      const p = ((t * r.sp + r.at) % 1) * last;
      const i = Math.min(last - 1, Math.floor(p));
      const [a, b] = [FAR.stream[i]!, FAR.stream[i + 1]!];
      const [u, v, s, half] = a.map((n, j) => lerp(n, b[j]!, p - i)) as [number, number, number, number];
      const shine = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.6 + r.ph));
      g.globalAlpha = shine * strength * smooth(0, 1, p) * smooth(last, last - 1, p);
      dot(g, at.x + (u + r.across * half * s) * at.k, at.y + v * at.k, 0.2 * s * at.k, 0.13 * s * at.k, glint);
    }
    // Each drop leaves the top of the fountain, rises, and falls into the bowl or the basin.
    const drop = lit([water[0] + 0.5, water[1] + 0.5, water[2] + 0.55], lamp);
    for (const d of this.drops) {
      const u = (t * 0.75 + d.at) % 1;
      const out = d.v * u * 1.5;
      const [x, y, s] = bostanPoint(at, Math.sin(d.a) * out, 3.1 + 5.2 * u - 7.6 * u * u, FOUNTAIN + Math.cos(d.a) * out);
      g.globalAlpha = 0.75 * (1 - u * 0.6);
      dot(g, x, y, Math.max(0.35, 0.075 * s), Math.max(0.45, 0.13 * s), drop);
    }
    g.globalAlpha = 1;
  }

  /** The light in the air round the lamps, each breathing in its own time. */
  drawLamps(g: Pen, t: number, at: Place, lamp: number) {
    if (!lamp) return;
    this.glow ??= paintGlow();
    g.globalCompositeOperation = "lighter";
    const glow = (x: number, y: number, r: number, a: number, ph: number) => {
      g.globalAlpha = lamp * a * (0.88 + 0.08 * Math.sin(t * 2.1 + ph) + 0.05 * Math.sin(t * 5.3 + ph * 2));
      g.drawImage(this.glow!, x - r, y - r, r * 2, r * 2);
    };
    const spot = (x: number, up: number, near: number, r: number, a: number, ph: number) => {
      const [sx, sy, s] = bostanPoint(at, x, up, near);
      glow(sx, sy, r * s, a, ph);
    };
    LANTERNS.forEach(([x, up, z], i) => spot(x, up, z, 1.7, 0.55, i));
    // Far off, up the hill: the lamps of the way, and the mosque's own at its gate, its wings and its minarets.
    const [mx, my, ms] = FAR.mosque;
    const far = (u: number, v: number, r: number, a: number, ph: number) => glow(at.x + u * at.k, at.y + v * at.k, r * at.k, a, ph);
    FAR.lamps.forEach(([u, v, s], i) => far(u, v, 2.1 * s, 0.5, i * 1.7));
    const of = (x: number, up: number, r: number, a: number, ph: number) => far(mx + x * ms, my - up * ms, r * ms, a, ph);
    of(0, 4.4, 14, 0.36, 0);
    for (const side of [-1, 1]) {
      of(side * 10.2, 4.6, 10, 0.22, side);
      of(side * 20.5, 26, 6, 0.36, side * 2);
      of(side * 20.5, 37.4, 5.2, 0.44, side * 3);
    }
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
