/**
 * «الحديقة» — a living garden drawn behind every page of the «أفق» design.
 *
 * One canvas, back to front:
 *   sky, faint stars and the Milky Way, or the sun; hills and the mosque (still)
 *   → bright stars, tonight's Moon in its real phase, clouds (gardenSky.ts)
 *   → mist between the hills → a date palm, two cypresses and a pomegranate tree, all in the wind
 *   → the meadow: rows of grass with flowers standing among them (meadow.ts)
 *   → the small lives: fireflies, or butterflies and drifting petals (gardenLives.ts).
 *
 * One light falls on all of it (gardenLight.ts), and it is the light of the hour
 * (gardenHours.ts). The trees are painted once each in full detail
 * (gardenSprites.ts, gardenTrees.ts) and only moved frame by frame.
 *
 * When the light changes, the whole garden is painted under the new one beside
 * the one that shows, a little a frame, and then the old picture fades away over
 * it: over 1.2 seconds when the person turns day to night, slower as the hours
 * pass.
 *
 * Cost is kept low on purpose: the static layers are painted once into
 * off-screen canvases, grass is drawn in one path per shade, the loop runs
 * at 30 frames a second, pauses when the app is hidden, draws less on a slow
 * phone (see drawLess), and draws a single still frame when motion is reduced.
 */
import {
  bloomTarget as _bloomTarget,
  groundOf,
  seededRandom,
} from "@/components/ufuq/garden/gardenMath";
import { cancelFrame, context2d, newCanvas, requestFrame, screenContext, type AnyCanvas, type Ctx2D } from "@/components/ufuq/garden/canvasKit";
import { gardenPlants, HEROES, OWN_BLOOMS } from "@/components/ufuq/garden/gardenPlan";
import { hillBlooms, paintHillBlooms } from "@/components/ufuq/garden/flowerField";
import { hourKey, plainHour, type HourBlend } from "@/components/ufuq/garden/gardenHours";
import { GardenLives } from "@/components/ufuq/garden/gardenLives";
import { FRAME_MS, FramePace, LONGEST_STEP } from "@/components/ufuq/garden/framePace";
import { drawSheetSprite, packSheet, type SheetSprite } from "@/components/ufuq/garden/spriteSheet";
import { Meadow, type MeadowLook } from "@/components/ufuq/garden/meadow";
import { sceneLight, type SceneLight } from "@/components/ufuq/garden/gardenLight";
import { GardenSky, moonLit } from "@/components/ufuq/garden/gardenSky";
import { mosquePlace, paintLand } from "@/components/ufuq/garden/gardenLand";
import { Bostan, bostanAir, bostanGrows, bostanPlace } from "@/components/ufuq/garden/bostan";
import { Grove, lightGrove, type GrovePlace, type LitGrove } from "@/components/ufuq/garden/grove";
import { lightModel, type LitModel, type Models } from "@/components/ufuq/garden/gardenModels";
import { paintCypress, paintPomegranate, relight } from "@/components/ufuq/garden/gardenTrees";
import { clamp, css, mixRgb, smooth } from "@/components/ufuq/garden/gardenNoise";
import {
  composeSprites,
  paintDates,
  paintFrond,
  paintPalmTrunk,
  type Sprite,
} from "@/components/ufuq/garden/gardenSprites";

export type GardenMode = "day" | "night";

export type GardenOptions = {
  mode: GardenMode;
  /** The light of the hour, on that side of the day. Left out: plain day or night. */
  hour?: HourBlend;
  /** Flowers to show (see bloomTarget). */
  blooms: number;
  /** Today: each day has its own garden, the same one after every load (gardenPlan.ts). */
  day?: string;
  /** Dates hang in the palm (kept a streak). */
  palmFruit: boolean;
  /** Pomegranates on the tree (finished today's wird). */
  treeFruit: boolean;
  /** The graphics chip draws the sky behind the garden (sky/OpenSky.ts): the garden leaves it clear. */
  openSky?: boolean;
  /** false → one still frame, no animation. */
  live: boolean;
};

export const bloomTarget = _bloomTarget;

/** fs < 1: the frond points toward us and looks shorter (foreshortened). */
type Frond = { side: 1 | -1; elev: number; k: number; v: number; back: boolean; ph: number; fs?: number; sway: Sway };
type Plants = {
  trunk: Sprite | null;
  /** The older fronds behind, baked into one image around the crown. */
  backCrown: Sprite | null;
  dry: Array<Sprite | null>;
  frondsFront: Array<Sprite | null>;
  dates: Array<Sprite | null>;
  cypress: Array<Sprite | null>;
  /** With pomegranates on it, or not yet. */
  tree: Sprite | null;
  /** All of them as models, where those could be had; then none of the above is painted. */
  grove: LitGrove | null;
};
/** The garden under the next light, while it is painted. */
type Turn = {
  light: SceneLight;
  sky: GardenSky;
  plants: Plants;
  still: AnyCanvas;
  /** The colours its hills have taken up. */
  hills: Hills;
  jobs: Array<() => void>;
  /** How long the old picture takes to fade. */
  seconds: number;
  /** The person asked for it: paint it as fast as possible, and let the wind wait. */
  asked: boolean;
};
/** How many dabs of colour lie on the hills, and of which day. */
type Hills = { day: string; n: number };
/** A sway that lags behind the wind, swings past and settles. */
type Sway = { s: number; v: number };

