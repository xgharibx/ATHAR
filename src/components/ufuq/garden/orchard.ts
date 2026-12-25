/**
 * The reader's own trees, on the rise beyond the bostan. Unlike the day's flowers they stay: a
 * palm for every juz' that is read, a fruit tree for every hizb, and a rose bush for every day
 * with dhikr in it.
 *
 * All of it follows from how much has been read and on how many days, so nothing is stored for
 * it: what was read before there was a rise is planted on it too, and two phones of one person
 * grow the same garden. Each kind of tree was modelled young, half grown and grown
 * (tools/garden-models/trees.mjs), and the hill says where each may stand (hill.mjs).
 */
import shapes from "@/assets/garden/models.json";
import { context2d, newCanvas, type AnyCanvas, type Ctx2D } from "@/components/ufuq/garden/canvasKit";
import { drawPart, type LitModel } from "@/components/ufuq/garden/gardenModels";
import type { SceneLight } from "@/components/ufuq/garden/gardenLight";

/** Verses of the Quran, and of a hizb and a juz' as they come to on the whole. */
export const VERSES = 6236;
export const HIZB = VERSES / 60;
export const JUZ = VERSES / 30;

/** `halves`: half hizbs of the Quran begun, in all that was ever read here. `days`: days with dhikr in them. */
export type Orchard = { halves: number; days: number };

/** Where a thing stands on the hill: right of the middle, below the model's horizon, and how many points a metre is there. */
type Mark = [u: number, v: number, s: number];
const MARKS = shapes.hill.marks as unknown as { palms: Mark[]; fruit: Mark[]; roses: Mark[] };
/** The fruit trees come in turn. */
const FRUIT = ["orange", "olive", "pomegranate", "almond", "fig"] as const;

export const NO_ORCHARD: Orchard = { halves: 0, days: 0 };

/** The garden that so many verses and days have grown. The first verse of a hizb already plants its tree. */
export function orchardOf(verses: number, days: number): Orchard {
  const most = Math.max(MARKS.palms.length * 4, MARKS.fruit.length * 2) + 1;
  const count = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);
  // A little is added, for a hizb is not a whole number of verses.
  const halves = count(verses) ? 1 + Math.floor((count(verses) + 1e-6) / (HIZB / 2)) : 0;
  return { halves: Math.min(most, halves), days: Math.min(MARKS.roses.length, Math.floor(count(days))) };
}

export const orchardKey = (o: Orchard) => `${o.halves}/${o.days}`;

export type Planted = { kind: "palm" | "fruit" | "rose"; index: number; name: string; at: Mark; /** Metres a metre of the model is here. */ size: number };

/** 1 young, 2 half grown, 3 grown; 0: not planted yet. `half`: which half hizb it was planted in; `each`: how many it grows for. */
function ageOf(halves: number, half: number, each: number): 0 | 1 | 2 | 3 {
  const read = halves - 1 - half;
  return read < 0 ? 0 : read < each / 2 ? 1 : read < each ? 2 : 3;
}

/** Everything that stands there, from the farthest to the nearest. */
export function orchardPlants(o: Orchard): Planted[] {
  const plants: Planted[] = [];
  const add = (kind: Planted["kind"], index: number, name: string, at: Mark) =>
    plants.push({ kind, index, name, at, size: 0.88 + 0.24 * ((index * 0.6180339887) % 1) });
  MARKS.palms.forEach((at, i) => {
    const age = ageOf(o.halves, i * 4, 4);
    if (age) add("palm", i, `palm-${age}${age === 3 && i % 3 === 1 ? "b" : ""}`, at);
  });
  MARKS.fruit.forEach((at, i) => {
    const age = ageOf(o.halves, i * 2, 2);
    if (age) add("fruit", i, `${FRUIT[i % FRUIT.length]}-${age}${age === 3 && i % (2 * FRUIT.length) >= FRUIT.length ? "b" : ""}`, at);
  });
  MARKS.roses.slice(0, o.days).forEach((at, i) => add("rose", i, `rose-${1 + (Math.floor(i / 2) % 3)}`, at));
  return plants.sort((a, b) => a.at[2] - b.at[2]);
}

/** How tall each stands, and how wide its crown is, in metres: for the shadow it casts. */
const SHADE = { palm: [9.4, 3.4], fruit: [5.4, 3], rose: [1.4, 1.1] } as const;
let soft: AnyCanvas | null = null;

/**
 * `near`: the trees with the lamps of the way on them; `far`: those that stand away from it.
 * The canvas has the model's horizon at (0, 0), and `k` points for one of the model's.
 */
export function paintOrchard(g: Ctx2D, o: Orchard, near: LitModel, far: LitModel, light: SceneLight, k: number) {
  const plants = orchardPlants(o);
  if (!plants.length) return;
  // The light comes from the left: the lower it stands, the longer the shadows, up the hill and to the right.
  const night = light.mode === "night";
  const long = night ? 0.5 : light.model.low[0] > light.model.high[0] ? 1.15 : 0.5;
  g.globalAlpha = night ? 0.4 : 0.42;
  soft ??= paintSoft();
  for (const { kind, name, at: [u, v, s], size } of plants) {
    const young = name.includes("-1") && kind !== "rose" ? 0.3 : name.includes("-2") ? 0.62 : 1;
    const [tall, wide] = SHADE[kind];
    const r = wide * young * size * s * k;
    const reach = tall * young * long * s * k * 0.6;
    g.drawImage(soft, u * k - r * 0.7, v * k - r * 0.52, r * 1.4 + reach, r * 0.8);
  }
  g.globalAlpha = 1;
  for (const { kind, name, at: [u, v, s], size } of plants) {
    g.save();
    g.translate(u * k, v * k);
    drawPart(g, kind === "fruit" ? far : near, name, s * size * k);
    g.restore();
  }
}

function paintSoft(): AnyCanvas {
  const canvas = newCanvas(48, 48);
  const g = context2d(canvas);
  if (!g) return canvas;
  const fill = g.createRadialGradient(24, 24, 2, 24, 24, 24);
  fill.addColorStop(0, "rgba(8,24,10,1)");
  fill.addColorStop(0.45, "rgba(8,24,10,0.72)");
  fill.addColorStop(1, "rgba(8,24,10,0)");
  g.fillStyle = fill;
  g.fillRect(0, 0, 48, 48);
  return canvas;
}
