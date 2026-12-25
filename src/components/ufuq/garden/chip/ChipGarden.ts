/**
 * The garden on the graphics chip: the land with the bostan and the mosque, their water and lamps, the trees,
 * the meadow with today's flowers, and the small lives among them, laid over the open sky in
 * the same picture (sky/OpenSky.ts).
 *
 * It is the garden that GardenEngine.ts draws, piece for piece. What is different is who does
 * the work. The images are painted in a worker (paintShop.ts) and sent to the chip once. For
 * each picture the page says only where every piece is now, all together, and the chip bends
 * the grass and the field by itself. So it goes on moving while the page scrolls, and the
 * page is not held up by it.
 *
 * When the light changes, the garden is ordered under the new one; once all of it has come,
 * the old picture fades away over it.
 */
import { OWN_BLOOMS, HEROES, gardenPlants } from "@/components/ufuq/garden/gardenPlan";
import { hillBlooms } from "@/components/ufuq/garden/flowerField";
import { Bostan, bostanPlace } from "@/components/ufuq/garden/bostan";
import { context2d, newCanvas, type AnyCanvas } from "@/components/ufuq/garden/canvasKit";
import { hourKey, plainHour } from "@/components/ufuq/garden/gardenHours";
import { sceneLight, type SceneLight } from "@/components/ufuq/garden/gardenLight";
import { GardenLives } from "@/components/ufuq/garden/gardenLives";
import { finishedModel, type ModelName } from "@/components/ufuq/garden/gardenModels";
import { NO_ORCHARD, orchardKey } from "@/components/ufuq/garden/orchard";
import { gardenMeadow, gardenPlaces, type GardenPlaces } from "@/components/ufuq/garden/gardenPlaces";
import { beamsAt, ShootingStars } from "@/components/ufuq/garden/gardenSky";
import { Grove, type LitGrove } from "@/components/ufuq/garden/grove";
import { smooth } from "@/components/ufuq/garden/gardenNoise";
import { COLUMN, EDGE, Meadow, SHADES, type MeadowLook } from "@/components/ufuq/garden/meadow";
import type { GardenOptions } from "@/components/ufuq/garden/GardenEngine";
import { orderLight, type OrderLight, type Painted } from "@/components/ufuq/garden/paintOrders";
import type { PaintShop } from "@/components/ufuq/garden/paintShop";
import { Blooms } from "@/components/ufuq/garden/chip/Blooms";
import { Brush } from "@/components/ufuq/garden/chip/Brush";
import { Kept } from "@/components/ufuq/garden/chip/Kept";
import { Shade, type ShadeLook } from "@/components/ufuq/garden/chip/Shade";
import { Sheets } from "@/components/ufuq/garden/chip/Sheets";
import { Turf } from "@/components/ufuq/garden/chip/Turf";
import type { Front } from "@/components/ufuq/garden/sky/OpenSky";

/** Rows nearest the eye, out of focus: so many points of the page. */
const NEAR_ROWS = 2;
const NEAR_SOFT = 2.2;
/** Time a picture may spend putting images together. */
const PAINT_MS = 4;
/** Seconds from day to night when the person asks for it, from one light of the hour to the next, and for the garden to come. */
const ASKED_FADE = 1.2;
const HOUR_FADE = 5;
const COME_IN = 0.7;
/** … and for a new tree on the rise. */
const GROW_FADE = 1.6;
const RESIZE_FADE = 0.4;
const SHADE_FADE = 0.5;
/** The last flowers that came fade in for this long. */
const SETTLED = 0.6;
const TREES = ["palm", "pomegranate", "cypress"] as const satisfies readonly ModelName[];

/** The garden under one light: what has come of it so far. */
type Coat = {
  light: SceneLight;
  order: OrderLight;
  land: Painted | null;
  /** The reader's trees that stand on it (orchard.ts). */
  grown: string;
  grove: LitGrove | null;
  /** The colours the hills have taken up, and for how many of today's flowers. */
  hills: Painted | null;
  dabs: string;
  /** Moonlight lying on the meadow. */
  pool: AnyCanvas | null;
};

export type ChipGardenEvents = {
  /** The old light begins to fade, over so many seconds: the sky goes with it. */
  turned: (seconds: number) => void;
  /** Its images cannot be had: the garden must be drawn without the chip. */
  unfit: () => void;
  /** Something has changed that must be shown, also where nothing moves. */
  ask: () => void;
  /** The garden has come in, and stands before the sky. */
  come: () => void;
};

const lookOf = (light: SceneLight): MeadowLook => ({ mode: light.mode, theme: light.field, grade: light.grade, awake: light.awake, dew: light.dew });

