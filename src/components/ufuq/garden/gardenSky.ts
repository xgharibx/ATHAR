/**
 * The sky over the garden: its colours, the Milky Way, stars with real
 * constellations among them, tonight's Moon, clouds, sunbeams and the mist
 * between the hills. Drawn, never photographed or filmed.
 *
 * Painted once: the colours, the faint stars, the Milky Way and the sun (on the
 * still canvas), the Moon and each cloud. Moved every frame: the forty
 * brightest stars, the clouds, the mist and the beams.
 *
 * Where the graphics chip draws the garden, the sky is its own (sky/OpenSky.ts); it takes
 * only the mist, the beams and the shooting stars from here.
 *
 * Each light of the day has a sky of its own; what is slow to work out and the
 * same in every light (the shapes of the clouds, the Milky Way, the Moon) is
 * handed from one to the next.
 */
import { eveningFigures, moonIllumination, moonPhase, seededRandom } from "@/components/ufuq/garden/gardenMath";
import { context2d, newCanvas, type AnyCanvas, type Ctx2D, type Picture } from "@/components/ufuq/garden/canvasKit";
import type { Pen } from "@/components/ufuq/garden/pen";
import { clamp, css, fbm, lerp, mixRgb, noise2, smooth, TAU, type Rgb } from "@/components/ufuq/garden/gardenNoise";
import { mosquePlace } from "@/components/ufuq/garden/gardenLand";
import type { SceneLight } from "@/components/ufuq/garden/gardenLight";

/** r: its size; c: 0 white, 1 blue-white, 2 amber. */
type Star = { x: number; y: number; r: number; a: number; f: number; ph: number; c: 0 | 1 | 2 };
type Cloud = { image: AnyCanvas | null; w: number; h: number; x: number; y: number; speed: number; wisp: boolean; fade: number };

/** الثريا, and الجبّار with its belt, sword, amber shoulder and blue foot, as they stand toward the south. */
const PLEIADES: Array<[number, number, number]> = [[0, 0, 0.95], [-7, 3, 0.72], [-4, -6, 0.74], [5, -5, 0.7], [9, 1, 0.66], [-11, -3, 0.55], [3, 5, 0.56]];
const ORION: Array<[number, number, number, (0 | 1 | 2)?]> = [[-20, -34, 1.25, 2], [16, -30, 0.98], [-6, 0, 0.86], [0, -2, 0.9], [6, -4, 0.86], [-14, 32, 0.84], [22, 28, 1.3], [1, 8, 0.5], [2, 13, 0.58]];

/** What one sky leaves to the next. */
type Kept = { clouds: Map<string, Float32Array>; milkyWay: { key: string; image: AnyCanvas } | null; moon: { key: string; image: AnyCanvas | null } | null };
/** The Milky Way is painted once at its strongest. */
const MILKY_WAY = 0.46;

const STAR_TINTS: Rgb[] = [[255, 255, 255], [196, 216, 255], [255, 214, 170]];

export class GardenSky {
  private w = 0;
  private groundY = 0;
  private h = 0;
  private dpr = 1;
  private light!: SceneLight;
  private bright: Star[] = [];
  private faint: Star[] = [];
  private dots: Array<AnyCanvas | null> = [];
  private clouds: Cloud[] = [];
  private moon: AnyCanvas | null = null;
  private halo: AnyCanvas | null = null;
  private mist: AnyCanvas | null = null;
  private lamp: AnyCanvas | null = null;
  private lit: AnyCanvas | null = null;
  private beams: AnyCanvas | null = null;
  private beamsAt = -1;
  private later: Array<() => void> = [];
  private shooting = new ShootingStars();
  /** A slow phone's clouds stand still. */
  still = false;
  private readonly kept: Kept;

  constructor(before?: GardenSky) {
    this.kept = before?.kept ?? { clouds: new Map(), milkyWay: null, moon: null };
    if (before) {
      this.still = before.still;
      this.shooting = before.shooting;
    }
  }

  arrange(w: number, groundY: number, h: number, dpr: number, light: SceneLight, date: Date) {
    Object.assign(this, { w, groundY, h, dpr, light });
    this.moon = this.halo = this.lit = this.beams = this.mist = this.lamp = null;
    this.beamsAt = -1;
    this.dots = [];
    this.later = [];
    this.bright = this.faint = [];
    this.clouds = [];
    this.placeStars(date);
    this.placeClouds();
    if (light.mode === "night") this.later.unshift(() => { this.moon = this.paintMoon(date); });
  }

