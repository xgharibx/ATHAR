/**
 * Everything of the garden that is slow to paint, each as an order that says all there is to
 * know about it. The same order always gives the same image, so it can be painted anywhere:
 * in the garden's paint worker, or in the page where there is none (paintShop.ts).
 */
import { context2d, newCanvas, type AnyCanvas, type Ctx2D, type Picture } from "@/components/ufuq/garden/canvasKit";
import { paintBedStill } from "@/components/ufuq/garden/bedStill";
import { bostanAir, bostanGrows } from "@/components/ufuq/garden/bostan";
import { MODEL_STAGES, modelFlowerHead, modelLeaf, type LeafKind } from "@/components/ufuq/garden/flowerModel";
import { paintHillBlooms } from "@/components/ufuq/garden/flowerField";
import type { HourBlend } from "@/components/ufuq/garden/gardenHours";
import { hourKey } from "@/components/ufuq/garden/gardenHours";
import { paintGround, paintLand } from "@/components/ufuq/garden/gardenLand";
import { sceneLight } from "@/components/ufuq/garden/gardenLight";
import { groundOf } from "@/components/ufuq/garden/gardenMath";
import { lightModel, loadModel, type LitModel, type ModelLight, type ModelName } from "@/components/ufuq/garden/gardenModels";
import type { Rgb } from "@/components/ufuq/garden/gardenNoise";
import { paintMist } from "@/components/ufuq/garden/gardenSky";
import type { FlowerKind, SpriteMode } from "@/components/ufuq/garden/gardenSprites";
import { gradeSprite, type Grade } from "@/components/ufuq/garden/spriteGrade";

/** The light of an hour, and how much of tonight's Moon is lit: sceneLight() makes the rest of it. */
export type OrderLight = { hour: HourBlend; moon: number };
export type Screen = { w: number; h: number; dpr: number };
export type Order =
  | { what: "head"; kind: FlowerKind; variant: number; stage: number; size: number; mode: SpriteMode; dpr: number; view: number; grade: Grade }
  | { what: "leaf"; kind: LeafKind; mode: SpriteMode; dpr: number; grade: Grade }
  | { what: "model"; name: ModelName; light: ModelLight }
  | { what: "land"; light: OrderLight; screen: Screen }
  /** The colours the hills have taken up, `many` dabs of this day's. */
  | { what: "hills"; light: OrderLight; screen: Screen; day: string; many: number }
  /** The still part of the window of «السبحة». */
  | { what: "bed"; light: OrderLight; screen: Screen }
  | { what: "mist"; fog: Rgb };

/** A finished image. `ax`, `ay`: the point of it that is laid on the place it is for. */
export type Painted<P = Picture> = { canvas: P; w: number; h: number; ax: number; ay: number };

/** The land reaches this far over the feet of the hills: the minarets stand in it. */
const OVER = 290;
/** Where flowers may colour the hills, from this far over their feet to a little below. */
const HILLS = { over: 64, high: 78 };
/** Heads as painted by plain day or night are kept: every hour only tints them. */
const HEADS_KEPT = 160;
const heads = new Map<string, Painted | null>();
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
      return lit && { image: { canvas: lit.canvas, w: lit.canvas.width, h: lit.canvas.height, ax: 0, ay: 0 }, kept: false };
    }
    case "land": {
      const { w, h, dpr } = o.screen;
      const light = sceneLight(o.light.hour, o.light.moon);
      const lit = await litModel("mosque", light.model);
      const groundY = groundOf(h);
      const top = Math.max(0, Math.floor(groundY - OVER));
      const canvas = newCanvas(w * dpr, (h - top) * dpr);
      const g = context2d(canvas);
      if (!g || !lit) return null;
      const scale = () => g.setTransform(dpr, 0, 0, dpr, 0, -top * dpr);
      scale();
      paintLand(g, w, groundY, light, lit);
      scale();
      paintGround(g, w, h, light, true);
      return { image: { canvas, w, h: h - top, ax: 0, ay: -top }, kept: false };
    }
    case "hills": {
      const { w, h, dpr } = o.screen;
      const groundY = groundOf(h);
      const top = Math.floor(groundY - HILLS.over);
      const key = `${o.day}:${w}x${h}@${dpr}:${hourKey(o.light.hour)}:${o.light.moon.toFixed(3)}`;
      const mosque = await loadModel("mosque");
      if (hills?.key !== key || hills.many > o.many) {
        const canvas = newCanvas(w * dpr, HILLS.high * dpr);
        const g = context2d(canvas);
        if (!g) return null;
        g.setTransform(dpr, 0, 0, dpr, 0, -top * dpr);
        hills = { key, g, canvas, many: 0 };
      }
      const light = sceneLight(o.light.hour, o.light.moon);
      paintHillBlooms(hills.g, o.day, hills.many, o.many, w, groundY, light.mult, light.fog, mosque ? bostanGrows(mosque, w, groundY) : undefined);
      hills.many = o.many;
      return { image: { canvas: hills.canvas, w, h: HILLS.high, ax: 0, ay: -top }, kept: true };
    }
    case "bed": {
      const { w, h, dpr } = o.screen;
      const canvas = paintBedStill(w, h, dpr, sceneLight(o.light.hour, o.light.moon), await loadModel("mosque"));
      return canvas && { image: { canvas, w, h, ax: 0, ay: 0 }, kept: false };
    }
    case "mist": {
      const canvas = paintMist(o.fog);
      return { image: { canvas, w: canvas.width, h: canvas.height, ax: 0, ay: 0 }, kept: false };
    }
  }
}

async function litModel(name: ModelName, light: ModelLight): Promise<LitModel | null> {
  const model = await loadModel(name);
  if (!model) return null;
  const { lit, jobs } = lightModel(model, light, name === "mosque" ? bostanAir : undefined);
  for (const job of jobs) job();
  return lit;
}
