/**
 * The garden's models: the bostan at our feet, the rise beyond it with the mosque
 * at its top, the reader's own trees, the palm, the pomegranate and the cypress. Each was modelled in code and its light worked out once, on a
 * computer (tools/garden-models). What comes to the phone is how each light falls
 * on it by itself: a high sun (or the Moon), a low sun, the open sky and the
 * lamps. Here they are mixed for the hour, so one model serves the whole day.
 *
 * If the pictures cannot be read, the garden stands as it is drawn without them
 * (gardenTrees.ts, gardenLand.ts).
 */
import { context2d, newCanvas, type AnyCanvas, type Picture } from "@/components/ufuq/garden/canvasKit";
import type { Pen } from "@/components/ufuq/garden/pen";
import type { Rgb } from "@/components/ufuq/garden/gardenNoise";
import shapes from "@/assets/garden/models.json";
import bostan from "@/assets/garden/bostan.webp";
import bostanColour from "@/assets/garden/bostan-colour.webp";
import cypress from "@/assets/garden/cypress.webp";
import cypressColour from "@/assets/garden/cypress-colour.webp";
import hill from "@/assets/garden/hill.webp";
import hillColour from "@/assets/garden/hill-colour.webp";
import palm from "@/assets/garden/palm.webp";
import palmColour from "@/assets/garden/palm-colour.webp";
import pomegranate from "@/assets/garden/pomegranate.webp";
import pomegranateColour from "@/assets/garden/pomegranate-colour.webp";
import trees from "@/assets/garden/trees.webp";
import treesColour from "@/assets/garden/trees-colour.webp";

/** How bright each light is, and its colour: 1 is white on white. */
export type ModelLight = {
  high: Rgb;
  low: Rgb;
  sky: Rgb;
  lamp: Rgb;
  /** The sky as the water shows it. */
  water: Rgb;
  /** The air before far things, and how much of it there is before the farthest. */
  air: Rgb;
  airA: number;
};

type Part = { name: string; x: number; y: number; w: number; h: number; ax: number; ay: number };
export type Shape = { w: number; h: number; scale: number; panels: number[]; parts: Part[] };
export type Model = {
  shape: Shape;
  /** How much of each point is covered, then each light, one after the other. */
  lights: Uint8Array;
  /** The colour of things, at half the size. */
  colour: CanvasImageSource;
};
const SOURCES = {
  hill: [hill, hillColour],
  bostan: [bostan, bostanColour],
  trees: [trees, treesColour],
  palm: [palm, palmColour],
  pomegranate: [pomegranate, pomegranateColour],
  cypress: [cypress, cypressColour],
};
export type ModelName = keyof typeof SOURCES;
export type Models = Record<ModelName, Model>;

/** A model under one light, ready to be drawn. */
export type LitModel<P = AnyCanvas> = { canvas: P; scale: number; parts: Map<string, Part> };
/** The same, its image painted elsewhere (paintShop.ts). */
export function finishedModel(name: ModelName, canvas: Picture): LitModel<Picture> {
  const { scale, parts }: Shape = shapes[name];
  return { canvas, scale, parts: new Map(parts.map((p) => [p.name, p])) };
}

async function picture(url: string): Promise<ImageBitmap> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`A picture of the garden did not come: ${answer.status}`);
  const blob = await answer.blob();
  try {
    // As plain numbers: no colours put right.
    return await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  } catch {
    // An older Safari knows no such choices.
    return createImageBitmap(blob);
  }
}

async function read(name: ModelName): Promise<Model> {
  const shape: Shape = shapes[name];
  const { w, h, panels } = shape;
  const [grey, colour] = await Promise.all(SOURCES[name].map(picture));
  if (grey.width !== w || grey.height !== h * panels.length) throw new Error(`${name}: not the picture it should be`);
  const g = context2d(newCanvas(w, h), { willReadFrequently: true });
  if (!g) throw new Error("no canvas");
  const lights = new Uint8Array(w * h * panels.length);
  for (let n = 0; n < panels.length; n++) {
    g.drawImage(grey, 0, -n * h);
    const { data } = g.getImageData(0, 0, w, h);
    for (let i = 0, at = n * w * h; i < w * h; i++) lights[at + i] = data[i * 4];
  }
  grey.close();
  return { shape, lights, colour };
}

const read_ = new Map<ModelName, Promise<Model>>();
const model = (name: ModelName) => {
  let one = read_.get(name);
  if (!one) read_.set(name, (one = read(name)));
  return one;
};

/** One model, or null where it cannot be had. */
export const loadModel = (name: ModelName): Promise<Model | null> => model(name).catch(() => null);

/** All of them, or null where they cannot be had. */
export async function loadModels(): Promise<Models | null> {
  try {
    const names = Object.keys(SOURCES) as ModelName[];
    const all = await Promise.all(names.map(model));
    return Object.fromEntries(names.map((name, i) => [name, all[i]])) as Models;
  } catch {
    return null;
  }
}