/** Rows nearest the eye, out of focus. */
const NEAR_ROWS = 2;
/** Shades made for the out-of-focus canvas, kept apart from the others. */
const NEAR_SHADES = 100;
/** The mist inside the meadow drifts in front of this row. */
const MIST_ROW = 6;
/** Time a frame may spend painting new images. */
const PAINT_MS = 5;
/** The same when the person has just turned day to night, and waits for it. */
const ASKED_MS = 26;
/** Seconds from day to night when the person asks for it, and from one light of the hour to the next. */
const ASKED_FADE = 1.2;
const HOUR_FADE = 5;
/**
 * The still land and the moving garden are two canvases, and from a worker each
 * reaches the screen by itself, sometimes a picture apart. So the old picture
 * covers both for this many frames, and the land changes under it halfway.
 */
const COVER_FRAMES = 6;
/** The same in seconds, for the open sky, which waits as long. */
export const COVER_SECONDS = COVER_FRAMES * (FRAME_MS / 1000);
/** Dabs of colour laid on the hills in one go. */
const HILL_DABS = 260;
/** How long the first picture may wait for the models. Later than this it is drawn without them, and they fade in. */
const MODELS_MS = 1200;
/** How far the palm leans from its base to its crown, as a share of its height. */
const PALM_LEAN = 0.14;

function drawSprite(ctx: Ctx2D, s: SheetSprite | null, x: number, y: number, k = 1) {
  if (s) drawSheetSprite(ctx, s, x - s.ax * k, y - s.ay * k, s.w * k, s.h * k);
}

const meadowLook = (light: SceneLight): MeadowLook => ({ mode: light.mode, theme: light.field, grade: light.grade, awake: light.awake, dew: light.dew });

function makeCanvas(w: number, h: number): AnyCanvas {
  return newCanvas(w, h);
}

export class GardenEngine {
  /** Moving things, redrawn every frame. */
  private readonly canvas: AnyCanvas;
  private readonly ctx: Ctx2D;
  /** Sky, hills and the mosque, painted once; the compositor layers it for free. */
  private readonly bgCanvas: AnyCanvas;
  private readonly bg: Ctx2D;
  private bgDpr = 1;
  private opts: GardenOptions;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private maxDpr = 1.5;
  private groundY = 0;
  private groundH = 0;

  private painted = false;
  /** The colours on the hills that show. */
  private hills: Hills = { day: "", n: 0 };
  private plants: Plants | null = null;
  private readonly meadow = new Meadow();
  private sky = new GardenSky();
  private readonly lives = new GardenLives(this.meadow);
  private light: SceneLight = sceneLight(plainHour("night"), 1);
  private turn: Turn | null = null;
  /** The picture under the last light, fading away over the new one. */
  private leaving: { image: AnyCanvas; left: number; seconds: number; cover: number; land: Pick<Turn, "still" | "hills"> | null } | null = null;
  /** What a slow phone has given up so far (see drawLess). */
  private given = 0;
  private lastTime = -1;
  private trunkSway: Sway = { s: 0, v: 0 };
  private treeSway: Sway = { s: 0, v: 0 };
  private cypressSway: [Sway, Sway] = [{ s: 0, v: 0 }, { s: 0, v: 0 }];
  private palmH = 0;
  private treeH = 0;
  private fronds: Frond[] = [];
  private dryFronds: Frond[] = [];
  /** The palm as painted by day; every light only tints it. */
  private palm: { fronds: Array<Sprite | null>; backs: Array<Sprite | null>; dry: Array<Sprite | null>; dates: Array<Sprite | null>; trunk: Sprite | null } | null = null;
  /** The nearest grass, drawn small and scaled up: out of focus, and cheaper. */
  private soft: AnyCanvas | null = null;
  private softCtx: Ctx2D | null = null;
  private glow: AnyCanvas | null = null;
  /** Moonlight lying on the meadow. */
  private pool: AnyCanvas | null = null;

  /** The mosque with its bostan, and the trees: null while they are drawn instead. */
  private models: Models | null = null;
  /** Nothing is painted until the models are here, or are given up on. */
  private waiting = false;
  private wanted = false;
  private gone = false;
  private readonly grove = new Grove();
  private readonly bostan = new Bostan();
  /** Where the last flowers of the day may stand among all that. */
  private grows: ((x: number, y: number) => boolean) | null = null;
  private place: GrovePlace = { palmX: 0, palmY: 0, palmH: 1, treeX: 0, treeY: 0, treeH: 1, cypress: [] };

  private raf = 0;
  /** Frames are being asked for: the garden moves, or changes its light. */
  private awake = false;
  private running = false;
  private lastFrame = 0;
  private readonly pace = new FramePace();
  /** Called as pictures are drawn, so the page knows the garden is alive. */
  onFrame: (() => void) | null = null;
  /** Called as the old picture begins to fade, with the seconds it takes: the sky behind goes with it. */
  onTurn: ((seconds: number) => void) | null = null;
  /** Called once, when the first picture is there. */
  onShown: (() => void) | null = null;
  private startedAt = performance.now();
  /** The page is on the move, and since when the garden has stood still for it. */
  private held = false;
  private heldAt = 0;
  private devicePixels = 0;

  constructor(
    bgCanvas: AnyCanvas,
    bg: Ctx2D,
    canvas: AnyCanvas,
    ctx: Ctx2D,
    opts: GardenOptions,
  ) {
    this.bgCanvas = bgCanvas;
    this.bg = bg;
    this.canvas = canvas;
    this.ctx = ctx;
    this.opts = { ...opts };
  }

  /** null where canvas is unavailable (tests, very old WebViews). */
  static create(bgCanvas: AnyCanvas, canvas: AnyCanvas, opts: GardenOptions): GardenEngine | null {
    try {
      const bg = screenContext(bgCanvas);
      const ctx = screenContext(canvas);
      return bg && ctx ? new GardenEngine(bgCanvas, bg, canvas, ctx, opts) : null;
    } catch {
      return null;
    }
  }