export class ChipGarden implements Front {
  private readonly sheets: Sheets;
  private readonly brush: Brush;
  private readonly turf: Turf;
  private readonly blooms: Blooms;
  private readonly shade: Shade;
  private readonly meadow: Meadow;
  private readonly lives: GardenLives;
  private readonly grove = new Grove();
  private readonly bostan = new Bostan();
  private readonly shooting = new ShootingStars();
  private toDo: Array<() => void>;
  private opts: GardenOptions;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private places: GardenPlaces | null = null;
  private t = 0;
  private coat: Coat | null = null;
  private next: Coat | null = null;
  private asked = false;
  /** The picture before a change, fading away over the new one. It waits, whole, for as long as that is on its way. */
  private leaving: { left: number; seconds: number } | null = null;
  /** How far the garden has come in, 0 → 1. */
  private here = 0;
  /** Seconds since all that was wanted under this light has come. */
  private whole = 0;
  private resting = false;
  private dt = 0;
  private glow: AnyCanvas | null = null;
  /** The garden as one picture: to leave by, or to come in by. */
  private readonly kept: Kept;
  /** The shade over it all: what it was, what it is to be, and how far it has come. */
  private shaded: { from: ShadeLook; to: ShadeLook; turn: number };
  private readonly offShop: () => void;

  constructor(private readonly gl: WebGLRenderingContext, opts: GardenOptions, shade: ShadeLook, private readonly shop: PaintShop, private readonly on: ChipGardenEvents) {
    this.opts = { ...opts };
    this.sheets = new Sheets(gl);
    this.brush = new Brush(gl, this.sheets);
    this.turf = new Turf(gl, COLUMN, EDGE, SHADES);
    this.blooms = new Blooms(gl, this.sheets, COLUMN, EDGE);
    this.shade = new Shade(gl);
    this.kept = new Kept(gl, this.sheets);
    this.shaded = { from: shade, to: shade, turn: 1 };
    this.meadow = new Meadow({ turf: this.turf, blooms: this.blooms, shop });
    this.lives = new GardenLives(this.meadow);
    this.toDo = [() => this.brush.prepare(), () => this.turf.prepare(), () => this.blooms.prepare(), () => this.shade.prepare()];
    // A garden that stands still shows each image as it comes; one that moves looks for them itself.
    this.offShop = shop.onCome(() => { if (!this.opts.live) this.on.ask(); });
  }

  /** One short step of getting ready. True once there is nothing left to do. Throws where this chip cannot do it. */
  prepare(): boolean {
    this.toDo.shift()?.();
    return !this.toDo.length;
  }

  private get hour() {
    return this.opts.hour ?? plainHour(this.opts.mode);
  }

  /* ── What the page tells it ─────────────────────────────────────── */

  resize(w: number, h: number, dpr: number) {
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.dropLeaving();
    const { coat } = this;
    // On a phone's browser the page grows as the address bar steps aside: what stood there stays until the new one is painted.
    const before = Boolean(coat?.land && coat.grove && this.here >= 1 && this.opts.live);
    if (before) this.keep(coat!);
    Object.assign(this, { w, h, dpr });
    const places = (this.places = gardenPlaces(w, h));
    this.meadow.arrange(gardenMeadow(w, h), dpr);
    this.lives.arrange(w, h, places.groundY, places.groundH);
    this.syncFlowers(false);
    this.letGo(this.next);
    this.letGo(this.coat);
    this.next = null;
    this.sheets.turnPage();
    this.sheets.letGoOfOld(before ? this.kept : undefined);
    this.leaving = before ? { left: RESIZE_FADE, seconds: RESIZE_FADE } : null;
    this.here = before ? 1 : 0;
    this.whole = 0;
    this.coat = this.orderCoat();
    this.meadow.light(lookOf(this.coat.light));
  }

  setOptions(change: Partial<GardenOptions>) {
    const prev = this.opts;
    const before = hourKey(this.hour);
    this.opts = { ...prev, ...change };
    if (!this.coat) return;
    const turned = this.opts.mode !== prev.mode;
    const relit = hourKey(this.hour) !== before;
    if (relit) {
      this.letGo(this.next);
      this.next = this.orderCoat();
      // What it sends to the chip lies on sheets of its own, so the others can be let go when it has taken over.
      this.sheets.turnPage();
      this.asked = turned || (this.asked && Boolean(this.next));
      this.meadow.prepare(lookOf(this.next.light));
    }
    if (this.opts.blooms !== prev.blooms || this.opts.day !== prev.day) {
      this.syncFlowers(this.opts.live && !this.resting && this.opts.day === prev.day && this.opts.blooms > prev.blooms);
    }
    // Resting behind another garden, it need not be drawn again for every count: new flowers are there when it wakes.
    if (relit || !this.opts.live || this.opts.live !== prev.live || this.opts.palmFruit !== prev.palmFruit || this.opts.treeFruit !== prev.treeFruit || orchardKey(this.opts.orchard ?? NO_ORCHARD) !== orchardKey(prev.orchard ?? NO_ORCHARD)) this.on.ask();
  }

