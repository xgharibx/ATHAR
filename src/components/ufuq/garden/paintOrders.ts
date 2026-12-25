/**
 * Everything of the garden that is slow to paint, each as an order that says all there is to
 * know about it. The same order always gives the same image, so it can be painted anywhere:
 * in the garden's paint worker, or in the page where there is none (paintShop.ts).
 */
import { context2d, newCanvas, type AnyCanvas, type Ctx2D, type Picture } from "@/components/ufuq/garden/canvasKit";
import { paintBedStill } from "@/components/ufuq/garden/bedStill";
import { bostanGrows, lightGarden, type LitGarden } from "@/components/ufuq/garden/bostan";
import { MODEL_STAGES, modelFlowerHead, modelLeaf, type LeafKind } from "@/components/ufuq/garden/flowerModel";
import { paintHillBlooms, RISE } from "@/components/ufuq/garden/flowerField";
import type { HourBlend } from "@/components/ufuq/garden/gardenHours";
import { hourKey } from "@/components/ufuq/garden/gardenHours";
import { paintGround, paintLand } from "@/components/ufuq/garden/gardenLand";
import { sceneLight, type SceneLight } from "@/components/ufuq/garden/gardenLight";
import { groundOf } from "@/components/ufuq/garden/gardenMath";
import { gardenPlaces } from "@/components/ufuq/garden/gardenPlaces";
import { moonLit } from "@/components/ufuq/garden/gardenSky";
import { Grove, LEANS } from "@/components/ufuq/garden/grove";
import { inkLacks } from "@/components/ufuq/garden/gardenInk";
import { lightModel, loadModel, type LitModel, type ModelLight, type ModelName } from "@/components/ufuq/garden/gardenModels";
import type { Orchard } from "@/components/ufuq/garden/orchard";
import type { FlowerKind, SpriteMode } from "@/components/ufuq/garden/gardenSprites";
import { gradeSprite, type Grade } from "@/components/ufuq/garden/spriteGrade";

/** The light of an hour, and how much of tonight's Moon is lit: sceneLight() makes the rest of it. */
export type OrderLight = { hour: HourBlend; moon: number };
export const orderLight = (hour: HourBlend): OrderLight => ({ hour, moon: Math.round(moonLit(new Date()) * 100) / 100 });
export type Screen = { w: number; h: number; dpr: number };
export type Order =
  | { what: "head"; kind: FlowerKind; variant: number; stage: number; size: number; mode: SpriteMode; dpr: number; view: number; grade: Grade }
  | { what: "leaf"; kind: LeafKind; mode: SpriteMode; dpr: number; grade: Grade }
  | { what: "model"; name: ModelName; light: ModelLight }
  /** The hills, the bostan and the rise, with the trees the reader has on it. */
  | { what: "land"; light: OrderLight; screen: Screen; orchard: Orchard }
  /** The colours the hills have taken up, `many` dabs of this day's. */
  | { what: "hills"; light: OrderLight; screen: Screen; day: string; many: number }
  /** The still part of the window of «السبحة». */
  | { what: "bed"; light: OrderLight; screen: Screen }
  /** All that stands before the sky, seen small: how well words can be read on it (gardenInk.ts). `live`: in the wind. */
  | { what: "glance"; light: OrderLight; screen: Screen; orchard: Orchard; dates: boolean; fruit: boolean; live: boolean };

/** A finished image. `ax`, `ay`: the point of it that is laid on the place it is for. */
export type Painted<P = Picture> = { canvas: P; w: number; h: number; ax: number; ay: number };

/** The land reaches this far over the feet of the hills: the minarets stand in it. */
const OVER = 300;
/** Where flowers may colour the hills, from this far over their feet to a little below. */
const HILLS = { over: RISE + 4, high: RISE + 18 };
/** Heads as painted by plain day or night are kept: every hour only tints them. */
const HEADS_KEPT = 160;
const heads = new Map<string, Painted | null>();
/** The bostan and the rise as last lit: another tree on it needs no new light. */
let garden: { key: string; lit: LitGarden } | null = null;
/** The large trees as last lit. */
const trees = new Map<ModelName, { key: string; lit: LitModel }>();
let hills: { key: string; g: Ctx2D; canvas: AnyCanvas; many: number } | null = null;

/** The image is on a canvas still. `kept`: it will be painted on, or tinted again, so what leaves here must be a copy. */
export type Result = { image: Painted; kept: boolean } | null;

