/**
 * The meadow: grass, wind and flowers, the same in the garden behind every
 * page (GardenEngine) and in the planting bed of «السبحة» (PlantingBed).
 *
 * Nothing answers the wind at once. A gust travels across the field; grass,
 * stems and flower heads are each pulled by it through a spring of their own
 * weight, so they lag, swing past and settle. A finger parts the grass the same
 * way.
 *
 * Cost: a standing plant is one image (stem and leaves) and a flower head, both
 * painted once, a little a frame, laid on one sheet (spriteSheet.ts) and then
 * only moved. Grass is drawn as one path for each shade of a row. The light of
 * the next hour is painted beside the one that shows (prepare), a little a
 * frame, and put on when it is whole (wearNext).
 *
 * The day's first flowers are drawn here, one by one. All those after them are
 * the field's (flowerField.ts), row by row among the same grass.
 */
import { seededRandom } from "@/components/ufuq/garden/gardenMath";
import { context2d, newCanvas, type AnyCanvas, type Ctx2D } from "@/components/ufuq/garden/canvasKit";
import { clamp, css, hex, lerp, mixRgb, noise2, smooth, TAU, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import { drawSheetSprite, packSheet, type SheetSprite } from "@/components/ufuq/garden/spriteSheet";
import { gradeSprite, isPlain, type Grade } from "@/components/ufuq/garden/spriteGrade";
import { MODEL_STAGES, modelFlowerHead, modelLeaf, type LeafKind } from "@/components/ufuq/garden/flowerModel";
import type { GardenPlant } from "@/components/ufuq/garden/gardenPlan";
import { FlowerField } from "@/components/ufuq/garden/flowerField";
import type { Brush } from "@/components/ufuq/garden/chip/Brush";
import type { Blooms } from "@/components/ufuq/garden/chip/Blooms";
import { rampOf, type Ramp, type Turf } from "@/components/ufuq/garden/chip/Turf";
import type { Order } from "@/components/ufuq/garden/paintOrders";
import type { PaintShop } from "@/components/ufuq/garden/paintShop";
import { line, onChip, type Pen } from "@/components/ufuq/garden/pen";
import type { FlowerKind, Sprite, SpriteMode } from "@/components/ufuq/garden/gardenSprites";

/** Seconds from the count to each moment of a planting. */
export const PLANTING = { land: 1, grow: 1.05, bloom: 6.6, settled: 9.4 } as const;
const HEAD_CACHE_BYTES = 12 * 1024 * 1024;

export type MeadowTheme = {
  root: Rgb;
  mid: Rgb;
  tip: Rgb;
  /** The pale side a blade shows as a gust turns it. */
  sheen: Rgb;
  /** What the far rows fade into. */
  far: Rgb;
  /** The hour's light on stems and soil. */
  tint: Rgb;
};

export const MEADOW_THEMES: Record<SpriteMode, MeadowTheme> = {
  night: { root: hex("#02070d"), mid: hex("#0a2629"), tip: hex("#34686a"), sheen: hex("#a8cfe2"), far: hex("#2a4468"), tint: [0.3, 0.4, 0.55] },
  day: { root: hex("#123418"), mid: hex("#3c8436"), tip: hex("#9fce58"), sheen: hex("#ecf7ae"), far: hex("#93bd94"), tint: [1, 0.98, 0.93] },
};

/** Everything the light of an hour decides about the meadow. */
export type MeadowLook = {
  /** Which of the two paintings of a flower it starts from. */
  mode: SpriteMode;
  theme: MeadowTheme;
  grade: Grade;
  /** How awake the flowers are that close at night, 0 → 1. */
  awake: number;
  /** Dew on open roses, 0 → 1. */
  dew: number;
};

export const plainLook = (mode: SpriteMode): MeadowLook => ({
  mode,
  theme: MEADOW_THEMES[mode],
  grade: { mul: [255, 255, 255], add: [0, 0, 0] },
  awake: mode === "day" ? 1 : 0,
  dew: 0,
});

/** The images of the meadow under one light. */
type Paint = {
  look: MeadowLook;
  gradients: Map<number, CanvasGradient[]>;
  /** The same colours, as the chip reads them. */
  ramp: Ramp | null;
  /** Every image that is wanted has come. */
  whole: boolean;
  /** The two leaves a seed opens with, and the soil round it. */
  sprout: AnyCanvas | null;
  soil: AnyCanvas | null;
  /** Heads and leaves under this light, where it is neither plain day nor night. */
  graded: Map<string, Sprite | null>;
  tail: AnyCanvas | null;
  /** What each plant wears, while another light shows. */
  worn: Map<Plant, Pick<Plant, "body" | "head">>;
};
const freshPaint = (look: MeadowLook): Paint => ({ look, gradients: new Map(), ramp: null, whole: false, sprout: null, soil: null, graded: new Map(), tail: null, worn: new Map() });

/** Stem length and head size of each kind, at scale 1. */
export const SHAPE: Record<FlowerKind, { stem: number; size: number }> = {
  rose: { stem: 58, size: 30 },
  tulip: { stem: 46, size: 18 },
  poppy: { stem: 44, size: 21 },
  daisy: { stem: 34, size: 15 },
  lavender: { stem: 36, size: 15 },
  jasmine: { stem: 34, size: 19 },
};

export type MeadowLayout = {
  w: number;
  /** Where the ground begins. */
  horizon: number;
  /** Where the nearest grass is rooted. */
  bottom: number;
  rows: number;
  /** How quickly rows spread apart toward the eye. */
  spread: number;
  /** Blade heights, from the farthest row to the nearest. */
  blade: [number, number];
  bladeWidth: [number, number];
  /** Blades in the farthest and nearest rows of a phone's width. */
  count: [number, number];
  /** Where flowers are rooted, and their scale, from far to near. */
  plantY: [number, number];
  plantScale: [number, number];
  margin: number;
  /** Seed heads among the blades. */
  tails: boolean;
  /** Moves a flower along the bed. */
  slot?: (plan: GardenPlant) => number;
};

export type Blade = { x: number; h: number; w: number; lean: number; ph: number; shade: number; dy: number; flex: number; arch: number; tail: boolean };
type Row = { z: number; y: number; h: number; blades: Blade[]; tails: Blade[]; pos: Float32Array; vel: Float32Array; gust: Float32Array };
/** What the meadow has where the graphics chip draws it: grass that bends by itself, beds for the field, and a shop that paints its images. */
export type MeadowChip = { turf: Turf; blooms: Blooms; shop: PaintShop };
export type Plant = {
  plan: GardenPlant;
  x: number;
  y: number;
  stem: number;
  size: number;
  tilt: number;
  ph: number;
  side: 1 | -1;
  view: number;
  /** How far open a standing flower is. */
  open: number;
  /** Seconds since its count, or null once it stands. */
  age: number | null;
  /** Planted with a seed of light; false comes up quietly. */
  seeded: boolean;
  /** Seconds of growth still to be given by further counts. */
  fed: number;
  body: SheetSprite | null;
  /** The open head, once it lies on the sheet with the stem. */
  head: SheetSprite | null;
  /** The end of the stem at rest, for a standing plant. */
  rest: { x: number; y: number; a: number } | null;
  fade: number;
  /** Stem and head springs. */
  s: number;
  v: number;
  hs: number;
  hv: number;
  glow: number;
  /** Dew on a rose that has just opened; it dries in a minute. */
  wet: number;
  tx: number;
  ty: number;
};
type Curve = { X: number[]; Y: number[]; A: number[] };
type Touch = { x: number; y: number; v: number; on: number };

export const COLUMN = 9;
export const EDGE = 14;
const LEAVES: LeafKind[] = ["rose", "rose2", "young", "blade"];
export const SHADES = 5;
/** One planted with a seed of light opens in every painted step; one that comes up quietly, in every fourth. */
const QUIET_STEPS = 4;

export class Meadow {
  time = 0;
  plants: Plant[] = [];
  readonly field: FlowerField;
  readonly rows: Row[] = [];
  private layout: MeadowLayout | null = null;
  private paint: Paint = freshPaint(plainLook("night"));
  private next: Paint | null = null;
  private dpr = 1;
  private thin = 1;
  private touching: Touch | null = null;
  /** Heads and leaves as painted by plain day or night; an hour only tints them. */
  private models = new Map<string, Sprite | null>();
  private modelBytes = 0;
  private drop: AnyCanvas | null = null;

  constructor(private readonly chip: MeadowChip | null = null) {
    this.field = new FlowerField(chip);
  }

  /** Lay the grass out for this size. The same size always gives the same meadow. */
  arrange(layout: MeadowLayout, dpr: number) {
    this.layout = layout;
    this.dpr = dpr;
    this.forgetPaint();
    const rnd = seededRandom(1447);
    const { w, horizon, bottom, rows, blade, bladeWidth, count } = layout;
    const columns = Math.ceil((w + EDGE * 2) / COLUMN) + 2;
    this.rows.length = 0;
    for (let r = 0; r < rows; r++) {
      const z = r / (rows - 1);
      const y = horizon - 1 + Math.pow(z, layout.spread) * (bottom - horizon + 1);
      const h = lerp(blade[0], blade[1], Math.pow(z, 1.15));
      const blades: Blade[] = [];
      // A wide screen gets more grass, but not in proportion: its cost would grow with it.
      const n = Math.round(Math.pow(w / 390, 0.65) * lerp(count[0], count[1], Math.pow(z, 0.7)));
      for (let i = 0; i < n; i++) {
        const x = rnd() * (w + EDGE * 2) - EDGE;
        const clump = noise2(x * lerp(0.07, 0.03, z) + r * 7.3, r * 1.7);
        if (clump < 0.29 && rnd() < 0.65) continue;
        const arch = rnd() < 0.14 ? (rnd() < 0.5 ? -1 : 1) : 0;
        blades.push({
          x,
          h: h * (0.42 + 0.75 * clump) * (0.7 + 0.5 * rnd()) * (arch ? 1.15 : 1),
          w: lerp(bladeWidth[0], bladeWidth[1], z) * (0.6 + 0.7 * rnd()),
          lean: (rnd() - 0.5) * 0.7 + (clump - 0.5) * 0.3,
          ph: rnd() * TAU,
          shade: rnd() * 0.55 + clump * 0.35,
          dy: (rnd() - 0.5) * lerp(3, 14, z),
          flex: 0.75 + rnd() * 0.5,
          arch,
          tail: layout.tails && z > 0.3 && z < 0.75 && !arch && i % 43 === 5,
        });
      }
      this.rows.push({ z, y, h, blades, tails: blades.filter((b) => b.tail), pos: new Float32Array(columns), vel: new Float32Array(columns), gust: new Float32Array(columns) });
    }
    this.chip?.turf.sow(this.rows);
    this.field.arrange(layout, this.rows, dpr);
    // A turned phone does not restart a flower that is growing.
    this.plants = this.plants.map((p) => ({ ...this.place(p.plan), age: p.age, seeded: p.seeded, fed: p.fed }));
    this.sortPlants();
  }

  /** Stand under this light at once; what it needs is painted as it comes to be drawn. */
  light(look: MeadowLook) {
    this.chip?.shop.forget(this.paint);
    if (this.next) this.chip?.shop.forget(this.next);
    this.next = null;
    this.paint = freshPaint(look);
    this.field.light(look);
    for (const p of this.plants) p.body = p.head = null;
  }

  /** Begin painting the meadow under another light, while this one shows. */
  prepare(look: MeadowLook) {
    if (this.next) this.chip?.shop.forget(this.next);
    this.next = freshPaint(look);
    this.field.prepare(look);
  }

  /** Paint the coming light for `ms` milliseconds. True when it is whole. */
  paintNext(ms: number): boolean {
    const { next, paint } = this;
    if (!next) return true;
    const until = performance.now() + ms;
    this.wear(next);
    const whole = this.paintPlants(ms);
    this.wear(paint);
    return whole && this.field.paintNext(until - performance.now());
  }

  /** The coming light takes over. */
  wearNext() {
    if (!this.next) return;
    this.wear(this.next);
    this.field.wearNext();
    this.paint.worn.clear();
    this.next = null;
  }

  private wear(paint: Paint) {
    for (const p of this.plants) {
      this.paint.worn.set(p, { body: p.body, head: p.head });
      const worn = paint.worn.get(p);
      p.body = worn?.body ?? null;
      p.head = worn?.head ?? null;
    }
    this.paint = paint;
  }

  /** Slow phone: draw every other row. Flowers always stay. */
  thinOut() {
    this.thin = 2;
  }

  /**
   * The day's first flowers. Those already here stay as they are; new ones grow if `grow`, the first `seeds`
   * from a seed of light. Returns those that come up quietly.
   */
  setPlants(plans: GardenPlant[], grow: boolean, seeds = 0): Plant[] {
    const quiet: Plant[] = [];
    const have = new Map(this.plants.map((p) => [p.plan.id, p]));
    let left = seeds;
    this.plants = plans.map((plan) => {
      const known = have.get(plan.id);
      if (known) return known;
      const p = this.place(plan);
      if (grow) {
        p.age = 0;
        p.fade = 1;
        p.seeded = left > 0;
        left -= 1;
        if (!p.seeded) quiet.push(p);
      }
      return p;
    });
    this.sortPlants();
    this.want();
    return quiet;
  }

  /** Something new may be needed. */
  private want() {
    this.paint.whole = false;
    if (this.next) this.next.whole = false;
  }

  /** Everything still growing stands. */
  settle() {
    for (const p of this.plants) p.age = null;
    this.field.settle();
    this.want();
  }

  clearPlants() {
    this.plants = [];
    this.field.clear();
  }

  /** A finger over the grass, moving at `v` pixels a millisecond. */
  touch(x: number, y: number, v: number) {
    this.touching = { x, y, v: clamp(v, -1.5, 1.5), on: 1 };
  }

  /** How near a finger is, 0 → 1. */
  touchAt(x: number, y: number, reach: number): number {
    const t = this.touching;
    if (!t) return 0;
    return t.on * Math.exp(-(((x - t.x) / reach) ** 2) - ((y - t.y) / (reach * 1.8)) ** 2);
  }

  private sortPlants() {
    this.plants.sort((a, b) => a.y - b.y);
  }

  private place(plan: GardenPlant): Plant {
    const L = this.layout!;
    const rnd = seededRandom(plan.seed ^ 0x5bd1e995);
    const near = lerp(L.plantScale[0], L.plantScale[1], plan.depth);
    const shape = SHAPE[plan.kind];
    const slot = L.slot ? L.slot(plan) : plan.slot;
    // Among the full roses, some are buds or half open; the first of the day is always full.
    const half = plan.kind === "rose" && !(plan.planted && plan.index === 0) && rnd() < 0.24;
    return {
      plan,
      x: L.margin + slot * (L.w - L.margin * 2),
      y: lerp(L.plantY[0], L.plantY[1], plan.depth),
      stem: shape.stem * near * (0.8 + rnd() * 0.34),
      size: shape.size * near * (0.88 + rnd() * 0.24),
      tilt: (rnd() - 0.5) * 0.4,
      ph: rnd() * TAU,
      side: rnd() < 0.5 ? 1 : -1,
      view: rnd() < 0.5 ? 0 : 1,
      open: plan.planted && plan.index === 0 ? 1 : half ? 0.3 + rnd() * 0.22 : 0.84 + rnd() * 0.16,
      age: null,
      seeded: false,
      fed: 0,
      body: null,
      head: null,
      rest: null,
      fade: 0,
      s: 0, v: 0, hs: 0, hv: 0,
      glow: 0,
      wet: 0,
      tx: 0, ty: 0,
    };
  }

  // ───────────────────────── Wind and growth ─────────────────────────

  /** A gust crossing the field: calm for longer than it blows. */
  gust(x: number, z: number): number {
    return smooth(0.46, 0.8, noise2(x * 0.0055 - this.time * 0.42 + z * 0.7 + 40, this.time * 0.06 + z * 0.35 + 9));
  }

  /** The push of the air, for anything that stands in it. Roughly −0.2 … 1.2. */
  wind(x: number, z: number): number {
    const t = this.time;
    return 0.15 * Math.sin(t * 0.8 + x * 0.012) + 0.08 * Math.sin(t * 2.1 + x * 0.031 + z * 3) + this.gust(x, z) * 0.95;
  }

  /** What a finger adds: it parts what stands around it, and carries it along a little. */
  private part(x: number, y: number): number {
    const near = this.touchAt(x, y, 30);
    if (near < 0.01) return 0;
    const t = this.touching!;
    return near * (clamp((x - t.x) / 6, -1, 1) * 1.7 + t.v * 1.4);
  }

  /** `dt`: seconds since the last frame. Growing keeps to real time however slow the frames are. */
  step(dt: number) {
    const n = Math.max(1, Math.ceil(dt / 0.034));
    const d = dt / n;
    const L = this.layout;
    if (!L) return;
    for (let i = 0; i < n; i++) {
      this.time += d;
      if (this.touching) {
        this.touching.on -= d * 2.2;
        if (this.touching.on <= 0) this.touching = null;
      }
      for (const row of this.rows) {
        const pull = lerp(46, 25, row.z);
        const drag = lerp(5.4, 3.7, row.z);
        for (let c = 0; c < row.pos.length; c++) {
          const x = c * COLUMN - EDGE;
          if (i === 0) row.gust[c] = this.gust(x, row.z);
          const force = 0.15 * Math.sin(this.time * 0.8 + x * 0.012) + 0.08 * Math.sin(this.time * 2.1 + x * 0.031 + row.z * 3) + row.gust[c] * 0.95 + (this.touching ? this.part(x, row.y - row.h * 0.5) : 0);
          row.vel[c] += ((force - row.pos[c]) * pull - row.vel[c] * drag) * d;
          row.pos[c] += row.vel[c] * d;
        }
      }
      for (const p of this.plants) {
        const force = (this.wind(p.x, clamp((p.y - L.horizon) / (L.bottom - L.horizon))) + (this.touching ? this.part(p.x, p.y - p.stem * 0.7) : 0)) * 0.75;
        p.v += ((force - p.s) * (1700 / (p.stem + 30)) - p.v * 2.6) * d;
        p.s += p.v * d;
        p.hv += ((p.s - p.hs) * 40 - p.hv * 3.6) * d;
        p.hs += p.hv * d;
        p.glow = Math.max(0, p.glow - d * 0.8);
        p.wet = p.seeded && p.age !== null && p.age > PLANTING.bloom ? Math.min(1, p.wet + d * 0.6) : Math.max(0, p.wet - d / 60);
        if (p.body) p.fade = Math.min(1, p.fade + d * 2.5);
      }
    }
    this.field.step(dt, (x, y, z) => this.wind(x, z) + (this.touching ? this.part(x, y) : 0));
    for (const p of this.plants) {
      if (p.age === null) continue;
      // Growth given by further counts is spent smoothly, never as a jump.
      const extra = Math.min(p.fed, dt * 1.6);
      p.fed -= extra;
      p.age += dt * (p.seeded ? 1 : 1.5) + extra;
      this.paint.whole = false;
      // Nothing more is seen of a quiet one once it is open.
      if (p.age > (p.seeded ? PLANTING.settled : PLANTING.bloom + 0.1)) p.age = null;
    }
  }

  // ───────────────────────── Painted once ─────────────────────────

  /** Everything painted, in every light. */
  forgetPaint() {
    this.models.clear();
    this.modelBytes = 0;
    this.field.forgetPaint();
    this.light(this.paint.look);
  }

  private headKey(p: Plant, step: number) {
    return `${this.paint.look.mode}:${p.plan.kind}:${p.plan.variant}:${p.view}:${step}`;
  }

  /** An image under this light: painted once by plain day or night, then tinted by the hour. Undefined: not painted yet. */
  private seen(key: string): Sprite | null | undefined {
    if (this.chip) return this.paint.graded.get(key);
    const model = this.models.get(key);
    if (!model || isPlain(this.paint.look.grade)) return model;
    let sprite = this.paint.graded.get(key);
    if (sprite === undefined) {
      sprite = gradeSprite(model, this.paint.look.grade);
      this.paint.graded.set(key, sprite);
    }
    return sprite;
  }

  private keep(key: string, sprite: Sprite | null) {
    this.models.set(key, sprite);
    if (sprite) this.modelBytes += sprite.canvas.width * sprite.canvas.height * 4;
  }

  /** Heads are painted for the nearest flowers and drawn smaller for the rest. */
  private headSize(kind: FlowerKind): number {
    return SHAPE[kind].size * (this.layout?.plantScale[1] ?? 1);
  }

  /** An image from the shop: undefined while it is on its way. */
  private ordered(key: string, order: () => Order): Sprite | null | undefined {
    const { graded, look } = this.paint;
    let image = graded.get(key);
    if (image !== undefined) return image;
    image = this.chip!.shop.get(`${key}@${this.dpr}:${this.layout?.plantScale[1].toFixed(3)}:${look.grade.mul}:${look.grade.add}`, this.paint, order);
    if (image !== undefined) graded.set(key, image);
    return image;
  }

  private paintHead(p: Plant, step: number): Sprite | null | undefined {
    const key = this.headKey(p, step);
    if (this.chip) {
      const { kind, variant } = p.plan;
      const { mode, grade } = this.paint.look;
      return this.ordered(key, () => ({ what: "head", kind, variant, stage: step, size: this.headSize(kind), mode, dpr: this.dpr, view: p.view, grade }));
    }
    if (!this.models.has(key)) {
      this.keep(key, modelFlowerHead(p.plan.kind, p.plan.variant, step / (MODEL_STAGES - 1), this.headSize(p.plan.kind), this.paint.look.mode, this.dpr, p.view));
      if (this.modelBytes > HEAD_CACHE_BYTES) this.trimHeads();
    }
    return this.seen(key) ?? null;
  }

  /** Keep the images in use; the steps of flowers already open can be painted again. */
  private trimHeads() {
    const used = new Set<string>();
    for (const p of this.plants) {
      if (p.age === null) used.add(this.headKey(p, this.standingStep(p)));
      else for (const i of this.stepsFrom(p, 0)) used.add(this.headKey(p, i));
    }
    for (const [key, sprite] of this.models) {
      if (used.has(key) || key.startsWith("leaf:")) continue;
      this.models.delete(key);
      this.paint.graded.delete(key);
      if (sprite) this.modelBytes -= sprite.canvas.width * sprite.canvas.height * 4;
    }
  }

  /** Daisies, tulips and poppies close at night; jasmine opens then; roses stay open. */
  private fullyOpen(p: Plant): number {
    const { awake } = this.paint.look;
    const kind = p.plan.kind;
    if (kind === "jasmine") return p.open * lerp(1, 0.6, awake);
    if (kind === "rose" || kind === "lavender") return p.open;
    return p.open * lerp(0.45, 1, awake);
  }

  private standingStep(p: Plant): number {
    // Few distinct steps, so few images: half open, or open.
    return Math.round((Math.round(this.fullyOpen(p) * 8) / 8) * (MODEL_STAGES - 1));
  }

  /** The painted steps a flower still goes through, from `at`. One that is open has only its last. */
  private stepsFrom(p: Plant, at: number): number[] {
    const by = p.seeded ? 1 : QUIET_STEPS;
    const top = this.standingStep(p);
    const steps: number[] = [];
    if (at < top) for (let i = Math.floor(at / by) * by; i < top; i += by) steps.push(i);
    steps.push(top);
    return steps;
  }

  private leafImage(kind: LeafKind): Sprite | null | undefined {
    const key = this.leafKey(kind);
    if (this.chip) {
      const { mode, grade } = this.paint.look;
      return this.ordered(key, () => ({ what: "leaf", kind, mode, dpr: this.dpr, grade }));
    }
    if (!this.models.has(key)) this.keep(key, modelLeaf(kind, this.paint.look.mode, this.dpr));
    return this.seen(key) ?? null;
  }

  private leafKey(kind: LeafKind) {
    return `leaf:${this.paint.look.mode}:${kind}`;
  }

  /** The stem and leaves of a standing plant, as one image. */
  private paintBody(p: Plant): Sprite | null {
    const w = p.stem * 1.6 + 36;
    const h = p.stem + 16;
    const canvas = newCanvas(w * this.dpr, h * this.dpr);
    const g = context2d(canvas);
    if (!g) return null;
    g.setTransform(this.dpr, 0, 0, this.dpr, (w / 2 - p.x) * this.dpr, (h - 3 - p.y) * this.dpr);
    this.drawStem(g, p, this.curve(p, 1, 0), 1);
    return { canvas, w, h, ax: w / 2, ay: h - 3 };
  }

  /** Paint what will soon be needed for `ms` milliseconds (Infinity: all of it). True when nothing is left. */
  paintAhead(ms: number): boolean {
    const until = performance.now() + ms;
    return this.paintPlants(ms) && this.field.paintAhead(until - performance.now());
  }

  /** The same where the shop paints: ask for all of it at once, and put each flower together as its images come. */
  private gatherPlants(ms: number): boolean {
    const { paint } = this;
    if (paint.whole) return true;
    const until = performance.now() + ms;
    let whole = true;
    const has = (image: Sprite | null | undefined) => {
      if (image === undefined) whole = false;
      return image !== undefined;
    };
    for (const seeded of [true, false]) {
      for (const p of this.plants) {
        if (p.age === null || p.seeded !== seeded) continue;
        for (const i of this.stepsFrom(p, this.stagePosition(p))) has(this.paintHead(p, i));
      }
    }
    const leaves = LEAVES.map((kind) => has(this.leafImage(kind))).every(Boolean);
    for (const p of this.plants) {
      const head = this.paintHead(p, this.standingStep(p));
      if (!has(head) || !leaves || (p.body && p.head)) continue;
      if (performance.now() >= until) return false;
      p.body ??= this.paintBody(p);
      p.head = head ?? null;
      const c = this.curve(p, 1, 0);
      const n = c.A.length;
      p.rest = { x: c.X[n], y: c.Y[n], a: c.A[n - 1] };
    }
    paint.whole = whole;
    return whole;
  }

  private paintPlants(ms: number): boolean {
    if (this.chip) return this.gatherPlants(ms);
    const until = performance.now() + ms;
    const over = () => performance.now() >= until;
    for (const kind of LEAVES) {
      if (this.models.has(this.leafKey(kind))) continue;
      this.leafImage(kind);
      if (over()) return false;
    }
    // The next steps of the flowers that are growing come first, and before all those with a seed of light.
    for (const seeded of [true, false]) {
      for (const p of this.plants) {
        if (p.age === null || p.seeded !== seeded) continue;
        for (const i of this.stepsFrom(p, this.stagePosition(p))) {
          if (this.models.has(this.headKey(p, i))) continue;
          this.paintHead(p, i);
          if (over()) return false;
        }
      }
    }
    for (const p of this.plants) {
      if (!this.models.has(this.headKey(p, this.standingStep(p)))) {
        this.paintHead(p, this.standingStep(p));
        if (over()) return false;
      }
      if (!p.body) {
        p.head = null;
        p.body = this.paintBody(p);
        const c = this.curve(p, 1, 0);
        const n = c.A.length;
        p.rest = { x: c.X[n], y: c.Y[n], a: c.A[n - 1] };
        if (over()) return false;
      }
    }
    this.gather();
    return true;
  }

  /** Once the flowers stand, lay all their stems and heads on one sheet. */
  private gather() {
    const standing = this.plants.filter((p) => p.age === null && p.body);
    const loose = standing.filter((p) => !p.head).length;
    // While others still grow, wait for a handful: laying a sheet costs a moment.
    if (!loose || (loose < 6 && loose < standing.length && this.plants.some((p) => p.age !== null))) return;
    const heads = new Map<string, SheetSprite>();
    for (const p of standing) {
      const key = this.headKey(p, this.standingStep(p));
      const head = p.head ?? this.seen(key);
      if (head && !heads.has(key)) heads.set(key, head);
    }
    const keys = [...heads.keys()];
    const sheet = packSheet([...heads.values(), ...standing.map((p) => p.body!)]);
    if (!sheet) return;
    keys.forEach((key, i) => heads.set(key, sheet[i]));
    standing.forEach((p, i) => {
      p.body = sheet[keys.length + i];
      p.head = heads.get(this.headKey(p, this.standingStep(p))) ?? null;
    });
  }

  /** Show everything finished, for a still picture. */
  finish() {
    this.paintPlants(Infinity);
    this.field.finish();
    for (const p of this.plants) p.fade = 1;
  }

  /** A soft plume of seeds, for the few blades that carry one. */
  private paintTail(): AnyCanvas {
    const canvas = newCanvas(10 * this.dpr, 22 * this.dpr);
    const g = context2d(canvas);
    if (!g) return canvas;
    g.scale(this.dpr, this.dpr);
    g.lineCap = "round";
    const rnd = seededRandom(3);
    const T = this.paint.look.theme;
    for (let i = 0; i < 46; i++) {
      const u = i / 46;
      const half = Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.08)) * 2.1;
      const side = i % 2 ? 1 : -1;
      const c: Rgb = mixRgb([176, 142, 84], [240, 224, 172], rnd());
      g.strokeStyle = css([c[0] * T.tint[0], c[1] * T.tint[1], c[2] * T.tint[2]], 0.85);
      g.lineWidth = 0.6;
      g.beginPath();
      g.moveTo(5, 20 - u * 17);
      g.lineTo(5 + side * half * (0.6 + rnd() * 0.5), 20 - u * 17 - 2.2 - rnd());
      g.stroke();
    }
    return canvas;
  }

  // ───────────────────────── One frame ─────────────────────────

  /** Rows `from` to `to`, with the flowers standing among them, back to front. `soft`: how far out of focus, on the chip. */
  draw(g: Pen, from = 0, to = this.rows.length, soft = 0) {
    const seeded = this.plants.filter((p) => p.seeded && p.age !== null);
    let next = 0;
    if (from > 0) while (next < this.plants.length && this.plants[next].y < this.rows[from - 1].y) next += 1;
    for (let r = from; r < to; r++) {
      const row = this.rows[r];
      while (next < this.plants.length && this.plants[next].y < row.y) this.drawPlant(g, this.plants[next++]);
      this.field.drawRow(g, r, row);
      if (r % this.thin !== 0 && r !== this.rows.length - 1) continue;
      if (onChip(g)) this.layRow(g, row, r, seeded, soft);
      else this.drawRow(g as Ctx2D, row, r, seeded);
    }
    if (to === this.rows.length) while (next < this.plants.length) this.drawPlant(g, this.plants[next++]);
  }

  /** One shade of a row's grass, from its tips to its roots: where each colour is, and how clear. */
  private stops(row: Row, b: number): Array<[at: number, colour: Rgb, a: number]> {
    const T = this.paint.look.theme;
    const away = Math.pow(1 - row.z, 2.4) * 0.6;
    // Far grass has no roots to see: it melts into the ground it stands on.
    const root = (row.h * 1.02) / (row.h * 1.02 + 4);
    const seen = 1 - smooth(0.06, 0.34, away);
    const tip = b < 4 ? mixRgb(mixRgb(T.mid, T.tip, 0.12 + b * 0.27), T.far, away) : mixRgb(mixRgb(T.tip, T.sheen, 0.5), T.far, away * 0.7);
    return [
      [0, mixRgb(tip, T.sheen, b > 2 ? 0.22 : 0.06), 1],
      [0.42, mixRgb(tip, T.mid, 0.42), 1],
      [Math.min(0.8, root - 0.1), mixRgb(T.mid, T.root, 0.55 - away * 0.5), lerp(0.7, 1, seen)],
      [seen < 1 ? root : 1, mixRgb(T.root, T.far, away * 0.7), seen],
    ];
  }

  /** The same row on the chip, which bends every blade itself. `soft`: how far out of focus it is. */
  private layRow(g: Brush, row: Row, r: number, seeded: Plant[], soft: number) {
    const { paint, time } = this;
    paint.ramp ??= rampOf(this.rows.length, SHADES, (i, b) => this.stops(this.rows[i], b));
    const { ramp } = paint;
    const seeds = seeded.map((p) => ({ x: p.x, y: p.y, room: smooth(0.5, 1.7, p.age ?? 0) * smooth(PLANTING.settled, PLANTING.bloom, p.age ?? 0) })).filter((s) => s.room > 0);
    g.then(() => this.chip!.turf.row(r, row, ramp, g, time, soft, seeds));
    for (const b of row.tails) {
      // Only where a seed head hangs must the page know where a blade's tip is.
      const at = clamp((b.x + EDGE) / COLUMN, 0, row.pos.length - 1.01);
      const i = Math.floor(at);
      const push = lerp(row.pos[i], row.pos[i + 1], at - i);
      const gust = lerp(row.gust[i], row.gust[i + 1], at - i);
      const bend = clamp(b.lean + push * 0.5 * b.flex + Math.sin(time * 7 + b.ph) * 0.05 * (0.25 + gust), -1.35, 1.35);
      this.drawTail(g, row, b.x + Math.sin(bend * 0.72) * b.h, row.y + b.dy - Math.cos(bend * 0.82) * b.h, bend);
    }
  }

  private drawTail(g: Pen, row: Row, x: number, y: number, bend: number) {
    this.paint.tail ??= this.paintTail();
    const k = lerp(0.6, 1.15, row.z);
    g.save();
    g.translate(x, y);
    g.rotate(bend * 0.9);
    g.drawImage(this.paint.tail, -5 * k, -18 * k, 10 * k, 22 * k);
    g.restore();
  }

  /** `key` keeps apart the shades made for different canvases. */
  drawRow(g: Ctx2D, row: Row, r: number, seeded: Plant[] = [], key = 0) {
    let shades = this.paint.gradients.get(key + r);
    if (!shades) {
      shades = Array.from({ length: SHADES }, (_, b) => {
        const fill = g.createLinearGradient(0, row.y - row.h * 1.02, 0, row.y + 4);
        for (const [at, colour, a] of this.stops(row, b)) fill.addColorStop(at, css(colour, a));
        return fill;
      });
      this.paint.gradients.set(key + r, shades);
    }
    const paths = shades.map(() => new Path2D());
    const tails: Array<[number, number, number]> = [];
    const last = row.pos.length - 1.01;
    for (const b of row.blades) {
      const at = clamp((b.x + EDGE) / COLUMN, 0, last);
      const i = Math.floor(at);
      const push = lerp(row.pos[i], row.pos[i + 1], at - i);
      const gust = lerp(row.gust[i], row.gust[i + 1], at - i);
      const y = row.y + b.dy;
      let bh = b.h;
      for (const p of seeded) {
        // The grass bows aside where a seed lands, and comes back once the flower stands.
        const age = p.age ?? 0;
        const room = smooth(0.5, 1.7, age) * smooth(PLANTING.settled, PLANTING.bloom, age);
        if (room > 0) bh *= 1 - 0.72 * room * Math.exp(-(((b.x - p.x) / 17) ** 2)) * smooth(p.y - 16, p.y - 3, y) * smooth(p.y + 40, p.y + 22, y);
      }
      const a = b.lean + push * 0.5 * b.flex + Math.sin(this.time * 7 + b.ph) * 0.05 * (0.25 + gust);
      const bend = clamp(a, -1.35, 1.35) + b.arch * 0.85;
      const tx = b.x + Math.sin(bend * 0.72) * bh;
      const ty = y - Math.cos(bend * 0.82) * bh * (b.arch ? 0.82 : 1);
      const mx = b.x + Math.sin(a * 0.3) * bh * 0.58;
      const my = y - Math.cos(a * 0.3) * bh * 0.62;
      const half = b.w * 0.5;
      const path = paths[clamp(Math.floor((b.shade + gust * 0.62) * 4), 0, SHADES - 1)];
      path.moveTo(b.x - half, y);
      path.quadraticCurveTo(mx - half * 0.9, my, tx, ty);
      path.quadraticCurveTo(mx + half * 0.9, my, b.x + half, y);
      if (b.tail) tails.push([tx, ty, bend]);
    }
    paths.forEach((path, i) => {
      g.fillStyle = shades[i];
      g.fill(path);
    });
    for (const [x, y, bend] of tails) this.drawTail(g, row, x, y, bend);
  }

  /** How grown a plant is, 0 → 1. */
  growth(p: Plant): number {
    return p.age === null ? 1 : clamp((p.age - PLANTING.grow) / (PLANTING.bloom - PLANTING.grow));
  }

  /** The line of a stem: a hooked sprout that straightens as it grows, bending in the wind. */
  private curve(p: Plant, G: number, push: number): Curve {
    const len = p.stem * (0.2 * smooth(0, 0.2, G) + 0.8 * smooth(0.17, 0.84, G));
    const hook = 2.5 * (1 - smooth(0.16, 0.42, G));
    const search = (1 - smooth(0.3, 0.9, G)) * 0.2 * Math.sin(this.time * 2.4 + p.ph);
    const n = 12;
    const X = [p.x];
    const Y = [p.y];
    const A: number[] = [];
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      const a = p.tilt * (0.35 + 0.5 * u) + 0.13 * Math.sin(u * 3.6 + 0.4) * p.side * smooth(0.2, 0.7, G) + (push * 0.34 + search) * u * 1.25 + hook * p.side * smooth(0.45, 1, u);
      A.push(a);
      X.push(X[i] + (Math.sin(a) * len) / n);
      Y.push(Y[i] - (Math.cos(a) * len) / n);
    }
    return { X, Y, A };
  }

  private drawStem(g: Pen, p: Plant, c: Curve, G: number) {
    const T = this.paint.look.theme;
    const n = c.A.length;
    const lit = (k: Rgb): Rgb => [k[0] * T.tint[0], k[1] * T.tint[1], k[2] * T.tint[2]];
    const young = 1 - smooth(0.3, 0.9, G);
    const kind = p.plan.kind;
    const rose = kind === "rose";
    const width = (rose ? 2 : 1.4) * lerp(0.6, 1, G) * clamp(p.size / 22, 0.6, 1.3);
    line(g, c.X, c.Y, width, lit(mixRgb([58, 106, 46], [168, 196, 112], young * 0.85)));
    g.translate(-width * 0.22, -width * 0.1);
    line(g, c.X, c.Y, width * 0.34, lit([176, 214, 120]), 0.7);
    g.translate(width * 0.22, width * 0.1);

    const nodes = rose ? [0.1, 0.24, 0.38, 0.52, 0.7] : kind === "tulip" ? [0.05, 0.12] : [0.2, 0.42];
    nodes.forEach((u, i) => {
      const open = smooth(0.14 + u * 0.42, 0.42 + u * 0.46, G);
      if (open < 0.02) return;
      const j = Math.min(n - 1, Math.floor(u * n));
      const side = (i % 2 ? -1 : 1) * p.side;
      const image = this.leafImage(!rose ? "blade" : open < 0.7 && G < 0.95 ? "young" : i % 2 ? "rose2" : "rose");
      if (!image) return;
      const k = (rose ? (p.size / 27) * (1.06 - u * 0.36) : p.stem / (kind === "tulip" ? 40 : 68)) * (0.25 + 0.75 * open);
      const rest = rose ? -0.38 + (i === 0 ? 0.2 : 0) : kind === "tulip" ? -1.15 : -0.75;
      g.save();
      g.translate(c.X[j], c.Y[j]);
      g.rotate(c.A[j] * 0.6);
      g.scale(side, 1);
      g.rotate(rest - (1 - open) * 0.75 + (G < 1 ? p.s * 0.16 * side : 0));
      g.drawImage(image.canvas, -image.ax * k, -image.ay * k, image.w * k, image.h * k);
      g.restore();
    });

    // The two seed leaves, folded over the sprout and then open.
    if (G < 0.56) {
      const q = Math.min(n, Math.round(n * lerp(0.98, 0.5, smooth(0.3, 0.56, G))));
      const k = clamp(p.size / 28, 0.6, 1.1) * smooth(0.02, 0.2, G);
      const open = smooth(0.24, 0.44, G);
      g.save();
      g.translate(c.X[q], c.Y[q]);
      g.rotate(c.A[Math.max(0, q - 1)]);
      g.globalAlpha = smooth(0.56, 0.46, G);
      for (const side of [-1, 1]) {
        g.save();
        g.rotate(side * lerp(0.12, 1.28, open));
        this.paint.sprout ??= paintSprout(lit([110, 170, 70]), mixRgb(lit([215, 240, 150]), [255, 255, 255], 0.12));
        g.drawImage(this.paint.sprout, -SPROUT.w * 0.5 * k, (1 - SPROUT.h) * k, SPROUT.w * k, SPROUT.h * k);
        g.restore();
      }
      g.restore();
    }
  }

  /** Where a flower is between two painted steps of opening. */
  private stagePosition(p: Plant): number {
    const full = this.standingStep(p);
    const G = this.growth(p);
    return G >= 1 ? full : full * (smooth(0.62, 1, G) * 0.97 + 0.03 * smooth(0.42, 0.7, G));
  }

  private drawPlant(g: Pen, p: Plant) {
    const G = this.growth(p);
    if (G <= 0 || (p.age === null && !p.body)) return;
    let x: number;
    let y: number;
    let angle: number;
    if (p.age === null && p.body && p.rest) {
      // Standing: one image leaning with the wind, the head following after.
      const rise = Math.max(1, p.y - p.rest.y);
      const lean = (clamp(p.s, -2, 2) * p.stem * 0.2) / rise;
      g.save();
      g.globalAlpha = p.fade;
      g.translate(p.x, p.y);
      g.transform(1, 0, -lean, 1, 0, 0);
      drawSheetSprite(g, p.body, -p.body.ax, -p.body.ay, p.body.w, p.body.h);
      g.restore();
      x = p.rest.x + lean * rise;
      y = p.rest.y;
      angle = p.rest.a * 0.8 + p.s * 0.3;
    } else {
      this.drawSoil(g, p, G);
      const c = this.curve(p, G, p.s);
      const n = c.A.length;
      this.drawStem(g, p, c, G);
      x = c.X[n];
      y = c.Y[n];
      angle = c.A[n - 1] * 0.8;
    }
    p.tx = x;
    p.ty = y;
    const bud = smooth(0.42, 0.7, G);
    if (bud < 0.02) return;
    const at = this.stagePosition(p);
    const open = p.age === null ? p.head : null;
    const [step, then = step] = open ? [at] : this.stepsFrom(p, at);
    // Not painted yet on a slow phone: the last step that is.
    let low = step;
    while (!open && low > 0 && !this.seen(this.headKey(p, low))) low -= 1;
    const base: SheetSprite | null | undefined = open ?? this.seen(this.headKey(p, low));
    if (!base) return;
    const k = (p.size / this.headSize(p.plan.kind)) * lerp(0.34, 1, bud);
    g.save();
    g.translate(x, y);
    g.rotate(angle + (p.hs - p.s) * 0.9 + p.hs * 0.12);
    g.scale(k, k);
    g.globalAlpha = p.age === null ? p.fade : 1;
    drawSheetSprite(g, base, -base.ax, -base.ay, base.w, base.h);
    // The next step over it, so the petals move and never jump.
    const above = low === step && then > step ? (at - step) / (then - step) : 0;
    const next = above > 0.02 ? this.seen(this.headKey(p, then)) : null;
    if (next) {
      g.globalAlpha = above;
      g.drawImage(next.canvas, -next.ax, -next.ay, next.w, next.h);
    }
    const dew = p.plan.kind === "rose" && p.open > 0.6 && G >= 1 ? Math.max(this.paint.look.dew, p.wet) : 0;
    if (dew > 0.02) this.drawDew(g, p, base.w, k, dew * (p.age === null ? p.fade : 1));
    g.restore();
    g.globalAlpha = 1;
  }

  /** A few drops on the open petals, each catching the light in its own moment. */
  private drawDew(g: Pen, p: Plant, w: number, k: number, dew: number) {
    this.drop ??= paintDrop();
    for (let i = 0; i < 4; i++) {
      const a = p.ph + i * 2.4;
      const reach = w * (0.09 + 0.045 * ((i * 7 + p.plan.seed) % 4));
      const r = (1.15 + ((i + p.plan.seed) % 3) * 0.3) / k;
      g.globalAlpha = dew * (0.62 + 0.38 * Math.max(0, Math.sin(this.time * 1.4 + p.ph + i * 1.9)) ** 4);
      g.drawImage(this.drop, Math.cos(a) * reach - r, -0.12 * w + Math.sin(a) * reach * 0.72 - r, r * 2, r * 2);
    }
  }

  private drawSoil(g: Pen, p: Plant, G: number) {
    if (!p.seeded) return;
    this.paint.soil ??= paintSoil(this.paint.look.theme);
    g.save();
    g.globalAlpha = smooth(0, 0.06, G) * smooth(PLANTING.settled, PLANTING.bloom, p.age ?? 0);
    g.drawImage(this.paint.soil, p.x - 11, p.y + 1 - 11 * 0.32, 22, 22 * 0.32);
    g.restore();
  }
}