  /** Another page wants another shade over the garden, or another side of the day: it passes from one to the other. */
  setShade(to: ShadeLook) {
    const { from, to: was, turn } = this.shaded;
    if (to.night === was.night && to.veil === was.veil && to.side === was.side && to.page.join() === was.page.join()) return;
    this.shaded = { from: turn > 0.5 ? was : from, to, turn: this.opts.live ? 0 : 1 };
    this.on.ask();
  }

  /** A finger or pointer over the page: the grass parts under it, flowers nod, fireflies rise. */
  touch(x: number, y: number, v: number) {
    this.meadow.touch(x, y, v);
  }

  /** Out of sight: what grows is grown when it is seen again. */
  rest(on: boolean) {
    this.resting = on;
    if (on) this.meadow.settle();
  }

  /** A slow chip: every other row of grass, and fewer small lives. */
  spare() {
    this.meadow.thinOut();
    this.lives.few = true;
  }

  /** Today's flowers, each in its own place. One already standing stays as it is; a new one grows. */
  private syncFlowers(grow: boolean) {
    // A wide screen has room for more of the garden's own.
    const own = Math.round(OWN_BLOOMS * Math.min(1.2, this.w / 390));
    const day = this.opts.day ?? "";
    this.meadow.setPlants(gardenPlants(day, Math.min(HEROES, this.planted), own), grow);
    this.meadow.field.set(this.planted - HEROES, day, grow);
  }

  /** Flowers planted today, beyond the garden's own. */
  private get planted(): number {
    return Math.max(0, this.opts.blooms - OWN_BLOOMS);
  }

  /* ── Under which light ──────────────────────────────────────────── */

  private orderCoat(): Coat {
    const order = orderLight(this.hour);
    return { light: sceneLight(order.hour, order.moon), order, land: null, grown: "", grove: null, hills: null, dabs: "", pool: null };
  }

  private letGo(coat: Coat | null) {
    if (coat) this.shop.forget(coat);
  }

  /** Take what has come of this light, and ask for the rest. True once the land and the trees are there. */
  private fill(coat: Coat): boolean {
    const { shop, w, h, dpr } = this;
    const { order, light } = coat;
    const name = `${hourKey(order.hour)}:${order.moon}`;
    const screen = { w, h, dpr };
    const unfit = () => {
      this.on.unfit();
      return false;
    };
    const { orchard = NO_ORCHARD } = this.opts;
    const grown = orchardKey(orchard);
    if (coat.grown !== grown || !coat.land) {
      const land = shop.get(`land:${w}x${h}@${dpr}:${name}:${grown}`, coat, () => ({ what: "land", light: order, screen, orchard }));
      if (land === null) return unfit();
      if (land) {
        // Another tree has been planted: the garden passes softly to the one that has it.
        if (coat.land && coat === this.coat && this.opts.live && this.here >= 1 && !this.leaving) {
          this.dt = 0;
          this.keep(coat);
          this.leaving = { left: GROW_FADE, seconds: GROW_FADE };
        }
        coat.land = land;
        coat.grown = grown;
      }
    }
    if (!coat.grove) {
      const trees = TREES.map((tree) => shop.get(`tree:${tree}:${name}`, coat, () => ({ what: "model", name: tree, light: light.model })));
      if (trees.some((t) => t === null)) return unfit();
      if (trees.every(Boolean)) coat.grove = Object.fromEntries(TREES.map((tree, i) => [tree, finishedModel(tree, trees[i]!.canvas)])) as LitGrove;
    }
    this.colourHills(coat);
    return Boolean(coat.land && coat.grove);
  }

  /** The hills take up the colours this day has earned, some at a time. */
  private colourHills(coat: Coat) {
    const many = hillBlooms(this.planted);
    const day = this.opts.day ?? "";
    const dabs = `${day}:${many}`;
    if (coat.dabs === dabs) return;
    if (!many) {
      coat.hills = null;
      coat.dabs = dabs;
      return;
    }
    const { w, h, dpr } = this;
    const { order } = coat;
    const image = this.shop.get(`hills:${dabs}:${w}x${h}@${dpr}:${hourKey(order.hour)}:${order.moon}`, coat, () => ({ what: "hills", light: order, screen: { w, h, dpr }, day, many }));
    if (image === undefined) return;
    coat.hills = image;
    coat.dabs = dabs;
  }