  /** Paint what is still missing for `ms` milliseconds. True when nothing is left. */
  paintAhead(ms: number): boolean {
    const until = performance.now() + ms;
    while (this.later.length) {
      this.later.shift()!();
      if (performance.now() >= until) break;
    }
    return !this.later.length;
  }

  /** Everything, for a still picture. */
  finish() {
    this.paintAhead(Infinity);
    this.settle();
  }

  /** The clouds stand in the sky already, rather than coming into it. */
  settle() {
    for (const c of this.clouds) c.fade = 1;
  }

  get moonAt() {
    return { x: this.w * this.light.body.x, y: this.groundY * this.light.body.y, r: clamp(this.w * 0.079, 26, 44) };
  }

  // ───────────────────────── Painted once ─────────────────────────

  private placeStars(date: Date) {
    this.bright = [];
    this.faint = [];
    if (!this.light.stars) return;
    const { w, groundY } = this;
    const rnd = seededRandom(1447);
    const count = Math.min(1500, Math.round((w * groundY) / 460));
    for (let i = 0; i < count; i++) {
      const x = rnd() * w;
      const y = Math.pow(rnd(), 1.15) * (groundY - 50);
      const m = Math.pow(rnd(), 11);
      const roll = rnd();
      const star: Star = { x, y, r: 0.42 + m * 1.05, a: 0.22 + 0.78 * Math.pow(m, 0.3), f: 1.3 + rnd() * 3.4, ph: rnd() * TAU, c: roll > 0.88 ? 2 : roll > 0.64 ? 1 : 0 };
      // The Moon hides those beside it, the haze those near the hills.
      const { x: mx, y: my } = this.moonAt;
      star.a *= lerp(1, smooth(34, 150, Math.hypot(x - mx, y - my)), this.light.moon) * (1 - 0.8 * smooth(groundY - 320, groundY - 70, y));
      (m > 0.32 && y < groundY - 150 && this.bright.length < 24 ? this.bright : this.faint).push(star);
    }
    const figure = (cx: number, cy: number, k: number, stars: Array<[number, number, number, (0 | 1 | 2)?]>) => {
      for (const [x, y, r, c] of stars) this.bright.push({ x: cx + x * k, y: cy + y * k, r, a: 1, f: 1 + rnd() * 2, ph: rnd() * TAU, c: c ?? 1 });
    };
    const up = eveningFigures(date.getMonth());
    if (up.pleiades) figure(w * 0.785, groundY * 0.175, 1, PLEIADES);
    if (up.orion) figure(w * 0.69, groundY * 0.49, 1.25, ORION);
    // Those of one colour together: one image for each run of them.
    this.bright.sort((a, b) => a.c - b.c);
  }

  private placeClouds() {
    const { w, groundY } = this;
    const wide = Math.max(1, Math.min(1.7, w / 480));
    const add = (cw: number, ch: number, x: number, y: number, speed: number, seed: number, wisp: boolean) => {
      const cloud: Cloud = { image: null, w: cw * wide, h: ch * wide, x: x * w, y: y * groundY, speed, wisp, fade: 0 };
      this.clouds.push(cloud);
      this.later.push(() => { cloud.image = this.paintCloud(cloud.w, cloud.h, seed, wisp); });
    };
    this.clouds = [];
    if (this.light.mode === "day") {
      add(420, 110, 0.1, 0.03, 1.6, 21, true);
      add(330, 166, -0.1, 0.27, 3.4, 8, false);
      add(250, 130, 0.42, 0.08, 5, 3, false);
      add(190, 98, 0.66, 0.43, 2.4, 15, false);
    } else {
      add(430, 120, -0.3, 0.14, 7, 31, true);
      add(380, 110, 0.5, 0.31, 5, 37, true);
      add(460, 120, 0.15, 0.6, 3.4, 44, true);
    }
    if (w > 900) add(300, 150, 0.8, 0.2, 3, 52, this.light.mode === "night");
  }