export async function paintOrder(o: Order): Promise<Result> {
  switch (o.what) {
    case "head": {
      const key = `${o.mode}:${o.kind}:${o.variant}:${o.view}:${o.stage}:${o.size}:${o.dpr}`;
      if (!heads.has(key)) {
        if (heads.size >= HEADS_KEPT) heads.delete(heads.keys().next().value!);
        heads.set(key, modelFlowerHead(o.kind, o.variant, o.stage / (MODEL_STAGES - 1), o.size, o.mode, o.dpr, o.view));
      }
      const plain = heads.get(key)!;
      const image = plain && gradeSprite(plain, o.grade);
      return image && { image, kept: image === plain };
    }
    case "leaf": {
      const image = gradeSprite(modelLeaf(o.kind, o.mode, o.dpr), o.grade);
      return image && { image, kept: false };
    }
    case "model": {
      const lit = await litModel(o.name, o.light);
      return lit && { image: { canvas: lit.canvas, w: lit.canvas.width, h: lit.canvas.height, ax: 0, ay: 0 }, kept: true };
    }
    case "land": {
      const { w, h, dpr } = o.screen;
      const light = sceneLight(o.light.hour, o.light.moon);
      const lit = await litGarden(o.light, light);
      const groundY = groundOf(h);
      const top = Math.max(0, Math.floor(groundY - OVER));
      const canvas = newCanvas(w * dpr, (h - top) * dpr);
      const g = context2d(canvas);
      if (!g || !lit) return null;
      const scale = () => g.setTransform(dpr, 0, 0, dpr, 0, -top * dpr);
      scale();
      paintLand(g, w, groundY, light, lit, o.orchard);
      scale();
      paintGround(g, w, h, light, true);
      return { image: { canvas, w, h: h - top, ax: 0, ay: -top }, kept: false };
    }
    case "hills": {
      const { w, h, dpr } = o.screen;
      const groundY = groundOf(h);
      const top = Math.floor(groundY - HILLS.over);
      const key = `${o.day}:${w}x${h}@${dpr}:${hourKey(o.light.hour)}:${o.light.moon.toFixed(3)}`;
      const [hill, bostan] = await Promise.all([loadModel("hill"), loadModel("bostan")]);
      if (hills?.key !== key || hills.many > o.many) {
        const canvas = newCanvas(w * dpr, HILLS.high * dpr);
        const g = context2d(canvas);
        if (!g) return null;
        g.setTransform(dpr, 0, 0, dpr, 0, -top * dpr);
        hills = { key, g, canvas, many: 0 };
      }
      const light = sceneLight(o.light.hour, o.light.moon);
      paintHillBlooms(hills.g, o.day, hills.many, o.many, w, groundY, light.mult, light.fog, hill && bostan ? bostanGrows({ hill, bostan }, w, groundY) : undefined);
      hills.many = o.many;
      return { image: { canvas: hills.canvas, w, h: HILLS.high, ax: 0, ay: -top }, kept: true };
    }
    case "bed": {
      const { w, h, dpr } = o.screen;
      const canvas = paintBedStill(w, h, dpr, sceneLight(o.light.hour, o.light.moon), await loadModel("hill"));
      return canvas && { image: { canvas, w, h, ax: 0, ay: 0 }, kept: false };
    }
    case "glance": {
      const { w, h, dpr } = o.screen;
      const light = sceneLight(o.light.hour, o.light.moon);
      const lit = await litGarden(o.light, light);
      const [palm, pomegranate, cypress] = await Promise.all((["palm", "pomegranate", "cypress"] as const).map((name) => litModel(name, light.model)));
      const [land, canvas] = [newCanvas(w * dpr, h * dpr), newCanvas(w * dpr, h * dpr)];
      const [under, g] = [land, canvas].map((c) => context2d(c, { willReadFrequently: true }));
      if (!under || !g || !lit || !palm || !pomegranate || !cypress) return null;
      const large = { palm, pomegranate, cypress };
      const { grove: at } = gardenPlaces(w, h);
      under.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintLand(under, w, groundOf(h), light, lit, o.orchard);
      paintGround(under, w, h, light, true);
      const worst = g.createImageData(canvas.width, canvas.height);
      for (const lean of o.live ? LEANS : [0]) {
        const grove = new Grove(lean);
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, w, h);
        g.drawImage(land, 0, 0, w, h);
        grove.drawCypresses(g, large, at);
        grove.drawTree(g, 0, large, at, o.fruit);
        grove.drawPalm(g, 0, large, at, o.dates);
        inkLacks(g.getImageData(0, 0, canvas.width, canvas.height).data, worst.data);
      }
      g.putImageData(worst, 0, 0);
      return { image: { canvas, w, h, ax: 0, ay: 0 }, kept: false };
    }
  }
}

async function litModel(name: ModelName, light: ModelLight): Promise<LitModel | null> {
  const key = JSON.stringify(light);
  const last = trees.get(name);
  if (last?.key === key) return last.lit;
  const model = await loadModel(name);
  if (!model) return null;
  const { lit, jobs } = lightModel(model, light);
  for (const job of jobs) job();
  trees.set(name, { key, lit });
  return lit;
}

async function litGarden(order: OrderLight, light: SceneLight): Promise<LitGarden | null> {
  const key = `${hourKey(order.hour)}:${order.moon}`;
  if (garden?.key === key) return garden.lit;
  const [hill, bostan, trees] = await Promise.all([loadModel("hill"), loadModel("bostan"), loadModel("trees")]);
  if (!hill || !bostan || !trees) return null;
  const { garden: lit, jobs } = lightGarden({ hill, bostan, trees }, light);
  for (const job of jobs) job();
  garden = { key, lit };
  return lit;
}