  /** The new light takes over, and the old picture begins to fade over it. */
  private finishTurn(next: Coat) {
    const seconds = !this.opts.live ? 0 : this.asked ? ASKED_FADE : HOUR_FADE;
    this.dropLeaving();
    if (seconds && this.coat && this.here >= 1) {
      this.dt = 0;
      this.keep(this.coat);
      this.leaving = { left: seconds, seconds };
    }
    this.letGo(this.coat);
    this.coat = next;
    this.next = null;
    this.whole = 0;
    this.asked = false;
    this.meadow.wearNext();
    this.sheets.letGoOfOld(this.kept);
    this.on.turned(seconds);
  }

  /* ── One picture ────────────────────────────────────────────────── */

  get busy(): boolean {
    return Boolean(this.coat && (this.next || this.leaving || this.shaded.turn < 1 || this.whole < SETTLED));
  }

  /** Everything before the sky, `dt` seconds after the last. The page's own frame is in use, and is again when it is done. */
  draw(dt: number) {
    const { brush } = this;
    if (!this.coat || this.toDo.length) return;
    const { live } = this.opts;
    this.dt = live ? dt : 0;
    this.shaded.turn = Math.min(1, this.shaded.turn + (live ? dt / SHADE_FADE : 1));
    if (this.next && this.fill(this.next) && this.meadow.paintNext(live ? PAINT_MS : Infinity)) this.finishTurn(this.next);
    if (!this.fill(this.coat)) {
      this.show(() => { if (this.leaving) this.kept.lay(brush, this.w, this.h, 1); });
      return;
    }
    const { coat } = this;
    if (live) {
      if (dt > 0) this.step(dt);
      if (this.meadow.paintAhead(PAINT_MS) || this.whole >= SETTLED) this.whole += dt;
    } else {
      this.meadow.finish();
      this.whole = SETTLED;
    }
    const before = this.here;
    this.here = live ? Math.min(1, this.here + dt / COME_IN) : 1;
    if (before < 0.5 && this.here >= 0.5) this.on.come();
    // Coming in, it is laid over the sky as one picture, or the trees would show through each other.
    const coming = this.here < 1;
    if (coming) this.keep(coat);
    this.show(() => {
      if (!coming) this.scene(brush, coat);
      if (coming) this.kept.lay(brush, this.w, this.h, smooth(0, 1, this.here));
      else if (this.leaving) this.kept.lay(brush, this.w, this.h, smooth(0, 1, this.leaving.left / this.leaving.seconds));
    });
    if (this.leaving && (this.leaving.left -= Math.min(dt, 0.1)) <= 0) this.leaving = null;
    if (!coming && !this.leaving) this.kept.drop();
  }