  /** The still part of the sky, on the background canvas. */
  paintStill(g: Ctx2D) {
    const { w, h, groundY, light } = this;
    g.clearRect(0, 0, w, h);
    const sky = g.createLinearGradient(0, 0, 0, groundY);
    for (const [at, color] of light.sky) sky.addColorStop(at, color);
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    const bx = w * light.body.x;
    const by = groundY * light.body.y;
    const reach = Math.max(260, Math.min(620, w * light.glow.reach));
    const spread = (x: number, y: number, r: number, color: Rgb, a: number) => {
      if (a <= 0) return;
      const around = g.createRadialGradient(x, y, 0, x, y, r);
      around.addColorStop(0, css(color, a));
      around.addColorStop(0.35, css(color, a * 0.42));
      around.addColorStop(1, css(color, 0));
      g.fillStyle = around;
      g.fillRect(-w, 0, w * 3, h);
    };
    spread(bx, by, reach, light.glow.color, light.glow.a);
    // Behind the mosque, before the sun and after it: wide and low.
    g.save();
    g.translate(mosquePlace(w, groundY).x, groundY - 34);
    g.scale(1, 0.62);
    g.translate(0, 34 - groundY);
    spread(0, groundY - 34, Math.max(280, Math.min(560, w * 0.92)), light.horizon.color, light.horizon.a);
    g.restore();
    if (light.stars) {
      this.paintMilkyWay(g);
      for (const s of this.faint) {
        g.fillStyle = css(STAR_TINTS[s.c], Math.min(1, s.a * light.stars));
        g.beginPath();
        g.arc(s.x, s.y, s.r * 1.05, 0, TAU);
        g.fill();
      }
    } else {
      // The lower it stands, the warmer.
      const low = smooth(0.25, 0.9, light.body.y);
      const warm = (c: Rgb, a: number) => css(mixRgb(c, light.glow.color, low * 0.7), a);
      const sun = g.createRadialGradient(bx, by, 0, bx, by, 170);
      sun.addColorStop(0, css(mixRgb([255, 253, 240], [255, 246, 218], low), 1));
      sun.addColorStop(0.1, css(mixRgb([255, 250, 226], [255, 240, 200], low), 0.97));
      sun.addColorStop(0.15, warm([255, 241, 204], 0.6));
      sun.addColorStop(0.3, warm([255, 237, 198], 0.28));
      sun.addColorStop(0.6, warm([255, 237, 202], 0.09));
      sun.addColorStop(1, warm([255, 237, 202], 0));
      g.fillStyle = sun;
      g.fillRect(bx - 170, by - 170, 340, 340);
    }
    this.paintGrain(g);
  }

  /** A breath of noise, so the long gradients never show bands. */
  private paintGrain(g: Ctx2D) {
    const size = 128;
    const tile = newCanvas(size, size);
    const t = context2d(tile);
    if (!t) return;
    const image = t.createImageData(size, size);
    const rnd = seededRandom(7);
    for (let i = 0; i < size * size; i++) {
      const v = rnd() + rnd() - 1;
      image.data.set([v > 0 ? 255 : 0, v > 0 ? 255 : 0, v > 0 ? 255 : 0, Math.round(Math.abs(v) * 5)], i * 4);
    }
    t.putImageData(image, 0, 0);
    const pattern = g.createPattern(tile as CanvasImageSource, "repeat");
    if (!pattern) return;
    g.fillStyle = pattern;
    g.fillRect(0, 0, this.w, this.groundY + 20);
  }

  /** A wide band of faint light with dark lanes of dust. Noticed on the third look. */
  private paintMilkyWay(g: Ctx2D) {
    const { w, groundY } = this;
    const key = `${w}x${groundY}`;
    if (this.kept.milkyWay?.key !== key) {
      const image = this.milkyWay();
      this.kept.milkyWay = image && { key, image };
    }
    if (!this.kept.milkyWay) return;
    g.imageSmoothingQuality = "high";
    g.globalAlpha = Math.min(1, this.light.stars) * lerp(1, 0.54, this.light.moon);
    g.drawImage(this.kept.milkyWay.image, 0, 0, w, groundY);
    g.globalAlpha = 1;
  }