  /** Wait a moment for the models before the first picture, so nothing changes shape in sight. */
  expect(coming: Promise<Models | null>) {
    this.waiting = true;
    const begin = (models: Models | null) => {
      if (!this.waiting || this.gone) return;
      this.waiting = false;
      this.models = models;
      if (this.w) this.resize(this.w, this.h);
      if (this.wanted) this.start();
    };
    const timer = setTimeout(() => begin(null), MODELS_MS);
    void coming.then((models) => {
      clearTimeout(timer);
      if (this.waiting) begin(models);
      else if (models && !this.gone && !this.models) {
        this.models = models;
        if (this.painted) this.beginTurn(false);
      }
    });
  }

  private get now() {
    return ((this.heldAt || performance.now()) - this.startedAt) / 1000;
  }

  private get hour(): HourBlend {
    return this.opts.hour ?? plainHour(this.opts.mode);
  }

  /** `dpr` comes from the page when the engine runs in a worker (which has no screen). */
  resize(w: number, h: number, devicePixels?: number) {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    if (devicePixels) this.devicePixels = devicePixels;
    const device = this.devicePixels || globalThis.devicePixelRatio || 1;
    this.dpr = Math.min(this.maxDpr, device);
    this.bgDpr = Math.min(2, device);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.bgCanvas.width = Math.round(this.w * this.bgDpr);
    this.bgCanvas.height = Math.round(this.h * this.bgDpr);
    this.groundY = groundOf(this.h);
    this.groundH = this.h - this.groundY;
    if (this.waiting) return;
    this.soft ??= makeCanvas(1, 1);
    this.softCtx ??= context2d(this.soft);
    this.build();
    // A canvas of a new size is empty: one that stands still is drawn once more.
    if (!this.running || this.heldAt) this.drawFrame(this.now);
  }

  setOptions(next: Partial<GardenOptions>) {
    const prev = this.opts;
    const before = hourKey(this.hour);
    this.opts = { ...prev, ...next };
    if (this.waiting) return;
    const turned = this.opts.mode !== prev.mode;
    const relit = turned || hourKey(this.hour) !== before || this.opts.openSky !== prev.openSky;
    if (this.painted && (relit || (this.turn && !this.models && this.opts.treeFruit !== prev.treeFruit))) {
      this.beginTurn(turned || Boolean(this.turn?.asked));
    }
    if (this.opts.treeFruit !== prev.treeFruit && this.plants && !this.plants.grove) {
      this.plants.tree = paintPomegranate(this.treeH, this.light, this.dpr, this.opts.treeFruit);
    }
    if (this.opts.blooms !== prev.blooms || this.opts.day !== prev.day) {
      this.syncFlowers(this.opts.day === prev.day && this.opts.blooms > prev.blooms);
    }
    const moved = next.live !== undefined && next.live !== prev.live;
    if (moved) {
      if (next.live) this.start();
      else this.stop();
    }
    // Resting behind another garden, it need not be drawn again for every count: new flowers are there when it wakes.
    const seen = relit || moved || !this.opts.live || this.opts.palmFruit !== prev.palmFruit || this.opts.treeFruit !== prev.treeFruit;
    if (!this.running && seen) this.drawFrame(this.now);
  }

  /**
   * The page is moving under a finger: the garden stands still, so the chip is all the
   * page's, and goes on from the same moment after. A light that is changing is seen
   * through first.
   */
  setHeld(held: boolean) {
    this.held = held;
    if (!held && this.heldAt) this.wake();
  }

  /** A finger or pointer over the page: the grass parts under it, flowers nod, fireflies rise. */
  touch(x: number, y: number, v: number) {
    this.meadow.touch(x, y, v);
  }

  start() {
    this.wanted = true;
    if (this.waiting || this.running || !this.opts.live) return;
    this.running = true;
    this.lastFrame = 0;
    this.wake();
  }

  /** Ask for frames for as long as something changes. */
  private wake() {
    if (this.awake) return;
    this.awake = true;
    if (this.heldAt) {
      this.startedAt += performance.now() - this.heldAt;
      this.heldAt = 0;
      this.lastFrame = 0;
    }
    const loop = (ts: number) => {
      const settled = !this.turn && !this.leaving;
      if (settled && !this.running) this.awake = false;
      else if (settled && this.held && this.lastTime >= 0) {
        this.awake = false;
        this.heldAt = performance.now();
      }
      if (!this.awake) return;
      this.raf = requestFrame(loop);
      const since = ts - this.lastFrame;
      if (since < FRAME_MS) return; // 30 frames a second is plenty for wind
      this.lastFrame = ts;
      if (this.running) this.onFrame?.();
      if (this.turn) {
        const { asked } = this.turn;
        if (this.paintTurn(asked ? ASKED_MS : PAINT_MS)) this.finishTurn();
        // The last picture stays while the one that was asked for is painted.
        else if (asked || !this.running) return;
      }
      const plain = !this.turn && !this.leaving;
      this.drawFrame(this.now);
      if (!this.running) return;
      if (plain && this.pace.slow(since)) this.drawLess();
      this.bloomHills();
      if (this.meadow.paintAhead(PAINT_MS)) this.sky.paintAhead(PAINT_MS);
    };
    this.raf = requestFrame(loop);
  }

  stop() {
    this.wanted = false;
    if (this.waiting) return;
    this.running = false;
    if (!this.turn && !this.leaving) this.sleep();
    this.meadow.settle();
    this.drawFrame(this.now);
  }

  private sleep() {
    this.awake = false;
    cancelFrame(this.raf);
  }

  destroy() {
    this.gone = true;
    this.running = false;
    this.sleep();
    this.turn = this.leaving = this.palm = null;
    this.plants = this.glow = null;
    this.soft = null;
    this.softCtx = null;
    this.meadow.clearPlants();
    this.meadow.forgetPaint();
  }