/** One of the two leaves a seed opens with, standing on its foot; its size at full scale. */
const SPROUT = { w: 9, h: 11.6 };
function paintSprout(foot: Rgb, tip: Rgb): AnyCanvas {
  const k = 3;
  const canvas = newCanvas(SPROUT.w * k, SPROUT.h * k);
  const g = context2d(canvas);
  if (!g) return canvas;
  g.setTransform(k, 0, 0, k, (SPROUT.w / 2) * k, (SPROUT.h - 1) * k);
  const fill = g.createLinearGradient(0, 0, 0, -8);
  fill.addColorStop(0, css(foot));
  fill.addColorStop(1, css(tip));
  g.fillStyle = fill;
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(4.2, -2, 3.6, -9, 0, -9.6);
  g.bezierCurveTo(-3.6, -9, -4.2, -2, 0, 0);
  g.fill();
  return canvas;
}

/** Turned soil where a seed has landed. */
function paintSoil(T: MeadowTheme): AnyCanvas {
  const canvas = newCanvas(44, 44);
  const g = context2d(canvas);
  if (!g) return canvas;
  const fill = g.createRadialGradient(22, 22, 0, 22, 22, 22);
  fill.addColorStop(0, css([96 * T.tint[0], 66 * T.tint[1], 46 * T.tint[2]], 0.9));
  fill.addColorStop(1, css([40 * T.tint[0], 28 * T.tint[1], 22 * T.tint[2]], 0));
  g.fillStyle = fill;
  g.fillRect(0, 0, 44, 44);
  return canvas;
}

/** A drop of dew: clear, darker at its upper edge, with a point of light in it. */
function paintDrop(): AnyCanvas {
  const canvas = newCanvas(16, 16);
  const g = context2d(canvas);
  if (!g) return canvas;
  const body = g.createRadialGradient(9, 10, 0.5, 8, 8, 7.5);
  body.addColorStop(0, "rgba(255,255,255,0.75)");
  body.addColorStop(0.55, "rgba(226,240,255,0.3)");
  body.addColorStop(0.9, "rgba(90,70,90,0.3)");
  body.addColorStop(1, "rgba(90,70,90,0)");
  g.fillStyle = body;
  g.fillRect(0, 0, 16, 16);
  g.fillStyle = "rgba(255,255,255,1)";
  g.beginPath();
  g.arc(5.6, 5.4, 1.9, 0, TAU);
  g.fill();
  return canvas;
}