  private milkyWay(): AnyCanvas | null {
    const { w, groundY } = this;
    const k = Math.min(0.5, 300 / w);
    const cw = Math.round(w * k);
    const ch = Math.round(groundY * k);
    const canvas = newCanvas(cw, ch);
    const c = context2d(canvas);
    if (!c) return null;
    const image = c.createImageData(cw, ch);
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const X = x / k - w * 0.54;
        const Y = y / k - groundY * 0.4;
        const u = X * 0.82 + Y * 0.57;
        const v = -X * 0.57 + Y * 0.82;
        const band = Math.exp(-(((v + 14 * Math.sin(u * 0.012)) / 74) ** 2));
        if (band < 0.03) continue;
        const cloud = fbm(u * 0.014 + 5, v * 0.024 + 3, 4);
        const dust = smooth(0.42, 0.66, fbm(u * 0.02 + 31, v * 0.05 + 11, 4)) * Math.exp(-((v / 36) ** 2));
        const a = band * (0.15 + cloud * 1.1) * (1 - dust * 0.85) * MILKY_WAY * smooth(groundY - 30, groundY - 260, y / k);
        image.data.set([158, 164, 206, Math.max(0, a) * 255], (y * cw + x) * 4);
      }
    }
    c.putImageData(image, 0, 0);
    return canvas;
  }

  /** A heap of cloud, or a thin wisp, shaded by how much of it stands between each point and the light. */
  private paintCloud(w: number, h: number, seed: number, wisp: boolean): AnyCanvas | null {
    const k = wisp ? 0.5 : 0.85;
    const cw = Math.round(w * k);
    const ch = Math.round(h * k);
    const canvas = newCanvas(cw, ch);
    const g = context2d(canvas);
    if (!g) return null;
    const density = this.cloudShape(cw, ch, w / h, seed, wisp);
    const { lit, shade } = this.light.cloud;
    const [lx, ly] = [this.light.dir[0], -this.light.dir[1]];
    const image = g.createImageData(cw, ch);
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const d = density[y * cw + x];
        if (d < 0.004) continue;
        let between = 0;
        for (let i = 1; i <= 7; i++) {
          const X = Math.round(x + lx * i * 3.6);
          const Y = Math.round(y + ly * i * 3.6);
          if (X < 0 || Y < 0 || X >= cw || Y >= ch) break;
          between += density[Y * cw + X];
        }
        const c = mixRgb(shade, lit, clamp(Math.exp(-between * (wisp ? 0.22 : 0.32)) * 1.12 + 0.06));
        const at = (y * cw + x) * 4;
        image.data[at] = c[0];
        image.data[at + 1] = c[1];
        image.data[at + 2] = c[2];
        image.data[at + 3] = (1 - Math.exp(-d * (wisp ? 1.5 : 4.6))) * 255;
      }
    }
    g.putImageData(image, 0, 0);
    return canvas;
  }

  /** How thick a cloud is at each point; the same in every light. */
  private cloudShape(cw: number, ch: number, aspect: number, seed: number, wisp: boolean): Float32Array {
    const key = `${cw}x${ch}:${seed}`;
    const known = this.kept.clouds.get(key);
    if (known) return known;
    // Another size of screen has clouds of its own.
    if (this.kept.clouds.size > 9) this.kept.clouds.clear();
    const rnd = seededRandom(seed);
    const heaps = [[0.5, 0.52, 0.27], [0.3, 0.6, 0.19], [0.7, 0.6, 0.2], [0.42, 0.36, 0.17], [0.6, 0.4, 0.18], [0.16, 0.7, 0.12], [0.85, 0.69, 0.12]]
      .map(([x, y, r]) => [x + (rnd() - 0.5) * 0.1, y + (rnd() - 0.5) * 0.1, r * (0.74 + 0.4 * rnd())]);
    const density = new Float32Array(cw * ch);
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const u = x / cw;
        const v = y / ch;
        if (wisp) {
          const warp = fbm(u * 3 + seed, v * 3, 3) * 0.8;
          const n = fbm(u * 1.1 * aspect + seed + warp, v * 4.4 + warp * 1.2 + seed, 5);
          density[y * cw + x] = smooth(0.4, 0.8, n) * Math.pow(Math.sin(Math.PI * u), 0.8) * Math.pow(Math.sin(Math.PI * v), 1.1) * 0.8;
        } else {
          const edge = smooth(0, 0.1, u) * smooth(1, 0.9, u) * smooth(0, 0.12, v);
          if (edge <= 0) continue;
          let e = -1;
          for (const [hx, hy, r] of heaps) e = Math.max(e, 1 - Math.hypot(u - hx, ((v - hy) / aspect) * 1.05) / r);
          if (e < -0.75) continue;
          const n = fbm(u * 2.6 * aspect + seed, v * 5.2 + seed, 5) - 0.5;
          density[y * cw + x] = clamp(e * 1.5 + n * 2.1 + 0.06) * edge * smooth(0.84, 0.74, v + n * 0.1);
        }
      }
    }
    this.kept.clouds.set(key, density);
    return density;
  }

  /**
   * Tonight's Moon in its real phase, drawn: an ivory face, soft grey-blue
   * seas, faint rays, relief that shows only along the shadow line, and a hint
   * of earthshine on the dark side.
   */
  private paintMoon(date: Date): AnyCanvas | null {
    const px = Math.round(this.moonAt.r * 2.1 * this.dpr);
    const key = `${px}:${moonPhase(date).toFixed(3)}`;
    if (this.kept.moon?.key !== key) this.kept.moon = { key, image: this.moonFace(date, px) };
    return this.kept.moon.image;
  }

  private moonFace(date: Date, px: number): AnyCanvas | null {
    const canvas = newCanvas(px, px);
    const g = context2d(canvas);
    if (!g) return null;
    const turn = TAU * moonPhase(date);
    const sun = [Math.sin(turn), 0.16 * Math.abs(Math.sin(turn)), -Math.cos(turn)];
    const l = Math.hypot(sun[0], sun[1], sun[2]);
    const k = px / 2 / 1.05;
    const seas = [[-0.32, 0.36, 0.3], [0.12, 0.34, 0.19], [0.3, 0.1, 0.22], [0.62, 0.24, 0.1], [-0.55, 0.02, 0.3], [-0.18, -0.3, 0.2], [-0.46, -0.36, 0.13], [0.52, -0.1, 0.13], [0.08, 0.02, 0.1]];
    const height = (x: number, y: number) => fbm(x * 7 + 3, y * 7 + 8, 4) * 0.8 + fbm(x * 19, y * 19, 2) * 0.3;
    const image = g.createImageData(px, px);
    for (let y = 0; y < px; y++) {
      for (let x = 0; x < px; x++) {
        const X = (x + 0.5 - px / 2) / k;
        const Y = -(y + 0.5 - px / 2) / k;
        const d = Math.hypot(X, Y);
        if (d > 1.03) continue;
        const Z = Math.sqrt(Math.max(0, 1 - d * d));
        const flat = (X * sun[0] + Y * sun[1] + Z * sun[2]) / l;
        let light = 0;
        let face: Rgb = [0, 0, 0];
        if (flat > -0.3) {
          const wx = X + (fbm(X * 3.4 + 2, Y * 3.4, 3) - 0.5) * 0.34;
          const wy = Y + (fbm(X * 3.4 + 8, Y * 3.4 + 5, 3) - 0.5) * 0.34;
          let sea = 0;
          for (const [sx, sy, sr] of seas) sea = Math.max(sea, smooth(sr * 1.25, sr * 0.35, Math.hypot(wx - sx, wy - sy)));
          const tx = X + 0.12;
          const ty = Y + 0.68;
          const tr = Math.hypot(tx, ty);
          const ray = Math.pow(noise2(Math.atan2(ty, tx) * 5.2, 3), 2.4) * smooth(1.1, 0.05, tr) * 0.22 + smooth(0.07, 0.03, tr) * 0.1;
          const shade = 0.97 - sea * 0.3 + ray + (fbm(X * 11, Y * 11, 3) - 0.5) * 0.16;
          face = mixRgb([122, 132, 162], [250, 243, 224], clamp((shade - 0.52) * 2));
          // Relief only matters where the light grazes.
          let grazed = flat;
          if (flat < 0.5) {
            const e = 0.012;
            const nx = X - ((height(X + e, Y) - height(X - e, Y)) / e) * 0.02;
            const ny = Y - ((height(X, Y + e) - height(X, Y - e)) / e) * 0.02;
            grazed = (nx * sun[0] + ny * sun[1] + Z * sun[2]) / (l * (Math.hypot(nx, ny, Z) || 1));
          }
          light = smooth(-0.03, 0.34, grazed) * (0.84 + 0.16 * clamp(grazed));
        }
        const earth = 26 + 10 * Z;
        image.data.set([
          face[0] * light * 0.97 + earth * 0.75 * (1 - light),
          face[1] * light * 0.97 + earth * (1 - light),
          face[2] * light * 0.97 + earth * 1.6 * (1 - light),
          smooth(1.02, 0.985, d) * 255,
        ], (y * px + x) * 4);
      }
    }
    g.putImageData(image, 0, 0);
    return canvas;
  }

  /** Three soft layers with no edge. */
  private paintHalo(): AnyCanvas {
    const canvas = newCanvas(180, 180);
    const g = context2d(canvas);
    if (!g) return canvas;
    const m = 0.25 + 0.75 * this.light.moon;
    const halo = g.createRadialGradient(90, 90, 0, 90, 90, 90);
    halo.addColorStop(0, `rgba(222,228,250,${0.32 * m})`);
    halo.addColorStop(0.16, `rgba(222,228,250,${0.3 * m})`);
    halo.addColorStop(0.24, `rgba(200,210,246,${0.17 * m})`);
    halo.addColorStop(0.36, `rgba(190,190,214,${0.1 * m})`);
    halo.addColorStop(0.58, `rgba(140,164,226,${0.045 * m})`);
    halo.addColorStop(1, "rgba(120,150,220,0)");
    g.fillStyle = halo;
    g.fillRect(0, 0, 180, 180);
    return canvas;
  }

  private dot(c: 0 | 1 | 2): AnyCanvas | null {
    let image = this.dots[c];
    if (image === undefined) {
      const canvas = newCanvas(48, 48);
      const g = context2d(canvas);
      if (g) {
        const fill = g.createRadialGradient(24, 24, 0, 24, 24, 24);
        fill.addColorStop(0, "rgba(255,255,255,1)");
        fill.addColorStop(0.16, css(STAR_TINTS[c], 0.95));
        fill.addColorStop(0.36, css(STAR_TINTS[c], 0.26));
        fill.addColorStop(1, css(STAR_TINTS[c], 0));
        g.fillStyle = fill;
        g.fillRect(0, 0, 48, 48);
      }
      image = g ? canvas : null;
      this.dots[c] = image;
    }
    return image;
  }

  // ───────────────────────── One frame ─────────────────────────

  /** Stars, Moon, clouds: everything behind the hills' mist. They stand still as the page scrolls. */
  draw(g: Ctx2D, t: number, live: boolean, dt: number) {
    if (this.light.stars) {
      this.drawStars(g, t);
      this.drawMoon(g);
      if (live) this.drawShootingStar(g, t);
    }
    this.drawClouds(g, t, dt);
  }

  private drawStars(g: Ctx2D, t: number) {
    const { groundY } = this;
    for (const s of this.bright) {
      const image = this.dot(s.c);
      if (!image) return;
      // Two unrelated rhythms: calm overhead, restless near the hills.
      const low = smooth(groundY - 420, groundY - 120, s.y);
      const a = s.a * Math.min(1, this.light.stars) * (1 - (0.16 + 0.5 * low) * (0.5 + 0.5 * Math.sin(t * s.f * 2.1 + s.ph) * Math.sin(t * s.f * 1.27 + s.ph * 2.3)));
      const r = s.r * 3.5;
      g.globalAlpha = a;
      g.drawImage(image, s.x - r, s.y - r, r * 2, r * 2);
      if (s.r > 0.92) {
        g.globalAlpha = a * 0.24;
        g.drawImage(image, s.x - r * 3, s.y - r * 3, r * 6, r * 6);
      }
    }
    g.globalAlpha = 1;
  }

  private drawMoon(g: Ctx2D) {
    const { x, y, r } = this.moonAt;
    this.halo ??= this.paintHalo();
    const reach = r * 5.6;
    g.globalCompositeOperation = "lighter";
    g.drawImage(this.halo, x - reach, y - reach, reach * 2, reach * 2);
    g.globalCompositeOperation = "source-over";
    // A moon too thin to see is not a dark disc against the stars.
    const seen = smooth(0.004, 0.05, this.light.moon);
    if (!this.moon || !seen) return;
    g.save();
    g.globalAlpha = seen;
    g.translate(x, y);
    g.rotate(-0.22);
    g.drawImage(this.moon, -r * 1.05, -r * 1.05, r * 2.1, r * 2.1);
    g.restore();
  }

  private drawClouds(g: Ctx2D, t: number, dt: number) {
    const time = this.still ? 0 : t;
    for (const c of this.clouds) {
      if (!c.image) continue;
      c.fade = Math.min(1, c.fade + dt * 0.8);
      const span = this.w + c.w + 60;
      const x = ((((c.x + time * c.speed + c.w) % span) + span) % span) - c.w - 20;
      // At Fajr and Maghrib the wisps carry the colour of the hour.
      g.globalAlpha = (c.wisp ? (this.light.mode === "night" ? lerp(0.86, 0.46, this.light.dark) : 0.6) : 0.96) * c.fade;
      g.drawImage(c.image, x, c.y, c.w, c.h);
      if (this.light.moon > 0.1 && c.wisp) this.lightCloud(g, c, x);
    }
    g.globalAlpha = 1;
  }

  /** A wisp brightens as it passes the Moon. */
  private lightCloud(g: Ctx2D, c: Cloud, x: number) {
    const m = this.moonAt;
    const mx = m.x - x;
    const my = m.y - c.y;
    const reach = m.r * 3.4;
    if (mx < -reach || mx > c.w + reach || my < -reach || my > c.h + reach) return;
    const k = 0.5;
    const size = Math.round(reach * 2 * k);
    this.lit ??= newCanvas(size, size);
    const q = context2d(this.lit);
    if (!q) return;
    q.setTransform(1, 0, 0, 1, 0, 0);
    q.globalCompositeOperation = "source-over";
    q.clearRect(0, 0, size, size);
    q.drawImage(c.image as CanvasImageSource, (reach - mx) * k, (reach - my) * k, c.w * k, c.h * k);
    q.globalCompositeOperation = "source-in";
    const glow = q.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    glow.addColorStop(0, "rgba(240,236,226,0.3)");
    glow.addColorStop(0.3, "rgba(236,232,234,0.6)");
    glow.addColorStop(0.52, "rgba(200,212,244,0.36)");
    glow.addColorStop(1, "rgba(190,206,250,0)");
    q.fillStyle = glow;
    q.fillRect(0, 0, size, size);
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = 0.8 * this.light.moon * c.fade;
    g.drawImage(this.lit, m.x - reach, m.y - reach, reach * 2, reach * 2);
    g.globalCompositeOperation = "source-over";
  }

  private drawShootingStar(g: Ctx2D, t: number) {
    const s = this.shooting.at(t, this.w, this.groundY);
    if (!s) return;
    const { x, y, tx, ty, dx, dy, fade } = s;
    const tail = g.createLinearGradient(x, y, tx, ty);
    tail.addColorStop(0, `rgba(255,255,255,${fade})`);
    tail.addColorStop(0.12, `rgba(206,236,255,${0.6 * fade})`);
    tail.addColorStop(1, "rgba(120,170,255,0)");
    g.fillStyle = tail;
    g.beginPath();
    g.moveTo(x + dx * 1.5, y + dy * 1.5);
    g.lineTo(x - dy * 1.1, y + dx * 1.1);
    g.lineTo(tx, ty);
    g.lineTo(x + dy * 1.1, y - dx * 1.1);
    g.fill();
  }

  /** A band of mist drifting along `y`. */
  drawMist(g: Ctx2D, t: number, y: number, strength: number, speed: number) {
    this.mist ??= paintMist(this.light.fog);
    layMist(g, this.mist, this.light, this.w, t, y, strength, speed);
  }

  /** The mosque's lamps, barely moving, and their warmth in the mist. */
  drawLamps(g: Ctx2D, t: number, mosque: { x: number; y: number; k: number }) {
    if (!this.light.lamp) return;
    if (!this.lamp) {
      this.lamp = newCanvas(64, 64);
      const c = context2d(this.lamp);
      if (c) {
        const fill = c.createRadialGradient(32, 32, 0, 32, 32, 32);
        fill.addColorStop(0, "rgba(255,214,140,0.9)");
        fill.addColorStop(0.2, "rgba(255,190,104,0.4)");
        fill.addColorStop(1, "rgba(255,170,80,0)");
        c.fillStyle = fill;
        c.fillRect(0, 0, 64, 64);
      }
    }
    const { x, y, k } = mosque;
    const flicker = this.light.lamp * (0.5 + 0.018 * Math.sin(t * 2.3) + 0.012 * Math.sin(t * 5.1));
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = flicker;
    g.drawImage(this.lamp, x - 50 * k, y - 32 * k, 100 * k, 60 * k);
    g.globalAlpha = flicker * 0.7;
    for (const side of [-49, 49]) g.drawImage(this.lamp, x + side * k - 11, y - 54 * k - 11, 22, 22);
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
  }

  /** Sunbeams, each breathing in its own time. Drawn small and spread wide: soft, and cheap. */
  drawBeams(g: Ctx2D, t: number) {
    if (!this.light.beam) return;
    const { w, h, groundY } = this;
    const k = 0.2;
    this.beams ??= newCanvas(w * k, h * k);
    if (this.beamsAt < 0 || t - this.beamsAt > 0.1 || t < this.beamsAt) {
      this.beamsAt = t;
      const c = context2d(this.beams);
      if (!c) return;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, w * k, h * k);
      c.setTransform(k, 0, 0, k, 0, 0);
      c.globalCompositeOperation = "lighter";
      const x = w * this.light.body.x;
      const y = groundY * this.light.body.y;
      const reach = Math.hypot(w, h);
      for (const { angle, half, a } of beamsAt(this.light, t)) {
        const fill = c.createRadialGradient(x, y, 60, x, y, reach);
        fill.addColorStop(0, "rgba(255,240,196,0)");
        fill.addColorStop(0.22, `rgba(255,240,196,${a})`);
        fill.addColorStop(1, "rgba(255,240,196,0)");
        c.fillStyle = fill;
        for (const e of [1, 0.55]) {
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x + Math.cos(angle - half * e) * reach, y + Math.sin(angle - half * e) * reach);
          c.lineTo(x + Math.cos(angle + half * e) * reach, y + Math.sin(angle + half * e) * reach);
          c.fill();
        }
      }
    }
    g.imageSmoothingQuality = "low";
    g.drawImage(this.beams, 0, 0, w, h);
  }
}