  /** Slow phone: fewer pixels, then no mist in the meadow, fewer rows of grass, still clouds, and fewer small lives. The flowers always stay. */
  private drawLess() {
    this.given += 1;
    if (this.given === 1) {
      this.maxDpr = 1;
      this.resize(this.w, this.h);
    } else if (this.given === 3) {
      this.meadow.thinOut();
    } else if (this.given === 4) {
      this.sky.still = true;
    } else if (this.given === 5) {
      this.lives.few = true;
    }
  }

  // ───────────────────────── Building the garden ─────────────────────────

  private build() {
    const { w, h, groundY, groundH } = this;

    // The meadow fills the ground from the hills to the eye.
    const size = groundH / 168;
    this.meadow.arrange(
      {
        w,
        horizon: groundY,
        bottom: h + 24,
        rows: 16,
        spread: 1.35,
        blade: [9 * size, 64 * size],
        bladeWidth: [1.1, 4.6],
        count: [270, 100],
        plantY: [groundY + groundH * 0.1, groundY + groundH * 0.6],
        plantScale: [0.62 * size, 1.16 * size],
        margin: 14,
        tails: true,
      },
      this.dpr,
    );

    // The palm's crown: older fronds behind, rising ones and drooping ones in
    // front, the same crown every day.
    this.palmH = Math.min(330, h * 0.4);
    this.treeH = Math.min(250, h * 0.28);
    const fr = seededRandom(613);
    const back: Frond[] = [-1.32, -1.05, -0.78, -0.5, -0.22].flatMap((elev, i) => [
      { side: 1 as const, elev: elev + fr() * 0.12, k: 0.82 + fr() * 0.15, v: i % 3, back: true, ph: fr() * 6, sway: { s: 0, v: 0 } },
      { side: -1 as const, elev: elev + 0.1 + fr() * 0.12, k: 0.82 + fr() * 0.15, v: (i + 1) % 3, back: true, ph: fr() * 6, sway: { s: 0, v: 0 } },
    ]);
    const front: Frond[] = [-1.15, -0.62, -0.1, 0.42, 0.95].flatMap((elev, i) => [
      { side: 1 as const, elev: elev + fr() * 0.1, k: 0.92 + fr() * 0.14, v: i % 3, back: false, ph: fr() * 6, sway: { s: 0, v: 0 } },
      { side: -1 as const, elev: elev + 0.05 + fr() * 0.1, k: 0.9 + fr() * 0.14, v: (i + 2) % 3, back: false, ph: fr() * 6, sway: { s: 0, v: 0 } },
    ]);
    // Two fronds reach out toward us, shortened by perspective.
    const toward: Frond[] = [
      { side: 1, elev: 0.18, k: 1, v: 1, back: false, ph: fr() * 6, sway: { s: 0, v: 0 }, fs: 0.5 },
      { side: -1, elev: 0.32, k: 0.95, v: 2, back: false, ph: fr() * 6, sway: { s: 0, v: 0 }, fs: 0.42 },
    ];
    this.fronds = [...back, ...front, ...toward];
    this.dryFronds = [
      { side: 1, elev: 1.3, k: 0.62, v: 0, back: true, ph: 1, sway: { s: 0, v: 0 } },
      { side: -1, elev: 1.38, k: 0.58, v: 1, back: true, ph: 2, sway: { s: 0, v: 0 } },
      { side: 1, elev: 1.52, k: 0.5, v: 1, back: true, ph: 3, sway: { s: 0, v: 0 } },
    ];
    this.palm = null;
    this.grows = null;
    const ch = Math.min(380, h * 0.44);
    this.place = {
      palmX: w * (w < 700 ? 0.055 : 0.08), palmY: groundY + 24, palmH: Math.min(385, h * 0.445),
      treeX: w * (w < 700 ? 0.885 : 0.74), treeY: groundY + 14, treeH: this.treeH * (w < 700 ? 0.94 : 1),
      cypress: [{ x: w * (w < 700 ? 0.985 : 0.9), y: groundY + 14, h: ch, flip: false }, { x: w * (w < 700 ? 0.86 : 0.965), y: groundY + 8, h: ch * 0.78, flip: true }],
    };
    this.lives.arrange(w, h, groundY, groundH);

    this.syncFlowers(false);
    this.paintStatic();
  }

  /**
   * Today's flowers, each in its own place. One already standing stays as it
   * is; a new one grows.
   */
  private syncFlowers(grow: boolean) {
    // A wide screen has room for more of the garden's own.
    const own = Math.round(OWN_BLOOMS * Math.min(1.2, this.w / 390));
    const day = this.opts.day ?? "";
    const { planted } = this;
    const seen = grow && this.running;
    this.meadow.setPlants(gardenPlants(day, Math.min(HEROES, planted), own), seen);
    this.meadow.field.set(planted - HEROES, day, seen);
  }

  /** Flowers planted today, beyond the garden's own. */
  private get planted(): number {
    return Math.max(0, this.opts.blooms - OWN_BLOOMS);
  }

  /** The hills that show take up the colours this day has earned, some at a time. */
  private bloomHills(most = HILL_DABS) {
    // Others are about to show: they are looked at then.
    if (!this.painted || this.leaving?.land) return;
    const n = hillBlooms(this.planted);
    if (this.hills.n && (n < this.hills.n || this.hills.day !== (this.opts.day ?? ""))) {
      // A new day: its hills are painted afresh.
      if (!this.turn) this.beginTurn(false);
      return;
    }
    this.dabHills(this.bg, this.light, this.hills, most);
  }