/** Points of a model lit in one go: a few milliseconds on a phone. */
const BAND = 70_000;
const STEPS = 2048;
/** From light to a colour of the screen: bright things bend toward white before they burn out. */
const SCREEN = Uint8Array.from({ length: STEPS + 1 }, (_, i) => {
  const v = (i / STEPS) * 4;
  return Math.round(255 * Math.min(1, (v * (1 + v * 0.12)) / (1 + v * 0.55)) ** (1 / 2.2));
});
/** The colour a flat thing has on the screen under this light: the same sums as for a model. */
export function toneOf(hue: Rgb, light: ModelLight, up: number, air: number): Rgb {
  return hue.map((h, k) => {
    const v = h * (light.high[k] * up + light.low[k] * up * 0.45 + light.sky[k] * 0.9);
    return SCREEN[Math.min(STEPS, ((v + (light.air[k] - v) * air * light.airA) * STEPS) / 4) | 0];
  }) as Rgb;
}
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);

/**
 * Put a model under this light. The canvas is filled as `jobs` are done, one after
 * the other. `air`: how much air lies before a point this far down the picture (0 → 1).
 */
export function lightModel({ shape, lights, colour }: Model, light: ModelLight, air: (y: number) => number = () => 0): { lit: LitModel; jobs: Array<() => void> } {
  const { w, h, panels, scale, parts } = shape;
  const canvas = newCanvas(w, h);
  const lit: LitModel = { canvas, scale, parts: new Map(parts.map((p) => [p.name, p])) };
  const g = context2d(canvas);
  if (!g) return { lit, jobs: [] };
  const size = w * h;
  // What each value of each light gives to red, green and blue.
  const by = [light.high, light.low, light.sky, light.lamp, light.water].slice(0, panels.length - 1).map((c, n) =>
    c.map((k) => Float32Array.from(LINEAR, (v) => v * panels[n + 1] * k)));
  const [high, low, sky, lamp, water] = by;
  const band = (from: number, to: number) => {
    const image = g.getImageData(0, from, w, to - from);
    const d = image.data;
    for (let y = from; y < to; y++) {
      const between = air(y / h) * light.airA;
      for (let x = 0; x < w; x++) {
        const at = y * w + x;
        const i = (at - from * w) * 4;
        const seen = lights[at];
        d[i + 3] = seen;
        if (!seen) continue;
        const a = lights[at + size];
        const b = lights[at + size * 2];
        const c = lights[at + size * 3];
        const e = lamp ? lights[at + size * 4] : 0;
        const f = water ? lights[at + size * 5] : 0;
        for (let k = 0; k < 3; k++) {
          const hue = LINEAR[d[i + k]];
          let v = hue * (high[k][a] + low[k][b] + sky[k][c]);
          // A lamp's own flame is nearly white.
          if (e) v += lamp[k][e] * (0.45 + 0.55 * hue);
          if (f) v += water[k][f];
          v += (light.air[k] - v) * between;
          d[i + k] = SCREEN[Math.min(STEPS, (v * STEPS) / 4) | 0];
        }
      }
    }
    g.putImageData(image, 0, from);
  };
  const rows = Math.max(8, Math.floor(BAND / w));
  const jobs: Array<() => void> = [() => {
    g.imageSmoothingQuality = "high";
    g.drawImage(colour, 0, 0, w, h);
  }];
  for (let y = 0; y < h; y += rows) jobs.push(() => band(y, Math.min(h, y + rows)));
  return { lit, jobs };
}

/**
 * Whether open grass is seen at a point of a model's picture (in its own points): where
 * flowers may still come up, and not on the water, the paths or the trees.
 */
export function lawnOf({ shape, lights, colour }: Model): (x: number, y: number) => boolean {
  const { w, h } = shape;
  const half = Math.ceil(w / 2);
  const g = context2d(newCanvas(half, Math.ceil(h / 2)), { willReadFrequently: true });
  if (!g) return () => false;
  g.drawImage(colour, 0, 0);
  const { data } = g.getImageData(0, 0, half, Math.ceil(h / 2));
  return (x, y) => {
    const u = Math.floor(x);
    const v = Math.floor(y);
    if (u < 0 || v < 0 || u >= w || v >= h || lights[v * w + u] < 250) return false;
    const i = ((v >> 1) * half + (u >> 1)) * 4;
    // The green of grass is yellower than that of leaves.
    return data[i + 1] > 246 && data[i] > 188 && data[i] < 214 && data[i + 2] < 137;
  };
}

/** Draw a part with the model's own origin at (0, 0) of the canvas, `k` of its size. */
export function drawPart(g: Pen, m: LitModel<Picture>, name: string, k = 1) {
  const p = m.parts.get(name);
  if (!p) return;
  const s = k / m.scale;
  g.drawImage(m.canvas, p.x, p.y, p.w, p.h, -p.ax * s, -p.ay * s, p.w * s, p.h * s);
}
