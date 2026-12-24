/**
 * The planting bed: a close view of today's garden, shown above the counter of
 * «السبحة», where a person sees their own dhikr planted.
 *
 * A small light leaves the counter and sinks into the soil; a hooked sprout
 * pushes up, the stem rises, leaves unfold one after another, a bud swells and
 * the petals open one by one from the outside in. Then the flower stands with
 * the others, in the place it keeps (gardenPlan.ts).
 *
 * Every count plants a flower of its own, and counting fast never makes a queue:
 * at most two are planted this way at once. Each of the others gets a small light
 * that flies to its place, where it comes up quickly, and every count makes the
 * growing ones open sooner. After the first fifty they join the field, out to
 * the hills (flowerField.ts).
 *
 * The grass, the wind and the flowers are the meadow's (meadow.ts), and the light
 * is the hour's (gardenLight.ts), the same as in the garden behind the pages.
 */
import { cancelFrame, context2d, newCanvas, requestFrame, screenContext, type AnyCanvas, type Ctx2D, type Picture } from "@/components/ufuq/garden/canvasKit";
import { css, lerp, mixRgb, smooth, TAU, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import { bedHorizon, paintBedStill } from "@/components/ufuq/garden/bedStill";
import { Beat } from "@/components/ufuq/garden/chip/Beat";
import type { Model } from "@/components/ufuq/garden/gardenModels";
import { line, type Pen } from "@/components/ufuq/garden/pen";
import { hourKey, plainHour, type HourBlend } from "@/components/ufuq/garden/gardenHours";
import { sceneLight, type SceneLight } from "@/components/ufuq/garden/gardenLight";
import { moonLit } from "@/components/ufuq/garden/gardenSky";
import { FRAME_MS, FramePace, LONGEST_STEP } from "@/components/ufuq/garden/framePace";
import { gardenPlants, HEROES, OWN_BLOOMS } from "@/components/ufuq/garden/gardenPlan";
import type { FieldFlower } from "@/components/ufuq/garden/flowerField";
import { Meadow, PLANTING, type MeadowChip, type MeadowLook, type Plant } from "@/components/ufuq/garden/meadow";
import type { SpriteMode } from "@/components/ufuq/garden/gardenSprites";

export type BedOptions = {
  mode: SpriteMode;
  /** The light of the hour, on that side of the day. Left out: plain day or night. */
  hour?: HourBlend;
  /** Today, so each day has its own garden. */
  day: string;
  /** All of today's flowers, the garden's own included (see bloomTarget). */
  blooms: number;
  /** false → a finished still picture. */
  live: boolean;
};

/** Flowers planted with a seed of light at the same time. */
export const MAX_PLANTINGS = 2;
/** What one more count gives a growing flower, in seconds. */
const FEED_SECONDS = 0.45;
const MAX_LIGHTS = 7;
/** Seconds a small light takes from the counter to its flower. */
const FLIGHT = 0.75;
/** Time a frame may spend painting new images. */
const PAINT_MS = 6;

/** How long the first picture may wait for the mosque. Later, it is drawn without its model, which then fades in. */
const MODEL_MS = 700;
/** The same when the person has just turned day to night, and how long the old picture then takes to fade. */
const ASKED_MS = 14;
const ASKED_FADE = 1.2;
const HOUR_FADE = 5;

/** The seed's light: added on a dark night, laid over a bright day. */
type Theme = { seed: Rgb; glow: GlobalCompositeOperation };
const THEMES: Record<SpriteMode, Theme> = {
  night: { seed: [255, 206, 130], glow: "lighter" },
  day: { seed: [255, 184, 62], glow: "source-over" },
};

const bedLook = (light: SceneLight): MeadowLook => ({ mode: light.mode, theme: light.bed.field, grade: light.grade, awake: light.awake, dew: light.dew });

type Light = { at: number; to: Plant | FieldFlower };
const isPlant = (to: Plant | FieldFlower): to is Plant => "seeded" in to;
/** What the window is drawn on: a canvas of the browser's, or the graphics chip (chip/BedChip.ts). */
export interface BedScreen {
  /** What the meadow has on the chip; null where the browser draws. */
  readonly chip: MeadowChip | null;
  resize(w: number, h: number, dpr: number): void;
  /** One picture: all that `draw` lays down. */
  show(draw: (g: Pen) => void): void;
  /** What `draw` lays down now, kept as one picture to fade away over what follows. */
  keep(draw: (g: Pen) => void): { lay(g: Pen, alpha: number): void; drop(): void } | null;
  /** Images from now on belong to the next light. */
  nextLight(): void;
  lastLightGone(): void;
  destroy(): void;
}

class CanvasScreen implements BedScreen {
  readonly chip = null;
  private w = 1;
  private h = 1;
  private dpr = 1;

  constructor(private readonly canvas: AnyCanvas, private readonly ctx: Ctx2D) {}

  resize(w: number, h: number, dpr: number) {
    Object.assign(this, { w, h, dpr });
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }

  show(draw: (g: Pen) => void) {
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.globalAlpha = 1;
    draw(this.ctx);
  }

  keep() {
    const image = newCanvas(this.canvas.width, this.canvas.height);
    const g = screenContext(image);
    if (!g) return null;
    g.drawImage(this.canvas, 0, 0);
    const lay = (pen: Pen, alpha: number) => {
      pen.globalAlpha = alpha;
      pen.drawImage(image, 0, 0, this.w, this.h);
      pen.globalAlpha = 1;
    };
    return { lay, drop() {} };
  }

  nextLight() {}
  lastLightGone() {}
  destroy() {}
}

export class PlantingBed {
  private w = 0;
  private h = 0;
  private dpr = 1;
  private maxDpr = 2;
  private devicePixels = 1;
  private horizon = 0;
  private opts: BedOptions;
  private still: Picture | null = null;
  private halo: AnyCanvas | null = null;
  private readonly meadow: Meadow;
  private light: SceneLight;
  /** The next light, while the bed is painted under it; then the old picture fades away over it. */
  private turn: { light: SceneLight; still: Picture | null; asked: boolean } | null = null;
  private leaving: { kept: NonNullable<ReturnType<BedScreen["keep"]>>; left: number; seconds: number } | null = null;
  private lights: Light[] = [];
  /** Where a light has just reached a flower of the field. */
  private glows: Array<{ x: number; y: number; r: number; left: number }> = [];
  /** Flowers that came with the last counts and have no seed of light: each is owed a small one. */
  private sown: Array<Plant | FieldFlower> = [];
  private nudges = 0;
  /** The mosque beyond the bed, as a model; null while it is drawn instead. */
  private mosque: Model | null = null;
  private waiting = false;
  private gone = false;
  private raf = 0;
  private running = false;
  private last = 0;
  private readonly pace = new FramePace();
  /** Called as pictures are drawn, so the page knows the bed is alive. */
  onFrame: (() => void) | null = null;
  /** Called once, when the first picture is there. */
  onShown: (() => void) | null = null;

  private readonly beat: Beat | null;

  constructor(private readonly screen: BedScreen, opts: BedOptions) {
    this.opts = { ...opts };
    this.light = this.lightNow();
    this.meadow = new Meadow(screen.chip);
    this.beat = screen.chip && new Beat((since) => this.frame(since));
    // A window that stands still shows each image as it comes; one that moves looks for them itself.
    this.offShop = screen.chip?.shop.onCome(() => { if (!this.running && !this.gone) this.drawStill(); }) ?? null;
  }
  private readonly offShop: (() => void) | null;

  private get hour(): HourBlend {
    return this.opts.hour ?? plainHour(this.opts.mode);
  }

  private lightNow(): SceneLight {
    // To a hundredth, so that the same Moon is the same light wherever it is painted.
    return sceneLight(this.hour, this.moon());
  }

  private moon = () => Math.round(moonLit(new Date()) * 100) / 100;

  /** null where canvas is unavailable. */
  static create(canvas: AnyCanvas, opts: BedOptions): PlantingBed | null {
    try {
      const ctx = screenContext(canvas);
      return ctx ? new PlantingBed(new CanvasScreen(canvas, ctx), opts) : null;
    } catch {
      return null;
    }
  }

  // ───────────────────────── From the page ─────────────────────────

  /** Show nothing for a moment, until the mosque's model is here. */
  expect(coming: Promise<Model | null>) {
    this.waiting = true;
    const begin = () => {
      this.waiting = false;
      if (this.w && !this.running && !this.gone) this.drawStill();
    };
    const timer = setTimeout(begin, MODEL_MS);
    void coming.then((model) => {
      clearTimeout(timer);
      if (this.gone) return;
      this.mosque = model;
      if (!this.waiting && model && this.running && this.w) this.beginTurn(false);
      else {
        this.still = null;
        begin();
      }
    });
  }

  resize(w: number, h: number, devicePixels?: number) {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    if (devicePixels) this.devicePixels = devicePixels;
    this.dpr = Math.min(this.maxDpr, this.devicePixels || 1);
    this.screen.resize(this.w, this.h, this.dpr);
    this.horizon = bedHorizon(this.h);
    this.relight();
    this.meadow.arrange(
      {
        w: this.w,
        horizon: this.horizon,
        bottom: this.h + 8,
        rows: 9,
        spread: 1.2,
        blade: [8, 36],
        bladeWidth: [1.1, 3],
        count: [230, 106],
        plantY: [this.horizon + this.h * 0.13, this.horizon + this.h * 0.52],
        plantScale: [(0.74 * this.h) / 140, this.h / 140],
        margin: 20,
        tails: false,
        // The garden's own flowers keep to the sides, so the middle is free to plant.
        slot: (plan) => (plan.planted ? plan.slot : plan.slot < 0.5 ? plan.slot * 0.4 : 1 - (1 - plan.slot) * 0.4),
      },
      this.dpr,
    );
    this.syncPlants(false);
    this.forgetLights();
    if (!this.running) this.drawStill();
  }

  setOptions(next: Partial<BedOptions>) {
    const prev = this.opts;
    const before = hourKey(this.hour);
    this.opts = { ...prev, ...next };
    if (hourKey(this.hour) !== before) {
      if (this.running && this.w) this.beginTurn(this.opts.mode !== prev.mode || Boolean(this.turn?.asked));
      else this.relight();
    }
    if (this.opts.day !== prev.day) {
      this.meadow.clearPlants();
      this.forgetLights();
    }
    if (this.opts.day !== prev.day || this.opts.blooms !== prev.blooms) {
      this.syncPlants(this.opts.day === prev.day && this.opts.blooms > prev.blooms);
    }
    if (this.opts.live !== prev.live) {
      if (this.opts.live) this.start();
      else {
        this.stop();
        this.meadow.settle();
        this.forgetLights();
      }
    }
    if (!this.running) this.drawStill();
  }

  /**
   * Counts were made. `blooms` is today's new total; a count that earned no new
   * flower («وضع حر») still gives its light: to the one growing, or to one that stands.
   */
  dhikr(blooms: number, counts: number) {
    const before = this.opts.blooms;
    this.sown = [];
    if (blooms !== before) this.setOptions({ blooms });
    if (!this.running || !this.meadow.plants.length) return;
    const growing = this.plantings();
    if (growing.length) growing[0].fed += this.sown.length * FEED_SECONDS;
    // The last counts' lights are seen; with too many in the air, a flower opens without one.
    const room = Math.max(0, MAX_LIGHTS - this.lights.length);
    for (const to of room ? this.sown.slice(-room) : []) {
      if (!isPlant(to)) to.age = -FLIGHT;
      this.lights.push({ at: 0, to });
    }
    this.sown = [];
    const given = counts - Math.max(0, blooms - before);
    for (let i = 0; i < Math.min(given, 3); i++) this.feed();
  }

  private forgetLights() {
    this.lights = [];
    this.glows = [];
    this.sown = [];
  }

  start() {
    if (this.running || !this.opts.live) return;
    this.running = true;
    if (this.beat) {
      this.beat.start();
      return;
    }
    this.last = 0;
    const loop = (ts: number) => {
      if (!this.running) return;
      this.raf = requestFrame(loop);
      const since = this.last ? ts - this.last : 0;
      if (this.last && since < FRAME_MS - 2) return;
      this.last = ts;
      this.frame(since);
    };
    this.raf = requestFrame(loop);
  }

  /** The next picture, `since` milliseconds after the last (0: the first). */
  private frame(since: number) {
    const dt = since ? Math.min(LONGEST_STEP, since / 1000) : 1 / 30;
    const settled = !this.turn && !this.leaving;
    if (this.turn) this.paintTurn(this.turn.asked ? ASKED_MS : PAINT_MS);
    this.step(dt);
    if (this.leaving && (this.leaving.left -= Math.min(dt, 0.1)) <= 0) this.dropLeaving();
    this.draw();
    this.onFrame?.();
    if (settled && since && this.pace.slow(since)) this.drawLess();
    this.meadow.paintAhead(PAINT_MS);
  }

  stop() {
    this.running = false;
    this.beat?.stop();
    cancelFrame(this.raf);
  }

  destroy() {
    this.gone = true;
    this.stop();
    this.meadow.clearPlants();
    this.forgetLights();
    this.forgetPaint();
    this.meadow.forgetPaint();
    this.offShop?.();
    this.screen.destroy();
  }

  /** A finger over the bed, in its own pixels, moving at `v` pixels a millisecond. */
  touch(x: number, y: number, v: number) {
    this.meadow.touch(x, y, v);
  }

  /** How many flowers are being planted with a seed of light right now. */
  get planting(): number {
    return this.plantings().length;
  }

  // ───────────────────────── What stands in it ─────────────────────────

  private plantings() {
    return this.meadow.plants.filter((p) => p.seeded && p.age !== null && p.age < PLANTING.bloom);
  }

  private syncPlants(grow: boolean) {
    const { day, blooms } = this.opts;
    const planted = Math.max(0, blooms - OWN_BLOOMS);
    const growing = grow && this.running;
    const quiet = this.meadow.setPlants(gardenPlants(day, Math.min(HEROES, planted), 6), growing, growing ? Math.min(1, MAX_PLANTINGS - this.plantings().length) : 0);
    this.sown = [...quiet, ...this.meadow.field.set(planted - HEROES, day, growing)];
    this.lights = this.lights.filter((l) => !isPlant(l.to) || this.meadow.plants.includes(l.to));
  }

  private feed() {
    if (this.lights.length >= MAX_LIGHTS) {
      // Too many in the air to add another; its time is still given.
      const growing = this.plantings()[0];
      if (growing) growing.fed += FEED_SECONDS;
      return;
    }
    const growing = this.plantings().filter((p) => (p.age ?? 0) > 0.6);
    const standing = this.meadow.plants.filter((p) => p.plan.planted && p.age === null);
    const pool = growing.length ? growing : standing.length ? standing : this.meadow.plants.filter((p) => p.age === null);
    if (!pool.length) return;
    this.nudges += 1;
    // With a field out there, the lights go all over it.
    const far = !growing.length && this.nudges % 3 ? this.meadow.field.pick(this.nudges) : null;
    this.lights.push({ at: 0, to: far ?? pool[(this.nudges * 7) % pool.length] });
  }

  private step(dt: number) {
    this.meadow.step(dt);
    for (const l of this.lights) {
      l.at += dt / FLIGHT;
      if (l.at < 1) continue;
      const { to } = l;
      if (!isPlant(to)) {
        this.glows.push({ x: to.tx, y: to.ty, r: 7 + 15 * to.k, left: 1 });
        continue;
      }
      if (to.seeded && to.age !== null) to.fed += FEED_SECONDS;
      to.glow = 1;
      to.v += to.side * 0.9;
    }
    this.lights = this.lights.filter((l) => l.at < 1);
    for (const g of this.glows) g.left -= dt / 0.9;
    this.glows = this.glows.filter((g) => g.left > 0);
  }

  /** Slow phone: fewer pixels, then every other row of grass. The planting always stays. */
  private drawLess() {
    if (this.dpr > 1.25 && !this.screen.chip) {
      this.maxDpr = 1.25;
      this.resize(this.w, this.h);
    } else {
      this.meadow.thinOut();
    }
  }

  // ───────────────────────── Painted once ─────────────────────────

  private forgetPaint() {
    this.still = null;
    this.halo = null;
    this.turn = null;
    this.dropLeaving();
    this.screen.chip?.shop.forget(this);
  }

  private dropLeaving() {
    this.leaving?.kept.drop();
    this.leaving = null;
  }

  /** Stand under this hour's light at once. */
  private relight() {
    this.forgetPaint();
    this.light = this.lightNow();
    this.meadow.light(bedLook(this.light));
  }

  private beginTurn(asked: boolean) {
    const light = this.lightNow();
    this.screen.nextLight();
    this.meadow.prepare(bedLook(light));
    this.turn = { light, still: null, asked };
  }

  /** The bed keeps moving under the old light while it is painted, a little a frame, under the new one. */
  private paintTurn(ms: number) {
    const turn = this.turn!;
    if (!turn.still) {
      turn.still = this.paintStill(turn.light);
      return;
    }
    if (!this.meadow.paintNext(ms)) return;
    this.dropLeaving();
    const kept = this.screen.keep((g) => this.scene(g));
    const seconds = turn.asked ? ASKED_FADE : HOUR_FADE;
    if (kept) this.leaving = { kept, left: seconds, seconds };
    this.light = turn.light;
    this.still = turn.still;
    this.halo = null;
    this.turn = null;
    this.meadow.wearNext();
    this.screen.lastLightGone();
  }

  /** Under this light: from the shop where there is one, and null until it has come. */
  private paintStill(light: SceneLight): Picture | null {
    const { w, h, dpr, screen, hour } = this;
    if (!screen.chip) return paintBedStill(w, h, dpr, light, this.mosque);
    const moon = this.moon();
    return screen.chip.shop.get(`bed:${w}x${h}@${dpr}:${hourKey(hour)}:${moon}`, this, () => ({ what: "bed", light: { hour, moon }, screen: { w, h, dpr } }))?.canvas ?? null;
  }

  private paintHalo(): AnyCanvas | null {
    const T = THEMES[this.opts.mode];
    const canvas = newCanvas(96, 96);
    const g = context2d(canvas);
    if (!g) return null;
    const r = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    r.addColorStop(0, css(mixRgb(T.seed, [255, 255, 255], 0.55), 0.95));
    r.addColorStop(0.2, css(T.seed, 0.45));
    r.addColorStop(1, css(T.seed, 0));
    g.fillStyle = r;
    g.fillRect(0, 0, 96, 96);
    return canvas;
  }

  // ───────────────────────── One frame ─────────────────────────

  /** A finished picture with nothing moving. */
  private drawStill() {
    if (!this.w || !this.h) return;
    // About to move: show the scene at once and let the flowers fade in as they are painted.
    if (!this.opts.live) this.meadow.finish();
    this.draw();
  }

  private draw() {
    if (!this.w || !this.h || this.waiting) return;
    this.still ??= this.paintStill(this.light);
    if (!this.still) return;
    this.halo ??= this.paintHalo();
    const { leaving } = this;
    this.screen.show((g) => {
      this.scene(g);
      leaving?.kept.lay(g, smooth(0, 1, leaving.left / leaving.seconds));
    });
    this.onShown?.();
    this.onShown = null;
  }

  private scene(g: Pen) {
    const T = THEMES[this.opts.mode];
    if (this.still) g.drawImage(this.still, 0, 0, this.w, this.h);
    this.meadow.draw(g);
    for (const p of this.meadow.plants) if (p.seeded && p.age !== null) this.drawSeedLight(g, p, T);
    this.drawFeeds(g, T);
  }

  private blob(g: Pen, x: number, y: number, r: number, a: number) {
    if (!this.halo || a <= 0) return;
    g.globalAlpha = Math.min(1, a);
    g.drawImage(this.halo, x - r, y - r, r * 2, r * 2);
  }

  /** The way a light takes from the counter, below the bed, up and over to (x, y). */
  private path(u: number, x: number, y: number): [number, number] {
    const x0 = this.w / 2;
    const y0 = this.h + 6;
    const px = lerp(x0, x, 0.55) + (x >= x0 ? 14 : -14);
    const py = -this.h * 0.55;
    const v = 1 - u;
    return [v * v * x0 + 2 * v * u * px + u * u * x, v * v * y0 + 2 * v * u * py + u * u * y];
  }

  /** The seed, its landing, the warmth that climbs with the stem, and the breath as it opens. */
  private drawSeedLight(g: Pen, p: Plant, T: Theme) {
    const age = p.age ?? 0;
    const G = this.meadow.growth(p);
    g.save();
    g.globalCompositeOperation = T.glow;
    if (age < PLANTING.land + 0.05) {
      const e = smooth(0, PLANTING.land, age);
      for (let i = 0; i < 12; i++) {
        const at = e - i * 0.022;
        if (at < 0) break;
        const [x, y] = this.path(at, p.x, p.y);
        this.blob(g, x, y, i ? 5 * (1 - i / 13) : 9, i ? 0.32 * (1 - i / 12) : 1);
      }
    }
    const landed = (age - PLANTING.land) / 1.6;
    if (landed > 0 && landed < 1) {
      const e = 1 - Math.pow(1 - landed, 3);
      g.save();
      g.translate(p.x, p.y);
      g.scale(1, 0.3);
      this.blob(g, 0, 0, 36 * e + 5, (1 - landed) * 0.8);
      g.globalAlpha = 1 - landed;
      const round = Array.from({ length: 33 }, (_, i) => (i / 32) * TAU);
      line(g, round.map((a) => Math.cos(a) * 26 * e), round.map((a) => Math.sin(a) * 26 * e), 1.3 * (1 - landed) + 0.2, T.seed, 0.75);
      g.restore();
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4;
        const d = (9 + (i % 4) * 4) * e;
        this.blob(g, p.x + Math.cos(a) * d, p.y - Math.sin(Math.PI * Math.min(1, landed * 1.2)) * (7 + (i % 3) * 6), 1.9, (1 - landed) * 0.9);
      }
    }
    if (G > 0.04 && G < 1) this.blob(g, p.tx, p.ty, lerp(8, 24, smooth(0.4, 0.95, G)), 0.5 * (1 - smooth(0.9, 1, G)) + 0.08);
    const opened = (age - PLANTING.bloom) / 2.4;
    if (opened > 0 && opened < 1) {
      const t = opened * 2.4;
      this.blob(g, p.tx, p.ty - 2, 34, 0.32 * Math.sin(Math.PI * opened));
      for (let i = 0; i < 12; i++) {
        const a = i * 2.39996;
        const d = 6 + t * (5 + (i % 5) * 2);
        this.blob(g, p.tx + Math.cos(a) * d + Math.sin(t * 2 + i) * 2, p.ty - 3 - t * (5 + (i % 4) * 4) + Math.sin(a) * d * 0.4, 1.5 + (i % 3) * 0.6, Math.sin(Math.PI * opened) * 0.9);
      }
    }
    g.restore();
    g.globalAlpha = 1;
  }

  private drawFeeds(g: Pen, T: Theme) {
    g.save();
    g.globalCompositeOperation = T.glow;
    for (const l of this.lights) {
      const e = smooth(0, 1, l.at);
      for (let i = 0; i < 6; i++) {
        const at = e - i * 0.03;
        if (at < 0) break;
        const [x, y] = this.path(at, l.to.tx || l.to.x, l.to.ty || l.to.y);
        this.blob(g, x, y, i ? 3 * (1 - i / 7) : 5.5, (i ? 0.28 * (1 - i / 6) : 0.9) * smooth(1, 0.9, l.at));
      }
    }
    for (const p of this.meadow.plants) if (p.glow > 0.02 && p.tx) this.blob(g, p.tx, p.ty, 20, p.glow * 0.4);
    for (const { x, y, r, left } of this.glows) this.blob(g, x, y, r, left * 0.5);
    g.restore();
    g.globalAlpha = 1;
  }
}