  private dabHills(g: Ctx2D, light: SceneLight, hills: Hills, most: number) {
    const day = this.opts.day ?? "";
    if (!hills.n) hills.day = day;
    const to = Math.min(hillBlooms(this.planted), hills.n + most);
    if (hills.day !== day || to <= hills.n) return;
    g.setTransform(this.bgDpr, 0, 0, this.bgDpr, 0, 0);
    if (this.models) this.grows ??= bostanGrows(this.models.mosque, this.w, this.groundY);
    paintHillBlooms(g, day, hills.n, to, this.w, this.groundY, light.mult, light.fog, this.grows ?? undefined);
    hills.n = to;
  }

  // ───────────────────────── Static layers (painted once) ─────────────────────────

  /** The garden under this hour's light, at once: the first picture, and after a change of size. */
  private paintStatic() {
    const { w, h } = this;
    if (!w || !h) return;
    const now = new Date();
    this.turn = this.leaving = null;
    this.light = sceneLight(this.hour, moonLit(now));
    this.meadow.light(meadowLook(this.light));
    this.sky.arrange(w, this.groundY, h, this.dpr, this.light, now, this.opts.openSky);
    this.plants = emptyPlants();
    this.pool = null;
    for (const job of [...this.stillJobs(this.bg, this.sky, this.light), ...this.plantJobs(this.plants, this.light)]) job();
    this.hills = { day: "", n: 0 };
    this.painted = true;
  }

  /** The sky, the hills and the ground, on a still canvas. */
  private stillJobs(g: Ctx2D, sky: GardenSky, light: SceneLight): Array<() => void> {
    const scale = () => g.setTransform(this.bgDpr, 0, 0, this.bgDpr, 0, 0);
    return [
      () => { scale(); sky.paintStill(g); },
      ...this.landJobs(g, light, scale),
      () => { scale(); this.paintGround(g, light); },
    ];
  }

  private landJobs(g: Ctx2D, light: SceneLight, scale: () => void): Array<() => void> {
    if (!this.models) return [() => { scale(); paintLand(g, this.w, this.groundY, light); }];
    const { lit, jobs } = lightModel(this.models.mosque, light.model, bostanAir);
    let bostan: LitModel | null = lit;
    return [...jobs, () => {
      scale();
      paintLand(g, this.w, this.groundY, light, bostan);
      bostan = null;
    }];
  }

  private paintGround(g: Ctx2D, light: SceneLight) {
    const { w, h, groundY } = this;
    const ground = g.createLinearGradient(0, groundY, 0, h);
    const { field } = light;
    ground.addColorStop(0, css(mixRgb(field.far, field.mid, 0.6)));
    ground.addColorStop(0.22, css(mixRgb(field.mid, field.root, 0.5)));
    ground.addColorStop(1, css(field.root));
    g.fillStyle = ground;
    g.beginPath();
    g.moveTo(0, groundY + 10);
    for (let x = 0; x <= w + 10; x += 10) g.lineTo(x, groundY + 6 + Math.sin(x * 0.02) * 4);
    g.lineTo(w, h);
    g.lineTo(0, h);
    g.closePath();
    g.fill();
    // Shadows the trees cast away from the light (the light is to the left): the lower it stands, the longer.
    const long = 1 + smooth(0.6, 0.2, light.dir[1]) * 1.1;
    const shadow = (x: number, y: number, r: number) => {
      const sg = g.createRadialGradient(0, 0, 1, 0, 0, r);
      sg.addColorStop(0, light.mode === "night" ? "rgba(0,0,0,0.42)" : "rgba(20,50,25,0.32)");
      sg.addColorStop(1, "rgba(0,0,0,0)");
      g.save();
      g.translate(x + r * 0.55 * long, y);
      g.scale(long, 0.22);
      g.fillStyle = sg;
      g.fillRect(-r, -r, r * 2, r * 2);
      g.restore();
    };
    const { place } = this;
    shadow(place.palmX, place.palmY, this.palmH * 0.3);
    shadow(this.models ? place.treeX : w * 0.74, groundY + 10, this.treeH * 0.42);
    shadow(this.models ? place.cypress[0].x : w * 0.9, groundY + 14, 40);
    shadow(this.models ? place.cypress[1].x : w * 0.985, groundY + 14, 34);
  }

  // ───────────────────────── From one light to another ─────────────────────────

  private beginTurn(asked: boolean) {
    const now = new Date();
    const light = sceneLight(this.hour, moonLit(now));
    const still = makeCanvas(this.bgCanvas.width, this.bgCanvas.height);
    const g = context2d(still);
    if (!g) {
      this.paintStatic();
      return;
    }
    const sky = new GardenSky(this.sky);
    sky.arrange(this.w, this.groundY, this.h, this.dpr, light, now, this.opts.openSky);
    const plants = emptyPlants();
    this.meadow.prepare(meadowLook(light));
    const hills: Hills = { day: "", n: 0 };
    const dabs = Array.from({ length: Math.ceil(hillBlooms(Infinity) / HILL_DABS) }, () => () => this.dabHills(g, light, hills, HILL_DABS));
    this.turn = {
      light, sky, plants, still, asked, hills,
      jobs: [...this.stillJobs(g, sky, light), ...dabs, ...this.plantJobs(plants, light)],
      seconds: !this.opts.live ? 0 : asked ? ASKED_FADE : HOUR_FADE,
    };
    this.wake();
  }

  /** Paint the coming garden for `ms` milliseconds. True when all of it is ready. */
  private paintTurn(ms: number): boolean {
    const turn = this.turn!;
    const until = performance.now() + ms;
    while (turn.jobs.length) {
      turn.jobs.shift()!();
      if (performance.now() >= until) return false;
    }
    if (!turn.sky.paintAhead(until - performance.now())) return false;
    return this.meadow.paintNext(until - performance.now());
  }