  /** On the page's own frame, over the sky. */
  private show(draw: () => void) {
    const { gl, brush, w, h, dpr } = this;
    const { from, to, turn } = this.shaded;
    brush.begin(w, h, dpr);
    draw();
    brush.then(() => this.shade.draw(from, to, smooth(0, 1, turn)));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, Math.round(w * dpr), Math.round(h * dpr));
    brush.end();
  }

  private step(dt: number) {
    this.t += dt;
    this.meadow.step(dt);
    const place = this.places!.grove;
    for (let left = dt; left > 0; left -= 0.034) this.grove.step(Math.min(left, 0.034), this.meadow.time, place, (x, z) => this.meadow.wind(x, z));
  }

  private scene(g: Brush, coat: Coat) {
    const { w, t, opts, meadow } = this;
    const { groundY, grove: place } = this.places!;
    const { light, grove, land, hills } = coat;
    const { live } = opts;
    const night = live ? light.dark > 0 : light.mode === "night";
    if (light.stars && live) this.drawShootingStar(g);
    this.lives.drawBehind(g, t, light, live);
    for (const image of [land, hills]) if (image) g.drawImage(image.canvas, -image.ax, -image.ay, image.w, image.h);
    const at = bostanPlace(w, groundY);
    if (live) this.bostan.drawWater(g, t, at, light, meadow.gust(at.x, 0));
    this.bostan.drawLamps(g, t, at, light.lamp);
    if (grove) {
      this.grove.drawCypresses(g, grove, place);
      this.grove.drawTree(g, t, grove, place, opts.treeFruit);
      this.grove.drawPalm(g, t, grove, place, opts.palmFruit);
    }
    const near = meadow.rows.length - NEAR_ROWS;
    meadow.draw(g, 0, near);
    if (night) this.drawJasmineGlow(g, light);
    meadow.draw(g, near, meadow.rows.length, NEAR_SOFT);
    if (night) this.drawMoonlight(g, coat);
    if (light.beam) this.drawBeams(g, light);
    this.lives.draw(g, t, this.dt, light, opts.blooms, live);
  }

  private drawShootingStar(g: Brush) {
    const s = this.shooting.at(this.t, this.w, this.places!.groundY);
    if (!s) return;
    const { x, y, tx, ty, fade } = s;
    const at = [0, 0.12, 0.4, 0.7, 1];
    const colours = [g.coloured([255, 255, 255], fade), g.coloured([206, 236, 255], 0.6 * fade), g.coloured([170, 208, 255], 0.38 * fade), g.coloured([140, 186, 255], 0.17 * fade), [0, 0, 0, 0]] as const;
    g.ribbon(at.map((u) => x + (tx - x) * u), at.map((u) => y + (ty - y) * u), (i) => 2.2 * (1 - at[i]! * 0.9), (i) => colours[i]!);
  }

  /** Sunbeams, reaching out from the sun and soft at both sides. */
  private drawBeams(g: Brush, light: SceneLight) {
    const { w, h } = this;
    const x = w * light.body.x;
    const y = this.places!.groundY * light.body.y;
    const reach = Math.hypot(w, h);
    const steps = 8;
    for (const { angle, half, a } of beamsAt(light, this.t)) {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const far = Array.from({ length: steps + 1 }, (_, i) => 60 + (reach - 60) * (i / steps) ** 1.4);
      const colour = (i: number) => {
        const u = (far[i]! - 60) / (reach - 60);
        return g.coloured([255, 240, 196], a * (u < 0.22 ? u / 0.22 : 1 - (u - 0.22) / 0.78));
      };
      for (const e of [1, 0.55]) g.ribbon(far.map((r) => x + cos * r), far.map((r) => y + sin * r), (i) => 2 * half * e * far[i]!, colour);
    }
  }

  /** The Moon lies pale on the meadow below it. */
  private drawMoonlight(g: Brush, coat: Coat) {
    const { moon } = coat.light;
    if (moon < 0.05) return;
    coat.pool ??= paintGlow(64, [[0, `rgba(120,156,220,${0.15 * moon})`], [1, "rgba(120,156,220,0)"]]);
    const { groundY, groundH } = this.places!;
    const r = Math.min(260, this.w * 0.56);
    g.globalCompositeOperation = "lighter";
    g.drawImage(coat.pool, this.w * 0.28 - r, groundY - 6, r * 2, groundH * 0.95);
    g.globalCompositeOperation = "source-over";
  }

  /** Jasmine opens at night, and glows a little. */
  private drawJasmineGlow(g: Brush, light: SceneLight) {
    this.glow ??= paintGlow(48, [[0, "rgba(255,246,190,1)"], [0.25, "rgba(230,255,160,0.55)"], [1, "rgba(200,255,140,0)"]]);
    for (const p of this.meadow.plants) {
      if (p.plan.kind !== "jasmine" || p.age !== null) continue;
      const r = p.size * 0.8;
      g.globalAlpha = (0.2 + 0.08 * Math.sin(this.t * 1.3 + p.ph)) * p.fade * light.dark;
      g.drawImage(this.glow, p.tx - r, p.ty - r, r * 2, r * 2);
    }
    g.globalAlpha = 1;
  }

  /** The garden under this light as one picture. */
  private keep(coat: Coat) {
    this.kept.take(this.brush, this.w, this.h, this.dpr, () => this.scene(this.brush, coat));
  }

  private dropLeaving() {
    this.leaving = null;
    this.kept.drop();
  }

  destroy() {
    this.offShop();
    this.letGo(this.coat);
    this.letGo(this.next);
    this.coat = this.next = null;
    this.meadow.clearPlants();
    this.kept.drop();
    this.shade.destroy();
    this.blooms.destroy();
    this.turf.destroy();
    this.brush.destroy();
    this.sheets.destroy();
  }
}

function paintGlow(size: number, stops: Array<[number, string]>): AnyCanvas {
  const canvas = newCanvas(size, size);
  const g = context2d(canvas);
  if (!g) return canvas;
  const fill = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, colour] of stops) fill.addColorStop(at, colour);
  g.fillStyle = fill;
  g.fillRect(0, 0, size, size);
  return canvas;
}