/** Rare, quick and quiet: under a second, one every half minute or so. */
export class ShootingStars {
  private now: { x: number; y: number; dx: number; dy: number; at: number } | null = null;
  private next = 0;

  /** Where one is at this moment, if there is one: its head, the end of its tail, and how bright. */
  at(t: number, w: number, groundY: number) {
    if (!this.next) this.next = t + 8 + Math.random() * 14;
    if (!this.now && t > this.next) {
      const left = Math.random() > 0.35;
      const angle = 0.36 + Math.random() * 0.3;
      this.now = { x: w * (left ? 0.95 : 0.35), y: groundY * (0.05 + Math.random() * 0.14), dx: Math.cos(angle) * (left ? -1 : 1), dy: Math.sin(angle), at: t };
      this.next = t + 25 + Math.random() * 15;
    }
    const s = this.now;
    if (!s) return null;
    const a = (t - s.at) / 0.9;
    if (a >= 1) {
      this.now = null;
      return null;
    }
    const e = 1 - Math.pow(1 - a, 1.6);
    const x = s.x + s.dx * 235 * e;
    const y = s.y + s.dy * 235 * e;
    const length = 112 * Math.sin(Math.PI * Math.min(1, a * 1.15));
    return { x, y, dx: s.dx, dy: s.dy, tx: x - s.dx * length, ty: y - s.dy * length, fade: Math.pow(Math.sin(Math.PI * a), 0.7) };
  }
}