  /** The new light takes over, and the old picture begins to fade over it. */
  private finishTurn() {
    const turn = this.turn!;
    this.turn = null;
    this.leaving = null;
    if (turn.seconds) {
      const image = makeCanvas(this.canvas.width, this.canvas.height);
      const g = screenContext(image);
      if (g) {
        g.drawImage(this.bgCanvas, 0, 0, image.width, image.height);
        g.drawImage(this.canvas, 0, 0);
        this.leaving = { image, left: turn.seconds, seconds: turn.seconds, cover: COVER_FRAMES, land: turn };
      }
    }
    this.light = turn.light;
    this.sky = turn.sky;
    this.sky.settle();
    this.plants = turn.plants;
    this.pool = null;
    this.meadow.wearNext();
    this.onTurn?.(turn.seconds);
    if (!this.leaving) this.showLand(turn);
    // The wind waited while this was painted: go on from the same moment.
    if (turn.asked) this.lastTime = -1;
  }

  private showLand({ still, hills }: Pick<Turn, "still" | "hills">) {
    this.bg.setTransform(1, 0, 0, 1, 0, 0);
    this.bg.clearRect(0, 0, still.width, still.height);
    this.bg.drawImage(still, 0, 0);
    this.hills = hills;
  }

  /** Every tree under this light, one after the other. */
  private plantJobs(p: Plants, light: SceneLight): Array<() => void> {
    const glow = () => { this.glow ??= this.paintJasmineGlow(); };
    if (this.models) {
      const { grove, jobs } = lightGrove(this.models, light.model);
      p.grove = grove;
      return [...jobs, glow];
    }
    const { dpr, palmH: H } = this;
    const L = H * 0.44;
    const ch = Math.min(380, this.h * 0.44);
    // At night the lit edge on a frond is a whisper, or the crown looks striped.
    const edge = lerpEdge(light.dark);
    const palm = () => (this.palm ??= {
      trunk: paintPalmTrunk(H, PALM_LEAN, "day", dpr),
      backs: [0, 1, 2].map((i) => paintFrond(L, "day", dpr, 300 + i, 0.55)),
      fronds: [0, 1, 2].map((i) => paintFrond(L, "day", dpr, 400 + i, 0)),
      dry: [0, 1].map((i) => paintFrond(L, "day", dpr, 700 + i, 0.2, true)),
      dates: [0, 1, 2].map((i) => paintDates(H * 0.13, "day", dpr, 500 + i)),
    });
    return [
      () => { palm(); },
      () => {
        p.trunk = relight(palm().trunk, light, dpr, 1.3, 0.4);
        p.backCrown = this.paintBackCrown(palm().backs.map((s) => relight(s, light, dpr, 0.15, edge * 0.7, 0.72)), L);
      },
      () => {
        p.dry = palm().dry.map((s) => relight(s, light, dpr, 0.3, 0.4, 0.8));
        p.frondsFront = palm().fronds.map((s) => relight(s, light, dpr, 0.15, edge));
        p.dates = palm().dates.map((s) => relight(s, light, dpr, 0.8, 0.8));
      },
      () => { p.cypress[0] = paintCypress(46, ch, light, dpr, 21); },
      () => { p.cypress[1] = paintCypress(38, ch * 0.82, light, dpr, 22); },
      () => { p.tree = paintPomegranate(this.treeH, light, dpr, this.opts.treeFruit); },
      () => this.gatherTrees(p),
      glow,
    ];
  }

  /** One soft glow, for every jasmine open at night. */
  private paintJasmineGlow(): AnyCanvas {
    const glow = makeCanvas(48, 48);
    const g = context2d(glow);
    if (g) {
      const fill = g.createRadialGradient(24, 24, 0, 24, 24, 24);
      fill.addColorStop(0, "rgba(255,246,190,1)");
      fill.addColorStop(0.25, "rgba(230,255,160,0.55)");
      fill.addColorStop(1, "rgba(200,255,140,0)");
      g.fillStyle = fill;
      g.fillRect(0, 0, 48, 48);
    }
    return glow;
  }

  /** All the trees' parts on one sheet, so the palm's many fronds are drawn as one image. */
  private gatherTrees(p: Plants) {
    const parts = [p.trunk, p.backCrown, ...p.dry, ...p.frondsFront, ...p.dates, ...p.cypress, p.tree];
    const sheet = packSheet(parts.filter((s): s is Sprite => Boolean(s)));
    if (!sheet) return;
    const next = (s: Sprite | null) => (s ? sheet.shift()! : null);
    p.trunk = next(p.trunk);
    p.backCrown = next(p.backCrown);
    p.dry = p.dry.map(next);
    p.frondsFront = p.frondsFront.map(next);
    p.dates = p.dates.map(next);
    p.cypress = p.cypress.map(next);
    p.tree = next(p.tree);
  }

  /** The back fronds, laid out once around the crown; they sway together. */
  private paintBackCrown(fronds: Array<Sprite | null>, L: number): Sprite | null {
    const R = Math.ceil(L * 1.15);
    const dpr = this.dpr;
    const canvas = makeCanvas(R * 2 * dpr, R * 2 * dpr);
    const g = context2d(canvas);
    if (!g) return null;
    for (const f of this.fronds) {
      if (!f.back) continue;
      const s = fronds[f.v];
      if (!s) continue;
      g.setTransform(dpr, 0, 0, dpr, R * dpr, R * dpr);
      g.scale(f.side, 1);
      g.rotate(f.elev);
      g.drawImage(s.canvas, -s.ax * f.k, -s.ay * f.k, s.w * f.k, s.h * f.k);
    }
    return composeSprites([{ canvas, w: R * 2, h: R * 2, ax: R, ay: R }], dpr);
  }

  // ───────────────────────── One frame ─────────────────────────

  /** Trees are heavy: the same gust that crosses the grass moves them late and slowly. */
  private stepTrees(dt: number) {
    if (this.models) {
      this.grove.step(dt, this.meadow.time, this.place, (x, z) => this.meadow.wind(x, z));
      return;
    }
    const pull = (sway: Sway, force: number, stiff: number, drag: number) => {
      sway.v += ((force - sway.s) * stiff - sway.v * drag) * dt;
      sway.s += sway.v * dt;
    };
    const { w, meadow } = this;
    pull(this.trunkSway, meadow.wind(w * 0.08, 0.1), 5, 1.7);
    pull(this.treeSway, meadow.wind(w * 0.74, 0.1), 9, 2.2);
    pull(this.cypressSway[0], meadow.wind(w * 0.9, 0.1), 7, 1.9);
    pull(this.cypressSway[1], meadow.wind(w * 0.985, 0.1), 8, 1.9);
    for (const f of this.fronds) {
      const x = w * 0.08 + 50 + f.side * 50 * Math.cos(f.elev);
      pull(f.sway, meadow.wind(x, 0.08 + f.ph * 0.02) + 0.14 * Math.sin(this.meadow.time * 1.3 + f.ph), 13, 2.1);
    }
  }

  private drawFrame(t: number) {
    const { ctx, w, h, light } = this;
    if (!w || !h || !this.painted) return;
    const night = this.opts.live ? light.dark > 0 : light.mode === "night";
    const dt = this.lastTime < 0 ? 0 : clamp(t - this.lastTime, 0, LONGEST_STEP);
    this.lastTime = t;
    if (this.running && dt > 0) {
      this.meadow.step(dt);
      for (let left = dt; left > 0; left -= 0.034) this.stepTrees(Math.min(left, 0.034));
    }
    // About to move: show the garden at once and let the flowers fade in as they are painted.
    if (!this.opts.live) {
      this.meadow.finish();
      this.sky.finish();
      this.bloomHills(Infinity);
    }

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    this.sky.draw(ctx, t, this.opts.live, dt);
    this.lives.drawBehind(ctx, t, light, this.opts.live);
    const grove = this.plants?.grove;
    if (grove) {
      const at = bostanPlace(w, this.groundY);
      if (this.opts.live) this.bostan.drawWater(ctx, t, at, light, this.meadow.gust(at.x, 0));
      this.bostan.drawLamps(ctx, t, at, light.lamp);
      this.sky.drawMist(ctx, t, this.groundY - 74, 0.26, 5);
      this.grove.drawCypresses(ctx, grove, this.place);
      this.grove.drawTree(ctx, t, grove, this.place, this.opts.treeFruit);
      this.grove.drawPalm(ctx, t, grove, this.place, this.opts.palmFruit);
    } else {
      this.sky.drawLamps(ctx, t, mosquePlace(w, this.groundY));
      this.sky.drawMist(ctx, t, this.groundY - 56, 1, 5);
      this.sky.drawMist(ctx, t, this.groundY - 30, 0.9, -7);
      this.drawCypresses();
      this.drawTree(t);
      this.drawPalm(t);
    }

    const near = this.meadow.rows.length - NEAR_ROWS;
    this.meadow.draw(ctx, 0, MIST_ROW);
    if (this.given < 2) this.sky.drawMist(ctx, t, this.meadow.rows[MIST_ROW].y - 52, 0.42, 9);
    this.meadow.draw(ctx, MIST_ROW, near);
    if (night) this.drawJasmineGlow(t);
    this.drawNearGrass(near);
    if (night) this.drawMoonlight();
    this.sky.drawBeams(ctx, t);
    this.lives.draw(ctx, t, this.running ? dt : 0, light, this.opts.blooms, this.opts.live);

    this.onShown?.();
    this.onShown = null;

    if (this.leaving) {
      if (this.leaving.cover > 0) {
        this.leaving.cover -= 1;
        if (this.leaving.land && this.leaving.cover < COVER_FRAMES / 2) {
          this.showLand(this.leaving.land);
          this.leaving.land = null;
        }
      } else this.leaving.left -= Math.min(dt, 0.1);
      const seen = smooth(0, 1, this.leaving.left / this.leaving.seconds);
      if (seen <= 0) this.leaving = null;
      else {
        ctx.globalAlpha = seen;
        ctx.drawImage(this.leaving.image, 0, 0, w, h);
        ctx.globalAlpha = 1;
      }
    }
  }

  /** The Moon lies pale on the meadow below it. */
  private drawMoonlight() {
    if (this.light.moon < 0.05) return;
    if (!this.pool) {
      this.pool = makeCanvas(64, 64);
      const g = context2d(this.pool);
      if (g) {
        const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        fill.addColorStop(0, `rgba(120,156,220,${0.15 * this.light.moon})`);
        fill.addColorStop(1, "rgba(120,156,220,0)");
        g.fillStyle = fill;
        g.fillRect(0, 0, 64, 64);
      }
    }
    const r = Math.min(260, this.w * 0.56);
    this.ctx.globalCompositeOperation = "lighter";
    this.ctx.drawImage(this.pool, this.w * 0.28 - r, this.groundY - 6, r * 2, this.groundH * 0.95);
    this.ctx.globalCompositeOperation = "source-over";
  }

  private drawCypresses() {
    const ctx = this.ctx;
    const plants = this.plants;
    if (!plants) return;
    const trees: Array<[number, Sprite | null]> = [[this.w * 0.9, plants.cypress[0] ?? null], [this.w * 0.985, plants.cypress[1] ?? null]];
    for (const [i, [x, sprite]] of trees.entries()) {
      const sway = this.cypressSway[i].s * 0.03;
      ctx.save();
      ctx.translate(x, this.groundY + 14);
      ctx.transform(1, 0, -sway, 1, 0, 0);
      drawSprite(ctx, sprite, 0, 0);
      ctx.restore();
    }
  }