/** Mist, in the colour of the air. */
export function paintMist([r, gg, b]: Rgb): AnyCanvas {
  const w = 260;
  const h = 44;
  const canvas = newCanvas(w, h);
  const g = context2d(canvas);
  if (!g) return canvas;
  const image = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = smooth(0.3, 0.8, fbm(x * 0.022 + 4, y * 0.07 + 7, 4)) * Math.pow(Math.sin((Math.PI * y) / h), 1.4) * Math.min(1, Math.min(x, w - x) / 45);
      image.data.set([r, gg, b, a * 255], (y * w + x) * 4);
    }
  }
  g.putImageData(image, 0, 0);
  return canvas;
}

/** A band of it drifting along `y`. */
export function layMist(g: Pen, mist: Picture, light: SceneLight, w: number, t: number, y: number, strength: number, speed: number) {
  const width = Math.max(520, w * 1.25);
  const step = width * 0.84;
  for (let i = 0; i < 2; i++) {
    const x = ((((t * speed + i * step) % (step * 2)) + step * 2) % (step * 2)) - width;
    if (x > w) continue;
    g.globalAlpha = light.fogA * strength * (0.85 + 0.15 * Math.sin(t * 0.4 + i));
    g.drawImage(mist, x, y, width, 74);
  }
  g.globalAlpha = 1;
}

/** Seven beams from the sun, each breathing in its own time: which way each goes, half its breadth, and how bright. */
export function beamsAt(light: SceneLight, t: number): Array<{ angle: number; half: number; a: number }> {
  // Falling from a high sun; reaching out over the field from a low one.
  const low = smooth(0.17, 0.885, light.body.y);
  return Array.from({ length: 7 }, (_, i) => ({
    angle: lerp(0.5, -0.95, low) + i * lerp(0.15, 0.17, low) + Math.sin(t * 0.1 + i) * 0.012,
    half: 0.022 + (i % 3) * 0.013,
    a: 0.13 * light.beam * (0.3 + 0.7 * noise2(i * 7.3, t * 0.28 + i)),
  }));
}

/** The share of the Moon lit on this date. */
export function moonLit(date: Date): number {
  return moonIllumination(moonPhase(date));
}