  /** The pomegranate, one image bending in the wind from its root. */
  private drawTree(t: number) {
    const ctx = this.ctx;
    const plants = this.plants;
    if (!plants) return;
    const x = this.w * 0.74;
    const y = this.groundY + 10;
    const sway = this.treeSway.s * 0.026 + Math.sin(t * 2.1) * 0.004;
    ctx.save();
    ctx.translate(x, y);
    ctx.transform(1, 0, -sway, 1, 0, 0);
    drawSprite(ctx, plants.tree, 0, 0);
    ctx.restore();
  }

  /** The date palm: the trunk bends as one, each frond moves on its own. */
  private drawPalm(t: number) {
    const ctx = this.ctx;
    const plants = this.plants;
    if (!plants) return;
    const baseX = this.w * 0.08;
    const baseY = this.groundY + 24;
    const H = this.palmH;
    const wind = this.trunkSway.s;
    const bend = (wind * 5) / H;
    const crownX = baseX + PALM_LEAN * H + wind * 5;
    const crownY = baseY - H + 6;

    ctx.save();
    ctx.translate(baseX, baseY);
    ctx.transform(1, 0, -bend, 1, 0, 0);
    drawSprite(ctx, plants.trunk, 0, 0);
    ctx.restore();

    const frond = (f: Frond) => {
      const sprite = plants.frondsFront[f.v] ?? null;
      if (!sprite) return;
      ctx.save();
      ctx.translate(crownX, crownY);
      ctx.scale(f.side, 1);
      ctx.rotate(f.elev + f.sway.s * 0.13 * f.side + Math.sin(t * 3.1 + f.ph) * 0.006);
      if (f.fs) ctx.scale(f.fs, 1);
      drawSprite(ctx, sprite, 0, 0, f.k);
      ctx.restore();
    };
    // Old fronds, dry and hanging, are the first thing under the crown.
    for (const f of this.dryFronds) {
      const sprite = plants.dry[f.v] ?? null;
      ctx.save();
      ctx.translate(crownX, crownY + 4);
      ctx.scale(f.side, 1);
      ctx.rotate(f.elev + wind * 0.04 * f.side);
      drawSprite(ctx, sprite, 0, 0, f.k);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(crownX, crownY);
    ctx.rotate(wind * 0.035 + Math.sin(t * 1.1) * 0.012);
    drawSprite(ctx, plants.backCrown, 0, 0);
    ctx.restore();
    // The heart of the crown: frond bases packed in shadow.
    const heart = ctx.createRadialGradient(crownX - 2, crownY - 2, 1, crownX, crownY, H * 0.07);
    const shade = this.light.mode === "night" ? 0.35 + 0.65 * this.light.dark : 0;
    heart.addColorStop(0, css(mixRgb([58, 48, 24], [8, 10, 8], shade), 0.95));
    heart.addColorStop(0.6, css(mixRgb([70, 74, 34], [10, 16, 12], shade), 0.6 + 0.1 * shade));
    heart.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = heart;
    ctx.beginPath();
    ctx.ellipse(crownX, crownY, H * 0.07, H * 0.055, 0, 0, Math.PI * 2);
    ctx.fill();
    if (this.opts.palmFruit) {
      const swing = wind * 0.05;
      plants.dates.forEach((sprite, i) => {
        ctx.save();
        ctx.translate(crownX + (i - 1) * H * 0.04, crownY + 4);
        ctx.rotate(-0.25 + i * 0.25 - swing);
        drawSprite(ctx, sprite, 0, 0);
        ctx.restore();
      });
    }
    for (const f of this.fronds) if (!f.back) frond(f);
  }

  /** Jasmine opens at night, and glows a little. */
  private drawJasmineGlow(t: number) {
    if (!this.glow) return;
    const ctx = this.ctx;
    for (const p of this.meadow.plants) {
      if (p.plan.kind !== "jasmine" || p.age !== null) continue;
      const r = p.size * 0.8;
      ctx.globalAlpha = (0.2 + 0.08 * Math.sin(t * 1.3 + p.ph)) * p.fade * this.light.dark;
      ctx.drawImage(this.glow, p.tx - r, p.ty - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * The grass nearest the eye is out of focus, as through a camera: drawn at
   * about a third of the size and scaled up, which softens it and costs less.
   */
  private drawNearGrass(from: number) {
    const { soft, softCtx: g, meadow, w, h } = this;
    if (!soft || !g) {
      meadow.draw(this.ctx, from);
      return;
    }
    const band = Math.ceil(meadow.rows[from].h * 1.7);
    const k = 0.36;
    const sw = Math.max(1, Math.round(w * k));
    const sh = Math.max(1, Math.round(band * k));
    if (soft.width !== sw || soft.height !== sh) {
      soft.width = sw;
      soft.height = sh;
    }
    g.setTransform(k, 0, 0, k, 0, -(h - band) * k);
    g.clearRect(0, h - band, w, band);
    for (let r = from; r < meadow.rows.length; r++) meadow.drawRow(g, meadow.rows[r], r, [], NEAR_SHADES);
    this.ctx.imageSmoothingQuality = "high";
    this.ctx.drawImage(soft, 0, h - band, w, band);
  }
}

const emptyPlants = (): Plants => ({ trunk: null, backCrown: null, dry: [], frondsFront: [], dates: [], cypress: [null, null], tree: null, grove: null });

/** How strong the lit edge of a palm frond is: 0.7 by day, 0.42 in the dark. */
const lerpEdge = (dark: number) => 0.7 - 0.28 * dark;
